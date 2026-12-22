import assert from "node:assert/strict";
import test from "node:test";

import { Corrections, evaluate } from "../src/assessment.ts";
import { cornerRadius, halfRoad, route } from "../src/course.ts";
import { body, carOf, rad, standard } from "../src/rig.ts";

const corner = route("corner", standard);
const parked = {
	x: -13,
	z: halfRoad - standard.width / 2 - 0.6,
	yaw: Math.PI / 2,
	trailer: Math.PI / 2,
};

test("the approach and a trailer-only finish do not count as clearing the corner", () => {
	assert.equal(evaluate(corner.start, standard, "corner", corner).done, false);
	const x = -halfRoad - cornerRadius - body(standard).carFront;
	const early = evaluate(
		{ ...parked, x: x + 0.01 },
		standard,
		"corner",
		corner,
	);
	assert.equal(early.parallel, true);
	assert.equal(early.clear, false);
	assert.equal(early.done, false);
	assert.equal(
		evaluate({ ...parked, x: x - 0.01 }, standard, "corner", corner).done,
		true,
	);
});

test("one metre is allowed, but over a metre or across the kerb is not", () => {
	for (const [gap, expected] of [
		[1, true],
		[1.001, false],
		[-0.001, false],
	] as const) {
		const z = halfRoad - standard.width / 2 - gap;
		const result = evaluate({ ...parked, z }, standard, "corner", corner);
		assert.ok(Math.abs(result.gap - gap) < 1e-8);
		assert.equal(result.done, expected);
	}
	assert.equal(
		evaluate({ ...parked, x: -44 }, standard, "corner", corner).done,
		false,
	);
});

test("the wider body decides the gap, including its farthest corner", () => {
	const d = { ...standard, width: 1.6 };
	const z = halfRoad - carOf(standard).width / 2 - 0.98;
	const result = evaluate({ ...parked, z }, d, "corner", corner);
	assert.ok(Math.abs(result.gap - 0.98) < 1e-8);
	assert.equal(result.done, true);

	const tilt = 5 * rad;
	const yaw = parked.yaw + tilt;
	const skew = evaluate(
		{
			...parked,
			yaw,
			trailer: yaw,
			z:
				halfRoad -
				standard.width / 2 -
				0.95 +
				(standard.overhang + standard.drawbar) * Math.sin(tilt),
		},
		standard,
		"corner",
		corner,
	);
	assert.equal(skew.parallel, true);
	assert.ok(skew.gap > 1);
	assert.equal(skew.done, false);
});

test("both headings, articulation and every car corner matter", () => {
	for (const [car, trailer] of [
		[7, 4],
		[4, 7],
		[-3, 3],
		[180, 180],
	]) {
		const p = {
			...parked,
			yaw: parked.yaw + car * rad,
			trailer: parked.trailer + trailer * rad,
		};
		const result = evaluate(p, standard, "corner", corner);
		assert.equal(result.parallel, false);
		assert.equal(result.done, false);
	}
	const clipped = evaluate(
		{ ...parked, z: 3.55, yaw: parked.yaw + 5 * rad },
		standard,
		"corner",
		corner,
	);
	assert.equal(clipped.parallel, true);
	assert.ok(clipped.gap > 0 && clipped.gap < 1);
	assert.equal(clipped.done, false);
});

test("reference finishes pass for short and long rigs, and starts never pass", () => {
	for (const course of ["straight", "corner", "forward"] as const) {
		for (const drawbar of [2.4, 3.1, 3.9]) {
			const d = { ...standard, drawbar };
			const r = route(course, d);
			const final = r.path[r.path.length - 1];
			assert.equal(evaluate(r.start, d, course, r).done, false);
			assert.equal(evaluate(final, d, course, r).done, true);
			if (course === "straight") {
				assert.equal(
					evaluate({ ...final, z: final.z + 1.11 }, d, course, r).done,
					false,
				);
			}
			if (course === "forward") {
				assert.equal(evaluate({ ...final, z: 0.3 }, d, course, r).done, false);
				assert.equal(evaluate({ ...final, x: -10 }, d, course, r).done, false);
			}
		}
	}
});

test("only three corrective pull-ups are available, stops do not create extras", () => {
	const moves = new Corrections();
	moves.tick(0.03);
	moves.tick(0);
	assert.equal(moves.count, 0);
	for (let n = 1; n <= 4; n++) {
		for (const step of [-0.01, -0.01, 0, 0, 0.001, 0.02, 0, 0.03, 0])
			moves.tick(step);
		assert.equal(moves.count, n);
		assert.equal(moves.count > 3, n === 4);
	}
	assert.equal(new Corrections().count, 0);
});

test("rewinding preserves whether the next forward motion begins a correction", () => {
	const moves = new Corrections();
	moves.tick(-0.1);
	const before = moves.copy();
	moves.tick(0.1);
	const during = moves.copy();
	moves.tick(-0.1);
	moves.tick(0.1);
	assert.equal(moves.count, 2);
	assert.equal(before.count, 0);
	before.tick(0.1);
	during.tick(0.1);
	assert.equal(before.count, 1);
	assert.equal(during.count, 1);
});
