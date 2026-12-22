import * as T from "three";
import { bake } from "./bake.ts";
import { Boards } from "./boards.ts";
import { boundary, cornerRadius, endRoad, halfRoad } from "./course.ts";
import { type Planting, plant, type Tuft, tufts } from "./foliage.ts";
import { garage, house, opening } from "./houses.ts";
import {
	asphalt,
	concrete,
	grass,
	gravel,
	marking,
	paving,
	plaster,
	siding,
	soil,
	timber,
} from "./materials.ts";
import { lampCover } from "./panes.ts";
import { shade } from "./shade.ts";
import {
	box,
	canvasTexture,
	cylinder,
	group,
	keepShared,
	mesh,
	randomSource,
	rod,
	slab,
	vec,
} from "./shapes.ts";

const h = halfRoad;
const iron = "#4d5557",
	steel = "#8b9396",
	chalk = "#e4e1d8";
// Gardens lie level with the pavement, ten centimetres above the road.
export const turf = 0.085;
const walk = 1.97; // from the edge of the road to the far side of the pavement
export const mown = () => grass("lawn", "#dcdac8");
const rand = randomSource(650);
const pick = <A>(xs: readonly A[]) => xs[Math.floor(rand() * xs.length)];

// Everything that grows is collected first and planted in one go.
export class Garden {
	readonly plants: Planting[] = [];
	readonly tufts: Tuft[] = [];
	private ground: T.Object3D;
	private random: () => number;
	constructor(ground: T.Object3D, seed = 3107) {
		this.ground = ground;
		this.random = randomSource(seed);
		this.random();
	}
	tree(
		x: number,
		z: number,
		height: number,
		kind?: Planting["kind"],
		y = turf,
	) {
		const dice = this.random();
		this.plants.push({
			kind: kind ?? (dice < 0.78 ? "broadleaf" : "birch"),
			x,
			z,
			y: y - 0.03,
			height,
		});
		shade(this.ground, x, z, 0.3, 0.3, {
			y: y + 0.012,
			spread: height * 0.24,
			strength: 0.34,
		});
	}
	bush(x: number, z: number, height: number, y = turf) {
		this.plants.push({ kind: "bush", x, z, y: y - 0.04, height });
		shade(this.ground, x, z, height * 0.5, height * 0.5, {
			y: y + 0.01,
			spread: height * 0.45,
			strength: 0.6,
		});
	}
	// A clipped hedge from one point to another.
	hedge(
		x0: number,
		z0: number,
		x1: number,
		z1: number,
		height: number,
		y = turf,
	) {
		const length = Math.hypot(x1 - x0, z1 - z0),
			n = Math.max(1, Math.round(length));
		const yaw = Math.atan2(-(z1 - z0), x1 - x0);
		for (let i = 0; i < n; i++) {
			const t = (i + 0.5) / n;
			this.plants.push({
				kind: "hedge",
				x: x0 + (x1 - x0) * t,
				z: z0 + (z1 - z0) * t,
				y: y - 0.03,
				height: height * (0.96 + 0.08 * this.random()),
				yaw,
			});
		}
		shade(this.ground, (x0 + x1) / 2, (z0 + z1) / 2, length, 0.8, {
			y: y + 0.01,
			yaw,
			spread: 0.55,
			strength: 0.8,
		});
	}
	// Grass that nobody has cut, inside a rectangle.
	rough(
		x: number,
		z: number,
		width: number,
		length: number,
		density: number,
		height = 0.17,
		y = turf,
	) {
		for (let i = 0; i < width * length * density; i++)
			this.tufts.push({
				x: x + (this.random() - 0.5) * width,
				z: z + (this.random() - 0.5) * length,
				y: y - 0.01,
				height,
			});
	}
	grow(parent: T.Object3D, cell?: number) {
		plant(parent, this.plants, { cell, merge: true });
		if (this.tufts.length) tufts(parent, this.tufts);
	}
}

