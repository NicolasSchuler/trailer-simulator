import assert from "node:assert/strict";
import test from "node:test";
import { Dynamics } from "../src/dynamics.ts";
import { Input } from "../src/input.ts";
import { dt, lock, standard } from "../src/rig.ts";
import { type Command, Session } from "../src/session.ts";
import { Steering } from "../src/steering.ts";
import { Feedback, learn, read, wheelAxes } from "../src/wheel.ts";

const rest = { pedal: 0, turn: 0, slow: false, brake: false };
const gas = { ...rest, pedal: 1 };
const stop = { ...rest, brake: true };
const hold = { ...stop, slow: true };
function run(d: Dynamics, speed: number, command: Command, seconds: number) {
	for (let i = 0; i < Math.round(seconds / dt); i++)
		speed = d.step(speed, command, 0, 0, standard, true);
	return speed;
}
test("automatic requires a brake to leave P, creeps both ways and rejects a moving reversal", () => {
	const d = new Dynamics();
	d.setupTransmission("automatic");
	assert.equal(d.gear, "P");
	assert.equal(run(d, 0, gas, 1), 0);
	assert.match(d.select(2, 0, false, false), /Hold/);
	assert.equal(d.gear, "P");
	d.select(2, 0, true, false);
	const v = run(d, 0, rest, 2);
	assert.ok(v < -0.1 && v > -0.5);
	assert.match(d.select(4, v, true, false), /Stop/);
	assert.equal(d.gear, "R");
	assert.equal(run(d, v, stop, 0.5), 0);
	d.select(4, 0, true, false);
	assert.equal(d.gear, "D");
	const creep = run(d, 0, rest, 2);
	assert.ok(creep > 0.1 && creep < 0.5);
	assert.ok(run(d, creep, gas, 2) > 1.5);
});

test("creep retains hill-start force uphill and limits downhill speed in both directions", () => {
	for (const mode of ["automatic", "assisted"] as const) {
		for (const grade of [-8, -6, -4, 4, 6, 8]) {
			for (const pedal of [-1, 1]) {
				const d = new Dynamics();
				d.setupTransmission(mode);
				d.grade = grade;
				d.select(pedal === 1 ? 4 : 2, 0, true, false);
				const input = { ...rest, pedal, slow: true };
				let speed = 0;
				for (let i = 0; i < 5 / dt; i++) {
					speed = d.step(speed, input, 0, 0, standard, true);
					assert.ok(speed * pedal >= 0 && speed * pedal <= 0.42);
				}
				assert.ok(speed * pedal > 0.415);
				if (mode === "automatic") {
					d.select(3, 0, true, false);
					const rollback = run(d, 0, rest, 1);
					assert.ok(grade * rollback < 0);
				}
			}
		}
	}
});
test("manual bite without throttle stalls, restart requires clutch and a powered takeoff does not stall", () => {
	for (const slot of [2, 3]) {
		const d = new Dynamics();
		d.setupTransmission("manual");
		assert.ok(d.parkingBrake);
		assert.match(d.select(slot, 0, false, false), /clutch/);
		d.select(slot, 0, false, true);
		d.select(5, 0, false, false);
		const v = run(d, 0, rest, 2);
		assert.equal(v, 0);
		assert.ok(d.stalled);
		assert.equal(d.rpm, 0);
		assert.equal(run(d, 0, gas, 1), 0);
		assert.match(d.restart(0, false), /Shift/);
		d.restart(0, true);
		run(d, 0, hold, 0.5);
		assert.ok(Math.abs(d.rpm - 820) < 1e-8);
		assert.equal(d.stalled, false);
		const speed = run(d, 0, gas, 1.8);
		assert.ok(speed * (slot === 2 ? -1 : 1) > 1.5);
		assert.equal(run(d, speed, hold, 1), 0);
		assert.equal(d.stalled, false);
	}
});
test("manual second gear can be selected in motion and neutral does not clip the coasting speed", () => {
	const d = new Dynamics();
	d.setupTransmission("manual");
	d.select(3, 0, false, true);
	d.select(5, 0, false, false);
	let v = run(d, 0, gas, 2);
	assert.equal(d.select(4, v, false, true), "");
	v = run(d, v, gas, 2);
	assert.ok(v > 2.5);
	assert.equal(d.select(1, v, false, true), "");
	assert.ok(run(d, v, rest, dt) > v - 0.01);
});

