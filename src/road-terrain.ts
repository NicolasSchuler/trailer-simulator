import { clamp } from "./rig.ts";
import {
	bridges,
	type Corridor,
	corridors,
	dice,
	groundAt,
	lake,
	onBridge,
	point,
	remoteness,
	roadsNear,
	shore,
	smooth,
	urban,
	vergeWidth,
} from "./road-land.ts";
import { farLeftEdge } from "./road-map.ts";
import { triangulate } from "./triangulate.ts";

// The ground as one closed surface. Rows of points follow every road, so the
// ditches and slopes run along with it. Between the roads the points spread
// out, the further away the wider.
export interface Terrain {
	x: Float64Array;
	y: Float32Array;
	z: Float64Array;
	// Four shares from 0 to 255 for each point: tall grass instead of crops,
	// bare earth, shade, and a mown lawn.
	cover: Uint8Array;
	triangles: Uint32Array;
	// Height of the drawn ground, so that nothing floats above it.
	height(x: number, z: number): number;
}

const clear = 26; // the rows beside a road reach this far
// Offsets of the rows: verge, ditch, slope and the land behind it.
const rowsBeside = (verge: number) => [
	-0.4,
	0.5,
	verge,
	verge + 1.1,
	verge + 1.7,
	verge + 3.7,
	verge + 7.5,
	15,
	24,
];

export function buildTerrain(): Terrain {
	const xs: number[] = [],
		zs: number[] = [];
	const add = (x: number, z: number) => {
		// Tiny shifts keep rows of points off one common circle.
		const n = xs.length;
		xs.push(x + 0.002 * dice(n, 1));
		zs.push(z + 0.002 * dice(n, 2));
	};
	for (const c of Object.values(corridors)) alongRoad(c, add);
	shoreline(add);
	spread(1650, 1540, 10240, add);
	const n = xs.length;
	const x = Float64Array.from(xs),
		z = Float64Array.from(zs),
		y = new Float32Array(n),
		cover = new Uint8Array(4 * n);
	for (let i = 0; i < n; i++) describe(x[i], z[i], i, y, cover);
	const { triangles, around } = triangulate(x, z);
	const height = (px: number, pz: number) => {
		const [a, b, c] = around(px, pz);
		const ux = x[b] - x[a],
			uz = z[b] - z[a],
			vx = x[c] - x[a],
			vz = z[c] - z[a],
			dx = px - x[a],
			dz = pz - z[a];
		const area = ux * vz - uz * vx;
		const u = (dx * vz - dz * vx) / area,
			v = (ux * dz - uz * dx) / area;
		return y[a] + u * (y[b] - y[a]) + v * (y[c] - y[a]);
	};
	return { x, y, z, cover, triangles, height };
}

type Add = (x: number, z: number) => void;

function alongRoad(c: Corridor, add: Add) {
	const place = (d: number, q: number, out: number, share = true) => {
		const p = point(c, d, q);
		// Where roads are close, each looks after its own side.
		if (
			share &&
			roadsNear(p.x, p.z).some((r) => {
				const own =
					r.corridor === c ||
					(c.name === "opposite" && r.corridor.name === "motorway");
				return !own && r.out < out - 0.3;
			})
		)
			return;
		add(p.x, p.z);
	};
	const list = [...c.stations];
	if (c.name === "country")
		for (const { from, to } of bridges()) list.push(from - 0.1, to + 0.1);
	for (const [i, d] of list.entries()) {
		if (c.name === "country" && onBridge(d)) continue;
		for (const [k, out] of rowsBeside(vergeWidth(c, d)).entries()) {
			if (k > 5 && i % 2) continue;
			if (c.name !== "motorway") place(d, c.left(d) - out, out);
			else if (k < 2) place(d, c.left(d) - out, out, false);
			if (c.name !== "opposite") place(d, c.right(d) + out, out);
			else if (k < 2) place(d, c.right(d) + out, out, false);
		}
		if (c.name === "motorway")
			place(d, (c.left(d) + farLeftEdge) / 2, 0, false);
	}
}

// Rings of points let the water end in a smooth line.
function shoreline(add: Add) {
	const n = 64;
	for (let i = 0; i < n; i++) {
		const a = (2 * Math.PI * i) / n;
		const c = Math.cos(a),
			s = Math.sin(a);
		const r = lake.radius;
		const edge = r - shore(lake.x + r * c, lake.z + r * s);
		for (const out of [-10, -3, 2, 8, 18]) {
			const x = lake.x + (edge + out) * c,
				z = lake.z + (edge + out) * s;
			if (!roadsNear(x, z).some((road) => road.out < clear)) add(x, z);
		}
	}
}

// Divide a square until its size suits the distance to the next road.
function spread(x: number, z: number, size: number, add: Add) {
	const far = remoteness(x, z);
	if (size > Math.max(45, 0.17 * (far - 0.7 * size))) {
		const h = size / 4;
		for (const [i, j] of [
			[-h, -h],
			[h, -h],
			[-h, h],
			[h, h],
		])
			spread(x + i, z + j, size / 2, add);
		return;
	}
	const i = Math.round(x),
		j = Math.round(z);
	const px = x + (dice(i, j) - 0.5) * 0.5 * size,
		pz = z + (dice(j, i) - 0.5) * 0.5 * size;
	const bank = shore(px, pz);
	if (bank > -16 && bank < 24) return;
	if (far < 100 && roadsNear(px, pz).some((road) => road.out < clear + 4))
		return;
	add(px, pz);
}

function describe(
	x: number,
	z: number,
	i: number,
	y: Float32Array,
	cover: Uint8Array,
) {
	const roads = roadsNear(x, z);
	y[i] = groundAt(x, z, roads);
	let wild = 0,
		bare = 0,
		shade = 0,
		lawn = 0;
	for (const { corridor, d, out } of roads) {
		if (corridor.name === "country" && onBridge(d)) {
			if (out < 6) shade = 1;
			continue;
		}
		const town = corridor.name === "country" ? urban(d) : 0;
		const strip = corridor.name === "motorway" ? 12 : 7.5 + 38 * town;
		wild = Math.max(wild, 0.5 + (strip - out) / 8);
		bare = Math.max(bare, (0.5 + (0.5 - out) / 1.4) * (1 - town));
		lawn = Math.max(lawn, town * smooth((60 - out) / 20));
		if (out > 1.5 && out < 5)
			shade = Math.max(shade, 0.35 * smooth(1 - Math.abs(out - 2.9) / 2));
	}
	const bank = shore(x, z);
	if (bank < 30) wild = Math.max(wild, 0.5 + (22 - bank) / 12);
	if (bank < 6) bare = Math.max(bare, 0.5 + (1.5 - bank) / 5);
	cover.set(
		[wild, bare, shade, lawn].map((v) => Math.round(255 * clamp(v, 0, 1))),
		4 * i,
	);
}
