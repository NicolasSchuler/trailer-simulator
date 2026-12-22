import * as T from "three";
import { bake } from "./bake.ts";
import { Boards } from "./boards.ts";
import { opening } from "./houses.ts";
import {
	asphalt,
	concrete,
	marking,
	paving,
	plaster,
	timber,
} from "./materials.ts";
import { lampCover } from "./panes.ts";
import { Garden, mown, turf } from "./scenery.ts";
import { shade } from "./shade.ts";
import {
	box,
	cylinder,
	group,
	mesh,
	randomSource,
	rod,
	slab,
	vec,
} from "./shapes.ts";
import { yardCones } from "./yard.ts";

// The training ground of the driving school. The rules in yard.ts decide where
// the cones and the edge of the asphalt are.

// Halfway between the first pair of cones.
const centre = (yardCones[0].x + yardCones[1].x) / 2;
const steel = "#7d868a",
	charcoal = "#33393c",
	chalk = "#e4e1d8";

function school(lot: T.Group) {
	const g = group(lot, -1, 0.1, -26.4);
	const rand = randomSource(77);
	const render = plaster("#d9d6cb"),
		cladding = timber("#8b6747"),
		roof = "#4a5053";
	box(g, render, 0, 2.1, -3, 27, 4.2, 6);
	box(g, roof, 0, 4.34, -3, 27.6, 0.36, 6.6);
	box(g, "#8c9497", 0, 4.55, -3, 27.74, 0.06, 6.72);
	box(g, concrete("#96938a"), 0, 0.2, 0.03, 27.06, 0.4, 0.1);
	// Two garage doors for the school's own cars.
	for (const x of [-10.2, -4.7]) {
		box(g, charcoal, x, 1.89, 0.063, 5, 3.8, 0.12);
		for (let i = 0; i < 10; i++)
			box(g, "#c8cdcc", x, 0.21 + i * 0.363, 0.13, 4.74, 0.345, 0.04);
		for (const column of [-1.62, -0.54, 0.54, 1.62])
			box(g, "#2f3f48", x + column, 2.39, 0.155, 0.95, 0.27, 0.02);
		for (const dx of [-2.57, 2.57]) {
			const post = group(g, x + dx, 0, 0.68);
			cylinder(post, "#dfa02f", 0, 0.5, 0, 0.082, 1, 12);
			for (const y of [0.42, 0.81])
				cylinder(post, charcoal, 0, y, 0, 0.085, 0.168, 12);
		}
	}
	// Offices and the classroom behind a front of upright boards.
	for (let i = 0; i < 91; i++)
		box(g, cladding, i * 0.158 - 1.23, 2.09, 0.09, 0.146, 4.15, 0.12);
	const frame = { frame: "#3f4649", sashes: 2, bar: false };
	const rooms = [
		"net",
		"blind",
		"tall",
		"shop",
		"net",
		"lamp",
		"blind",
		"dark",
	];
	for (const [i, room] of rooms.entries()) {
		const x = i * 1.63 - 0.23;
		if (i === 3)
			opening(g, rand, { x, y: 1.28, z: 0.16 }, 1.5, 2.46, "shop", frame);
		else
			opening(g, rand, { x, y: 1.76, z: 0.16 }, 1.42, 1.6, room as "net", {
				...frame,
				sashes: 1,
				sill: "#4a5053",
			});
	}
	box(g, roof, 5.87, 2.77, 0.57, 14.8, 0.12, 1.56);
	box(g, "#c4562a", 5.87, 2.765, 1.366, 14.8, 0.1, 0.05);
	for (const x of [-1.24, 2.6, 7.44, 12.88])
		box(g, charcoal, x, 1.38, 1.1, 0.09, 2.73, 0.09);
	box(g, "#21313d", 5.87, 3.52, 0.2, 9.2, 1.2, 0.08);
	box(g, "#e79a35", 1.36, 3.52, 0.245, 0.17, 1.14, 0.02);
	new Boards().label(
		g,
		[5.95, 3.52, 0.247],
		[9, 1.1],
		"FAHRSCHULE   AM   BERG",
		"#21313d",
		{ pixels: 120 },
	);
	for (const x of [-11.6, -7.8, 10.6]) {
		const unit = group(g, x, 4.6, -2.8);
		box(unit, "#a9b0b1", 0, 0.385, 0, 1.9, 0.78, 1.4);
		for (let i = 0; i < 6; i++)
			box(unit, charcoal, 0, 0.16 + 0.093 * i, 0.71, 1.68, 0.042, 0.035);
	}
	shade(g, 0, -3, 27, 6, { y: 0.012, spread: 1.2 });
}

// Two floodlights on one mast. Only the pair counts as a lamp at night.
function floodlight(edge: T.Group, side: number, z: number) {
	const mast = group(edge, side * 0.54, 0, z);
	cylinder(mast, steel, 0, 3.8, 0, 0.09, 7.6, 12);
	cylinder(mast, charcoal, 0, 0.61, 0, 0.14, 1.22, 12);
	rod(mast, steel, vec(0, 7.15, 0), vec(-side * 0.91, 7.78, 0), 0.05, 8);
	for (const k of [-1, 1]) {
		const head = group(mast, -side * 0.91, 7.78, k * 0.31);
		head.rotation.z = -side * 0.44;
		box(head, "#53595c", 0, 0, 0, 0.84, 0.12, 0.56);
		box(head, lampCover(), 0, -0.065, 0, 0.74, 0.02, 0.48);
	}
	shade(mast, 0, 0, 0.2, 0.2, { y: turf + 0.01, spread: 0.4 });
	group(mast, -side * 0.91, 7.63, 0).name = "Street lamp";
}

