import type { Heard } from "./audio.ts";
import { type CarType, cars } from "./cars.ts";
import { overlaps } from "./parking.ts";
import {
	axle,
	body,
	carOutline,
	clamp,
	type Dimensions,
	outline,
	type Point,
	type Pose,
	type Rig,
} from "./rig.ts";
import {
	bendSpeed,
	type Lane,
	lanes,
	limitAt,
	motorwayLane,
	type RoadPoint,
	roadLength,
	zoneAt,
} from "./road-map.ts";

// Other people on the open road. They hold a wished speed, keep their distance,
// overtake slower traffic and leave room for a trailer that wants to join.
// Everything follows from the seed and the driver's own path, so a run can be
// rewound, replayed and tested.
export type TrafficKind = CarType | "truck" | "bus";
type LaneName = keyof typeof lanes;

// Footprints in metres. The origin is the rear axle, on a truck that of the
// tractor, whose semi-trailer reaches far behind it.
export const trafficSizes: Record<
	TrafficKind,
	{ front: number; back: number; width: number; height: number }
> = {
	...(Object.fromEntries(
		Object.entries(cars).map(([kind, c]) => [
			kind,
			{
				front: c.wheelbase + c.nose,
				back: c.overhang - c.tail,
				width: c.width,
				height: c.height,
			},
		]),
	) as Record<
		CarType,
		{ front: number; back: number; width: number; height: number }
	>),
	truck: { front: 5.1, back: 11.3, width: 2.55, height: 3.98 },
	bus: { front: 8.7, back: 3.4, width: 2.55, height: 3.25 },
};

interface RoadVehicle {
	id: number;
	kind: TrafficKind;
	color: number; // 0 to 1, picks the paint
	lane: LaneName;
	at: number; // distance along that lane
	speed: number; // m/s
	wish: number;
	braking: boolean;
	signal: -1 | 0 | 1;
	travel: number; // rolling distance, for the wheels
	shift: number; // sideways offset still to cover while changing lane
	settled: number; // seconds since the last lane change
}

// The learner as others see them.
export interface Learner {
	s: number; // loop distance of the rear axle
	q: number;
	trailerQ: number;
	speed: number;
	signal: number;
	front: number; // reach of the rig ahead of and behind the rear axle
	back: number;
	halfWidth: number;
}

const view = { ahead: 620, behind: 230 };
// How busy each lane is: the usual gap between two vehicles in metres.
const busy: Record<LaneName, { gap: number; from: number; to: number }> = {
	ahead: { gap: 260, from: 21, to: 26 },
	oncoming: { gap: 190, from: 20, to: 27 },
	right: { gap: 120, from: 22, to: 25 },
	left: { gap: 150, from: 31, to: 38 },
	farLeft: { gap: 130, from: 30, to: 38 },
	farRight: { gap: 90, from: 22, to: 27 },
};
const heavy = (kind: TrafficKind) => kind === "truck" || kind === "bus";
const neighbour: Partial<Record<LaneName, LaneName>> = {
	right: "left",
	left: "right",
	farRight: "farLeft",
	farLeft: "farRight",
};
// A vehicle changing lane takes up both until it has mostly moved over.
const sidewards = 1.15; // m/s
const wayOut = (v: RoadVehicle) => Math.max(0, Math.abs(v.shift) - 1.1);
const occupies = (v: RoadVehicle, lane: LaneName) =>
	v.lane === lane || (wayOut(v) > 0 && neighbour[v.lane] === lane);

export class RoadTraffic {
	vehicles: RoadVehicle[] = [];
	private seed: number;
	private count = 0;
	// The next vehicle for each lane: how far behind the last, and how fast.
	private queue: Partial<Record<LaneName, { gap: number; wish: number }>> = {};
	readonly density: number;
	constructor(seed = 1, density = 1) {
		this.seed = seed >>> 0;
		this.density = density;
	}
	copy() {
		const copy = new RoadTraffic(this.seed, this.density);
		copy.vehicles = this.vehicles.map((v) => ({ ...v }));
		copy.count = this.count;
		copy.queue = { ...this.queue };
		return copy;
	}
	private random() {
		// Mulberry32. The state is one number, so a copy continues identically.
		this.seed = (this.seed + 0x6d2b79f5) >>> 0;
		let t = this.seed;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}
	private between(from: number, to: number) {
		return from + (to - from) * this.random();
	}

	step(learner: Learner, seconds: number) {
		if (!this.density) return;
		for (const lane of Object.values(lanes)) this.populate(lane, learner);
		for (const v of this.vehicles) this.drive(v, learner, seconds);
	}

