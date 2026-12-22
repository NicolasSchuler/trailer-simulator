import * as T from "three";
import { Masonry, type Pile } from "./masonry.ts";
import { asphalt, marking } from "./materials.ts";
import { clamp } from "./rig.ts";
import {
	type Corridor,
	corridors,
	mix,
	type Nose,
	noseEdge,
	noseHeight,
	noses,
	point,
	reach,
} from "./road-land.ts";
import {
	bays,
	crossSection,
	forkLength,
	forkOut,
	joinEnd,
	joinStart,
	leaveEnd,
	leaveStart,
	places,
	roadBends,
	roadLength,
	schoolEnd,
	schoolStart,
	slipStart,
	villageEnd,
	villageStart,
} from "./road-map.ts";
import { crossingAt } from "./road-village-plan.ts";

// Draws the tarmac and the paint on it.

const { country, motorway, opposite, ramp, exit } = corridors;
const square = 900, // metres of the map that share one mesh
	painted = 450;

// ------------------------------------------------------------- Tarmac ---

// Beside a slip road the motorway rises or falls towards the shared edge.
const shared = 2.9;
function noseAt(c: Corridor, d: number): Nose | undefined {
	if (c !== motorway) return undefined;
	return d < joinStart ? noses.join : d > leaveEnd ? noses.leave : undefined;
}
function spot(c: Corridor, d: number, q: number) {
	const p = point(c, d, q);
	const nose = noseAt(c, d);
	const last = nose?.d[nose.d.length - 1];
	if (
		nose &&
		last !== undefined &&
		q > shared &&
		(d - last) * (d - nose.d[0]) < 0
	) {
		const edge = noseEdge(nose, d);
		const share = clamp((q - shared) / (edge - shared), 0, 1);
		p.y += share * (noseHeight(nose, d) - point(c, d, edge).y);
	}
	return p;
}
// The tarmac is flat between two rows of points. Paint follows it exactly.
export function onTarmac(c: Corridor, d: number, q: number) {
	const { stations } = c;
	let low = 0,
		high = stations.length - 1;
	while (high - low > 1) {
		const middle = (low + high) >> 1;
		if (stations[middle] <= d) low = middle;
		else high = middle;
	}
	const a = spot(c, stations[low], q),
		b = spot(c, stations[high], q);
	const t = clamp((d - stations[low]) / (stations[high] - stations[low]), 0, 1);
	return {
		x: mix(a.x, b.x, t),
		y: mix(a.y, b.y, t),
		z: mix(a.z, b.z, t),
		yaw: mix(a.yaw, b.yaw, t),
	};
}

function strip(tar: Masonry, c: Corridor, from: number, to: number) {
	const inner =
		c === opposite
			? [c.middle]
			: c === ramp || c === exit
				? [5.6]
				: [shared, 3.35];
	const near = 1e-3; // where two roads meet, their rows differ by a hair
	const rows = c.stations.filter((d) => d > from - near && d < to + near);
	// Texture coordinates stay small, because they would lose their millimetres.
	const base = c === exit ? roadLength : 500 * Math.round(from / 500);
	let pile: Pile | undefined,
		start = 0,
		last = 0;
	const row = (d: number) => {
		if (!pile) return;
		const side = clamp(d, from + 1e-6, to - 1e-6);
		const left = c.left(side),
			right = c.right(side);
		const p = c.at(d);
		const up = [Math.cos(p.yaw), Math.sin(p.yaw)];
		const slope = [
			p.camber * up[0] - p.grade * up[1],
			p.camber * up[1] + p.grade * up[0],
		];
		const flat = 1 / Math.hypot(slope[0], 1, slope[1]);
		const add = (q: number, drop: number, out: number) => {
			const { x, y, z } = spot(c, d, q);
			if (out) pile?.add(x, y - drop, z, out * up[0], 0, out * up[1]);
			else pile?.add(x, y, z, slope[0] * flat, flat, slope[1] * flat);
			pile?.map(((q - c.middle) * 3.75) / c.lane, d - start);
		};
		// A thin edge of the topmost layer shows beside the verge.
		add(left, 0.16, -1);
		add(left, 0, -1);
		for (const q of [left, ...inner, right]) add(Math.min(q, right), 0, 0);
		add(right, 0, 1);
		add(right, 0.16, 1);
	};
	const width = inner.length + 6;
	for (const [i, d] of rows.entries()) {
		const p = c.at(d);
		const next = tar.pile(p.x, p.z);
		// Every square gets its own rows, and the last one of its neighbour.
		if (next !== pile) {
			if (pile && i) {
				row(d);
				join(pile, last, width);
			}
			pile = next;
			start = c === exit ? base : 500 * Math.round(d / 500);
			last = pile.size;
			row(d);
			continue;
		}
		row(d);
		join(pile, last, width);
		last += width;
	}
}
function join(pile: Pile, first: number, width: number) {
	for (let k = 0; k < width - 1; k++) {
		if (k === 1 || k === width - 3) continue;
		const a = first + k,
			b = a + width;
		pile.index.push(a, a + 1, b + 1, a, b + 1, b);
	}
}

