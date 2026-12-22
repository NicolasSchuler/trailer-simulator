import type { Course } from "./course.ts";
import type { Dimensions, Point, Pose, Rig } from "./rig.ts";
import {
	angle,
	axle,
	axleOffset,
	ball,
	body,
	carOf,
	carOutline,
	clamp,
	offset,
	outline,
	rad,
	standard,
} from "./rig.ts";

export type Traffic = "clear" | "parked" | "tight";

// Each coordinate is the parked car's rear axle. The tight exercise moves
// stationary obstacles towards the lane and shortens the available pull-up.
export function parkedCars(course: Course, traffic: Traffic): Pose[] {
	if (traffic === "clear") return [];
	const tight = traffic === "tight";
	const car = (x: number, z: number, yaw: number) => ({ x, z, yaw });
	const north = 0,
		south = Math.PI,
		east = Math.PI / 2,
		west = -Math.PI / 2;
	switch (course) {
		case "corner":
			return [
				car(3.35, tight ? -20.5 : -23, north),
				car(tight ? -1.05 : -3.35, -10.6, south),
				car(-13.5, tight ? 0.1 : -3.35, west),
				car(tight ? -23.4 : -27, 3.35, east),
			];
		case "straight":
			return [
				car(3.35, tight ? -18.9 : -22, north),
				car(tight ? -0.1 : -3.35, -10, south),
				car(tight ? 0.04 : -3.35, -0.3, south),
				car(3.35, tight ? 10.3 : 13, north),
			];
		case "forward":
			return [
				car(tight ? 1.42 : 3.35, -8, north),
				car(-14.6, tight ? 1.77 : 3.35, east),
				car(tight ? -25.8 : -29, -2.86, west),
			];
		case "drive":
			return [
				car(-12.5, tight ? -1.15 : -3.35, west),
				car(tight ? -1.36 : -3.35, -10.6, south),
				car(tight ? -0.07 : -3.35, -25, south),
				car(3.35, tight ? -38.5 : -41, north),
			];
		default:
			return [];
	}
}

// Convex footprints have positive winding in the X-Z plane. A separating
// edge excludes every corner of the other body. Touching counts as contact.
function separates(a: Point[], b: Point[]) {
	return a.some((p, i) => {
		const q = a[(i + 1) % a.length];
		const dx = q.x - p.x,
			dz = q.z - p.z;
		return b.every((v) => dx * (v.z - p.z) - dz * (v.x - p.x) < -1e-10);
	});
}

export function overlaps(a: Point[], b: Point[]) {
	return !separates(a, b) && !separates(b, a);
}

// The two towing mirrors and the body between them form one narrow cross
// section. The clip-on glass in view-setup.ts extends the footprint of
// the original housings sideways. Kerbs pass underneath both sets.
export const mirrorExtension = 0.3145;
export function mirrors(p: Pose, d: Dimensions) {
	const { reach, z } = carOf(d).mirror;
	const housing = z - 0.113 - d.wheelbase;
	const halfWidth = reach + (d.extendedMirrors ? mirrorExtension : 0);
	return outline(p, 2 * halfWidth, -housing + 0.075, housing + 0.0935);
}

// Project the tow ball onto the part's local axes. The closest point on
// the solid part must lie within the model's 3 cm ball radius.
export const ballRadius = 0.03;
function ballGap(
	tow: Point,
	pose: Pose,
	width: number,
	front: number,
	back: number,
) {
	const dx = tow.x - pose.x,
		dz = tow.z - pose.z;
	const c = Math.cos(pose.yaw),
		s = Math.sin(pose.yaw);
	const x = dx * c + dz * s,
		z = dz * c - dx * s;
	return (
		Math.hypot(
			Math.max(0, Math.abs(x) - width / 2),
			z - clamp(z, -front, back),
		) - ballRadius
	);
}

// At 44 cm the ball is below the box's side rails. Only the underframe,
// wheels and guards, and rear bumper extend down to the ball's height.
export function ballTrailerGap(tow: Point, trailer: Pose, d: Dimensions) {
	const { boxFront, boxBack } = body(d);
	const guard = 0.5 + axleOffset(d);
	return Math.min(
		ballGap(tow, trailer, d.width - 0.566, boxFront - 0.06, boxBack - 0.06),
		ballGap(tow, trailer, d.width, guard, guard),
		ballGap(tow, trailer, d.width - 0.06, -boxBack + 0.088, boxBack),
	);
}

// Rectangular parts of the A-frame in vehicles.ts, in the trailer's own
// coordinates. Keep the two beams separate so clear space stays passable.
export function drawbar(trailer: Pose, d: Dimensions) {
	const socket = { ...offset(trailer, 0, -d.drawbar), yaw: trailer.yaw };
	const beams = [-1, 1].map((side) => ({
		pose: {
			...offset(socket, side * 0.394, 1.14),
			yaw: socket.yaw - side * 0.52,
		},
		width: 0.093,
		front: 0.805,
		back: 0.805,
	}));
	return [
		{ pose: socket, width: 0.096, front: 0.046, back: 0.154 },
		{ pose: socket, width: 0.15, front: -0.08, back: 0.63 },
		{
			pose: { ...offset(socket, 0.154, 0.635), yaw: socket.yaw },
			width: 0.129,
			front: 0.09,
			back: 0.09,
		},
		...beams,
	];
}

