import { type Route, type Sample, sampleStep } from "./course.ts";
import { t } from "./language.ts";
import {
	blocked,
	drawbar,
	hitchContact,
	jackknifed,
	mirrors,
	overlaps,
} from "./parking.ts";
import {
	advance,
	angle,
	axle,
	body,
	carOutline,
	clamp,
	type Dimensions,
	dt,
	outline,
	type Point,
	type Pose,
	type Rig,
	rad,
} from "./rig.ts";
import type { Session } from "./session.ts";
import { randomSource } from "./shapes.ts";
import { type Actor, actorFootprint } from "./traffic.ts";
import {
	beforeTheStart,
	goingForward,
	offTheLine,
	reverseAgain,
	wayOut,
} from "./way-out.ts";
import { about, capital } from "./words.ts";

export const sites = {
	driveway: {
		title: "Garden driveway",
		width: 4.1,
		description:
			"Turn left between the brick pillars and reverse along the fence.",
	},
	parking: {
		title: "Between parked cars",
		width: 3.3,
		description:
			"Reverse left into the centre bay. Leave room for both cars’ mirrors.",
	},
	farm: {
		title: "Narrow farm gate",
		width: 3.35,
		description:
			"Keep the trailer clear of both timber posts, then bring the car through.",
	},
	garage: {
		title: "Open garage",
		width: 3.5,
		description:
			"Park the trailer inside without catching a door frame or the back wall.",
	},
	blind: {
		title: "Blind-side reverse",
		width: 3.9,
		description:
			"Back into the entrance on your right. Use the passenger mirror and check the front swing.",
	},
};
export interface ChallengePlan {
	site: keyof typeof sites;
	width: number;
	radius: number;
	crossing: "none" | "pedestrian" | "cyclist";
	seed: number;
}
export function reroll(plan: ChallengePlan): ChallengePlan {
	return { ...plan, seed: 1 + Math.floor(Math.random() * 0x7ffffffe) };
}

export const streetX = 170;
export const bayEnd = -24.25;
export const entrance = -13;
const roadLength = 28;
const stop = -21.2;
const lawnHeight = 0.085;

// Invert the articulated bicycle model. For reverse travel q, trailer bend b
// and rear-axle curvature k, b' = ((L + h cos b) k + sin b) / L.
// Prescribe a smooth bend, solve k, then drive the actual model at each step.
// This includes the initial bend and angled starts on shuffled approaches.
function example(plan: ChallengePlan, d: Dimensions, side: number): Route {
	const random = randomSource(plan.seed);
	const vary = () => (plan.seed ? random() - 0.5 : 0);
	const yaw = 0.126 + 0.068 * vary();
	const startBend = 0.054 * vary();
	const x = 0.975 + 0.51 * vary();
	const entry = Math.round((5.1 + 2.6 * vary()) / sampleStep);
	const peak =
		Math.asin(d.drawbar / plan.radius) + Math.atan(d.overhang / plan.radius);
	const curve = (bend: number, rate: number) =>
		(d.drawbar * rate - Math.sin(bend)) /
		(d.drawbar + d.overhang * Math.cos(bend));
	function ramp(count: number, a: number, b: number) {
		const smooth = (t: number) => a + (b - a) * t * t * (3 - 2 * t);
		return Array.from({ length: count }, (_, i) => {
			const t = (i + 0.5) / count;
			return {
				aim: smooth(i / count),
				k: curve(smooth(t), ((b - a) * 6 * t * (1 - t)) / (count * sampleStep)),
			};
		});
	}
	const lead = ramp(entry, startBend, startBend);
	const up = ramp(210, startBend, peak),
		down = ramp(390, peak, 0);
	const arc = curve(peak, 0);
	const swept = [...lead, ...up, ...down].reduce(
		(a, c) => a - sampleStep * c.k,
		0,
	);
	const hold = Math.round((yaw + swept - Math.PI / 2) / (arc * sampleStep));
	const profile = [...lead, ...up, ...ramp(hold, peak, peak), ...down];
	const path: Sample[] = [];
	let p: Rig = { x, z: 0, yaw, trailer: yaw + startBend };
	let follow = 0;
	for (let i = 0; i < 2400; i++) {
		const { aim, k } = profile[i] ?? { aim: 0, k: 0 };
		// Keep the unstable reverse integration from amplifying discretisation
		// error. The small correction affects the example only.
		const steer = Math.atan(
			d.wheelbase * (k + 0.75 * (aim - (p.trailer - p.yaw))),
		);
		// A shuffled approach may already need slight countersteering.
		// Follow starts when the driver unwinds after the main turn-in.
		if (i >= entry + up.length / 2 && !follow && steer < 0)
			follow = i * sampleStep;
		path.push({ ...p, steer, distance: i * sampleStep });
		if (i >= profile.length && axle(p, d).x <= stop) break;
		p = advance(p, steer, -sampleStep, d);
	}
	const last = path[path.length - 1];
	const endZ = axle(last, d).z;
	for (const sample of path) {
		sample.x = streetX + side * sample.x;
		sample.z -= endZ;
		sample.yaw *= side;
		sample.trailer *= side;
		sample.steer *= side;
	}
	return {
		path,
		start: path[0],
		target: axle(last, d),
		direction: -1,
		turnIn: entry * sampleStep,
		follow,
		align: (entry + up.length + hold) * sampleStep,
	};
}

