import type { Route, Sample } from "./course.ts";
import { decimal, t } from "./language.ts";
import {
	advance,
	angle,
	axle,
	ball,
	clamp,
	dt,
	handwheelDegrees,
	lock,
	type Point,
	type Rig,
	rad,
	steeringRatio,
} from "./rig.ts";
import type { Session } from "./session.ts";
import { contactWithUser } from "./traffic.ts";

export type Stage = "turnIn" | "follow" | "align";

// Only the plain left reverse is taught, judged and practised in these stages.
export const standardCorner = (s: Session) =>
	s.course === "corner" && !s.challenge;

// Match the car's rear axle to the nearest point of the example. Clock time
// would put a cautious learner behind the example even on the exact same arc.
// Net travel also stops lining up after an extra pull-up.
export function referenceAt(p: Point, path: Sample[]) {
	let best = path[0],
		cost = Infinity;
	for (const point of path) {
		const next = (p.x - point.x) ** 2 + (p.z - point.z) ** 2;
		if (next < cost) {
			cost = next;
			best = point;
		}
	}
	return best;
}
export function phase(route: Route, station: number): Stage {
	return station < route.follow
		? "turnIn"
		: station < route.align
			? "follow"
			: "align";
}

export function canCompare(s: Session) {
	return !s.inspecting && !s.rigWork && !s.brakeTest && s.course !== "uncouple";
}

export function measure(s: Session) {
	const reference = referenceAt(s.pose, s.route.path);
	const target = s.attached ? axle(reference, s.d) : ball(reference, s.d);
	const actual = s.attached ? s.parked : ball(s.pose, s.d);
	const axis = s.attached ? reference.trailer : reference.yaw;
	const lateral =
		(actual.x - target.x) * Math.cos(axis) +
		(actual.z - target.z) * Math.sin(axis);
	const heading =
		angle((s.attached ? s.pose.trailer : s.pose.yaw) - axis) / rad;
	const bend = s.attached
		? angle(s.bend - (reference.trailer - reference.yaw)) / rad
		: 0;
	return { reference, target, actual, lateral, heading, bend };
}

// These are teaching markers, not mistakes used by the scoring system. Use
// hysteresis so a single excursion cannot flood the timeline near a threshold.
export function deviation(s: Session, active: boolean) {
	if (!canCompare(s)) return { active: false };
	const m = measure(s);
	if (
		active &&
		(Math.abs(m.bend) >= 3 ||
			Math.abs(m.heading) >= 4 ||
			Math.abs(m.lateral) >= 0.28)
	)
		return { active: true };
	const { trailer, yaw } = m.reference;
	const more = Math.abs(s.bend) > Math.abs(angle(trailer - yaw));
	const label =
		Math.abs(m.bend) >= 6
			? t`${Math.abs(m.bend).toFixed(0)}° ${more ? "more" : "less"} bend than the example`
			: Math.abs(m.heading) >= 8
				? t`${s.attached ? "Trailer" : "Car"} points ${Math.abs(m.heading).toFixed(0)}° away from the example`
				: Math.abs(m.lateral) >= 0.55
					? t`${decimal(Math.abs(m.lateral), 2)} m beside the example`
					: undefined;
	return {
		active: !!label,
		label,
		stage: standardCorner(s) ? phase(s.route, m.reference.distance) : undefined,
	};
}

// Isolate steering from throttle: both paths travel at 1 m/s, changing the
// handwheel at the regular rate-limited rack response. Use the same signed
// travel integrator and collision footprint as the actual manoeuvre. Moving
// road users stay at their recorded pose. A projection is not a gap check.
export function projectSteering(s: Session, handwheel: number, distance = 2) {
	const steering = s.steering.copy();
	const steerTo = clamp((handwheel * rad) / steeringRatio, -lock, lock);
	let p: Rig = s.pose;
	const direction = s.travelDirection;
	const path = [p];
	let stopped = "";
	let travelled = 0;
	for (let i = 0; i < Math.ceil(distance / dt); i++) {
		const step = Math.min(dt, distance - travelled);
		const steer = steering.step(
			{
				turn: 0,
				brake: false,
				slow: false,
				pedal: direction,
				steerTo,
				source: "stick",
			},
			direction,
		);
		const next = advance(p, steer, direction * step, s.d);
		if (!s.attached) next.trailer = s.route.target.yaw;
		stopped = s.contactAt(next);
		if (!stopped && s.course === "drive") {
			const actor = contactWithUser(s.encounter.actors, next, s.d);
			if (actor) stopped = `Contact · ${actor}`;
		}
		if (stopped) break;
		p = next;
		travelled += step;
		if (i % 8 === 7) path.push(p);
	}
	if (path.at(-1) !== p) path.push(p);
	return {
		path,
		stopped,
		travelled,
		direction,
		bend: angle(p.trailer - p.yaw) / rad,
		handwheel: handwheelDegrees(steerTo),
	};
}
