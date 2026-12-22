import { clamp } from "./rig.ts";
import { windStart } from "./road-drive.ts";
import {
	avenues,
	type Beside,
	bridges,
	type Corridor,
	corridors,
	cropAt,
	dice,
	lake,
	mix,
	noise,
	noses,
	onBridge,
	once,
	parcelPoint,
	parcelSpot,
	parcels,
	point,
	remoteness,
	roadsNear,
	type Site,
	shore,
	urban,
} from "./road-land.ts";
import {
	bays,
	forkOut,
	joinStart,
	leaveEnd,
	leaveStart,
	limits,
	roadBends,
	roadLength,
	schoolEnd,
	schoolStart,
	slipStart,
	villageEnd,
	villageStart,
} from "./road-map.ts";
import type { Terrain } from "./road-terrain.ts";
import {
	busStopAt,
	crossingAt,
	type Village,
	VillagePlan,
	within,
} from "./road-village-plan.ts";

// Where everything beside the open road stands. Pure numbers: the drawing
// modules turn them into shapes, and the tests check them against the lanes.

const { country, motorway, opposite, ramp, exit } = corridors;

// ------------------------------------------------------------------ Signs ---

// Width and height of the pictures in metres.
export const signSizes = {
	limit30: [0.75, 0.75],
	limit50: [0.75, 0.75],
	limit60: [0.75, 0.75],
	end50: [0.75, 0.75],
	end60: [0.75, 0.75],
	doubleBend: [1.05, 0.93],
	bendLeft: [1.05, 0.93],
	bendRight: [1.05, 0.93],
	children: [1.05, 0.93],
	deer: [1.05, 0.93],
	gusts: [1.4, 1.24],
	crossing: [0.7, 0.7],
	parking: [0.8, 0.8],
	busStop: [0.55, 0.55],
	turnIn: [0.8, 0.4],
	in100: [0.8, 0.4],
	in200: [0.8, 0.4],
	chevronLeft: [0.7, 0.7],
	chevronRight: [0.7, 0.7],
	village: [1.5, 1],
	leavingNorth: [1.5, 1],
	leavingSouth: [1.5, 1],
	motorway: [1.1, 1.1],
	motorwayEnd: [1.1, 1.1],
	beacon3: [0.75, 1.9],
	beacon2: [0.75, 1.9],
	beacon1: [0.75, 1.9],
	toMotorway: [2.6, 2],
	turnToMotorway: [2.3, 0.62],
	distances: [1.9, 1.15],
	distancesOn: [1.9, 1.15],
	exitSoon: [4.2, 2.7],
	exitNext: [4.2, 3.4],
	exitHere: [3.6, 2.3],
	exitArrow: [1.9, 1.15],
	motorwayDistances: [4, 2.7],
	bakery: [3.4, 0.62],
	inn: [3.2, 0.62],
	fireStation: [2.8, 0.55],
	school: [3.4, 0.6],
} satisfies Record<string, [number, number]>;
export type SignName = keyof typeof signSizes | `km ${string}`;
export const signSize = (name: SignName): readonly number[] =>
	name in signSizes ? signSizes[name as keyof typeof signSizes] : [0.9, 0.55];

export interface Sign extends Site {
	faces: SignName[]; // from top to bottom, turned towards the traffic
	back: SignName[]; // what traffic from the other side reads
	foot: number; // height of the lower edge
	legs: number;
	road: Corridor["name"];
	d: number;
}

export interface Rail {
	line: Site[]; // front of the beam, along the road
	face: 1 | -1; // side on which traffic passes, 1 is right
}
// A wall that holds the higher of two roads, step by step along its edge.
export interface Support extends Site {
	face: number; // how far its front stands out to the right
	foot: number; // how deep it reaches
	top: number; // height of the kerb on it
}
interface Post extends Site {
	side: 1 | -1; // of the road, as its traffic sees it
}
export interface Plant {
	kind: "broadleaf" | "birch" | "spruce" | "pine" | "bush";
	x: number;
	y: number;
	z: number;
	height: number;
}
export interface Layout {
	signs: Sign[];
	posts: Post[];
	rails: Rail[];
	supports: Support[][];
	turbines: Site[];
	pylons: Site[];
	bales: Site[];
	plants: Plant[]; // close enough to be looked at
	woods: Plant[]; // seen from a distance only
	tufts: { x: number; y: number; z: number; height: number }[];
	windsocks: Site[];
	barrier: Site[]; // the noise barrier, one post after the other
	village: Village;
}

