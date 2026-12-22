import { angle, clamp, type Point, type Pose, rad } from "./rig.ts";

// The open-road training loop: a country road with bends, hills and a village,
// a slip road, a stretch of motorway and the way back. Everything is measured
// along one reference line: s is the distance driven, q the offset to its right.
// Pure geometry, so rules, traffic, coaching and scenery cannot disagree.

// The loop is drawn the way roads are designed: straights joined by bends whose
// steering angle builds up and unwinds evenly. y is the height at the far end.
interface Straight {
	straight: number;
	y: number;
	name?: string;
}
interface Bend {
	bend: number; // degrees, positive to the right
	radius: number;
	ease: number; // length over which the bend tightens, and opens again
	y: number;
	name?: string;
}
// Two straights take up whatever length closes the loop exactly.
const elements: (Straight | Bend)[] = [
	{ straight: 520, y: 6, name: "layby" },
	{ bend: 62, radius: 190, ease: 50, y: 10 },
	{ straight: 120, y: 14 },
	{ bend: -48, radius: 150, ease: 45, y: 19 },
	{ straight: 90, y: 23 },
	{ bend: 96, radius: 105, ease: 40, y: 31 },
	{ straight: 140, y: 38 },
	{ bend: -70, radius: 125, ease: 40, y: 44 },
	{ straight: 60, y: 45 },
	{ bend: 75, radius: 62, ease: 30, y: 41, name: "crest" },
	{ straight: 220, y: 29 },
	{ bend: -25, radius: 260, ease: 40, y: 22.5, name: "approach" },
	{ straight: 190, y: 20.5, name: "village" },
	{ bend: 22, radius: 140, ease: 25, y: 19.5 },
	{ straight: 140, y: 19, name: "school" },
	{ bend: -30, radius: 110, ease: 20, y: 19 },
	{ straight: 150, y: 20, name: "villageEnd" },
	{ bend: 28, radius: 320, ease: 60, y: 29 },
	{ straight: 300, y: 46, name: "climb" },
	{ bend: -52, radius: 210, ease: 50, y: 49 },
	{ straight: 260, y: 42, name: "forest" },
	{ bend: 36, radius: 180, ease: 45, y: 36 },
	{ straight: 170, y: 28 },
	{ bend: -44, radius: 130, ease: 40, y: 22 },
	{ straight: 190, y: 15, name: "lake" },
	{ bend: 118, radius: 160, ease: 50, y: 8 },
	{ straight: 420, y: 5.5, name: "parking" },
	{ bend: 92, radius: 75, ease: 45, y: 1, name: "ramp" },
	{ straight: 360, y: 0, name: "join" },
	{ bend: -14, radius: 1600, ease: 150, y: 4 },
	{ straight: 500, y: 13, name: "cruise" },
	{ bend: 28, radius: 1400, ease: 150, y: 8 },
	{ straight: 350, y: 1.5 },
	{ bend: -14, radius: 1800, ease: 150, y: -2 },
	{ straight: 480, y: 0, name: "leave" },
	{ bend: 100, radius: 70, ease: 40, y: 4.5, name: "exit" },
];
const closing = ["parking", "cruise"];

const lengthOf = (e: Straight | Bend) =>
	"straight" in e ? e.straight : Math.abs(e.bend) * rad * e.radius + e.ease;
// Curvature (1/m, positive to the right) at distance t into an element.
function curvature(e: Straight | Bend, t: number) {
	if ("straight" in e) return 0;
	const share = clamp(Math.min(t, lengthOf(e) - t) / e.ease, 0, 1);
	return (Math.sign(e.bend) * share) / e.radius;
}
// Its integral: how far the road has turned since the element began.
function turned(e: Straight | Bend, t: number) {
	if ("straight" in e) return 0;
	const length = lengthOf(e);
	const eased = (u: number) => (u * u) / (2 * e.ease);
	const u = Math.min(t, length - e.ease);
	const angleSoFar =
		t <= e.ease
			? eased(t)
			: e.ease / 2 +
				(u - e.ease) +
				(t > length - e.ease ? t - u - eased(t - u) : 0);
	return (Math.sign(e.bend) * angleSoFar) / e.radius;
}