interface Obstacle {
	label: string;
	points: Point[];
	low: boolean;
}
function footprint(p: Rig, d: Dimensions) {
	const b = body(d),
		a = axle(p, d);
	const panels = [carOutline(p, d), outline(a, d.width, b.boxFront, b.boxBack)];
	const all = [
		...panels,
		mirrors(p, d),
		...drawbar(a, d).map((part) =>
			outline(part.pose, part.width, part.front, part.back),
		),
	];
	return { panels, all };
}
function hitsActor(actor: Actor, parts: Point[][]) {
	const foot = actorFootprint(actor);
	return parts.some((part) => overlaps(part, foot));
}

export class Challenge {
	readonly title: string;
	readonly description: string;
	readonly id: string;
	readonly plan: ChallengePlan;
	readonly route: Route;
	readonly d: Dimensions;
	readonly side: number;
	readonly centre: Point;
	readonly zone: { x: number; z: number; width: number; length: number };
	readonly cars: Pose[] = [];
	readonly obstacles: Obstacle[] = [];
	readonly edges: Point[];
	readonly mouth: number;
	constructor(plan: ChallengePlan, d: Dimensions) {
		this.plan = { ...plan };
		this.d = d;
		this.id = [
			plan.site,
			plan.width,
			plan.radius,
			plan.crossing,
			plan.seed,
		].join("/");
		const site = sites[plan.site];
		this.title = site.title;
		this.description =
			`${t(site.description)} ` +
			t(
				"Stop with the trailer axle in the green box and both vehicles parallel.",
			);
		this.side = plan.site === "blind" ? -1 : 1;
		this.centre = { x: streetX - 9 * this.side, z: -10 };
		this.route = example(plan, d, this.side);
		const target = this.route.target;
		this.zone = { x: target.x - 0.7, z: -0.36, width: 1.4, length: 0.72 };
		this.mouth = site.width / 2;
		const h = plan.width / 2,
			r = plan.radius - 5.75;
		const pt = (u: number, z: number) => ({ x: this.worldX(u), z });
		const obstacle = (label: string, low: boolean, points: Point[]) => {
			// The separating-axis test expects a positive winding in world X-Z.
			let area = 0;
			for (let i = 0; i < points.length; i++) {
				const a = points[i],
					b = points[(i + 1) % points.length];
				area += a.x * b.z - b.x * a.z;
			}
			this.obstacles.push({
				label,
				low,
				points: area < 0 ? points.toReversed() : points,
			});
		};
		const wall = (
			label: string,
			low: boolean,
			u: number,
			v: number,
			du: number,
			dv: number,
		) =>
			obstacle(label, low, [
				pt(u, v),
				pt(u + du, v),
				pt(u + du, v + dv),
				pt(u, v + dv),
			]);
		// The surface, kerb collision polygons and map use the very same arc vertices.
		const arc = (s: number) =>
			Array.from({ length: 25 }, (_, i) => {
				const t = (i * Math.PI) / 48;
				return pt(-h - r + r * Math.cos(t), s * (h + r - r * Math.sin(t)));
			});
		this.edges = [
			pt(h, -roadLength),
			pt(h, roadLength),
			pt(-h, roadLength),
			...arc(1),
			pt(bayEnd, h),
			pt(bayEnd, -h),
			...arc(-1).reverse(),
			pt(-h, -roadLength),
		];
		for (const s of [-1, 1]) {
			obstacle("kerb", true, [
				...arc(s),
				pt(bayEnd, s * h),
				pt(bayEnd, s * (roadLength + 1)),
				pt(-h, s * (roadLength + 1)),
			]);
			wall("street end", false, -h, s * roadLength, 2 * h, s * 0.3);
		}
		wall("kerb", true, h, -roadLength, 0.2, 2 * roadLength);
		wall(
			plan.site === "garage" ? "back wall" : "end fence",
			false,
			bayEnd - 0.2,
			-h,
			0.2,
			2 * h,
		);
		if (plan.site === "parking") {
			for (const s of [-1, 1])
				this.cars.push({
					...pt(-20.9, s * (this.mouth + 1.1655)),
					yaw: (this.side * Math.PI) / 2,
				});
		} else {
			const obstacle =
				plan.site === "farm"
					? "farm fence"
					: plan.site === "garage"
						? "garage wall"
						: "driveway fence";
			for (const s of [-1, 1]) {
				wall(
					obstacle,
					false,
					bayEnd,
					s * this.mouth,
					entrance - bayEnd,
					s * 0.24,
				);
				wall(
					"gate",
					false,
					entrance - 0.32,
					s * this.mouth,
					0.32,
					s * (h - this.mouth),
				);
			}
		}
	}
	worldX(local: number) {
		return streetX + local * this.side;
	}
	contact(p: Rig, actors: readonly Actor[] = []): string {
		if (hitchContact(p, this.d)) return jackknifed;
		const { panels, all } = footprint(p, this.d);
		for (const obstacle of this.obstacles) {
			const parts = obstacle.low ? panels : all;
			for (let i = 0; i < parts.length; i++) {
				if (overlaps(parts[i], obstacle.points))
					return `${["Car", "Trailer", "Mirror"][i] ?? "Drawbar"} at ${obstacle.label}`;
			}
		}
		for (const actor of actors)
			if (hitsActor(actor, all)) return `Contact with ${actor.kind}`;
		return blocked(p, this.d, this.cars);
	}
	result(p: Rig) {
		const a = axle(p, this.d);
		const t = this.route.target;
		const gap = Math.hypot(a.x - t.x, a.z - t.z);
		const clear =
			Math.abs(a.x - t.x) <= this.zone.width / 2 &&
			Math.abs(a.z) <= this.zone.length / 2;
		const yaw = (this.side * Math.PI) / 2;
		const parallel =
			Math.abs(angle(p.yaw - yaw)) <= 6 * rad &&
			Math.abs(angle(p.trailer - yaw)) <= 6 * rad &&
			Math.abs(angle(p.yaw - p.trailer)) <= 5 * rad;
		return {
			gap,
			clear,
			parallel,
			done: clear && parallel && !this.contact(p),
		};
	}
	// Use the actor's travelled distance as the crossing clock. Encounter.copy
	// preserves this in undo history, and recorded positions survive a seek.
	tick(s: Session) {
		const kind = this.plan.crossing;
		if (kind === "none") return;
		const enc = s.encounter;
		const width = this.plan.width;
		const sign = kind === "pedestrian" ? 1 : -1;
		const travel = enc.actors[0]?.travel ?? 0;
		const length = width + (kind === "pedestrian" ? 1.46 : 2.48);
		const distance = this.side * (s.parked.x - streetX) + 9.8;
		const starts = travel > 0 || distance < 6.65;
		const rate = kind === "pedestrian" ? 1.36 : 2.28;
		const speed =
			starts && travel < length
				? Math.min(
						rate,
						Math.sqrt(0.01 + 3.4 * Math.min(travel, length - travel)),
					)
				: 0;
		const next = Math.min(length, travel + speed * dt);
		const z = sign * (length / 2 - next);
		const y = lawnHeight * clamp((Math.abs(z) - width / 2) / 0.3, 0, 1);
		const actor: Actor = {
			kind,
			travel: next,
			speed: next === length ? 0 : speed,
			x: this.worldX(-9.8),
			z,
			y,
			yaw: sign > 0 ? 0 : Math.PI,
		};
		enc.actors = [actor];
		enc.moving = actor.speed > 0;
		enc.advice = enc.moving
			? t`Stop and let the ${kind} cross behind the trailer. Check both mirrors before resuming.`
			: "";
		if (hitsActor(actor, footprint(s.pose, this.d).all)) {
			s.strikes++;
			s.contact = `Contact with ${kind}`;
			s.dynamics.impact(s.speed);
			s.fail(s.contact);
		}
	}
	coach(s: Session) {
		const stage = (
			title: string,
			detail: string,
			part: number,
			aim: number | null = null,
		) => ({ title, detail, part, aim });
		const brake = (title: string, detail: string, part: number) => ({
			...stage(title, detail, part),
			stop: true,
		});
		if (s.encounter.advice)
			return brake("Crossing behind you", s.encounter.advice, 1);
		const result = s.result;
		if (result.done)
			return brake(
				"Stop in the bay",
				"Brake and hold the rig still to finish.",
				3,
			);
		const a = s.parked,
			now = s.sample,
			aim = s.steeringFor(now);
		const remaining = this.side * (a.x - this.route.target.x);
		if (remaining < -0.7)
			return {
				...stage(
					"Past the marker",
					"Pull forward {with forward} until the trailer's wheel is in the green box.",
					-1,
					s.steeringFor(now, 1),
				),
				way: 1,
			};
		if (s.speed > 0) return goingForward(s);
		if (remaining < 1.6 && !result.parallel)
			return wayOut("Check the alignment", s);
		if (
			offTheLine(s) > 1.3 ||
			Math.abs(angle(s.bend - (now.trailer - now.yaw))) > 13 * rad
		)
			return wayOut("Reset the approach", s);
		const { turnIn, follow, align } = this.route;
		const part = [turnIn, follow, align].filter((end) => now.distance >= end);
		const again = reverseAgain(s, part.length);
		if (again) return again;
		const side = this.side > 0 ? "left" : "right";
		const sideCue = t`Check the ${side} mirror {with mirror${capital(side)}}.`;
		if (now.distance < turnIn) {
			const way = about(turnIn - now.distance + beforeTheStart(s));
			return stage(
				this.title,
				t`Reverse slowly {with reverse} for ${way}. ${sideCue}`,
				0,
				aim,
			);
		}
		if (now.distance < follow)
			return stage(
				"Point the trailer",
				t`Watch the trailer swing ${side}. ${sideCue}`,
				1,
				aim,
			);
		if (now.distance < align)
			return stage(
				"Follow the trailer",
				t`Steer ${side} to follow it around the bend. Check the car’s front swing.`,
				2,
				aim,
			);
		if (Math.abs(s.bend) > 3 * rad)
			return stage(
				"Bring the car in line",
				"Let the bend shrink. Compare both edges of the trailer with the entrance.",
				3,
				aim,
			);
		if (remaining <= 0.7 && !result.clear) return wayOut("Off centre", s);
		return stage(
			"Stop at the green mark",
			t`${capital(about(remaining))} to go. Stop with the trailer axle inside the green box.`,
			3,
			aim,
		);
	}
}