type Height = Terrain["height"];

export function planRoad(height: Height): Layout {
	const signs = planSigns(height);
	const village = new VillagePlan(height);
	const supports = [
		planSupport(height, slipStart + 1, 1),
		planSupport(height, -1, -1),
	];
	return {
		signs,
		village,
		supports,
		...planLandmarks(height),
		posts: planPosts(height),
		rails: planRails(height),
		windsocks: [windStart, windStart + 260].map((d) =>
			beside(height, motorway, d, 1, 4.6),
		),
		barrier: planBarrier(height),
		...planGreenery(height, signs, village),
	};
}

// A place beside a road: 1 is its right side, out is measured from the tarmac.
function beside(
	height: Height,
	c: Corridor,
	d: number,
	side: 1 | -1,
	out: number,
): Site {
	const p = point(c, d, side > 0 ? c.right(d) + out : c.left(d) - out);
	return { ...p, y: height(p.x, p.z) };
}
const flat: Height = () => 0;
const free = (x: number, z: number, room: number) =>
	!roadsNear(x, z).some((road) => road.out < room);

interface SignOptions {
	side?: 1 | -1;
	out?: number;
	back?: SignName[];
	oncoming?: boolean; // only for traffic from the other side
	legs?: number;
	foot?: number;
}
const kilometre = (s: number) =>
	`km ${((s - 5000) / 1000 + 82).toFixed(1).replace(".", ",")}` as const;

function planSigns(height: Height) {
	const signs: Sign[] = [];
	const sign = (
		c: Corridor,
		d: number,
		faces: SignName[],
		options: SignOptions = {},
	) => {
		const { side = 1, back = [], oncoming, legs = 1 } = options;
		const wide = Math.max(...[...faces, ...back].map((f) => signSize(f)[0]));
		const town = c === country && urban(d) > 0.9;
		const {
			out = (town ? 0.55 : c === motorway ? 1.5 : 1.3) + wide / 2,
			foot = town ? 2.1 : 1.6,
		} = options;
		const at = beside(height, c, d, side, out);
		signs.push({
			...at,
			yaw: oncoming ? at.yaw + Math.PI : at.yaw,
			faces,
			back,
			foot,
			legs,
			road: c.name,
			d,
		});
	};
	// Limits begin exactly where the rules say. The village boards are limits as
	// well, and what follows a limit cancels it.
	const name = (speed: number, end = false) =>
		`${end ? "end" : "limit"}${speed}` as SignName;
	for (const { from, to, speed } of limits) {
		const c =
			from >= leaveStart ? motorway : from >= slipStart ? ramp : country;
		const own = from > slipStart && from < joinStart ? ramp : c;
		if (from === villageStart || from === 0) continue;
		const faces: SignName[] =
			speed === 30 ? ["children", "limit30"] : [name(speed)];
		sign(from < slipStart && from > forkOut ? country : own, from, faces);
		const next = limits.some((l) => l.from === to % roadLength);
		if (!next && to !== villageEnd)
			sign(to > slipStart && to < joinStart ? ramp : country, to, [
				name(speed, true),
			]);
	}
	sign(country, 60, [name(60, true)]);
	village(sign);
	countryRoad(sign);
	junctions(sign);
	alongMotorway(sign);
	return signs;
}
type Place = (
	c: Corridor,
	d: number,
	faces: SignName[],
	options?: SignOptions,
) => void;

function village(sign: Place) {
	const board = { legs: 2, foot: 1.3, out: 1.9 };
	sign(country, villageStart, ["village"], {
		...board,
		back: ["leavingSouth"],
	});
	sign(country, villageEnd, ["leavingNorth"], { ...board, back: ["village"] });
	sign(country, crossingAt - 3, ["crossing"], { foot: 2.2 });
	sign(country, crossingAt + 3, ["crossing"], {
		side: -1,
		oncoming: true,
		foot: 2.2,
	});
	sign(country, schoolEnd, ["children", "limit30"], {
		side: -1,
		oncoming: true,
	});
	sign(country, schoolStart, ["limit50"], { side: -1, oncoming: true });
	sign(country, busStopAt + 6, ["busStop"], { foot: 2.3, back: ["busStop"] });
}