// Follow the elements from a starting pose with Simpson's rule per piece.
function trace(p: Pose, e: Straight | Bend, from: number, to: number): Pose {
	const yaw = (t: number) => p.yaw + turned(e, t) - turned(e, from);
	const h = to - from,
		a = yaw(from),
		m = yaw((from + to) / 2),
		b = yaw(to);
	return {
		x: p.x + (h * (Math.sin(a) + 4 * Math.sin(m) + Math.sin(b))) / 6,
		z: p.z - (h * (Math.cos(a) + 4 * Math.cos(m) + Math.cos(b))) / 6,
		yaw: b,
	};
}
const startYaw = 100 * rad;
function closeLoop() {
	let p: Pose = { x: 0, z: 0, yaw: startYaw };
	const free: { e: Straight; yaw: number }[] = [];
	for (const e of elements) {
		if ("straight" in e && closing.includes(e.name ?? ""))
			free.push({ e, yaw: p.yaw });
		const length = lengthOf(e),
			n = Math.ceil(length);
		for (let i = 0; i < n; i++)
			p = trace(p, e, (length * i) / n, (length * (i + 1)) / n);
	}
	// Solve for the two extra lengths that cancel the remaining gap.
	const [a, b] = free;
	const ax = Math.sin(a.yaw),
		az = -Math.cos(a.yaw),
		bx = Math.sin(b.yaw),
		bz = -Math.cos(b.yaw);
	const det = ax * bz - az * bx;
	a.e.straight += (-p.x * bz + p.z * bx) / det;
	b.e.straight += (-ax * p.z + az * p.x) / det;
	return [a.e.straight, b.e.straight];
}
export const closingStraights = closeLoop();

// Named places along the loop, in metres from the start.
const starts: Record<string, number> = {};
let total = 0;
for (const e of elements) {
	if (e.name) starts[e.name] = total;
	total += lengthOf(e);
}
export const roadLength = total;
const count = Math.round(total);
const spacing = total / count;

// World offset, clear of the town, the yard and the challenge grounds.
const origin = { x: 1400, z: -400 };
const xs = new Float64Array(count),
	zs = new Float64Array(count),
	ys = new Float64Array(count),
	yaws = new Float64Array(count),
	bends = new Float64Array(count);

(function survey() {
	let p: Pose = { ...origin, yaw: startYaw };
	let index = 0,
		begin = 0,
		height = elements[elements.length - 1].y;
	const profile = new Float64Array(count);
	for (const e of elements) {
		const length = lengthOf(e);
		let t = 0;
		while (index < count && index * spacing < begin + length - 1e-9) {
			const next = index * spacing - begin;
			p = trace(p, e, t, next);
			t = next;
			xs[index] = p.x;
			zs[index] = p.z;
			yaws[index] = p.yaw;
			bends[index] = curvature(e, t);
			profile[index] = height + ((e.y - height) * t) / length;
			index++;
		}
		p = trace(p, e, t, length);
		begin += length;
		height = e.y;
	}
	// Round off the crests and dips: two running means over 90 m each.
	const window = 45;
	let source = profile;
	for (let pass = 0; pass < 2; pass++) {
		const smoothed = new Float64Array(count);
		let sum = 0;
		for (let i = -window; i <= window; i++) sum += source[(i + count) % count];
		for (let i = 0; i < count; i++) {
			smoothed[i] = sum / (2 * window + 1);
			sum +=
				source[(i + window + 1) % count] - source[(i - window + count) % count];
		}
		source = smoothed;
	}
	ys.set(source);
})();

export const wrap = (s: number) => ((s % total) + total) % total;
// Signed way from a to b along the loop, at most half a lap.
export const along = (a: number, b: number) =>
	((b - a + total * 1.5) % total) - total / 2;

// Way still to drive from a to b. Only just passed places count as negative.
export const onward = (a: number, b: number) => wrap(b - a + 400) - 400;

