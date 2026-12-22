import assert from "node:assert/strict";
import test from "node:test";
import { collision, halfRoad } from "../src/course.ts";
import { DriveLog, driveAdvice, drivingRoute } from "../src/drive.ts";
import type { Dimensions, Rig } from "../src/rig.ts";
import {
	advance,
	axle,
	body,
	carOf,
	lock,
	outline,
	rad,
	standard,
} from "../src/rig.ts";

const stopped = { x: -9.35, z: 1.75, yaw: Math.PI / 2, trailer: Math.PI / 2 };

function drive(d: Dimensions) {
	const r = drivingRoute(d);
	const log = new DriveLog();
	let p = r.start;
	for (let i = 0; i < r.path.length; i++) {
		const t = r.path[i];
		assert.ok(Math.hypot(p.x - t.x, p.z - t.z) < 1e-8);
		assert.ok(Math.abs(t.steer) < lock);
		assert.equal(collision(p, d), "");
		const b = body(d);
		const a = axle(p, d);
		for (const pt of [
			...outline(p, carOf(standard).width, b.carFront, b.carBack),
			...outline(a, d.width, b.boxFront, b.boxBack),
		]) {
			assert.ok(
				pt.x < halfRoad - 0.18,
				"clearance for the outside front corner",
			);
			if (pt.z < -6) assert.ok(pt.x > 0, "stay in the right lane on exit");
		}
		const gap = -5.4 - p.x - b.carFront;
		if (!log.stopped && gap <= 0.55) {
			log.tick(p, d, 0, -1, 0.3, -1);
			log.tick(p, d, 0, -1, 0.3, 1);
		}
		log.tick(p, d, 1, p.z < -7 ? 1 : -1, 0.02, 0);
		if (i < r.path.length - 1)
			p = advance(p, t.steer, r.path[i + 1].distance - t.distance, d);
	}
	assert.equal(log.missed, "");
	assert.ok(log.signalRight);
	assert.ok(driveAdvice(p, d, r, log).done);
}

test("the scripted road segment can be driven with each trailer length", () => {
	drive(standard);
	for (const drawbar of [2.4, 3.1, 3.9]) {
		for (const wheelbase of [2.4, 3.05]) {
			for (const overhang of [0.85, 1.3]) {
				drive({ drawbar, wheelbase, overhang, width: 2.14 });
			}
		}
	}
});

test("crossing the line without stopping, signalling or looking both ways requires a retry", () => {
	const r = drivingRoute(standard);
	for (const omission of ["stop", "left", "right", "indicator"]) {
		const log = new DriveLog();
		const signal = omission === "indicator" ? 2 : -1;
		const speed = omission === "stop" ? 0.1 : 0;
		if (omission !== "left")
			log.tick(stopped, standard, speed, signal, 0.25, -1);
		if (omission !== "right")
			log.tick(stopped, standard, speed, signal, 0.25, 1);
		log.tick({ ...stopped, x: -8.8 }, standard, 1, signal, 0.1, 0);
		assert.ok(log.missed, omission);
		assert.equal(
			driveAdvice(r.path[r.path.length - 1], standard, r, log).done,
			false,
		);
	}
});

test("a stop is measured at the bumper and the final position needs the entire rig", () => {
	const r = drivingRoute(standard);
	const log = new DriveLog();
	log.tick({ ...stopped, x: -11 }, standard, 0, -1, 1, -1);
	assert.equal(log.stopped, false);
	log.tick(stopped, standard, 0, -1, 0.25, -1);
	log.tick(stopped, standard, 0, -1, 0.25, 1);
	log.tick({ ...stopped, x: -8.75 }, standard, 1, -1, 0.1, 0);
	const finish: Rig = r.path[r.path.length - 1];
	assert.equal(driveAdvice(finish, standard, r, log).done, false);
	log.tick({ ...finish, z: -8 }, standard, 1, 1, 0.1, 0);
	assert.equal(
		driveAdvice({ ...finish, trailer: 10 * rad }, standard, r, log).done,
		false,
	);
	assert.equal(
		driveAdvice({ ...finish, z: -27.01 }, standard, r, log).done,
		false,
	);
	assert.ok(driveAdvice(finish, standard, r, log).done);
});

test("looking back at the trailer cannot stand in for watching the cross street", () => {
	const log = new DriveLog();
	for (const look of [-2.8, 2.8, -0.67, 0.67])
		log.tick(stopped, standard, 0, -1, 0.25, look);
	assert.ok(log.stopped);
	assert.ok(!log.left && !log.right);
	for (const look of [-1.52, 1.52])
		log.tick(stopped, standard, 0, -1, 0.25, look);
	assert.ok(log.left && log.right);
});

function afterJunction() {
	const log = new DriveLog();
	log.tick(stopped, standard, 0, -1, 0.25, -1);
	log.tick(stopped, standard, 0, -1, 0.25, 1);
	log.tick({ ...stopped, x: -8.75 }, standard, 1, -1, 0.1, 0);
	assert.ok(log.entered);
	assert.equal(log.missed, "");
	return log;
}

test("signalling at the bay or after moving over cannot repair a missed right signal", () => {
	const r = drivingRoute(standard);
	const finish = r.path[r.path.length - 1];
	const before = { x: 2.12, z: -8, yaw: 0, trailer: 0 };
	for (const late of [finish, { ...before, x: 2.34, z: -12 }]) {
		const log = afterJunction();
		log.tick(before, standard, 1, 0, 0.1, 0);
		log.tick(late, standard, late === finish ? 0 : 1, 1, 0.1, 0);
		log.tick(finish, standard, 0, 1, 0.1, 0);
		assert.match(log.missed, /Signal right/);
		assert.equal(driveAdvice(finish, standard, r, log).done, false);
	}
});

test("no car or trailer corner can protrude past the bay or the kerb", () => {
	const r = drivingRoute(standard);
	const log = afterJunction();
	log.tick({ x: 2.12, z: -8, yaw: 0, trailer: 0 }, standard, 1, 1, 0.1, 0);
	const parked = { x: 3.1, z: -30, yaw: 0, trailer: 0 };
	log.tick(parked, standard, 0, 1, 0.1, 0);
	assert.equal(driveAdvice(parked, standard, r, log).done, true);
	for (const pose of [
		{ ...parked, x: 2.6 }, // left edge of the box at 1.61 m
		{ ...parked, x: 3.8 }, // beyond the kerb
		{ ...parked, x: 2.98, yaw: -4 * rad, trailer: -4 * rad }, // left front corner
		{ ...parked, x: 3.02, trailer: 4 * rad }, // left rear corner
		{ ...parked, z: -33.6 }, // nose over the far stripe
		{ ...parked, z: -28.4 }, // tail over the near stripe
	])
		assert.equal(
			driveAdvice(pose, standard, r, log).done,
			false,
			JSON.stringify(pose),
		);
});