// -------------------------------------------------------------- Paint ---

type Offset = number | ((d: number) => number);
const at = (q: Offset, d: number) => (typeof q === "number" ? q : q(d));

class Paint {
	private sheet = new Masonry(marking(), painted);
	draw(parent: T.Object3D) {
		const meshes = this.sheet.draw(parent, { reach: 1100 });
		for (const mesh of meshes) mesh.renderOrder = 1;
		return meshes;
	}
	// Any area given by [distance, offset], as triangles.
	private area(c: Corridor, corners: [number, number][], index: number[]) {
		const spots = corners.map(([d, q]) => onTarmac(c, d, q));
		const pile = this.sheet.pile(spots[0].x, spots[0].z);
		const first = pile.size;
		for (const { x, y, z } of spots) pile.add(x, y + 0.012, z, 0, 1, 0);
		for (const i of index) pile.index.push(first + i);
	}
	// A line along the road, broken wherever the tarmac has a row of points.
	stretch(c: Corridor, from: number, to: number, q: Offset, width: number) {
		if (to - from < 0.05) return;
		const rows = [
			from,
			...c.stations.filter((d) => d > from + 0.01 && d < to - 0.01),
			to,
		];
		const corners: [number, number][] = [],
			index: number[] = [];
		for (const [i, d] of rows.entries()) {
			const middle = at(q, d);
			corners.push([d, middle - width / 2], [d, middle + width / 2]);
			if (i) {
				const n = 2 * i;
				index.push(n - 2, n - 1, n + 1, n - 2, n + 1, n);
			}
		}
		this.area(c, corners, index);
	}
	dashes(
		c: Corridor,
		from: number,
		to: number,
		q: Offset,
		width: number,
		dash: number,
		gap: number,
	) {
		for (let d = from; d < to; d += dash + gap)
			this.stretch(c, d, Math.min(to, d + dash), q, width);
	}
	// Slanted bars across an area that nobody drives on.
	hatching(c: Corridor, from: number, to: number, left: Offset, right: Offset) {
		for (let d = from; d < to; d += 2.6) {
			const a = at(left, d),
				b = at(right, d);
			if (b - a < 0.35) continue;
			const lean = (b - a) * 1.1;
			this.area(
				c,
				[
					[d, a],
					[d + 0.7, a],
					[d + 0.7 - lean, b],
					[d - lean, b],
				],
				[0, 1, 2, 0, 2, 3].reverse(),
			);
		}
	}
	// An outline [forward, right] around a point of the road.
	symbol(c: Corridor, d: number, q: number, outline: [number, number][]) {
		const points = outline.map(
			([along, across]) => new T.Vector2(across, along),
		);
		// The triangles face up, whichever way round the outline runs.
		const index = T.ShapeUtils.triangulateShape(points, []).flat();
		this.area(
			c,
			outline.map(([along, across]) => [d + along, q + across]),
			index,
		);
	}
}