function ground(s: T.Group) {
	const lawn = mown();
	const far = 78,
		edge = h + walk;
	const lay = (x0: number, x1: number, z0: number, z1: number) =>
		slab(s, lawn, (x0 + x1) / 2, turf, (z0 + z1) / 2, x1 - x0, z1 - z0);
	lay(edge, far, -far, far);
	for (const side of [-1, 1]) {
		const [near, end] = [edge * side, far * side];
		lay(-far, -edge, Math.min(near, end), Math.max(near, end));
		const [a, b] = [(endRoad - 0.4) * side, end];
		lay(-edge, edge, Math.min(a, b), Math.max(a, b));
	}
	lay(-far, -endRoad - 0.1, -edge, edge);
}

// Kerbstones and a paved gutter along the outline of a road. The land lies on
// the right-hand side, unless the outline is mirrored. Returns a frame for
// each edge, whose x axis points away from the road.
export function kerbs(
	s: T.Object3D,
	edges: { x: number; z: number }[],
	mirrored = false,
) {
	const stones = ["#a9a79d", "#b7b4a9", "#aeaba1", "#a19f97"].map((tint) =>
		concrete(tint),
	);
	const setts = paving("pavers", "#8f8c86");
	return edges.map((a, i) => {
		const b = edges[(i + 1) % edges.length];
		const length = Math.hypot(b.x - a.x, b.z - a.z);
		const frame = group(s, (a.x + b.x) / 2, 0, (a.z + b.z) / 2);
		frame.rotation.y =
			Math.atan2(b.x - a.x, b.z - a.z) + (mirrored ? Math.PI : 0);
		slab(frame, setts, -0.15, 0.008, 0, 0.3, length + 0.02);
		const n = Math.ceil(length / 1.05);
		for (let j = 0; j < n; j++)
			box(
				frame,
				pick(stones),
				0.08,
				0.056,
				((j + 0.5) * length) / n - length / 2,
				0.16,
				0.124,
				length / n - 0.009,
			);
		return { frame, length };
	});
}

// Road, kerbs and pavement follow the same outline as the rules.
function streets(s: T.Group) {
	const edges = boundary();
	const outline = new T.Shape(edges.map(({ x, z }) => new T.Vector2(x, -z)));
	const road = mesh(
		s,
		new T.ShapeGeometry(outline),
		asphalt({ lane: h, junction: true, worn: 0.75 }),
		0,
		0.003,
		0,
	);
	road.rotation.x = -Math.PI / 2;
	road.castShadow = false;
	const setts = paving("pavers", "#8f8c86"),
		slabs = paving("slabs");
	for (const { frame, length } of kerbs(s, edges))
		if (length > 1) {
			box(frame, slabs, 1.07, 0.049, 0, 1.8, 0.103, length);
			// A darker joint along the kerb and a border of small paving.
			slab(frame, setts, 1.86, 0.1025, 0, 0.22, length);
			slab(frame, "#77756e", 0.172, 0.1025, 0, 0.012, length);
		}
	for (const sign of [-1, 1]) {
		const centre = h + cornerRadius;
		const start = sign < 0 ? -Math.PI / 2 : 0;
		const ring = (
			inner: number,
			outer: number,
			material: T.Material,
			y: number,
		) => {
			const disk = mesh(
				s,
				new T.RingGeometry(inner, outer, 24, 1, start, Math.PI / 2),
				material,
				-centre,
				y,
				sign * centre,
			);
			disk.rotation.x = -Math.PI / 2;
			disk.castShadow = false;
		};
		ring(cornerRadius - 1.97, cornerRadius - 0.16, slabs, 0.1);
		ring(cornerRadius - 1.97, cornerRadius - 1.75, setts, 0.1025);
	}
	markings(s);
	covers(s);
}

function markings(s: T.Group) {
	const paint = marking(chalk);
	for (let z = 8; z < 45; z += 6) {
		for (const dir of [-1, 1]) slab(s, paint, 0, 0.007, dir * z, 0.125, 2.6);
		slab(s, paint, -z, 0.007, 0, 2.6, 0.125);
	}
}

