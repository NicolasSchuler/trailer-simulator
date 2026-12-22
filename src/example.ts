import { type Route, type Sample, sampleStep } from "./course.ts";
import { pedalSpeed } from "./drivetrain.ts";
import { ahead, back } from "./pace.ts";
import {
	clamp,
	type Dimensions,
	rad,
	stationaryWheels,
	type WheelTravel,
	wheelTravel,
} from "./rig.ts";

const handSpeed = 11 * rad; // a second at the front wheels, 165° at the rim
const softly = 0.35; // m/s²
const standing = 0.12; // m/s at either end, so that the example gets going

interface Moment {
	sample: Sample;
	wheels: WheelTravel;
	speed: number; // m/s
	turning: number; // of the front wheels, per second
}

// The example drive along the path of an exercise: where the rig is at any
// point, and how fast a careful driver passes there.
export class Example {
	private readonly path: readonly Sample[];
	private readonly direction: number;
	private readonly d: Dimensions;
	private readonly attached: boolean;
	private readonly speeds: readonly number[];
	private readonly wheels = [stationaryWheels()];

	constructor({ path, direction }: Route, d: Dimensions, attached: boolean) {
		this.path = path;
		this.direction = direction;
		this.d = d;
		this.attached = attached;
		const pace = direction < 0 ? back : ahead;
		this.speeds = speedsAlong(path, pace * pedalSpeed(direction));
	}

	// Exactly on a point of the path, so that a handover starts from its values.
	at(position: number): Moment {
		const i = Math.round(position);
		// Add up the turns of the wheels as far as anybody has looked.
		for (let j = this.wheels.length; j <= i; j++)
			this.wheels.push(this.roll(j - 1, this.path[j]));
		return {
			sample: this.path[i],
			wheels: this.wheels[i],
			speed: 0,
			turning: 0,
		};
	}

	// On the move, also between two points.
	passing(position: number): Moment {
		const i = Math.min(Math.floor(position), this.path.length - 2);
		const from = this.path[i];
		const to = this.path[i + 1];
		const mix = (a: number, b: number) => a + (b - a) * (position - i);
		const sample = {
			x: mix(from.x, to.x),
			z: mix(from.z, to.z),
			yaw: mix(from.yaw, to.yaw),
			trailer: mix(from.trailer, to.trailer),
			steer: mix(from.steer, to.steer),
			distance: mix(from.distance, to.distance),
		};
		const speed = mix(this.speeds[i], this.speeds[i + 1]);
		this.at(i);
		return {
			sample,
			wheels: this.roll(i, sample),
			speed,
			turning: ((to.steer - from.steer) / sampleStep) * speed,
		};
	}

	private roll(from: number, to: Sample) {
		const start = this.path[from];
		return wheelTravel(
			this.wheels[from],
			start,
			to,
			this.direction * (to.distance - start.distance),
			this.d,
			this.attached,
		);
	}
}

// The hands turn the wheel no faster than a calm driver would, and the car
// slows down for them.
function speedsAlong(path: readonly Sample[], pace: number) {
	const last = path.length - 1;
	const at = (i: number) => path[clamp(i, 0, last)];
	const speeds = path.map((_, i) => {
		const turned = Math.abs(at(i + 2).steer - at(i - 2).steer);
		const fastest = (handSpeed * 4 * sampleStep) / turned;
		return Math.min(pace, turned ? fastest : Infinity);
	});
	speeds[0] = speeds[last] = standing;
	const soften = (i: number, neighbour: number) => {
		const reachable = Math.sqrt(
			speeds[neighbour] ** 2 + 2 * softly * sampleStep,
		);
		speeds[i] = Math.min(speeds[i], reachable);
	};
	for (let i = 1; i <= last; i++) soften(i, i - 1);
	for (let i = last - 1; i >= 0; i--) soften(i, i + 1);
	return speeds;
}
