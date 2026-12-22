import assert from "node:assert/strict";
import test from "node:test";
import {
	drivingLamps,
	Flasher,
	lampTest,
	testedLamp,
	testingLamps,
} from "../src/lights.ts";
import { dt, standard } from "../src/rig.ts";
import { RoadPilot } from "../src/road-pilot.ts";
import { type Command, Session } from "../src/session.ts";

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

const idle: Command = { pedal: 0, turn: 0, slow: false, brake: false };

test("on the open road the brake lamps follow the pedal, not the falling speed", () => {
	for (const mode of ["assisted", "automatic", "manual"] as const) {
		const s = new Session("country", standard);
		const pilot = new RoadPilot();
		s.dynamics.setupTransmission(mode);
		s.speed = 14;
		s.dynamics.reset(s.speed);
		s.dynamics.parkingBrake = false;
		s.dynamics.gear = {
			assisted: undefined,
			automatic: "D" as const,
			manual: "3" as const,
		}[mode];
		// The pilot steers, the feet are ours. Returns how long the lamps were lit.
		const drive = (feet: Partial<Command>, seconds: number) => {
			const ticks = Math.round(seconds / dt);
			let lit = 0;
			for (let i = 0; i < ticks; i++) {
				const { steerTo, source } = pilot.drive(s);
				const command = { ...idle, steerTo, source, ...feet };
				s.tick(command);
				if (drivingLamps(s, command).brake) lit++;
			}
			assert.equal(s.contact, "", mode);
			return lit / ticks;
		};
		const start = s.speed;
		assert.equal(drive({}, 1), 0, `${mode}, rolling out`);
		const rolled = s.speed;
		assert.ok(rolled < start, `${mode} ${rolled}`);
		assert.equal(drive({ brake: true }, 0.5), 1, `${mode}, braking`);
		assert.ok(s.speed < rolled - 1, `${mode} ${s.speed}`);
		drive({}, 0.3); // the pedal comes back up
		assert.equal(drive({}, 0.3), 0, `${mode}, foot off again`);
	}
});

test("in the yard the lamps show the automatic brake, and reverse shows before the rig rolls", () => {
	const s = new Session("straight", standard);
	const back = { ...idle, pedal: -1 };
	for (let i = 0; i < 1 / dt; i++) s.tick(back);
	assert.deepEqual(drivingLamps(s, back), {
		signal: 0,
		brake: false,
		reverse: true,
	});
	s.tick(idle);
	assert.equal(drivingLamps(s, idle).brake, true);
	s.instructorBrake = true;
	assert.equal(drivingLamps(s, back).brake, true);
});

test("the light test shows every lamp of the trailer once it is plugged in, until it has been checked", () => {
	const s = new Session("couple", standard);
	assert.equal(testingLamps(s), false);
	s.rigWork = true;
	while (!testingLamps(s)) {
		assert.ok(s.procedure.available.length);
		s.handleProcedure(s.procedure.available[0]);
	}
	assert.ok(s.procedure.done.has("Connect electrics"));
	const shown = lampTest.map((_, i) => testedLamp(i * 2040 + 1000));
	assert.deepEqual(shown, lampTest);
	const lit = new Set(shown.flatMap(({ lamps }) => Object.keys(lamps)));
	assert.deepEqual([...lit].sort(), [
		"beam",
		"brake",
		"fog",
		"reverse",
		"signal",
	]);
	s.handleProcedure("Check trailer lights");
	assert.equal(testingLamps(s), false);
});