	// Where the learner is, or would be, on a lane.
	private beside(lane: Lane, learner: Learner) {
		const middle = (lane.from + lane.to) / 2;
		const s =
			middle +
			((((learner.s - middle) % roadLength) + 1.5 * roadLength) % roadLength) -
			roadLength / 2;
		return { at: lane.distanceOf(s), s };
	}

	// Keep a stretch around the learner filled. New vehicles appear far away.
	private populate(lane: Lane, learner: Learner) {
		const { at, s } = this.beside(lane, learner);
		const own = this.vehicles.filter((v) => v.lane === lane.name);
		if (s < lane.from - 600 || s > lane.to + 260) {
			if (own.length)
				this.vehicles = this.vehicles.filter((v) => v.lane !== lane.name);
			delete this.queue[lane.name];
			return;
		}
		const same = lane.direction > 0;
		const low = Math.max(0, at - (same ? view.behind : view.ahead)),
			high = Math.min(lane.length, at + (same ? view.ahead : view.behind));
		if (own.some((v) => v.at < low - 1 || v.at > high + 1))
			this.vehicles = this.vehicles.filter(
				(v) => v.lane !== lane.name || (v.at >= low - 1 && v.at <= high + 1),
			);
		const next = this.queue[lane.name];
		if (!next) {
			// Arriving on a road: traffic is already there, just not next to us.
			for (let d = low; d < high; ) {
				const { gap, wish } = this.draw(lane.name);
				d += gap;
				if (d < high && Math.abs(d - at) > 75) this.add(lane, d, wish);
			}
			this.queue[lane.name] = this.draw(lane.name);
			return;
		}
		// Faster traffic comes up from behind, slower traffic is caught up.
		const closing = same ? next.wish - learner.speed : next.wish;
		const edge = closing > 0.8 ? low : closing < -0.8 ? high : undefined;
		if (
			edge === undefined ||
			this.vehicles.some(
				(v) => occupies(v, lane.name) && Math.abs(v.at - edge) < next.gap,
			)
		)
			return;
		this.add(lane, edge, next.wish);
		this.queue[lane.name] = this.draw(lane.name);
	}
	private draw(name: LaneName) {
		const { gap, from, to } = busy[name];
		return {
			gap: (gap * this.between(0.55, 1.7)) / this.density,
			wish: this.between(from, to),
		};
	}
	private add(lane: Lane, at: number, wish: number) {
		const roll = this.random();
		const trucks =
			lane.name === "right" || lane.name === "farRight"
				? 0.55
				: lane.road === "country"
					? 0.1
					: 0;
		const types = Object.keys(cars) as CarType[];
		const kind: TrafficKind =
			roll < trucks
				? "truck"
				: roll < trucks + 0.05 && trucks
					? "bus"
					: types[Math.floor(this.random() * types.length)];
		const speed = heavy(kind) ? Math.min(wish, this.between(21.5, 24.2)) : wish;
		this.vehicles.push({
			id: ++this.count,
			kind,
			color: this.random(),
			lane: lane.name,
			at,
			speed: Math.min(speed, this.allowed(lane, at, speed)),
			wish: speed,
			braking: false,
			signal: 0,
			travel: 0,
			shift: 0,
			settled: 0,
		});
	}

	// Speed for the limits and bends in view, braking early for both.
	private allowed(lane: Lane, at: number, wish: number) {
		let speed = wish;
		if (lane.road === "motorway") return speed;
		for (let far = 0; far <= 120; far += 20) {
			const d = at + far;
			if (d > lane.length) break;
			const s = lane.loopAt(d);
			const inside = s >= lane.from && s < lane.to;
			const posted = inside ? (limitAt(s).posted ?? 100) : 100;
			const calm = Math.min(posted + 2, bendSpeed(lane.at(d).k, 3)) / 3.6;
			speed = Math.min(speed, Math.sqrt(calm * calm + 2 * 1.3 * far));
		}
		return speed;
	}

	private drive(v: RoadVehicle, learner: Learner, seconds: number) {
		const lane = lanes[v.lane];
		const pull = heavy(v.kind) ? 0.55 : 1.25;
		const wish = this.allowed(lane, v.at, v.wish);
		let push = pull * (1 - (v.speed / Math.max(1, wish)) ** 4);
		const lead = this.ahead(v, learner);
		if (lead) {
			const closing = v.speed - lead.speed;
			const want =
				3 +
				Math.max(
					0,
					1.35 * v.speed + (v.speed * closing) / (2 * Math.sqrt(pull * 2)),
				);
			push -= pull * (want / Math.max(0.6, lead.gap)) ** 2;
		}
		push = clamp(push, -7.5, pull);
		v.speed = Math.max(0, v.speed + push * seconds);
		v.braking = push < -0.9 || v.speed < 0.2;
		v.at += v.speed * seconds;
		v.travel += v.speed * seconds;
		v.settled += seconds;
		v.shift -= clamp(v.shift, -sidewards * seconds, sidewards * seconds);
		if (!v.shift) v.signal = 0;
		if (v.settled > 4) this.considerLane(v, lead, learner);
	}

