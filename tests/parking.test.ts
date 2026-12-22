import assert from "node:assert/strict";
import test from "node:test";

import type { Course } from "../src/course.ts";
import { collision, inside, route } from "../src/course.ts";
import { drivingRoute } from "../src/drive.ts";
import { blocked, parkedCars } from "../src/parking.ts";
import { axle, body, carOf, outline, standard } from "../src/rig.ts";

const p = { x: 0, z: 0, yaw: 0, trailer: 0 };

test("a parked car can touch a bumper, cross the entire body, or miss by a centimetre", () => {
	const b = body(standard);
	// Offset the bumpers so the projecting tow ball clears the front corner.
	const contact = { x: 1.3, z: -b.carFront - b.carBack, yaw: 0 };
	assert.equal(blocked(p, standard, [contact]), "Car at parked car");
	assert.equal(blocked(p, standard, [{ ...contact, z: contact.z - 0.01 }]), "");
	const across = { x: -1.35, z: -1.05, yaw: Math.PI / 2 };
	assert.equal(blocked(p, standard, [across]), "Car at parked car");
});

test("articulation moves the trailer collision footprint, and uncoupling removes it", () => {
	const bent = { ...p, trailer: 0.8 };
	const obstacle = { ...axle(bent, standard), yaw: 0 };
	assert.equal(blocked(p, standard, [obstacle]), "");
	assert.equal(blocked(bent, standard, [obstacle]), "Trailer at parked car");
	assert.equal(blocked(bent, standard, [obstacle], false), "");
});

test("a front corner can catch the drawbar without touching either body", () => {
	const parked = { x: 3.08, z: -0.8, yaw: -0.83 * Math.PI };
	assert.equal(blocked(p, standard, [parked]), "Trailer at parked car");
	assert.equal(blocked(p, standard, [parked], false), "");
	assert.equal(blocked(p, standard, [{ ...parked, x: 3.3 }]), "");
});

test("towing mirrors can touch another vehicle while both bodies clear", () => {
	const traffic = parkedCars("corner", "tight");
	const pose = { ...p, x: 0.85, z: -6.334 };
	assert.equal(blocked(pose, standard, traffic), "Car at parked car");
	// A 2.2 m centre separation excludes any mirror-to-body contact.
	const opposing = { ...pose, x: 1.15 };
	assert.equal(blocked(opposing, standard, traffic), "Car at parked car");
	assert.equal(
		blocked({ ...opposing, z: opposing.z + 0.2 }, standard, traffic),
		"",
	);
	assert.equal(blocked({ ...opposing, x: 1.3 }, standard, traffic), "");
	const nearingKerb = { ...p, x: 3.6, z: -14 };
	assert.equal(collision(nearingKerb, standard), "");
});

test("a parked mirror can clip the trailer, but not a detached box", () => {
	const parked = { x: 2.1, z: 6.25, yaw: 0 };
	assert.equal(blocked(p, standard, [parked]), "Trailer at parked car");
	assert.equal(blocked(p, standard, [parked], false), "");
});

const courses: Course[] = ["corner", "straight", "forward", "drive"];
test("obstacles stay on the street and parked footprints never overlap", () => {
	const b = body(standard);
	for (const course of courses) {
		assert.deepEqual(parkedCars(course, "clear"), []);
		assert.notDeepEqual(
			parkedCars(course, "tight"),
			parkedCars(course, "parked"),
		);
		for (const traffic of ["parked", "tight"] as const) {
			const cars = parkedCars(course, traffic);
			for (const [i, car] of cars.entries()) {
				assert.ok(
					outline(car, carOf(standard).width, b.carFront, b.carBack).every(
						inside,
					),
				);
				assert.equal(
					blocked(
						{ ...car, trailer: car.yaw },
						standard,
						cars.slice(i + 1),
						false,
					),
					"",
				);
			}
		}
	}
	assert.deepEqual(parkedCars("couple", "tight"), []);
	assert.deepEqual(parkedCars("uncouple", "tight"), []);
});

test("both parking layouts leave the whole reference route passable for different rigs", () => {
	for (const course of courses) {
		for (const d of [
			standard,
			{ drawbar: 2.4, wheelbase: 2.4, overhang: 0.85, width: 1.86 },
			{ drawbar: 3.9, wheelbase: 3.05, overhang: 1.3, width: 2.14 },
		]) {
			const r = course === "drive" ? drivingRoute(d) : route(course, d);
			for (const traffic of ["tight", "parked"] as const) {
				const obstacles = parkedCars(course, traffic);
				const first = r.path.find((p) => blocked(p, d, obstacles));
				assert.equal(
					first,
					undefined,
					`${course} ${traffic} blocked at ${first?.distance} m`,
				);
			}
		}
	}
});