// Drains in the gutter and covers in the road.
function covers(s: T.Group) {
	const drain = (x: number, z: number, along: number) => {
		const g = group(s, x, 0.01, z);
		g.rotation.y = along;
		box(g, "#2b3033", 0, 0, 0, 0.42, 0.006, 0.56).castShadow = false;
		for (let i = -3; i <= 3; i++)
			box(g, "#5f6567", 0, 0.004, i * 0.075, 0.38, 0.008, 0.034).castShadow =
				false;
	};
	for (let z = -42; z < 46; z += 13) drain(h - 0.21, z, 0);
	for (const x of [-39, -28, -13])
		for (const side of [-1, 1]) drain(x, side * (h - 0.21), Math.PI / 2);
	const lid = canvasTexture(256, 256, (c) => {
		c.fillStyle = "#4c4f4f";
		c.fillRect(0, 0, 256, 256);
		c.translate(128, 128);
		c.fillStyle = "#333636";
		c.beginPath();
		c.arc(0, 0, 122, 0, 7);
		c.arc(0, 0, 112, 0, 7, true);
		c.fill();
		c.fillStyle = "#686c6b";
		for (let i = -7; i <= 7; i++)
			for (let j = -7; j <= 7; j++)
				if (Math.hypot(i, j) < 6.6) c.fillRect(i * 15 - 5, j * 15 - 5, 10, 10);
		c.fillStyle = "#8b8d87";
		c.beginPath();
		c.arc(0, 0, 30, 0, 7);
		c.fill();
	});
	const cast = new T.MeshStandardMaterial({
		map: lid,
		roughness: 0.55,
		metalness: 0.5,
	});
	for (const [x, z] of [
		[1.18, -29],
		[1.18, -5],
		[1.18, 19],
		[-22, 1.1],
	]) {
		const cover = mesh(s, new T.CircleGeometry(0.36, 28), cast, x, 0.0085, z);
		cover.rotation.x = -Math.PI / 2;
		cover.castShadow = false;
	}
}

// ------------------------------------------------------ Street furniture ---

export function lamp(s: T.Object3D, x: number, z: number, side: number) {
	const post = group(s, x, 0, z);
	cylinder(post, steel, 0, 3.55, 0, 0.062, 7.1, 10);
	cylinder(post, iron, 0, 0.61, 0, 0.09, 1.22, 10);
	rod(post, steel, vec(0, 7.06, 0), vec(side * 0.86, 7.2, 0), 0.045, 8);
	box(post, "#5b6467", side * 1.16, 7.19, 0, 0.82, 0.09, 0.27);
	box(post, "#5b6467", side * 1.05, 7.25, 0, 0.44, 0.07, 0.2);
	box(post, lampCover(), side * 1.2, 7.135, 0, 0.58, 0.025, 0.22);
	shade(post, 0, 0, 0.12, 0.12, { y: 0.104, spread: 0.24 });
	group(post, side * 1.18, 6.99, 0).name = "Street lamp";
}

function speedLimit(c: CanvasRenderingContext2D, w: number) {
	c.fillStyle = "#f6f5ef";
	c.fillRect(0, 0, w, w);
	c.lineWidth = w * 0.113;
	c.strokeStyle = "#c22420";
	c.beginPath();
	c.arc(w / 2, w / 2, w * 0.433, 0, Math.PI * 2);
	c.stroke();
	c.font = `bold ${w * 0.48}px Arial`;
	c.fillStyle = "#14181c";
	c.textAlign = "center";
	c.fillText("30", w / 2, w * 0.668);
}
function sign(
	s: T.Group,
	boards: Boards,
	x: number,
	z: number,
	rot: number,
	name: string,
) {
	const g = group(s, x, 0, z);
	g.rotation.y = rot;
	cylinder(g, "#9aa1a3", 0, 1.66, 0, 0.038, 3.32, 10);
	cylinder(g, "#868d90", 0, 2.55, 0.045, 0.365, 0.02, 40).rotation.x =
		Math.PI / 2;
	boards.add(
		g,
		new T.CircleGeometry(0.36, 40),
		[0, 2.55, 0.057],
		[176, 176],
		speedLimit,
	);
	for (const y of [2.4, 2.7]) box(g, "#868d90", 0, y, 0.02, 0.12, 0.04, 0.05);
	box(g, "#868d90", 0, 3.17, 0.02, 1.62, 0.29, 0.024);
	boards.label(g, [0, 3.17, 0.034], [1.61, 0.28], name, "#1f4f86", {
		pixels: 58,
		border: 2,
	});
}

