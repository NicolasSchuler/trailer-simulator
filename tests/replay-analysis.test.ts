import assert from "node:assert/strict";
import test from "node:test";
import { dark } from "../src/lights.ts";
import { Recording } from "../src/recording.ts";
import {
	canCompare,
	deviation,
	measure,
	projectSteering,
} from "../src/replay-analysis.ts";
import {
	advance,
	angle,
	dt,
	rad,
	standard,
	steeringRatio,
} from "../src/rig.ts";
import { Session } from "../src/session.ts";

const view = {
	yaw: 0,
	pitch: 0,
	walk: false,
	lean: false,
	zoom: 8,
	focus: 0,
};
const reverse = { turn: 0, brake: false, slow: false, pedal: -1 };
function capture(run: Recording, s: Session) {
	run.capture(s, view, dark(), dt, "keyboard");
}

test("the Follow example and a held wheel give distinct bends after the same two metres", () => {
	const s = new Session("corner", standard);
	s.pauseAt("follow");
	s.takeOver();
	const pose = { ...s.pose },
		steering = s.steering.copy();
	const onLine = measure(s);
	assert.equal(onLine.reference.distance, s.route.follow);
	assert.equal(onLine.lateral, 0);
	const index = s.route.path.indexOf(onLine.reference);
	const twoMetres = s.route.path[index + 100];
	assert.equal(
		(angle(twoMetres.trailer - twoMetres.yaw) / rad).toFixed(1),
		"29.1",
	);
	const held = projectSteering(s, 0),
		left = projectSteering(s, -275),
		right = projectSteering(s, 275),
		farRight = projectSteering(s, 275, 4);
	assert.equal(held.bend.toFixed(1), "47.4");
	assert.equal(left.stopped, "");
	assert.ok(left.bend < held.bend - 15);
	assert.ok(Math.abs(left.travelled - 2) < 1e-8);
	assert.equal(right.stopped, "");
	assert.ok(right.bend > held.bend + 15);
	assert.equal(farRight.stopped, "Trailer jack-knifed");
	assert.ok(farRight.travelled < 4 && farRight.bend > 80);
	assert.deepEqual(s.pose, pose);
	assert.deepEqual(s.steering, steering);
	assert.equal(s.strikes, 0);
});

test("projection keeps the fixed-step steering response, respects parked users and handles a stationary detached trailer", () => {
	const s = new Session("straight", standard);
	s.steer = (120 * rad) / steeringRatio;
	const p = projectSteering(s, 120, 0.5);
	let next = s.pose;
	for (let i = 0; i < 100; i++) next = advance(next, s.steer, -0.005, s.d);
	const endpoint = p.path.at(-1);
	assert.ok(endpoint);
	assert.ok(Math.abs(endpoint.trailer - next.trailer) < 1e-8);
	const road = new Session("drive", standard);
	const actor = {
		kind: "pedestrian" as const,
		travel: 0,
		speed: 0,
		yaw: 0,
		x: road.pose.x + 5,
		z: road.pose.z,
	};
	road.encounter.actors = [actor];
	assert.equal(projectSteering(road, 0).stopped, "Contact · pedestrian");
	const dock = new Session("couple", standard);
	const trial = projectSteering(dock, -90);
	assert.ok(
		trial.path.slice(1).every((v) => v.trailer === dock.route.target.yaw),
	);
	assert.ok(!canCompare(new Session("prepare", standard)));
});

test("departure marker pins the first threshold crossing, clears with hysteresis and restores the correct stage", () => {
	const s = new Session("corner", standard),
		run = new Recording();
	s.pauseAt("follow");
	s.takeOver();
	const start = s.pose;
	const degrees = [0, 5.9, 6.1, 7, 5.8, 6.7, 1, 6.8];
	for (const d of degrees) {
		s.pose = { ...start, yaw: start.yaw - d * rad };
		capture(run, s);
	}
	const markers = run.events.filter((m) => m.kind === "divergence");
	assert.equal(markers.length, 2);
	assert.equal(markers[0].stage, "follow");
	assert.ok(
		Math.abs(measure(run.seek(markers[0].time).session).bend - 6.1) < 1e-6,
	);
	assert.ok(run.seek(markers[0].time).deviating);
	assert.equal(run.seek(markers[0].time - dt).deviating, false);
	const straight = new Session("straight", standard);
	straight.pose = { ...straight.pose, x: straight.pose.x - 0.58 };
	assert.match(deviation(straight, false).label ?? "", /m beside the example/);
});