	// Whoever pulls out keeps an eye on the vehicle they could still run into.
	private ahead(v: RoadVehicle, learner: Learner) {
		const lead = this.leader(v, v.lane, learner);
		const old = wayOut(v) && neighbour[v.lane];
		const left = old && this.leader(v, old, learner);
		if (!left || (lead && lead.gap < left.gap)) return lead;
		const closing = (v.speed - left.speed) * (wayOut(v) / sidewards);
		return left.gap < closing + 2 ? left : lead;
	}
	// Nearest vehicle or learner ahead in a lane, as a bumper-to-bumper gap.
	private leader(v: RoadVehicle, lane: LaneName, learner: Learner) {
		const front = v.at + trafficSizes[v.kind].front;
		let best: { gap: number; speed: number } | undefined;
		const offer = (gap: number, speed: number) => {
			if (gap > -4 && gap < 160 && (!best || gap < best.gap))
				best = { gap, speed };
		};
		for (const o of this.vehicles)
			if (o !== v && occupies(o, lane) && o.at > v.at)
				offer(o.at - trafficSizes[o.kind].back - front, o.speed);
		const spot = this.learnerIn(lane, learner);
		if (spot && spot.at > v.at)
			offer(spot.at - learner.back - front, learner.speed);
		return best;
	}
	private learnerIn(name: LaneName, learner: Learner) {
		const lane = lanes[name];
		if (lane.direction < 0) return this.oncomingLearner(lane, learner);
		const { at, s } = this.beside(lane, learner);
		if (s < lane.from || s > lane.to) return undefined;
		const near = (q: number) =>
			Math.abs(q - lane.centre) < learner.halfWidth + 1.25;
		// A trailer signalling beside the motorway is let in.
		const joining =
			name === "right" && learner.signal < 0 && learner.q > motorwayLane;
		return near(learner.q) || near(learner.trailerQ) || joining
			? { at }
			: undefined;
	}
	// Somebody on the wrong side of the road makes oncoming traffic brake hard.
	private oncomingLearner(lane: Lane, learner: Learner) {
		if (lane.name !== "oncoming" || learner.q - learner.halfWidth > -0.6)
			return undefined;
		const { at, s } = this.beside(lane, learner);
		return s > lane.from && s < lane.to ? { at } : undefined;
	}

	// Overtake on the left, then return to the right as the rules require.
	private considerLane(
		v: RoadVehicle,
		lead: { gap: number; speed: number } | undefined,
		learner: Learner,
	) {
		const { front, back } = trafficSizes[v.kind];
		const right = v.lane === "right" || v.lane === "farRight";
		const other = neighbour[v.lane];
		if (!other) return;
		const wants = right
			? lead && lead.gap < 60 && lead.speed < v.wish - 0.7
			: heavy(v.kind) || v.wish < 34;
		if (!wants) return;
		const free = this.vehicles.every((o) => {
			if (o === v || !occupies(o, other)) return true;
			const size = trafficSizes[o.kind];
			const ahead = o.at - size.back - (v.at + front);
			const behind = v.at - back - (o.at + size.front);
			if (ahead > 0)
				return ahead > (right ? 25 : 55 + 6 * Math.max(0, v.speed - o.speed));
			return behind > 12 + Math.max(0, o.speed - v.speed) * 5;
		});
		if (!free || this.learnerBlocks(v, other, learner)) return;
		v.shift = lanes[v.lane].centre - lanes[other].centre;
		v.shift *= lanes[v.lane].direction;
		v.signal = right ? -1 : 1;
		v.lane = other;
		v.settled = 0;
	}
	private learnerBlocks(v: RoadVehicle, name: LaneName, learner: Learner) {
		const lane = lanes[name];
		if (lane.direction < 0 || Math.abs(learner.q - lane.centre) > 3)
			return false;
		const { at } = this.beside(lane, learner);
		const { front, back } = trafficSizes[v.kind];
		return (
			at - learner.back - (v.at + front) < 40 &&
			v.at - back - (at + learner.front) < 14
		);
	}

	loopPosition(v: RoadVehicle) {
		return lanes[v.lane].loopAt(v.at);
	}
	// World pose of a vehicle's rear axle.
	pose(v: RoadVehicle): RoadPoint {
		const p = lanes[v.lane].at(v.at);
		if (!v.shift) return p;
		const slope = clamp(
			-Math.sign(v.shift) * (sidewards / Math.max(6, v.speed)),
			-0.12,
			0.12,
		);
		return {
			...p,
			x: p.x + v.shift * Math.cos(p.yaw),
			z: p.z + v.shift * Math.sin(p.yaw),
			yaw: p.yaw + slope,
		};
	}