// Bends in which the arrows on the outside help.
const tight = roadBends.filter(({ from, to, radius }) => {
	const town = from > villageStart && from < villageEnd;
	return !town && (radius < 131 || to - from > 300);
});

function countryRoad(sign: Place) {
	// Warnings stand about 150 m before the bend.
	for (const [d, face] of [
		[768, "doubleBend"],
		[1062, "bendRight"],
		[1392, "doubleBend"],
		[1704, "bendRight"],
		[4102, "bendLeft"],
		[4438, "bendRight"],
	] as const)
		sign(country, d, [face]);
	// Traffic from the other side gets its own, which we see from behind.
	for (const [d, face] of [
		[4980, "bendLeft"],
		[4500, "bendRight"],
		[2010, "bendLeft"],
		[1500, "bendLeft"],
	] as const)
		sign(country, d, [face], { side: -1, oncoming: true });
	const [crest] = limits;
	sign(country, crest.to, ["limit50"], { side: -1, oncoming: true });
	sign(country, crest.from, ["end50"], { side: -1, oncoming: true });
	for (const { from, to, side, radius } of tight) {
		const c = from < slipStart ? country : from < joinStart ? ramp : exit;
		const step = clamp(radius / 7, 10, 24);
		const inward = side > 0 ? "chevronRight" : "chevronLeft";
		// The same direction in the world is the other one from behind.
		const reverse = side > 0 ? "chevronLeft" : "chevronRight";
		for (let d = from + 6; d < to; d += step) {
			const { x, z } = beside(flat, c, d, -side as 1 | -1, 1.7);
			// Where two roads part, there is no room for them yet.
			if (!free(x, z, 1.1)) continue;
			sign(c, d, [inward], {
				side: -side as 1 | -1,
				out: 1.7,
				foot: 1,
				back: c === country ? [reverse] : [],
			});
		}
	}
	sign(country, 330, ["distances"], { legs: 2, foot: 1.5 });
	sign(country, 2925, ["distancesOn"], { legs: 2, foot: 1.5 });
	sign(country, 3545, ["deer"]);
	const { north, south } = bays;
	sign(country, 24, ["parking", "in100"]);
	sign(country, south.from - 214, ["parking", "in200"]);
	for (const bay of [north, south])
		sign(country, bay.from - 19, ["parking", "turnIn"]);
}

function junctions(sign: Place) {
	sign(country, forkOut - 96, ["toMotorway"], { legs: 2, foot: 1.5, out: 3 });
	const gore = noses.fork.d[noses.fork.d.length - 1] + 27;
	sign(country, gore, ["turnToMotorway"], { legs: 2, foot: 1.2, out: 2.6 });
	sign(ramp, slipStart + 66, ["motorway"], { foot: 1.8 });
	sign(exit, leaveEnd + 92, ["motorwayEnd"], { foot: 1.8 });
	const nose = noses.leave.d[noses.leave.d.length - 1] + 22;
	sign(motorway, nose, ["exitArrow"], { legs: 2, foot: 1.6, out: 2.4 });
}

function alongMotorway(sign: Place) {
	const big = { legs: 2, foot: 1.7, out: 4.6 };
	for (const [i, left] of [300, 200, 100].entries())
		sign(motorway, leaveStart - left, [`beacon${3 - i}` as SignName], {
			foot: 0.7,
		});
	sign(motorway, leaveStart - 1000, ["exitSoon"], big);
	sign(motorway, leaveStart - 500, ["exitNext"], big);
	sign(motorway, leaveStart + 34, ["exitHere"], { ...big, out: 4.2 });
	sign(motorway, 6190, ["motorwayDistances"], big);
	for (const side of [1, -1] as const)
		sign(motorway, windStart - 220, ["gusts"], {
			side,
			out: side > 0 ? 2.3 : 1.75,
		});
	for (let s = 6000; s < leaveStart - 400; s += 500)
		sign(motorway, s + 37, [kilometre(s)], { foot: 1.1 });
}

// -------------------------------------------------------- Posts and rails ---

// Distance between two delineators: 50 m, and less in a bend.
const postGap = (k: number) => clamp(3 + 0.1 / (Math.abs(k) + 1e-6), 7, 50);

