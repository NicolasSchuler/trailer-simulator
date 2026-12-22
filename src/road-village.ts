import * as T from "three";
import type { Masonry } from "./masonry.ts";
import { corridors, dice, kerb, pavement, type Site } from "./road-land.ts";
import { villageEnd, villageStart } from "./road-map.ts";
import { onTarmac } from "./road-surface.ts";
import type { Terrain } from "./road-terrain.ts";
import {
	crossingAt,
	type Fence,
	move,
	type SideStreet,
	type Village,
	type Yard,
} from "./road-village-plan.ts";

// The floor of the village and what stands on it: pavements with kerbs, side
// streets, driveways, fences, lamps and the bus stop.

const street = corridors.country;
type Height = Terrain["height"];
type Side = 1 | -1;

// Side streets meet the village street in a curve of this radius.
const curve = 4;
const bow = (t: number) =>
	t >= curve
		? 0
		: curve - Math.sqrt(curve ** 2 - (curve - Math.max(0, t)) ** 2);

export function drawStreets(
	stone: Masonry,
	tar: Masonry,
	{ streets, yards }: Village,
	height: Height,
) {
	for (const side of [-1, 1] as const)
		drawPavement(
			stone,
			side,
			streets.filter((s) => s.side === side),
		);
	for (const [i, s] of streets.entries())
		if (s.paved) driveway(stone, s, height, dice(i, 7));
		else sideStreet(stone, tar, s, height);
	for (const yard of yards) drawYard(stone, yard, height);
}

// A point beside the village street, on the polygon that the tarmac forms.
function beside(d: number, side: Side, out: number) {
	const edge = side > 0 ? street.right(d) : street.left(d);
	return onTarmac(street, d, edge + side * out);
}

function drawPavement(stone: Masonry, side: Side, streets: SideStreet[]) {
	const from = villageStart + 7,
		to = villageEnd - 7;
	const open = streets.filter((s) => !s.paved && s.d > from && s.d < to),
		lowered = streets.filter((s) => s.paved);
	// Distance from the edge of the closest side street, where the kerb turns.
	const inset = (d: number) =>
		Math.max(0, ...open.map((s) => bow(Math.abs(d - s.d) - s.width / 2)));
	const high = (d: number) => {
		const ramp = Math.min(
			...lowered.map((s) => Math.abs(d - s.d) - 1.7),
			Math.abs(d - crossingAt) - 2.3,
			d - from,
			to - d,
		);
		return 0.025 + (kerb - 0.025) * Math.max(0, Math.min(1, ramp / 0.9));
	};
	const marks = new Set([from, to]);
	for (let d = from + 3; d < to - 1; d += 3) marks.add(d);
	for (const s of lowered)
		for (const x of [-2.6, -1.7, 1.7, 2.6]) marks.add(s.d + x);
	for (const x of [-3.2, -2.3, 2.3, 3.2]) marks.add(crossingAt + x);
	for (const s of open)
		for (const out of [0, 0.15, 0.45, 0.9, 1.5, pavement]) {
			// The place where the curve is this far from the street.
			const t = curve - Math.sqrt(curve ** 2 - (curve - out) ** 2);
			for (const way of [-1, 1]) marks.add(s.d + way * (s.width / 2 + t));
		}
	let rows: number[][] = [];
	const paint = ["concrete #a6a399", "slabs #c3c0b6", "#c9c8c1", "#b9b8b1"];
	const draw = () => {
		stone.skin(rows, side > 0 ? paint : paint.toReversed());
		rows = [];
	};
	for (const d of [...marks].sort((a, b) => a - b)) {
		if (d < from || d > to) continue;
		const turn = inset(d);
		if (turn > pavement + 1e-6) {
			draw();
			continue;
		}
		const top = high(d);
		const row = [
			[pavement, -0.2],
			[pavement, top + 0.03],
			[Math.min(pavement, turn + 0.14), top + 0.004],
			[turn, top],
			[turn - 0.02, -0.08],
		].map(([out, up]) => {
			const p = beside(d, side, out);
			return [p.x, p.y + up, p.z];
		});
		rows.push((side > 0 ? row : row.reverse()).flat());
	}
	draw();
}

