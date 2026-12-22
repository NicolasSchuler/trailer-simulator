import { clamp } from "./rig.ts";
import {
	bays,
	beyond,
	crossSection,
	farLeftEdge,
	joinStart,
	leaveEnd,
	motorwayLane,
	placeAt,
	type RoadPoint,
	roadAt,
	roadLength,
	slipLeft,
	slipStart,
	villageEnd,
	villageStart,
} from "./road-map.ts";

// The land that carries the open road: where tarmac lies, how high the ground
// is beside it and what grows on the fields. Plain numbers, so that tests can
// check it and every tree and house finds the ground it stands on.

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
	const u = clamp(t, 0, 1);
	return u * u * (3 - 2 * u);
};
// A number between 0 and 1 for every pair of whole numbers.
export function dice(i: number, j: number) {
	let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
// Soft hills between -1 and 1, about one unit apart.
export function noise(x: number, z: number) {
	const i = Math.floor(x),
		j = Math.floor(z);
	const u = smooth(x - i),
		v = smooth(z - j);
	const near = mix(dice(i, j), dice(i + 1, j), u),
		far = mix(dice(i, j + 1), dice(i + 1, j + 1), u);
	return 2 * mix(near, far, v) - 1;
}

// The tables of this map take a moment to work out. That happens when a drive
// on the open road begins and not whenever the page loads.
export function once<Table>(make: () => Table) {
	let made: Table | undefined;
	return () => {
		made ??= make();
		return made;
	};
}

// A place on the map with a direction.
export interface Site {
	x: number;
	y: number;
	z: number;
	yaw: number;
}

// ------------------------------------------------------------- Corridors ---

// Every piece of tarmac follows a reference line. d is the distance along it
// and q the offset to its right, just as in road-map.ts.
export interface Corridor {
	name: "country" | "motorway" | "opposite" | "ramp" | "exit";
	from: number;
	to: number;
	lane: number; // width of a lane
	middle: number; // offset of the line between the lanes
	stations: number[];
	at(d: number): RoadPoint;
	left(d: number): number; // edges of the tarmac
	right(d: number): number;
}
type Line = (d: number) => RoadPoint;

export const reach = 700; // length of the roads that only carry other traffic
const farEdge = farLeftEdge - 1.2 - 2 * motorwayLane - 2;
const hardShoulder = motorwayLane + 2.6;
const countryEdge = 3.75;

// Positions of the rows along a road, closer in bends so that the edge of the
// tarmac looks round.
function stations(line: Line, places: number[]) {
	const marks = places.toSorted((a, b) => a - b);
	const list = [marks[0]];
	for (let i = 1; i < marks.length; i++) {
		let d = marks[i - 1];
		for (;;) {
			const k = Math.max(Math.abs(line(d).k), Math.abs(line(d + 6).k));
			const step = clamp(Math.sqrt(0.2 / (k + 1e-6)), 4, 12);
			const left = marks[i] - d;
			if (left < step * 1.4) break;
			d += Math.min(step, left / 2);
			list.push(d);
		}
		list.push(marks[i]);
	}
	return list;
}

const loop: Line = (s) => roadAt(s);
const rampStations = stations(loop, [slipStart, joinStart]);
const exitStations = stations(loop, [leaveEnd, roadLength]);

// A slip road and the main road share an edge until they have parted. This
// lists that edge as the main road sees it, from the junction outwards.
export interface Nose {
	d: number[];
	q: number[];
	y: number[]; // height of the slip road
}
function nose(main: Line, end: number, slip: number[], limit: number): Nose {
	const o = main(end);
	const list: Nose = { d: [], q: [], y: [] };
	for (const s of slip) {
		const p = placeAt(s, slipLeft);
		const dx = p.x - o.x,
			dz = p.z - o.z;
		let d = end + dx * Math.sin(o.yaw) - dz * Math.cos(o.yaw),
			q = dx * Math.cos(o.yaw) + dz * Math.sin(o.yaw),
			y = p.y;
		const parted = q >= limit;
		if (parted) {
			const last = list.d.length - 1;
			const t = (limit - list.q[last]) / (q - list.q[last]);
			d = mix(list.d[last], d, t);
			y = mix(list.y[last], y, t);
			q = limit;
		}
		list.d.push(d);
		list.q.push(q);
		list.y.push(y);
		if (parted) break;
	}
	return list;
}
const country: Line = (d) => beyond("country", d);
const motorway: Line = (d) => beyond("motorway", d);
export const noses = {
	fork: nose(country, slipStart, rampStations, countryEdge),
	merge: nose(country, 0, exitStations.toReversed(), countryEdge),
	join: nose(motorway, joinStart, rampStations.toReversed(), hardShoulder),
	leave: nose(motorway, leaveEnd, exitStations, hardShoulder),
};
const lookUp = (xs: number[], ys: number[], x: number) => {
	const rising = xs[1] > xs[0] ? 1 : -1;
	let i = 1;
	while (i < xs.length - 1 && rising * (x - xs[i]) > 0) i++;
	const t = clamp((x - xs[i - 1]) / (xs[i] - xs[i - 1]), 0, 1);
	return mix(ys[i - 1], ys[i], t);
};
export const noseEdge = (n: Nose, d: number) => lookUp(n.d, n.q, d);
export const noseHeight = (n: Nose, d: number) => lookUp(n.d, n.y, d);

// The lay-bys widen the country road on its right.
const bayTaper = 12;
function bayWidth(d: number) {
	for (const bay of Object.values(bays)) {
		const inside = Math.min(d - (bay.from - 14), bay.to + 14 - d);
		if (inside > 0)
			return (
				Math.min(1, inside / bayTaper) *
				(bay.right + 0.1 - crossSection(d).right)
			);
	}
	return 0;
}
const bayMarks = Object.values(bays).flatMap(({ from, to }) => [
	from - 14,
	from - 14 + bayTaper,
	to + 14 - bayTaper,
	to + 14,
]);

export const corridors: Record<Corridor["name"], Corridor> = {
	country: {
		name: "country",
		from: -reach,
		to: slipStart + reach,
		lane: 3.5,
		middle: 0,
		stations: stations(country, [
			-reach,
			...noses.merge.d.toReversed(),
			...bayMarks,
			villageStart,
			villageEnd,
			...noses.fork.d,
			slipStart + reach,
		]),
		at: country,
		left: (d) =>
			d < 0 || d >= slipStart ? -countryEdge : crossSection(d).left,
		right(d) {
			if (d < 0) return noseEdge(noses.merge, d);
			if (d > slipStart) return noseEdge(noses.fork, d);
			return crossSection(Math.min(d, slipStart - 1e-6)).right + bayWidth(d);
		},
	},
	motorway: {
		name: "motorway",
		from: joinStart - reach,
		to: leaveEnd + reach,
		lane: motorwayLane,
		middle: 0,
		stations: stations(motorway, [
			joinStart - reach,
			...noses.join.d.toReversed(),
			...noses.leave.d,
			leaveEnd + reach,
		]),
		at: motorway,
		left: () => -motorwayLane - 0.6,
		right(d) {
			if (d < joinStart) return noseEdge(noses.join, d);
			if (d > leaveEnd) return noseEdge(noses.leave, d);
			return crossSection(Math.min(d, leaveEnd - 1e-6)).right;
		},
	},
	opposite: {
		name: "opposite",
		from: joinStart - reach,
		to: leaveEnd + reach,
		lane: motorwayLane,
		middle: farLeftEdge - 0.6 - motorwayLane,
		stations: stations(motorway, [joinStart - reach, leaveEnd + reach]),
		at: motorway,
		left: () => farEdge,
		right: () => farLeftEdge,
	},
	ramp: {
		name: "ramp",
		from: slipStart,
		to: joinStart,
		lane: motorwayLane,
		middle: 0,
		stations: rampStations,
		at: loop,
		left: () => slipLeft,
		right: (s) => mix(8.85, 9, smooth((s - joinStart + 12) / 12)),
	},
	exit: {
		name: "exit",
		from: leaveEnd,
		to: roadLength,
		lane: motorwayLane,
		middle: 0,
		stations: exitStations,
		at: loop,
		left: () => slipLeft,
		right: (s) => mix(9, 8.85, smooth((s - leaveEnd) / 12)),
	},
};
// A point on or beside a corridor.
export function point(c: Corridor, d: number, q: number): Site {
	const p = c.at(d);
	return {
		x: p.x + q * Math.cos(p.yaw),
		z: p.z + q * Math.sin(p.yaw),
		y: p.y - q * p.camber,
		yaw: p.yaw,
	};
}

// --------------------------------------------------------- Finding a road ---

const cell = 32;
const west = 600,
	north = -1300,
	columns = 62,
	rows = 176;
const cellAt = (x: number, z: number) => {
	const i = Math.floor((x - west) / cell),
		j = Math.floor((z - north) / cell);
	return i < 0 || j < 0 || i >= columns || j >= rows ? -1 : j * columns + i;
};
// For each cell of the map the closest station of every corridor nearby.
const near = 62;
const hints = once(() =>
	Object.values(corridors)
		.filter((c) => c.name !== "opposite")
		.map((corridor) => {
			const hint = new Float64Array(columns * rows).fill(Number.NaN);
			const best = new Float64Array(columns * rows).fill((near + cell) ** 2);
			const n = Math.ceil((corridor.to - corridor.from) / 8);
			for (let i = 0; i <= n; i++) {
				const d = mix(corridor.from, corridor.to, i / n);
				const p = corridor.at(d);
				for (let x = p.x - near; x < p.x + near + cell; x += cell)
					for (let z = p.z - near; z < p.z + near + cell; z += cell) {
						const at = cellAt(x, z);
						if (at < 0) continue;
						const cx = west + ((at % columns) + 0.5) * cell,
							cz = north + (Math.floor(at / columns) + 0.5) * cell;
						const r = (cx - p.x) ** 2 + (cz - p.z) ** 2;
						if (r < best[at]) {
							best[at] = r;
							hint[at] = d;
						}
					}
			}
			return { corridor, hint };
		}),
);

export interface Beside {
	corridor: Corridor;
	d: number;
	q: number;
	out: number; // metres beyond the tarmac, negative on it
	y: number; // height of the road, or of its closest edge
}
// Every road within about 60 m of a point.
export function roadsNear(x: number, z: number) {
	const list: Beside[] = [];
	const at = cellAt(x, z);
	if (at < 0) return list;
	for (const { corridor, hint } of hints()) {
		let d = hint[at];
		if (Number.isNaN(d)) continue;
		let q = 0,
			p = corridor.at(d);
		for (let i = 0; i < 5; i++) {
			const dx = x - p.x,
				dz = z - p.z;
			q = dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw);
			const step = dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw);
			d = clamp(
				d + step / Math.max(0.25, 1 - q * p.k),
				corridor.from,
				corridor.to,
			);
			p = corridor.at(d);
			if (Math.abs(step) < 1e-4) break;
		}
		// Both carriageways of the motorway and the strip between them.
		const left = corridor.name === "motorway" ? farEdge : corridor.left(d),
			right = corridor.right(d);
		const along = (x - p.x) * Math.sin(p.yaw) - (z - p.z) * Math.cos(p.yaw);
		const out = Math.max(left - q, q - right);
		if (out > near) continue;
		list.push({
			corridor,
			d,
			q,
			// Beyond the end of a road count the way back to it as well.
			out: Math.abs(along) > 0.01 ? Math.hypot(Math.max(0, out), along) : out,
			y: p.y - clamp(q, left, right) * p.camber,
		});
	}
	return list;
}

