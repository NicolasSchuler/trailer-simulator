import assert from "node:assert/strict";
import test from "node:test";
import { Governor, ladder } from "../src/quality.ts";

// Frames on a 60 Hz screen: a picture that takes longer waits for the next one.
const screen = (ms: number, hertz = 60) =>
	Math.ceil((ms * hertz) / 1000 - 1e-9) * (1000 / hertz);

// Drive for a while on a computer whose frames cost more at every step.
function drive(
	governor: Governor,
	seconds: number,
	cost: (step: number) => number,
) {
	const changes: number[] = [];
	for (let time = 0; time < seconds * 1000; ) {
		const ms = screen(cost(governor.step));
		time += ms;
		if (governor.frame(ms)) changes.push(governor.step);
	}
	return changes;
}

test("The ladder leaves out scales that the screen cannot show", () => {
	const retina = ladder(2),
		plain = ladder(1);
	assert.deepEqual(retina.at(-1), { level: "high", scale: 1.7 });
	assert.ok(retina.length > plain.length);
	assert.ok(plain.every((step) => step.scale <= 1));
	for (const steps of [retina, plain])
		assert.equal(
			new Set(steps.map((s) => `${s.level} ${s.scale}`)).size,
			steps.length,
		);
});

test("A fast computer climbs to the finest picture and stays there", () => {
	const governor = new Governor(7);
	const changes = drive(governor, 60, () => 6);
	assert.deepEqual(changes, [4, 5, 6]);
	assert.deepEqual(
		drive(governor, 600, () => 6),
		[],
	);
});

test("A slow computer descends until the picture runs smoothly", () => {
	const governor = new Governor(7);
	drive(governor, 20, (step) => 9 + step * 5);
	assert.equal(governor.step, 1);
});

test("The picture settles below a step that is too expensive", () => {
	const governor = new Governor(7);
	const cost = (step: number) => (step > 4 ? 24 : 12);
	const changes = drive(governor, 1200, cost);
	assert.equal(governor.step, 4);
	// Twenty minutes, and only a handful of ever rarer attempts.
	assert.ok(changes.length < 16, `${changes.length} changes`);
	const late = drive(governor, 100, cost);
	assert.ok(late.length <= 2);
});

test("Single slow frames, pauses and hidden tabs change nothing", () => {
	const governor = new Governor(7, 6);
	for (let i = 0; i < 5000; i++) {
		let ms = 1000 / 60;
		if (i % 40 === 7) ms = 120;
		if (i % 900 === 5) ms = 9000;
		if (i % 700 === 3) ms = 0;
		assert.equal(governor.frame(ms), false);
	}
	assert.equal(governor.step, 6);
});

test("A browser that limits the frame rate does not cost picture quality", () => {
	const governor = new Governor(7, 5);
	for (let i = 0; i < 6000; i++) governor.frame(1000 / 30);
	assert.ok(governor.step >= 5);
});

test("The same frame times always lead to the same steps", () => {
	const run = () => {
		const governor = new Governor(7);
		let n = 11;
		return Array.from({ length: 20000 }, () => {
			n = (n * 16807) % 2147483647;
			governor.frame(12 + ((n % 100) / 100) ** 3 * 30);
			return governor.step;
		});
	};
	assert.deepEqual(run(), run());
});

test("pace recovers after a temporary slowdown and resets on forget", () => {
	const governor = new Governor(7, 5);
	for (let i = 0; i < 600; i++) governor.frame(100);
	governor.forget();
	// After forget(), sustained 24 ms frames must be able to step down again.
	const before = governor.step;
	for (let i = 0; i < 300; i++) governor.frame(24);
	assert.ok(
		governor.step < before,
		`${governor.step} should drop below ${before}`,
	);

	const second = new Governor(7, 5);
	for (let i = 0; i < 600; i++) second.frame(100);
	for (let i = 0; i < 120; i++) second.frame(14);
	const afterFast = second.step;
	for (let i = 0; i < 300; i++) second.frame(28);
	assert.ok(
		second.step < afterFast,
		`${second.step} should drop below ${afterFast}`,
	);
});
