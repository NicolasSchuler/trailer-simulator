import {
	type Group,
	type Material,
	type MeshStandardMaterial,
	type Object3D,
	PlaneGeometry,
} from "three";
import { finishes } from "./finishes.ts";
import type { Lamps } from "./lights.ts";
import { extruded, moulded, type Spot, spread } from "./panels.ts";
import { box, cylinder, group, mesh, rod, vec } from "./shapes.ts";
import { slab, triangle } from "./trailer-chassis.ts";
import type { WheelPlan } from "./wheels.ts";
import { wheelGeometry } from "./wheels.ts";

// Trucks and buses for the open road. They are built from few polygons and
// become one mesh each, see traffic-vehicles.ts.
export interface Workshop {
	g: Group;
	paint: MeshStandardMaterial;
	lights: Lamps;
}
interface Size {
	front: number;
	back: number;
	width: number;
	height: number;
}
const {
	aluminium,
	amber,
	chrome,
	coarse,
	dark,
	frosted,
	gloss,
	iron,
	plastic,
	red,
	reflector,
	white,
	yellow,
	zinc,
} = finishes;

const tyre = 0.5;
const wheels = (axles: [x: number, z: number][]): WheelPlan => ({
	geometry: wheelGeometry("lorry", tyre, 0.32, "far"),
	radius: tyre,
	places: axles.flatMap(([x, z]): [number, number][] => [
		[-x, z],
		[x, z],
	]),
});

// ---------------------------------------------------------- Shared parts ---

// Points of a wheel opening in the lower edge of a body, from back to front.
const opening = (z: number, radius: number, floor: number): Spot[] => {
	const reach = Math.acos((floor - tyre) / radius);
	return spread(reach, -reach, 7).map((a) => [
		z + radius * Math.sin(a),
		tyre + radius * Math.cos(a),
	]);
};
// Dark lining of a wheel opening on one side.
function lining(g: Object3D, x: number, z: number, floor: number) {
	const ring = [
		...opening(-z, 0.63, floor),
		...opening(-z, 0.56, floor).reverse(),
	];
	const geometry = extruded(ring, -0.17, 0.17, true).rotateY(Math.PI / 2);
	mesh(g, geometry, plastic, x, 0, 0);
}

const lenses: Record<keyof Lamps, Material> = {
	front: frosted,
	position: frosted,
	reverse: frosted,
	plate: frosted,
	left: amber,
	right: amber,
	side: amber,
	tail: red,
	brake: red,
	fog: red,
};
type Place = [x: number, y: number, z: number];
type Area = [w: number, h: number];
// A lens with its light on top. It faces back unless turned.
function lamp(
	{ g, lights }: Workshop,
	name: keyof Lamps,
	[x, y, z]: Place,
	[w, h]: Area,
	turn = 0,
) {
	const unit = group(g, x, y, z);
	unit.rotation.y = turn;
	const lens = new PlaneGeometry(w, h);
	mesh(unit, lens, lenses[name], 0, 0, 0.01);
	mesh(unit, lens, lights[name], 0, 0, 0.012);
}
const ahead = Math.PI;
const indicator = (side: number) => (side < 0 ? "left" : "right");
// The same lamp on both sides of the vehicle.
function twins(
	work: Workshop,
	name: keyof Lamps,
	[x, y, z]: Place,
	area: Area,
	turn = 0,
) {
	for (const s of [-1, 1]) lamp(work, name, [s * x, y, z], area, turn);
}
// Lamps next to each other, from the outside inwards. The one rear fog lamp
// is on the left.
function rearLamps(work: Workshop, x: number, y: number, z: number) {
	for (const s of [-1, 1]) {
		box(work.g, plastic, s * x, y, z - 0.03, 0.62, 0.17, 0.06);
		const last = s < 0 ? "fog" : "reverse";
		const row = [indicator(s), "tail", "brake", last] as const;
		for (const [i, name] of row.entries())
			lamp(work, name, [s * (x + 0.15 * (1.5 - i)), y, z], [0.14, 0.13]);
	}
}
// Markers along the sides, and one that repeats the indicator.
function sideLamps(
	work: Workshop,
	x: number,
	y: number,
	at: number[],
	repeater?: Place,
) {
	for (const s of [-1, 1]) {
		const aside = (s * Math.PI) / 2;
		for (const z of at) lamp(work, "side", [s * x, y, z], [0.1, 0.05], aside);
		if (!repeater) continue;
		const [out, up, z] = repeater;
		lamp(work, indicator(s), [s * out, up, z], [0.13, 0.06], aside);
	}
}
const plate = (g: Object3D, y: number, z: number) =>
	box(g, white, 0, y, z, 0.52, 0.11, 0.014);