function planPosts(height: Height) {
	const posts: Post[] = [];
	for (const c of [country, motorway, opposite, ramp, exit])
		for (const side of [-1, 1] as const) {
			if (c === motorway && side < 0) continue;
			if (c === opposite && side > 0) continue;
			const out = c === motorway || c === opposite ? 1.35 : 0.95;
			for (let d = c.from + 5; d < c.to; d += postGap(c.at(d).k)) {
				if (c === country && (urban(d) > 0.01 || nearBridge(d, 4))) continue;
				const at = beside(height, c, d, side, out);
				const crowded = roadsNear(at.x, at.z).some(
					(road) => road.corridor !== c && road.out < 0.8,
				);
				if (crowded && c !== opposite) continue;
				// Traffic on the opposite carriageway comes from the other end.
				const turned = c === opposite;
				posts.push({
					...at,
					yaw: turned ? at.yaw + Math.PI : at.yaw,
					side: turned ? 1 : side,
				});
			}
		}
	return posts;
}
const nearBridge = (d: number, room: number) =>
	bridges().some(({ from, to }) => d > from - room && d < to + room);

const railPitch = 4;
const railGap = 0.5; // between the tarmac and the front of a rail

function planRails(height: Height) {
	const rails: Rail[] = [];
	const run = (
		parts: [Corridor, number, number][],
		side: 1 | -1,
		ends = true,
	) => {
		const line: Site[] = [];
		for (const [c, from, to] of parts) {
			const n = Math.max(1, Math.round((to - from) / railPitch));
			for (let i = line.length ? 1 : 0; i <= n; i++) {
				const d = mix(from, to, i / n);
				line.push(
					point(c, d, side > 0 ? c.right(d) + railGap : c.left(d) - railGap),
				);
			}
		}
		// The ends dive into the ground.
		if (ends)
			for (const [i, at] of line.entries()) {
				const left = Math.min(i, line.length - 1 - i) * railPitch;
				if (left < 12) at.y -= 0.72 * (1 - left / 12);
			}
		rails.push({ line, face: side > 0 ? -1 : 1 });
	};
	const { join, leave, fork, merge } = noses;
	const tip = (n: { d: number[] }) => n.d[n.d.length - 1];
	run(
		[
			[ramp, joinStart - 72, joinStart],
			[motorway, joinStart, leaveEnd],
			[exit, leaveEnd, leaveEnd + 60],
		],
		1,
	);
	run([[motorway, motorway.from, tip(join) - 14]], 1);
	run([[motorway, tip(leave) + 12, motorway.to]], 1);
	run([[motorway, motorway.from, motorway.to]], -1);
	run([[opposite, opposite.from, opposite.to]], 1);
	run([[opposite, opposite.from, opposite.to]], -1);
	// Beside the bridges, up to the nose where the slip road drops away.
	const [first, second] = bridges();
	run([[country, first.from - 36, first.to + 24]], -1);
	run([[country, first.from - 36, tip(merge) - 16]], 1);
	run([[country, second.from - 24, second.to + 36]], -1);
	run([[country, tip(fork) + 13, second.to + 36]], 1);
	for (const side of [-1, 1] as const)
		for (const [from, to] of steepPlaces(height, side))
			run([[country, from, to]], side);
	return rails;
}

// Stretches of the country road beside a drop that a car would not survive.
function steepPlaces(height: Height, side: 1 | -1) {
	const list: [number, number][] = [];
	for (let d = 130; d < slipStart; d += 8) {
		if (urban(d) > 0) continue;
		const edge = point(
			country,
			d,
			side > 0 ? country.right(d) : country.left(d),
		);
		const foot = beside(height, country, d, side, 7.5);
		if (edge.y - foot.y < 2.3) continue;
		const last = list[list.length - 1];
		if (last && d - 20 < last[1] + 30) last[1] = d + 20;
		else list.push([d - 20, d + 20]);
	}
	return list.filter(([from, to]) => to - from > 50);
}