test("a fork reproduces a live drivetrain, stalk and challenge at the frame and can diverge independently", () => {
	const s = new Session("corner", standard, "tight", false, "off", {
		site: "blind",
		width: 3.9,
		radius: 8.4,
		crossing: "cyclist",
		seed: 491,
	});
	const run = new Recording();
	s.dynamics.setupTransmission("automatic");
	s.dynamics.grade = 2;
	capture(run, s);
	s.dynamics.select(2, 0, true, false);
	s.toggleIndicator(1);
	for (let i = 0; i < 60; i++) {
		s.tick({ ...reverse, turn: 1 });
		if (i % 2 === 1) run.capture(s, view, dark(), 2 * dt, "keyboard");
	}
	const at = run.duration;
	const begin = {
		pose: { ...s.pose },
		rpm: s.dynamics.rpm,
		gear: s.gear,
		steering: s.steering.copy(),
	};
	assert.equal(s.cancelDirection, 1);
	for (let i = 0; i < 60; i++) {
		s.tick({ ...reverse, turn: -1 });
		capture(run, s);
	}
	const end = { ...s.pose },
		summary = run.summary;
	const fork = run.branch(at);
	assert.equal(fork.time, at);
	// Whoever drives on from the middle has not driven the whole exercise.
	assert.equal(fork.session.driven, "partly");
	assert.equal(fork.record.duration, at);
	assert.deepEqual(fork.session.pose, begin.pose);
	assert.equal(fork.session.dynamics.rpm, begin.rpm);
	assert.equal(fork.session.dynamics.grade, 2);
	assert.equal(fork.session.gear, begin.gear);
	assert.equal(fork.session.gear, "R");
	assert.equal(fork.session.cancelDirection, 1);
	assert.deepEqual(fork.session.steering, begin.steering);
	assert.equal(fork.session.challenge?.id, s.challenge?.id);
	assert.deepEqual(fork.session.route.start, s.route.start);
	assert.ok(fork.record.events.some((x) => x.kind === "gear"));
	for (let i = 0; i < 60; i++) {
		fork.session.tick({ ...reverse, turn: -1 });
		capture(fork.record, fork.session);
	}
	assert.deepEqual(fork.session.pose, end);
	assert.equal(fork.session.indicator, s.indicator);
	fork.session.encounter.actors[0].x += 7;
	fork.session.tick({ ...reverse, turn: 1 });
	capture(fork.record, fork.session);
	assert.deepEqual(run.summary, summary);
	assert.deepEqual(run.seek(run.duration).session.pose, end);
	assert.equal(
		run.seek(at).session.encounter.actors[0].x,
		s.encounter.actors[0].x,
	);
});

test("a drive that goes on from the replay keeps what the instructor has noticed", () => {
	const s = new Session("forward", standard);
	const run = new Recording();
	capture(run, s);
	// Into the turn without a signal, back out of it and in again.
	const { path, turnIn } = s.route;
	s.pose = path.find((p) => p.distance > turnIn - 0.4) ?? s.pose;
	for (const pedal of [0.6, -0.6, 0.6])
		for (let i = 0; i < 2.5 / dt; i++) {
			s.tick({ ...reverse, pedal });
			capture(run, s);
		}
	assert.deepEqual(s.noticed, ["Turned without signalling"]);
	const { session } = run.branch(run.duration);
	assert.deepEqual(session.noticed, s.noticed);
	session.noticed.push("Something else");
	assert.deepEqual(run.branch(run.duration).session.noticed, s.noticed);
});

test("active Solo and inspections cannot branch; a finished Solo reopens only into Guided at a live sample", () => {
	const solo = new Session("corner", standard, "clear", true);
	const run = new Recording();
	solo.spotterRequested = true;
	for (let i = 0; i < 60; i++) {
		solo.tick(reverse);
		capture(run, solo);
	}
	const time = run.duration;
	assert.equal(run.canBranch, false);
	assert.throws(() => run.branch(time), RangeError);
	solo.fail("Practice ended");
	capture(run, solo);
	const fork = run.branch(run.duration);
	assert.equal(fork.time, time);
	assert.equal(fork.session.assessed, false);
	assert.equal(fork.session.outcome, "");
	assert.equal(fork.session.failed, false);
	assert.equal(
		fork.record.events.some((m) => m.kind === "failure"),
		false,
	);
	assert.equal(run.seek(run.duration).session.failed, true);
	const checks = new Recording();
	capture(checks, new Session("prepare", standard));
	assert.equal(checks.canBranch, false);
});

test("fork keeps coupling sequence, brake check and contact flags from that instant", () => {
	const run = new Recording(),
		s = new Session("couple", standard);
	s.rigWork = true;
	s.handleProcedure("Attach breakaway cable");
	s.handleProcedure("Release trailer parking brake");
	capture(run, s);
	const at = run.duration;
	while (s.rigWork) s.handleProcedure(s.procedure.available[0]);
	s.brakeStarted = s.brakeHeld = true;
	s.blockedDirection = -1;
	capture(run, s);
	const initial = run.branch(at).session;
	assert.equal(initial.procedureErrors, 1);
	assert.deepEqual(
		[...initial.procedure.done],
		["Release trailer parking brake"],
	);
	assert.ok(initial.rigWork && !initial.attached);
	const brake = run.branch(run.duration).session;
	assert.ok(
		brake.brakeStarted && brake.brakeHeld && brake.brakeTest && brake.attached,
	);
	assert.equal(brake.blockedDirection, -1);
});

test("projection follows the selected gear from rest and actual travel during rollback", () => {
	const s = new Session("corner", standard);
	s.dynamics.setupTransmission("automatic");
	for (const [index, expected] of [
		[4, 1],
		[2, -1],
		[4, 1],
	]) {
		assert.equal(s.dynamics.select(index, 0, true, false), "");
		assert.equal(s.travelDirection, expected);
		assert.equal(projectSteering(s, 0).direction, expected);
		s.speed = -expected * 0.15;
		assert.equal(projectSteering(s, 0).direction, -expected);
		s.speed = 0;
	}
	s.dynamics.setupTransmission("manual");
	for (const [index, expected] of [
		[2, -1],
		[3, 1],
		[4, 1],
	]) {
		s.dynamics.select(index, 0, true, true);
		assert.equal(s.travelDirection, expected);
	}
});