function rearPlate(work: Workshop, y: number, z: number) {
	plate(work.g, y, z);
	box(work.g, plastic, 0, y + 0.072, z + 0.004, 0.3, 0.024, 0.024);
	lamp(work, "plate", [0, y + 0.07, z + 0.008], [0.24, 0.014]);
}
function mirror(g: Object3D, x: number, y: number, z: number) {
	box(g, plastic, x, y, z, 0.17, 0.6, 0.13);
	box(g, chrome, x, y, z + 0.066, 0.13, 0.52, 0.01);
}

// ----------------------------------------------------------------- Truck ---

export function truck(work: Workshop, size: Size): WheelPlan {
	const steered = -3.7;
	cab(work, size, steered);
	tractorFrame(work.g);
	const axles = [5.75, 7.06, 8.37];
	const wall = size.back - 13.62;
	loadSpace(work, size, wall);
	runningGear(work, size, wall, axles);
	return wheels([
		[1.03, steered],
		[1.0, 0],
		...axles.map((z): [number, number] => [1.03, z]),
	]);
}

// A cab above its engine, with a deflector as high as the trailer.
function cab(work: Workshop, { front, width, height }: Size, steered: number) {
	const { g, paint } = work;
	const nose = -front,
		rear = nose + 2.26,
		w = width - 0.05,
		floor = 0.98;
	const shell: Spot[] = [
		[nose + 0.05, floor],
		[nose + 0.03, 1.62],
		[nose + 0.12, 1.75],
		[nose + 0.3, 2.86],
		[nose + 0.5, 3.12],
		[nose + 0.95, 3.32],
		[rear, 3.36],
		[rear, floor],
		...opening(steered, 0.57, floor),
	];
	mesh(g, moulded(shell, w, 0.06, 2), paint, 0, 0, 0);
	const deflector: Spot[] = [
		[nose + 0.72, 3.2],
		[nose + 1.15, 3.62],
		[nose + 1.7, height - 0.1],
		[rear + 0.06, height - 0.04],
		[rear + 0.06, 3.2],
	];
	mesh(g, moulded(deflector, w - 0.12, 0.08, 2), paint, 0, 0, 0);
	const bumper: Spot[] = [
		[nose + 0.14, 0.34],
		[nose, 0.42],
		[nose, 0.94],
		[nose + 0.06, 1.0],
		[nose + 0.8, 1.0],
		[nose + 0.72, 0.34],
	];
	mesh(g, moulded(bumper, width - 0.02, 0.05, 2), white, 0, 0, 0);
	box(g, dark, 0, 0.8, nose + 1.4, w - 0.72, 0.5, 1.7);
	// The windscreen lies on the slope of the front.
	const screen = slab(g, gloss, 0, 2.34, nose + 0.208, w - 0.2, 0.98, 0.03);
	screen.rotation.x = Math.atan2(0.18, 1.11);
	box(g, plastic, 0, 2.98, nose + 0.28, w - 0.12, 0.09, 0.34);
	// Grille and lower intake
	box(g, gloss, 0, 1.36, nose + 0.03, 1.7, 0.44, 0.02);
	for (const y of [1.24, 1.36, 1.48])
		box(g, plastic, 0, y, nose + 0.02, 1.62, 0.045, 0.03);
	box(g, gloss, 0, 0.62, nose + 0.002, 1.3, 0.26, 0.014);
	plate(g, 0.45, nose - 0.002);
	for (const s of [-1, 1]) {
		const x = (s * w) / 2;
		box(g, gloss, x, 2.24, nose + 0.92, 0.016, 0.72, 0.95);
		box(g, plastic, x, 1.7, nose + 1.2, 0.02, 0.06, 0.22);
		for (const z of [nose + 0.4, nose + 1.45])
			box(g, dark, x, 1.95, z, 0.01, 1.62, 0.014);
		const at = nose + 0.22;
		rod(
			g,
			plastic,
			vec(x, 2.75, at + 0.1),
			vec(x + s * 0.12, 2.72, at),
			0.02,
			4,
		);
		mirror(g, x + s * 0.075, 2.42, at - 0.02);
		lining(g, s * (w / 2 - 0.166), steered, floor);
		lamp(work, "front", [s * 0.95, 0.76, nose + 0.006], [0.36, 0.13], ahead);
		const signal: Place = [s * 1.14, 0.62, nose + 0.006];
		lamp(work, indicator(s), signal, [0.12, 0.09], ahead);
	}
	twins(work, "position", [0.9, 0.62, nose + 0.006], [0.26, 0.05], ahead);
	// The outline of a wide vehicle is marked at the top as well.
	twins(work, "position", [1.1, 2.98, nose + 0.118], [0.12, 0.05], ahead);
	sideLamps(work, 0, 0, [], [w / 2, 1.46, nose + 0.24]);
}

