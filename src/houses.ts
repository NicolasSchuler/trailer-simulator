import * as T from "three";
import { brick, concrete, plaster, roofTiles, timber } from "./materials.ts";
import { glass, pane, type Room } from "./panes.ts";
import { shade } from "./shade.ts";
import {
	box,
	cylinder,
	group,
	keepShared,
	mesh,
	type Paint,
	randomSource,
	rod,
	vec,
} from "./shapes.ts";

// Houses of a residential street. Every address leads to the same house, but
// no two neighbours share their size, roof, colours and curtains.

type Random = () => number;
const between = (random: Random, a: number, b: number) =>
	a + (b - a) * random();
const pick = <A>(random: Random, items: readonly A[]) =>
	items[Math.floor(random() * items.length)];

const facades = [
	"#e8e0cc",
	"#ddd9cd",
	"#eadcb9",
	"#d9c4a4",
	"#cfd2d0",
	"#e5cdb2",
	"#c9b8a2",
	"#dfe0da",
	"#d8b48f",
];
const tiles = [
	"#9a5b45",
	"#a4674d",
	"#5d6167",
	"#7f4c3b",
	"#4e5054",
	"#8f6a55",
];
const woods = ["#6f5a44", "#83684c", "#5a5148"];
const doors = ["#3f5a4c", "#4b5862", "#6d4632", "#7c2f2a", "#33404d"];
const frameTones = ["#f1efe8", "#f1efe8", "#e9e6dc", "#4a4f52", "#6b4c36"];
const steel = "#70787a";

// A triangular prism of one metre in every direction, with its ridge along x.
const prism = (() => {
	const geometry = new T.BufferGeometry();
	const h = 0.5;
	const faces: [number, number, number][][] = [
		[
			[h, 0, h],
			[h, 0, -h],
			[h, 1, 0],
		],
		[
			[-h, 0, -h],
			[-h, 0, h],
			[-h, 1, 0],
		],
		[
			[-h, 0, h],
			[h, 0, h],
			[h, 1, 0],
			[-h, 1, 0],
		],
		[
			[h, 0, -h],
			[-h, 0, -h],
			[-h, 1, 0],
			[h, 1, 0],
		],
	];
	const position: number[] = [],
		index: number[] = [];
	for (const corners of faces) {
		const first = position.length / 3;
		position.push(...corners.flat());
		for (let i = 2; i < corners.length; i++)
			index.push(first, first + i - 1, first + i);
	}
	geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	return keepShared(geometry);
})();
export function gable(
	parent: T.Object3D,
	material: Paint,
	[x, y, z]: [number, number, number],
	[width, height, depth]: [number, number, number],
) {
	const m = mesh(parent, prism, material, x, y, z);
	m.scale.set(width, height, depth);
	return m;
}

// The front and the inner faces of a window frame with its bars. Nobody sees
// the rest, so it is left out.
const frames = new Map<string, T.BufferGeometry>();
function frame(width: number, height: number, sashes: number, bar: boolean) {
	const key = [width.toFixed(2), height.toFixed(2), sashes, bar].join("/");
	let geometry = frames.get(key);
	if (geometry) return geometry;
	const position: number[] = [],
		normal: number[] = [],
		index: number[] = [];
	const deep = 0.055,
		wide = 0.075;
	const quad = (
		corners: [number, number, number][],
		n: [number, number, number],
	) => {
		const first = position.length / 3;
		for (const corner of corners) {
			position.push(...corner);
			normal.push(...n);
		}
		index.push(first, first + 1, first + 2, first, first + 2, first + 3);
	};
	// A raised strip with the sides that face the panes.
	const strip = (x0: number, y0: number, x1: number, y1: number) => {
		quad(
			[
				[x0, y0, deep],
				[x1, y0, deep],
				[x1, y1, deep],
				[x0, y1, deep],
			],
			[0, 0, 1],
		);
		quad(
			[
				[x1, y0, deep],
				[x1, y0, 0],
				[x1, y1, 0],
				[x1, y1, deep],
			],
			[1, 0, 0],
		);
		quad(
			[
				[x0, y0, 0],
				[x0, y0, deep],
				[x0, y1, deep],
				[x0, y1, 0],
			],
			[-1, 0, 0],
		);
		quad(
			[
				[x0, y1, deep],
				[x1, y1, deep],
				[x1, y1, 0],
				[x0, y1, 0],
			],
			[0, 1, 0],
		);
	};
	const w = width / 2,
		h = height / 2;
	strip(-w, -h, -w + wide, h);
	strip(w - wide, -h, w, h);
	strip(-w, -h, w, -h + wide);
	strip(-w, h - wide, w, h);
	for (let i = 1; i < sashes; i++) {
		const x = -w + (width * i) / sashes;
		strip(x - wide * 0.55, -h, x + wide * 0.55, h);
	}
	if (bar) strip(-w, h * 0.42, w, h * 0.42 + wide * 0.6);
	geometry = keepShared(new T.BufferGeometry());
	geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
	geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
	geometry.setIndex(index);
	frames.set(key, geometry);
	return geometry;
}

