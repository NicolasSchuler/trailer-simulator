import type { Action } from "./actions.ts";
import type { Gear } from "./drivetrain.ts";
import { clamp, lock, rad, steeringRatio } from "./rig.ts";

// One analogue control with its value at rest and fully applied. Axes count
// from 0. Pressure-sensitive buttons, such as the triggers that Xbox wheels
// use for their pedals, follow from `buttonAxis` on.
export interface Binding {
	axis: number;
	rest: number;
	end: number;
	device?: string; // another USB device, for example separate pedals
}
export const buttonAxis = 100;

// A switch. Most browsers report a D-pad as one "hat" axis with eight steps
// clockwise from up. A lever counts as pressed past half its travel.
export type Press =
	| { button: number; device?: string }
	| { hat: number; step: number; device?: string }
	| Binding;

export const roles = ["steer", "accelerator", "brake", "clutch"] as const;
export type Role = (typeof roles)[number];
export const leverGears = ["1", "2", "3", "4", "5", "6", "R"] as const;
export type LeverGear = Extract<Gear, (typeof leverGears)[number]>;

// Personal settings. Leave them out for defaults that suit most wheels.
export interface Feel {
	rotation?: number; // stop to stop, degrees
	deadZone?: number; // share of the way from the centre to the stop
	linearity?: number; // share of that way which turns the car one to one
	brakeResponse?: number; // 1 is linear, higher values react earlier
	throttleResponse?: number;
	vibration?: boolean;
}
export interface Mapping extends Partial<Record<Role, Binding>>, Feel {
	buttons?: Partial<Record<Action, Press>>;
	gears?: Partial<Record<LeverGear, Press>>; // H-pattern, one switch per gear
}
export interface Wheel extends Mapping {
	index: number; // gamepad port, which can change with every connection
}

export function gamepads() {
	try {
		return navigator.getGamepads?.() ?? [];
	} catch {
		// Embedded or restricted contexts can deny the gamepad API. All
		// keyboard and pointer controls must continue to work in that case.
		return [];
	}
}

// Keep the widest movement of a single gesture relative to the actual
// neutral. Hardware pedals sometimes sit at +1 and travel to -1, sometimes
// use half an axis. An axis without a known start (NaN) is left out.
export function learn(
	start: readonly number[],
	axes: readonly number[],
	prior?: Binding,
) {
	let best = prior;
	for (let i = 0; i < Math.min(start.length, axes.length); i++) {
		const range = Math.abs(axes[i] - start[i]);
		if (range > Math.max(0.35, best ? Math.abs(best.end - best.rest) : 0))
			best = { axis: i, rest: start[i], end: axes[i] };
	}
	return best;
}
// Usual dead zones around the centre of a wheel and at the top of a pedal.
export const centreSlack = 0.008;
const pedalSlack = 0.035;
export function read(
	axes: readonly number[],
	binding?: Binding,
	signed = false,
	deadZone = signed ? centreSlack : pedalSlack,
) {
	if (!binding) return 0;
	const { axis, rest, end } = binding;
	const fraction = (axes[axis] - rest) / (end - rest);
	if (!Number.isFinite(fraction)) return 0;
	const value = clamp((Math.abs(fraction) - deadZone) / (1 - deadZone), 0, 1);
	return (
		(signed ? Math.sign(fraction) : 1) * (signed || fraction > 0 ? value : 0)
	);
}

// The eight directions spread evenly over -1 to 1. At rest a hat reads
// beyond 1.
export function hatStep(value: number) {
	const position = (value + 1) * 3.5;
	const step = Math.round(position);
	return step >= 0 && step <= 7 && Math.abs(position - step) < 0.05
		? step
		: undefined;
}
export function pressed(axes: readonly number[], press: Press) {
	if ("button" in press) return axes[buttonAxis + press.button] > 0.5;
	if ("hat" in press) {
		const step = hatStep(axes[press.hat]);
		// A diagonal presses both of its neighbours.
		return (
			step !== undefined && [0, 1, 7].includes((step - press.step + 8) % 8)
		);
	}
	return read(axes, press) > 0.5;
}

