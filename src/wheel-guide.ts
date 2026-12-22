import { type Action, actions } from "./actions.ts";
import { t } from "./language.ts";
import { clamp } from "./rig.ts";
import {
	halfTurn,
	type LeverGear,
	leverGears,
	type Mapping,
	type Press,
	pressed,
	type Role,
	read,
	roles,
	wheelAxes,
} from "./wheel.ts";
import { type Found, type Frame, Listener, nearest } from "./wheel-learn.ts";

// The guided setup without its window: one step at a time, from the resting
// wheel to a finished mapping.
const steps = [
	"centre",
	"steer",
	"rotation",
	"accelerator",
	"brake",
	"clutch",
	"paddles",
	"shifter",
	"buttons",
	"test",
] as const;
export type Step = (typeof steps)[number];
export type Target = Action | LeverGear; // a switch that can be assigned
const paddles = ["gearUp", "gearDown"] as const;
export const isGear = (target?: Target): target is LeverGear =>
	leverGears.includes(target as LeverGear);
const isRole = (step: Step): step is Role => roles.includes(step as Role);

const steady = 250; // ms that a control must stay in place
const holding = 900;
const reading = 900; // time to see the result before the next step

// Rotations that wheels are usually set to, stop to stop.
const usual = [180, 270, 360, 540, 720, 900, 1080, 1440, 1800, 2160, 2520];
// The rotation behind a quarter turn that moved the axis this far. Nobody
// turns by exactly 90°, so prefer a usual value close by.
export function rotationFrom(quarter: number, known?: number) {
	const measured = clamp(180 / quarter, 180, 2520);
	const off = (rotation: number) => Math.abs(rotation / measured - 1);
	if (known && off(known) < 0.12) return known;
	const likely = usual.reduce((a, b) => (off(b) < off(a) ? b : a));
	return off(likely) < 0.08 ? likely : Math.round(measured / 10) * 10;
}

const sameSwitch = (a: Press, b: Press) =>
	a.device === b.device &&
	("button" in a
		? "button" in b && a.button === b.button
		: "hat" in a
			? "hat" in b && a.hat === b.hat && a.step === b.step
			: "axis" in b && a.axis === b.axis && a.end > a.rest === b.end > b.rest);

export class Guide {
	step: Step;
	draft: Mapping; // every control names its device until it is saved
	device?: string; // the one that steers, or else the first one used
	target?: Target; // the switch that is being assigned
	learned = false; // the driver has just done what this step asks for
	measuring = false;
	note = "";
	private known: (device: string) => Mapping;
	private listener = new Listener();
	private resume?: Step;
	private time = 0;
	private learnedAt = 0;
	// The current attempt
	private best?: Found;
	private pressedFor = 0;
	private still = { value: Number.NaN, since: 0 };
	private centred = false;

	// `known` returns what a device is set up with so far. Pass a device to
	// change its setup instead of starting a new one.
	constructor(known: (device: string) => Mapping, device?: string) {
		this.known = known;
		this.device = device;
		this.step = device ? "test" : "centre";
		this.draft = device ? named(known(device), device) : {};
	}

	// Without a steering axis there is no rotation to measure.
	private get path() {
		return steps.filter((step) => step !== "rotation" || this.draft.steer);
	}
	get place() {
		return t`${steps.indexOf(this.step) + 1} of ${steps.length}`;
	}
	go(step: Step) {
		this.step = step;
		this.measuring = false;
		const { buttons, gears } = this.draft;
		this.target =
			step === "paddles"
				? paddles.find((name) => !buttons?.[name])
				: step === "shifter" && !gears
					? "1"
					: undefined;
		this.startOver();
	}
	// Assign this switch next.
	choose(target?: Target) {
		this.startOver();
		this.target = target;
	}
	private startOver() {
		this.learned = this.centred = false;
		this.note = "";
		this.best = undefined;
		this.pressedFor = 0;
		this.still = { value: Number.NaN, since: 0 };
		this.listener.restart();
	}
	// A device that showed up later has put the first step in between.
	get interrupted() {
		return !!this.resume;
	}
	private finish() {
		this.learned = true;
		this.learnedAt = this.time;
	}
	back() {
		const { path, resume, step } = this;
		if (step === "centre" && resume) {
			this.listener.acceptNew();
			this.resume = undefined;
			this.go(resume);
		} else this.go(path[Math.max(0, path.indexOf(step) - 1)]);
	}
	// Go on, with or without what the step asked for.
	next() {
		const { path, step, target } = this;
		if (step === "centre") {
			this.startOver();
			this.measuring = true;
		} else if (step === "steer" && !this.learned && this.best)
			this.finishSteering(this.best);
		else if (step === "shifter" && target && target !== "R" && this.draft.gears)
			this.choose(this.after(leverGears));
		else if (step !== "test") this.go(path[path.indexOf(step) + 1]);
	}
	private after<Name extends Target>(order: readonly Name[]) {
		return order[order.indexOf(this.target as Name) + 1];
	}