// Rows of points that lie on the ground, from the village street outwards.
function lane(
	s: SideStreet,
	height: Height,
	outs: number[],
	spots: (out: number) => number[],
	lift: number,
) {
	return outs.map((out) => {
		const row = spots(out).map((right) => {
			const p = beside(s.d, s.side, out);
			// Seen from the village street, right is right.
			return move({ ...p, yaw: p.yaw + (s.side * Math.PI) / 2 }, right, 0);
		});
		return row.flatMap(({ x, y, z }) => {
			const own = height(x, z) + lift;
			// It leaves the village street at its height.
			const t = Math.min(1, Math.max(0, out / 2.6));
			return [x, out < 2.6 ? Math.max(y + 0.012, y + (own - y) * t) : own, z];
		});
	});
}
const steps = (from: number, to: number, step: number) => {
	const n = Math.max(1, Math.ceil((to - from) / step));
	return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
};

function sideStreet(
	stone: Masonry,
	tar: Masonry,
	s: SideStreet,
	height: Height,
) {
	const { width, from, to } = s;
	const farm = width < 4;
	const outs = [from, 0.15, 0.45, 0.9, 1.5, 2.2, 3, ...steps(curve, to, 3)];
	const half = (out: number) => width / 2 + bow(out);
	const rows = lane(
		s,
		height,
		outs,
		(out) => [1, 0.5, 0, -0.5, -1].map((k) => k * half(out)),
		0.05,
	);
	if (farm) stone.skin(rows, "gravel #cfc6b2");
	else {
		const middle = beside(s.d, s.side, to / 2);
		const pile = tar.pile(middle.x, middle.z);
		for (const [i, row] of rows.entries())
			for (let k = 0; k < 5; k++) {
				const n = pile.add(row[3 * k], row[3 * k + 1], row[3 * k + 2], 0, 1, 0);
				pile.map((2 - k) * 0.5 * half(outs[i]), outs[i] + s.d);
				if (!i || !k) continue;
				pile.index.push(n - 6, n - 1, n, n - 6, n, n - 5);
			}
		// Rows of flat stones along both edges.
		for (const way of [1, -1]) {
			const edges = lane(
				s,
				height,
				outs.filter((out) => out >= 1.5),
				(out) => {
					const q = way * half(out);
					return way > 0 ? [q + 0.3, q - 0.02] : [q + 0.02, q - 0.3];
				},
				0.075,
			);
			stone.skin(edges, "concrete #b1aea4");
		}
	}
}
function driveway(stone: Masonry, s: SideStreet, height: Height, luck: number) {
	const looks = ["pavers #b9aa9a", "pavers #a8a5a0", "slabs #bdb7a9"];
	const w = s.width / 2;
	stone.skin(
		lane(s, height, steps(s.from - 0.05, s.to, 2.4), () => [w, 0, -w], 0.045),
		looks[Math.floor(3 * luck)],
	);
}
function drawYard(stone: Masonry, yard: Yard, height: Height) {
	const { wide, deep, floor } = yard;
	const tint = { pavers: "#aaa49a", slabs: "#c0bcb1", gravel: "#c9bfa9" };
	const across = steps(-wide / 2, wide / 2, 3).reverse();
	const rows = steps(deep / 2, -deep / 2, -3).map((back) =>
		across.flatMap((right) => {
			const { x, z } = move(yard, right, back);
			return [x, height(x, z) + 0.035, z];
		}),
	);
	stone.skin(rows, `${floor} ${tint[floor]}`);
}

// ---------------------------------------------------------------- Fences ---