const coneRings = Array.from({ length: 5 }, (_, i) => {
	const r = 0.148 - 0.024 * i;
	return keepShared(new T.CylinderGeometry(r - 0.024, r, 0.105, 16));
});
export function cone(parent: T.Object3D, x: number, z: number) {
	const g = group(parent, x, 0, z);
	box(g, "#2b2e30", 0, 0.03, 0, 0.35, 0.05, 0.35);
	for (let i = 0; i < 5; i++)
		mesh(
			g,
			coneRings[i],
			i % 2 ? "#f1efe4" : "#ec5313",
			0,
			0.107 + 0.105 * i,
			0,
		);
	shade(g, 0, 0, 0.32, 0.32, { y: 0.003, spread: 0.16 });
	return g;
}

function barrier(s: T.Group, x: number, z: number, rot: number) {
	const g = group(s, x, 0, z);
	g.rotation.y = rot;
	for (const q of [-1, 1]) {
		box(g, steel, q * 0.94, 0.52, 0, 0.055, 0.94, 0.055);
		box(g, "#26292a", q * 0.94, 0.06, 0, 0.32, 0.11, 0.7);
	}
	box(g, chalk, 0, 0.85, 0, 2.55, 0.26, 0.05);
	for (let k = -2; k <= 2; k++) {
		const stripe = box(g, "#bf3322", 0.52 * k, 0.85, 0.028, 0.25, 0.255, 0.006);
		stripe.castShadow = false;
	}
	for (const q of [-1, 1]) {
		cylinder(g, "#24282a", q * 1.1, 1.03, 0, 0.09, 0.1, 10);
		cylinder(g, "#e0a021", q * 1.1, 1.12, 0, 0.085, 0.13, 10).rotation.x =
			Math.PI / 2;
	}
	shade(g, 0, 0, 2.1, 0.5, { y: 0.005, spread: 0.3, strength: 0.5 });
}

function bin(s: T.Group, x: number, z: number, yaw: number, lid: string) {
	const g = group(s, x, 0.1, z);
	g.rotation.y = yaw;
	box(g, "#363d3f", 0, 0.5, 0, 0.5, 0.82, 0.5, 0.05);
	box(g, lid, 0.01, 0.94, 0, 0.56, 0.06, 0.54, 0.025);
	box(g, "#22282a", 0.27, 0.9, 0, 0.05, 0.05, 0.46);
	for (const side of [-1, 1])
		cylinder(g, "#1d2122", 0.2, 0.09, 0.24 * side, 0.09, 0.06, 10).rotation.x =
			Math.PI / 2;
	shade(g, 0, 0, 0.5, 0.5, { y: 0.004, spread: 0.2 });
}

function bench(s: T.Group, x: number, y: number, z: number) {
	const seat = group(s, x, y, z);
	const wood = timber("#92623f");
	for (const d of [-1, 1]) {
		box(seat, iron, 0, 0.227, 0.768 * d, 0.5, 0.44, 0.05);
		box(seat, iron, 0.21, 0.631, 0.768 * d, 0.045, 0.7, 0.045).rotation.z =
			-0.106;
	}
	for (let i = 0; i < 5; i++) {
		box(seat, wood, i * 0.102 - 0.226, 0.45, 0, 0.086, 0.045, 1.99);
		box(seat, wood, 0.177 + i * 0.01, 0.56 + i * 0.097, 0, 0.04, 0.074, 1.99);
	}
	shade(seat, 0, 0, 0.5, 1.8, { y: 0.006, spread: 0.35, strength: 0.5 });
}

