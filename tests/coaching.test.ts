import assert from "node:assert/strict";
import test from "node:test";
import { saysTheWay } from "../src/coach-card.ts";
import { coaching } from "../src/coaching.ts";
import { dt, handwheelDegrees, lock, rad, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";
import { onAim } from "../src/words.ts";

function reverse(s: Session, seconds: number, turn = 0) {
	for (let i = 0; i < Math.round(seconds / dt); i++)
		s.tick({ pedal: -1, brake: false, slow: false, turn });
}

test("an aligned trailer with a turned steering wheel needs centring before the approach", () => {
	for (const course of ["corner", "forward", "straight"] as const) {
		const s = new Session(course, standard);
		for (const dir of [-1, 1]) {
			s.steer = dir * lock;
			assert.match(coaching(s).wheel ?? "", /centre/, course);
		}
		s.steer = 0;
		assert.equal(coaching(s).wheel, "Keep the wheel straight.", course);
	}
});

// No advice for reversing any more: either stop, or go the other way.
function expectRecovery(s: Session) {
	const cue = coaching(s);
	const message = `${cue.title} — ${cue.detail}`;
	assert.ok(cue.aim === null || cue.way === 1, message);
	assert.match(message, /stop|rewind|pull forward|reposition/i);
}

test("missing the opening never tells a straight rig to follow the trailer", () => {
	const s = new Session("corner", standard);
	reverse(s, 8);
	assert.equal(s.bend, 0);
	assert.ok(s.sample.distance > s.route.follow);
	expectRecovery(s);
	reverse(s, 2);
	expectRecovery(s);
	s.rewind();
	s.rewind();
	assert.ok(s.sample.distance < s.route.turnIn);
	assert.ok(Math.abs(coaching(s).aim ?? Infinity) < rad);
});

test("turning far too early or late retires the example path", () => {
	const early = new Session("corner", standard);
	reverse(early, 4.4);
	reverse(early, 0.8, 1);
	reverse(early, 0.8);
	const late = new Session("corner", standard);
	reverse(late, 6.8);
	reverse(late, 0.7, 1);
	reverse(late, 0.5);
	assert.ok(early.bend - (early.sample.trailer - early.sample.yaw) > 14 * rad);
	assert.ok(late.sample.trailer - late.sample.yaw - late.bend > 14 * rad);
	expectRecovery(early);
	expectRecovery(late);
});

test("small timing errors give wheel instructions consistent with the marker", () => {
	function afterRightTurn(start: number, elapsed: number) {
		const s = new Session("corner", standard);
		reverse(s, start);
		reverse(s, 0.7, 1);
		reverse(s, elapsed - start - 0.7);
		const cue = coaching(s);
		assert.ok(cue.aim !== null, cue.detail);
		return { current: s.steer, aim: cue.aim, wheel: cue.wheel ?? "" };
	}

	const early = afterRightTurn(4.75, 6);
	assert.ok(early.aim < 0 && early.current > 0);
	assert.match(early.wheel, /(?:steer|turn).*left/i);

	const late = afterRightTurn(6.15, 7.5);
	assert.ok(late.aim > late.current && late.current > 0);
	assert.match(late.wheel, /(?:steer|turn).*right/i);

	// A smaller right target requires unwinding the existing right lock.
	const unwind = afterRightTurn(5.85, 7.5);
	assert.ok(unwind.aim > 0 && unwind.aim < unwind.current);
	assert.match(unwind.wheel, /centre|center|unwind|ease/i);
	assert.doesNotMatch(unwind.wheel, /(?:steer|turn) right/i);
});

test("unexpected articulation, wrong-way bends and contact suppress the steering target", () => {
	const early = new Session("corner", standard);
	reverse(early, 1);
	reverse(early, 0.55, 1);
	reverse(early, 1.45);
	assert.ok(
		early.sample.distance < early.route.turnIn && early.bend > 20 * rad,
	);
	expectRecovery(early);

	const wrong = new Session("corner", standard);
	reverse(wrong, 5.3);
	reverse(wrong, 0.5, -1);
	// Drive into a pronounced bend, but inspect the cue before hitting the
	// limit. The time to get there varies with steering and clutch take-up.
	for (let i = 0; i < 30 && wrong.bend >= -30 * rad; i++) reverse(wrong, 0.1);
	assert.ok(wrong.bend < -30 * rad && !wrong.contact);
	expectRecovery(wrong);
	reverse(wrong, 4);
	assert.ok(wrong.contact);
	expectRecovery(wrong);
});

test("the visible steering and stopping cues suffice for a keyboard reverse", () => {
	// Only read the rounded handwheel values and the coach's stop prompt.
	// Try shorter taps than the 200 ms cross-rig tests.
	const s = new Session("corner", standard, "tight");
	let braking = false;
	for (let i = 0; i < 400 && !s.outcome && !s.contact; i++) {
		const cue = coaching(s);
		let turn = 0;
		if (cue.aim === null) {
			assert.match(`${cue.title} ${cue.detail}`, /stop|brake/i);
			braking = true;
		} else {
			assert.ok(Math.abs(cue.aim) <= lock);
			const error = handwheelDegrees(cue.aim) - handwheelDegrees(s.steer);
			if (Math.abs(error) >= 9) turn = Math.sign(error);
		}
		for (let j = 0; j < Math.round(0.1 / dt); j++)
			s.tick({ turn, slow: false, pedal: braking ? 0 : -1, brake: braking });
	}
	assert.equal(s.strikes, 0, s.contact);
	assert.equal(s.outcome, "Target reached");
});

test("the beginner drill holds the same small right angle through a six-degree bend", () => {
	const s = new Session("point", standard);
	const sample = s.route.path.find((x) => x.trailer - x.yaw >= 6 * rad);
	assert.ok(sample);
	s.pose = sample;
	s.steer = sample.steer;
	const cue = coaching(s);
	assert.equal(cue.aim, s.steer);
	assert.match(cue.detail, /more and more of the trailer/);
	assert.doesNotMatch(cue.detail, /steer|unwind|centre/i);
});

test("the first lesson turns the wheel first, then reverses", () => {
	const s = new Session("point", standard);
	assert.match(coaching(s).detail, /^Steer a little right/);
	s.steer = coaching(s).aim ?? 0;
	assert.match(coaching(s).detail, /^Now reverse/);
});

test("a wheel turned the wrong way is named before the trailer follows it", () => {
	const corner = new Session("corner", standard);
	reverse(corner, 6.2);
	const point = new Session("point", standard);
	reverse(point, 1);
	for (const s of [corner, point]) {
		assert.notEqual(coaching(s).title, "Wrong way round", s.course);
		reverse(s, 0.3, -1);
		const cue = coaching(s);
		assert.equal(cue.title, "Wrong way round", s.course);
		assert.match(cue.detail, /first steer right {with steerRight}/);
		assert.ok(Math.abs(s.bend) < 3 * rad, `${s.course}: ${s.bend / rad}°`);
		assert.ok(cue.aim !== null && cue.aim > 0, "the gauge shows the way");
		s.steer = cue.aim;
		assert.notEqual(coaching(s).title, "Wrong way round", s.course);
	}
});

test("the card says which way to turn as long as the wheel is far off", () => {
	const s = new Session("corner", standard);
	const follow = s.route.path.find((x) => x.distance > s.route.follow + 1);
	assert.ok(follow && follow.steer < 0);
	s.pose = { ...follow };
	s.steer = 8 * rad;
	const cue = coaching(s);
	assert.equal(cue.title, "Follow the trailer");
	assert.match(cue.wheel ?? "", /^Steer left/);
	assert.ok(saysTheWay(cue, s.steer, true, false));
	const { aim } = cue;
	assert.ok(aim !== null);
	assert.ok(!saysTheWay(cue, aim + 3 * rad, true, false), "nearly there");
	assert.ok(saysTheWay(cue, aim + 3 * rad, true, true), "it does not flicker");
	assert.ok(!saysTheWay(cue, aim, true, true));
	assert.ok(saysTheWay(cue, aim, false, false), "without the mark: hold it");
	const told = { ...cue, detail: "Steer left {with steerLeft}." };
	assert.ok(!saysTheWay(told, s.steer, true, true), "once is enough");
});

test("at the hitch the card says where the drawbar is and what to do about it", () => {
	const s = new Session("couple", standard);
	assert.match(
		coaching(s).detail,
		/to the right\. Roll back {with reverse}, then steer right\./,
	);
	const last = s.route.path.findLast((x) => x.distance < 6.6);
	assert.ok(last);
	s.pose = { ...last };
	assert.match(coaching(s).detail, /in line\. Stop just before it\./);
});

test("in every step of the first lesson, a wheel that is nearly right is right", () => {
	for (const bend of [0, 5, 10])
		for (const off of [-1.4, -0.1, 0.1, 1.4, 2.5, 3, 8]) {
			const s = new Session("point", standard);
			s.pose = { ...s.pose, trailer: s.pose.yaw + bend * rad };
			s.steer = (coaching(s).aim ?? 0) + off * rad;
			const { detail } = coaching(s);
			const tooFar = /too far/.test(detail);
			assert.equal(tooFar, off > 2.8, `bend ${bend}°, ${off}°: ${detail}`);
		}
});

test("the coach's words and the gauge ask for the same thing", () => {
	const s = new Session("corner", standard);
	const { aim } = coaching(s);
	assert.ok(aim !== null);
	for (const off of [-3, -1.5, -1.3, 0, 1.3, 1.5, 3]) {
		s.steer = aim + off * rad;
		const { wheel = "" } = coaching(s);
		const holds = /^(Keep|Hold)/.test(wheel);
		assert.equal(holds, Math.abs(off * rad) < onAim, `${off}°: ${wheel}`);
	}
});

test("missed docking and right-turn approaches suppress the abandoned path's steering", () => {
	const docking = new Session("couple", standard);
	reverse(docking, 5);
	assert.ok(docking.dock.lateral > 0.75 && docking.speed < 0);
	expectRecovery(docking);
	reverse(docking, 1.5);
	expectRecovery(docking);
	const turn = new Session("forward", standard);
	for (let i = 0; i < 11 / dt; i++)
		turn.tick({ pedal: 1, brake: false, turn: 0, slow: false });
	assert.ok(turn.pose.z > 3.5 && !turn.contact);
	expectRecovery(turn);
});

test("every handover keeps the exact reference and explains what the wheel does next", () => {
	for (const drawbar of [2.4, 3.1, 3.9]) {
		const s = new Session("corner", { ...standard, drawbar });
		for (const [moment, instruction] of [
			["turnIn", /steer right/i],
			["follow", /steer left/i],
			["align", /further left/i],
		] as const) {
			s.pauseAt(moment);
			const here = s.sample;
			const next = s.route.path[s.playhead + 1];
			assert.ok(
				moment === "turnIn" ? next.steer > here.steer : next.steer < here.steer,
			);
			assert.match(coaching(s).detail, instruction);
			s.takeOver();
			assert.equal(s.sample, here);
			assert.equal(coaching(s).aim, here.steer);
			assert.match(coaching(s).detail, instruction);
		}
		const unwind = s.route.path.find((x) => x.distance >= s.route.align + 4);
		assert.ok(unwind);
		s.demo(s.route.path.indexOf(unwind));
		assert.match(coaching(s).detail, /ease.*centre/i);
	}
});
