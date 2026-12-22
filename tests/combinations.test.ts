import assert from "node:assert/strict";
import test from "node:test";
import { type CarType, cars } from "../src/cars.ts";
import { dimensions, restoreSetup } from "../src/preferences.ts";
import {
	carDimensions,
	type TrailerType,
	trailerProfiles,
} from "../src/profile.ts";
import { angle, body, lock, rad } from "../src/rig.ts";
import { Session } from "../src/session.ts";

const carTypes = Object.keys(cars) as CarType[];
const trailerTypes = Object.keys(trailerProfiles) as TrailerType[];
const combinations = carTypes.flatMap((car) =>
	trailerTypes.map((type) => ({
		name: `${car} + ${type}`,
		d: { ...trailerProfiles[type].d, ...carDimensions(car) },
	})),
);

test("every car and trailer can drive the reverse-left example without contact", () => {
	for (const { name, d } of combinations) {
		const s = new Session("corner", d);
		let sharpest = 0,
			bend = 0;
		for (const p of s.route.path) {
			assert.equal(s.contactAt(p), "", `${name} at ${p.distance.toFixed(1)} m`);
			sharpest = Math.max(sharpest, Math.abs(p.steer));
			bend = Math.max(bend, Math.abs(angle(p.trailer - p.yaw)));
		}
		assert.ok(sharpest < 0.93 * lock, `${name} steers ${sharpest / rad}°`);
		assert.ok(bend < 48 * rad, `${name} bends ${bend / rad}°`);
		s.pose = s.route.path[s.end];
		assert.ok(s.result.done, `${name} finishes in the bay`);
	}
});

test("every combination starts each exercise clear of its surroundings", () => {
	for (const { name, d } of combinations)
		for (const course of [
			"point",
			"recover",
			"straight",
			"forward",
			"couple",
			"drive",
		] as const) {
			const s = new Session(course, d);
			assert.equal(s.contactAt(s.pose), "", `${name}, ${course}`);
		}
});

test("vehicle data is plausible and inside the adjustable ranges", () => {
	for (const { name, d } of combinations) {
		for (const [key, , min, max] of dimensions(d.trailerType))
			assert.ok(d[key] >= min && d[key] <= max, `${name}: ${key} ${d[key]}`);
		const restored = restoreSetup({ d });
		assert.deepEqual(restored.d, d, name);
	}
	for (const [name, car] of Object.entries(cars)) {
		assert.ok(2 * car.halfTrack + 0.2 <= car.width + 0.04, name);
		assert.ok(car.eye.y < car.height - 0.12, `${name}: eye below the roof`);
		assert.ok(car.mirror.reach > car.width / 2 + 0.2, name);
		assert.ok(car.mirror.z < car.eye.z, `${name}: mirrors ahead of the eyes`);
		const length = car.wheelbase + car.nose + car.overhang - car.tail;
		assert.ok(length > 4 && length < 5.4, `${name} is ${length.toFixed(2)} m`);
	}
	assert.equal(body(trailerProfiles.box.d).boxBack, 1.36);
});

test("an unknown car or paint in saved data falls back to the defaults", () => {
	const setup = restoreSetup({ d: { car: "tank" }, paint: "tartan" });
	assert.equal(setup.d.car, "estate");
	assert.equal(setup.paint, "graphite");
	assert.equal(restoreSetup({ sport: true }).paint, "red");
});