// --------------------------------------------------------------- Bridges ---

// The country road crosses the motorway twice. Its deck starts where the slope
// of the cutting has almost reached it.
const abutment = 13.5; // from the edge of the motorway
interface Bridge {
	from: number;
	to: number;
}
function span(nearest: number, step: 1 | -1): Bridge {
	const m = corridors.motorway;
	const over = (d: number) =>
		[-5.2, 5.2].some((q) => {
			const p = point(corridors.country, d, q);
			return roadsNear(p.x, p.z).some(
				(r) => r.corridor === m && r.out < abutment,
			);
		});
	let first = nearest;
	while (!over(first)) first += step;
	let last = first;
	while (over(last)) last += step;
	return step > 0 ? { from: first, to: last } : { from: last, to: first };
}
export const bridges = once(() => [span(-50, -1), span(slipStart + 50, 1)]);
export const onBridge = (d: number) =>
	bridges().some(({ from, to }) => d > from && d < to);

// ---------------------------------------------------------- Natural ground ---

export const lake = { x: 0, z: 0, level: 0, radius: 82 };
{
	const p = placeAt(4702, 128);
	lake.x = p.x;
	lake.z = p.z;
	lake.level = 5.6;
}
// Distance from the shore, positive on land.
export function shore(x: number, z: number) {
	const dx = x - lake.x,
		dz = z - lake.z;
	const a = Math.atan2(dz, dx);
	const r =
		lake.radius *
		(1 + 0.16 * Math.sin(2 * a + 0.6) + 0.07 * Math.sin(5 * a + 1.4));
	return Math.hypot(dx, dz) - r;
}