// Full throttle and full braking stay reachable whatever the response.
const respond = (value: number, response = 1) => value ** (1 / response);

export function wheelAxes(
	source: readonly number[] | ((binding: Binding) => readonly number[]),
	wheel: Mapping,
) {
	const value = (role: Role, signed = false, deadZone?: number) => {
		const binding = wheel[role];
		if (!binding) return 0;
		const axes = typeof source === "function" ? source(binding) : source;
		return read(axes, binding, signed, deadZone);
	};
	return {
		steer: value("steer", true, wheel.deadZone),
		accelerator: respond(value("accelerator"), wheel.throttleResponse),
		brake: respond(value("brake"), wheel.brakeResponse),
		clutch: wheel.clutch ? value("clutch") : undefined,
	};
}

// A foot feels where a real clutch bites, but not on a game pedal. Between 20
// and 80 % of its travel the pedal therefore only crosses the bite zone, which
// leaves room to pull away at idle.
export const clutchTravel = (pedal: number) =>
	pedal < 0.2
		? 2.4 * pedal
		: pedal < 0.8
			? 0.48 + (0.22 * (pedal - 0.2)) / 0.6
			: Math.min(1, 0.7 + 2 * (pedal - 0.8));

// The car's own wheel turns this far to either side, in degrees.
const fullTurn = (lock * steeringRatio) / rad;
export const turnsLikeCar = (feel: Feel) => halfTurn(feel) >= fullTurn;
// The same for a real one. Most wheels turn 900° from stop to stop.
export const halfTurn = ({ rotation = 900 }: Feel = {}) => rotation / 2;
// A wheel with less travel than the car's matches it one to one around the
// centre. The rest of its travel quickens so that its stop is still full lock.
// The default keeps as much one to one as possible without ever turning the
// car more than twice as fast as the driver.
export const defaultLinearity = (feel?: Feel) =>
	clamp(3 - (2 * fullTurn) / halfTurn(feel), 0, 1);

// Angle of the front wheels for a wheel position from -1 to 1.
export function steeringAngle(position: number, feel: Feel = {}) {
	const { linearity = defaultLinearity(feel) } = feel;
	const half = halfTurn(feel);
	const turn = Math.abs(position) * half;
	const matched = half * linearity;
	const quickened =
		half < fullTurn && turn > matched
			? (fullTurn - half) * ((turn - matched) / (half - matched)) ** 2
			: 0;
	const share = Math.min(1, (turn + quickened) / fullTurn);
	return Math.sign(position) * share * lock;
}

// Use short, bounded rumble bursts only on controllers exposing the browser
// haptic actuator. No raw device reports or assumption of wheel torque.
export class Feedback {
	private next = 0;
	private enabled = true;
	private last?: string;
	get unsupported() {
		return !this.enabled;
	}
	pulse(
		device: Gamepad | undefined,
		now: number,
		scrub: number,
		rough: number,
		impact: boolean,
	) {
		const id = device ? `${device.index}:${device.id}` : undefined;
		if (id !== this.last) {
			this.enabled = true;
			this.last = id;
		}
		const actuator = device?.vibrationActuator;
		if (!this.enabled || !actuator?.playEffect || now < this.next) return;
		const weak = clamp(rough * 0.4 + scrub * 0.1, 0, 0.42);
		const strong = impact ? 0.6 : clamp(scrub * 0.14, 0, 0.24);
		if (strong + weak < 0.035) return;
		this.next = now + 85;
		const fail = () => {
			if (this.last === id) this.enabled = false;
		};
		try {
			void actuator
				.playEffect("dual-rumble", {
					duration: 90,
					startDelay: 0,
					weakMagnitude: weak,
					strongMagnitude: strong,
				})
				.catch(fail);
		} catch {
			fail();
		}
	}
}
