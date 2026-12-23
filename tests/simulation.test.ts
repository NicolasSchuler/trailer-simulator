import assert from "node:assert/strict";
import test from "node:test";
import { checks, Inspection } from "../src/checks.ts";
import { coaching } from "../src/coaching.ts";
import { collision } from "../src/course.ts";
import { Guides } from "../src/guides.ts";
import { controller } from "../src/input.ts";
import { dark, illuminate, lamps, stopLamps } from "../src/lights.ts";
import { blocked } from "../src/parking.ts";
import { Procedure } from "../src/procedure.ts";
import {
	advance,
	axle,
	ball,
	dt,
	offset,
	type Rig,
	standard,
} from "../src/rig.ts";
import { type Command, Session } from "../src/session.ts";

const zero: Rig = { x: 0, z: 0, yaw: 0, trailer: 0 };
const neutral = { pedal: 0, turn: 0, brake: false, slow: false };
function drive(s: Session, command: Partial<Command>, seconds: number) {
	for (let n = 0; n < Math.round(seconds / dt); n++)
		s.tick({ ...neutral, ...command });
}
test("car travels on its geometric circle, hitch stays closed, trailer wheels do not slip sideways", () => {
	let p = zero;
	const steer = 0.34;
	const radius = standard.wheelbase / Math.tan(steer);
	const travel = 0.006;
	for (let i = 0; i < 1650; i++) {
		const prev = axle(p, standard);
		p = advance(p, steer, travel, standard);
		const a = axle(p, standard);
		const coupler = offset(a, 0, -standard.drawbar);
		const hitch = ball(p, standard);
		assert.ok(Math.hypot(hitch.x - coupler.x, hitch.z - coupler.z) < 1e-10);
		assert.ok(Math.abs(Math.hypot(p.x - radius, p.z) - radius) < 1e-9);
		const mid = (prev.yaw + a.yaw) / 2;
		assert.ok(
			Math.abs(
				(a.x - prev.x) * Math.cos(mid) + (a.z - prev.z) * Math.sin(mid),
			) < 1e-8,
		);
	}
});
test("right lock initiates a left reverse, shorter trailers react sooner and the same steps reverse exactly", () => {
	const move = (drawbar: number) => {
		let p = zero;
		for (let i = 0; i < 150; i++)
			p = advance(p, 0.22, -0.01, { ...standard, drawbar });
		return p;
	};
	const short = move(2.4),
		regular = move(standard.drawbar);
	assert.ok(
		short.trailer > regular.trailer && regular.trailer > 0 && regular.yaw < 0,
	);
	assert.ok(axle(regular, standard).x < 0);
	let p = regular;
	for (let i = 0; i < 150; i++) p = advance(p, 0.22, 0.01, standard);
	assert.ok(Math.hypot(p.x, p.z, p.yaw, p.trailer) < 1e-10);
});
test("replay actual sample inputs, not stored results, to every street goal", () => {
	for (const name of ["corner", "straight", "forward"] as const)
		for (const drawbar of [2.4, 3.1, 3.9]) {
			const s = new Session(name, { ...standard, drawbar }, "tight");
			const r = s.route;
			for (let i = 1; i < r.path.length; i++) {
				const before = r.path[i - 1];
				s.pose = advance(s.pose, before.steer, r.direction * 0.02, s.d);
				const now = r.path[i];
				assert.ok(
					Math.hypot(
						now.x - s.pose.x,
						now.z - s.pose.z,
						now.trailer - s.pose.trailer,
					) < 1e-7,
				);
				assert.equal(collision(s.pose, s.d), "");
				assert.equal(blocked(s.pose, s.d, s.parkedVehicles), "");
			}
			assert.ok(s.result.done);
		}
});
test("the actual driver needs to stop, and can complete a reverse without an automatic steering input", () => {
	const s = new Session("straight", standard);
	drive(s, { pedal: -1 }, 11.45);
	assert.equal(s.outcome, "");
	assert.ok(s.result.done);
	drive(s, { brake: true }, 1);
	assert.equal(s.outcome, "Target reached");
});
test("the three demonstrations pause at the actual steering changes for each rig", () => {
	for (const drawbar of [2.4, 3.1, 3.9]) {
		const s = new Session("corner", { ...standard, drawbar });
		for (const [cue, title] of [
			["turnIn", "Point the trailer"],
			["follow", "Follow the trailer"],
			["align", "Straighten the rig"],
		] as const) {
			s.playing = true;
			s.pauseAt(cue);
			assert.ok(s.watching && !s.playing);
			assert.ok(Math.abs(s.route[cue] + s.distance) < 0.021);
			assert.equal(coaching(s).title, title);
			if (cue === "turnIn") assert.ok(s.steer > 0);
			else assert.ok(s.steer < 0);
			const before = s.pose;
			s.takeOver();
			drive(s, {}, 0.1);
			assert.deepEqual(s.pose, before);
		}
	}
});
test("the corner demo hands over at the exact bend and feedback can guide a manual run", () => {
	const s = new Session("corner", standard, "tight");
	s.demo(532);
	const before = s.pose;
	s.takeOver();
	drive(s, {}, 0.1);
	assert.deepEqual(s.pose, before);
	assert.equal(s.speed, 0);
	let reached = false;
	for (let i = 0; i < 3800; i++) {
		if (i % 10 === 0) reached = s.result.done;
		s.tick({
			...neutral,
			steerTo: s.goalSteering,
			pedal: reached ? 0 : -1,
			brake: reached,
		});
		if (s.outcome) break;
	}
	assert.equal(s.strikes, 0);
	assert.equal(s.outcome, "Target reached");
});
test("seeking, taking over and rewinding preserve the odometers of all six wheels", () => {
	const s = new Session("corner", standard);
	s.pauseAt("follow");
	const expected = structuredClone(s.wheels);
	assert.notEqual(expected.trailer[0], expected.trailer[1]);
	s.pauseAt("align");
	assert.notDeepEqual(s.wheels, expected);
	s.pauseAt("turnIn");
	s.pauseAt("follow");
	assert.deepEqual(s.wheels, expected);
	s.takeOver();
	drive(s, { pedal: -1 }, 0.6);
	assert.notDeepEqual(s.wheels, expected);
	s.rewind();
	assert.deepEqual(s.wheels, expected);
});
test("unattached trailer stays put and the projected ball path stops at the drawbar", () => {
	const s = new Session("couple", standard);
	const guide = new Guides();
	// Take the final straight metre of the offset approach.
	s.pose = s.route.path.at(-51) ?? s.pose;
	s.steer = 0;
	const socketZ = ball(s.pose, s.d).z + s.dock.back;
	guide.update(s);
	for (const { geo, coords } of guide.bands) {
		const index = geo.getIndex();
		assert.ok(index && geo.drawRange.count > 0);
		let farthest = -Infinity;
		for (let i = 0; i < geo.drawRange.count; i++) {
			farthest = Math.max(farthest, coords.getZ(index.getX(i)));
		}
		assert.ok(farthest <= socketZ + 0.05 && farthest > socketZ - 0.22);
	}
	drive(s, { pedal: -1 }, 2);
	assert.equal(s.contact, "Drawbar reached");
	assert.deepEqual(s.wheels.trailer, [0, 0]);
	assert.ok(s.wheels.car[0] < -1);
	guide.update(s);
	assert.ok(guide.bands.every(({ geo }) => geo.drawRange.count === 0));
});
test("three pull-ups allowed, fourth stops the attempt and a new session resets it", () => {
	const s = new Session("corner", standard, "clear", true);
	s.spotterRequested = true;
	for (let i = 1; i <= 4; i++) {
		drive(s, { pedal: -1 }, 0.6);
		drive(s, {}, 0.4);
		drive(s, { pedal: 1 }, 0.25);
		drive(s, {}, 0.3);
		drive(s, { pedal: 1 }, 0.22);
		drive(s, {}, 0.2);
		assert.equal(s.corrections, i);
		assert.equal(s.failed, i === 4);
	}
	assert.equal(s.outcome, "Fourth forward correction");
	s.rewind();
	assert.equal(s.outcome, "Fourth forward correction");
	assert.equal(s.speed, 0);
	assert.equal(new Session("corner", standard).corrections, 0);
});
test("the left reverse begins with a spotter and a look to both sides", () => {
	const s = new Session("corner", standard);
	s.spotterRequested = false; // as the simulator starts it
	assert.equal(coaching(s).title, "Ask for a spotter");
	drive(s, { pedal: -1 }, 1);
	assert.equal(s.distance, 0);
	s.spotterRequested = true;
	assert.equal(coaching(s).title, "Look round first");
	s.look = -1.2;
	s.tick(neutral);
	assert.equal(coaching(s).title, "Look round first");
	s.look = 1.2;
	s.tick(neutral);
	assert.notEqual(coaching(s).title, "Look round first");

	const slip = "Turned in without looking round";
	for (const looks of [true, false]) {
		const run = new Session("corner", standard, "clear", true);
		run.spotterRequested = true;
		run.seenLeft = run.seenRight = looks;
		drive(run, { pedal: -1 }, 12);
		assert.equal(run.noticed.includes(slip), !looks);
	}

	// Taking over a demonstration from the very start counts as a fresh run.
	const fresh = new Session("corner", standard);
	fresh.marked = true;
	fresh.demo(0);
	fresh.takeOver();
	assert.equal(fresh.driven, "whole");
	assert.equal(fresh.marked, false);
});

