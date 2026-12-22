import type { Course, Route } from "./course.ts";
import { Cup } from "./cup.ts";
import { t } from "./language.ts";
import {
	angle,
	axle,
	body,
	carOf,
	clamp,
	type Dimensions,
	dt,
	type Rig,
	rad,
	trailerHalfTrack,
	wheelTravel,
} from "./rig.ts";
import type { RoadDynamics } from "./road-dynamics.ts";
import {
	along,
	type Bay,
	bays,
	type CrossSection,
	crossSection,
	forkLength,
	forkOut,
	joinEnd,
	joinStart,
	leaveEnd,
	leaveStart,
	limitAt,
	limits,
	locate,
	motorwayLane,
	onward,
	placeAt,
	places,
	roadAt,
	roadBends,
	roadLength,
	slipStart,
	taper,
	villageStart,
	zoneAt,
} from "./road-map.ts";
import { type Learner, RoadTraffic } from "./road-traffic.ts";
import type { Command, Session } from "./session.ts";
import type { Steering } from "./steering.ts";

// Courses on the open road. The learner sets off from a lay-by, drives a part of
// the loop among other traffic and parks in the next lay-by. This file watches
// position, speed, distance and signals, and turns them into advice and notes.
export type RoadCourse = "country" | "motorway" | "tour";
const roadCourses: readonly Course[] = ["country", "motorway", "tour"];
export const isRoad = (course: Course): course is RoadCourse =>
	roadCourses.includes(course);

// Extra steering a car needs as it corners faster, rad per m/s².
const understeer = 0.0027;

interface Remark {
	title: string;
	s: number;
	time: number;
	good?: true; // praise, not a fault
}
interface Snapshot {
	time: number;
	session: Pick<
		Session,
		| "pose"
		| "speed"
		| "distance"
		| "elapsed"
		| "wheels"
		| "indicator"
		| "cancelDirection"
		| "strikes"
	>;
	steering: Steering;
	dynamics: RoadDynamics;
	road: Partial<RoadDrive>;
	traffic: RoadTraffic;
	cup: Cup;
}

export class RoadDrive {
	readonly course: RoadCourse;
	readonly route: Route;
	readonly target?: Bay;
	s: number;
	q: number;
	trailerS = 0;
	trailerQ = 0;
	travelled = 0;
	laneHelp = true;
	traffic: RoadTraffic;
	cup = new Cup();
	remarks: Remark[] = []; // faults
	fresh: Remark[] = []; // faults and praise the driver has not seen yet
	// Hands on the wheel again after a rewind or an accident.
	waiting = false;
	stuck = false;
	joined = false;
	private d: Dimensions;
	private time = 0;
	private history: Snapshot[] = [];
	private timers: Record<string, number> = {};
	private quiet: Record<string, number> = {};
	private signalled = { left: -99, right: -99 };
	private looked = { left: -99, right: -99 };
	private gust = 0;
	private sideways = 0; // metres to the right per metre driven
	private bend?: { to: number; faults: number }; // being driven right now

	constructor(course: RoadCourse, d: Dimensions, density = 1, seed = 7) {
		this.course = course;
		this.d = d;
		const begin =
			course === "motorway" ? places.motorwayStart : places.countryStart;
		this.target =
			course === "country"
				? bays.south
				: course === "motorway"
					? bays.north
					: undefined;
		const bay = course === "motorway" ? bays.south : bays.north;
		this.s = begin;
		this.q = (bay.left + bay.right) / 2 - 0.15;
		const at = placeAt(this.s, this.q);
		const start: Rig = { x: at.x, z: at.z, yaw: at.yaw, trailer: at.yaw };
		this.route = {
			path: [{ ...start, steer: 0, distance: 0 }],
			start,
			target: axle(start, d),
			direction: 1,
			turnIn: 0,
			follow: 0,
			align: 0,
		};
		this.locateTrailer(start);
		this.traffic = new RoadTraffic(seed, density);
	}