export interface RoadPoint extends Pose {
	s: number;
	y: number;
	k: number; // curvature, 1/m
	grade: number; // rise per metre in driving direction
	camber: number; // fall per metre towards the right
}
// Roads lean into their bends. The town-side streets stay flat.
const lean = (s: number, k: number) =>
	clamp(k * 9, -0.055, 0.055) * (1 - share(s, villageStart, villageEnd, 40));

export function roadAt(distance: number): RoadPoint {
	const s = wrap(distance);
	const f = s / spacing;
	const i = Math.min(count - 1, Math.floor(f)),
		j = (i + 1) % count,
		t = f - i;
	const mix = (a: Float64Array) => a[i] + (a[j] - a[i]) * t;
	const k = mix(bends);
	return {
		s,
		x: mix(xs),
		z: mix(zs),
		y: mix(ys),
		yaw: yaws[i] + angle(yaws[j] - yaws[i]) * t,
		k,
		grade: (ys[j] - ys[i]) / spacing,
		camber: lean(s, k),
	};
}
export function placeAt(s: number, q: number) {
	const p = roadAt(s);
	return {
		x: p.x + q * Math.cos(p.yaw),
		z: p.z + q * Math.sin(p.yaw),
		y: p.y - q * p.camber,
		yaw: p.yaw,
	};
}

// Distance and offset of a point. A hint from the previous tick makes this a
// couple of tangent projections; without one the whole loop is scanned.
export function locate(p: Point, hint?: number) {
	let s = hint;
	if (s === undefined) {
		let best = Infinity;
		for (let i = 0; i < count; i += 5) {
			const d = (p.x - xs[i]) ** 2 + (p.z - zs[i]) ** 2;
			if (d < best) {
				best = d;
				s = i * spacing;
			}
		}
	}
	let q = 0;
	for (let i = 0; i < 4; i++) {
		const r = roadAt(s ?? 0);
		const dx = p.x - r.x,
			dz = p.z - r.z;
		q = dx * Math.cos(r.yaw) + dz * Math.sin(r.yaw);
		// On a bend a step along the tangent covers more road on the outside.
		const step = dx * Math.sin(r.yaw) - dz * Math.cos(r.yaw);
		s = r.s + step / Math.max(0.25, 1 - q * r.k);
		if (Math.abs(step) < 1e-7) break;
	}
	return { s: wrap(s ?? 0), q };
}

// --- What the road looks like at each point -------------------------------
const smooth = (t: number) => {
	const u = clamp(t, 0, 1);
	return u * u * (3 - 2 * u);
};
// 1 between two places, fading over a transition outside of them.
function share(s: number, from: number, to: number, fade: number) {
	return Math.min(smooth((s - from) / fade + 1), smooth((to - s) / fade + 1));
}
export const villageStart = starts.approach + 95;
export const villageEnd = starts.villageEnd + 95;
export const schoolStart = starts.school - 20;
export const schoolEnd = starts.school + 130;
// The driver's lane drifts away from the country road over this length, then
// continues as a slip road. The exit joins the country road the same way.
export const forkLength = 110;
export const forkOut = starts.ramp - forkLength - 15;
export const slipStart = forkOut + forkLength;
// Acceleration and deceleration lanes, each followed or led by a taper.
export const joinStart = starts.join + 15;
export const joinEnd = joinStart + 250;
export const leaveEnd = starts.exit - 10;
export const leaveStart = leaveEnd - 250;
export const taper = 60;
export const places = {
	countryStart: starts.layby + 175,
	countryEnd: starts.parking + 95,
	motorwayStart: starts.parking + 95,
	motorwayEnd: starts.layby + 175,
	crest: starts.crest,
};

export type Zone = "country" | "village" | "slip" | "motorway";
export function zoneAt(distance: number): Zone {
	const s = wrap(distance);
	if (s >= villageStart && s < villageEnd) return "village";
	if (s < slipStart) return "country";
	if (s < joinStart || s >= leaveEnd) return "slip";
	return "motorway";
}