interface WindowStyle {
	frame: Paint;
	sashes: number;
	bar: boolean;
	sill?: Paint;
	shutters?: Paint;
	surround?: Paint;
}
const roomsAbove: Room[] = [
	"net",
	"drapes",
	"blind",
	"shutter",
	"dark",
	"lamp",
	"closed",
	"net",
];
const roomsBelow: Room[] = [
	"net",
	"flowers",
	"drapes",
	"lamp",
	"flowers",
	"blind",
	"dark",
];

// Put a window on a wall that faces +z, with its centre at x and y.
export function opening(
	wall: T.Object3D,
	random: Random,
	at: { x: number; y: number; z: number },
	width: number,
	height: number,
	room: Room,
	style: WindowStyle,
) {
	const { x, y, z } = at;
	if (style.surround)
		box(wall, style.surround, x, y, z, width + 0.3, height + 0.3, 0.05);
	const view = mesh(
		wall,
		pane(room, random() < 0.5),
		glass(),
		x,
		y,
		z + (style.surround ? 0.032 : 0.012),
	);
	view.scale.set(width, height, 1);
	view.castShadow = false;
	const outline = mesh(
		wall,
		frame(width, height, style.sashes, style.bar),
		style.frame,
		x,
		y,
		view.position.z + 0.004,
	);
	outline.castShadow = false;
	if (style.sill)
		box(
			wall,
			style.sill,
			x,
			y - height / 2 - 0.045,
			z + 0.09,
			width + 0.22,
			0.05,
			0.2,
		);
	if (style.shutters)
		for (const side of [-1, 1])
			box(
				wall,
				style.shutters,
				x + side * (width * 0.75 + 0.05),
				y,
				z + 0.035,
				width / 2,
				height + 0.04,
				0.05,
			);
}

interface Plan {
	random: Random;
	width: number;
	depth: number;
	storeys: number;
	eaves: number;
	pitch: number;
	wall: T.Material;
	upper: T.Material;
	tile: string;
	trim: string;
	style: WindowStyle;
}

function survey(random: Random): Plan {
	const storeys = random() < 0.72 ? 2 : 1;
	const wall =
		random() < 0.16
			? brick(pick(random, ["#a9705a", "#9c6552", "#b98d74"]))
			: plaster(pick(random, facades));
	const upper =
		storeys === 2 && random() < 0.2 ? timber(pick(random, woods)) : wall;
	const tone = pick(random, frameTones);
	const dark = tone !== "#f1efe8" && tone !== "#e9e6dc";
	return {
		random,
		width: between(random, 8.2, 10),
		depth: between(random, 7.2, 9),
		storeys,
		eaves: storeys === 2 ? between(random, 5.35, 5.8) : 3.1,
		pitch:
			storeys === 2 ? between(random, 0.46, 0.68) : between(random, 0.72, 0.86),
		wall,
		upper,
		tile: pick(random, tiles),
		trim: pick(random, ["#e7e4da", "#55493d", "#6a7072"]),
		style: {
			frame: tone,
			sashes: 2,
			bar: !dark && random() < 0.4,
			sill: random() < 0.5 ? "#c4c1b8" : "#8d8f8c",
			shutters:
				!dark && upper === wall && random() < 0.5
					? timber(pick(random, ["#5d7263", "#6c7c86", "#80533d", "#4f5f58"]))
					: undefined,
			surround: random() < 0.35 ? "#edeae1" : undefined,
		},
	};
}

