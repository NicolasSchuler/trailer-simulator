import type { Masonry, Section } from "./masonry.ts";
import { bridges, corridors, mix, point, roadsNear } from "./road-land.ts";
import type { Support } from "./road-layout.ts";
import type { Terrain } from "./road-terrain.ts";

// The two bridges that carry the country road over the motorway, and the walls
// beside the slip roads.

const { country, motorway, opposite } = corridors;
const concrete = "concrete #bbb8ae",
	cap = "concrete #cbc8be",
	paintwork = "#5d7a84";

// Points of a cross-section that follow the slope of the road.
const across = (d: number, section: Section) =>
	section.flatMap(([q, up]) => {
		const { x, y, z } = point(country, d, q);
		return [x, y + up, z];
	});

// The girder below the tarmac and the raised edges on both sides of it.
const outside = 4.95,
	inside = 3.7;
const deck: Section = [
	[-2.6, -1.2],
	[2.6, -1.2],
	[4.2, -0.5],
	[outside, -0.42],
	[outside, 0.17],
	[inside, 0.14],
	[inside, -0.1],
	[-inside, -0.1],
	[-inside, 0.14],
	[-outside, 0.17],
	[-outside, -0.42],
	[-4.2, -0.5],
	[-2.6, -1.2],
];
const deckLooks = [
	concrete,
	concrete,
	concrete,
	cap,
	cap,
	cap,
	"",
	cap,
	cap,
	cap,
	concrete,
	concrete,
];

export function drawBridges(stone: Masonry, height: Terrain["height"]) {
	for (const { from, to } of bridges()) {
		const n = Math.round((to - from) / 2);
		const spots = Array.from({ length: n + 1 }, (_, i) => mix(from, to, i / n));
		stone.skin(
			[from - 0.8, ...spots.filter((_, i) => i % 3 === 0), to + 0.8].map((d) =>
				across(d, deck),
			),
			deckLooks,
		);
		for (const q of [-4.78, 4.78]) {
			for (const [up, size] of [
				[1.15, 0.09],
				[0.8, 0.04],
				[0.45, 0.04],
			]) {
				const s = size / 2;
				const bar: Section = [
					[q - s, up - s],
					[q + s, up - s],
					[q + s, up + s],
					[q - s, up + s],
					[q - s, up - s],
				];
				stone.skin(
					[from - 3, (from + to) / 2, to + 3].map((d) => across(d, bar)),
					paintwork,
				);
			}
			for (const d of [from - 3, ...spots, to + 3])
				stone.box(point(country, d, q), paintwork, 0, 0.62, 0, 0.06, 1.1, 0.06);
		}
		// Abutments, with walls that hold the earth on both sides.
		for (const [d, back] of [
			[from, 1],
			[to, -1],
		]) {
			const at = point(country, d, 0);
			stone.box(at, concrete, 0, -2.2, 0.55 * back, 9.9, 3.5, 1.3);
			for (const x of [-4.77, 4.77])
				stone.box(at, concrete, x, -1.55, 2.4 * back, 0.36, 3.4, 5);
		}
		pier(stone, from, to, height);
	}
}

// One pier stands between the carriageways, in line with the motorway.
function pier(
	stone: Masonry,
	from: number,
	to: number,
	height: Terrain["height"],
) {
	const middle = (motorway.left(0) + opposite.right(0)) / 2;
	let best = from,
		miss = Infinity,
		along = 0;
	for (let d = from; d < to; d += 0.25) {
		const p = country.at(d);
		const road = roadsNear(p.x, p.z).find((r) => r.corridor === motorway);
		if (!road || Math.abs(road.q - middle) >= miss) continue;
		miss = Math.abs(road.q - middle);
		best = d;
		along = road.d;
	}
	const at = point(motorway, along, middle);
	const low = height(at.x, at.z) - at.y - 0.5,
		high = country.at(best).y - at.y - 1.2;
	const shaft = high - 0.55;
	stone.box(at, concrete, 0, (low + shaft) / 2, 0, 0.9, shaft - low, 6);
	for (const z of [-3, 3]) stone.pole(at, concrete, 0, z, low, shaft, 0.45, 10);
	stone.box(at, cap, 0, high - 0.27, 0, 1.3, 0.6, 8.4);
}

export function drawSupports(stone: Masonry, supports: Support[][]) {
	for (const wall of supports)
		stone.skin(
			wall.map(({ face, foot, top, ...at }) =>
				[
					[face, -foot],
					[face, top],
					[-0.16, top],
					[-0.16, -0.02],
				].flatMap(([right, up]) => [
					at.x + right * Math.cos(at.yaw),
					at.y + up,
					at.z + right * Math.sin(at.yaw),
				]),
			),
			["brick #a89f8d", cap, cap],
		);
}