const straightArrow: [number, number][] = [
	[0, -0.09],
	[4.2, -0.09],
	[4.2, -0.42],
	[6, 0],
	[4.2, 0.42],
	[4.2, 0.09],
	[0, 0.09],
];
const rightArrow: [number, number][] = [
	[0, -0.4],
	[4.6, -0.4],
	[5.7, -0.26],
	[6.25, 0.1],
	[7.5, 0.1],
	[5.85, 0.9],
	[4.2, 0.1],
	[5.45, 0.1],
	[5.05, -0.12],
	[4.45, -0.22],
	[0, -0.22],
];

// Overtaking is unsafe in tight bends, over the crest, before the village and
// where the slip roads begin and end.
const noOvertaking = [
	...roadBends
		.filter(({ radius, to }) => radius < 170 && to < slipStart)
		.map(({ from, to }) => [from - 45, to + 45]),
	[places.crest - 190, places.crest + 150],
	[villageStart - 110, villageStart + 40],
	[schoolStart - 30, schoolEnd + 20],
	[forkOut - 60, slipStart],
	[0, forkLength + 20],
	[bays.north.from - 14, bays.north.to + 30],
	[bays.south.from - 30, bays.south.to + 20],
].sort((a, b) => a[0] - b[0]);

function countryLines(paint: Paint) {
	const thin = 0.12;
	// The centre line: solid where it must be, otherwise short dashes, which
	// get longer and denser as a warning.
	let from = 0;
	const free = (a: number, b: number) => {
		if (b - a < 5) return;
		for (const [start, end, town] of [
			[a, Math.min(b, villageStart), false],
			[Math.max(a, villageStart), Math.min(b, villageEnd), true],
			[Math.max(a, villageEnd), b, false],
		] as const) {
			if (end <= start) continue;
			const warning = town ? start : Math.max(start, end - 72);
			if (town) paint.dashes(country, start, end, 0, thin, 3, 6);
			else paint.dashes(country, start, warning, 0, thin, 4, 8);
			if (!town) paint.dashes(country, warning, end, 0, thin, 6, 3);
		}
	};
	for (const [start, end] of noOvertaking) {
		free(from, start);
		if (end > from) paint.stretch(country, Math.max(from, start), end, 0, thin);
		from = Math.max(from, end);
	}
	free(from, slipStart);
	for (const [a, b] of [
		[-reach, 0],
		[slipStart, slipStart + reach],
	])
		paint.dashes(country, a, b, 0, thin, 4, 8);

	// Edge lines. The village street has kerbs instead.
	const outer = 3.56;
	const lane = (d: number) => {
		const c = crossSection(clamp(d, 0, slipStart - 1e-6));
		return c.own + c.lane / 2 + 0.06;
	};
	for (const [a, b] of [
		[-reach, villageStart],
		[villageEnd, slipStart + reach],
	])
		paint.stretch(country, a, b, -outer, thin);
	// Beside a slip road there is a kerb, so the line keeps away from the edge.
	const inner = (d: number) => {
		const past = Math.max(-d, d - slipStart);
		return mix(outer, country.right(d) - 0.32, clamp(past / 20, 0, 1));
	};
	paint.stretch(country, -reach, 0, inner, thin);
	paint.stretch(country, slipStart, slipStart + reach, inner, thin);
	const gaps = Object.values(bays).map((bay) => [bay.from - 14, bay.to + 14]);
	let d = 0;
	for (const [a, b] of [...gaps, [villageStart, villageEnd]].sort(
		(p, q) => p[0] - q[0],
	)) {
		paint.stretch(country, d, a, lane, thin);
		d = b;
	}
	paint.stretch(country, d, slipStart, lane, thin);
	for (const [a, b] of gaps) paint.dashes(country, a, b, outer, 0.25, 3, 3);
	// Between the road that goes on and the lane that leaves or joins it.
	paint.dashes(country, forkOut + 34, slipStart, outer, 0.25, 6, 6);
	paint.dashes(country, 0, 78, outer, 0.25, 6, 6);
}