	// What this step, or the function chosen from the list, is set to.
	get assigned() {
		const { step, target, draft } = this;
		if (target)
			return isGear(target) ? draft.gears?.[target] : draft.buttons?.[target];
		return isRole(step) ? draft[step] : undefined;
	}
	remove() {
		const { step, target, draft } = this;
		if (target && isGear(target)) {
			delete draft.gears?.[target];
			if (!Object.keys(draft.gears ?? {}).length) delete draft.gears;
		} else if (target) delete draft.buttons?.[target];
		else if (isRole(step)) delete draft[step];
		this.startOver();
	}
	// Whether going on now would keep something rather than skip the step.
	get canFinish() {
		const { step, target } = this;
		if (this.learned || step === "buttons") return true;
		return isRole(step)
			? !!this.assigned || (step === "steer" && !!this.best)
			: step !== "rotation" && !target;
	}

	hear(frame: Frame, now: number) {
		const passed = this.time ? Math.min(100, now - this.time) : 0;
		const { listener, step } = this;
		this.time = now;
		listener.hear(frame);
		if (step === "centre") {
			if (this.measuring && listener.settle(frame, now)) {
				this.go(this.resume ?? "steer");
				this.resume = undefined;
			}
		} else if (step !== "test" && listener.isNew(frame)) {
			this.go("centre");
			this.resume = step;
			this.note = t("Another device is connected.");
		} else if (!this.learned) {
			if (step === "steer") this.hearSteering(frame);
			else if (step === "rotation") this.hearRotation(frame);
			else if (isRole(step)) this.hearPedal(step, frame, passed);
			else this.hearSwitch(frame);
		}
		listener.heard(frame);
		// Leave time to read a note.
		if (this.learned && !this.note && now - this.learnedAt > reading)
			this.next();
	}
	private isStill(value: number, within = 0.03) {
		if (!(Math.abs(value - this.still.value) <= within))
			this.still = { value, since: this.time };
		return this.time - this.still.since;
	}

	private hearSteering(frame: Frame) {
		const best = this.listener.widest(frame, "steer", undefined, this.best);
		this.best = best;
		const value = best && frame.get(best.device)?.[best.axis];
		if (!best || value === undefined) return;
		if (Math.abs(value) >= 0.97 && this.isStill(value) >= steady)
			this.finishSteering(best);
	}
	private finishSteering({ axis, rest, end, device }: Found) {
		const snap = (n: number) =>
			Math.abs(n - nearest(n)) <= 0.03 ? nearest(n) : n;
		// Its buttons and settings still count when a wheel is set up again.
		const known = named(this.known(device), device);
		for (const role of roles) delete known[role];
		this.device = device;
		this.draft = {
			...known,
			...this.draft,
			steer: { axis, rest: snap(rest), end: snap(end), device },
		};
		this.finish();
	}

	// From the centre a quarter turn to the right, and held there.
	private hearRotation(frame: Frame) {
		const { steer, rotation } = this.draft;
		const value = read(frame.get(steer?.device ?? "") ?? [], steer, true, 0);
		if (Math.abs(value) < 0.05) this.centred = true;
		const waited = this.isStill(value, 0.012);
		if (!this.centred || value < 0.05 || waited < holding) return;
		this.draft.rotation = rotationFrom(value, rotation);
		this.finish();
	}

