import * as T from "three";
import {
	atlasSize,
	type Bark,
	barks,
	barkWidth,
	between,
	choose,
	ease,
	golden,
	mix,
	type Random,
	type Sprite,
	spray,
	spriteAt,
	tau,
} from "./leaf-atlas.ts";

// The skeleton and the leaves of every kind of plant, one unit high.
export type Plant =
	"broadleaf" | "birch" | "spruce" | "pine" | "bush" | "hedge";
type Triple = readonly [number, number, number];

interface Card {
	corners: [T.Vector3, T.Vector3, T.Vector3, T.Vector3];
	sprite: Sprite;
	// Part of the sprite from left to right, for a bough folded at its stem.
	from: number;
	to: number;
	shade: number;
}
interface Limb {
	a: T.Vector3;
	b: T.Vector3;
	ra: number;
	rb: number;
	bark: Bark;
}

// Collects one plant of unit height. The shade attribute holds the light that
// reaches a point inside the crown, and whether the point is a leaf.
export class Sketch {
	position: number[] = [];
	normal: number[] = [];
	uv: number[] = [];
	leaf: number[] = [];
	index: number[] = [];
	cards: Card[] = [];
	limbs: Limb[] = [];
	private point(p: T.Vector3, n: T.Vector3, u: number, v: number) {
		this.position.push(p.x, p.y, p.z);
		this.normal.push(n.x, n.y, n.z);
		this.uv.push(u, v);
	}
	// Corners run anticlockwise from the lower left. Normals point away from
	// the given centre so that a crown shades like one soft volume.
	card(
		corners: Card["corners"],
		sprite: Sprite,
		centre: T.Vector3,
		lift: number,
		shade: number | Triple | readonly number[],
		from = 0,
		to = 1,
	) {
		const { x, y } = spriteAt(sprite);
		const first = this.position.length / 3;
		const u = [from, to, to, from],
			v = [1, 1, 0, 0];
		for (const [i, corner] of corners.entries()) {
			const n = corner.clone().sub(centre).normalize();
			n.y += lift;
			this.point(
				corner,
				n.normalize(),
				(x + 2 + u[i] * (spray - 4)) / atlasSize,
				(y + 2 + v[i] * (spray - 4)) / atlasSize,
			);
			this.leaf.push(typeof shade === "number" ? shade : shade[i], 1);
		}
		this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
		this.cards.push({
			corners,
			sprite,
			from,
			to,
			shade:
				typeof shade === "number"
					? shade
					: shade.reduce((a, b) => a + b, 0) / shade.length,
		});
	}
	// A square spray facing roughly along a direction.
	spray(
		at: T.Vector3,
		facing: T.Vector3,
		roll: number,
		w: number,
		h: number,
		sprite: Sprite,
		centre: T.Vector3,
		lift: number,
		shade: number,
	) {
		const forward = facing.clone().normalize();
		const across = new T.Vector3(forward.z, 0, -forward.x);
		if (across.lengthSq() < 0.01) across.set(1, 0, 0);
		across.normalize().applyAxisAngle(forward, roll);
		const up = forward.clone().cross(across);
		const corner = (i: number, j: number) =>
			at
				.clone()
				.addScaledVector(across, (i * w) / 2)
				.addScaledVector(up, (j * h) / 2);
		this.card(
			[corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)],
			sprite,
			centre,
			lift,
			shade,
		);
	}
	// A tapering limb through a chain of points.
	limb(
		points: T.Vector3[],
		radii: number[],
		sides: number,
		bark: Bark,
		shade = 1,
	) {
		const first = this.position.length / 3;
		const x0 = barks[bark] * (barkWidth + 4) + 1.5;
		let run = 0;
		const frame = new T.Vector3(1, 0, 0);
		for (const [i, p] of points.entries()) {
			const ahead = points[Math.min(i + 1, points.length - 1)];
			const behind = points[Math.max(0, i - 1)];
			const axis = ahead.clone().sub(behind).normalize();
			const across = frame
				.clone()
				.addScaledVector(axis, -frame.dot(axis))
				.normalize();
			const third = axis.clone().cross(across);
			if (i) {
				run += p.distanceTo(points[i - 1]);
				this.limbs.push({
					a: points[i - 1],
					b: p,
					ra: radii[i - 1],
					rb: radii[i],
					bark,
				});
			}
			for (let j = 0; j <= sides; j++) {
				const a = (j / sides) * tau;
				const n = across
					.clone()
					.multiplyScalar(Math.cos(a))
					.addScaledVector(third, Math.sin(a));
				// Mirror the bark halfway round to close the seam.
				const u = 1 - Math.abs((2 * j) / sides - 1);
				this.point(
					p.clone().addScaledVector(n, radii[i]),
					n,
					(x0 + u * (barkWidth - 3)) / atlasSize,
					run * 2.2,
				);
				this.leaf.push(shade * (i ? 0.92 : 0.7), 0);
				if (!i || j === sides) continue;
				const q = first + i * (sides + 1) + j,
					below = q - sides - 1;
				this.index.push(below, q, below + 1, q, q + 1, below + 1);
			}
		}
	}
	geometry() {
		const g = new T.BufferGeometry();
		g.setAttribute("position", new T.Float32BufferAttribute(this.position, 3));
		const packed = (values: number[], size: number) =>
			new T.BufferAttribute(
				new Int8Array(
					values.map((v) => Math.round(T.MathUtils.clamp(v, -1, 1) * 127)),
				),
				size,
				true,
			);
		// Four bytes keep each vertex aligned for the GPU.
		const normals: number[] = [];
		for (let i = 0; i < this.normal.length; i += 3)
			normals.push(this.normal[i], this.normal[i + 1], this.normal[i + 2], 0);
		g.setAttribute("normal", packed(normals, 4));
		g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
		const leaves: number[] = [];
		for (let i = 0; i < this.leaf.length; i += 2)
			leaves.push(this.leaf[i], this.leaf[i + 1], 0, 0);
		g.setAttribute("leaf", packed(leaves, 4));
		g.setIndex(this.index);
		return g;
	}
}