test("a neutral rig rolls down a slope, service and parking brakes hold on either heading", () => {
	for (const grade of [-6, 6]) {
		for (const heading of [0, Math.PI, Math.PI / 2]) {
			const d = new Dynamics();
			d.setupTransmission("automatic");
			d.grade = grade;
			d.heading = heading;
			d.select(3, 0, true, false);
			const v = run(d, 0, rest, 1);
			if (heading === Math.PI / 2) assert.equal(v, 0);
			else assert.ok(v * grade * Math.cos(heading) < 0);
			assert.equal(run(d, v, stop, 0.5), 0);
			d.select(5, 0, false, false);
			assert.equal(run(d, 0, rest, 1), 0);
			const copy = d.copy();
			copy.reset();
			assert.equal(copy.gear, "P");
			assert.equal(copy.grade, grade);
			assert.equal(d.gear, "N");
		}
	}
});

test("uneven tracks increase suspension input and shifted loads change ride attitude without detaching the hitch", () => {
	const stock = new Dynamics();
	const rough = new Dynamics();
	rough.texture = 4;
	let base = 0,
		uneven = 0;
	for (let i = 0; i < 360; i++) {
		stock.step(2.36, gas, 0, 0, standard, true);
		rough.step(2.36, gas, 0, 0, standard, true);
		base += stock.roughness;
		uneven += rough.roughness;
	}
	assert.ok(uneven > base * 1.5);
	for (const side of [-1, 1]) {
		const d = new Dynamics();
		d.noseWeight = 0.05 + side * 0.03;
		d.offset = side * 0.12;
		run(d, 0, rest, 2);
		assert.ok(d.heave * side < 0);
		assert.ok(d.trailerRoll * side < 0);
		const pin = d.heave - standard.overhang * Math.sin(d.pitch);
		assert.ok(
			Math.abs(
				pin - (d.trailerHeave + standard.drawbar * Math.sin(d.trailerPitch)),
			) < 1e-8,
		);
		assert.equal(d.active, false);
	}
});
test("keyboard resistance and centring are independent of calibration and the physical steering limit", () => {
	const light = new Steering(),
		heavy = new Steering();
	light.resistance = 0.3;
	heavy.resistance = 2.2;
	for (let i = 0; i < 40; i++)
		for (const rack of [light, heavy]) rack.step({ ...rest, turn: 1 }, 0, 0);
	assert.ok(light.angle > heavy.angle);
	const spring = heavy.copy();
	spring.centering = 2;
	heavy.centering = 0;
	for (let i = 0; i < 120; i++)
		for (const rack of [spring, heavy]) rack.step(rest, 2, 0);
	assert.ok(spring.angle < heavy.angle);
	for (let i = 0; i < 300; i++) heavy.step({ ...rest, turn: 1 }, 0, 0);
	assert.equal(heavy.angle, lock);
});
test("automatic and manual demos preserve suspension, and Solo coupling ends in a reachable brake test", () => {
	for (const mode of ["automatic", "manual"] as const) {
		const example = new Session("corner", standard);
		example.dynamics.setupTransmission(mode);
		example.pauseAt("follow");
		example.playing = true;
		for (let i = 0; i < 60; i++) example.tick(rest);
		assert.equal(example.speed, -1);
		assert.ok(Math.abs(example.dynamics.longitudinal) < 1);
		example.takeOver();
		assert.equal(example.gear, mode === "manual" ? "N" : "P");
		const s = new Session("couple", standard, "clear", true);
		s.dynamics.setupTransmission(mode);
		s.pose = { ...s.route.path[s.route.path.length - 1] };
		assert.ok(s.stepOut());
		while (s.procedure.available.length)
			s.handleProcedure(s.procedure.available[0]);
		assert.ok(s.brakeTest);
		const manual = mode === "manual";
		s.dynamics.select(manual ? 3 : 4, 0, true, true);
		if (manual) s.dynamics.select(5, 0, false, false);
		for (let i = 0; s.speed < 1.6 && i < 480; i++) s.tick(gas);
		assert.ok(s.speed >= 1.6);
		for (let i = 0; i < 120 && !s.outcome; i++) s.tick(hold);
		assert.equal(s.outcome, "Brake check complete");
	}
});