// The height of the roads, spread softly over the land between them, and the
// distance to the closest one.
const grid = 60;
const wide = 52,
	long = 104;
const gridWest = 300,
	gridNorth = -1500;
const lie = once(() => {
	const base = new Float32Array(wide * long),
		remote = new Float32Array(wide * long);
	const samples: { x: number; z: number; y: number }[] = [];
	for (const { from, to, at, name } of Object.values(corridors)) {
		if (name === "opposite") continue;
		for (let d = from; d <= to; d += 40)
			if (name !== "country" || !onBridge(d)) samples.push(at(d));
	}
	for (let j = 0; j < long; j++)
		for (let i = 0; i < wide; i++) {
			const x = gridWest + i * grid,
				z = gridNorth + j * grid;
			let sum = 0,
				weight = 0,
				closest = Infinity;
			for (const s of samples) {
				const r = (s.x - x) ** 2 + (s.z - z) ** 2;
				const w = 1 / (r + 900) ** 2;
				sum += w * s.y;
				weight += w;
				if (r < closest) closest = r;
			}
			base[j * wide + i] = sum / weight;
			remote[j * wide + i] = Math.sqrt(closest);
		}
	return { base, remote };
});
function sample(field: Float32Array, x: number, z: number) {
	const u = clamp((x - gridWest) / grid, 0, wide - 1.001),
		v = clamp((z - gridNorth) / grid, 0, long - 1.001);
	const i = Math.floor(u),
		j = Math.floor(v),
		at = j * wide + i;
	return mix(
		mix(field[at], field[at + 1], u - i),
		mix(field[at + wide], field[at + wide + 1], u - i),
		v - j,
	);
}
// Distance to the closest road, roughly.
export function remoteness(x: number, z: number) {
	const outside = Math.hypot(
		Math.max(gridWest - x, 0, x - gridWest - (wide - 1) * grid),
		Math.max(gridNorth - z, 0, z - gridNorth - (long - 1) * grid),
	);
	return sample(lie().remote, x, z) + outside;
}
function natural(x: number, z: number) {
	const far = remoteness(x, z);
	const hills =
		0.62 * noise(x / 1150 + 3.1, z / 1150) +
		0.3 * noise(x / 430, z / 430 + 7.7) +
		0.42;
	const rolling =
		3.4 * noise(x / 150 + 0.5, z / 150) + 0.9 * noise(x / 47, z / 47);
	const y =
		mix(sample(lie().base, x, z), 16, smooth(far / 1500)) +
		rolling * smooth((far + 12) / 75) +
		66 * hills * smooth((far - 160) / 1300);
	// The land dips towards the lake and goes on below the water.
	const bank = shore(x, z);
	if (bank > 120) return y;
	return Math.min(y, lake.level + 0.16 * bank + 0.4 * Math.max(0, bank - 30));
}