	get zone() {
		return zoneAt(this.s);
	}
	get section(): CrossSection {
		return crossSection(this.s);
	}
	get limit() {
		return limitAt(this.s).rig;
	}
	// Way still to go to the lay-by, or round the loop.
	get remaining() {
		if (!this.target) return Math.max(0, roadLength - this.travelled);
		return Math.max(0, onward(this.s, this.target.to - 14));
	}
	// Position relative to the middle of the driver's lane, right is positive.
	get laneOffset() {
		return this.q - this.laneCentre;
	}
	private get laneCentre() {
		const c = this.section;
		// Beside the motorway either lane is right until the lane ends.
		return c.extra > 0.6 && this.q > motorwayLane ? 1.5 * motorwayLane : c.own;
	}
	learner(s: Session): Learner {
		const size = body(this.d);
		return {
			s: this.s,
			q: this.q,
			trailerQ: this.trailerQ,
			speed: Math.max(0, s.speed),
			signal: s.indicator,
			front: size.carFront,
			back: this.d.overhang + this.d.drawbar + size.boxBack,
			halfWidth: Math.max(carOf(this.d).width, this.d.width) / 2,
		};
	}

	tick(s: Session, c: Command) {
		const dynamics = s.dynamics as RoadDynamics;
		if (this.stuck || this.waiting) {
			// Hold the picture until the driver is ready to go on.
			if (this.waiting && (c.pedal || c.brake || c.turn)) this.waiting = false;
			else return;
		}
		this.remember(s, dynamics);
		s.elapsed += dt;
		this.time += dt;
		this.observe(s);
		const learner = this.learner(s);
		this.traffic.step(learner, dt);
		this.surroundings(s, dynamics, learner);
		s.steering.road = this.steeringAid(s.speed);
		s.steering.step(c, s.speed);
		s.checkStalk();
		const next = dynamics.step(s.speed, c, s.steer, s.bend, this.d, true);
		const pose = dynamics.travelOn(
			s.pose,
			s.speed,
			next,
			s.steer,
			this.d,
			true,
		);
		const step = ((s.speed + next) / 2) * dt;
		s.speed = next;
		if (step) {
			s.wheels = wheelTravel(s.wheels, s.pose, pose, step, this.d, true);
			s.pose = pose;
			s.distance += step;
			s.direction = Math.sign(step);
			const here = locate(pose, this.s);
			this.travelled += along(this.s, here.s);
			this.sideways = (here.q - this.q) / Math.max(1e-6, Math.abs(step));
			this.s = here.s;
			this.q = here.q;
			this.locateTrailer(pose);
		}
		this.cup.step(dynamics.longitudinal, dynamics.lateral, dt);
		const crash = this.accident(s);
		if (crash) return this.stop(s, crash);
		this.judge(s, dynamics, learner);
		if (!s.speed && this.parked(s.pose)) s.outcome = "Target reached";
	}

	private locateTrailer(pose: Rig) {
		const a = axle(pose, this.d);
		const back = this.d.overhang + this.d.drawbar;
		const spot = locate(a, this.s - back);
		this.trailerS = spot.s;
		this.trailerQ = spot.q;
	}

