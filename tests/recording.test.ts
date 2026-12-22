import assert from "node:assert/strict";
import test from "node:test";
import { clearance, kerbGap } from "../src/clearance.ts";
import { coaching } from "../src/coaching.ts";
import { cornerRadius, halfRoad } from "../src/course.ts";
import { dark } from "../src/lights.ts";
import { ballTrailerGap } from "../src/parking.ts";
import { restoreSetup } from "../src/preferences.ts";
import { Recording } from "../src/recording.ts";
import type { View } from "../src/render.ts";
import { dt, lock, outline, rad, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";
import type { Actor } from "../src/traffic.ts";

const view: View = {
	yaw: 0,
	pitch: 0,
	lean: false,
	walk: false,
	focus: 0,
	zoom: 8.1,
};
const still = { turn: 0, pedal: 0, brake: false, slow: false };
function close(a: number, b: number) {
	assert.ok(Math.abs(a - b) < 1e-8, `${a} vs ${b}`);
}

test("replay trims idle time, skips the demonstration and preserves the handover", () => {
	const s = new Session("corner", standard);
	const run = new Recording();
	for (let i = 0; i < 20; i++) run.capture(s, view, dark(), 2);
	assert.equal(run.ready, false);
	s.pauseAt("follow");
	run.capture(s, view, dark(), 9);
	assert.equal(run.duration, 0);
	s.takeOver();
	const mine = new Recording();
	mine.capture(s, view, dark(), 0);
	const start = { ...s.pose };
	s.tick({ ...still, pedal: -1 });
	mine.capture(s, view, dark(), dt, "keyboard");
	assert.equal(mine.duration, dt);
	assert.deepEqual(mine.seek(0).session.pose, start);
	assert.ok(mine.seek(dt).session.speed < 0);
});

test("a lamp test is no drive to watch, but the first centimetre is", () => {
	const s = new Session("prepare", standard);
	const run = new Recording();
	for (const beam of [false, true, true])
		run.capture(s, view, { ...dark(), beam }, 1);
	assert.equal(run.ready, true);
	assert.equal(run.moved, false);
	const drive = new Session("corner", standard);
	const mine = new Recording();
	mine.capture(drive, view, dark(), 0);
	drive.tick({ ...still, pedal: -1 });
	mine.capture(drive, view, dark(), dt, "keyboard");
	assert.equal(mine.moved, true);
});

test("seeking restores one coherent frame, including a dark indicator phase, rain, actor and head pose", () => {
	const s = new Session("drive", standard, "tight", true, "mixed");
	const setup = restoreSetup(null);
	const camera: View = {
		...view,
		weather: "rain",
		wiperPhase: 0.44,
		wiperElapsed: 0.2,
		setup,
		eyePose: [0.02, 0, 0, -0.23, 0.12, 0],
	};
	const run = new Recording();
	run.capture(s, camera, dark(), 0);
	s.toggleIndicator(-1);
	s.tick({ ...still, turn: -1, pedal: 1 });
	camera.lean = true;
	run.capture(s, camera, { ...dark(), signal: -1 }, 0.1, "gamepad");
	for (let i = 0; i < 42; i++) s.tick({ ...still, turn: 1, pedal: 1 });
	const saved = structuredClone({
		pose: s.pose,
		wheels: s.wheels,
		actors: s.encounter.actors,
	});
	const speed = s.speed,
		rpm = s.dynamics.rpm,
		steer = s.steer;
	run.capture(s, camera, dark(), 0.35);
	const at = run.duration;
	s.encounter.actors[0].z += 8;
	camera.lean = false;
	camera.wiperPhase = 0.9;
	if (camera.eyePose) camera.eyePose[0] = -0.5;
	setup.view.leftPitch = -5;
	s.toggleIndicator(-1);
	s.tick({ ...still, brake: true });
	run.capture(s, camera, { ...dark(), brake: true }, 0.2);
	const playback = run.seek(at);
	assert.equal(playback.session.speed, speed);
	assert.equal(playback.session.dynamics.rpm, rpm);
	assert.equal(playback.session.steer, steer);
	assert.deepEqual(playback.session.pose, saved.pose);
	assert.deepEqual(playback.session.wheels, saved.wheels);
	assert.deepEqual(playback.view.actors, saved.actors);
	assert.equal(playback.view.eyePose?.[0], 0.02);
	assert.equal(playback.view.setup?.view.leftPitch, 0);
	assert.ok(playback.view.lean);
	assert.equal(playback.view.wiperPhase, 0.44);
	assert.equal(playback.session.indicator, -1);
	assert.equal(playback.lights.signal, 0);
	const seen = (kind: string) =>
		run.events.filter((e) => e.kind === kind).length;
	assert.equal(seen("signal"), 1);
	assert.equal(seen("brake"), 1);
	assert.equal(run.summary.input, "gamepad");
	assert.ok(run.events.some((e) => e.kind === "settings"));
	assert.ok(run.events.some((e) => e.kind === "cancel"));
	// Deliberate mutations on the isolated projection cannot corrupt the
	// recording, parked vehicles, live attempt or a later seek.
	const liveX = s.pose.x;
	playback.session.pose.x = 999;
	playback.session.wheels.car[0] = 999;
	playback.session.log.right = true;
	playback.session.dynamics.rpm = 0;
	assert.equal(s.pose.x, liveX);
	assert.equal(s.log.right, false);
	assert.deepEqual(run.seek(at).session.pose, saved.pose);
	assert.deepEqual(run.seek(at).session.wheels, saved.wheels);
	assert.equal(run.seek(at).session.dynamics.rpm, rpm);
	assert.deepEqual(run.seek(-10).session.pose, s.route.start);
	assert.ok(run.seek(99).lights.brake);
});

test("rewind removes the old branch including corrections, signal events and contacts", () => {
	const s = new Session("corner", standard);
	const run = new Recording();
	run.capture(s, view, dark(), 0);
	for (let i = 0; i < 600; i++) {
		if (i === 420) s.toggleIndicator(-1);
		s.tick({ ...still, pedal: i < 420 ? -1 : 1 });
		run.capture(s, view, dark(), dt, "keyboard");
	}
	assert.equal(run.summary.corrections, 1);
	const correction = run.events.find((e) => e.kind === "correction");
	assert.ok(correction);
	assert.equal(run.seek(correction.time).session.corrections, 1);
	assert.ok(run.seek(correction.time).session.speed > 0);
	s.rewind();
	run.rewind(s);
	assert.ok(run.duration < correction.time);
	assert.equal(run.summary.corrections, 0);
	assert.ok(
		!run.events.some((e) => e.kind === "correction" || e.kind === "signal"),
	);
	run.capture(s, view, dark(), dt);
	assert.deepEqual(run.seek(run.duration).session.pose, s.pose);
});

test("a Solo impact and a missed signal cue the preceding three seconds and freeze the end", () => {
	const s = new Session("straight", standard, "clear", true);
	const run = new Recording();
	run.capture(s, view, dark(), 0);
	for (let i = 0; i < 2400 && !s.outcome; i++) {
		s.tick({ ...still, pedal: -1, turn: i < 18 ? -1 : 0 });
		run.capture(s, view, dark(), dt, "keyboard");
	}
	assert.ok(s.failed && s.contact.includes("kerb"));
	assert.equal(run.summary.contacts, 1);
	assert.equal(run.summary.minClearance, 0);
	assert.equal(run.seek(run.duration).session.outcome, s.outcome);
	assert.equal(run.startTime, Math.max(0, run.duration - 3));
	assert.equal(run.events.filter((e) => e.kind === "contact").length, 1);
	const end = run.duration;
	run.capture(s, view, dark(), 3);
	assert.equal(run.duration, end);
	const town = new Session("drive", standard);
	const road = new Recording();
	road.capture(town, view, dark(), 0);
	town.toggleIndicator(-1);
	road.capture(town, view, dark(), 6);
	town.log.left = true;
	town.log.right = true;
	town.fail("Signal right before pulling in towards the bay.");
	road.capture(town, view, dark(), 1);
	assert.equal(road.startTime, 4);
	assert.equal(road.events.filter((e) => e.kind === "check").length, 2);
	assert.equal(road.events.at(-1)?.kind, "failure");
});

test("the active hitch and checklist restore on either side of successful uncoupling", () => {
	const s = new Session("uncouple", standard);
	const run = new Recording();
	run.capture(s, { ...view, walk: true }, dark(), 0);
	while (s.rigWork) {
		s.handleProcedure(s.procedure.available[0]);
		run.capture(s, { ...view, walk: s.rigWork }, dark(), 1);
	}
	const earlier = run.seek(2);
	assert.ok(earlier.session.rigWork && earlier.session.attached);
	assert.equal(earlier.session.procedure.done.size, 2);
	const final = run.seek(run.duration);
	assert.ok(final.session.procedure.complete);
	assert.ok(!final.session.attached);
	assert.equal(final.session.gear, "P");
	assert.equal(run.events.at(-1)?.kind, "finish");
	assert.ok(s.procedure.complete);
});

test("overshoots are counted once per stable steering target", () => {
	const s = new Session("point", standard);
	const run = new Recording();
	run.capture(s, view, dark(), 0);
	for (const position of [90, 120, 151, 170]) {
		s.steer = (position * rad) / 15;
		run.capture(s, view, dark(), 0.2, "keyboard");
	}
	assert.equal(run.summary.overshoots, 1);
	s.steer = lock;
	run.capture(s, view, dark(), 0.5, "pointer");
	assert.equal(run.summary.overshoots, 1);
	assert.equal(run.summary.input, "mixed");
});

test("recovery steering across a retired target does not count as an overshoot", () => {
	const s = new Session("corner", standard);
	const run = new Recording();
	s.pose = { ...s.pose, trailer: s.pose.trailer - 0.125 };
	for (const position of [266, 346]) {
		s.steer = (position * rad) / 15;
		assert.ok(coaching(s).part < 0);
		run.capture(s, view, dark(), 0.15, "keyboard");
	}
	assert.equal(run.summary.overshoots, 0);
});

test("kerb clearance uses the full edge tangent and both sets of towing mirrors affect actual gaps", () => {
	const radius = cornerRadius + 0.38,
		soft = halfRoad + cornerRadius;
	const x = -soft + (radius + 1) / Math.SQRT2;
	close(kerbGap(outline({ x, z: -x, yaw: Math.PI / 4 }, 3, 1, 1)), 0.38);
	const s = new Session("corner", { ...standard });
	s.pose = { x: 0, z: -17, yaw: 0, trailer: 0 };
	const other = { x: -2.8, z: -17, yaw: 0 };
	s.parkedVehicles = [other];
	close(clearance(s).distance ?? -1, 2.8 - 2 * 1.1655);
	s.d.extendedMirrors = true;
	close(clearance(s).distance ?? -1, 2.8 - 1.48 - 1.1655);
	s.parkedVehicles = [];
	const actor: Actor = { ...other, kind: "car", travel: 6, speed: 1 };
	close(clearance(s, [actor]).distance ?? -1, 2.8 - 1.48 - 1.1655);
	const walker: Actor = {
		...actor,
		kind: "pedestrian",
		x: 1.75,
		z: other.z - standard.wheelbase + 0.6,
	};
	assert.equal(clearance(s, [walker]).distance, 0);
	const trailer = { x: 0, yaw: 0, z: 0 };
	const tow = { x: standard.width / 2, z: 0.79 };
	assert.ok(ballTrailerGap(tow, trailer, standard) > 0);
	assert.ok(
		ballTrailerGap(tow, trailer, { ...standard, trailerType: "horse" }) < 0,
	);
});

test("long attempts retain the exact minimum and marked events even when intermediate frames are thinned", () => {
	const run = new Recording();
	const s = new Session("corner", standard);
	run.capture(s, view, dark(), 0);
	for (let i = 0; i < 12100; i++) {
		if (i === 1331) s.toggleIndicator(1);
		s.pose = { x: i === 2542 ? 3.5 : 0, z: -17, yaw: 0, trailer: 0 };
		s.elapsed += 1 / 60;
		run.capture(s, view, dark(), 1 / 60, "keyboard");
	}
	const nearest = run.events.find((e) => e.kind === "clearance");
	const signal = run.events.find((e) => e.kind === "signal");
	assert.ok(nearest && signal);
	close(run.duration, 12100 / 60);
	close(run.summary.minClearance ?? -1, halfRoad - standard.width / 2 - 3.5);
	assert.equal(run.seek(nearest.time).clearance, run.summary.minClearance);
	assert.equal(run.seek(signal.time).session.indicator, 1);
	const last = run.seek(run.duration);
	assert.ok(
		last.clearance !== null &&
			last.minClearance !== null &&
			last.clearance > last.minClearance,
	);
});

test("branching a coupling replay preserves earlier procedure slips", () => {
	const s = new Session("uncouple", standard);
	const run = new Recording();
	run.capture(s, { ...view, walk: true }, dark(), 0);
	s.handleProcedure("Open coupling");
	assert.equal(s.procedure.slips.length, 1);
	run.capture(s, { ...view, walk: true }, dark(), 0.5);
	const forked = run.branch(run.duration);
	assert.deepEqual(forked.session.procedure.slips, s.procedure.slips);
});