// ------------------------------------------------------------- Front gardens ---

// A boundary of eleven metres with gateposts, a letterbox and the number.
function fence(
	s: T.Group,
	garden: Garden,
	boards: Boards,
	x: number,
	z: number,
	angle: number,
	number: number,
) {
	const g = group(s, x, 0.09, z);
	g.rotation.y = angle;
	const style = Math.floor(rand() * 4);
	const length = 11;
	const post = style === 2 ? plaster("#dcd6c6") : concrete("#b5b0a4");
	for (const j of [-1, 1]) {
		box(g, post, 0, 0.62, j * (length / 2 - 0.16), 0.34, 1.24, 0.34);
		box(g, "#8f8c84", 0, 1.27, j * (length / 2 - 0.16), 0.42, 0.07, 0.42);
	}
	if (style === 0) {
		const wood = timber(pick(["#8a6547", "#77624c", "#9a8468"]));
		box(g, concrete("#a5a196"), 0, 0.1, 0, 0.2, 0.2, length - 0.6);
		for (let i = 0; i < 62; i++)
			box(g, wood, -0.02, 0.6, (i - 30.5) * 0.166, 0.024, 0.86, 0.112);
		for (const y of [0.36, 0.86])
			box(g, wood, 0.025, y, 0, 0.05, 0.08, length - 0.6);
	} else if (style === 1) {
		// Steel railing on a low wall.
		box(g, plaster("#d3cdbf"), 0, 0.2, 0, 0.24, 0.4, length - 0.6);
		box(g, "#8f8c84", 0, 0.42, 0, 0.3, 0.05, length - 0.6);
		for (let i = 0; i < 74; i++)
			box(g, "#3f4648", 0, 0.76, (i - 36.5) * 0.139, 0.016, 0.66, 0.016);
		for (const y of [0.52, 1.06])
			box(g, "#3f4648", 0, y, 0, 0.03, 0.03, length - 0.6);
	} else if (style === 2) {
		box(g, post, 0, 0.42, 0, 0.24, 0.84, length - 0.6);
		box(g, "#8f8c84", 0, 0.87, 0, 0.32, 0.06, length - 0.6);
	} else {
		// Three horizontal boards between posts.
		const wood = timber(pick(["#a3a099", "#8a7259", "#6d6a63"]));
		for (let i = -2; i <= 2; i++) box(g, wood, 0, 0.5, i * 2.6, 0.09, 1, 0.09);
		for (const y of [0.3, 0.6, 0.9])
			box(g, wood, -0.055, y, 0, 0.03, 0.17, length - 0.5);
	}
	shade(g, 0, 0, 0.24, length, { y: 0.004, spread: 0.32, strength: 0.6 });
	const mailbox = group(g, -0.2, 0.86, length / 2 - 0.16);
	mailbox.rotation.y = -Math.PI / 2;
	box(mailbox, iron, 0, 0, 0, 0.3, 0.3, 0.1);
	box(mailbox, "#9ba3a3", 0, 0.08, 0.055, 0.27, 0.05, 0.02);
	box(mailbox, "#e2ddd2", 0, -0.05, 0.052, 0.14, 0.04, 0.01);
	boards.label(
		mailbox,
		[0, 0.27, 0.036],
		[0.2, 0.175],
		String(number),
		"#204476",
		{ pixels: 56, border: 2 },
	);
	// Behind it a hedge, except along the wall, where shrubs look over.
	const at = (dx: number, dz: number) => ({
		x: x + dx * Math.cos(angle) + dz * Math.sin(angle),
		z: z - dx * Math.sin(angle) + dz * Math.cos(angle),
	});
	if (style !== 2 && rand() < 0.75) {
		const a = at(0.86, -length / 2 + 0.3),
			b = at(0.86, length / 2 - 0.3);
		garden.hedge(a.x, a.z, b.x, b.z, 1.15 + 0.75 * rand());
	} else
		for (let i = -3; i <= 3; i++) {
			const p = at(1.1 + rand() * 0.8, i * 1.6 + rand() * 0.6);
			garden.bush(p.x, p.z, 0.8 + rand() * 0.9);
		}
	const strip = at(-0.5, 0);
	const across = Math.abs(Math.sin(angle)) > 0.5;
	garden.rough(
		strip.x,
		strip.z,
		across ? length : 0.55,
		across ? 0.55 : length,
		9,
		0.13,
	);
}