export function drawFence(stone: Masonry, { from, to, kind }: Fence) {
	const length = Math.hypot(to.x - from.x, to.z - from.z);
	if (kind === "hedge" || length < 1) return;
	const luck = dice(Math.round(from.x), Math.round(from.z));
	const at = {
		...from,
		yaw: Math.atan2(to.z - from.z, to.x - from.x),
	};
	const rise = (to.y - from.y) / length;
	if (kind === "wall") {
		const look = luck < 0.5 ? "brick #a5745f" : "plaster #ddd4c0";
		const n = Math.ceil(length / 3);
		for (let i = 0; i < n; i++) {
			const x = ((i + 0.5) * length) / n;
			stone.box(at, look, x, x * rise + 0.2, 0, length / n, 1.1, 0.24);
			stone.box(
				at,
				"concrete #b5b1a6",
				x,
				x * rise + 0.79,
				0,
				length / n,
				0.08,
				0.34,
			);
		}
		return;
	}
	const look = luck < 0.4 ? "#e9e6dc" : "timber #a98a66";
	const posts = Math.max(1, Math.round(length / 2.2));
	for (let i = 0; i <= posts; i++) {
		const x = (i * length) / posts;
		stone.box(at, look, x, x * rise + 0.4, 0.05, 0.09, 1.2, 0.09);
	}
	const n = Math.floor(length / 0.15);
	for (let i = 0; i < n; i++) {
		const x = 0.075 + (i * length) / n;
		const y = x * rise + 0.08,
			top = y + 0.84 + 0.05 * (i % 2);
		// Laths are too thin to need edges.
		for (const w of [0.045, -0.045])
			stone.face(at, look, [
				[x - w, y, -0.03],
				[x + w, y, -0.03],
				[x + w, top, -0.03],
				[x - w, top, -0.03],
			]);
	}
	for (const y of [0.28, 0.76])
		for (const z of [0.03, -0.02])
			for (const w of [1, -1]) {
				const [a, b] = w > 0 ? [0, length] : [length, 0];
				stone.face(at, look, [
					[a, a * rise + y, z],
					[b, b * rise + y, z],
					[b, b * rise + y + 0.07, z],
					[a, a * rise + y + 0.07, z],
				]);
			}
}

// ------------------------------------------------------- Lamps and shelter ---

export function drawLamps(
	stone: Masonry,
	light: Masonry,
	parent: T.Object3D,
	lamps: Site[],
) {
	const high = 6.2,
		reach = 1.15;
	for (const at of lamps) {
		const steel = "#6d7678";
		stone.pole(at, steel, 0, 0, -0.4, 1, 0.09, 7);
		stone.pole(at, steel, 0, 0, 1, high, 0.065, 7, 0.04);
		stone.box(at, steel, 0, high, reach / 2, 0.06, 0.06, reach);
		stone.box(at, "#565e60", 0, high + 0.05, reach + 0.25, 0.27, 0.12, 0.74);
		// The glowing cover faces the road.
		light.face(at, "#ffffff", [
			[-0.1, high - 0.02, reach + 0.56],
			[-0.1, high - 0.02, reach - 0.06],
			[0.1, high - 0.02, reach - 0.06],
			[0.1, high - 0.02, reach + 0.56],
		]);
		// The light finds its lamps by this name, and their height above ground.
		const foot = new T.Group();
		foot.position.set(at.x, at.y, at.z);
		foot.rotation.y = -at.yaw;
		const marker = new T.Object3D();
		marker.name = "Street lamp";
		marker.position.set(0, high - 0.08, reach + 0.25);
		foot.add(marker);
		parent.add(foot);
	}
}

export function drawShelter(stone: Masonry, at: Site) {
	const steel = "#4c5759",
		wide = 4.2;
	stone.box(at, "slabs #bdb9ad", 0, 0.01, 0.1, wide + 0.6, 0.1, 2.2);
	for (const x of [-wide / 2, 0, wide / 2])
		stone.box(at, steel, x, 1.2, -0.7, 0.08, 2.5, 0.08);
	for (const x of [-wide / 2, wide / 2])
		stone.box(at, steel, x, 1.2, 0.35, 0.08, 2.5, 0.08);
	stone.box(at, "#3f4a4c", 0, 2.5, -0.1, wide + 0.5, 0.12, 1.75);
	stone.box(at, "timber #a37c52", 0, 0.5, -0.42, wide - 0.8, 0.06, 0.36);
	for (const x of [-1.2, 1.2])
		stone.box(at, steel, x, 0.24, -0.42, 0.06, 0.5, 0.3);
	// Glass at the back, held by thin bars that show from both sides.
	for (const y of [0.35, 1.3, 2.1])
		stone.box(at, steel, 0, y, -0.7, wide, 0.05, 0.04);
	stone.box(at, "#e8e8e2", -1.25, 1.55, -0.64, 0.7, 0.95, 0.04);
	stone.box(at, "#c6402f", -1.25, 1.93, -0.61, 0.62, 0.12, 0.02);
}
