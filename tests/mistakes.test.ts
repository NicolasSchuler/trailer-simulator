import assert from "node:assert/strict";
import test from "node:test";
import { coaching } from "../src/coaching.ts";
import { dark } from "../src/lights.ts";
import { firstMistake, type Mistake, mistakeIn } from "../src/mistakes.ts";
import { Recording } from "../src/recording.ts";
import { dt, rad, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";

// A rig at a moment of Reverse left, with the bend and the wheel as given in
// degrees. A bend to the left shows in the left mirror.
function at(stage: "turnIn" | "follow", bend: number, wheel: number) {
	const s = new Session("corner", standard);
	s.pauseAt(stage);
	s.takeOver();
	s.pose = { ...s.pose, trailer: s.pose.yaw + bend * rad };
	s.steer = wheel * rad;
	return s;
}
const seen = (s: Session) => (mistakeIn(s) as Mistake).seen;

test("opposite mistakes have different causes, and each names the next step", () => {
	// Too much bend, for four different reasons.
	const causes = [
		at("follow", -14, -10), // began with the wheel to the wrong side
		at("follow", 40, 0), // left the wheel straight
		at("follow", 40, 14), // kept pushing
		at("follow", 40, -8), // came too late
	].map(seen);
	assert.equal(new Set(causes).size, causes.length);
	assert.match(causes[0], /went left first, so the trailer turned right/);
	assert.match(causes[1], /wheel was straight/);
	assert.match(causes[2], /stayed right while the trailer .* turning left/);
	assert.match(causes[3], /too late/);
	// Too little bend is the opposite, and the advice is the opposite as well.
	const late = mistakeIn(at("follow", 1, 0)) as Mistake;
	const early = mistakeIn(at("follow", 12, -14)) as Mistake;
	assert.match(late.seen, /past the opening/);
	assert.match(early.seen, /too early/);
	assert.match(early.next, /grow a little longer/);
	assert.match((mistakeIn(at("follow", 40, 14)) as Mistake).next, /Steer left/);
	// What can be practised is the moment of the cause, not of the stop.
	const stage = (s: Session) => mistakeIn(s)?.stage;
	assert.equal(stage(at("follow", -14, -10)), "turnIn");
	assert.equal(stage(at("turnIn", 40, 0)), "follow");
	assert.equal(stage(at("follow", 12, -14)), "follow");
});

// Drive round the corner by the coach's mark. Until the trailer has rolled as
// far as `until`, the hands do something else.
function corner(until: number, wheel: number) {
	const s = new Session("corner", standard);
	const record = new Recording();
	const view = { yaw: 0, pitch: 0, walk: false, lean: false };
	for (let i = 0; i < 90 / dt && !s.outcome; i++) {
		const { aim, stop, way = -1 } = coaching(s);
		const wrong = s.reversed > until - 1.2 && s.reversed < until;
		const goal = wrong ? wheel * rad : (aim ?? s.steer);
		const gap = goal - s.steer;
		const halt = !wrong && (!!stop || s.speed * way < 0);
		s.tick({
			turn: Math.abs(gap) > 0.02 ? Math.sign(gap) : 0,
			brake: halt,
			slow: false,
			pedal: halt ? 0 : wrong ? -0.5 : 0.6 * way,
		});
		record.capture(s, { ...view, zoom: 8, focus: 0 }, dark(), dt, "keyboard");
	}
	assert.equal(s.outcome, "Target reached");
	return firstMistake(record);
}

test("hands that do what the example does are never blamed", () => {
	// Beside the line, but the trailer turns in just as it should there.
	for (const stage of ["turnIn", "follow"] as const) {
		const s = new Session("corner", standard);
		s.pauseAt(stage);
		s.takeOver();
		s.pose = { ...s.pose, x: s.pose.x + 0.6 };
		assert.equal(mistakeIn(s), undefined, stage);
	}
	// Half a turn further on, with the bend of the example.
	const s = new Session("corner", standard);
	const middle = (s.route.turnIn + s.route.follow) / 2 + 0.3;
	s.demo(s.route.path.findIndex((sample) => sample.distance >= middle));
	s.takeOver();
	assert.ok(s.bend > 6 * rad && s.steer > 5 * rad);
	assert.equal(mistakeIn(s), undefined);
	// Round the corner, the wheel stays left for too long and bends the rig to
	// the other side. That is no wrong start.
	s.demo(s.end - 40);
	s.takeOver();
	s.pose = { ...s.pose, yaw: s.pose.trailer + 12 * rad };
	s.steer = -14 * rad;
	assert.match(seen(s), /stayed left while the trailer .* turning right/);
});

test("a finished drive remembers the first thing that went wrong, or nothing", () => {
	assert.equal(corner(0, 0), undefined);
	const { follow, turnIn } = new Session("corner", standard).route;
	const pushed = corner(follow + 1.35, 14);
	assert.match(pushed?.seen ?? "", /stayed right/);
	assert.equal(pushed?.stage, "follow");
	assert.match(corner(turnIn, -8)?.seen ?? "", /went left first/);
});

test("forward and without a trailer the wheel works like in any car", () => {
	assert.equal(mistakeIn(new Session("forward", standard)), undefined);
	assert.equal(mistakeIn(new Session("couple", standard)), undefined);
});