function surroundings(lot: T.Group, garden: Garden) {
	const rand = randomSource(55);
	const x0 = centre;
	for (const side of [-1, 1]) {
		for (let i = 0; i < 23; i++)
			garden.tree(
				x0 + i * 2.7 - 28 + rand(),
				side * (33 + rand() * 6),
				8 + rand() * 9,
				rand() < 0.45 ? "spruce" : rand() < 0.4 ? "pine" : undefined,
			);
		for (let i = 0; i < 9; i++)
			garden.tree(
				x0 + side * (27 + rand() * 8),
				i * 6.4 - 25 + rand() * 3,
				7 + rand() * 7,
			);
		garden.hedge(x0 + side * 22.4, -25, x0 + side * 22.4, 26, 1.5);
		garden.rough(x0 + side * 21.4, 0, 1, 50, 5, 0.2);
		// A crash barrier along the asphalt.
		const edge = group(lot, side * 20.55, 0, 0);
		for (let i = 0; i <= 23; i++)
			box(edge, steel, 0, 0.42, i * 2 - 23, 0.1, 0.84, 0.12);
		for (const [y, out] of [
			[0.52, 0.03],
			[0.62, 0.075],
			[0.72, 0.03],
		])
			box(edge, "#a4acae", -side * (0.06 + out), y, 0, 0.04, 0.1, 46.6);
		for (const z of [-19, 0, 19]) floodlight(edge, side, z);
	}
	garden.rough(x0, 25.4, 42, 2.6, 3, 0.2);
	garden.rough(x0 - 17, -24.4, 7, 1.6, 6, 0.2);
	for (let i = 0; i < 9; i++)
		garden.bush(x0 - 19 + i * 0.9, 27 + rand(), 0.8 + rand());
	// Railings at the far end.
	for (let i = 0; i <= 20; i++) {
		const x = i * 2 - 20;
		box(lot, steel, x, 0.65, 23.53, 0.07, 1.3, 0.07);
		if (i < 20)
			for (const y of [0.44, 1.21])
				box(lot, steel, x + 1, y, 23.53, 2, 0.05, 0.045);
	}
}

function markings(lot: T.Group) {
	const white = marking(chalk),
		yellow = marking("#e6a93c");
	const line = (x: number, z: number, w: number, l: number, paint = white) =>
		slab(lot, paint, x, 0.016, z, w, l);
	for (const side of [-1, 1]) {
		line(side * 19.56, 0, 0.1, 45.13);
		line(0, side * 22.52, 39.17, 0.1);
		// Parking bays along the sides and a dashed corridor in the middle.
		line(side * 14.1, 0, 0.1, 36.1);
		for (let j = -6; j <= 6; j++) line(side * 16.8, 3 * j, 5.413, 0.1);
		for (let i = -7; i <= 7; i++) line(side * 3, i * 2.65, 0.12, 1.42);
	}
	for (const { x, z } of yardCones)
		line((x - centre) * 0.607, z, 2.76, 0.132, yellow);
}

export function yard(parent: T.Object3D) {
	const lot = group(parent, centre, 0, 0);
	const garden = new Garden(parent, 4021);
	// Four pieces of lawn around the asphalt.
	const lawn = mown();
	for (const side of [-1, 1]) {
		slab(lot, lawn, side * 49.2, turf, 0, 58, 156);
		slab(lot, lawn, 0, turf, side * 50.6, 40.4, 54.8);
	}
	slab(lot, asphalt({ worn: 0.55 }), 0, 0.012, 0, 40, 46);
	markings(lot);
	for (const side of [-1, 1]) {
		const stone = concrete("#aeaba1");
		for (let i = 0; i < 23; i++)
			box(lot, stone, side * 20.094, 0.05, i * 2 - 22, 0.189, 0.12, 1.985);
		for (let i = 0; i < 20; i++)
			box(lot, stone, i * 2 - 19, 0.05, side * 23.11, 1.985, 0.12, 0.22);
		for (let i = 0; i < 5; i++) {
			const z = 8 * i - 16;
			slab(lot, "#2b3033", side * 19.17, 0.015, z, 0.4, 0.73);
			for (let n = -5; n <= 5; n++)
				slab(lot, "#5f6567", side * 19.17, 0.02, z + 0.064 * n, 0.37, 0.028);
		}
	}
	const body = new T.CylinderGeometry(0.032, 0.16, 0.61, 20),
		band = new T.CylinderGeometry(0.084, 0.118, 0.15, 20);
	for (const { x, z } of yardCones) {
		const cone = group(lot, x - centre, 0.012, z);
		box(cone, "#242931", 0, 0.034, 0, 0.36, 0.068, 0.36);
		mesh(cone, body, "#ec5313", 0, 0.371, 0);
		mesh(cone, band, "#f1efe4", 0, 0.371, 0);
		shade(cone, 0, 0, 0.34, 0.34, { y: 0.006, spread: 0.18 });
	}
	box(lot, paving("slabs"), 0, 0.045, -24.94, 28, 0.12, 3.8);
	school(lot);
	surroundings(lot, garden);
	garden.grow(parent);
	bake(parent, 200);
}
