import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { type CarType, cars } from "../src/cars.ts";
import { glow, glowGeometry } from "../src/glow.ts";
import { dark, illuminate, lamps } from "../src/lights.ts";
import { carDimensions, trailerProfiles } from "../src/profile.ts";
import { body, standard, type TrailerType } from "../src/rig.ts";
import { trafficSizes } from "../src/road-traffic.ts";
import { mesh } from "../src/shapes.ts";
import { aimMirror, defaultViewSetup } from "../src/view-setup.ts";
import {
	type Face,
	glowOf,
	type Lamp,
	type Lit,
	litModel,
	trafficVehicle,
	vehicles,
} from "./vehicle-models.ts";

const sides = [
	["left", -1],
	["right", 1],
] as const;

test("the correct amber lens is visible from each inspection angle and both mirrors", () => {
	const scene = new T.Scene();
	const rig = vehicles(scene, standard);
	rig.boxTrailer.position.z = standard.overhang + standard.drawbar;
	scene.updateMatrixWorld(true);
	const meshes: T.Mesh[] = [];
	scene.traverse((part) => {
		if (part instanceof T.Mesh) meshes.push(part);
	});

	for (const [key, side] of sides) {
		const point = (x: number, y: number, z: number) =>
			new T.Vector3(side * x, y, z);
		const check = (
			view: string,
			from: T.Vector3,
			to: T.Vector3,
			lamps = rig.carLamps,
		) => {
			const ray = new T.Raycaster(from, to.sub(from).normalize());
			const first = ray.intersectObjects(meshes, false)[0]?.object;
			assert.ok(
				first instanceof T.Mesh && first.material === lamps[key],
				`${key} ${view}`,
			);
		};
		check("front", point(0.73, 0.62, -6), point(0.73, 0.62, -3.55));
		check("rear", point(0.71, 0.88, 2), point(0.71, 0.88, 0.86));
		check("repeater", point(3, 1.05, -2.14), point(1.164, 1.041, -2.14));
		check("mirror", point(1.14, 1.077, -2.02), point(0.914, 0.933, 0.6));
		if (side < 0)
			check("lean", point(1.194, 1.41, -1.074), point(0.914, 0.933, 0.6));
		check(
			"trailer",
			point(0.85, 0.471, 8),
			point(0.85, 0.471, 5.55),
			rig.trailerLamps,
		);
	}
});

// Someone looks at the front (-1) or the back (1) of a vehicle from 6 m away:
// straight, and from 30 degrees to either side.
type End = -1 | 1;
const eyes = (at: number, end: End) =>
	[-30, 0, 30].map((angle) => {
		const a = (angle / 180) * Math.PI;
		return new T.Vector3(6 * Math.sin(a), 1.6, at + end * 6 * Math.cos(a));
	});
function watch(name: string, lit: Lit, lens: Face[], at: number, end: End) {
	assert.ok(lens.length, `${name} is missing`);
	for (const eye of eyes(at, end)) {
		const share = lit.visible(lens, eye);
		assert.ok(
			share > 0.5,
			`${name}: ${share.toFixed(2)} visible from x ${eye.x.toFixed(1)}`,
		);
	}
}
const towards = (lens: Face[], end: End) =>
	lens.filter(({ normal }) => normal.z * end > 0.3);