// Beside a junction the country road lies higher than the slip road next to it.
// The wall begins on their common edge and gets thicker as they part.
function planSupport(height: Height, start: number, step: 1 | -1) {
	const wall: Support[] = [];
	const verge = 0.15; // an ordinary verge is this much lower
	for (let d = start; ; d += 2 * step) {
		const at = point(country, d, country.right(d));
		const other = roadsNear(at.x, at.z).find((r) => r.corridor !== country);
		const face = clamp((other?.out ?? 9) - 0.2, 0.03, 0.85);
		const beyond = point(country, d, country.right(d) + face + 0.25);
		const drop =
			other && other.out < 0.4
				? at.y - other.y
				: at.y - height(beyond.x, beyond.z) - verge;
		if (drop > 0.004)
			wall.push({
				...at,
				face,
				foot: drop + verge + 0.5,
				top: clamp(0.8 * drop, 0.012, 0.13),
			});
		else if (wall.length) break;
	}
	return step > 0 ? wall : wall.reverse();
}

const barrierPitch = 4;
function planBarrier(height: Height) {
	const line: Site[] = [];
	for (let d = 7960; d <= 8260; d += barrierPitch)
		line.push(beside(height, motorway, d, 1, 2.7));
	return line;
}

// ------------------------------------------------------------- Landmarks ---

// Things to look at far away from the road.
function planLandmarks(height: Height) {
	const site = (x: number, z: number, yaw: number): Site => ({
		x,
		z,
		yaw,
		y: height(x, z),
	});
	const turbines = [
		[640, 1390],
		[820, 1640],
		[610, 1830],
		[860, 2010],
		[2700, 330],
		[2920, 520],
	].map(([x, z]) => site(x, z, 1.92)); // turned to the west wind
	// A power line crosses the whole map.
	const from = { x: 560, z: 2560 },
		to = { x: 3120, z: 1720 };
	const n = 11,
		yaw = Math.atan2(to.z - from.z, to.x - from.x) + Math.PI / 2;
	const pylons = Array.from({ length: n + 1 }, (_, i) => {
		let x = mix(from.x, to.x, i / n),
			z = mix(from.z, to.z, i / n);
		// None of them may stand on a road.
		while (!free(x, z, 14)) {
			x += 12 * Math.sin(yaw);
			z -= 12 * Math.cos(yaw);
		}
		return site(x, z, yaw);
	});
	const bales: Site[] = [];
	const middle = parcelSpot(1650, 1540);
	for (let row = middle.row - 24; row < middle.row + 24; row++)
		for (
			let column = middle.column - 12;
			column < middle.column + 12;
			column++
		) {
			if (cropAt(column, row) !== "wheat" || dice(column, row + 500) < 0.55)
				continue;
			for (let i = 0; i < 14; i++) {
				const { x, z } = parcelPoint(
					column,
					row,
					0.08 + 0.84 * dice(i, column + 7 * row),
					(Math.floor(5 * dice(i, row - 3 * column)) + 0.5) / 5,
				);
				if (remoteness(x, z) < 420 && free(x, z, 14))
					bales.push(site(x, z, parcels.turn + 0.3 * dice(i, row)));
			}
		}
	return { turbines, pylons, bales };
}

// -------------------------------------------------------------- Greenery ---

function planGreenery(height: Height, signs: Sign[], village: Village) {
	const plants: Plant[] = [],
		woods: Plant[] = [],
		tufts: Layout["tufts"] = [];
	const grow = (
		list: Plant[],
		kind: Plant["kind"],
		x: number,
		z: number,
		tall: number,
	) =>
		list.push({
			kind,
			x,
			z,
			y: height(x, z) - 0.05 * Math.sqrt(tall),
			height: tall,
		});
	// A tree in front of a sign would hide it.
	const hidesSign = (c: Corridor, d: number, side: number) =>
		signs.some((sign) => {
			const right = Math.cos(sign.yaw - c.at(sign.d).yaw) > 0 ? 1 : -1;
			return (
				sign.road === c.name &&
				right === side &&
				d > sign.d - 34 &&
				d < sign.d + 3
			);
		});
	rowsOfTrees((d, side, out, kind, tall) => {
		if (hidesSign(country, d, side)) return;
		const at = beside(height, country, d, side, out);
		grow(plants, kind, at.x, at.z, tall);
	});
	median(height, plants);
	forests(grow, plants, woods);
	hedgerows(grow, plants, woods, village);
	beach(grow, plants);
	for (const { kind, x, z, height: tall } of village.trees)
		grow(plants, kind, x, z, tall);
	verges(height, tufts);
	return { plants, woods, tufts };
}
type Grow = (
	list: Plant[],
	kind: Plant["kind"],
	x: number,
	z: number,
	tall: number,
) => void;