	// Slope, surface, wind and the air pushed aside by lorries.
	private surroundings(s: Session, dynamics: RoadDynamics, learner: Learner) {
		const here = roadAt(this.s);
		dynamics.grade = 100 * Math.hypot(here.grade, here.camber);
		dynamics.uphill = here.yaw + Math.atan2(-here.camber, here.grade);
		dynamics.heading = s.pose.yaw;
		const soft = this.onVerge();
		dynamics.footing = 1 - 0.4 * soft;
		dynamics.surface = 0.5 + 2.2 * soft;
		const windy =
			clamp((this.s - windStart) / 60, 0, 1) *
			clamp((windEnd - this.s) / 60, 0, 1);
		this.gust =
			windy *
			(7.5 +
				2.6 * Math.sin(this.time * 0.93) +
				1.8 * Math.sin(this.time * 2.3));
		const size = body(this.d);
		const wash = this.traffic.wash(
			learner,
			-(this.d.overhang + this.d.drawbar),
		);
		const flank =
			(size.boxFront + size.boxBack) *
			Math.max(0.6, (this.d.height ?? 2) - 0.5);
		const air = 0.66 * this.gust * Math.hypot(s.speed, this.gust);
		dynamics.trailerWind = (wash.trailer * flank) / 5.2 + air * flank * 1.1;
		dynamics.carWind = wash.car + air * 5.2;
	}
	// Share of the wheels that have left the tarmac.
	private onVerge() {
		const c = this.section;
		const right = this.rightEdge(this.s);
		const outer = [
			this.q + carOf(this.d).halfTrack - right,
			c.left - (this.q - carOf(this.d).halfTrack),
			this.trailerQ + trailerHalfTrack(this.d) - this.rightEdge(this.trailerS),
			crossSection(this.trailerS).left -
				(this.trailerQ - trailerHalfTrack(this.d)),
		];
		return outer.filter((over) => over > 0.05).length / 2;
	}
	// Beside a lay-by, a slip road or an extra lane, the rig has good reasons to
	// cross the edge of its lane.
	private changingLane() {
		const forks = this.s > forkOut || this.s < forkLength + 20;
		return (
			this.section.extra > 0.02 ||
			(forks && this.zone !== "motorway") ||
			Object.values(bays).some(
				(bay) => this.s > bay.from - 30 && this.s < bay.to + 45,
			)
		);
	}
	// The lay-bys widen the road on its right.
	private rightEdge(s: number) {
		for (const bay of Object.values(bays))
			if (s > bay.from - 14 && s < bay.to + 14) return bay.right + 0.1;
		return crossSection(s).right;
	}

	// Keys and sticks steer relative to the bend, so holding the lane needs only
	// small corrections. A real wheel always keeps full control.
	private steeringAid(speed: number) {
		const v = Math.max(1.5, Math.abs(speed));
		const stiffness = this.d.wheelbase + understeer * v * v;
		const reach = (a: number) => Math.atan((stiffness * a) / (v * v));
		if (!this.laneHelp) return { limit: reach(4.8), neutral: 0 };
		// Hands and tyres need about a third of a second to follow. The lane beside
		// the centre line bends a little more or less than the line itself.
		const ahead = roadAt(this.s + 0.32 * v);
		const bend = ahead.k / (1 - this.q * ahead.k);
		// Where the lane itself drifts sideways, follow it.
		const drift = Math.atan(
			(crossSection(this.s + 6).own - crossSection(this.s - 6).own) / 12,
		);
		const inBay = this.q > this.section.right - 0.6;
		// Judge by the direction of travel. A cornering car points into the bend.
		const straighten =
			(-1.7 / v) * stiffness * (this.sideways - (inBay ? 0 : drift));
		return {
			limit: reach(3.6),
			neutral: Math.atan(stiffness * bend) + clamp(straighten, -0.12, 0.12),
		};
	}

	private observe(s: Session) {
		const { left, right } = this.signalled;
		this.signalled = {
			left: s.indicator === -1 ? (left < 0 ? this.time : left) : -99,
			right: s.indicator === 1 ? (right < 0 ? this.time : right) : -99,
		};
		if (s.look < -0.5 || s.glance < 0) this.looked.left = this.time;
		if (s.look > 0.5 || s.glance > 0) this.looked.right = this.time;
	}
	private signalling(side: "left" | "right", seconds = 0.8) {
		const since = this.signalled[side];
		return since > 0 && this.time - since >= seconds;
	}
	private checked(side: "left" | "right") {
		return this.time - this.looked[side] < 6;
	}