	// Whether anybody drives past a place.
	passing({ x, z }: Point, within: number) {
		return this.vehicles.some((v) => {
			const at = this.pose(v);
			return v.speed > 0 && Math.hypot(at.x - x, at.z - z) < within;
		});
	}

	// The vehicle touched by the rig, if any.
	// Whom the rig touches, and where that vehicle is: in front of the car, beside
	// the rig, or coming the other way.
	contact(p: Rig, height: number, d: Dimensions) {
		const b = body(d);
		const parts = [
			carOutline(p, d),
			outline(axle(p, d), d.width, b.boxFront, b.boxBack),
		];
		for (const v of this.vehicles) {
			const pose = this.pose(v);
			if (Math.hypot(pose.x - p.x, pose.z - p.z) > 30) continue;
			if (Math.abs(pose.y - height) > 3) continue; // on a bridge
			const foot = footprint(pose, v.kind);
			if (!parts.some((part) => overlaps(part, foot))) continue;
			const forward =
				(pose.x - p.x) * Math.sin(p.yaw) - (pose.z - p.z) * Math.cos(p.yaw);
			const tail = forward - trafficSizes[v.kind].back;
			const where: "oncoming" | "ahead" | "beside" =
				v.lane === "oncoming"
					? "oncoming"
					: tail > b.carFront - 1.5
						? "ahead"
						: "beside";
			return { kind: v.kind, where };
		}
		return undefined;
	}

	// The vehicle that somebody hears best, and how fast it comes closer.
	heard(ear: Point, velocity: Point): Heard | undefined {
		let best: Heard | undefined;
		let loudest = 0;
		for (const v of this.vehicles) {
			const { x, z, yaw } = this.pose(v);
			const dx = x - ear.x,
				dz = z - ear.z;
			const distance = Math.max(2, Math.hypot(dx, dz));
			const large = heavy(v.kind);
			const loud = ((large ? 2 : 1) * v.speed) / distance;
			if (loud <= loudest) continue;
			loudest = loud;
			const closing =
				((velocity.x - Math.sin(yaw) * v.speed) * dx +
					(velocity.z + Math.cos(yaw) * v.speed) * dz) /
				distance;
			best = { x, z, speed: v.speed, closing, heavy: large };
		}
		return best;
	}

	// Air pushed aside by a lorry: first away from it, then towards its side.
	// Positive forces act to the right. Reported for a trailer and the car.
	wash(learner: Learner, trailerAt: number) {
		let car = 0,
			trailer = 0;
		for (const v of this.vehicles) {
			if (!heavy(v.kind)) continue;
			const lane = lanes[v.lane];
			const side = lane.centre + v.shift * lane.direction - learner.q;
			const apart = Math.abs(side);
			if (apart > 5.5 || apart < 1) continue;
			const { at, s } = this.beside(lane, learner);
			if (s < lane.from || s > lane.to) continue;
			// Way by which the lorry's nose has passed the point in question.
			const nose = v.at + trafficSizes[v.kind].front;
			const strength =
				-Math.sign(side) * 780 * (v.speed / 24) ** 2 * (3.75 / apart);
			const shape = (x: number) =>
				Math.exp(-((x / 3) ** 2)) - 0.8 * Math.exp(-(((x - 8.5) / 5) ** 2));
			car += 0.4 * strength * shape(nose - at);
			trailer += strength * shape(nose - (at + trailerAt * lane.direction));
		}
		return { car, trailer };
	}

	// Gap to the vehicle ahead in the learner's own lane, in metres.
	gapAhead(learner: Learner) {
		const none = { gap: Infinity, speed: 0 };
		const zone = zoneAt(learner.s);
		// Nobody else uses the slip roads and the lanes beside the motorway.
		if (zone === "slip" || (zone === "motorway" && learner.q > motorwayLane))
			return none;
		const name: LaneName =
			zone !== "motorway" ? "ahead" : learner.q < 0 ? "left" : "right";
		const lane = lanes[name];
		const { at } = this.beside(lane, learner);
		let { gap, speed } = none;
		for (const v of this.vehicles) {
			if (v.lane !== name || v.at < at) continue;
			const free = v.at - trafficSizes[v.kind].back - at - learner.front;
			if (free < gap) {
				gap = free;
				speed = v.speed;
			}
		}
		return { gap, speed };
	}
}

export function footprint(pose: Pose, kind: TrafficKind) {
	const { front, back, width } = trafficSizes[kind];
	return outline(pose, width, front, back);
}
