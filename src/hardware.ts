import { type Action, actions } from "./actions.ts";
import type { Gear } from "./drivetrain.ts";
import {
	type Binding,
	buttonAxis,
	gamepads,
	leverGears,
	type Mapping,
	type Press,
	pressed,
	roles,
	type Wheel,
	wheelAxes,
} from "./wheel.ts";
import {
	deviceKey,
	deviceName,
	gamepadButtons,
	isKnownWheel,
	knownRotation,
	preset,
	pressName,
} from "./wheel-profiles.ts";
import {
	buttonActions,
	loadMappings,
	parseMapping,
	saveMappings,
} from "./wheel-store.ts";

// One connected device. `axes` holds every analogue value by its number in a
// binding. Browsers report 0 for an axis until it first moves, although a
// released pedal may rest at +1, so an axis stays unknown (NaN) until then.
interface Port {
	index: number;
	key: string;
	name: string;
	pad: Gamepad;
	axes: readonly number[];
	mapping?: Mapping;
	wheel?: Wheel;
	heard: boolean[];
	calm: readonly number[]; // where everything was when it was last used
	used: boolean;
}

const isWheel = (mapping?: Mapping) =>
	!!mapping && roles.some((role) => mapping[role]);
const isStandard = (pad: Gamepad) => pad.mapping === "standard";
// Gamepads and a few wheels work without any setup.
const layout = (pad: Gamepad) =>
	isStandard(pad)
		? { buttons: gamepadButtons }
		: preset(pad.id, pad.axes.length);

function values(pad: Gamepad, heard: boolean[]) {
	const axes = pad.axes.map((value, i) => {
		if (value) heard[i] = true;
		return heard[i] ? value : Number.NaN;
	});
	pad.buttons.forEach((button, i) => {
		axes[buttonAxis + i] = button.value;
	});
	return axes;
}

// Finds the wheel or gamepad the driver is using, whichever port it is on, and
// turns its buttons into actions. An unknown device never gets control.
export class Hardware {
	device?: Gamepad;
	wheel?: Wheel;
	name?: string;
	shifter?: Gear; // position of an H-pattern lever, N between the gears
	held: ReadonlySet<Action> = new Set();
	ports: readonly Port[] = [];
	muted = false; // while the setup window waits for a button to be pressed
	private active?: Port;
	private chosen?: { index: number; id: string };
	private pinned?: Wheel;
	private presses: Action[] = [];
	private stored?: Map<string, Mapping>;

	private get saved() {
		this.stored ??= loadMappings();
		return this.stored;
	}
	// Presses since the last call. Actions that last while held are left out.
	take() {
		const presses = this.presses.splice(0);
		return this.muted ? [] : presses;
	}
	release() {
		this.presses.length = 0;
	}
	// Use one mapping on one port, whatever is connected there.
	pin(wheel?: Wheel) {
		this.pinned = this.wheel = wheel;
	}

	// What is known about a device before its owner has set it up.
	defaults(key: string): Mapping {
		const port = this.find(key);
		return (port && layout(port.pad)) ?? { rotation: knownRotation(key) };
	}
	// Returns whether the browser could store it. It counts from now on in any
	// case, and the wheel steers again once the driver has let go of it.
	save(key: string, data: Mapping) {
		const mapping = parseMapping(data);
		if (!mapping) return false;
		// Set it again to make it the most recent one.
		this.saved.delete(key);
		this.saved.set(key, mapping);
		for (const port of this.ports) this.assign(port);
		const port = this.find(key);
		if (port) this.chosen = { index: port.index, id: port.pad.id };
		this.active = undefined;
		return saveMappings(this.saved);
	}
	// A device drives with its owner's setup, or else with a known layout.
	private assign(port: Port) {
		const { key, index, pad } = port;
		const mapping = this.saved.get(key) ?? layout(pad);
		port.mapping = mapping;
		port.wheel = isWheel(mapping) ? { ...mapping, index } : undefined;
	}

