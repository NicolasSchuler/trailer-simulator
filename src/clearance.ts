import { cornerRadius, endRoad, halfRoad, straightCones } from "./course.ts";
import {
	ballRadius,
	ballTrailerGap,
	drawbar,
	mirrors,
	overlaps,
} from "./parking.ts";
import {
	ball,
	body,
	carWidth,
	clamp,
	offset,
	outline,
	type Point,
	type Pose,
	standard,
} from "./rig.ts";
import type { Session } from "./session.ts";
import { type Actor, actorFootprint } from "./traffic.ts";
import { yardCones } from "./yard.ts";

// Plan distances refer to the collision footprints. The renderer can show
// differently shaped bumpers and mirrors. The examiner's final kerb gap is
// a separate measurement using only the wider vehicle's right edge.
function pointGap(p: Point, polygon: Point[]) {
	let minimum = Infinity;
	let inside = true;
	for (let i = 0; i < polygon.length; i++) {
		const a = polygon[i],
			b = polygon[(i + 1) % polygon.length];
		const x = p.x - a.x,
			z = p.z - a.z;
		const dx = b.x - a.x,
			dz = b.z - a.z;
		if (dx * z - dz * x < 0) inside = false;
		const len2 = dx * dx + dz * dz;
		const t = len2 ? clamp((x * dx + z * dz) / len2, 0, 1) : 0;
		minimum = Math.min(minimum, (x - t * dx) ** 2 + (z - t * dz) ** 2);
	}
	return inside ? 0 : Math.sqrt(minimum);
}

// For disjoint convex polygons a shortest segment always ends at a vertex
// of one of them. Moving obstacles can already overlap a vehicle at rest.
function gap(a: Point[], b: Point[]) {
	if (overlaps(a, b)) return 0;
	let minimum = Infinity;
	for (const point of a) minimum = Math.min(minimum, pointGap(point, b));
	for (const point of b) minimum = Math.min(minimum, pointGap(point, a));
	return minimum;
}

export function kerbGap(polygon: Point[]) {
	// Each kerb return is a quadrant expanded by the corner radius. Minimise
	// vertex-to-quadrant and quadrant-corner-to-edge distances, retaining
	// the exact tangent when the closest point lies midway along a side.
	const corner = halfRoad + cornerRadius;
	let distance =
		Math.min(
			pointGap({ x: -corner, z: corner }, polygon),
			pointGap({ x: -corner, z: -corner }, polygon),
		) - cornerRadius;
	for (const { x, z } of polygon) {
		distance = Math.min(
			distance,
			halfRoad - x,
			endRoad + x,
			endRoad - 1.16 - Math.abs(z),
			Math.hypot(Math.max(0, x + corner), Math.max(0, corner - Math.abs(z))) -
				cornerRadius,
		);
	}
	return Math.max(0, distance);
}

export function clearance(s: Session, actors: readonly Actor[] = []) {
	if (s.inspecting) return { distance: null, target: "" };
	// The attempted crossing stops the session at the last free pose.
	// Report the collision rather than its tiny remaining integration gap.
	if (s.contact && s.contact !== "Hitch angle limit")
		return { distance: 0, target: s.contact };
	const d = s.d,
		p = s.pose,
		a = s.parked,
		b = body(d);
	const car = outline(p, carWidth, b.carFront, b.carBack);
	const box = outline(a, d.width, b.boxFront, b.boxBack);
	const bodies = s.attached ? [car, box] : [car];
	let distance = Infinity,
		target = "";
	function consider(value: number, name: string) {
		if (value < distance) {
			distance = value;
			target = name;
		}
	}
	if (s.inYard) {
		for (const polygon of bodies) {
			for (const point of polygon)
				consider(
					Math.min(20 - Math.abs(point.x - 80), 23 - Math.abs(point.z)),
					"yard edge",
				);
		}
		// In the yard the collision model pads each footprint by 18 cm
		// on each local axis for the cones.
		const carMargin = outline(
			p,
			carWidth + 0.36,
			b.carFront + 0.18,
			b.carBack + 0.18,
		);
		const boxMargin = outline(
			a,
			d.width + 0.36,
			b.boxFront + 0.18,
			b.boxBack + 0.18,
		);
		for (const cone of yardCones)
			consider(
				Math.min(pointGap(cone, carMargin), pointGap(cone, boxMargin)),
				"cone",
			);
		return { distance: Math.max(0, distance), target };
	}
	if (s.challenge) {
		const tall = [
			...bodies,
			mirrors(p, d),
			...drawbar(a, d).map(({ pose, width, front, back }) =>
				outline(pose, width, front, back),
			),
		];
		for (const obstacle of s.challenge.obstacles) {
			const parts = obstacle.low ? bodies : tall;
			for (const part of parts)
				consider(gap(part, obstacle.points), obstacle.label);
		}
	} else for (const polygon of bodies) consider(kerbGap(polygon), "kerb");
	if (
		s.attached &&
		!s.parkedVehicles.length &&
		!actors.length &&
		s.course !== "straight"
	)
		return { distance: Math.max(0, distance), target };
	const wings = mirrors(p, d),
		tow = ball(p, d);
	const frame = drawbar(a, d).map(({ pose, width, front, back }) =>
		outline(pose, width, front, back),
	);
	if (!s.attached) {
		consider(
			Math.min(gap(car, box), gap(wings, box), ballTrailerGap(tow, a, d)),
			"trailer",
		);
		for (const [i, part] of frame.entries()) {
			consider(gap(car, part), "drawbar");
			// The tow ball may slide under the raised socket lip.
			if (i) consider(pointGap(tow, part) - ballRadius, "drawbar");
		}
	}
	if (s.course === "straight") {
		for (const point of straightCones(s.route.target)) {
			const cone = { ...point, yaw: 0 };
			const base = outline(cone, 0.35, 0.175, 0.175);
			for (const part of bodies) consider(gap(part, base), "cone");
			const tip = outline(cone, 0.14, 0.07, 0.07);
			for (const part of frame) consider(gap(part, tip), "cone");
		}
	}
	const parked = body(standard);
	function carDistance(other: Pose, label: string) {
		const obstacle = outline(other, carWidth, parked.carFront, parked.carBack);
		const otherWings = mirrors(other, standard);
		const otherTow = ball(other, standard);
		for (const part of [...bodies, wings])
			consider(Math.min(gap(part, obstacle), gap(part, otherWings)), label);
		consider(
			Math.min(
				pointGap(tow, obstacle) - ballRadius,
				pointGap(otherTow, car) - ballRadius,
				Math.hypot(tow.x - otherTow.x, tow.z - otherTow.z) - 2 * ballRadius,
			),
			label,
		);
		if (s.attached) {
			const envelope = [
				tow,
				offset(a, 0.4 * d.width, -b.boxFront),
				offset(a, -0.4 * d.width, -b.boxFront),
			];
			consider(
				Math.min(gap(envelope, obstacle), ballTrailerGap(otherTow, a, d)),
				label,
			);
			for (const part of frame)
				consider(pointGap(otherTow, part) - ballRadius, label);
		}
	}
	for (const other of s.parkedVehicles) carDistance(other, "parked car");
	for (const actor of actors) {
		if (actor.kind === "car") {
			carDistance(actor, "moving car");
			continue;
		}
		const shape = actorFootprint(actor);
		for (const part of [...bodies, wings, ...frame])
			consider(gap(part, shape), actor.kind);
	}
	return { distance: Math.max(0, distance), target };
}
