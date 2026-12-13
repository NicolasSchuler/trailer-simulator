// Plan view, metres, seconds and radians. Forward is -Z. Positive angles turn right.
export interface Point {
	x: number;
	z: number;
}
export interface Pose extends Point {
	yaw: number;
}
export interface Rig extends Pose {
	trailer: number;
}
export type TrailerType = "box" | "utility" | "covered" | "caravan" | "horse";
export interface Dimensions {
	wheelbase: number;
	overhang: number; // car rear axle to ball
	drawbar: number; // ball to axle or centre of a balanced tandem
	width: number; // overall trailer width
	trailerType?: TrailerType;
	height?: number; // trailer roof or open sideboard above the road, metres
	mass?: number; // loaded trailer, kg
	carMass?: number; // loaded tow car, kg
	braked?: boolean; // trailer overrun brake
	extendedMirrors?: boolean;
}

export const standard: Dimensions = {
	wheelbase: 2.73,
	overhang: 1.07,
	drawbar: 3.1,
	width: 1.98,
};
export const carWidth = 1.84;
export const carHalfTrack = 0.796;
export const trailerHalfTrack = (d: Dimensions) => d.width / 2 - 0.102;
export const carTyreRadius = 0.329;
export const trailerTyreRadius = 0.301;
// Tandem tyres on the same side share longitudinal rolling distance.
// The lateral scrub from their opposing offsets enters the force model.
export const axleOffset = (d: Dimensions) =>
	d.trailerType === "horse" ? 0.355 : 0;
export const rad = Math.PI / 180;
export const lock = 35 * rad;
export const steeringRatio = 15;
export const handwheelDegrees = (roadAngle: number) =>
	Math.round((roadAngle / rad) * steeringRatio);
export const dt = 1 / 120;
export const clamp = (x: number, min: number, max: number) =>
	Math.min(max, Math.max(min, x));
export const towards = (x: number, target: number, step: number) =>
	x + clamp(target - x, -step, step);
export const angle = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
export function offset(p: Pose, right: number, back: number): Point {
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	return { x: p.x + right * c - back * s, z: p.z + right * s + back * c };
}
export const ball = (p: Pose, d: Dimensions) => offset(p, 0, d.overhang);
export function axle(p: Rig, d: Dimensions): Pose {
	const hitch = { ...ball(p, d), yaw: p.trailer };
	return { ...offset(hitch, 0, d.drawbar), yaw: p.trailer };
}

// The hitch moves sideways when the car rotates. Project its velocity onto
// the trailer's lateral axis to obtain trailer yaw per metre of car travel.
export function trailerRate(bend: number, k: number, d: Dimensions) {
	return (-Math.sin(bend) - d.overhang * k * Math.cos(bend)) / d.drawbar;
}

// Integrate over signed rear-axle travel. Exact circular arc for the tractor,
// fourth-order Runge-Kutta for the trailer with constant steering over a step.
export function advance(
	p: Rig,
	steer: number,
	travel: number,
	d: Dimensions,
): Rig {
	const k = Math.tan(steer) / d.wheelbase;
	const turn = k * travel;
	const half = turn / 2;
	const chord =
		Math.abs(half) < 1e-8 ? travel : (travel * Math.sin(half)) / half;
	const bend = p.trailer - p.yaw;
	const slope = (a: number) => travel * trailerRate(a, k, d) - turn;
	const a = slope(bend),
		b = slope(bend + a / 2),
		c = slope(bend + b / 2),
		e = slope(bend + c);
	return {
		x: p.x + chord * Math.sin(p.yaw + half),
		z: p.z - chord * Math.cos(p.yaw + half),
		yaw: p.yaw + turn,
		trailer: p.trailer + turn + (a + 2 * b + 2 * c + e) / 6,
	};
}

// Signed rolling distances, in metres. The car's wheels are stored by side,
// rear then front. The trailer's axle is also ordered from left to right.
export interface WheelTravel {
	car: number[];
	trailer: number[];
}
export function stationaryWheels(): WheelTravel {
	return { car: [0, 0, 0, 0], trailer: [0, 0] };
}
export function wheelTravel(
	previous: WheelTravel,
	before: Rig,
	after: Rig,
	travel: number,
	d: Dimensions,
	attached: boolean,
): WheelTravel {
	const turn = angle(after.yaw - before.yaw);
	const left = travel + carHalfTrack * turn;
	const right = travel - carHalfTrack * turn;
	const front = (rear: number) =>
		Math.sign(travel) * Math.hypot(rear, d.wheelbase * turn);
	const car = [
		previous.car[0] + left,
		previous.car[1] + front(left),
		previous.car[2] + right,
		previous.car[3] + front(right),
	];
	if (!attached) return { car, trailer: previous.trailer };
	const trailerTurn = angle(after.trailer - before.trailer);
	// Project the actual hitch motion onto the trailer's forward axis at
	// the midpoint of the step, then account for each tyre's radius of turn.
	const bend = before.trailer - before.yaw + (trailerTurn - turn) / 2;
	const centre = travel * Math.cos(bend) - d.overhang * turn * Math.sin(bend);
	const difference = trailerHalfTrack(d) * trailerTurn;
	return {
		car,
		trailer: [
			previous.trailer[0] + centre + difference,
			previous.trailer[1] + centre - difference,
		],
	};
}

const rearOverhang = {
	box: 1.36,
	utility: 1.04,
	covered: 1.28,
	caravan: 1.86,
	horse: 1.54,
};
export function body(d: Dimensions) {
	return {
		carFront: d.wheelbase + 0.87,
		carBack: d.overhang - 0.18,
		boxFront: d.drawbar - 1.24,
		boxBack: rearOverhang[d.trailerType ?? "box"],
	};
}

export function outline(p: Pose, width: number, front: number, back: number) {
	return [
		offset(p, -width / 2, -front),
		offset(p, width / 2, -front),
		offset(p, width / 2, back),
		offset(p, -width / 2, back),
	];
}

export const brakingDeceleration = 4.7;