function rowsOfTrees(
	grow: (
		d: number,
		side: 1 | -1,
		out: number,
		kind: Plant["kind"],
		tall: number,
	) => void,
) {
	for (const [i, { from, to }] of avenues.entries()) {
		const kind = i === 1 ? "birch" : "broadleaf";
		for (let d = from + 8, n = 0; d < to - 5; d += 13, n++)
			for (const side of [-1, 1] as const) {
				// A gap here and there: old trees fall and are not replaced.
				if (dice(n, 40 + side) < 0.08) continue;
				grow(d, side, 2.75, kind, 9.5 + 4.5 * dice(n, 50 + side));
			}
	}
	// Single trees and bushes behind the ditch everywhere else.
	for (let d = 20, n = 0; d < slipStart - 20; d += 17, n++) {
		if (urban(d) > 0 || avenues.some((a) => d > a.from - 12 && d < a.to + 12))
			continue;
		for (const side of [-1, 1] as const) {
			const luck = dice(n, 60 + side);
			const busy = noise(d / 130, side * 9.7);
			if (busy < -0.15 && luck > 0.12) continue;
			const place = d + 12 * dice(n, 61 + side),
				out = 5.6 + 4 * dice(n, 62 + side);
			if (luck < 0.3) grow(place, side, out + 1, "broadleaf", 7 + 26 * luck);
			else if (luck < 0.42) grow(place, side, out, "birch", 8 + 10 * luck);
			else if (luck < 0.8)
				grow(place, side, out - 0.8, "bush", 1.4 + 2 * (luck - 0.4));
		}
	}
}

function median(height: Height, plants: Plant[]) {
	const middle = -motorwayMiddle();
	for (let d = motorway.from + 6, n = 0; d < motorway.to; d += 5.2, n++) {
		if (nearMotorwayBridge(d)) continue;
		const luck = dice(n, 80);
		if (luck < 0.16) continue;
		const p = point(motorway, d + 2 * dice(n, 81), middle + 0.4 * (luck - 0.5));
		plants.push({
			kind: "bush",
			x: p.x,
			z: p.z,
			y: height(p.x, p.z) - 0.1,
			height: 1.05 + 0.55 * dice(n, 82),
		});
	}
}
const motorwayMiddle = () => -(motorway.left(0) + opposite.right(0)) / 2;
// The bridges need the middle for their piers.
const crossings = once(() =>
	bridges().map(({ from, to }) => {
		const p = country.at((from + to) / 2);
		return roadsNear(p.x, p.z).find((r) => r.corridor === motorway)?.d ?? 0;
	}),
);
const nearMotorwayBridge = (d: number) =>
	crossings().some((at) => Math.abs(d - at) < 9);

function forests(grow: Grow, plants: Plant[], woods: Plant[]) {
	const middle = parcelSpot(1650, 1540);
	for (let row = middle.row - 40; row < middle.row + 40; row++)
		for (
			let column = middle.column - 24;
			column < middle.column + 24;
			column++
		) {
			if (cropAt(column, row) !== "wood") continue;
			const centre = parcelPoint(column, row);
			const far = remoteness(centre.x, centre.z);
			if (far > 900) continue;
			const spacing = far < 150 ? 7 : far < 420 ? 12 : 26;
			const across = Math.round(168 / spacing),
				down = Math.round(104 / spacing);
			for (let i = 0; i < across; i++)
				for (let j = 0; j < down; j++) {
					const n = (column * 97 + i) * 31 + 5,
						m = (row * 89 + j) * 17 + 3;
					const at = parcelPoint(
						column,
						row,
						(i + 0.2 + 0.6 * dice(n, m)) / across,
						(j + 0.2 + 0.6 * dice(m, n)) / down,
					);
					woodland(grow, plants, woods, at, n, m);
				}
		}
}
function woodland(
	grow: Grow,
	plants: Plant[],
	woods: Plant[],
	{ x, z }: { x: number; z: number },
	n: number,
	m: number,
) {
	const near = roadsNear(x, z);
	const out = near.reduce((least, road) => Math.min(least, road.out), Infinity);
	if (out < 7 || shore(x, z) < 12) return;
	if (near.some((road) => road.corridor === country && urban(road.d) > 0))
		return;
	// Firs and beeches keep to their own parts of the wood.
	const mood = noise(x / 170 + 4.4, z / 170) + 0.5 * (dice(n, m + 9) - 0.5);
	const kind = mood > 0.05 ? "spruce" : mood > -0.12 ? "pine" : "broadleaf";
	const tall =
		(kind === "broadleaf" ? 12 : 15) + 8 * dice(m, n + 4) - (out < 14 ? 3 : 0);
	grow(out < 25 ? plants : woods, kind, x, z, tall);
	if (out < 13 && dice(n, m + 2) < 0.4)
		grow(plants, "bush", x + 2.4, z + 1.7, 1.2 + dice(m, n) * 1.3);
}

