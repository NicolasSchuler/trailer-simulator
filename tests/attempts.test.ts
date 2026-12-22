import assert from "node:assert/strict";
import test from "node:test";
import { coaching } from "../src/coaching.ts";
import { dt, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";

function drive(s: Session, seconds: number, pedal: number, turn = 0) {
	for (let i = 0; i < Math.round(seconds / dt); i++)
		s.tick({ pedal, turn, slow: false, brake: pedal === 0 });
}

function assertTrainingBlocked(s: Session) {
	const before = structuredClone({
		pose: s.pose,
		outcome: s.outcome,
		wheels: s.wheels,
	});
	assert.equal(s.canDemo, false);
	s.pauseAt("align");
	s.demo(s.end);
	s.takeOver();
	s.rewind();
	assert.equal(s.watching, false);
	assert.equal(s.playing, false);
	assert.deepEqual(
		{ pose: s.pose, outcome: s.outcome, wheels: s.wheels },
		before,
	);
}

test("Solo requires a spotter and blocks all demo and rewind paths through failure and restart", () => {
	const solo = new Session("corner", standard, "clear", true);
	drive(solo, 1, -1);
	assert.equal(solo.distance, 0);
	assertTrainingBlocked(solo);
	solo.spotterRequested = true;
	drive(solo, 1, -1);
	assert.ok(solo.distance < 0);
	assertTrainingBlocked(solo);
	drive(solo, 8, -1, 1);
	assert.ok(solo.failed && solo.strikes === 1);
	const failure = solo.outcome;
	assertTrainingBlocked(solo);
	drive(solo, 0.4, -1);
	drive(solo, 1, 0);
	assert.equal(solo.outcome, failure);
	assert.equal(solo.gear, "P");
	const retry = new Session("corner", standard, "clear", true);
	assert.equal(retry.spotterRequested, false);
	assert.equal(retry.outcome, "");
	assert.equal(retry.strikes, 0);
});

test("only reversing without a spotter is refused, so that the app can say why", () => {
	const idle = { pedal: 0, turn: 0, slow: false, brake: false };
	const back = { ...idle, pedal: -0.5 };
	const solo = new Session("corner", standard, "clear", true);
	assert.equal(solo.unwatched(back), true);
	assert.equal(solo.unwatched({ ...idle, pedal: 0.5 }), false);
	assert.equal(solo.unwatched(idle), false);
	solo.spotterRequested = true;
	assert.equal(solo.unwatched(back), false);
	const guided = new Session("corner", standard);
	assert.equal(guided.unwatched(back), false);
});

test("the car settles after a Solo impact even if pedals remain held", () => {
	const solo = new Session("straight", standard, "clear", true);
	drive(solo, 0.15, -1, 1);
	for (let i = 0; i < 2400 && !solo.outcome; i++) drive(solo, dt, -1);
	assert.ok(solo.failed && solo.strikes === 1);
	assert.ok(solo.dynamics.active);
	const { pose, steer, outcome } = solo;
	drive(solo, 3, 1, -1);
	assert.equal(solo.dynamics.active, false);
	assert.equal(solo.speed, 0);
	assert.equal(solo.pose, pose);
	assert.equal(solo.steer, steer);
	assert.equal(solo.outcome, outcome);
});

test("a demo runs in Guided, in the three exercises with an example, until they end", () => {
	for (const id of ["corner", "forward", "couple"] as const) {
		const guided = new Session(id, standard);
		assert.ok(guided.canDemo, id);
		guided.pauseAt("turnIn");
		assert.ok(guided.watching, id);
		guided.takeOver();
		guided.fail("Fourth forward correction");
		assertTrainingBlocked(guided);
		assertTrainingBlocked(new Session(id, standard, "clear", true));
	}
	for (const id of [
		"drive",
		"straight",
		"prepare",
		"point",
		"recover",
		"uncouple",
	] as const) {
		assertTrainingBlocked(new Session(id, standard));
	}
});

test("only an example that stands at the target is done", () => {
	const s = new Session("forward", standard);
	assert.equal(s.exampleDone, false);
	s.demo(s.end - 20);
	assert.equal(s.exampleDone, false);
	s.playing = true;
	while (s.playing) s.tick({ pedal: 0, turn: 0, slow: false, brake: false });
	assert.ok(s.exampleDone);
	s.takeOver();
	assert.equal(s.exampleDone, false);
});

test("the example of the approach ends where the driver steps out, and not later", () => {
	const s = new Session("couple", standard);
	s.demo(s.end);
	assert.equal(s.stepOut(), false); // it is not the learner's car yet
	s.takeOver();
	assert.ok(s.nearHitch);
	assert.ok(s.stepOut());
	assert.equal(s.canDemo, false);
	s.rigWork = false;
	s.attached = true;
	assert.equal(s.canDemo, false);
});

test("Solo ends on cone contact even outside Reverse left", () => {
	const s = new Session("straight", standard, "clear", true);
	drive(s, 4, -1);
	drive(s, 0.15, -1, 1);
	drive(s, 7, -1);
	assert.equal(s.outcome, "Trailer at the cone");
	assert.ok(s.failed);
	assertTrainingBlocked(s);
});

test("the Solo checklist gives no sequence hint and a finished disconnect cannot reopen", () => {
	const s = new Session("uncouple", standard, "clear", true);
	s.handleProcedure("Disconnect electrics");
	assert.ok(s.procedure.feedback && !s.procedure.done.size);
	assert.doesNotMatch(s.procedure.feedback, /secure tow car/i);
	for (const item of s.procedure.stages.flat()) s.handleProcedure(item);
	assert.equal(s.outcome, "Trailer disconnected");
	assert.equal(s.attached, false);
	assert.equal(s.rigWork, false);
	assert.equal(s.nearHitch, false);
	assert.equal(s.stepOut(), false);
	s.handleProcedure("Engage coupling");
	assert.equal(s.attached, false);
	assert.equal(s.gear, "P");
	assert.equal(coaching(s).aim, null);
});

test("driving into the socket cannot start coupling or a brake check", () => {
	for (const solo of [false, true]) {
		const s = new Session("couple", standard, "clear", solo);
		for (let i = 0; i < 10 / dt; i++) {
			s.tick({
				pedal: -1,
				turn: 0,
				slow: false,
				brake: false,
				steerTo: s.goalSteering,
			});
		}
		assert.equal(s.contact, "Drawbar reached");
		assert.equal(s.failed, solo);
		assert.equal(s.stepOut(), false);
		if (!solo) assert.match(coaching(s).detail, /pull forward/);
		for (const item of s.procedure.stages.flat()) s.handleProcedure(item);
		assert.equal(s.attached, false);
		assert.equal(s.brakeTest, false);
		if (!solo) {
			drive(s, 0.43, 1);
			drive(s, 0.4, 0);
			assert.equal(s.contact, "");
			assert.equal(s.stepOut(), true);
			assert.equal(s.stepOut(), false);
		}
	}
});