// Lane centres and edges, as offsets from the reference line. On the motorway
// that line separates the two lanes; elsewhere it is the centre line. The slip
// road runs one lane further out, so it becomes the acceleration lane.
export const motorwayLane = 3.75;
export const slipCentre = 1.5 * motorwayLane;
export const slipLeft = motorwayLane - 0.4;
export interface CrossSection {
	zone: Zone;
	lane: number; // width of the driver's lane
	own: number; // centre of the driver's lane
	left: number; // edge of the tarmac
	right: number;
	oncoming: boolean; // traffic comes the other way on the same tarmac
	extra: number; // 0 to 1: how far the lane beside the motorway exists
	shoulder: number; // soft verge that a wheel may touch before the ditch
}
export function crossSection(distance: number): CrossSection {
	const s = wrap(distance);
	const zone = zoneAt(s);
	if (zone === "motorway") {
		const joining = 1 - smooth((s - joinEnd) / taper),
			leaving = smooth((s - leaveStart) / taper + 1);
		const extra = Math.max(joining, leaving);
		return {
			zone,
			lane: motorwayLane,
			own: motorwayLane / 2,
			left: -motorwayLane - 0.6,
			right: motorwayLane + 2.6 + extra * (motorwayLane - 1.1),
			oncoming: false,
			extra,
			shoulder: 0.5,
		};
	}
	const village = share(s, villageStart, villageEnd, 25);
	// 0 on the two-way road, 1 once the lane has drifted out to the slip road.
	const out =
		zone === "slip"
			? 1
			: Math.max(
					smooth((s - forkOut) / forkLength),
					1 - smooth(s / forkLength),
				);
	const width = 3.5 - 0.25 * village;
	const lane = width + (motorwayLane - width) * out;
	const own = width / 2 + (slipCentre - width / 2) * out;
	return {
		zone,
		lane,
		own,
		left: zone === "slip" ? slipLeft : -width - 0.25,
		right: own + lane / 2 + 0.25 + 1.1 * out,
		oncoming: zone !== "slip",
		extra: 0,
		shoulder: village > 0.5 ? 0 : 1.3,
	};
}

// --- Speed ---------------------------------------------------------------
// General limits for a car with trailer in Germany: 50 km/h in built-up areas,
// 80 km/h elsewhere, also on the motorway. A posted limit can only lower that.
export const rigLimit = 80;
interface Limit {
	from: number;
	to: number;
	speed: number;
}
export const limits: Limit[] = [
	{ from: starts.crest - 150, to: starts.crest + 130, speed: 50 },
	{ from: villageStart, to: schoolStart, speed: 50 },
	{ from: schoolStart, to: schoolEnd, speed: 30 },
	{ from: schoolEnd, to: villageEnd, speed: 50 },
	{ from: starts.ramp - 20, to: starts.join - 20, speed: 60 },
	{ from: starts.exit - 25, to: total, speed: 60 },
	{ from: 0, to: 60, speed: 60 },
];
export function limitAt(distance: number) {
	const s = wrap(distance);
	const posted = limits.find((l) => s >= l.from && s < l.to)?.speed;
	return { posted, rig: Math.min(posted ?? rigLimit, rigLimit) };
}
// Speed at which a loaded rig takes a bend comfortably, in km/h.
export function bendSpeed(k: number, comfort = 2.1) {
	return Math.abs(k) < 1e-5 ? Infinity : 3.6 * Math.sqrt(comfort / Math.abs(k));
}

// Bends worth announcing, with the tightest radius and where they begin.
interface RoadBend {
	from: number;
	to: number;
	side: -1 | 1;
	radius: number;
	speed: number;
}
export const roadBends: RoadBend[] = [];
{
	let from = 0;
	for (const e of elements) {
		const length = lengthOf(e);
		if ("bend" in e && e.radius < 400)
			roadBends.push({
				from: from + e.ease * 0.5,
				to: from + length - e.ease * 0.5,
				side: e.bend > 0 ? 1 : -1,
				radius: e.radius,
				speed: Math.floor(bendSpeed(1 / e.radius) / 5) * 5,
			});
		from += length;
	}
}

// Parking lanes beside the road. The front bumper stops between the marks.
export interface Bay {
	from: number;
	to: number;
	left: number;
	right: number;
}
const bay = (from: number): Bay => {
	const edge = crossSection(from + 30).right;
	return { from, to: from + 62, left: edge + 0.15, right: edge + 3.35 };
};
export const bays = {
	north: bay(places.countryStart - 40),
	south: bay(places.countryEnd - 40),
};