	// Pressed all the way, then released. The pedal shows its true resting
	// place after that, whichever way round it counts.
	private hearPedal(role: Role, frame: Frame, passed: number) {
		const { draft, best: prior } = this;
		const best = this.listener.widest(frame, role, draft.steer, prior);
		this.best = best;
		const value = best && frame.get(best.device)?.[best.axis];
		if (!best || value === undefined) return;
		const { axis, device, end } = best;
		if (prior?.axis !== axis || prior.device !== device) this.pressedFor = 0;
		const travel = (value - best.rest) / (end - best.rest);
		if (travel > 0.5) this.pressedFor += passed;
		if (travel > 0.2 || this.pressedFor < 100) {
			this.still.value = Number.NaN;
			return;
		}
		if (this.isStill(value) < steady) return;
		this.startOver();
		const others = roles.filter((other) => {
			const used = draft[other];
			return other !== role && used?.device === device && used.axis === axis;
		});
		const taken = others.find((other) => {
			const used = draft[other];
			return used && used.end > used.rest === end > value;
		});
		if (taken) {
			this.note = t`That is the ${pedalNames[taken as Pedal]}.`;
			return;
		}
		// Reach full travel a little early, so that jitter never costs any.
		const full = value + (end - value) * 0.97;
		draft[role] = { axis, rest: value, end: full, device };
		this.device ??= device;
		if (others.length)
			this.note = t(
				"Two pedals share one axis, so press only one at a time. The wheel's own software may offer separate pedals.",
			);
		this.finish();
	}

	private hearSwitch(frame: Frame) {
		const { target, draft, step } = this;
		const press =
			target &&
			this.listener.newPress(frame, (device, axis) =>
				roles.some((role) => {
					const used = draft[role];
					return used?.device === device && used.axis === axis;
				}),
			);
		if (!press) return;
		const inList = step === "buttons" || step === "test";
		this.note = "";
		const gear = leverGears.find((name) => {
			const own = draft.gears?.[name];
			return name !== target && own && sameSwitch(own, press);
		});
		if (gear) {
			this.note = t`That is gear ${gear}.`;
			return;
		}
		// A button does one thing only.
		const buttons = { ...draft.buttons };
		for (const name of Object.keys(buttons) as Action[]) {
			const own = buttons[name];
			if (name === target || !own || !sameSwitch(own, press)) continue;
			delete buttons[name];
			if (inList)
				this.note = t`This button no longer does “${actions[name].label}”.`;
		}
		if (isGear(target)) draft.gears = { ...draft.gears, [target]: press };
		else buttons[target] = press;
		draft.buttons = buttons;
		this.device ??= press.device;
		this.target =
			step === "paddles"
				? this.after(paddles)
				: step === "shifter"
					? this.after(leverGears)
					: undefined;
		if (!this.target && !inList) this.finish();
	}

	// What the picture shows: degrees at the rim and the travel of each pedal.
	// A control that is still being learned already moves.
	view(frame: Frame) {
		const { draft, step } = this;
		const { steer, ...pedals } = wheelAxes(
			({ device = "" }) => frame.get(device) ?? [],
			draft,
		);
		const live = { ...pedals, clutch: pedals.clutch ?? 0 };
		let turn = draft.steer ? steer * halfTurn(draft) : 0;
		if (isRole(step) && !draft[step]) {
			const travel = this.listener.travel(frame, step, draft.steer);
			if (step === "steer") turn = travel * halfTurn();
			else live[step] = Math.abs(travel);
		}
		return { ...live, turn };
	}
	isDown(press: Press | undefined, frame: Frame) {
		return !!press && pressed(frame.get(press.device ?? "") ?? [], press);
	}

	// The finished setup. Controls of the device itself need not name it.
	get result(): Mapping {
		return unnamed(this.draft, this.device);
	}
}

const pedalNames = {
	accelerator: "throttle",
	brake: "brake",
	clutch: "clutch",
};
type Pedal = keyof typeof pedalNames;

// Give every control of a setup the device it belongs to, or take away the
// name of the device that the setup is saved for.
function eachControl(
	mapping: Mapping,
	change: <Control extends { device?: string }>(control: Control) => Control,
): Mapping {
	const all = <Group extends object>(group: Group) =>
		Object.fromEntries(
			Object.entries(group).map(([name, control]) => [name, change(control)]),
		) as Group;
	const copy = { ...mapping };
	for (const role of roles) {
		const control = copy[role];
		if (control) copy[role] = change(control);
	}
	if (copy.buttons) copy.buttons = all(copy.buttons);
	if (copy.gears) copy.gears = all(copy.gears);
	return copy;
}
const named = (mapping: Mapping, main: string) =>
	eachControl(mapping, (control) => ({ device: main, ...control }));
const unnamed = (mapping: Mapping, main?: string) =>
	eachControl(mapping, (control) => {
		const { device, ...own } = control;
		return (device === main ? own : control) as typeof control;
	});