test("wheel mapping learns right lock and inverted, full and split pedal axes", () => {
	const base = [0, 1, -1, 0];
	const wheel = {
		index: 1,
		steer: learn(base, [-1, 1, -1, 0]),
		accelerator: learn(base, [0, -1, -1, 0]),
		brake: learn(base, [0, 1, 1, 0]),
		clutch: learn(base, [0, 1, -1, 1]),
	};
	assert.equal(learn(base, [0.1, 1, -1, 0]), undefined);
	assert.equal(read([], wheel.steer, true), 0);
	assert.equal(wheelAxes(base, wheel).brake, 0);
	const powers = wheelAxes([1, -1, 1, 0.5], wheel);
	assert.equal(powers.steer, -1);
	assert.equal(powers.accelerator, 1);
	assert.equal(powers.brake, 1);
	assert.ok((powers.clutch ?? 0) > 0.4 && (powers.clutch ?? 1) < 0.6);
	assert.equal(read([0, 1, -1, -1], wheel.clutch), 0);
});
test("wheel polling waits for neutral, combines brake and clutch, and survives disconnect", (t) => {
	const pad = {
		index: 0,
		id: "wheel",
		connected: true,
		mapping: "",
		axes: [0, -1, -1, -1],
		buttons: [],
	};
	const old = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
	Object.defineProperty(navigator, "getGamepads", {
		configurable: true,
		value: () => (pad.connected ? [pad] : []),
	});
	t.after(() => {
		if (old) Object.defineProperty(navigator, "getGamepads", old);
		else Reflect.deleteProperty(navigator, "getGamepads");
	});
	const input = new Input(new EventTarget() as HTMLCanvasElement, () => {});
	input.gear = "R";
	input.wheel = {
		index: 0,
		steer: { axis: 0, rest: 0, end: 1 },
		accelerator: { axis: 1, rest: 1, end: -1 },
		brake: { axis: 2, rest: -1, end: 1 },
		clutch: { axis: 3, rest: -1, end: 1 },
	};
	input.poll();
	assert.equal(Math.abs(input.command().pedal), 0);
	pad.axes[1] = 1;
	input.poll();
	input.command();
	pad.axes = [1, 0, 0, 1];
	input.poll();
	const command = input.command();
	assert.equal(command.steerTo, lock);
	assert.ok(
		command.pedal < -0.4 && command.brake && (command.brakePedal ?? 0) > 0.4,
	);
	assert.equal(command.clutch, 1);
	pad.connected = false;
	input.poll();
	assert.equal(input.command().steerTo, undefined);
	Object.defineProperty(navigator, "getGamepads", {
		configurable: true,
		value: () => {
			throw new Error("unavailable");
		},
	});
	assert.equal(input.poll(), false);
	input.keys.add("KeyS");
	assert.ok(input.command().brake);
	input.keys.clear();
	input.keys.add("KeyW");
	assert.equal(input.command().pedal, -1);
});
test("supported rumble is brief and rate limited, and a rejected actuator is retired", async () => {
	const effects: GamepadEffectParameters[] = [];
	const device = {
		vibrationActuator: {
			playEffect: async (type: string, e: GamepadEffectParameters) => {
				assert.equal(type, "dual-rumble");
				effects.push(e);
				if (effects.length === 2) throw new Error("disabled");
			},
		},
	} as unknown as Gamepad;
	const feedback = new Feedback();
	feedback.pulse(undefined, 0, 1, 1, true);
	feedback.pulse(device, 10, 1, 1, true);
	feedback.pulse(device, 20, 1, 1, true);
	assert.equal(effects.length, 1);
	assert.equal(effects[0].duration, 90);
	assert.equal(effects[0].strongMagnitude, 0.6);
	feedback.pulse(device, 120, 1, 1, false);
	await Promise.resolve();
	assert.ok(feedback.unsupported);
	feedback.pulse({ ...device } as Gamepad, 250, 1, 1, false);
	assert.ok(feedback.unsupported);
	assert.equal(effects.length, 2);
});
test("switching transmission clears a stalled manual engine", () => {
	const s = new Session("corner", standard);
	s.dynamics.setupTransmission("manual");
	s.dynamics.select(5, 0, true, true);
	s.dynamics.select(2, 0, true, true);
	s.dynamics.stalled = true;
	s.dynamics.rpm = 0;
	s.dynamics.setupTransmission("automatic");
	assert.equal(s.dynamics.stalled, false);
	assert.ok(s.dynamics.rpm > 0);
});
