import type { DriveLog } from "./drive.ts";
import { t } from "./language.ts";
import {
	blocked,
	drawbar,
	mirrors,
	overlaps,
	type Traffic,
} from "./parking.ts";
import {
	axle,
	body,
	carOutline,
	clamp,
	type Dimensions,
	outline,
	type Pose,
	type Rig,
	standard,
} from "./rig.ts";

export type RoadUsers = "off" | "traffic" | "crossing" | "mixed";
// Car position is the rear axle, as for the learner. Other actors are
// centred on their path. Travel drives the walk, crank and wheel animations.
export interface Actor extends Pose {
	kind: "car" | "cyclist" | "pedestrian";
	travel: number;
	speed: number;
	y?: number;
}

export function actorFootprint(actor: Actor) {
	if (actor.kind === "car") return carOutline(actor, standard);
	return actor.kind === "cyclist"
		? outline(actor, 0.7, 0.97, 0.97)
		: outline(actor, 0.6, 0.365, 0.365);
}

// Each road user starts and stops in view. Integrate the acceleration,
// cruising and braking sections analytically, including after a replay seek.
function motion(t: number, length: number, cruise: number, ramp: number) {
	const finish = length / cruise + ramp;
	const elapsed = clamp(t, 0, finish);
	const edge = Math.min(ramp, elapsed, finish - elapsed);
	const speed = (cruise * edge) / ramp;
	const run = 0.5 * speed * edge;
	const travel =
		elapsed < ramp
			? run
			: elapsed > finish - ramp
				? length - run
				: cruise * (elapsed - ramp / 2);
	return { travel, speed };
}

// Ease laterally around the parked vehicles near the ends of the road.
// The heading is tangent to the path, including during the lane change.
function lane(distance: number, length: number, from: number, to: number) {
	const t = clamp(distance / length, 0, 1);
	const slope = ((to - from) * 6 * t * (1 - t)) / length;
	return {
		x: from + (to - from) * t * t * (3 - 2 * t),
		slope,
		curvature:
			t > 0 && t < 1
				? ((to - from) * 6 * (1 - 2 * t)) /
					(length * length * (1 + slope * slope) ** 1.5)
				: 0,
	};
}

export const carPath = (z: number) => lane(-z - 25.9, 10, 2.52, 0.65);

function throughCar(time: number): Actor {
	const m = motion(time, 61.8, 5.85, 2.8);
	const z = 20.4 - m.travel;
	const { x, slope } = carPath(z);
	return { kind: "car", x, z, yaw: Math.atan(slope), ...m };
}

function cyclist(time: number, layout: Traffic): Actor {
	const m = motion(time, 44, 4.1, 1.8);
	const z = -10.3 + m.travel;
	const { x, slope } = lane(
		z + 6.4,
		8,
		layout === "parked" ? -1.42 : -3.32,
		-3.06,
	);
	return { kind: "cyclist", x, z, yaw: Math.PI - Math.atan(slope), ...m };
}

function pedestrian(time: number): Actor {
	const m = motion(time, 23.2, 1.58, 0.62);
	const z = 7.6 - m.travel;
	const { x, slope } = lane(Math.abs(z) - 5.65, 2.25, -4.58, -5.27);
	return {
		kind: "pedestrian",
		x,
		z,
		yaw: Math.atan(-Math.sign(z) * slope),
		...m,
	};
}

function crossing(mode: RoadUsers, layout: Traffic, t: number) {
	const users: Actor[] = [];
	if (mode === "traffic" || mode === "mixed") users.push(throughCar(t));
	if (mode === "crossing" || mode === "mixed")
		users.push(cyclist(t, layout), pedestrian(t));
	return users;
}

function occupiesJunction(actor: Actor) {
	switch (actor.kind) {
		case "car":
			return actor.z + body(standard).carBack > -5.2;
		case "cyclist":
			return actor.z - 0.97 < 5.2;
		case "pedestrian":
			return actor.z + 0.365 > -5.2;
	}
}

export function contactWithUser(actors: Actor[], p: Rig, d: Dimensions) {
	const b = body(d);
	for (const actor of actors) {
		if (Math.hypot(p.x - actor.x, p.z - actor.z) > 14) continue;
		if (actor.kind === "car") {
			if (blocked(p, d, [actor])) return "car";
			continue;
		}
		const foot = actorFootprint(actor);
		const trailer = axle(p, d);
		if (
			overlaps(foot, carOutline(p, d)) ||
			overlaps(foot, mirrors(p, d)) ||
			overlaps(foot, outline(trailer, d.width, b.boxFront, b.boxBack)) ||
			drawbar(trailer, d).some((part) =>
				overlaps(foot, outline(part.pose, part.width, part.front, part.back)),
			)
		)
			return actor.kind;
	}
	return "";
}

export class Encounter {
	mode: RoadUsers;
	private layout: Traffic;
	private elapsed = 0;
	private waiting = true;
	actors: Actor[];
	advice = "";
	moving = false;
	constructor(mode: RoadUsers = "off", layout: Traffic = "clear") {
		this.mode = mode;
		this.layout = layout;
		this.actors = crossing(mode, layout, 0);
	}
	copy(): Encounter {
		// Frames are replaced atomically. Older actor poses remain available
		// to rewind and replay without accumulating integration drift.
		return Object.assign(new Encounter(), this);
	}
	step(
		pose: Rig,
		d: Dimensions,
		speed: number,
		log: DriveLog,
		seconds: number,
	) {
		if (this.mode === "off") return "";
		// Stage the encounter at the learner's stop, so approaching slowly
		// never skips the crossing. Returning to the line cannot restart it.
		if (!this.elapsed && !log.stopped) return "";
		this.elapsed += seconds;
		if (this.moving || this.waiting) {
			this.actors = crossing(this.mode, this.layout, this.elapsed);
			this.moving = this.actors.some((actor) => actor.speed > 0);
		}
		this.advice = "";
		if (this.waiting) {
			const occupied = this.actors.find(occupiesJunction);
			// A look taken before another user passes does not count towards
			// the pair of observations required after the last user clears.
			log.left = false;
			log.right = false;
			if (log.entered)
				return occupied
					? `Wait for the ${occupied.kind} before leaving the line.`
					: "Check both sides again before leaving the line.";
			this.waiting = !!occupied;
			if (occupied && log.stopped) {
				this.advice =
					this.mode === "mixed" &&
					this.actors.some(
						(actor) => actor.kind === "cyclist" && occupiesJunction(actor),
					)
						? "Give way to the cyclist on the left. Watch for the pedestrian and car from the right."
						: occupied.kind === "car"
							? "Give way to the car from the right. Stay behind the line and watch both sides."
							: occupied.kind === "cyclist"
								? "Wait for the cyclist from the left. Watch the pedestrian crossing from the right."
								: "Stay stopped. Let the pedestrian finish crossing.";
			}
		}
		if (
			!this.waiting &&
			!log.entered &&
			log.stopped &&
			(!log.left || !log.right)
		) {
			const side =
				!log.left && !log.right
					? "left {with lookLeft} and right {with lookRight}"
					: log.left
						? "right {with lookRight}"
						: "left {with lookLeft}";
			this.advice =
				speed === 0
					? t`Stay stopped and look ${t(side)} again. Check the road is clear before moving.`
					: "Stop again to check both directions after the crossing.";
		}
		// Beyond the give-way line the other users continue down the road.
		// Guard against driving after them, including taking a wrong turn.
		if (log.entered) {
			const contact = contactWithUser(this.actors, pose, d);
			if (contact) return `Contact with the ${contact}.`;
		}
		return "";
	}
}