// Places on some of the borders between the parcels.
function* borders() {
	const middle = parcelSpot(1650, 1540);
	for (let row = middle.row - 26; row < middle.row + 26; row++)
		for (
			let column = middle.column - 14;
			column < middle.column + 14;
			column++
		) {
			const along = dice(column, row + 300) < 0.24,
				down = dice(column, row + 400) < 0.12;
			for (let k = 0; k < 30; k++) {
				const luck = dice(column * 31 + k, row);
				if (luck > 0.8) continue;
				const t = (k + dice(k, column * 13 + row)) / 30;
				if (along) yield { ...parcelPoint(column, row, t, 0.004), luck };
				if (down) yield { ...parcelPoint(column, row, 0.003, t), luck };
			}
		}
}
// Trees and bushes grow there.
function hedgerows(
	grow: Grow,
	plants: Plant[],
	woods: Plant[],
	{ houses }: Village,
) {
	const town = (road: Beside) => road.corridor === country && urban(road.d) > 0;
	for (const { x, z, luck } of borders()) {
		const far = remoteness(x, z);
		if (far > 850 || !free(x, z, 7) || shore(x, z) < 8) continue;
		if (roadsNear(x, z).some(town)) continue;
		if (houses.some((house) => within(house, { x, z }, 4))) continue;
		const list = far < 70 ? plants : woods;
		if (luck < 0.26) grow(list, "broadleaf", x, z, 8 + 20 * luck);
		else if (luck < 0.32) grow(list, "birch", x, z, 10);
		else grow(list, "bush", x, z, 1.8 + 1.6 * luck);
	}
}

function beach(grow: Grow, plants: Plant[]) {
	for (let i = 0; i < 46; i++) {
		const a = (2 * Math.PI * (i + 0.8 * dice(i, 90))) / 46;
		const c = Math.cos(a),
			s = Math.sin(a),
			r = lake.radius;
		const edge =
			r - shore(lake.x + r * c, lake.z + r * s) + 4 + 9 * dice(i, 91);
		const x = lake.x + edge * c,
			z = lake.z + edge * s;
		// Leave a view from the road.
		const luck = dice(i, 92);
		if (!free(x, z, luck < 0.5 ? 34 : 9)) continue;
		if (luck < 0.3) grow(plants, "birch", x, z, 8 + 14 * luck);
		else if (luck < 0.55) grow(plants, "broadleaf", x, z, 7 + 9 * luck);
		else grow(plants, "bush", x, z, 1.2 + luck);
	}
}

// Tall grass on the verges makes speed visible.
function verges(height: Height, tufts: Layout["tufts"]) {
	for (const c of [country, motorway, ramp, exit])
		for (const side of [-1, 1] as const) {
			if (c === motorway && side < 0) continue;
			for (let d = c.from + 2, n = 0; d < c.to; d += 0.75, n++) {
				if (c === country && (urban(d) > 0.3 || onBridge(d))) continue;
				const out = 0.9 + 3.4 * dice(n, 100 + side) ** 1.4;
				const at = beside(height, c, d + 0.6 * dice(n, 101), side, out);
				if (!free(at.x, at.z, 0.6)) continue;
				tufts.push({
					x: at.x,
					y: at.y - 0.02,
					z: at.z,
					height: out < 1.4 ? 0.14 : 0.2 + 0.24 * dice(n, 102 + side),
				});
			}
		}
}