test("a contact ends solo reverse, guided practice can move away or rewind", () => {
	for (const assessed of [true, false]) {
		const s = new Session("corner", standard, "clear", assessed);
		s.spotterRequested = true;
		drive(s, { pedal: -1, turn: 1 }, 8);
		assert.equal(s.failed, assessed);
		assert.equal(s.strikes, 1);
		if (!assessed) {
			s.rewind();
			assert.equal(s.contact, "");
			assert.equal(s.speed, 0);
		}
	}
});
test("the stop lamps track braking to a stop, including an opposite pedal request", () => {
	for (const speed of [-1, 1]) {
		assert.ok(stopLamps(speed, -speed, false, false));
		assert.ok(stopLamps(speed, 0, false, false));
		assert.ok(!stopLamps(speed, speed, false, false));
		assert.ok(!stopLamps(speed, 0, false, true));
		assert.ok(stopLamps(speed, speed, false, false, -1.55 * speed));
		assert.ok(!stopLamps(speed, speed, false, false, 1.55 * speed));
		assert.ok(!stopLamps(speed, speed, false, false, -1.1 * speed));
		assert.ok(!stopLamps(speed, speed, false, true, -1.55 * speed));
	}
	assert.ok(stopLamps(0, 0, true, false));
	assert.ok(!stopLamps(0, 0, false, false));
});
test("a lamp must burn before anybody can judge it, and without the plug it stays dark", () => {
	const inspection = new Inspection();
	const bank = lamps();
	for (const step of checks) {
		if (step.lamp) {
			assert.equal(inspection.judge(true), undefined);
			inspection.active = true;
			illuminate(bank, inspection.lamps(), true, false);
			assert.ok(Object.values(bank).some((m) => m.emissiveIntensity > 0));
			illuminate(bank, inspection.lamps(), false, false);
			assert.ok(Object.values(bank).every((m) => m.emissiveIntensity === 0));
		}
		assert.ok(inspection.judge(true));
	}
	assert.ok(inspection.complete);
	illuminate(
		bank,
		{ ...dark(), beam: true, brake: true, signal: -1, reverse: true },
		true,
		false,
	);
	assert.ok(bank.brake.emissiveIntensity > bank.tail.emissiveIntensity);
	assert.ok(bank.left.emissiveIntensity > 0 && !bank.right.emissiveIntensity);
	assert.ok(bank.reverse.emissiveIntensity > 0);
});
test("coupling sequence rejects early operations and excludes already completed steps", () => {
	const p = new Procedure(true);
	assert.equal(p.choose("Connect electrics"), false);
	for (const stage of p.stages) {
		for (const item of [...stage].reverse()) {
			assert.equal(p.choose(item), true);
			assert.ok(!p.available.includes(item));
		}
	}
	assert.equal(p.complete, true);

	// Uncoupling rejects raising the drawbar until the coupling is opened and cables are detached.
	const u = new Procedure(false);
	assert.equal(u.choose("Secure tow car"), true);
	assert.equal(u.choose("Apply trailer brake and chocks"), true);
	assert.equal(u.choose("Lower jockey wheel"), true);
	assert.equal(u.choose("Raise drawbar"), false);
	assert.equal(u.choose("Open coupling"), true);
	assert.equal(u.choose("Raise drawbar"), false);
	assert.equal(u.choose("Disconnect electrics"), true);
	assert.equal(u.choose("Detach breakaway cable"), true);
	assert.equal(u.choose("Raise drawbar"), true);
	assert.equal(u.complete, true);
});