// ------------------------------------------------------------ Earthworks ---

export const pavement = 2.2; // width beside the village street
export const kerb = 0.12;
// How much of a village street the road is, at a distance along it.
export const urban = (d: number) =>
	Math.min(
		smooth((d - villageStart + 18) / 24),
		smooth((villageEnd + 18 - d) / 24),
	);

// Rows of trees stand close to the road here, in front of the ditch.
export const avenues = [
	{ from: 232, to: 505 },
	{ from: 2952, to: 3375 },
	{ from: 4372, to: 4560 },
];
const avenueAt = (d: number) =>
	avenues.find(({ from, to }) => d > from && d < to);
// Width of the level verge.
export function vergeWidth(c: Corridor, d: number) {
	if (c.name === "motorway" || c.name === "opposite") return 2.3;
	return c.name === "country" && avenueAt(d) ? 3.6 : 1.5;
}

// The lowest and the highest ground at a distance from the tarmac, compared
// with its edge. A verge falls away gently, then follows a ditch and the slope
// of a cutting or an embankment.
function earthworks({ corridor: c, d, q, out }: Beside): [number, number] {
	const verge = vergeWidth(c, d);
	// The strip between the carriageways lies a little lower than they do.
	if (out <= 0) {
		const median = c.name === "motorway" && q < -motorwayLane - 0.6;
		const y = median && q > farLeftEdge ? -0.1 : -0.07;
		return [y, y];
	}
	const fall = -0.05 - 0.05 * Math.min(out, verge);
	const t = out - verge;
	let low = fall,
		high = fall;
	if (t > 0) {
		low -= t / 1.6;
		high += t < 1.7 ? -0.4 * smooth(t / 1.1) : -0.4 + (t - 1.7) * 0.6;
	}
	const town = c.name === "country" ? urban(d) : 0;
	if (!town) return [low, high];
	// Plots along a village street lie level with it.
	const plot = Math.max(0, out - pavement),
		garden = Math.max(0, plot - 30);
	const floor = out < pavement - 0.1 ? 0.03 : kerb + 0.02;
	return [
		mix(low, floor - 0.012 * plot - garden / 3, town),
		mix(high, floor + 0.018 * plot + garden / 3, town),
	];
}