function roof(g: T.Group, plan: Plan) {
	const { width, depth, eaves, pitch, tile, trim, random } = plan;
	const rise = (Math.tan(pitch) * depth) / 2;
	const over = 0.42,
		verge = 0.34;
	const slope = depth / 2 / Math.cos(pitch) + over;
	const thick = 0.14;
	for (const side of [-1, 1]) {
		const plane = group(g, 0, eaves + rise, 0);
		plane.rotation.x = side * pitch;
		// Measured from the ridge down the slope.
		const z = (side * slope) / 2;
		box(
			plane,
			roofTiles(tile),
			0,
			thick / 2,
			z,
			width + 2 * verge,
			thick,
			slope,
		);
		for (const end of [-1, 1])
			box(
				plane,
				trim,
				end * (width / 2 + verge + 0.015),
				-0.01,
				z,
				0.05,
				0.22,
				slope + 0.02,
			);
		const gutter = cylinder(
			plane,
			steel,
			0,
			0.02,
			side * (slope + 0.05),
			0.07,
			width + 2 * verge + 0.06,
			8,
		);
		gutter.rotation.z = Math.PI / 2;
		if (random() < (side > 0 ? 0.42 : 0.2)) {
			const columns = 3 + Math.floor(random() * 3),
				start = between(random, -1.2, 1.2) - (columns - 1) * 0.55;
			for (let i = 0; i < columns; i++)
				for (const row of [0, 1]) {
					const down = side * (slope * 0.28 + row * 1.72);
					box(
						plane,
						"#8b9296",
						start + i * 1.1,
						thick + 0.05,
						down,
						1.07,
						0.04,
						1.69,
					);
					box(
						plane,
						"#17202c",
						start + i * 1.1,
						thick + 0.066,
						down,
						1.02,
						0.02,
						1.63,
					);
				}
		} else if (random() < 0.6)
			for (const x of [-0.24, 0.27]) {
				const light = group(plane, x * width, thick, side * slope * 0.52);
				box(light, "#4c5154", 0, 0.03, 0, 0.86, 0.09, 1.26);
				const view = mesh(light, pane("roof"), glass(), 0, 0.08, 0);
				view.rotation.x = -Math.PI / 2;
				view.scale.set(0.7, 1.08, 1);
				view.castShadow = false;
			}
	}
	const cap = cylinder(
		g,
		roofTiles(tile),
		0,
		eaves + rise + 0.1,
		0,
		0.13,
		width + 2 * verge,
		8,
	);
	cap.rotation.z = Math.PI / 2;
	// Verticals from the gutter to the ground.
	const foot = depth / 2 + 0.09;
	for (const [x, z] of [
		[width / 2 - 0.2, foot],
		[-width / 2 + 0.2, -foot],
	]) {
		const top = eaves - Math.tan(pitch) * over + 0.02;
		cylinder(g, steel, x, top / 2, z, 0.045, top, 8);
		rod(
			g,
			steel,
			vec(x, top - 0.02, z),
			vec(x, top + 0.12, z + Math.sign(z) * (over - 0.08)),
			0.045,
			8,
		);
	}
	const stack = group(
		g,
		between(random, -0.3, 0.3) * width,
		eaves + rise - 0.5,
		-0.12 * depth,
	);
	box(stack, brick("#94604c"), 0, 0.75, 0, 0.62, 1.7, 0.62);
	box(stack, "#5b5c5a", 0, 1.63, 0, 0.74, 0.1, 0.74);
	for (const x of [-0.14, 0.14])
		cylinder(stack, "#8f4f3a", x, 1.78, 0, 0.09, 0.26, 8);
	return rise;
}