// Actual geometric contact between the coupled tow car and the trailer's
// A-frame beams, damper/jockey assembly or box body.
export const jackknifed = "Trailer jack-knifed"; // as the driver reads it
export function hitchContact(p: Rig, d: Dimensions) {
	if (Math.abs(angle(p.trailer - p.yaw)) > 110 * rad) return true;
	const size = body(d);
	const car = carOutline(p, d);
	const trailer = axle(p, d);
	const box = outline(trailer, d.width, size.boxFront, size.boxBack);
	if (overlaps(car, box)) return true;
	return drawbar(trailer, d).some(({ pose, width, front, back }) =>
		overlaps(car, outline(pose, width, front, back)),
	);
}

export function detachedContact(p: Pose, d: Dimensions, trailer: Pose) {
	const size = body(d);
	const car = carOutline(p, d);
	const tow = ball(p, d);
	const box = outline(trailer, d.width, size.boxFront, size.boxBack);
	if (
		overlaps(car, box) ||
		overlaps(mirrors(p, d), box) ||
		ballTrailerGap(tow, trailer, d) <= 1e-10
	)
		return "Car at trailer";
	// The ball can slide below the raised coupling lip. The bumper cannot.
	const [lip, ...parts] = drawbar(trailer, d);
	if (
		overlaps(car, outline(lip.pose, lip.width, lip.front, lip.back)) ||
		parts.some(
			({ pose, width, front, back }) =>
				overlaps(car, outline(pose, width, front, back)) ||
				ballGap(tow, pose, width, front, back) <= 1e-10,
		)
	)
		return "Drawbar reached";
	return "";
}

// The four cones of the straight exercise stand around its target.
export const straightMarkerHalfLength = 1.1;
export function straightCones(end: Point): Point[] {
	return [1.32, 4.91].flatMap((x) => [
		{ x, z: end.z - straightMarkerHalfLength },
		{ x, z: end.z + straightMarkerHalfLength },
	]);
}

export function coneContact(p: Rig, d: Dimensions, end: Point) {
	const size = body(d);
	const car = carOutline(p, d);
	const trailer = axle(p, d);
	const box = outline(trailer, d.width, size.boxFront, size.boxBack);
	const frame = drawbar(trailer, d).map(({ pose, width, front, back }) =>
		outline(pose, width, front, back),
	);
	for (const point of straightCones(end)) {
		const cone = { ...point, yaw: 0 };
		const foot = outline(cone, 0.35, 0.175, 0.175);
		if (overlaps(car, foot)) return "Car at the cone";
		if (overlaps(box, foot)) return "Trailer at the cone";
		// At beam height only the narrow upper cone reaches the drawbar.
		const top = outline(cone, 0.14, 0.07, 0.07);
		if (frame.some((part) => overlaps(part, top))) return "Drawbar at the cone";
	}
	return "";
}

const parked = body(standard);
const parkedWidth = carOf(standard).width;

export function blocked(
	p: Rig,
	d: Dimensions,
	cars: Pose[],
	attached = true,
): string {
	if (cars.length === 0) return "";
	const size = body(d);
	const car = carOutline(p, d);
	const wings = mirrors(p, d);
	const trailer = axle(p, d);
	const box = outline(trailer, d.width, size.boxFront, size.boxBack);
	const tow = ball(p, d);
	const drawbarEnvelope = [
		tow,
		offset(trailer, 0.4 * d.width, -size.boxFront),
		offset(trailer, -0.4 * d.width, -size.boxFront),
	];
	const frame = attached ? drawbar(trailer, d) : null;
	for (const other of cars) {
		const obstacle = carOutline(other, standard);
		const parkedWings = mirrors(other, standard);
		const parkedTow = ball(other, standard);
		// The balls can strike either body or each other but pass under mirrors.
		if (
			overlaps(car, obstacle) ||
			overlaps(wings, obstacle) ||
			overlaps(car, parkedWings) ||
			overlaps(wings, parkedWings) ||
			ballGap(parkedTow, p, carOf(d).width, size.carFront, size.carBack) <=
				1e-10 ||
			ballGap(tow, other, parkedWidth, parked.carFront, parked.carBack) <=
				1e-10 ||
			Math.hypot(tow.x - parkedTow.x, tow.z - parkedTow.z) <=
				2 * ballRadius + 1e-10
		)
			return "Car at parked car";
		if (
			frame &&
			(overlaps(box, obstacle) ||
				overlaps(box, parkedWings) ||
				ballTrailerGap(parkedTow, trailer, d) <= 1e-10 ||
				overlaps(drawbarEnvelope, obstacle) ||
				frame.some(
					({ pose, width, front, back }) =>
						ballGap(parkedTow, pose, width, front, back) <= 1e-10,
				))
		)
			return "Trailer at parked car";
	}
	return "";
}