// Ladder frame, tanks, mudguards and the coupling plate behind the cab.
function tractorFrame(g: Object3D) {
	box(g, dark, 0, 1.06, 0.1, 0.95, 0.09, 1.1);
	for (const s of [-1, 1]) {
		box(g, iron, s * 0.42, 0.86, -1.35, 0.09, 0.26, 5.3);
		slab(g, zinc, s * 0.98, 0.62, -1.9, 0.52, 0.56, 1.5, 0.08);
		box(g, plastic, s * 0.97, 1.05, 0, 0.6, 0.04, 1.16);
		box(g, plastic, s * 0.97, 0.79, 0.6, 0.6, 0.5, 0.03);
	}
}

const floor = 1.16;
// A box with curtains between the roof rail and the floor.
function loadSpace(
	{ g, paint }: Workshop,
	{ width, height, back }: Size,
	wall: number,
) {
	const length = back - wall,
		middle = (wall + back) / 2,
		tall = height - floor,
		centre = (floor + height) / 2;
	slab(g, white, 0, centre, middle, width - 0.05, tall, length - 0.02, 0.03);
	for (const s of [-1, 1]) {
		const x = s * (width / 2 - 0.01);
		const sag = spread(0, 1, 4).map(
			(t): Spot => [
				s * (width / 2 - 0.006 - 0.012 * Math.sin(Math.PI * t)),
				floor + 0.07 + t * (tall - 0.21),
			],
		);
		const curtain = s < 0 ? sag : sag.reverse();
		mesh(g, extruded(curtain, wall + 0.12, back - 0.12), paint, 0, 0, 0);
		for (const [y, h] of [
			[height - 0.08, 0.12],
			[floor + 0.02, 0.1],
		])
			box(g, aluminium, x, y, middle, 0.02, h, length - 0.04);
		// Reflective tape and buckles below the curtain
		box(g, yellow, x + s * 0.004, floor + 0.02, middle, 0.018, 0.045, 13.1);
		for (const z of spread(wall + 0.6, back - 0.6, 7))
			box(g, dark, x + s * 0.003, floor + 0.15, z, 0.018, 0.2, 0.035);
		// Rear doors with their lock rods, outlined in red
		box(g, white, s * 0.61, centre, back - 0.02, 1.17, tall - 0.16, 0.03);
		for (const at of [0.2, 0.72])
			cylinder(
				g,
				aluminium,
				s * at,
				centre,
				back - 0.004,
				0.016,
				tall - 0.2,
				4,
			);
		box(g, reflector, s * 1.2, centre, back - 0.005, 0.05, tall - 0.24, 0.01);
	}
	for (const y of [height - 0.09, floor + 0.04])
		box(g, reflector, 0, y, back - 0.005, width - 0.2, 0.05, 0.01);
}
function runningGear(
	work: Workshop,
	{ width, height, back }: Size,
	wall: number,
	axles: number[],
) {
	const { g } = work;
	for (const s of [-1, 1]) {
		box(g, iron, s * 0.45, 0.98, (wall + back) / 2 + 0.6, 0.1, 0.3, 12.2);
		// Landing leg, and a guard rail between it and the wheels
		box(g, iron, s * 0.75, 0.72, 1.35, 0.12, 0.86, 0.12);
		for (const y of [0.52, 0.84])
			box(g, aluminium, s * 1.2, y, 3.0, 0.03, 0.12, 3.6);
		for (const z of [1.5, 3, 4.5])
			box(g, iron, s * 1.17, 0.82, z, 0.04, 0.7, 0.06);
		// One long mudguard over the three wheels, and a flap behind
		box(g, plastic, s * 1.03, 1.06, axles[1], 0.42, 0.03, 3.5);
		box(g, plastic, s * 1.03, 0.62, axles[2] + 0.64, 0.4, 0.62, 0.03);
	}
	sideLamps(work, width / 2 - 0.01, floor - 0.06, [1.2, 4.7, back - 0.8]);
	// This beam keeps cars from running under the trailer.
	box(g, iron, 0, 0.62, back - 0.12, width - 0.16, 0.14, 0.1);
	box(g, plastic, 0, 0.98, back - 0.08, width - 0.1, 0.2, 0.05);
	rearLamps(work, 0.92, 0.98, back - 0.024);
	rearPlate(work, 0.98, back - 0.05);
	twins(work, "tail", [1.12, height - 0.2, back - 0.008], [0.12, 0.05]);
	for (const s of [-1, 1]) triangle(g, s * 0.92, 1.3, back - 0.002);
}

