import type { Course, Route, Sample } from "./course.ts";
import { hitchContact, jackknifed } from "./parking.ts";
import type { Dimensions, Point, Pose, Rig } from "./rig.ts";
import {
	advance,
	angle,
	axle,
	body,
	carOf,
	offset,
	outline,
	rad,
} from "./rig.ts";

const centre = 80;
const conePairs = [-4, 4];
const coneOffset = 3.6;
export const yardCones = conePairs.flatMap((z) =>
	[-1, 1].map((side) => ({ x: centre + side * coneOffset, z })),
);
export const yardGate = { halfWidth: 1.15, halfLength: 1.1 };

// Stop at the same pair of cones with every trailer. Only the starting
// distance changes. The example uses a steady handwheel for each exercise.
export function yardRoute(course: Course, d: Dimensions): Route {
	const point = course === "point";
	const direction = point ? -1 : 1;
	const steer = point ? 8 * rad : 0;
	let p: Rig = { x: centre, z: 0, yaw: 0, trailer: point ? 0 : 25 * rad };
	const path: Sample[] = [];
	const step = 0.02;
	for (let i = 0; i < 800; i++) {
		path.push({ ...p, steer, distance: i * step });
		const bend = p.trailer - p.yaw;
		if (point ? bend >= 12 * rad : bend <= 2 * rad) break;
		p = advance(p, steer, direction * step, d);
	}
	const last = path[path.length - 1];
	const shift = (point ? 4 : -4) - axle(last, d).z;
	for (const sample of path) sample.z += shift;
	return {
		path,
		start: path[0],
		target: axle(last, d),
		direction,
		turnIn: 0,
		follow: 0,
		align: last.distance,
	};
}

export function yardAdvice(course: Course, p: Rig, d: Dimensions, r: Route) {
	const tip = (title: string, detail: string, part: number, done = false) => ({
		title,
		detail,
		part,
		done,
	});
	const point = course === "point";
	const a = axle(p, d);
	const bend = angle(p.trailer - p.yaw) / rad;
	const remaining = (a.z - r.target.z) * r.direction;
	const moved = (r.start.z - p.z) * r.direction > 0.5;
	const inGate =
		moved &&
		Math.abs(remaining) <= yardGate.halfLength &&
		Math.abs(a.x - r.target.x) < yardGate.halfWidth;
	const tail = offset(a, 0, body(d).boxBack);
	const aligned = Math.abs(bend) < 3 && Math.abs(angle(p.yaw)) < 6 * rad;
	if (point && bend >= 9 && bend <= 17 && tail.x < centre - 0.07 && inGate)
		return tip(
			"Stop at the cones",
			"Brake {with brake}. The trailer's tail has swung left, just as you wanted.",
			3,
			true,
		);
	if (!point && aligned && inGate)
		return tip(
			"Stop at the cones",
			"Brake {with brake}. The bend is gone, and both vehicles are nearly straight.",
			3,
			true,
		);
	// While reversing, way-out.ts says how to put it right.
	if (remaining < -yardGate.halfLength)
		return tip(
			"Past the cones",
			"Stop and rewind {with rewind}. Brake a little earlier next time.",
			-1,
		);
	if (
		Math.abs(a.x - r.target.x) >= yardGate.halfWidth &&
		remaining <= yardGate.halfLength
	)
		return tip(
			"Outside the target",
			"Rewind {with rewind} and aim for the middle of the cones.",
			-1,
		);
	if (point) {
		if (bend > 17) return tip("Too much bend", "", -1);
		if (bend < -6) return tip("Trailer turning right", "", -1);
		if (bend < 4)
			return tip(
				"Turn the trailer left",
				"Turn the wheel a little right {with steerRight}. Its bottom moves left, and so will the trailer's tail.",
				0,
			);
		if (bend < 9)
			return tip(
				"Watch the left mirror",
				"You see more and more of the trailer. Get ready to brake {with brake}.",
				1,
			);
		return tip(
			"Keep the bend small",
			"Stop between the rear cones, before the bend passes 17°. It keeps growing by itself.",
			2,
		);
	}
	if (Math.abs(bend) > 15)
		return tip(
			"Pull forward",
			"Drive forward {with forward} and keep the wheel straight. Watch the bend shrink in the mirrors.",
			0,
		);
	if (Math.abs(angle(p.yaw)) >= 6 * rad)
		return tip(
			"Face down the lane",
			"Check all around. Rewind and pull forward parallel to the painted lines.",
			-1,
		);
	return tip(
		"Compare both mirrors",
		remaining > 2.6
			? "Keep the wheel straight and roll on. Soon both show the same strip of trailer."
			: "Nearly there. Get ready to brake {with brake} at the front cones.",
		2,
	);
}

export function yardContact(p: Rig, d: Dimensions): string {
	const b = body(d);
	if (hitchContact(p, d)) return jackknifed;
	function hits(pose: Pose, width: number, front: number, back: number) {
		const outside = (q: Point) =>
			Math.abs(q.x - centre) > 20 || Math.abs(q.z) > 23;
		if (outside(pose) || outline(pose, width, front, back).some(outside))
			return "yard edge";
		// The local axes of each vehicle let us test each cone against an
		// oriented vehicle footprint, including contact along the middle of a side.
		const cos = Math.cos(pose.yaw),
			sin = Math.sin(pose.yaw);
		for (const cone of yardCones) {
			const x0 = cone.x - pose.x,
				z0 = cone.z - pose.z;
			const x = x0 * cos + z0 * sin,
				localZ = z0 * cos - x0 * sin;
			if (
				Math.abs(x) < width / 2 + 0.18 &&
				localZ >= -front - 0.18 &&
				localZ <= back + 0.18
			)
				return "cone";
		}
		return "";
	}
	const car = hits(p, carOf(d).width, b.carFront, b.carBack);
	if (car) return `Car at the ${car}`;
	const trailer = hits(axle(p, d), d.width, b.boxFront, b.boxBack);
	return trailer ? `Trailer at the ${trailer}` : "";
}