	// Leaving the road ends the attempt. Everything softer becomes a remark.
	private accident(s: Session) {
		const hit = this.traffic.contact(s.pose, roadAt(this.s).y, this.d);
		if (hit) {
			const other = { truck: "lorry", bus: "bus" }[hit.kind as string] ?? "car";
			return `Contact with the ${
				{
					oncoming: `oncoming ${other}`,
					ahead: `${other} ahead`,
					beside: `${other} beside you`,
				}[hit.where]
			}`;
		}
		if (Math.abs(s.bend) > 62 * rad) return "The trailer has jack-knifed";
		const slip = this.zone === "slip";
		if (slip && this.s > slipStart && this.s < joinStart && this.q < 2.5)
			return "You drove past the slip road";
		if (slip && this.s >= leaveEnd && this.q < 2.5)
			return "You drove past the exit";
		const motorway = this.zone === "motorway";
		const room = motorway ? 0.45 : 1.75;
		for (const [spot, q, half] of [
			[this.s, this.q, carOf(this.d).width / 2],
			[this.trailerS, this.trailerQ, this.d.width / 2],
		] as const) {
			const over = Math.max(
				q + half - this.rightEdge(spot),
				crossSection(spot).left - (q - half),
			);
			if (over > room)
				return motorway ? "Contact with the guard rail" : "Off the road";
		}
		return "";
	}
	private stop(s: Session, reason: string) {
		s.strikes++;
		const dynamics = s.dynamics as RoadDynamics;
		dynamics.cruise = undefined;
		dynamics.impact(s.speed);
		s.speed = 0;
		s.contact = reason;
		this.stuck = true;
		if (s.assessed || reason.startsWith("Contact with the ")) s.fail(reason);
	}

	// A remark appears once a mistake has lasted, then rests for a while.
	private remark(title: string, wrong: boolean, lasting: number, rest = 9) {
		const time = wrong ? (this.timers[title] ?? 0) + dt : 0;
		this.timers[title] = time;
		if (!wrong || time < lasting || this.time < (this.quiet[title] ?? 0))
			return;
		this.quiet[title] = this.time + rest;
		const remark = { title, s: this.s, time: this.time };
		this.remarks.push(remark);
		this.fresh.push(remark);
	}
	private praise(title: string, rest = 45) {
		if (this.time < (this.quiet[title] ?? 0)) return;
		this.quiet[title] = this.time + rest;
		this.fresh.push({ title, s: this.s, time: this.time, good: true });
	}
	// A bend driven at a sensible speed without a single fault.
	private judgeBend(speed: number) {
		const { bend } = this;
		if (!bend) {
			const next = roadBends.find(
				({ from, to }) => along(this.s, from) < 0 && along(this.s, to) > 0,
			);
			if (next && speed > 8)
				this.bend = { to: next.to, faults: this.remarks.length };
		} else if (along(this.s, bend.to) < -20) {
			if (this.remarks.length === bend.faults) this.praise("Clean bend");
			this.bend = undefined;
		}
	}
	private judge(s: Session, dynamics: RoadDynamics, learner: Learner) {
		const c = this.section;
		const kmh = s.speed * 3.6;
		const half = c.lane / 2;
		this.remark("Too fast", kmh > this.limit + 4, 1.5);
		if (!this.changingLane()) {
			const outer = (q: number, width: number) =>
				Math.abs(q - c.own) + width / 2 - half;
			const over = Math.max(
				outer(this.q, carOf(this.d).width),
				outer(this.trailerQ, this.d.width),
			);
			this.remark(
				c.oncoming && this.q < c.own
					? "Over the centre line"
					: "Outside the lane",
				over > 0.22 && s.speed > 2,
				0.7,
			);
		}
		this.remark("Wheels on the verge", this.onVerge() > 0, 0.25, 5);
		const lead = this.traffic.gapAhead(learner);
		this.remark(
			"Too close",
			s.speed > 6 && lead.gap < 0.85 * s.speed && lead.speed < s.speed + 1,
			1.6,
		);
		this.remark(
			"The trailer swayed",
			dynamics.handling.sway > 0.16 && kmh > 55,
			0.1,
			12,
		);
		this.changes(s);
		this.judgeBend(s.speed);
	}
	// Moves that need a signal and a look first.
	private changes(s: Session) {
		const need = (what: string, side: "left" | "right") => {
			if (!this.signalling(side))
				this.remark(`${what} without signalling`, true, 0);
			if (side === "left" && !this.checked("left"))
				this.remark(`${what} without a look left`, true, 0);
		};
		const once = (key: string, now: boolean, act: () => void) => {
			if (now && !this.timers[key]) act();
			this.timers[key] = now ? 1 : (this.timers[key] ?? 0);
		};
		if (this.travelled < 90)
			once("away", this.q < bays.north.left - 1 && s.speed > 0.2, () =>
				need("Pulled out", "left"),
			);
		if (this.s < slipStart) {
			this.timers.join = 0;
			this.joined = false;
		}
		const beside = this.s > joinStart && this.s < joinEnd + taper + 30;
		if (beside && this.q < motorwayLane - 0.1)
			once("join", true, () => {
				this.joined = true;
				need("Joined", "left");
				const faults = this.remarks.length;
				this.remark("Joined too slowly", s.speed * 3.6 < 60, 0);
				if (this.remarks.length === faults && s.speed * 3.6 > 70)
					this.praise("Joined at the right speed");
			});
		if (this.s < leaveStart - taper - 100) this.timers.leave = 0;
		if (this.s > leaveStart - taper && this.s < leaveEnd)
			once("leave", this.q > motorwayLane + 0.1, () => need("Left", "right"));
	}

