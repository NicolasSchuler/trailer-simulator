import assert from "node:assert/strict";
import test from "node:test";
import { coaching } from "../src/coaching.ts";
import type { Course } from "../src/course.ts";
import { Pace } from "../src/pace.ts";
import { trailerProfiles } from "../src/profile.ts";
import { clamp, dt, handwheelDegrees, rad, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";

const idle = { turn: 0, brake: false, slow: false, pedal: 0 };

// A learner at the keyboard: sees the mark `late` seconds too late, taps about
// as long as the gap needs, and taps again.
function learn(course: Course, kind: keyof typeof trailerProfiles, late = 0.6) {
	const s = new Session(course, trailerProfiles[kind].d);
	const pace = new Pace();
	const wheel = 24 * rad; // per second under a held key
	const seen: { aim: number; stop: boolean }[] = [];
	let turn = 0;
	let until = 0;
	let next = 0;
	for (let i = 0; i < 80 / dt && !s.outcome && !s.contact; i++) {
		const t = i * dt;
		const { aim, stop } = coaching(s);
		seen.push({ aim: aim ?? s.steer, stop: !!stop });
		const then = seen[Math.max(0, i - Math.round(late / dt))];
		if (t >= next) {
			const gap = then.aim - s.steer;
			const tap = clamp(Math.abs(gap) / wheel, 0, 0.6);
			turn = Math.abs(gap) < 1.4 * rad ? 0 : Math.sign(gap);
			until = t + tap;
			next = t + Math.max(tap, 0.15) + 0.1;
		}
		s.tick(
			pace.follow(s, {
				...idle,
				pedal: then.stop ? 0 : s.travelDirection,
				brake: then.stop,
				turn: t < until ? turn : 0,
			}),
		);
	}
	return s.outcome || s.contact || "not finished";
}

test("a learner who reacts late still gets round the corner, with every trailer", () => {
	const failed: string[] = [];
	for (const kind of Object.keys(trailerProfiles) as "box"[])
		for (const course of ["corner", "forward"] as const) {
			const result = learn(course, kind);
			if (result !== "Target reached")
				failed.push(`${course}, ${kind}: ${result}`);
		}
	assert.deepEqual(failed, []);
});

// Speed in m/s after the command has been held for some seconds.
function speed(
	course: Course,
	command: object,
	change = (_: Session) => {},
	seconds = 3,
) {
	const s = new Session(course, standard);
	s.contactAt = () => "";
	change(s);
	const pace = new Pace();
	for (let i = 0; i < seconds / dt; i++) {
		s.tick(pace.follow(s, { ...idle, ...command }));
		s.outcome = "";
	}
	return Math.abs(s.speed);
}
const near = (actual: number, expected: number) =>
	assert.ok(Math.abs(actual - expected) < 0.04, `${actual} m/s`);

test("the car rolls slowly in reverse, and slower still while the hands turn the wheel", () => {
	near(speed("corner", { pedal: -1 }), 0.65);
	const weaving = (s: Session) => {
		const { tick } = s;
		let i = 0;
		// Left and right in turns, so that the wheel never meets its stop.
		s.tick = (c) =>
			tick.call(s, { ...c, turn: Math.floor(i++ * dt * 2) % 2 ? 1 : -1 });
	};
	assert.ok(speed("corner", { pedal: -1 }, weaving) < 0.4);
	near(speed("corner", { pedal: -1, slow: true }), 0.25);
	near(speed("forward", { pedal: 1 }), 1.65);
	near(speed("point", { pedal: -1 }), 0.43);
});

test("the car waits for a wheel that is far from the visible mark", () => {
	const rolls = (gap: number, seen = true) => {
		const s = new Session("corner", standard);
		s.contactAt = () => "";
		const pace = new Pace();
		const aim = seen ? s.steer + gap * rad : null;
		for (let i = 0; i < 3 / dt; i++) {
			s.tick(pace.follow(s, { ...idle, pedal: -1 }, aim));
			s.outcome = "";
		}
		// Whoever wonders why the car is so slow can read it in the gauge.
		assert.equal(pace.waiting, seen && gap > 8);
		return Math.abs(s.speed);
	};
	const usual = rolls(0);
	assert.ok(rolls(12) < usual / 4, `${rolls(12)} of ${usual} m/s`);
	near(rolls(3), usual);
	near(rolls(12, false), usual); // whoever steers alone sets the pace as well
});

test("gears, the town drive and a light foot set their own speed", () => {
	near(speed("drive", { pedal: 1 }, undefined, 5), 2.36);
	near(speed("corner", { pedal: -0.5 }), 0.32);
	const s = new Session("corner", standard);
	s.dynamics.setupTransmission("automatic");
	s.dynamics.select(2, 0, true, false);
	const command = { ...idle, pedal: -1 };
	assert.equal(new Pace().follow(s, command), command);
});

for (const [course, shortest, longest] of [
	["corner", 35, 60],
	["forward", 20, 40],
	["couple", 12, 30],
] as const)
	test(`the example of ${course} drives like a calm driver, with every trailer`, () => {
		for (const [kind, { d }] of Object.entries(trailerProfiles)) {
			const s = new Session(course, d);
			s.demo(0);
			s.playing = true;
			let fastest = 0;
			let harshest = 0;
			let seconds = 0;
			for (; s.playing && seconds < 90; seconds += dt) {
				const { speed, pose } = s;
				s.tick(idle);
				fastest = Math.max(fastest, Math.abs(s.steering.rate));
				if (speed && s.speed)
					harshest = Math.max(harshest, Math.abs(s.speed - speed) / dt);
				assert.equal(s.contactAt(pose), "", kind);
				assert.ok(coaching(s).part >= 0, `${kind}: ${coaching(s).title}`);
			}
			const rim = handwheelDegrees(fastest);
			assert.ok(rim < 200, `${kind}: ${rim}° a second at the rim`);
			assert.ok(harshest < 2, `${kind}: ${harshest} m/s²`);
			assert.ok(seconds > shortest && seconds < longest, `${kind}: ${seconds}`);
			assert.equal(s.speed, 0);
			assert.equal(Math.round(s.playhead), s.end);
			assert.ok(coaching(s).stop, kind);
		}
	});

test("the example signals before it turns right, and no longer than that", () => {
	const s = new Session("forward", standard);
	for (const [moment, side] of [
		["turnIn", 1],
		["align", 0],
	] as const) {
		s.pauseAt(moment);
		assert.equal(s.indicator, side, moment);
	}
});