const unit = (random: Random) => {
	const y = random() * 2 - 1,
		a = random() * tau,
		r = Math.sqrt(1 - y * y);
	return new T.Vector3(r * Math.cos(a), y, r * Math.sin(a));
};
const spiral = (i: number, n: number, twist: number) => {
	const y = 1 - (2 * (i + 0.5)) / n,
		r = Math.sqrt(1 - y * y),
		a = i * golden + twist;
	return new T.Vector3(r * Math.cos(a), y, r * Math.sin(a));
};

interface Clump {
	at: T.Vector3;
	r: number;
}
// Sprays cover the outside of each clump. Light fades towards the middle of
// the crown and towards its underside.
function dressClumps(
	s: Sketch,
	random: Random,
	clumps: Clump[],
	centre: T.Vector3,
	size: T.Vector3,
	density: number,
	card: number,
	names: Sprite[],
	flat = 1,
	hang = false,
) {
	for (const clump of clumps) {
		const outward = clump.at.clone().sub(centre).divide(size).normalize();
		for (let i = 0; i < density; i++) {
			const dir = spiral(i, density, clump.at.x * 40);
			if (dir.dot(outward) < -0.32) continue;
			const p = new T.Vector3(dir.x, dir.y * flat, dir.z)
				.multiplyScalar(clump.r * between(random, 0.72, 1.06))
				.add(clump.at);
			const q = p.clone().sub(centre).divide(size);
			const depth = ease(0.35, 1.08, q.length());
			const shade =
				mix(0.42, 1, depth) *
				mix(0.8, 1, ease(-0.9, 0.55, q.y)) *
				mix(0.6, 1.06, ease(-0.75, 0.6, dir.y));
			const facing = hang
				? new T.Vector3(dir.x + 0.01, 0.12, dir.z)
				: dir.clone().addScaledVector(unit(random), 0.72);
			const w = card * between(random, 0.84, 1.18);
			s.spray(
				p,
				facing,
				hang ? between(random, -0.2, 0.2) : random() * tau,
				w,
				w,
				choose(random, names),
				clump.at.clone().lerp(centre, 0.3),
				0.24,
				shade,
			);
		}
	}
}