// A house with its garden. The street lies on the side that `side` points to.
function plot(
	s: T.Group,
	garden: Garden,
	boards: Boards,
	side: number,
	x: number,
	z: number,
	number: number,
) {
	house(s, side * x, z, (-side * Math.PI) / 2);
	fence(s, garden, boards, side * 7.52, z, side > 0 ? 0 : Math.PI, number);
	slab(s, paving("slabs", "#cfcbc0"), side * 9.8, turf + 0.006, z, 4.2, 1.1);
	for (let i = 0; i < 4; i++)
		garden.bush(
			side * (9.6 + rand() * 1.6),
			z + pick([-1, 1]) * (1.6 + rand() * 3.6),
			0.5 + rand() * 0.9,
		);
	garden.rough(side * 9.8, z, 3.6, 10, 2.2, 0.1);
	if (z % 28 !== 0)
		bin(
			s,
			side * 6.96,
			z + side * 1.98,
			side > 0 ? 0 : Math.PI,
			side > 0 ? "#34566f" : "#5f6b4c",
		);
}
function driveway(s: T.Group, side: number, z: number, tint: string) {
	garage(s, side * 14.6, z, (-side * Math.PI) / 2, tint);
	const setts = paving("pavers", "#b3aca0");
	slab(s, setts, side * 9.2, turf + 0.008, z, 5.3, 2.8);
}

