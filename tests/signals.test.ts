import assert from "node:assert/strict";
import test from "node:test";
import { Flasher } from "../src/lights.ts";
import { dt, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";

test("the turn signal starts lit and keeps the selected direction in the dark half-cycle", () => {
	const flasher = new Flasher();
	assert.equal(flasher.pulse(-1, 551), -1);
	assert.equal(flasher.pulse(-1, 890), -1);
	assert.equal(flasher.pulse(-1, 891), 0);
	assert.equal(flasher.selected, -1);
	assert.equal(flasher.pulse(-1, 1231), -1);
	assert.equal(flasher.pulse(1, 1650), 1);
	assert.equal(flasher.pulse(1, 2050), 0);
	assert.equal(flasher.pulse(2, 2051), 2);
	assert.equal(flasher.pulse(0, 2052), 0);
});

function steer(s: Session, turn: number, seconds = 0.6, pedal = 0) {
	for (let i = 0; i < Math.round(seconds / dt); i++)
		s.tick({
			pedal,
			turn,
			slow: false,
			brake: false,
			steerTo: turn ? undefined : 0,
		});
}

test("the stalk cancels on unwinding a turn, never on a small correction, opposite lock or hazards", () => {
	for (const side of [-1, 1]) {
		const s = new Session("corner", standard);
		s.toggleIndicator(side);
		steer(s, side, 0.12);
		steer(s, 0);
		assert.equal(s.indicator, side);
		steer(s, -side);
		steer(s, 0);
		assert.equal(s.indicator, side);
		steer(s, side);
		assert.equal(s.indicator, side);
		steer(s, 0);
		assert.equal(s.indicator, 0);
		s.toggleIndicator(2);
		steer(s, side);
		steer(s, 0);
		assert.equal(s.indicator, 2);
		s.toggleIndicator(2);
		assert.equal(s.indicator, 0);
	}
});

test("switching sides clears the old latch and rewind restores it with the steering position", () => {
	const s = new Session("corner", standard);
	s.toggleIndicator(-1);
	steer(s, -1);
	steer(s, -1, 0.2, -1);
	s.toggleIndicator(1);
	steer(s, 0);
	assert.equal(s.indicator, 1);
	s.rewind();
	assert.equal(s.indicator, -1);
	steer(s, 0);
	assert.equal(s.indicator, 0);
});
