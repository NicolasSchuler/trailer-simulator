import "./wheel-setup.css";
import { actions } from "./actions.ts";
import type { Input } from "./input.ts";
import { decimal, t, texts } from "./language.ts";
import {
	centreSlack,
	defaultLinearity,
	halfTurn,
	type Mapping,
	turnsLikeCar,
} from "./wheel.ts";
import { Guide, isGear, type Target } from "./wheel-guide.ts";
import type { Frame } from "./wheel-learn.ts";
import { inStartUpMode } from "./wheel-profiles.ts";
import { buttonActions, feelLimits } from "./wheel-store.ts";
import { showWheel, wheelView } from "./wheel-view.ts";
import { gearNames, onward, words } from "./wheel-words.ts";
import type { Popup } from "./windows.ts";

// The window that sets up a steering wheel, its pedals and a shifter, or the
// buttons of any device. wheel-guide.ts decides what happens next.
type Feel = keyof typeof feelLimits;
const sliders: [name: Feel, label: string, step: number][] = texts([
	["rotation", "Rotation", 10],
	["linearity", "One to one", 5],
	["deadZone", "Dead zone", 0.5],
	["brakeResponse", "Brake response", 10],
	["throttleResponse", "Throttle response", 10],
]);
// Degrees for the rotation, per cent for the rest.
const scaleOf = (name: Feel) => (name === "rotation" ? 1 : 100);
const usual = (feel: Mapping): Record<Feel, number> => ({
	rotation: 2 * halfTurn(),
	linearity: defaultLinearity(feel),
	deadZone: centreSlack,
	brakeResponse: 1,
	throttleResponse: 1,
});

const functions = buttonActions
	.map(
		(name) => `<div class="function">
		<button type="button" class="quiet" data-target="${name}"><span>${actions[name].label}</span><b></b></button>
		<button type="button" data-remove hidden>${t("Remove")}</button>
	</div>`,
	)
	.join("");
// Laid out like the gate of the lever.
const gate = (["1", "3", "5", undefined, "2", "4", "6", "R"] as const)
	.map((gear) =>
		gear
			? `<button type="button" data-target="${gear}" aria-label="${gearNames[gear]}">${gear}</button>`
			: "<span></span>",
	)
	.join("");
const feel = sliders
	.map(([name, label, step]) => {
		const [min, max] = feelLimits[name].map((limit) => limit * scaleOf(name));
		return `<label class="line"><span>${label}</span><input type="range" data-feel="${name}" min="${min}" max="${max}" step="${step}"><output></output></label>`;
	})
	.join("");
const body = `<section id="wheelSetup">
	<div class="segmented" data-part="tabs">
		<button type="button" data-tab="wheel">${t("Wheel and pedals")}</button>
		<button type="button" data-tab="buttons">${t("Buttons and gears")}</button>
	</div>
	<div class="lesson">
		${wheelView}
		<div class="task">
			<div aria-live="polite" id="wheelTask"><h3 data-part="title"></h3><p data-part="text"></p><p data-part="note"></p></div>
			<button type="button" data-part="gamepad">${t("Change the gamepad's buttons")}</button>
			<button type="button" data-part="remove">${t("Remove")}</button>
			<div class="gate" role="group" aria-label="${t("Gears of the shifter")}">${gate}</div>
			<div class="functions">${functions}</div>
			<div data-part="feel">${feel}
				<p class="footnote" data-part="matching"></p>
				<button type="button" data-part="defaults">${t("Use defaults")}</button>
			</div>
			<label class="line" data-part="vibration"><input type="checkbox">${t("Vibrate on rough ground and contact")}</label>
		</div>
	</div>
</section>
<div class="row" id="wheelSetupRow"><button type="button" data-part="back"></button><small data-part="progress"></small><button type="button" data-part="next" aria-describedby="wheelTask" autofocus></button></div>`;

// These run with every picture, so they only touch what is different.
const write = (element: Element, text: string) => {
	if (element.textContent !== text) element.textContent = text;
};
const show = (element: HTMLElement, visible: boolean) => {
	if (element.hidden === visible) element.hidden = !visible;
};
const mark = (element: Element, name: string, value: string) => {
	if (element.getAttribute(name) !== value) element.setAttribute(name, value);
};

