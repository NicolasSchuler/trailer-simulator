import { clamp, dt, lock, rad, towards } from "./rig.ts";
import type { Command } from "./session.ts";

// Angles and rates refer to the equivalent front wheel. The steering ratio
// converts these to motion at the rim. These are tuning parameters for an
// assisted rack at parking speed, not measurements of a particular car.
const sweep = 39 * rad;
const fine = 6 * rad;
const buildup = 0.34;
const releaseTime = 0.035;

// Multipliers apply only to the driver's keyboard effort. The rack, steering
// ratio and the physical stops are identical for every input device.
export interface SteeringSetup {
	tap: number;
	sweep: number;
	returnRate: number;
}

export const defaultSteering: SteeringSetup = {
	tap: 1,
	sweep: 1,
	returnRate: 1,
};
export const steeringLimits = {
	tap: [0.3, 1.6],
	sweep: [0.65, 1.25],
	returnRate: [0, 2],
} as const;

export function steeringSetup(value: unknown): SteeringSetup {
	const result = { ...defaultSteering };
	if (!value || typeof value !== "object") return result;
	for (const key of Object.keys(result) as (keyof SteeringSetup)[]) {
		const n = (value as Partial<SteeringSetup>)[key];
		const [min, max] = steeringLimits[key];
		if (typeof n === "number" && n >= min && n <= max) result[key] = n;
	}
	return result;
}

// At road speed a few degrees are plenty. Keys and sticks then ask for a share
// of what the tyres hold, and the wheel runs back to neutral when released.
interface RoadSteering {
	limit: number; // largest useful angle at this speed
	neutral: number; // angle that follows the lane, 0 without lane help
}
const walking = 1.2; // m/s, below this the wheel behaves as in the yard
const running = 6;

export class Steering {
	road?: RoadSteering;
	setup = { ...defaultSteering };
	resistance = 1;
	centering = 1;
	angle = 0;
	rate = 0;
	private held = 0;
	private direction = 0;
	private keyboard = false;

	reset(angle = 0) {
		this.angle = clamp(angle, -lock, lock);
		this.rate = this.held = this.direction = 0;
		this.keyboard = false;
	}

	copy() {
		return Object.assign(new Steering(), this, { setup: { ...this.setup } });
	}
	restore(from: Steering) {
		Object.assign(this, from.copy());
	}

	step(command: Command, speed: number) {
		const { turn, steerTo, source } = command;
		const moving = Math.abs(speed);
		if (
			this.road &&
			speed > walking &&
			source !== "wheel" &&
			source !== "pointer"
		)
			return this.stepRoad(this.road, command, speed);
		const direction = steerTo === undefined ? Math.sign(turn) : 0;
		if (!direction || direction !== this.direction) this.held = 0;
		this.direction = direction;

		if (steerTo !== undefined) {
			this.keyboard = false;
			// A mapped physical wheel commands an angle directly. A grabbed rim
			// tracks the pointer closely, while a thumbstick or C catches up smoothly.
			const target = clamp(steerTo, -lock, lock);
			if (source === "wheel") {
				this.rate = (target - this.angle) / dt;
				this.angle = target;
				return this.angle;
			}
			const error = target - this.angle;
			const grip = source === "pointer";
			const limit = (grip ? 75 : 49) * rad;
			const desired = clamp(error / (grip ? dt : 0.047), -limit, limit);
			const effort = (grip ? 1600 : 490) * rad;
			this.rate = towards(this.rate, desired, effort * dt);
			if (
				Math.abs(error) < 0.01 * rad ||
				this.rate * dt * Math.sign(error) >= Math.abs(error)
			) {
				this.reset(target);
				return this.angle;
			}
		} else if (direction) {
			// A tap nudges the wheel. Holding the key progressively feeds it
			// through the hands. Reverse the effort immediately on countersteer.
			this.keyboard = true;
			this.held = Math.min(buildup, this.held + dt);
			const t = this.held / buildup;
			const progress = t * t * (3 - 2 * t);
			// Scale the first 120 ms by tap sensitivity. Then interpolate
			// to the long-hold rate. Even the fastest tap and slowest sweep
			// give a monotonic pull, with no sudden change in wheel speed.
			const blend = Math.max(0, (progress - 0.28) / 0.72);
			const demand =
				(fine + (sweep - fine) * progress) * this.setup.tap +
				blend * sweep * (this.setup.sweep - this.setup.tap);
			const scrub = 0.14 * Math.max(0, 1 - moving / 0.8);
			const resistance =
				1 -
				this.resistance *
					(scrub + 0.12 * Math.max(0, (direction * this.angle) / lock) ** 4);
			const desired = turn * demand * resistance;
			this.rate = towards(
				this.rate,
				desired,
				(dt * rad * (this.rate * turn < 0 ? 1050 : 280)) /
					(0.5 + this.resistance * 0.5),
			);
		} else {
			// Damping takes the last bit of motion out of the rim. Tyres at
			// rest hold the angle. Forward caster return strengthens above
			// creep speed while reverse return stays weak. Never auto-steer
			// the trailer.
			const forward =
				0.09 * Math.min(moving, 2.5) +
				0.22 * Math.max(0, Math.min(moving, 3.5) - 0.8);
			const rolling = speed > 0 ? forward : Math.min(moving, 2.5) * 0.018;
			const restoring =
				-rolling *
				this.angle *
				this.centering *
				(this.keyboard ? this.setup.returnRate : 1);
			this.rate += (restoring - this.rate) * (1 - Math.exp(-dt / releaseTime));
			if (Math.max(Math.abs(restoring), Math.abs(this.rate)) < 0.015 * rad)
				this.rate = 0;
		}

		this.angle = clamp(this.angle + this.rate * dt, -lock, lock);
		if (Math.abs(this.angle) === lock) this.rate = 0;
		return this.angle;
	}

	private stepRoad(road: RoadSteering, command: Command, speed: number) {
		const { turn, steerTo, source } = command;
		const stick = clamp((steerTo ?? 0) / lock, -1, 1);
		const share =
			source === "centre"
				? 0
				: steerTo === undefined
					? clamp(turn, -1, 1)
					: Math.sign(stick) * Math.abs(stick) ** 1.5;
		// Fade from "stays where you leave it" to "returns by itself".
		const u = clamp((speed - walking) / (running - walking), 0, 1);
		const pace = u * u * (3 - 2 * u);
		const target = clamp(road.neutral + share * road.limit, -lock, lock);
		const quick = sweep + (road.limit / 0.42 - sweep) * pace;
		const effort = share ? 1 : pace * this.centering;
		const strength =
			steerTo === undefined ? (share ? this.setup.sweep : 1) : 1.6;
		const top = Math.max(0.4 * rad, quick * strength) * Math.min(1, effort);
		const desired = clamp((target - this.angle) / 0.11, -top, top);
		this.rate = towards(this.rate, desired, (dt * Math.max(top, quick)) / 0.1);
		this.angle = clamp(this.angle + this.rate * dt, -lock, lock);
		this.held = this.direction = 0;
		this.keyboard = true;
		return this.angle;
	}
}