function broadleaf(random: Random) {
	const s = new Sketch();
	const lean = new T.Vector3(
		between(random, -0.03, 0.03),
		0,
		between(random, -0.03, 0.03),
	);
	const fork = between(random, 0.24, 0.31);
	const centre = new T.Vector3(lean.x, between(random, 0.61, 0.65), lean.z);
	const size = new T.Vector3(
		between(random, 0.29, 0.35),
		1.0 - centre.y - 0.02,
		between(random, 0.29, 0.35),
	);
	const top = new T.Vector3(lean.x, fork, lean.z);
	s.limb(
		[
			new T.Vector3(0, -0.02, 0),
			new T.Vector3(lean.x * 0.1, 0.03, lean.z * 0.1),
			new T.Vector3(lean.x * 0.6, fork * 0.6, lean.z * 0.6),
			top,
			new T.Vector3(lean.x * 1.4, centre.y + 0.08, lean.z * 1.2),
		],
		[0.034, 0.024, 0.0185, 0.0175, 0.006],
		7,
		"oak",
	);
	const clumps: Clump[] = [];
	const n = 15;
	for (let i = 0; i < n; i++) {
		const dir = spiral(i, n, random());
		const reach = between(random, 0.58, 0.72);
		clumps.push({
			at: new T.Vector3(
				dir.x * size.x * reach,
				dir.y * size.y * reach,
				dir.z * size.z * reach,
			).add(centre),
			r: between(random, 0.112, 0.15),
		});
	}
	for (const [i, clump] of clumps.entries()) {
		if (i % 3 === 2 && clump.at.y > centre.y) continue;
		const start = top
			.clone()
			.lerp(
				new T.Vector3(lean.x * 1.3, centre.y, lean.z * 1.2),
				random() * 0.6,
			);
		const middle = start.clone().lerp(clump.at, 0.5);
		middle.y -= 0.022;
		s.limb([start, middle, clump.at], [0.0105, 0.0066, 0.0025], 4, "oak", 0.62);
	}
	dressClumps(s, random, clumps, centre, size, 30, 0.135, [
		"broadA",
		"broadB",
		"broadC",
	]);
	return s;
}

function birch(random: Random) {
	const s = new Sketch();
	const lean = between(random, -0.04, 0.04);
	const spine = (y: number) =>
		new T.Vector3(lean * y + 0.012 * Math.sin(y * 9), y, lean * 0.6 * y);
	s.limb(
		[-0.02, 0.1, 0.3, 0.55, 0.78, 0.96].map(spine),
		[0.019, 0.0145, 0.0125, 0.0088, 0.0048, 0.0015],
		7,
		"birch",
	);
	const centre = spine(0.6);
	const size = new T.Vector3(0.2, 0.4, 0.2);
	const clumps: Clump[] = [];
	for (let i = 0; i < 17; i++) {
		const y = mix(0.27, 0.95, (i + random() * 0.6) / 17);
		const wide = Math.sin(Math.PI * ease(0.12, 1.12, y)) ** 0.7;
		const a = i * golden + random();
		const at = spine(y);
		const start = spine(y - 0.07);
		at.x += Math.cos(a) * 0.125 * wide;
		at.z += Math.sin(a) * 0.125 * wide;
		clumps.push({ at, r: between(random, 0.062, 0.085) * (0.6 + 0.4 * wide) });
		s.limb([start, at], [0.0042, 0.0012], 3, "birch", 0.55);
	}
	dressClumps(
		s,
		random,
		clumps,
		centre,
		size,
		13,
		0.112,
		["birchA", "birchB"],
		1.1,
		true,
	);
	return s;
}