// ------------------------------------------------------------------- Bus ---

export function bus(work: Workshop, size: Size): WheelPlan {
	const { front, back } = size;
	const steered = -5.95;
	coach(work, size, [steered, 0]);
	const sill = 0.36,
		half = size.width / 2 - 0.02;
	for (const s of [-1, 1]) {
		// Plastic skirts between the wheels
		for (const [from, to] of [
			[0.3 - front, steered - 0.64],
			[steered + 0.64, -0.64],
			[0.64, back - 0.25],
		])
			box(
				work.g,
				coarse,
				s * half,
				sill + 0.05,
				(from + to) / 2,
				0.03,
				0.14,
				to - from,
			);
		for (const z of [steered, 0]) lining(work.g, s * (half - 0.16), z, sill);
	}
	busFront(work, size);
	busSides(work, size);
	busRear(work, size);
	return wheels([
		[1.05, steered],
		[1.05, 0],
	]);
}

function coach(
	{ g, paint }: Workshop,
	{ front, back, width, height }: Size,
	axles: number[],
) {
	const nose = -front,
		sill = 0.36;
	const shell: Spot[] = [
		[nose + 0.09, sill],
		[nose + 0.02, 0.55],
		[nose + 0.02, 1.08],
		[nose + 0.1, 1.9],
		[nose + 0.3, 2.86],
		[nose + 0.52, height - 0.19],
		[nose + 0.95, height - 0.13],
		[back - 0.4, height - 0.13],
		[back - 0.1, height - 0.3],
		[back - 0.02, 2.2],
		[back - 0.02, 0.55],
		[back - 0.12, sill],
		...axles.toReversed().flatMap((z) => opening(z, 0.53, sill)),
	];
	mesh(g, moulded(shell, width - 0.03, 0.09, 3), paint, 0, 0, 0);
	// Air conditioning on the roof
	slab(g, white, 0, height - 0.09, -4.2, 1.7, 0.18, 2.6, 0.05);
	slab(g, white, 0, height - 0.1, 0.9, 1.6, 0.14, 1.7, 0.05);
}

