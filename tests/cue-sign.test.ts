import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { type Cue, coaching } from "../src/coaching.ts";
import { cueSign, onTheRoad } from "../src/cue-sign.ts";
import { rad, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";
import { sign } from "../src/signs.ts";

const cue = (patch: Partial<Cue>): Cue => ({
	title: "Reverse",
	detail: "",
	part: 1,
	aim: 0,
	...patch,
});

test("everything the coach says on the road has its own road sign", () => {
	const source = readFileSync(
		new URL("../src/road-drive.ts", import.meta.url),
		"utf8",
	);
	const advice = source.slice(source.indexOf("// --- Advice"));
	const said =
		/(?:stage\(|return \[|\? \[)\s*(?:\w+ \? )?"([^"]+)"(?:\s*:\s*"([^"]+)")?/g;
	const titles = new Set(
		[...advice.matchAll(said)].flatMap(([, one, other]) =>
			other ? [one, other] : [one],
		),
	);
	assert.ok(titles.size > 14, `${titles.size} titles`);
	// A number stands for the limit, and a bend shows its own direction.
	const special = ["Check your speed", "Slow down for the bend"];
	for (const title of titles)
		assert.ok(special.includes(title) || onTheRoad[title], title);
	for (const [title, name] of Object.entries(onTheRoad)) {
		assert.ok(titles.has(title), `${title} is never said`);
		assert.match(sign(name), /^<svg/);
	}
});

test("a limit and a bend show what stands beside the road", () => {
	const s = new Session("country", standard);
	assert.equal(typeof cueSign(cue({ title: "Check your speed" }), s), "number");
	assert.match(
		String(cueSign(cue({ title: "Slow down for the bend" }), s)),
		/^bend(Left|Right)$/,
	);
});

test("the steering sign points where the wheel has to go and does not flicker", () => {
	const s = new Session("corner", standard);
	const aimed = (degrees: number, last?: ReturnType<typeof cueSign>) =>
		cueSign(cue({ aim: degrees * rad }), s, last);
	assert.equal(aimed(8), "steerRight");
	assert.equal(aimed(-8), "steerLeft");
	assert.equal(aimed(0.5), "back");
	// Close to the suggestion the sign only changes once it is reached.
	assert.equal(aimed(2), "back");
	assert.equal(aimed(2, "steerRight"), "steerRight");
	assert.equal(aimed(1, "steerRight"), "back");
	s.steer = 6 * rad;
	assert.equal(aimed(0), "centre");
});

test("the arrow shows where the rig has to go, not the gear that is in", () => {
	const s = new Session("corner", standard);
	const { aim, title } = coaching(s);
	assert.equal(title, "Approach the corner");
	s.direction = 1; // it has just rolled forward
	assert.equal(cueSign(cue({ aim }), s), "back");
	assert.equal(cueSign(cue({ aim: null, way: 1, part: -1 }), s), "ahead");
	s.contact = "Car at the kerb";
	s.blockedDirection = 1;
	assert.equal(cueSign(coaching(s), s), "back");
});

test("the stop sign stands for the brake and for nothing else", () => {
	const s = new Session("corner", standard);
	const said = ["Stop at the green mark", "Brake check", "At the hitch"];
	for (const title of said)
		assert.notEqual(cueSign(cue({ title }), s), "stop", title);
	assert.equal(cueSign(cue({ title: "Drive on", stop: true }), s), "stop");

	const brakes = new Session("couple", standard);
	brakes.attached = true;
	brakes.brakeTest = true;
	assert.equal(cueSign(coaching(brakes), brakes), "ahead");
	brakes.speed = 6 / 3.6;
	assert.equal(cueSign(coaching(brakes), brakes), "stop");
	assert.equal(coaching(brakes).title, "Brake now");
	brakes.speed = 9 / 3.6;
	assert.match(coaching(brakes).detail, /^Too fast/);
});

test("in a demonstration the sign shows where the hands go next", () => {
	const s = new Session("corner", standard);
	const { path } = s.route;
	// Just before the hands turn right to start the bend. The instructor's wheel
	// is where it belongs, so the mark itself has nothing to say.
	const first = path.findIndex(({ steer }) => steer > 3 * rad);
	assert.ok(first > 0);
	s.demo(first - 8);
	assert.ok(Math.abs(s.steer) < 1 * rad);
	assert.equal(cueSign(cue({ aim: s.steer }), s), "steerRight");
	s.takeOver();
	assert.equal(cueSign(cue({ aim: s.steer }), s), "back");
});

test("a finished exercise shows a tick, a failed one a stop sign", () => {
	const s = new Session("corner", standard);
	assert.notEqual(cueSign(coaching(s), s), "done");
	s.outcome = "Reverse complete";
	assert.equal(cueSign(coaching(s), s), "done");
	s.failed = true;
	assert.equal(cueSign(coaching(s), s), "stop");
});
