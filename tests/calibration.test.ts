import assert from "node:assert/strict";
import test from "node:test";
import { measure, movement, recommend } from "../src/calibration-drill.ts";
import { dt, handwheelDegrees, lock } from "../src/rig.ts";
import { defaultSteering, Steering, steeringSetup } from "../src/steering.ts";

const brisk = { tap: 1.55, sweep: 1.2, returnRate: 1.8 };
const gentle = { tap: 0.4, sweep: 0.7, returnRate: 0 };
const idle = { pedal: 0, turn: 0, slow: false, brake: false };

test("a corrupt saved field cannot alter the other controls or the defaults", () => {
	assert.deepEqual(steeringSetup(undefined), defaultSteering);
	assert.deepEqual(steeringSetup(null), defaultSteering);
	assert.deepEqual(
		steeringSetup({ tap: "1.2", sweep: Infinity, returnRate: NaN }),
		defaultSteering,
	);
	assert.deepEqual(steeringSetup({ tap: 0.29, sweep: 0.75, returnRate: 0 }), {
		tap: 1,
		sweep: 0.75,
		returnRate: 0,
	});
	const restored = steeringSetup(brisk);
	restored.tap = 1;
	assert.equal(brisk.tap, 1.55);
	assert.deepEqual(
		steeringSetup({ tap: 1.61, sweep: 1.26, returnRate: 2.01 }),
		defaultSteering,
	);
});

test("three quick taps, a sustained turn and an unwind fit both slow and fast keyboard users", () => {
	const start = { ...defaultSteering, returnRate: 0.4 };
	for (const times of [
		[57, 66, 59, 360, 360],
		[156, 144, 153, 565, 574],
		[165, 145, 160, 590, 540],
	]) {
		const next = recommend(start, times);
		const before = measure(start, times);
		const estimate = measure(next, times);
		assert.ok(estimate.error < before.error);
		assert.equal(next.returnRate, start.returnRate);
		assert.equal(next.tap < 1, times[0] > 100);
		assert.equal(next.sweep < 1, times[3] > 500);
		assert.deepEqual(steeringSetup(next), next);
		assert.deepEqual(
			recommend(start, [times[1], times[2], times[0], ...times.slice(3)]),
			next,
		);
	}
	const irregular = [90, 110, 80, 450, 350];
	assert.ok(
		measure(recommend(start, irregular), irregular).error <=
			measure(start, irregular).error,
	);
	assert.equal(start.tap, 1);
});

test("the results count travel beyond each target in the intended direction, including a late unwind", () => {
	const times = [150, 150, 150, 540, 690];
	const setup = defaultSteering;
	const tap = handwheelDegrees(movement(setup, times[0]));
	const sweep = movement(setup, times[3]);
	const turn = handwheelDegrees(sweep);
	const finish = handwheelDegrees(movement(setup, times[4], sweep));
	assert.ok(tap > 15 && turn > 180 && finish < 0);
	const before = measure(setup, times);
	assert.equal(before.overshoot, 3 * (tap - 15) + turn - 180 - finish);
	assert.equal(before.error, before.overshoot / 5);
	const after = measure(recommend(setup, times), times);
	assert.ok(after.overshoot < before.overshoot);
	assert.equal(measure(setup, [40, 40, 40, 370, 230]).overshoot, 0);
});

test("tap, sweep and rolling return adjust separately without changing lock or non-keyboard steering", () => {
	assert.equal(
		movement(gentle, 105),
		movement({ ...gentle, sweep: 1.25 }, 105),
	);
	assert.ok(movement(gentle, 110) < movement(brisk, 110));
	assert.ok(movement(gentle, 650) < movement({ ...gentle, sweep: 1.25 }, 650));
	for (const setup of [gentle, brisk]) {
		assert.equal(movement(setup, 2000), lock);
		const wheel = new Steering();
		wheel.setup = { ...setup };
		const base = new Steering();
		const command = { ...idle, source: "stick" as const, steerTo: lock };
		for (let i = 0; i < 1.6 / dt; i++) {
			const input = i < 60 ? command : idle;
			assert.equal(wheel.step(input, 1, 0), base.step(input, 1, 0));
		}
		wheel.reset();
		assert.deepEqual(wheel.setup, setup);
	}
	const wheel = new Steering();
	for (let i = 0; i < 60; i++) wheel.step({ ...idle, turn: 1 }, 0, 0);
	for (let i = 0; i < 60; i++) wheel.step(idle, 0, 0);
	const fast = wheel.copy();
	fast.setup.returnRate = 2;
	const fixed = wheel.copy();
	fixed.setup.returnRate = 0;
	assert.equal(wheel.setup.returnRate, 1);
	const angle = wheel.angle;
	for (let i = 0; i < 120; i++)
		for (const current of [wheel, fast, fixed]) current.step(idle, 1, 0);
	assert.ok(fast.angle < wheel.angle && wheel.angle < fixed.angle);
	assert.equal(fixed.angle, angle);
});
