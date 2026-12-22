import assert from "node:assert/strict";
import test from "node:test";
import type { Input } from "../src/input.ts";
import { standard } from "../src/rig.ts";
import { RoadDynamics } from "../src/road-dynamics.ts";
import { Session } from "../src/session.ts";
import { springGain, WheelSpring } from "../src/wheel-spring.ts";

function wheel() {
	return {
		wheel: { index: 1, steer: { axis: 0, rest: 0, end: 1 } },
		device: { connected: true, index: 1, axes: [0.5] },
	} as unknown as Input;
}

test("the wheel return request is bounded, rate limited and weaker in reverse", () => {
	const calls: number[] = [];
	const port = new WheelSpring({ postMessage: (v) => calls.push(v) });
	const session = new Session("corner", standard);
	const input = wheel();
	session.speed = 1;
	port.update(0, input, session, true);
	port.update(49, input, session, true);
	assert.equal(calls.length, 1);
	session.speed = -1;
	port.update(50, input, session, true);
	assert.ok(calls[0] > calls[1] && calls[1] > 0);
	session.speed = 2;
	session.steering.centering = 2.5;
	port.update(100, input, session, true);
	assert.equal(calls[2], 1);
	port.update(101, input, session, false);
	port.stop();
	assert.deepEqual(calls.slice(3), [0]);
});

test("focus, calibration, parked, demo, disconnect and invalid readings cut the spring immediately", () => {
	for (const cut of [
		"focus",
		"binding",
		"park",
		"demo",
		"disconnect",
		"axis",
		"speed",
		"centering",
	]) {
		const calls: number[] = [];
		const port = new WheelSpring({ postMessage: (v) => calls.push(v) });
		const s = new Session("corner", standard);
		const input = wheel();
		s.speed = 1;
		port.update(0, input, s, true);
		if (cut === "binding") input.wheel = undefined;
		if (cut === "park") s.speed = 0;
		if (cut === "demo") s.watching = true;
		if (cut === "disconnect") Object.assign(input, { device: undefined });
		if (cut === "axis")
			input.wheel = { index: 1, steer: { axis: 1, rest: 0, end: 1 } };
		if (cut === "speed") s.speed = Number.NaN;
		if (cut === "centering") s.steering.centering = Number.POSITIVE_INFINITY;
		port.update(1, input, s, cut !== "focus");
		assert.ok(calls[0] > 0 && calls[1] === 0, cut);
	}
});
test("on the road the pull grows with speed and cornering, and goes light before a slide", () => {
	const s = new Session("country", standard);
	const { dynamics } = s;
	assert.ok(dynamics instanceof RoadDynamics);
	const at = (kmh: number, lateral = 0, effort = 0) => {
		s.speed = kmh / 3.6;
		Object.assign(dynamics.handling, { lateral, effort });
		return springGain(s);
	};
	assert.ok(at(5) < at(30) && at(30) < at(100) && at(100) < 1);
	assert.ok(at(50, -4, 0.5) > at(50));
	assert.equal(at(50, 4, 0.5), at(50, -4, 0.5));
	assert.ok(at(50, 8, 1) < at(50, 8, 0.7) / 3);
	assert.equal(at(0), 0);
});
test("native bridge failure disables future requests", () => {
	let calls = 0;
	const port = new WheelSpring({
		postMessage: () => {
			calls++;
			throw new Error("Disconnected");
		},
	});
	const s = new Session("corner", standard);
	s.speed = 1;
	for (const now of [0, 50, 100]) port.update(now, wheel(), s, true);
	assert.equal(calls, 1);
});
test("control loss while stationary pauses an unparked gearbox, even when held by the brake", () => {
	const s = new Session("corner", standard);
	assert.equal(s.pauseOnControlLoss, false);
	s.dynamics.setupTransmission("automatic");
	assert.equal(s.pauseOnControlLoss, false);
	for (const selector of [2, 3, 4]) {
		s.dynamics.select(selector, 0, true, false);
		s.tick({ pedal: 0, brake: true, turn: 0, slow: false });
		assert.equal(s.speed, 0);
		assert.equal(s.pauseOnControlLoss, true);
	}
	s.dynamics.setupTransmission("manual");
	assert.equal(s.pauseOnControlLoss, false);
	s.dynamics.select(5, 0, true, true);
	assert.equal(s.pauseOnControlLoss, true);
});