function spruce(random: Random) {
	const s = new Sketch();
	s.limb(
		[-0.02, 0.04, 0.4, 0.98].map((y) => new T.Vector3(0, y, 0)),
		[0.022, 0.017, 0.0115, 0.001],
		6,
		"oak",
		0.8,
	);
	const girth = between(random, 0.185, 0.225);
	const n = 150;
	for (let i = 0; i < n; i++) {
		// More boughs near the ground, where the cone is wide.
		const t = 1 - (1 - (i + 0.5) / n) ** 0.62;
		const y = mix(0.09, 0.985, t) + between(random, -0.012, 0.012);
		const a = i * golden + between(random, -0.3, 0.3);
		const l = (girth * (1 - t) ** 0.84 + 0.024) * between(random, 0.78, 1.14);
		const droop = mix(0.46, -0.35, t ** 0.8) * between(random, 0.7, 1.25);
		const out = new T.Vector3(Math.cos(a), 0, Math.sin(a));
		const across = new T.Vector3(-out.z, 0, out.x);
		const root = new T.Vector3(0, y, 0);
		const tip = root.clone().addScaledVector(out, l);
		tip.y -= l * droop;
		const half = l * mix(0.5, 0.42, t);
		const centre = new T.Vector3(0, y - 0.05, 0);
		const name = random() < 0.5 ? "spruceA" : "spruceB";
		const height = mix(0.78, 1, t ** 0.5);
		const edge = [0.34, 0.34, 1, 1].map((shade) => shade * height);
		// Two halves slope away from the stem like a shallow roof, and a third
		// carries the twigs hanging below it.
		for (const side of [-1, 1]) {
			const offset = across.clone().multiplyScalar(side * half);
			offset.y -= half * 0.55;
			const low = root.clone().add(offset),
				high = tip.clone().add(offset);
			if (side < 0)
				s.card([low, root, tip, high], name, centre, 0.4, edge, 0, 0.5);
			else s.card([root, low, high, tip], name, centre, 0.4, edge, 0.5, 1);
		}
		if (t > 0.86) continue;
		const drop = new T.Vector3(0, -half * 0.82, 0);
		s.card(
			[root, root.clone().add(drop), tip.clone().add(drop), tip],
			name,
			centre,
			0.1,
			edge.map((shade) => shade * 0.86),
			0.5,
			1,
		);
	}
	return s;
}

function pine(random: Random) {
	const s = new Sketch();
	const bend = between(random, -0.05, 0.05);
	const spine = (y: number) =>
		new T.Vector3(bend * Math.sin(y * 2.4), y, 0.02 * Math.sin(y * 7));
	s.limb(
		[-0.02, 0.05, 0.3, 0.55, 0.78, 0.93].map(spine),
		[0.024, 0.0185, 0.0155, 0.013, 0.008, 0.003],
		7,
		"pine",
	);
	const clumps: Clump[] = [];
	const n = 13;
	for (let i = 0; i < n; i++) {
		const t = i / (n - 1);
		const y = mix(0.55, 0.955, t);
		const a = i * golden + random();
		const reach = mix(0.185, 0.02, t ** 1.7) * between(random, 0.72, 1.1);
		const start = spine(y - 0.05);
		const at = spine(y);
		at.x += Math.cos(a) * reach;
		at.z += Math.sin(a) * reach;
		clumps.push({ at, r: between(random, 0.075, 0.1) });
		s.limb([start, at], [0.0068, 0.002], 4, "pine", 0.7);
	}
	dressClumps(
		s,
		random,
		clumps,
		spine(0.74),
		new T.Vector3(0.25, 0.28, 0.25),
		20,
		0.118,
		["pineA", "pineB"],
		0.55,
	);
	return s;
}