// The indicators and the other lamps that come in pairs at one end.
function checkPairs(
	name: string,
	lit: Lit,
	at: number,
	end: End,
	...pairs: Lamp[]
) {
	for (const [side, sign] of sides) {
		for (const lamp of [side, ...pairs]) {
			const lens = towards(lit.lens(lamp), end).filter(
				({ centre }) => centre.x * sign > 0.2,
			);
			watch(`${name}: ${lamp} lamp on the ${side}`, lit, lens, at, end);
		}
		assert.ok(
			lit.lens(side).every(({ centre }) => centre.x * sign > 0.2),
			`${name}: ${side} indicator on the wrong side`,
		);
	}
}
// The lenses of all functions can be seen from the same places. So no two of
// them share an area, and a tail lamp cannot pass for a brake lamp.
function checkBack(name: string, lit: Lit, at: number) {
	checkPairs(name, lit, at, 1, "tail", "brake");
	for (const lamp of ["reverse", "plate", "fog"] as const)
		watch(`${name}: ${lamp} lamp`, lit, towards(lit.lens(lamp), 1), at, 1);
	assert.ok(
		lit.lens("fog").every(({ centre }) => centre.x < -0.1),
		`${name}: the rear fog lamp belongs on the driver's side`,
	);
}
function checkMotorVehicle(
	name: string,
	lit: Lit,
	{ front, back }: { front: number; back: number },
) {
	checkBack(name, lit, back);
	checkPairs(name, lit, -front, -1, "front", "position");
	if (name !== "truck") {
		const third = lit.lens("brake").filter(({ centre: { x } }) => x * x < 0.04);
		watch(`${name}: third brake lamp`, lit, third, back, 1);
	}
	for (const [side, sign] of sides) {
		const aside = lit
			.lens(side)
			.filter(({ normal, centre }) => normal.x * sign > 0.8 && centre.z < -1);
		assert.ok(aside.length, `${name}: no ${side} indicator on the side`);
		const eye = new T.Vector3(sign * 6, 1.6, aside[0].centre.z);
		const share = lit.visible(aside, eye);
		assert.ok(share > 0.5, `${name}: ${side} indicator from the side`);
	}
}
// Only trailers have red triangles.
const triangles = ({ triangles, look }: Lit, at: number) =>
	triangles().filter(({ id, centre }) =>
		eyes(at, 1).every((eye) => look(eye, centre) === id),
	).length;
// Light only seems to come from where there is a lamp of that kind, and every
// lamp that glows has a halo of its own.
type Glows = ReturnType<typeof glowOf>;
function checkHalos(name: string, lit: Lit, { halos }: Glows) {
	const p = new T.Vector3();
	for (const lamp of new Set(halos.map((halo) => halo.name))) {
		const own = halos.filter((halo) => halo.name === lamp);
		const lens = lit.lens(lamp);
		for (const { centre } of own) {
			const away = ({ shape }: Face) =>
				shape.closestPointToPoint(centre, p).distanceTo(centre);
			assert.ok(
				Math.min(...lens.map(away)) < 0.02,
				`${name}: ${lamp} halo without a lens at ${centre.y.toFixed(2)} m`,
			);
		}
		for (const { centre } of lens)
			assert.ok(
				own.some((halo) => halo.centre.distanceTo(centre) < 0.36),
				`${name}: ${lamp} lens without a halo at ${centre.y.toFixed(2)} m`,
			);
	}
	assert.ok(halos.length > 16, name);
}
test("two lamps of the same kind just above each other keep separate halos", () => {
	const bank = lamps();
	const g = new T.Group();
	const lens = new T.PlaneGeometry(0.12, 0.05);
	for (const y of [1, 1.08]) mesh(g, lens, bank.brake, 0.5, y, 2);
	// A long lens out of two pieces is one lamp.
	for (const x of [-0.56, -0.44]) mesh(g, lens, bank.brake, x, 1, 2);
	g.add(glow(glowGeometry(g, bank), bank));
	const spots = glowOf(bank, g).halos.map(({ centre: { x, y } }) =>
		[x, y].map((v) => v.toFixed(2)).join(),
	);
	assert.deepEqual([...new Set(spots)].sort(), [
		"-0.50,1.00",
		"0.50,1.00",
		"0.50,1.08",
	]);
});