function entrance(front: T.Group, plan: Plan, x: number, z: number) {
	const { random } = plan;
	const colour = pick(random, doors);
	box(front, "#e6e3da", x, 1.33, z, 1.32, 2.3, 0.05);
	box(front, colour, x, 1.29, z + 0.04, 1.08, 2.14, 0.05);
	const view = mesh(front, pane("door"), glass(), x + 0.24, 1.42, z + 0.072);
	view.scale.set(0.28, 1.5, 1);
	view.castShadow = false;
	box(front, "#c9ccce", x - 0.38, 1.28, z + 0.1, 0.03, 0.5, 0.05);
	box(front, concrete(), x, 0.1, z + 0.55, 1.9, 0.2, 1.1);
	if (random() < 0.5) {
		box(front, "#54595b", x, 2.62, z + 0.62, 2.1, 0.09, 1.25);
		for (const side of [-1, 1])
			rod(
				front,
				"#54595b",
				vec(x + side * 0.9, 2.6, z + 1.05),
				vec(x + side * 0.9, 2.15, z + 0.04),
				0.025,
				6,
			);
	} else {
		const porch = group(front, x, 2.58, z + 0.6);
		gable(porch, roofTiles(plan.tile), [0, 0, 0], [1.3, 0.55, 2]).rotation.y =
			Math.PI / 2;
		for (const side of [-1, 1])
			box(porch, timber("#6f5a44"), side * 0.86, -1.2, 0.48, 0.1, 2.4, 0.1);
	}
	box(front, "#e8dcb4", x + 0.88, 2.05, z + 0.08, 0.14, 0.24, 0.12);
}

function balcony(front: T.Group, plan: Plan, x: number, y: number, z: number) {
	const wide = 2.9,
		deep = 1.25;
	box(front, concrete("#b9b7ae"), x, y - 0.09, z + deep / 2, wide, 0.18, deep);
	const rail = pick(plan.random, ["#565c5f", "#e4e2da"]);
	const bar = (px: number, pz: number, w: number, l: number, h: number) =>
		box(front, rail, px, y + h, z + pz, w, 0.045, l);
	bar(x, deep - 0.05, wide, 0.05, 1);
	bar(x, deep - 0.05, wide, 0.03, 0.12);
	for (const side of [-1, 1]) {
		bar(x + side * (wide / 2 - 0.03), deep / 2, 0.05, deep, 1);
		bar(x + side * (wide / 2 - 0.03), deep / 2, 0.03, deep, 0.12);
	}
	for (let i = 0; i <= 20; i++)
		box(
			front,
			rail,
			x + (i / 20 - 0.5) * (wide - 0.06),
			y + 0.55,
			z + deep - 0.05,
			0.022,
			0.9,
			0.022,
		);
}

function dormer(g: T.Group, plan: Plan, x: number) {
	const { depth, eaves, pitch, tile, style, random } = plan;
	const face = depth / 2 - 0.75;
	const y = eaves + (depth / 2 - face) * Math.tan(pitch);
	const high = 1.45,
		wide = 1.75,
		deep = high / Math.tan(pitch) + 0.5;
	const d = group(g, x, y, face);
	box(d, plan.upper, 0, high / 2, -deep / 2, wide, high, deep);
	gable(
		d,
		plan.upper,
		[0, high, -deep / 2 - 0.3],
		[deep + 0.6, 0.6, wide],
	).rotation.y = Math.PI / 2;
	for (const side of [-1, 1]) {
		const wing = group(d, 0, high + 0.62, -deep / 2 - 0.2);
		wing.rotation.z = -side * 0.6;
		box(wing, roofTiles(tile), side * 0.58, 0.05, 0, 1.24, 0.09, deep + 1);
	}
	opening(
		d,
		random,
		{ x: 0, y: 0.78, z: 0 },
		1.15,
		1.1,
		pick(random, roomsAbove),
		{
			...style,
			shutters: undefined,
			surround: undefined,
		},
	);
}

function facade(wall: T.Group, plan: Plan, z: number, span: number) {
	const { random, storeys, style, upper } = plan;
	const columns = span > 8.8 ? 3 : 2;
	for (let row = 0; row < storeys; row++)
		for (let i = 0; i < columns; i++) {
			if (random() < 0.16) continue;
			const x = ((i + 0.5) / columns - 0.5) * span * 0.94;
			opening(
				wall,
				random,
				{
					x,
					y: 1.72 + 2.7 * row,
					z: z + (row && upper !== plan.wall ? 0.05 : 0),
				},
				between(random, 1, 1.35),
				1.3,
				pick(random, row ? roomsAbove : roomsBelow),
				{ ...style, shutters: undefined },
			);
		}
}