function bush(random: Random) {
	const s = new Sketch();
	const centre = new T.Vector3(0, 0.36, 0);
	const n = 62;
	for (let i = 0; i < n; i++) {
		const dir = spiral(i, n, random() * 0.2);
		if (dir.y < -0.45) continue;
		const lump = 1 + 0.17 * Math.sin(dir.x * 5 + 1) * Math.cos(dir.z * 4);
		const p = new T.Vector3(dir.x * 0.5, dir.y * 0.47, dir.z * 0.5)
			.multiplyScalar(lump * between(random, 0.84, 1))
			.add(centre);
		p.y = Math.max(0.1, p.y);
		const w = between(random, 0.34, 0.46);
		s.spray(
			p,
			dir.clone().addScaledVector(unit(random), 0.55),
			random() * tau,
			w,
			w,
			random() < 0.75 ? "bush" : "broadC",
			centre,
			0.25,
			mix(0.42, 1, ease(-0.05, 0.72, p.y)),
		);
	}
	return s;
}

// One metre of clipped hedge along X. Rows overlap a little at the ends.
function hedge(random: Random) {
	const s = new Sketch();
	const inner = 0.4;
	const face = (
		a: Triple,
		b: Triple,
		c: Triple,
		d: Triple,
		shade: readonly number[],
	) =>
		s.card(
			[a, b, c, d].map((p) => new T.Vector3(...p)) as Card["corners"],
			"hedge",
			new T.Vector3(0, 0.3, 0),
			0.1,
			shade,
			0.28,
			0.72,
		);
	const y = 0.93;
	// The core shows between the sprays. It must not look like a hole.
	const depth = [0.4, 0.4, 0.86, 0.86];
	for (const side of [-1, 1]) {
		const z = side * inner,
			end = side * 0.5;
		for (const x of [-end, 0])
			face([x, 0, z], [x + end, 0, z], [x + end, y, z], [x, y, z], depth);
		face([end, 0, z], [end, 0, -z], [end, y, -z], [end, y, z], depth);
	}
	face(
		[-0.5, y, inner],
		[0.5, y, inner],
		[0.5, y, -inner],
		[-0.5, y, -inner],
		[0.86, 0.86, 0.86, 0.86],
	);
	const place = (
		at: T.Vector3,
		facing: T.Vector3,
		size: number,
		h: number,
		loose = 0.3,
	) =>
		s.spray(
			at,
			facing.addScaledVector(unit(random), loose),
			between(random, -0.5, 0.5),
			size,
			h,
			"hedge",
			new T.Vector3(at.x * 0.9, 0.42, 0),
			0.16,
			mix(0.42, 1, ease(0, 0.85, at.y)),
		);
	for (const side of [-1, 1])
		for (let row = 0; row < 3; row++)
			for (let col = 0; col < 2; col++)
				place(
					new T.Vector3(
						(col - 0.5) * 0.52 + between(random, -0.05, 0.05),
						0.16 + row * 0.33 + between(random, -0.03, 0.03),
						side * (inner + between(random, 0.015, 0.075)),
					),
					new T.Vector3(0, 0.05, side),
					0.62,
					0.42,
				);
	for (let i = 0; i < 4; i++)
		place(
			new T.Vector3(
				(i % 2) * 0.5 - 0.25,
				y + between(random, 0.015, 0.045),
				i < 2 ? -0.2 : 0.2,
			),
			new T.Vector3(0, 1, 0.1),
			0.56,
			0.52,
			0.14,
		);
	for (const side of [-1, 1])
		for (const h of [0.25, 0.7])
			place(
				new T.Vector3(side * 0.51, h, 0),
				new T.Vector3(side, 0.05, 0),
				0.82,
				0.5,
			);
	return s;
}

export const recipes: Record<
	Plant,
	{ draw: (r: Random) => Sketch; shapes: number }
> = {
	broadleaf: { draw: broadleaf, shapes: 3 },
	birch: { draw: birch, shapes: 2 },
	spruce: { draw: spruce, shapes: 3 },
	pine: { draw: pine, shapes: 2 },
	bush: { draw: bush, shapes: 2 },
	hedge: { draw: hedge, shapes: 2 },
};
export const kinds = Object.keys(recipes) as Plant[];
