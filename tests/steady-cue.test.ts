import assert from "node:assert/strict";
import test from "node:test";
import type { Cue } from "../src/coaching.ts";
import { gist, SteadyCue } from "../src/steady-cue.ts";

const say = (title: string, detail = "", more: Partial<Cue> = {}): Cue => ({
	title,
	detail,
	part: 1,
	aim: null,
	...more,
});
const approach = say("Approach", "The turn begins in 5 m.");
const turn = say("Turn", "Watch the trailer wheel.");
const danger = say("Kerb ahead", "Stop.", { part: -1 });

test("a sentence stays long enough to be read", () => {
	const coach = new SteadyCue();
	assert.equal(coach.next(approach, 0), approach);
	const closer = say("Approach", "The turn begins in 4 m.");
	assert.equal(coach.next(closer, 1000), approach);
	assert.equal(coach.next(closer, 2900), approach);
	assert.equal(coach.next(closer, 3000), closer);
});

test("the next step may cut the last one short, but not at once", () => {
	const coach = new SteadyCue();
	coach.next(approach, 0);
	assert.equal(coach.next(turn, 500), approach);
	assert.equal(coach.next(turn, 900), turn);
});

test("whoever wavers between two steps gets time to read each of them", () => {
	const coach = new SteadyCue();
	coach.next(approach, 0);
	assert.equal(coach.next(turn, 1000), turn);
	assert.equal(coach.next(approach, 2000), turn);
	assert.equal(coach.next(approach, 4000), approach);
	assert.equal(coach.next(danger, 4100), danger, "a warning never waits");
});

test("the next step does not wait for the last metres of a countdown", () => {
	const coach = new SteadyCue();
	const metres = (n: string) => say("Approach", `The turn begins in ${n} m.`);
	coach.next(metres("3"), 0);
	const last = metres("½");
	coach.next(last, 3100);
	assert.equal(coach.next(turn, 3200), last);
	assert.equal(coach.next(turn, 3500), turn);
});

test("a warning or an order to stop comes at once and stays for a moment", () => {
	const stop = say("Stop here", "Brake to finish.", { stop: true });
	for (const urgent of [danger, stop]) {
		const coach = new SteadyCue();
		coach.next(approach, 0);
		assert.equal(coach.next(urgent, 50), urgent);
		assert.equal(coach.next(approach, 1000), urgent);
		assert.equal(coach.next(approach, 1550), approach);
	}
});

test("one danger gives way to another at once", () => {
	const coach = new SteadyCue();
	coach.next(danger, 0);
	const other = say("Trailer at the cone", "Stop.", { part: -1 });
	assert.equal(coach.next(other, 50), other);
});

test("a new number in a warning is not a new warning", () => {
	const coach = new SteadyCue();
	const far = say("Keep your distance", "20 m ahead.", { part: -1 });
	const near = say("Keep your distance", "15 m ahead.", { part: -1 });
	coach.next(far, 0);
	assert.equal(coach.next(near, 1600), far);
	assert.equal(coach.next(near, 3000), near);
	assert.equal(gist("In ½ m or 2.5 m"), gist("In 3 m or 10 m"));
});

test("the last centimetres change quickly, and still say the same", () => {
	const coach = new SteadyCue();
	const hitch = (gap: string) =>
		say("Line up the hitch", `The coupling is ${gap} behind you.`);
	const half = hitch("½ m");
	const near = hitch("40 cm");
	coach.next(half, 0);
	assert.equal(coach.next(near, 300), half);
	assert.equal(coach.next(near, 500), near);
	assert.equal(gist(half.detail), gist(near.detail));
	assert.notEqual(gist("50 km/h in 25 m"), gist("In 25 m"));
});

test("an unchanged sentence passes on the newest suggestion for the wheel", () => {
	const coach = new SteadyCue();
	coach.next({ ...turn, aim: 0.1 }, 0);
	assert.equal(coach.next({ ...turn, aim: 0.2 }, 100).aim, 0.2);
	// Its age still counts from the moment it first appeared.
	assert.equal(coach.next(approach, 950), approach);
});

test("after a restart the newest words come at once", () => {
	const coach = new SteadyCue();
	coach.next(danger, 0);
	coach.reset();
	assert.equal(coach.next(approach, 10), approach);
});