function depot(town: T.Group, boards: Boards) {
	// West of the junction. The concrete apron ends at the far pavement edge.
	const g = group(town, -33, 0.045, -18);
	const blue = "#284e63",
		metal = "#727e86",
		stripe = "#eeac3b";
	box(g, siding(), 0, 3.8, -7, 26, 7.6, 14);
	shade(g, 0, -7, 26, 14, { y: 0.056, spread: 1.4 });
	box(g, blue, 0, 6.72, 0.07, 26.24, 1.15, 0.22);
	box(g, metal, 0, 7.63, -7, 26.3, 0.22, 14.4);
	box(g, metal, 0, 0.39, 0.01, 26, 0.78, 0.15);
	box(g, concrete("#a5a39b"), 0, 0.025, 5.65, 26, 0.052, 11.3);
	for (let j = -3; j <= 3; j++)
		box(g, "#787f80", j * 4, 0.055, 5.65, 0.016, 0.005, 11.25);
	const label = (
		text: string,
		x: number,
		y: number,
		width: number,
		height: number,
		pixels: number,
	) => boards.label(g, [x, y, 0.245], [width, height], text, blue, { pixels });
	label("WESTHOF    LOGISTIK", 4.94, 6.72, 10.8, 0.98, 88);
	for (let j = 0; j < 3; j++) {
		const x = -9 + j * 5.58;
		box(g, iron, x, 2.29, 0.108, 4.52, 4.61, 0.14);
		box(g, "#dbe1e3", x, 2.21, 0.203, 4.04, 4.28, 0.067);
		for (let i = 1; i < 13; i++)
			box(g, metal, x, 0.09 + i * 0.323, 0.246, 4.012, 0.011, 0.014);
		for (const slot of [-1, 0, 1])
			box(g, "#344552", x + slot * 1.23, 1.867, 0.253, 1.07, 0.27, 0.021);
		for (const dir of [-1, 1]) {
			const pillar = x + dir * 2.166;
			cylinder(g, stripe, pillar, 0.487, 0.604, 0.088, 0.872, 12);
			for (const y of [0.29, 0.61])
				cylinder(g, "#333838", pillar, y, 0.604, 0.091, 0.13, 12);
			box(g, "#f3edc7", pillar, 0.056, 4.03, 0.095, 0.006, 6.53);
		}
		label(`TOR ${j + 1}`, x, 5.23, 2, 0.667, 64);
	}
	box(g, blue, 8, 2.6, 0.084, 7.33, 4.97, 0.181);
	const office = {
		frame: "#d9dedc",
		sashes: 2,
		bar: false,
	};
	for (let i = 0; i < 3; i++)
		opening(
			g,
			rand,
			{ x: 5.81 + i * 2.16, y: 3.983, z: 0.18 },
			1.95,
			1.27,
			pick(["blind", "net", "dark"] as const),
			office,
		);
	box(g, iron, 8, 2.811, 0.76, 7.55, 0.18, 1.62);
	opening(g, rand, { x: 8, y: 1.36, z: 0.18 }, 1.9, 2.61, "shop", office);
	for (const x of [5.6, 10.4])
		opening(g, rand, { x, y: 1.5, z: 0.18 }, 1.9, 1.5, "blind", office);
	for (const x of [-11.5, -6.32, -0.84, 4.18, 11.83])
		cylinder(g, metal, x, 3.7, 0.312, 0.061, 7.3);
	const pallet = timber("#ab8a61");
	for (let j = 0; j < 4; j++) {
		const stack = group(g, 10.6, 0.063 + 0.34 * j, 3.9);
		stack.rotation.y = 0.12 * j;
		for (const x of [-0.5, 0, 0.5])
			box(stack, pallet, x, 0.13, 0, 0.134, 0.112, 1.1);
		for (let i = 0; i < 7; i++)
			box(stack, pallet, 0, 0.225, i * 0.166 - 0.5, 1.32, 0.08, 0.134);
	}
}
function park(town: T.Group, garden: Garden) {
	// Mown lawn, gravel paths and benches make this side easy to recognise.
	const path = gravel("#e6ddc8");
	slab(town, path, 15, turf + 0.012, 26, 2.1, 35);
	for (const z of [16, 36]) {
		slab(town, path, 10.6, turf + 0.01, z, 7, 1.8);
		bench(town, 8.7, turf + 0.01, z + 3.1);
		cylinder(town, iron, 7.9, turf + 0.4, z + 1.62, 0.2, 0.76, 12);
		cylinder(town, "#363f48", 7.9, turf + 0.8, z + 1.62, 0.215, 0.07, 12);
	}
	for (let i = 0; i < 7; i++)
		garden.tree(11.4 + rand() * 1.8, 11 + i * 5.3, 7 + rand() * 3);
	for (let i = 0; i < 16; i++)
		garden.tree(
			27 + rand() * 17,
			8 + i * 2.54,
			10 + rand() * 8,
			rand() < 0.6 ? "spruce" : "pine",
		);
	for (let i = 0; i < 14; i++)
		garden.bush(18.5 + rand() * 6, 12 + rand() * 30, 0.8 + rand() * 1.2);
	garden.rough(15, 26, 3.2, 35, 4, 0.14);
	garden.rough(7.3, 27, 0.8, 38, 9, 0.14);
	garden.rough(24, 26, 10, 36, 1.6, 0.2);
	const log = timber("#8f7250");
	for (let i = 0; i <= 10; i++)
		cylinder(town, log, 7.1, 0.42, 9 + i * 3.52, 0.07, 0.8, 8);
	for (let i = 0; i < 10; i++) {
		if (i === 2 || i === 7 || i === 8) continue;
		for (const y of [0.4, 0.7])
			box(town, log, 7.083, y, 10.76 + i * 3.52, 0.07, 0.11, 3.53);
	}
	// A swing on a bed of sand.
	const play = group(town, 21.5, turf, 21);
	slab(play, soil("#e2cfa6"), 0, 0.01, 0, 5.5, 6.5);
	const beam = timber("#a97b4c");
	for (const z of [-2, 2])
		for (const x of [-1, 1])
			rod(play, beam, vec(x, 0, z * 1.05), vec(0, 2.5, z), 0.055, 8);
	rod(play, beam, vec(0, 2.5, -2.2), vec(0, 2.5, 2.2), 0.06, 8);
	for (const z of [-0.8, 0.8]) {
		box(play, "#a8362c", 0, 0.5, z, 0.2, 0.035, 0.46);
		for (const side of [-1, 1])
			rod(
				play,
				"#5a5f61",
				vec(0, 0.5, z + 0.22 * side),
				vec(0, 2.47, z + 0.22 * side),
				0.012,
				4,
			);
	}
}