function front(wall: T.Group, plan: Plan, z: number) {
	const { random, width, storeys, style, upper } = plan;
	const door = pick(random, [-1, 0, 1]);
	const column = width * 0.31;
	for (const i of [-1, 0, 1]) {
		const x = i * column;
		if (i === door) entrance(wall, plan, x, z);
		else if (random() < 0.26) {
			// A pair of glass doors to the garden.
			opening(wall, random, { x, y: 1.32, z }, 1.9, 2.2, "tall", {
				...style,
				bar: false,
				shutters: undefined,
			});
		} else
			opening(
				wall,
				random,
				{ x, y: 1.72, z },
				style.shutters ? 1.15 : between(random, 1.2, 1.7),
				1.4,
				pick(random, roomsBelow),
				style,
			);
	}
	if (storeys < 2) return;
	const out = upper === plan.wall ? 0 : 0.05;
	const terrace = random() < 0.3 && door !== 0;
	for (const i of [-1, 0, 1]) {
		const x = i * column;
		if (terrace && i === 0) {
			opening(wall, random, { x, y: 4.1, z: z + out }, 1.7, 2.1, "tall", {
				...style,
				bar: false,
				shutters: undefined,
				sill: undefined,
			});
			balcony(wall, plan, x, 3, z);
		} else
			opening(
				wall,
				random,
				{ x, y: 4.42, z: z + out },
				1.15,
				1.35,
				pick(random, roomsAbove),
				style,
			);
	}
}

// The front looks along +z before the rotation.
export function house(
	parent: T.Object3D,
	x: number,
	z: number,
	rotation: number,
) {
	const random = randomSource(
		Math.imul(Math.round(x * 10) + 811, 7919) ^ (Math.round(z * 10) + 77),
	);
	random();
	const plan = survey(random);
	const { width, depth, eaves, storeys, wall, upper } = plan;
	const g = group(parent, x, 0, z);
	g.rotation.y = rotation;
	box(g, wall, 0, eaves / 2, 0, width, eaves, depth);
	box(g, concrete("#98958c"), 0, 0.22, 0, width + 0.08, 0.44, depth + 0.08);
	if (upper !== wall)
		box(
			g,
			upper,
			0,
			(2.95 + eaves) / 2,
			0,
			width + 0.1,
			eaves - 2.95,
			depth + 0.1,
		);
	const rise = roof(g, plan);
	gable(g, upper, [0, eaves - 0.01, 0], [width, rise, depth]);
	const faces = [
		{ turn: 0, out: depth / 2 },
		{ turn: Math.PI / 2, out: width / 2 },
		{ turn: -Math.PI / 2, out: width / 2 },
	];
	for (const [i, { turn, out }] of faces.entries()) {
		const side = group(g);
		side.rotation.y = turn;
		if (!i) front(side, plan, out);
		else {
			facade(side, plan, out, depth);
			// A window or a vent below the ridge.
			if (rise > 2)
				opening(
					side,
					random,
					{ x: 0, y: eaves + rise * 0.36, z: out },
					1,
					1.05,
					pick(random, roomsAbove),
					{ ...plan.style, shutters: undefined, surround: undefined },
				);
		}
	}
	if (storeys === 1)
		for (const side of random() < 0.6 ? [-1, 1] : [0])
			dormer(g, plan, side * width * 0.24);
	shade(g, 0, 0, width, depth, { y: 0.012, spread: 1.1 });
	return { width, depth, group: g };
}

// A flat-roofed garage with its door towards +z.
export function garage(
	parent: T.Object3D,
	x: number,
	z: number,
	rotation: number,
	tint: string,
) {
	const g = group(parent, x, 0, z);
	g.rotation.y = rotation;
	box(g, plaster(tint), 0, 1.28, 0, 3.1, 2.56, 5.6);
	box(g, "#5c6163", 0, 2.6, 0, 3.26, 0.16, 5.76);
	box(g, "#4f5557", 0, 1.1, 2.79, 2.5, 2.2, 0.06);
	for (let i = 0; i < 9; i++)
		box(g, "#d9dad5", 0, 0.125 + 0.242 * i, 2.83, 2.38, 0.226, 0.04);
	shade(g, 0, 0, 3.1, 5.6, { y: 0.012, spread: 0.8 });
	return g;
}