function busFront(work: Workshop, { front, width }: Size) {
	const { g } = work;
	const nose = -front;
	const lean = Math.atan2(0.2, 1.78);
	const screen = slab(
		g,
		gloss,
		0,
		1.9,
		nose + 0.115,
		width - 0.27,
		1.62,
		0.04,
		0.02,
	);
	screen.rotation.x = lean;
	box(g, plastic, 0, 0.62, nose + 0.03, 1.4, 0.24, 0.05);
	plate(g, 0.44, nose + 0.02);
	// Destination display
	const display = group(g, 0, 2.62, nose + 0.187);
	display.rotation.x = lean;
	for (const [x, wide] of [
		[-0.62, 0.22],
		[-0.18, 0.4],
		[0.3, 0.36],
		[0.66, 0.2],
	])
		box(display, yellow, x, 0, 0, wide, 0.13, 0.02);
	for (const s of [-1, 1]) {
		// The mirrors reach forward from the roof.
		rod(
			g,
			plastic,
			vec(s * 1.02, 2.86, nose + 0.34),
			vec(s * 1.13, 2.72, nose + 0.06),
			0.022,
			4,
		);
		mirror(g, s * 1.13, 2.44, nose + 0.09);
		lamp(work, "front", [s * 0.92, 0.74, nose + 0.012], [0.36, 0.15], ahead);
		const signal: Place = [s * 1.13, 0.74, nose + 0.03];
		lamp(work, indicator(s), signal, [0.05, 0.15], ahead);
	}
	twins(work, "position", [0.92, 0.63, nose + 0.014], [0.36, 0.04], ahead);
}
function busSides(work: Workshop, { front, back, width }: Size) {
	const { g } = work;
	const half = width / 2 - 0.021,
		nose = -front;
	const from = nose + 0.62,
		to = back - 0.38;
	for (const s of [-1, 1]) {
		// One band of glass with narrow pillars
		box(g, gloss, s * half, 1.98, (from + to) / 2, 0.022, 1.02, to - from);
		for (const z of spread(nose + 1.9, back - 1.0, 7))
			box(g, plastic, s * (half + 0.002), 1.98, z, 0.022, 1.02, 0.05);
	}
	// They keep clear of both doors.
	sideLamps(work, half, 0.6, [-6.8, -2.6, 1.6], [half, 0.9, -6.8]);
	// Doors on the kerb side
	for (const z of [nose + 0.98, -3.6]) {
		box(g, gloss, half + 0.002, 1.42, z, 0.024, 2.0, 1.24);
		for (const edge of [-0.62, 0, 0.62])
			box(g, plastic, half + 0.004, 1.42, z + edge, 0.026, 2.02, 0.045);
	}
}
function busRear(work: Workshop, { back, width }: Size) {
	const { g } = work;
	slab(g, gloss, 0, 2.1, back - 0.03, width - 0.53, 0.8, 0.05, 0.02);
	box(g, dark, 0, 1.18, back - 0.02, 1.5, 0.58, 0.03);
	for (const y of [0.98, 1.11, 1.24, 1.37])
		box(g, plastic, 0, y, back - 0.012, 1.42, 0.05, 0.03);
	rearLamps(work, 0.9, 0.76, back - 0.014);
	lamp(work, "brake", [0, 2.62, back - 0.056], [0.4, 0.04]);
	rearPlate(work, 0.53, back - 0.012);
}