export function town(s: T.Object3D) {
	const town = group(s);
	town.name = "Town";
	const garden = new Garden(town),
		boards = new Boards();
	ground(town);
	streets(town);
	for (const side of [-1, 1]) {
		for (let j = -3; j <= 3; j++) {
			const z = j * 14;
			if ((side < 0 && !j) || (side > 0 && j >= 1)) continue;
			const back = side < 0 && Math.abs(j) === 1 ? 14.4 : 15.6 + rand() * 2.4;
			plot(town, garden, boards, side, back, z, 2 * (j + 4) + Number(side < 0));
			if (j) {
				const at = z + (side > 0 ? 4.7 : -4.3);
				garden.tree(side * 7.02, at, 7.8 + rand() * 3);
			}
			if (j % 2 !== 0) lamp(town, side * 5.96, z - 4, -side);
			// Gardens behind the houses, with the backs of the next street.
			garden.tree(side * (24 + rand() * 4), z + rand() * 8 - 4, 6 + rand() * 5);
			if (side > 0) house(town, 37, z + 1, Math.PI / 2);
		}
		for (let k = 0; k < 8; k++)
			garden.tree(side * (49 + rand() * 5), k * 13 - 44, 10 + rand() * 6);
		for (let k = -4; k <= 4; k++)
			garden.tree(k * 5, side * (52 + rand() * 5), 8 + rand() * 5);
		for (let k = -1; k <= 1; k++)
			barrier(town, k * 2.9, side * 46, side < 0 ? 0 : Math.PI);
		garden.hedge(-19, side * 48.4, 19, side * 48.4, 2.2);
	}
	for (const [side, z, tint] of [
		[1, -35, "#dcd5c4"],
		[1, -7, "#cfd0cb"],
		[-1, -35, "#e0d2b6"],
		[-1, 21, "#d6d2c7"],
	] as const)
		driveway(town, side, z, tint);
	for (let k = -1; k <= 1; k++) barrier(town, -46.4, k * 2.9, Math.PI / 2);
	garden.hedge(-49, -8, -49, 8, 1.9);
	for (const [i, x] of [-28, -42].entries()) {
		house(town, x, 16.4 + rand() * 2, Math.PI);
		fence(town, garden, boards, x, 7.52, -Math.PI / 2, 12 + 2 * i);
		garden.tree(x + 2.1, 7.04, 7 + rand() * 3);
	}
	for (const x of [-34, -21]) garden.tree(x, 7.04, 7 + rand() * 2);
	depot(town, boards);
	park(town, garden);
	for (const x of [-18, -5, 9, 22]) house(town, x, -56.5, 0);
	for (const x of [-20, -7, 6]) house(town, x, 57.5, Math.PI);
	sign(town, boards, h + 0.59, -25.1, -0.17, "Lindenweg");
	sign(town, boards, -h - 0.65, 27, Math.PI - 0.15, "Lindenweg");
	sign(town, boards, -12, -h - 0.65, Math.PI / 2, "Bergstraße");
	lamp(town, h + 1.26, -5.1, -1);
	lamp(town, -15.6, -h - 1.38, 1);
	lamp(town, -32.2, h + 0.78, -1);
	lamp(town, h + 1.32, 13.8, -1);
	for (const z of [-39.4, -33.5, -21.5, 12, 25, 33])
		for (const side of [-1, 1])
			cone(town, side * (h + 0.31), z + side * 0.4).position.y = 0.102;
	garden.grow(town);
	bake(town, 130);
	return town;
}