	parked(pose: Rig) {
		const size = body(this.d);
		for (const bay of Object.values(bays)) {
			if (this.target ? bay !== this.target : this.travelled < 500) continue;
			const yaw = roadAt(this.s).yaw;
			if (
				this.s + size.carFront < bay.to + 0.5 &&
				this.trailerS - size.boxBack > bay.from - 0.5 &&
				this.q - carOf(this.d).width / 2 > bay.left - 0.2 &&
				this.trailerQ - this.d.width / 2 > bay.left - 0.2 &&
				Math.abs(angle(pose.yaw - yaw)) < 4 * rad &&
				Math.abs(angle(pose.trailer - yaw)) < 4 * rad
			)
				return this.travelled > 100;
		}
		return false;
	}

	result(pose: Rig) {
		const done = this.parked(pose);
		const parallel =
			Math.abs(angle(pose.trailer - pose.yaw)) < 4 * rad &&
			Math.abs(angle(pose.yaw - roadAt(this.s).yaw)) < 4 * rad;
		return { done, parallel, clear: done, gap: 0 };
	}

	// Keep the last half minute, five times a second.
	private remember(s: Session, dynamics: RoadDynamics) {
		const last = this.history[this.history.length - 1];
		if (last && this.time - last.time < 0.2) return;
		const { pose, speed, distance, elapsed, wheels } = s;
		const { indicator, cancelDirection, strikes } = s;
		const { q, trailerS, trailerQ, travelled, joined, sideways } = this;
		this.history.push({
			time: this.time,
			session: {
				pose,
				speed,
				distance,
				elapsed,
				wheels,
				indicator,
				cancelDirection,
				strikes,
			},
			steering: s.steering.copy(),
			dynamics: dynamics.copy(),
			road: Object.assign(
				{ s: this.s, q, trailerS, trailerQ, travelled, joined, sideways },
				{
					remarks: [...this.remarks],
					timers: { ...this.timers },
					quiet: { ...this.quiet },
					looked: { ...this.looked },
					signalled: { ...this.signalled },
				},
			),
			traffic: this.traffic.copy(),
			cup: this.cup.copy(),
		});
		if (this.history.length > 160) this.history.shift();
	}
	get canRewind() {
		return this.history.length > 5;
	}
	clearHistory() {
		this.history = [];
	}
	rewind(s: Session) {
		const index = Math.max(0, this.history.length - 26);
		const past = this.history[index];
		if (!past) return;
		this.history.length = index;
		Object.assign(s, past.session);
		s.steering.restore(past.steering);
		(s.dynamics as RoadDynamics).restore(past.dynamics);
		Object.assign(this, past.road);
		this.traffic = past.traffic.copy();
		this.cup = past.cup.copy();
		this.time = past.time;
		this.bend = undefined;
		this.fresh = [];
		this.stuck = false;
		this.waiting = true;
		s.contact = "";
	}