// --- Roads that only carry other traffic -----------------------------------
// The country road goes straight on where the slip road leaves it, crosses the
// motorway on a bridge, and arrives over another one beside the exit. The
// motorway itself continues beyond both ends of the stretch we drive.
const reach = 700;
const bridgeClearance = 6.4;
const bridgeAfter = 95; // from the end of the shared stretch to the motorway
const parted = 25; // both roads stay level until their edges have parted

export interface Lane {
	name: "ahead" | "oncoming" | "right" | "left" | "farRight" | "farLeft";
	road: "country" | "motorway";
	centre: number; // offset from the reference line
	length: number;
	direction: 1 | -1;
	from: number; // stretch of the loop that this lane runs along
	to: number;
	at(distance: number): RoadPoint; // pose in driving direction
	distanceOf(s: number): number; // lane distance beside loop distance s
	loopAt(distance: number): number; // and back; outside of from..to on stubs
}

// Reference line of a stretch, continued at a tangent beyond both ends.
export function beyond(
	road: "country" | "motorway",
	distance: number,
	q = 0,
): RoadPoint {
	const [from, to] =
		road === "country" ? [0, slipStart] : [joinStart, leaveEnd];
	const inside = clamp(distance, from, to);
	// The far end belongs to this road, not to the slip road that follows.
	const p = roadAt(Math.min(inside, to - 1e-6));
	const past = distance - inside;
	const far = Math.abs(past);
	let y = p.y + past * p.grade * Math.exp(-far / 90),
		grade = p.grade * Math.exp(-far / 90);
	if (past && road === "country") {
		const other = roadAt(distance < from ? leaveEnd : joinStart).y;
		const rise = other + bridgeClearance - p.y;
		const height = (d: number) =>
			Math.sign(past) * d * p.grade * Math.exp(-d / 40) +
			rise * smooth((d - parted) / (bridgeAfter - parted));
		y = p.y + height(far);
		grade = Math.sign(past) * (height(far + 0.5) - height(far - 0.5));
	}
	return {
		s: distance,
		x: p.x + q * Math.cos(p.yaw) + past * Math.sin(p.yaw),
		z: p.z + q * Math.sin(p.yaw) - past * Math.cos(p.yaw),
		y: y - q * (past ? 0 : p.camber),
		yaw: p.yaw,
		k: past ? 0 : p.k,
		grade,
		camber: past ? 0 : p.camber,
	};
}

function lane(
	name: Lane["name"],
	road: "country" | "motorway",
	q: number,
	direction: 1 | -1,
): Lane {
	const [from, to] =
		road === "country" ? [0, slipStart] : [joinStart, leaveEnd];
	const loopAt = (distance: number) =>
		direction > 0 ? from - reach + distance : to + reach - distance;
	return {
		name,
		road,
		centre: q,
		direction,
		from,
		to,
		length: to - from + 2 * reach,
		loopAt,
		distanceOf: (s) => (direction > 0 ? s - from + reach : to + reach - s),
		at(distance) {
			const p = beyond(road, loopAt(distance), q);
			return direction > 0
				? p
				: {
						...p,
						yaw: p.yaw + Math.PI,
						k: -p.k,
						grade: -p.grade,
						camber: -p.camber,
					};
		},
	};
}
export const median = 3.5;
export const farLeftEdge = -motorwayLane - 0.6 - median;
export const lanes = {
	ahead: lane("ahead", "country", 1.75, 1),
	oncoming: lane("oncoming", "country", -1.75, -1),
	right: lane("right", "motorway", motorwayLane / 2, 1),
	left: lane("left", "motorway", -motorwayLane / 2, 1),
	farLeft: lane(
		"farLeft",
		"motorway",
		farLeftEdge - 0.6 - 0.5 * motorwayLane,
		-1,
	),
	farRight: lane(
		"farRight",
		"motorway",
		farLeftEdge - 0.6 - 1.5 * motorwayLane,
		-1,
	),
};