	// Read every connected device. The setup listens to all of them.
	listen() {
		const ports: Port[] = [];
		for (const [index, pad] of gamepads().entries()) {
			if (!pad?.connected) continue;
			let port = this.ports.find((p) => p.index === index);
			if (port?.pad.id !== pad.id) {
				port = {
					index,
					key: deviceKey(pad.id),
					name: deviceName(pad.id),
					pad,
					axes: [],
					heard: [],
					calm: [],
					used: false,
				};
				this.assign(port);
			}
			const { calm } = port;
			port.pad = pad;
			port.axes = values(pad, port.heard);
			port.used = port.axes.some((n, i) => Math.abs(n - calm[i]) > 0.4);
			port.calm = port.used
				? port.axes
				: port.axes.map((n, i) => (Number.isFinite(calm[i]) ? calm[i] : n));
			ports.push(port);
		}
		this.ports = ports;
		return ports;
	}
	find(key: string) {
		return this.ports.find((port) => port.key === key);
	}
	private areConnected(parts: readonly ({ device?: string } | undefined)[]) {
		return parts.every((part) => !part?.device || !!this.find(part.device));
	}
	// Separate pedals have to be there too, or nobody could stop the car.
	isComplete(wheel: Wheel) {
		return this.areConnected(roles.map((role) => wheel[role]));
	}
	private isUsable({ wheel, pad }: Port) {
		return wheel ? this.isComplete(wheel) : isStandard(pad);
	}
	private choose() {
		const usable = this.ports.filter((port) => this.isUsable(port));
		const current = usable.find(
			(p) => p.index === this.chosen?.index && p.pad.id === this.chosen.id,
		);
		if (current?.used) return current;
		// Picking up another device hands over to it. Pedals and shifters that
		// belong to the wheel in use do not count.
		const { wheel } = current ?? {};
		const parts = wheel
			? [
					...roles.map((role) => wheel[role]),
					...Object.values(wheel.buttons ?? {}),
					...Object.values(wheel.gears ?? {}),
				].map((part) => part?.device)
			: [];
		return (
			usable.find((port) => port.used && !parts.includes(port.key)) ??
			current ??
			usable.find((port) => port.wheel) ??
			usable[0]
		);
	}

	poll(focused: boolean) {
		const before = this.active;
		const { pinned } = this;
		// Controllers keep reporting while the user is in another window.
		if (focused) this.listen();
		const port = !focused
			? undefined
			: pinned
				? this.ports.find((p) => p.index === pinned.index)
				: this.choose();
		this.active = port;
		this.device = port?.pad;
		this.wheel = pinned ?? port?.wheel;
		this.name = port?.name;
		if (port) this.chosen = { index: port.index, id: port.pad.id };
		this.readSwitches(port === before);
	}
	// Everything assigned on the device in use.
	get mapping() {
		return this.active && (this.pinned ?? this.active.mapping);
	}
	private readSwitches(known: boolean) {
		const { mapping } = this;
		const isDown = (press?: Press) =>
			!!press && pressed(this.from(press), press);
		const held = new Set(
			buttonActions.filter((action) => isDown(mapping?.buttons?.[action])),
		);
		// Buttons that are already down on connection are not presses.
		if (known)
			for (const action of held)
				if (!this.held.has(action) && !actions[action].hold)
					this.presses.push(action);
		this.held = held;
		// An unplugged shifter is not a lever in neutral.
		const { gears } = mapping ?? {};
		this.shifter =
			gears && this.areConnected(Object.values(gears))
				? (leverGears.find((gear) => isDown(gears[gear])) ?? "N")
				: undefined;
	}
	// The driver has just moved something on the device in control.
	get used() {
		return !!this.active?.used;
	}
	private from({ device }: { device?: string }) {
		return (device ? this.find(device) : this.active)?.axes ?? [];
	}
	// What the driver would call a switch.
	nameOf(press: Press) {
		const pad = (press.device ? this.find(press.device) : this.active)?.pad;
		return pressName(press, pad?.id, pad && isStandard(pad));
	}
	get axes() {
		return wheelAxes(
			(binding: Binding) => this.from(binding),
			(this.device && this.wheel) || {},
		);
	}

	// A device that is connected but cannot drive yet. Next to one that can, only
	// a wheel is worth mentioning.
	get idle() {
		if (this.wheel) return undefined;
		const waiting = this.ports.filter((port) => !this.isUsable(port));
		return (
			waiting.find((port) => port.wheel || isKnownWheel(port.key)) ??
			(waiting.length === this.ports.length ? waiting[0] : undefined)
		);
	}
}