	// --- Advice --------------------------------------------------------------
	coach(s: Session) {
		const stage = (title: string, detail: string, part = 1) => ({
			title,
			detail,
			part,
			aim: null,
		});
		if (this.waiting)
			return stage("Ready?", "Press {forward} to drive on from here.", 1);
		const dynamics = s.dynamics as RoadDynamics;
		const kmh = Math.round(s.speed * 3.6);
		if (dynamics.handling.sway > 0.13 && kmh > 50)
			return stage(
				"The trailer is swaying",
				"Hold the wheel straight and brake firmly. Do not steer against it.",
				-1,
			);
		const urgent = this.hazard(s, kmh);
		if (urgent) return stage(...urgent);
		return stage(...this.plan(s, kmh));
	}
	private hazard(
		s: Session,
		kmh: number,
	): [string, string, number?] | undefined {
		const lead = this.traffic.gapAhead(this.learner(s));
		if (s.speed > 5 && lead.gap < 1.25 * s.speed && lead.speed < s.speed + 1.5)
			return [
				"Keep your distance",
				t`${Math.round(lead.gap)} m to the vehicle ahead. Drop back to ${Math.round(kmh / 2)} m, half your speed in metres.`,
				-1,
			];
		const bend = this.nextBend(s.speed);
		if (bend) return bend;
		const limit = this.nextLimit(s.speed);
		if (limit) return limit;
		if (this.changingLane()) return undefined;
		const off = this.laneOffset,
			trailer = this.trailerQ - this.laneCentre;
		if (s.speed > 3 && Math.abs(off) > 0.55)
			return [
				"Hold your lane",
				off > 0
					? "You are too far right. Look far ahead and steer a little left."
					: "You are too far left. Look far ahead and steer a little right.",
				-1,
			];
		if (s.speed > 3 && Math.abs(trailer) > 0.75)
			return [
				"Hold your lane",
				t`The trailer cuts in on the ${trailer > 0 ? "right" : "left"}. Keep the car further out in this bend.`,
				-1,
			];
		return undefined;
	}
	private nextBend(speed: number): [string, string, number] | undefined {
		for (const bend of roadBends) {
			const far = along(this.s, bend.from);
			if (far > 260 || along(this.s, bend.to) < 15) continue;
			const wanted = bend.speed / 3.6;
			const need = (speed ** 2 - wanted ** 2) / (2 * 1.4) + speed * 1.6;
			if (speed < wanted + 1.4 || Math.max(0, far) > need) continue;
			const side = bend.side > 0 ? "right" : "left";
			return [
				"Slow down for the bend",
				far > 5
					? t`Tight ${side} bend in ${round(far)} m. Brake now, down to about ${bend.speed} km/h.`
					: t`Ease off to about ${bend.speed} km/h and steer smoothly.`,
				-1,
			];
		}
		return undefined;
	}
	private nextLimit(speed: number): [string, string, number] | undefined {
		if (speed * 3.6 > this.limit + 3)
			return [
				"Check your speed",
				t`${this.limit} km/h with a trailer here. Ease off until you are below it.`,
				-1,
			];
		for (const limit of limits) {
			const far = along(this.s, limit.from);
			const wanted = limit.speed / 3.6;
			if (far < 0 || far > 260 || speed < wanted + 0.8) continue;
			const need = (speed ** 2 - wanted ** 2) / (2 * 1.1) + speed * 2;
			if (far > need) continue;
			const village = limit.from === villageStart;
			return [
				village ? "Village ahead" : "Check your speed",
				t`${limit.speed} km/h in ${round(far)} m. Let the car roll and brake gently.`,
				0,
			];
		}
		return undefined;
	}
	// What to do next when nothing is wrong.
	private plan(s: Session, kmh: number): [string, string, number] {
		if (this.travelled < 45 && this.q > bays.north.left - 0.6) {
			// Once the car rolls out, it is too late for the mirrors. And the signal
			// goes off by itself as soon as the wheel comes back.
			const rolling = s.speed > 2;
			if (!rolling && !this.signalling("left", 0))
				return [
					"Check your mirrors",
					"First the left mirror, then signal left {with signalLeft}.",
					0,
				];
			if (!rolling && !this.checked("left"))
				return [
					"Check your mirrors",
					"Look over your left shoulder {with lookLeft} or enlarge the mirror {with mirrorLeft}. Wait for a gap.",
					0,
				];
			return [
				"Pull out gently",
				"When the lane is clear, press {forward} and steer onto the road.",
				0,
			];
		}
		const motorway = this.motorwayPlan(s, kmh);
		if (motorway) return motorway;
		const target = this.target;
		const far = target ? onward(this.s, target.from) : Infinity;
		if (target && far < 420) {
			const inside = this.s + body(this.d).carFront;
			if (this.q > target.left && far < -10)
				return [
					"Pull in and stop",
					t`Stop inside the lay-by, parallel to the road. ${Math.max(0, Math.round(target.to - inside))} m of room left.`,
					3,
				];
			return [
				"Pull in and stop",
				far > 0
					? t`Lay-by on the right in ${round(far)} m. Mirror, signal right {with signalRight}, then slow down.`
					: "Steer into the lay-by and bring the trailer in behind you.",
				3,
			];
		}
		const slope = roadAt(this.s + 90).grade;
		if (Math.abs(slope) > 0.042 && Math.abs(roadAt(this.s + 180).grade) > 0.035)
			return [
				"Hill ahead",
				slope > 0
					? "Take some speed into the climb. The trailer will slow you down."
					: "Ease off early and let the engine hold you back.",
				1,
			];
		return [
			"Follow the road",
			this.zone === "village"
				? "Leave room to parked cars and kerbs. The trailer follows inside your line."
				: "Look far ahead, where you want to be in five seconds.",
			1,
		];
	}
	private leaving(exit: number): [string, string, number] {
		const distance = t`Exit in ${round(exit)} m.`;
		let detail = t`${distance} Stay right and signal {with signalRight} at the first marker.`;
		if (exit <= 0)
			detail =
				this.q < motorwayLane
					? "Move into the exit lane now. Brake only once you are in it."
					: "Now brake for the bend. The exit is tighter than it feels.";
		else if (this.signalling("right", 0))
			detail = t`${distance} Keep your speed. You brake in the exit lane.`;
		else if (exit <= firstBeacon)
			detail = t`${distance} Signal right now {with signalRight}.`;
		return ["Leave the motorway", detail, 2];
	}
	private motorwayPlan(
		s: Session,
		kmh: number,
	): [string, string, number] | undefined {
		const at = this.s;
		if (at > slipStart - 80 && at < joinStart)
			return [
				"Build up speed",
				at < joinStart - 40
					? "Take the slip road gently. Accelerate once it runs straight."
					: "Full throttle now, up to 80 km/h.",
				0,
			];
		if (
			at >= joinStart &&
			at < joinEnd + taper &&
			this.q > motorwayLane - 0.2
		) {
			if (kmh < 68)
				return ["Build up speed", "Use the whole lane to reach 80 km/h.", 0];
			return [
				"Join the motorway",
				!this.signalling("left", 0)
					? "Signal left {with signalLeft}."
					: !this.checked("left")
						? "Check the mirror {with mirrorLeft} and look over your shoulder {with lookLeft}."
						: t`Choose a gap and move over smoothly. ${Math.round(joinEnd - at + taper / 2)} m left.`,
				1,
			];
		}
		if (this.zone !== "motorway") return undefined;
		const exit = leaveStart - at;
		if (this.course === "motorway" ? exit < 520 : exit < 320)
			return this.leaving(exit);
		const lorry = this.traffic.vehicles.some((v) => {
			if (v.lane !== "left" || v.kind !== "truck") return false;
			const p = this.traffic.pose(v);
			return Math.hypot(p.x - s.pose.x, p.z - s.pose.z) < 26;
		});
		if (lorry)
			return [
				"Lorry passing",
				"It pushes, then pulls. Hold the wheel steady and let it go by.",
				2,
			];
		if (this.gust > 3)
			return [
				"Hold your lane",
				"Crosswind from the left. Both hands on the wheel, a little slower.",
				2,
			];
		return [
			"Stay right",
			kmh > 40 && kmh < 72
				? "Go up to 80 km/h. Too slow is dangerous here as well."
				: "80 km/h, the right lane and a good gap. Check the mirrors now and then.",
			2,
		];
	}
}
export const windStart = joinEnd + 1250;
const windEnd = windStart + 520;
const firstBeacon = 300; // metres before the exit lane
const round = (metres: number) =>
	metres > 60
		? Math.round(metres / 10) * 10
		: Math.max(5, Math.round(metres / 5) * 5);
