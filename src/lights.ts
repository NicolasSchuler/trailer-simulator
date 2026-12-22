import { MeshStandardMaterial } from "three";
import type { FaultName } from "./faults.ts";
import type { RoadDynamics } from "./road-dynamics.ts";
import type { Command, Session } from "./session.ts";

const functions = {
	tail: ["#8f0413", "#ff1017"],
	brake: ["#850517", "#ff1510"],
	reverse: ["#bdc9ce", "#feffff"],
	left: ["#b15b0a", "#ff8600"],
	right: ["#b15b0a", "#ff8600"],
	fog: ["#8b0912", "#ff120b"],
	front: ["#bfc9d3", "#fffded"],
	position: ["#b5c3c9", "#f4ffff"],
	plate: ["#889096", "#fffce4"],
	side: ["#e88809", "#ff9808"],
};
export type Lamps = Record<keyof typeof functions, MeshStandardMaterial>;
export function lamps() {
	const bank = {} as Lamps;
	for (const name of Object.keys(functions) as (keyof Lamps)[]) {
		const [color, emissive] = functions[name];
		bank[name] = new MeshStandardMaterial({
			color,
			emissive,
			emissiveIntensity: 0,
			roughness: 0.21,
			metalness: 0.26,
		});
	}
	return bank;
}
export interface Lights {
	beam: boolean;
	fog: boolean;
	brake: boolean;
	reverse: boolean;
	signal: number;
}
export const dark = (): Lights => ({
	beam: false,
	fog: false,
	brake: false,
	reverse: false,
	signal: 0,
});
// All warning lamps and the relay follow one flasher. Start on a lit phase
// whenever the direction changes, including during a pre-drive bulb test.
export class Flasher {
	selected = 0;
	private start = 0;
	pulse(signal: number, nowMs: number) {
		if (signal !== this.selected) {
			this.start = nowMs;
			this.selected = signal;
		}
		return (nowMs - this.start) % 680 < 340 ? signal : 0;
	}
}
// Releasing the drive key applies the simulator's automatic brake. The
// opposite direction pedal also applies it until the rig comes to rest.
// The speed governor brakes when the driver reduces an analogue trigger or
// selects creep. Use signed acceleration so this also works in reverse. Easing
// off is not braking: electric cars have to light their brake lamps only when
// they slow down by more than 1.3 m/s² on their own (UN Regulation 13-H).
const easingOff = 1.3; // m/s²
export function stopLamps(
	speed: number,
	pedal: number,
	brake: boolean,
	watching: boolean,
	acceleration = 0,
) {
	return (
		!watching &&
		(brake ||
			(speed !== 0 && pedal * speed <= 0) ||
			Math.sign(speed) * acceleration < -easingOff)
	);
}
// The lamps that driving itself switches on. On the open road only the brake
// pedal lights the brake lamps: a car that rolls out slows down as well, but
// the driver behind sees no lamp.
export function drivingLamps(
	s: Session,
	command: Command,
): Pick<Lights, "signal" | "brake" | "reverse"> {
	const { dynamics, watching } = s;
	const pressed = s.road
		? (dynamics as RoadDynamics).brakeLevel > 0
		: dynamics.gear && !watching
			? command.brake
			: stopLamps(
					s.speed,
					command.pedal,
					command.brake,
					watching,
					dynamics.longitudinal,
				);
	return {
		signal: s.indicator,
		brake: s.instructorBrake || pressed,
		reverse: s.gear === "R",
	};
}

// Cars with a tow bar can run through the lamps on their own, so that one
// person can check them from behind. Each one stays on for three flashes. The
// marks say where to look.
export const lampTest: readonly {
	name: string;
	lamps: Partial<Lights>;
	marks: readonly FaultName[];
}[] = [
	{
		name: "tail lamps and number plate",
		lamps: { beam: true },
		marks: ["leftTail", "rightTail", "plate"],
	},
	{ name: "left indicator", lamps: { signal: -1 }, marks: ["left"] },
	{ name: "right indicator", lamps: { signal: 1 }, marks: ["right"] },
	{
		name: "brake lamps",
		lamps: { beam: true, brake: true },
		marks: ["leftBrake", "rightBrake"],
	},
	{
		name: "reversing lamps",
		lamps: { reverse: true },
		marks: ["leftReversing", "rightReversing"],
	},
	{ name: "rear fog lamp", lamps: { beam: true, fog: true }, marks: ["fog"] },
];
export const testedLamp = (nowMs: number) =>
	lampTest[Math.floor(nowMs / 2040) % lampTest.length];
// The trailer has just been plugged in and its lamps have not been checked.
export const testingLamps = (s: Session) =>
	s.rigWork && s.procedure.available.includes("Check trailer lights");

export function illuminate(
	b: Lamps,
	l: Lights,
	powered: boolean,
	car: boolean,
) {
	const level = (key: keyof Lamps, enabled: boolean, power = 1.35) => {
		b[key].emissiveIntensity = powered && enabled ? power : 0;
	};
	level("tail", l.beam, 0.48);
	level("front", l.beam && car, 2);
	level("position", l.beam);
	level("side", l.beam, 0.86);
	level("plate", l.beam);
	level("brake", l.brake, 2.38);
	level("reverse", l.reverse, 1.8);
	level("left", l.signal === -1 || l.signal === 2, 1.72);
	level("right", l.signal === 1 || l.signal === 2, 1.72);
	level("fog", l.fog && l.beam, 2.4);
}
