import * as T from "three";
import { bake } from "./bake.ts";
import { type Planting, plant } from "./foliage.ts";
import { gable } from "./houses.ts";
import { grass, soil } from "./materials.ts";
import { box, cylinder, group, randomSource, rod, vec } from "./shapes.ts";

// The country around the town: fields, woods and villages on gentle hills.
// Every training ground lies in the flat middle of the same landscape.

const reach = 1500; // metres from the middle to the edge
const flat = 150; // the middle stays level up to here
const grid = 30; // spacing of all heights along the fields
const turn = 0.31; // the fields do not follow the streets
const cos = Math.cos(turn),
	sin = Math.sin(turn);

function lattice(seed: number) {
	const random = randomSource(seed);
	const values = Float32Array.from({ length: 256 }, random);
	const at = (i: number, j: number) => values[(i & 15) * 16 + (j & 15)];
	const ease = (t: number) => t * t * (3 - 2 * t);
	return (x: number, z: number) => {
		const i = Math.floor(x),
			j = Math.floor(z);
		const u = ease(x - i),
			v = ease(z - j);
		return (
			(at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) +
			(at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
		);
	};
}
const noise = lattice(41);
// Height above the training grounds, a little below them in the middle.
function hills(x: number, z: number) {
	const r = Math.hypot(x, z);
	const rise = T.MathUtils.smoothstep(r, flat, 1050);
	const broad = noise(x / 520 + 3.2, z / 520 + 7.4),
		fine = noise(x / 170 + 11, z / 170 + 2);
	return -0.12 + rise * (12 + 105 * broad ** 1.5 + 14 * fine);
}

const crops = [
	{ material: grass("meadow", "#e2e6d6"), share: 0.3 },
	{ material: grass("lawn", "#cfd6bd"), share: 0.22 },
	{ material: grass("stubble"), share: 0.2 },
	{ material: grass("rape"), share: 0.1 },
	{ material: soil("#c9bba6"), share: 0.18 },
];
const woodland = grass("lawn", "#5d6552");

interface Field {
	u: [number, number];
	v: [number, number];
	wood: boolean;
}

function cover(random: () => number) {
	let n = random();
	for (const crop of crops) {
		if (n < crop.share) return crop.material;
		n -= crop.share;
	}
	return crops[0].material;
}

// One patch of land, draped over the hills.
function patch({ u, v }: Field) {
	const columns = 3,
		rows = Math.round((v[1] - v[0]) / grid);
	const position: number[] = [],
		normal: number[] = [],
		index: number[] = [];
	const slope = new T.Vector3();
	for (let j = 0; j <= rows; j++)
		for (let i = 0; i <= columns; i++) {
			const p = u[0] + ((u[1] - u[0]) * i) / columns,
				q = v[0] + j * grid;
			const x = p * cos - q * sin,
				z = p * sin + q * cos;
			position.push(x, hills(x, z), z);
			slope
				.set(
					hills(x - 6, z) - hills(x + 6, z),
					12,
					hills(x, z - 6) - hills(x, z + 6),
				)
				.normalize();
			normal.push(...slope.toArray());
			if (i && j) {
				const a = j * (columns + 1) + i;
				const b = a - columns - 1;
				index.push(b - 1, a - 1, a, b - 1, a, b);
			}
		}
	const geometry = new T.BufferGeometry();
	geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
	geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
	geometry.setIndex(index);
	return geometry;
}

// Strips of different width, each cut into fields of different length.
function survey(random: () => number) {
	const fields: Field[] = [];
	for (let u = -reach; u < reach; ) {
		const width = 90 + random() * 120;
		for (let v = -reach; v < reach; ) {
			const length = grid * (2 + Math.floor(random() * 5));
			const middle = Math.hypot(u + width / 2, v + length / 2);
			if (middle < reach)
				fields.push({
					u: [u, u + width],
					v: [v, v + length],
					wood: middle > 330 && random() < 0.1 + 0.26 * (middle / reach),
				});
			v += length;
		}
		u += width;
	}
	return fields;
}

function trees(fields: Field[], random: () => number) {
	const plants: Planting[] = [];
	const add = (p: number, q: number, height: number, spruce: number) => {
		const x = p * cos - q * sin,
			z = p * sin + q * cos;
		const r = Math.hypot(x, z);
		if (r < 185 || r > reach * 0.97) return;
		const dice = random();
		plants.push({
			kind: dice < spruce ? "spruce" : dice > 0.94 ? "birch" : "broadleaf",
			x,
			z,
			y: hills(x, z) - 0.4,
			height,
		});
	};
	for (const { u, v, wood } of fields) {
		if (wood) {
			const spruce = random() < 0.45 ? 0.8 : 0.15;
			const far = Math.hypot(u[0], v[0]) > 800;
			const step = far ? 15 : 11;
			for (let p = u[0] + 4; p < u[1] - 2; p += step)
				for (let q = v[0] + 4; q < v[1] - 2; q += step)
					add(
						p + (random() - 0.5) * step * 0.9,
						q + (random() - 0.5) * step * 0.9,
						(far ? 19 : 16) + random() * 9,
						spruce,
					);
		} else if (random() < 0.42)
			// Bushes and trees along a boundary.
			for (let q = v[0]; q < v[1]; q += 7 + random() * 9)
				add(u[0] + (random() - 0.5) * 4, q, 5 + random() * 10, 0.05);
	}
	return plants;
}

function village(parent: T.Object3D, x: number, z: number, seed: number) {
	const random = randomSource(seed);
	random();
	const walls = ["#e6dfcf", "#ddd2bb", "#e9e4d8", "#cfc6b4"],
		roofs = ["#9a5e49", "#8a5240", "#6a5f5a", "#a5694f"];
	const any = <A>(items: A[]) => items[Math.floor(random() * items.length)];
	for (let i = 0; i < 26; i++) {
		const px = x + (random() + random() - 1) * 130,
			pz = z + (random() + random() - 1) * 85;
		const g = group(parent, px, hills(px, pz) - 0.6, pz);
		g.rotation.y = Math.round(random() * 4) * 0.8 + random() * 0.2;
		const w = 9 + random() * 7,
			d = 8 + random() * 3,
			h = 4.5 + random() * 2.5;
		box(g, any(walls), 0, h / 2, 0, w, h, d);
		gable(g, any(roofs), [0, h, 0], [w + 1, 3 + random() * 2.5, d + 1.2]);
	}
	const church = group(parent, x, hills(x, z) - 0.6, z);
	church.rotation.y = random() * 3;
	box(church, "#e8e2d3", 0, 4.5, 0, 18, 9, 9);
	gable(church, "#8a5240", [0, 9, 0], [18.8, 6.5, 10.2]);
	box(church, "#e8e2d3", 11, 10, 0, 6, 20, 6);
	const spire = cylinder(church, "#55606a", 11, 29, 0, 1, 18, 4);
	spire.geometry = new T.ConeGeometry(4.4, 1, 4);
	spire.rotation.y = Math.PI / 4;
}

function turbine(parent: T.Object3D, x: number, z: number, phase: number) {
	const g = group(parent, x, hills(x, z), z);
	g.rotation.y = -0.6;
	const white = "#dfe3e4";
	cylinder(g, white, 0, 52, 0, 1.5, 104, 10);
	box(g, white, 0, 104, 1, 3.4, 3.4, 9);
	for (let i = 0; i < 3; i++) {
		const a = phase + (i * Math.PI * 2) / 3;
		rod(
			g,
			white,
			vec(0, 104, 5.8),
			vec(47 * Math.sin(a), 104 + 47 * Math.cos(a), 5.8),
			0.85,
			5,
		);
	}
}

export function landscape(parent: T.Object3D) {
	const root = group(parent);
	root.name = "Landscape";
	const random = randomSource(1887);
	random();
	const fields = survey(random);
	const land = group(root);
	for (const field of fields) {
		const mesh = new T.Mesh(
			patch(field),
			field.wood ? woodland : cover(random),
		);
		land.add(mesh);
	}
	village(land, -420, -330, 71);
	village(land, 560, 250, 72);
	village(land, 90, -760, 73);
	for (const [i, [x, z]] of [
		[-880, 330],
		[-760, 520],
		[-930, 610],
		[820, -560],
		[960, -390],
	].entries())
		turbine(land, x, z, i * 0.7);
	// Too far away for the shadows around the driver.
	land.traverse((o) => {
		o.castShadow = false;
	});
	bake(land, 3 * reach);
	for (const mesh of land.children) mesh.receiveShadow = false;
	plant(root, trees(fields, random), { distant: true, cell: 750 });
	return root;
}