// Marks that show where the front and the rear of a parked rig belong.
function bayLines(paint: Paint) {
	for (const { from, to, left, right } of Object.values(bays)) {
		for (const d of [from, to]) {
			const middle = (left + right) / 2;
			paint.stretch(country, d - 0.1, d + 0.1, middle, right - left - 0.1);
		}
		paint.stretch(country, from, to, right - 0.1, 0.12);
		for (const [d, way] of [
			[from, 1],
			[to, -1],
		])
			paint.stretch(
				country,
				Math.min(d, d + 2.4 * way),
				Math.max(d, d + 2.4 * way),
				left + 0.1,
				0.12,
			);
		paint.symbol(
			country,
			from + 5,
			(left + right) / 2,
			straightArrow.map(([a, q]) => [0.8 * a, q]),
		);
	}
}

function motorwayLines(paint: Paint) {
	const wide = 0.3,
		thin = 0.15;
	const { from, to } = motorway;
	const edge = 3.9;
	paint.dashes(motorway, from, to, 0, thin, 6, 12);
	paint.stretch(motorway, from, to, -3.9, wide);
	paint.dashes(opposite, from, to, opposite.middle, thin, 6, 12);
	for (const q of [-3.9, 3.9])
		paint.stretch(opposite, from, to, opposite.middle + q, wide);
	// The line on the right follows the extra lanes as they come and go.
	const extra = (d: number) =>
		edge + 3.75 * crossSection(clamp(d, joinStart, leaveEnd - 1e-6)).extra;
	paint.stretch(motorway, from, joinStart, edge, wide);
	paint.stretch(motorway, joinStart, leaveEnd, extra, wide);
	paint.stretch(motorway, leaveEnd, to, edge, wide);
	paint.dashes(motorway, joinStart, joinEnd + 12, edge, wide, 6, 6);
	paint.dashes(motorway, leaveStart - 12, leaveEnd, edge, wide, 6, 6);
	for (const d of [leaveStart + 40, leaveStart + 130])
		paint.symbol(motorway, d, 5.625, rightArrow);
	for (const d of [forkOut + 70, slipStart + 6])
		paint.symbol(d < slipStart ? country : ramp, d, 5.3, rightArrow);
	// Slip roads.
	for (const c of [ramp, exit]) {
		paint.stretch(c, c.from, c.to, 3.86, thin);
		paint.stretch(c, c.from, c.to, 7.56, thin);
	}
	for (const nose of [noses.join, noses.leave]) {
		const far = nose.d[nose.d.length - 1];
		paint.hatching(
			motorway,
			Math.min(far, nose.d[0]) + 1,
			Math.max(far, nose.d[0]) - 6,
			4.1,
			(d) => noseEdge(nose, d) - 0.05,
		);
	}
}

// Bars that lead children across the street.
function crossingLines(paint: Paint) {
	for (let q = -3; q < 3.1; q += 1)
		paint.stretch(country, crossingAt - 2, crossingAt + 2, q, 0.5);
	for (const way of [-1, 1])
		paint.stretch(
			country,
			crossingAt - way * 3.6 - 0.25,
			crossingAt - way * 3.6 + 0.25,
			way * 1.75,
			3,
		);
}

export function drawRoads(parent: T.Object3D) {
	const tar = new Masonry(asphalt({ lane: 3.75, worn: 0.45 }), square);
	strip(tar, country, -reach, 0);
	strip(tar, country, 0, slipStart);
	strip(tar, country, slipStart, slipStart + reach);
	strip(tar, motorway, motorway.from, joinStart);
	strip(tar, motorway, joinStart, leaveEnd);
	strip(tar, motorway, leaveEnd, motorway.to);
	strip(tar, opposite, opposite.from, opposite.to);
	strip(tar, ramp, slipStart, joinStart);
	strip(tar, exit, leaveEnd, roadLength);
	tar.draw(parent);
	const paint = new Paint();
	countryLines(paint);
	bayLines(paint);
	motorwayLines(paint);
	crossingLines(paint);
	return paint.draw(parent);
}