export function groundAt(x: number, z: number, roads = roadsNear(x, z)) {
	let lowest = -Infinity,
		highest = Infinity;
	for (const road of roads) {
		if (road.corridor.name === "country" && onBridge(road.d)) {
			if (road.out < 2) highest = Math.min(highest, road.y - 1.05);
			continue;
		}
		const [low, high] = earthworks(road);
		lowest = Math.max(lowest, road.y + low);
		highest = Math.min(highest, road.y + high);
	}
	// Where two roads disagree, the lower one stays free of earth.
	return Math.min(highest, Math.max(lowest, natural(x, z)));
}

// ---------------------------------------------------------------- Fields ---

// The land is divided into parcels: a grid that is turned, shifted from row to
// row and slightly bent. The ground shader repeats this formula.
export const crops = ["meadow", "wheat", "maize", "soil", "wood"] as const;
type Crop = (typeof crops)[number];
export const parcels = {
	width: 168, // along a row
	depth: 104,
	turn: 0.31,
	shift: 0.37,
	size: 128, // parcels in the table, in both directions
};
export function parcelSpot(x: number, z: number) {
	const c = Math.cos(parcels.turn),
		s = Math.sin(parcels.turn);
	const v =
		(z * c - x * s + 26 * Math.sin(x / 290) + 14 * Math.sin(z / 170 + 1)) /
		parcels.depth;
	const row = Math.floor(v);
	const u =
		(x * c + z * s + 30 * Math.sin(z / 330 + 2)) / parcels.width +
		row * parcels.shift;
	return { u, v, column: Math.floor(u), row };
}
// A point inside a parcel. Offsets run from 0 to 1 across it.
export function parcelPoint(column: number, row: number, a = 0.5, b = 0.5) {
	const c = Math.cos(parcels.turn),
		s = Math.sin(parcels.turn);
	const across = (column + a - row * parcels.shift) * parcels.width,
		down = (row + b) * parcels.depth;
	let x = 0,
		z = 0;
	for (let i = 0; i < 12; i++) {
		const u = across - 30 * Math.sin(z / 330 + 2),
			v = down - 26 * Math.sin(x / 290) - 14 * Math.sin(z / 170 + 1);
		x = u * c - v * s;
		z = u * s + v * c;
	}
	return { x, z };
}
const forestMiddle = roadAt(3762.5);
const villageMiddle = roadAt((villageStart + villageEnd) / 2);
// Groups of houses far from the roads. Meadows surround them.
export const hamlets = [
	{ x: 1010, z: 1240, houses: 11 },
	{ x: 1705, z: 380, houses: 9 },
	{ x: 2745, z: 2310, houses: 12 },
	{ x: 1500, z: 2720, houses: 7 },
];

// The crop of every parcel, with the position of the first one.
export const parcelTable = once(() => {
	const origin = parcels.size / 2;
	const table = new Uint8Array(parcels.size * parcels.size);
	const middle = parcelSpot(1700, 1600);
	for (let row = 0; row < parcels.size; row++)
		for (let column = 0; column < parcels.size; column++) {
			const i = column - origin + middle.column,
				j = row - origin + middle.row;
			const { x, z } = parcelPoint(i, j);
			const far = remoteness(x, z);
			const height = natural(x, z);
			const wild =
				noise(x / 520 + 9.4, z / 520) +
				0.35 * noise(x / 210, z / 210) +
				0.36 * smooth(far / 900) +
				0.4 * smooth((height - 40) / 40);
			const home = Math.hypot(x - villageMiddle.x, z - villageMiddle.z);
			const trees = Math.hypot(x - forestMiddle.x, z - forestMiddle.z);
			const luck = dice(i, j + 71);
			let crop: Crop =
				luck < 0.4
					? "meadow"
					: luck < 0.7
						? "wheat"
						: luck < 0.88
							? "maize"
							: "soil";
			const settled = hamlets.some((h) => Math.hypot(x - h.x, z - h.z) < 130);
			if (home < 430 || settled || shore(x, z) < 90) crop = "meadow";
			else if (wild > 0.62 || trees < 210) crop = "wood";
			table[row * parcels.size + column] = crops.indexOf(crop);
		}
	return {
		column: middle.column - origin,
		row: middle.row - origin,
		crops: table,
	};
});
export function cropAt(column: number, row: number): Crop {
	const table = parcelTable();
	const i = clamp(column - table.column, 0, parcels.size - 1),
		j = clamp(row - table.row, 0, parcels.size - 1);
	return crops[table.crops[j * parcels.size + i]];
}