// Every trailer once and every car at least once.
const rigs: [CarType, TrailerType][] = [
	["estate", "box"],
	["hatch", "utility"],
	["suv", "covered"],
	["van", "caravan"],
	["pickup", "horse"],
	["estate", "boat"],
	["suv", "flatbed"],
	["pickup", "transporter"],
];
test("every lamp of every car and trailer has its own lens, and nothing hides it", () => {
	const checked = new Set<CarType>();
	for (const [car, type] of rigs) {
		const d = { ...trailerProfiles[type].d, ...carDimensions(car) };
		const rig = vehicles(new T.Scene(), d);
		const { carFront: front, carBack, boxFront, boxBack } = body(d);
		if (!checked.has(car)) {
			checked.add(car);
			const lit = litModel(rig.carLamps, rig.tractor, rig.bonnet);
			checkMotorVehicle(car, lit, { front, back: carBack });
			checkHalos(car, lit, glowOf(rig.carLamps, rig.tractor));
			assert.equal(triangles(lit, carBack), 0, `${car} has a triangle`);
			// The light on the road starts at the dipped beams.
			for (const [i, beam] of rig.beams.entries()) {
				assert.ok(beam.x * sides[i][1] > 0.4, `${car} beam`);
				const near = lit
					.lens("front")
					.some(({ centre }) => centre.distanceTo(beam) < 0.06);
				assert.ok(near, `${car} ${sides[i][0]} beam`);
			}
		}
		const lit = litModel(rig.trailerLamps, rig.boxTrailer);
		checkBack(type, lit, boxBack);
		checkHalos(type, lit, glowOf(rig.trailerLamps, rig.boxTrailer));
		assert.equal(triangles(lit, boxBack), 2, `${type} needs two triangles`);
		if (d.width > 1.6)
			for (const [side, sign] of sides)
				watch(
					`${type}: position lamp on the ${side}`,
					lit,
					lit.lens("position").filter(({ centre }) => centre.x * sign > 0),
					-boxFront,
					-1,
				);
		for (const [side, sign] of sides) {
			const markers = lit
				.lens("side")
				.filter(
					({ normal, centre }) => normal.x * sign > 0.9 && centre.x * sign > 0,
				);
			const eye = new T.Vector3(sign * 6, 1.6, 0);
			assert.ok(lit.visible(markers, eye) > 0.5, `${type} ${side} markers`);
			seenInMirrors(type, lit, side, sign);
		}
	}
	assert.equal(checked.size, Object.keys(cars).length);
});
// The lamps at the back face away from the driver. A small lamp at the edge
// repeats the indicator where both mirrors of every car can show it.
function seenInMirrors(
	type: TrailerType,
	lit: Lit,
	side: "left" | "right",
	sign: End,
) {
	const lens = lit.lens(side).filter(({ normal }) => normal.z < -0.9);
	const camera = new T.PerspectiveCamera(29, 768 / 392, 0.08, 260);
	for (const car of Object.keys(cars) as CarType[]) {
		const d = { ...trailerProfiles[type].d, ...carDimensions(car) };
		aimMirror(
			camera,
			sign,
			defaultViewSetup,
			new T.Group(),
			cars[car],
			d.wheelbase,
			false,
		);
		// Move the mirror to where it is as seen from the trailer.
		camera.position.z -= d.overhang + d.drawbar;
		camera.updateMatrixWorld();
		const share = lit.visible(lens, camera.position);
		assert.ok(share > 0.5, `${car}, ${type}: ${side} indicator in the mirror`);
		const { x, y } = lens[0].centre.clone().project(camera);
		assert.ok(Math.abs(x) < 0.95 && Math.abs(y) < 0.95, `${car} ${type}`);
	}
}

test("other traffic has the same lamps, and they follow their switches", () => {
	const kinds = Object.keys(trafficSizes) as (keyof typeof trafficSizes)[];
	for (const kind of kinds) {
		const vehicle = trafficVehicle(kind);
		const [glow] = vehicle.group.getObjectsByProperty("renderOrder", 3);
		illuminate(vehicle.lights, dark(), true, true);
		assert.equal(glow.visible, false, `${kind} costs nothing while dark`);
		illuminate(vehicle.lights, { ...dark(), brake: true }, true, true);
		assert.equal(glow.visible, true);
		const glows = glowOf(vehicle.lights, vehicle.group);
		const lit = litModel(vehicle.lights, vehicle.group, glows.lenses);
		checkMotorVehicle(kind, lit, trafficSizes[kind]);
		checkHalos(kind, lit, glows);
		const { back } = trafficSizes[kind];
		assert.equal(triangles(lit, back), kind === "truck" ? 2 : 0, kind);
	}
});