test("engaging coupling smoothly eases the trailer onto the tow ball over 0.4 s", () => {
	const s = new Session("couple", standard);
	const end = s.route.path.at(-1);
	assert.ok(end);
	// Park 12 cm short and 8 cm off-centre within nearHitch range.
	s.pose = { ...end, x: end.x + 0.08, z: end.z - 0.12 };
	assert.ok(s.nearHitch && s.stepOut());
	s.handleProcedure("Release trailer parking brake");
	s.handleProcedure("Engage coupling");
	assert.equal(s.attached, true);
	assert.equal(s.couplingProgress, 0);
	const coupled = axle(s.pose, s.d);
	assert.deepEqual(s.trailerPose, s.route.target);
	drive(s, {}, 0.2);
	assert.ok(s.couplingProgress > 0.45 && s.couplingProgress < 0.55);
	const mid = s.trailerPose;
	assert.ok(
		Math.hypot(mid.x - coupled.x, mid.z - coupled.z) <
			Math.hypot(s.route.target.x - coupled.x, s.route.target.z - coupled.z) *
				0.6,
	);
	drive(s, {}, 0.25);
	assert.equal(s.couplingProgress, 1);
	assert.deepEqual(s.trailerPose, coupled);
});
test("the indicated steering reaches the socket at both speeds with the wheel’s real rate limit", () => {
	for (const drawbar of [2.4, 3.1, 3.9]) {
		for (const slow of [false, true]) {
			const s = new Session("couple", { ...standard, drawbar });
			const stopDistance = slow ? 0.095 : 0.15;
			for (let n = 0; n < 20 / dt && s.dock.back > stopDistance; n++) {
				s.tick({ ...neutral, slow, pedal: -1, steerTo: s.goalSteering });
			}
			drive(s, { brake: true }, 0.5);
			assert.ok(s.nearHitch);
			assert.equal(s.strikes, 0);
			assert.ok(Math.abs(s.dock.lateral) < 0.01);
		}
	}
});
test("docking works from its offset, operation requires a stationary pose and brake check requires an in-range onset", () => {
	const s = new Session("couple", standard);
	assert.ok(!s.nearHitch);
	const path = s.route.path;
	for (const sample of path.slice(0, -1))
		s.pose = advance(s.pose, sample.steer, -0.02, s.d);
	s.speed = -0.01;
	assert.ok(!s.nearHitch);
	s.speed = 0;
	assert.ok(s.nearHitch);
	assert.equal(coaching(s).title, "At the hitch");
	assert.ok(s.stepOut());
	for (const action of s.procedure.stages.flat()) s.handleProcedure(action);
	assert.ok(s.brakeTest && s.attached);
	for (const [kmh, broken] of [
		[8.49, false],
		[4, false],
		[6, true],
		[6, false],
	] as const) {
		drive(s, {}, 0.1);
		s.speed = kmh / 3.6;
		if (broken) {
			drive(s, { brake: true }, 0.2);
			drive(s, {}, 0.04);
		}
		drive(s, { brake: true }, 1);
		assert.equal(s.outcome, kmh === 6 && !broken ? "Brake check complete" : "");
	}
});
test("standard gamepad uses analog axes, trigger direction, dead zone, brake and mirror shoulders", () => {
	const pad = {
		axes: [0.61, 0, -0.074, 0.96],
		buttons: Array.from({ length: 16 }, (_, i) => ({
			value: [0, 4].includes(i) ? 1 : i === 6 ? 0.63 : 0,
		})),
	};
	const input = controller(pad);
	assert.equal(input.pedal, -0.63);
	assert.equal(input.brake, true);
	assert.equal(input.focus, -1);
	assert.ok(input.steer > 0.5 && input.steer < 0.61);
	assert.ok(input.look === 0);
	assert.ok(input.pitch > 0.9);
});
test("entering a demo clears stale contact, blocked direction and instructor brake", () => {
	const s = new Session("corner", standard);
	s.contact = "Trailer at the kerb";
	s.blockedDirection = -1;
	s.direction = 1;
	s.instructorBrake = true;
	s.pauseAt("turnIn");
	assert.equal(s.contact, "");
	assert.equal(s.blockedDirection, 0);
	assert.equal(s.direction, -1);
	assert.equal(s.instructorBrake, false);
	s.takeOver();
	s.tick({ ...neutral, pedal: -1 });
	assert.ok(s.speed < 0);
});
