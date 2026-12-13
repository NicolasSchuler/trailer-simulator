import { Dynamics } from "./dynamics.ts";
import { trailerProfiles } from "./profile.ts";
import {
	advance,
	angle,
	carHalfTrack,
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
	hands: boolean;
	motion: boolean;
}
export function dimensions(type: TrailerType) {
	return [
		["wheelbase", "Car wheelbase", 2.4, 3.05],
		["overhang", "Rear axle to hitch", 0.85, 1.3],
		[
			"drawbar",
			type === "horse" ? "Hitch to axle midpoint" : "Hitch to axle",
			2.4,
			3.9,
		],
		["width", "Overall width", 1.86, 2.14],
		[
			"height",
			type === "utility" ? "Sideboard height" : "Roof height",
			type === "utility" ? 0.9 : 1.65,
			type === "utility" ? 1.5 : 3.2,
		],
		["carMass", "Loaded car", 1200, 2500],
		["mass", "Loaded trailer", 200, 2200],
	] as const;
}
export const adjustments = [
	["fov", "Field of view", 50, 82, "°"],
	["seatHeight", "Seat height", -8, 8, "cm"],
	["seatForward", "Seat forward", -8, 8, "cm"],
	["leftYaw", "Left · outward", -8, 12, "°"],
	["leftPitch", "Left · up", -12, 6, "°"],
	["rightYaw", "Right · outward", -8, 12, "°"],
	["rightPitch", "Right · up", -12, 6, "°"],
	["curvature", "Convexity", 0, 100, "%"],
] as const;

export function restoreSetup(data: unknown, reduceMotion = false): Setup {
	const obj = (data ?? {}) as Partial<Setup>;
	const raw = obj.d;
	const type =
		typeof raw?.trailerType === "string" &&
		Object.hasOwn(trailerProfiles, raw.trailerType)
			? raw.trailerType
			: "box";
	const d = { ...trailerProfiles[type].d };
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
	view.handOverHand = obj.view?.handOverHand !== false;
	d.extendedMirrors = view.extended;
	return {
		d,
		view,
		sport: obj.sport === true,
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
			2 * Math.hypot(d.wheelbase, d.wheelbase / Math.tan(lock) + carHalfTrack),
		bend: Math.abs(angle(p.trailer - p.yaw) / rad),
		stop,
		tap,
	};
}
