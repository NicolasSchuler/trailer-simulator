import assert from "node:assert/strict";
import test from "node:test";
import { dt, handwheelDegrees, lock, rad } from "../src/rig.ts";
import type { Command } from "../src/session.ts";
import { Steering } from "../src/steering.ts";

const idle: Command = { turn: 0, slow: false, brake: false, pedal: 0 };
const right = { ...idle, turn: 1 };
const left = { ...idle, turn: -1 };

function run(wheel: Steering, seconds: number, input: Command, speed = 0) {
	for (let i = 0; i < Math.round(seconds / dt); i++) {
		const angle = wheel.step(input, speed, 0);
		assert.ok(angle === wheel.angle && Math.abs(angle) <= lock);
	}
	return handwheelDegrees(wheel.angle);
}

test("brief taps are precise and long holds build to a full sweep in either direction", () => {
	for (const speed of [0, -1.08, 0.42, 2.36]) {
		const a = new Steering();
		const b = new Steering();
		const first = run(a, 0.1, right, speed);
		const second = run(a, 0.1, right, speed);
		assert.ok(first >= 8 && first <= 16);
		assert.ok(second > 2 * first && second < 50);
		assert.equal(run(b, 0.2, left, speed), -second);
		assert.equal(run(a, 1.2, right, speed), handwheelDegrees(lock));
		assert.equal(a.rate, 0);
		assert.equal(run(b, 1.2, left, speed), -handwheelDegrees(lock));
		assert.equal(b.rate, 0);
	}
});

test("Shift only requests a slower drive. Steering responds to actual motion and tyre scrub", () => {
	const rest = new Steering();
	const moving = new Steering();
	const shifted = new Steering();
	run(rest, 0.4, right);
	run(moving, 0.4, right, 1);
	run(shifted, 0.4, { ...right, slow: true }, 1);
	assert.equal(shifted.angle, moving.angle);
	assert.ok(rest.angle < moving.angle);
	const midRate = moving.rate;
	run(moving, 0.5, right, 1);
	assert.ok(moving.rate > 0 && moving.rate < midRate);
});

test("release takes out momentum, holds at rest and lets the wheel gently return when rolling", () => {
	const wheel = new Steering();
	const pressed = run(wheel, 0.2, right);
	const released = run(wheel, 0.4, idle);
	assert.ok(released > pressed && released - pressed < 15);
	assert.equal(wheel.rate, 0);
	const start = wheel.angle;
	run(wheel, 2, idle);
	assert.equal(wheel.angle, start);
	const forward = wheel.copy();
	const reverse = wheel.copy();
	run(forward, 1, idle, 1);
	run(reverse, 1, idle, -1);
	assert.ok(0.85 * start < forward.angle && forward.angle < reverse.angle);
	assert.ok(reverse.angle < start && start === wheel.angle);
});

test("countersteering brakes the previous turn and starts a fine movement the other way", () => {
	const wheel = new Steering();
	run(wheel, 0.4, right, -1);
	const start = wheel.angle;
	const before = wheel.rate;
	wheel.step(left, -1, 0);
	assert.ok(wheel.rate < before);
	run(wheel, 0.05, left, -1);
	assert.ok(wheel.rate < 0 && wheel.angle - start < 0.8 * rad);
	run(wheel, 0.2, left, -1);
	assert.ok(wheel.angle < start);
});

test("stick, centre key and pointer follow bounded angle targets without crossing them", () => {
	for (const source of ["pointer", "stick", "centre"] as const) {
		const wheel = new Steering();
		wheel.reset(-lock);
		const target = source === "centre" ? 0 : 13 * rad;
		const input = { ...idle, steerTo: target, source };
		for (let i = 0; i < 1.5 / dt; i++) {
			const previous = wheel.angle;
			const next = wheel.step(input, 0, 0);
			assert.ok(next >= previous && next <= target);
			assert.ok(next - previous <= 75 * rad * dt + 1e-12);
		}
		assert.equal(wheel.angle, target);
		assert.equal(wheel.rate, 0);
		run(wheel, 2, { ...input, steerTo: 2 * lock });
		assert.equal(wheel.angle, lock);
	}
});

test("physical wheel tracks angle targets directly in one step and forward caster unwinds naturally above creep", () => {
	const wheel = new Steering();
	wheel.reset(-lock);
	const target = 18 * rad;
	const next = wheel.step({ ...idle, steerTo: target, source: "wheel" }, 0, 0);
	assert.equal(next, target);
	assert.equal(wheel.angle, target);
	wheel.step({ ...idle, steerTo: target, source: "wheel" }, 0, 0);
	assert.equal(wheel.rate, 0);
	// Clamps out-of-range hardware targets to physical lock.
	assert.equal(
		wheel.step({ ...idle, steerTo: 2 * lock, source: "wheel" }, 0, 0),
		lock,
	);
	// Stationary hold stays exact; 8.5 km/h forward travel unwinds most lock within ~4-5 m.
	const held = wheel.copy();
	run(held, 2, idle, 0);
	assert.equal(held.angle, lock);
	const fast = wheel.copy();
	run(fast, 5 / 2.36, idle, 2.36);
	assert.ok(fast.angle < 0.4 * lock && fast.angle > 0.15 * lock);
	const rev = wheel.copy();
	run(rev, 5 / 2.36, idle, -1.08);
	assert.ok(rev.angle > 0.9 * lock);
});

test("restoring a steering snapshot preserves take-up, while a reset cancels it", () => {
	const wheel = new Steering();
	run(wheel, 0.15, right);
	const snapshot = wheel.copy();
	run(wheel, 0.1, right);
	run(snapshot, 0.1, right);
	assert.equal(snapshot.angle, wheel.angle);
	assert.equal(snapshot.rate, wheel.rate);
	snapshot.reset();
	assert.equal(snapshot.rate, 0);
	assert.equal(run(snapshot, 0.1, right), run(new Steering(), 0.1, right));
});
