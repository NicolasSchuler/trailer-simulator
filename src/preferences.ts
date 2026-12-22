import { cars, type PaintName, paints } from "./cars.ts";
import { Dynamics } from "./dynamics.ts";
import { texts } from "./language.ts";
import { carDimensions, trailerProfiles } from "./profile.ts";
import {
	advance,
	angle,
	carOf,
	type Dimensions,
	dt,
	lock,
	rad,
	steeringRatio,
	type TrailerType,
} from "./rig.ts";
import { defaultViewSetup, type ViewSetup } from "./view-setup.ts";

export function readLocal(key: string): unknown {
	try {
		return JSON.parse(localStorage.getItem(`rangierplatz.${key}`) ?? "null");
	} catch {
		return null;
	}
}
export function writeLocal(key: string, data: unknown) {
	try {
		localStorage.setItem(`rangierplatz.${key}`, JSON.stringify(data));
		return true;
	} catch {
		return false;
	}
}
export interface Setup {
	d: Required<Dimensions>;
	view: ViewSetup;
	sport: boolean;
	paint: PaintName;
	hands: boolean;
	motion: boolean;
}
export function dimensions(type: TrailerType) {
	return texts([
		["wheelbase", "Car wheelbase", 2.4, 3.3],
		["overhang", "Rear axle to hitch", 0.85, 1.4],
		[
			"drawbar",
			trailerProfiles[type].tandem ? "Hitch to axle midpoint" : "Hitch to axle",
			2.4,
			4.4,
		],
		["width", "Overall width", 1.86, 2.2],
		[
			"height",
			type === "utility" ? "Sideboard height" : "Roof height",
			type === "utility" ? 0.9 : 1.65,
			type === "utility" ? 1.5 : 3.2,
		],
		["carMass", "Loaded car", 1100, 2800],
		["mass", "Loaded trailer", 200, 2700],
	] as const);
}
export const adjustments = texts([
	["fov", "Field of view", 50, 82, "°"],
	["seatHeight", "Seat height", -8, 8, "cm"],
	["seatForward", "Seat forward", -8, 8, "cm"],
	["leftYaw", "Left · outward", -8, 12, "°"],
	["leftPitch", "Left · up", -12, 6, "°"],
	["rightYaw", "Right · outward", -8, 12, "°"],
	["rightPitch", "Right · up", -12, 6, "°"],
	["curvature", "Wider view", 0, 100, "%"],
] as const);

export function restoreSetup(data: unknown, reduceMotion = false): Setup {
	const obj = (data ?? {}) as Partial<Setup>;
	const raw = obj.d;
	const type =
		typeof raw?.trailerType === "string" &&
		Object.hasOwn(trailerProfiles, raw.trailerType)
			? raw.trailerType
			: "box";
	const car =
		typeof raw?.car === "string" && Object.hasOwn(cars, raw.car)
			? raw.car
			: "estate";
	const d = { ...trailerProfiles[type].d, ...carDimensions(car) };
	for (const [id, , min, max] of dimensions(type)) {
		const v = raw?.[id];
		if (typeof v === "number" && v >= min && v <= max) d[id] = v;
	}
	if (typeof raw?.braked === "boolean") d.braked = raw.braked;
	const view = { ...defaultViewSetup };
	for (const [id, , min, max, unit] of adjustments) {
		const n = obj.view?.[id];
		const scale = unit === "°" ? 1 : 100;
		if (typeof n === "number" && n >= min / scale && n <= max / scale)
			view[id] = n;
	}
	view.extended = obj.view?.extended === true;
	d.extendedMirrors = view.extended;
	return {
		d,
		view,
		sport: obj.sport === true,
		paint:
			typeof obj.paint === "string" && Object.hasOwn(paints, obj.paint)
				? obj.paint
				: obj.sport === true
					? "red"
					: "graphite",
		hands: obj.hands !== false,
		motion: typeof obj.motion === "boolean" ? obj.motion : !reduceMotion,
	};
}

// Repeatable comparisons for a closed practice course. No driver reaction time.
export function referenceRun(d: Dimensions, grip: number) {
	const engine = new Dynamics();
	engine.grip = grip;
	function run(start: number, driveSteps: number) {
		let distance = 0;
		let v = start;
		for (let i = 0; i < 5 / dt; i++) {
			const next = engine.step(
				v,
				{
					brake: driveSteps === 0,
					pedal: i < driveSteps ? -1 : 0,
					turn: 0,
					slow: false,
				},
				0,
				0,
				d,
				true,
			);
			distance += ((v + next) * dt) / 2;
			v = next;
			if (!v) break;
		}
		return Math.abs(distance);
	}
	const stop = run(8 / 3.6, 0);
	engine.reset();
	engine.grip = grip;
	const tap = run(0, Math.round(0.5 / dt));
	let p = { x: 0, z: 0, yaw: 0, trailer: 0 };
	for (let i = 0; i < 150; i++)
		p = advance(p, (120 * rad) / steeringRatio, -0.02, d);
	return {
		circle:
			2 *
			Math.hypot(
				d.wheelbase,
				d.wheelbase / Math.tan(lock) + carOf(d).halfTrack,
			),
		bend: Math.abs(angle(p.trailer - p.yaw) / rad),
		stop,
		tap,
	};
}