export function openWheelSetup(
	popup: Popup,
	input: Input,
	done: () => void,
	start?: "buttons",
) {
	const { hardware } = input;
	const known = (device: string) =>
		hardware.find(device)?.mapping ?? hardware.defaults(device);
	const current = hardware.ports.find(({ pad }) => pad === input.device);
	const isGamepad = !!current && !input.wheel;
	const onlyButtons = start === "buttons" && !!current;
	// A wheel that works already opens with its settings, anything else with
	// the first step.
	const ready = onlyButtons || input.wheel ? current?.key : undefined;
	let guide = new Guide(known, ready);
	let tab = onlyButtons ? "buttons" : "wheel";
	let stored = true;
	let asked = -Infinity; // when somebody wanted to go on without a wheel
	// How far the wheel turns is a fact and no matter of taste.
	let { rotation } = guide.draft;

	popup(onlyButtons ? t`${current.name} buttons` : "Steering wheel", body);
	const root = document.getElementById("wheelSetup") as HTMLElement;
	const row = document.getElementById("wheelSetupRow") as HTMLElement;
	const find = <E extends HTMLElement = HTMLElement>(selector: string) =>
		(root.querySelector(selector) ?? row.querySelector(selector)) as E;
	const part = (name: string) => find(`[data-part="${name}"]`);
	const all = <E extends HTMLElement = HTMLElement>(selector: string) =>
		root.querySelectorAll<E>(selector);

	const back = part("back");
	back.onclick = () => {
		const { step, interrupted } = guide;
		if (step === "test" && ready && !onlyButtons) {
			guide = new Guide(known);
			tab = "wheel";
		} else if (step === "test" && ready) done();
		else if (step !== "centre" || interrupted) guide.back();
		else if (ready) guide = new Guide(known, ready);
		else done();
	};
	const next = part("next");
	const isWaiting = () =>
		guide.step === "centre" && (guide.measuring || !hardware.ports.length);
	next.onclick = () => {
		const { step, device, result } = guide;
		if (isWaiting()) {
			asked = performance.now();
			return;
		}
		if (step !== "test") {
			guide.next();
			rotation = guide.draft.rotation;
			return;
		}
		if (stored && device) stored = hardware.save(device, result);
		else stored = true;
		if (stored) done();
	};
	for (const button of all("[data-tab]"))
		button.onclick = () => {
			tab = button.dataset.tab ?? tab;
			guide.choose();
		};
	for (const button of all("[data-target]"))
		button.onclick = () => {
			const target = button.dataset.target as Target;
			guide.choose(guide.target === target ? undefined : target);
		};
	for (const button of all("[data-remove]"))
		button.onclick = () => {
			(button.previousElementSibling as HTMLElement).focus();
			guide.remove();
			guide.choose();
		};
	part("remove").onclick = () => guide.remove();
	part("gamepad").onclick = () => openWheelSetup(popup, input, done, "buttons");
	const vibration = find<HTMLInputElement>('[data-part="vibration"] input');
	vibration.onchange = () => {
		guide.draft.vibration = vibration.checked;
	};
	const ranges = all<HTMLInputElement>("[data-feel]");
	for (const range of ranges)
		range.oninput = () => {
			const name = range.dataset.feel as Feel;
			guide.draft[name] = range.valueAsNumber / scaleOf(name);
		};
	part("defaults").onclick = () => {
		const { draft, device = "" } = guide;
		const preset = hardware.defaults(device);
		for (const [name] of sliders) delete draft[name];
		draft.rotation = (preset.steer && preset.rotation) || rotation;
	};

	function note(frame: Frame) {
		const { step, device, draft } = guide;
		if (!stored)
			return t(
				"This browser keeps no data, so the setup lasts until you close the page.",
			);
		if (guide.note) return guide.note;
		if (guide.learned)
			return step === "rotation"
				? t`${draft.rotation ?? 0}° from stop to stop.`
				: t("Got it.");
		if (step === "test" && !device)
			return t("Nothing is set up yet. Go back to try again.");
		if (step === "test" && device && !frame.has(device))
			return t("Not connected. Press any button on it.");
		if (step !== "centre") return "";
		if (!("getGamepads" in navigator))
			return t(
				"This browser cannot read steering wheels. Try Chrome, Edge or Firefox.",
			);
		if (!frame.size)
			return `${performance.now() - asked < 6000 ? `${t("No wheel found yet.")} ` : ""}${t("If it has a switch for consoles and PC, set it to PC.")}`;
		const names = hardware.ports.map(({ name }) => name).join(", ");
		return [...frame.keys()].some(inStartUpMode)
			? t`${names} runs in a basic mode. Start its maker's software first to use the full rotation and all pedals.`
			: t`Connected: ${names}`;
	}
	function drawFunctions(frame: Frame) {
		const { draft, step } = guide;
		for (const button of all("[data-target]")) {
			const target = button.dataset.target as Target;
			const press = isGear(target)
				? draft.gears?.[target]
				: draft.buttons?.[target];
			const armed = guide.target === target;
			const name = press ? hardware.nameOf(press) : t("Not set");
			mark(button, "aria-pressed", String(armed));
			button.classList.toggle("down", guide.isDown(press, frame));
			button.classList.toggle("set", !!press);
			if (isGear(target))
				mark(button, "aria-label", `${gearNames[target]}: ${name}`);
			const value = button.querySelector("b");
			if (!value) continue;
			write(value, armed ? t("Press a button…") : name);
			show(button.nextElementSibling as HTMLElement, armed && !!press);
			show(
				button.parentElement as HTMLElement,
				step !== "paddles" || target === "gearUp" || target === "gearDown",
			);
		}
	}
	function drawFeel() {
		const defaults = usual(guide.draft);
		// With as much rotation as the car's wheel there is nothing to match.
		const equal = turnsLikeCar(guide.draft);
		write(
			part("matching"),
			t(
				equal
					? "Your wheel turns as far as the car's, so both always move one to one."
					: "Up to “One to one” both wheels turn equally far. From there on the car's wheel turns faster, so that your stop is its stop.",
			),
		);
		for (const range of ranges) {
			const name = range.dataset.feel as Feel;
			if (name === "linearity")
				show(range.parentElement as HTMLElement, !equal);
			const value = (guide.draft[name] ?? defaults[name]) * scaleOf(name);
			const step = Number(range.step);
			// The slider can only show the nearest notch.
			if (Math.abs(range.valueAsNumber - value) > step / 2)
				range.value = String(value);
			const unit = name === "rotation" ? "°" : " %";
			write(
				range.nextElementSibling as Element,
				decimal(value, step < 1 ? 1 : 0) + unit,
			);
		}
	}
	function draw(frame: Frame) {
		const { step, canFinish } = guide;
		const connected = frame.size > 0;
		const last = step === "test";
		const inList = step === "buttons" || (last && tab === "buttons");
		mark(root, "data-step", step);
		mark(root, "data-learned", String(guide.learned));
		show(part("tabs"), last && !onlyButtons);
		for (const button of all("[data-tab]"))
			mark(button, "aria-pressed", String(button.dataset.tab === tab));
		const [title, text] = words(inList ? "buttons" : step, guide, connected);
		write(part("title"), title);
		show(part("title"), !onlyButtons);
		write(part("text"), text);
		write(part("note"), note(frame));

		// At a quarter turn the picture shows what to do and not what the wheel
		// does, because nobody knows yet how far it really turns.
		const view = guide.view(frame);
		showWheel(root, step === "rotation" ? { ...view, turn: 90 } : view);
		show(find(".wheelView"), !inList);
		show(find(".functions"), inList || step === "paddles");
		show(
			find(".gate"),
			step === "shifter" || (last && inList && !(onlyButtons && isGamepad)),
		);
		show(part("feel"), last && !inList);
		show(part("remove"), !guide.target && !!guide.assigned);
		show(part("gamepad"), step === "centre" && isGamepad);
		const pad = hardware.find(guide.device ?? "")?.pad;
		show(
			part("vibration"),
			last && inList === onlyButtons && !!pad?.vibrationActuator?.playEffect,
		);
		vibration.checked = !!guide.draft.vibration;
		drawFunctions(frame);
		drawFeel();

		write(back, t(last && ready && !onlyButtons ? "Set up again" : "Back"));
		write(next, stored ? onward(guide) : t("Done"));
		next.classList.toggle("action", last || step === "centre" || canFinish);
		// A button that is really disabled would lose the keyboard focus.
		mark(next, "aria-disabled", String(isWaiting()));
		write(part("progress"), last && ready ? "" : guide.place);
	}

	const tick = (now: number) => {
		// Stop once this window is closed or another one has taken its place,
		// which may be this setup again.
		const open = document.querySelector("dialog[open] #wheelSetup");
		hardware.muted = !!open;
		if (open !== root) return;
		// One that needs no setup may turn up while the first step waits for it.
		if (!ready && input.wheel && guide.step === "centre" && !guide.interrupted)
			return openWheelSetup(popup, input, done);
		const frame = new Map<string, readonly number[]>();
		for (const { key, axes } of hardware.ports)
			if (!frame.has(key)) frame.set(key, axes);
		guide.hear(frame, now);
		draw(frame);
		requestAnimationFrame(tick);
	};
	tick(performance.now());
}
