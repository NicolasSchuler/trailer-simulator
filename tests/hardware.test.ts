import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { Input } from "../src/input.ts";
import { lock, rad, steeringRatio } from "../src/rig.ts";
import type { Mapping } from "../src/wheel.ts";

// Wheels and gamepads as the browser reports them, from the port to the
// command that drives the car.
interface Pad {
	id: string;
	index: number;
	connected: boolean;
	mapping: string;
	axes: number[];
	buttons: { value: number; pressed: boolean }[];
}
const plug = (
	index: number,
	id: string,
	axes: number[],
	mapping = "",
	buttons = 25,
): Pad => ({
	id,
	index,
	connected: true,
	mapping,
	axes,
	buttons: Array.from({ length: buttons }, () => ({
		value: 0,
		pressed: false,
	})),
});
const press = (pad: Pad, button: number, value = 1) => {
	pad.buttons[button] = { value, pressed: value > 0 };
};
const g29 = "G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)";
const released = () => [0.001, 1, 1, 0, 0, 1, 0, 0, 0, 3.2857];
const gamepad = (index = 0) =>
	plug(
		index,
		"Xbox 360 Controller (XInput STANDARD GAMEPAD)",
		[0, 0, 0, 0],
		"standard",
		17,
	);
const moza = "MOZA R9 Base (Vendor: 346e Product: 0002)";
const mozaSetup: Mapping = {
	steer: { axis: 0, rest: 0, end: 1 },
	accelerator: { axis: 1, rest: -1, end: 1 },
	brake: { axis: 2, rest: -1, end: 1 },
	rotation: 1080,
	buttons: { pause: { button: 3 }, lean: { button: 4 } },
};

function replace(t: TestContext, target: object, name: string, value: unknown) {
	const before = Object.getOwnPropertyDescriptor(target, name);
	Object.defineProperty(target, name, { configurable: true, value });
	t.after(() => {
		if (before) Object.defineProperty(target, name, before);
		else Reflect.deleteProperty(target, name);
	});
}
function desk(t: TestContext, ...pads: Pad[]) {
	const ports: (Pad | null)[] = [null, null, null, null];
	for (const pad of pads) ports[pad.index] = pad;
	replace(t, navigator, "getGamepads", () => ports);
	const store = new Map<string, string>();
	replace(t, globalThis, "localStorage", {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => store.set(key, value),
	});
	// What a reload leaves over.
	const sit = () => {
		const input = new Input(
			new EventTarget() as unknown as HTMLCanvasElement,
			() => {},
		);
		let angle = 0;
		input.getSteering = () => angle;
		return {
			input,
			turnTo: (rim: number) => {
				angle = (rim * rad) / steeringRatio;
			},
			// Let the car's wheel follow, as the simulation does.
			follow: (steps = 1) => {
				for (let i = 0; i < steps; i++) {
					const { steerTo } = input.command();
					if (steerTo !== undefined) angle = steerTo;
				}
				return Math.round((angle * steeringRatio) / rad);
			},
		};
	};
	return { ports, store, sit };
}

test("a known wheel drives without any setup, once the throttle has been released", (t) => {
	const wheel = plug(1, g29, released());
	const { sit } = desk(t, wheel);
	const { input, follow } = sit();
	wheel.axes[2] = -1; // a foot on the throttle while it connects
	input.poll();
	assert.equal(input.deviceName, "Logitech G29");
	assert.equal(input.wheel?.index, 1);
	assert.equal(input.command().pedal, 0);
	assert.equal(input.blockedBy, "throttle");
	wheel.axes[2] = 1;
	input.poll();
	assert.equal(input.blockedBy, undefined);
	wheel.axes = [0.2, 1, -1, 0, 0, 1, 0, 0, 0, 3.2857];
	input.poll();
	assert.equal(input.command().pedal, 1);
	assert.ok(Math.abs(follow() - 90) <= 4);
	assert.equal(input.command().source, "wheel");
	// The brake pedal is proportional, and the clutch comes along.
	wheel.axes = [0, -1, 1, 0, 0, 0.2, 0, 0, 0, 3.2857];
	input.poll();
	const { pedal, brake, brakePedal = 0, clutch } = input.command();
	assert.ok(!pedal && brake && brakePedal > 0.35 && brakePedal < 0.42);
	assert.equal(clutch, 1);
});

test("a pedal the browser has not heard from yet counts as released", (t) => {
	// Chromium reports 0 for every axis until its first change, although a
	// released pedal of this wheel reads +1.
	const wheel = plug(0, g29, Array(10).fill(0));
	const { input } = desk(t, wheel).sit();
	input.poll();
	const { pedal, brake, clutch } = input.command();
	assert.deepEqual([pedal, brake, clutch], [0, false, 0]);
	wheel.axes[2] = -1;
	input.poll();
	assert.equal(input.command().pedal, 1);
});

test("a setup survives a reload and works on any port, but waits for neutral", (t) => {
	const wheel = plug(0, moza, [0.01, -1, -1]);
	const { ports, sit, store } = desk(t, wheel);
	const first = sit();
	first.input.poll();
	assert.equal(first.input.wheel, undefined);
	assert.equal(first.input.hardware.idle?.name, "Moza R9");
	assert.ok(first.input.hardware.save("346e:0002", mozaSetup));
	first.input.poll();
	assert.equal(first.input.deviceName, "Moza R9");

	// The next day it is in another port, and somebody rests on the throttle.
	ports[0] = null;
	wheel.index = 3;
	ports[3] = wheel;
	wheel.axes = [0, 0.8, -1];
	const { input } = sit();
	input.poll();
	assert.deepEqual(input.wheel, { ...mozaSetup, index: 3 });
	assert.ok(input.waitForNeutral && input.command().pedal === 0);
	wheel.axes[1] = -1;
	input.poll();
	wheel.axes[1] = 1;
	input.poll();
	assert.equal(input.command().pedal, 1);

	// Unplugging lets go of everything. Plugging in again starts over.
	ports[3] = null;
	input.poll();
	assert.deepEqual(
		[input.device, input.deviceName, input.command().pedal],
		[undefined, undefined, 0],
	);
	wheel.index = 1;
	ports[1] = wheel;
	input.poll();
	assert.equal(input.command().pedal, 0);
	assert.ok(input.waitForNeutral);

	// Damaged data leaves the wheel idle instead of driving with half of it.
	const saved = store.get("rangierplatz.wheels") ?? "";
	store.set("rangierplatz.wheels", saved.replace('"axis":2', '"axis":-2'));
	const damaged = sit().input;
	damaged.poll();
	assert.equal(damaged.wheel, undefined);
	assert.equal(damaged.command().pedal, 0);
});

test("a device nobody has set up never moves the car", (t) => {
	const stick = plug(0, "Flight Stick (Vendor: 1234 Product: 5678)", [0, 0, 0]);
	const { input } = desk(t, stick).sit();
	input.poll();
	stick.axes = [1, -1, 1];
	press(stick, 0);
	input.poll();
	assert.equal(input.device, undefined);
	assert.deepEqual(input.takeActions(), []);
	const { pedal, steerTo, brake, turn } = input.command();
	assert.deepEqual([pedal, steerTo, brake, turn], [0, undefined, false, 0]);
	assert.equal(input.method, "keyboard");
	assert.equal(input.hardware.ports[0].name, "Flight Stick");
});

test("a button acts once per press, and holding it lasts as long as it is held", (t) => {
	const wheel = plug(0, g29, released());
	const { input } = desk(t, wheel).sit();
	press(wheel, 9); // already down when the wheel connects
	input.poll();
	input.poll();
	assert.deepEqual(input.takeActions(), []);
	press(wheel, 9, 0);
	input.poll();
	press(wheel, 9);
	press(wheel, 4);
	input.poll();
	input.poll();
	assert.deepEqual(input.takeActions().sort(), ["gearUp", "pause"]);
	assert.deepEqual(input.takeActions(), []);

	press(wheel, 11);
	wheel.axes[9] = 0.7143; // D-pad to the left
	input.poll();
	assert.deepEqual(input.takeActions(), []);
	assert.ok(input.held("mirrorLeft") && input.held("lookLeft"));
	assert.ok(input.look().yaw < -1 && input.look().focus === -1);
	wheel.axes[9] = 3.2857;
	press(wheel, 11, 0);
	input.poll();
	assert.deepEqual(input.look(), { yaw: 0, pitch: 0, focus: 0 });

	// A press that nobody has collected is gone after a pause, and whatever is
	// down when the window gets the focus back is not a new press.
	press(wheel, 1);
	input.poll();
	input.release();
	assert.deepEqual(input.takeActions(), []);
	input.poll(false);
	press(wheel, 2);
	input.poll();
	input.poll();
	assert.deepEqual(input.takeActions(), []);
});

test("an H-pattern shifter names its gear, neutral in between and nothing when unplugged", (t) => {
	const wheel = plug(0, moza, [0, -1, -1]);
	const shifter = plug(2, "Shifter (Vendor: 1234 Product: 0001)", [], "", 8);
	const { ports, sit } = desk(t, wheel, shifter);
	const { input } = sit();
	input.poll();
	assert.equal(input.shifter, undefined);
	const device = "1234:0001";
	input.hardware.save("346e:0002", {
		...mozaSetup,
		gears: { 1: { button: 0, device }, R: { button: 7, device } },
	});
	input.poll();
	assert.equal(input.shifter, "N");
	press(shifter, 0);
	input.poll();
	assert.equal(input.shifter, "1");
	press(shifter, 0, 0);
	press(shifter, 7);
	input.poll();
	assert.equal(input.shifter, "R");
	ports[2] = null;
	input.poll();
	assert.equal(input.shifter, undefined);
	assert.ok(input.wheel); // the wheel itself goes on
});

test("a wheel whose pedals are missing does not drive", (t) => {
	const wheel = plug(0, moza, [0, -1, -1]);
	const pedals = plug(1, "Pedals (Vendor: 0eb7 Product: 6204)", [1, 1], "", 0);
	const { ports, sit } = desk(t, wheel);
	const { input } = sit();
	input.hardware.save("346e:0002", {
		...mozaSetup,
		brake: { axis: 0, rest: 1, end: -1, device: "0eb7:6204" },
	});
	input.poll();
	assert.equal(input.wheel, undefined);
	assert.equal(input.hardware.idle?.name, "Moza R9");
	ports[1] = pedals;
	input.poll();
	assert.ok(input.wheel);
	pedals.axes[0] = -1;
	input.poll();
	assert.equal(input.command().brake, true);
});

test("the wheel takes over where it is, or turns the car's wheel quickly to itself", (t) => {
	const wheel = plug(0, g29, released());
	const { sit } = desk(t, wheel);
	const { input, follow, turnTo } = sit();
	const rim = (degrees: number) => {
		wheel.axes[0] = degrees / 450;
		input.poll();
	};
	rim(0);
	rim(120);
	assert.ok(Math.abs(follow() - 118) <= 3);
	// A pause in the middle of a bend: nothing to do before driving on.
	input.release();
	input.poll();
	input.poll();
	assert.ok(!input.waitForNeutral && input.command().source === "wheel");
	// The same after a restart, which straightens the car's wheel.
	input.release();
	turnTo(0);
	input.poll();
	assert.equal(input.command().source, undefined);
	wheel.axes[2] = -1;
	input.poll();
	assert.equal(input.blockedBy, "wheel");
	assert.equal(input.command().pedal, 0);
	wheel.axes[2] = 1;
	rim(60);
	assert.equal(input.command().source, undefined);
	rim(-5); // passing the position of the car's wheel is enough
	assert.equal(input.command().source, "wheel");

	// After steering by key, a wheel that nobody touches stays out of it.
	input.setKey("KeyD", true, 0);
	input.command();
	turnTo(200);
	input.setKey("KeyD", false, 1);
	for (let i = 0; i < 5; i++) input.poll();
	assert.equal(input.command().steerTo, undefined);
	rim(-60);
	assert.equal(input.blockedBy, "wheel");
	// Centred, it may take over. The car's wheel turns quickly and never jumps.
	rim(0);
	rim(6);
	const first = follow();
	assert.ok(first > 190 && first < 200, String(first));
	assert.ok(Math.abs(follow(60) - 6) <= 4);
});

test("keys, pointer and hardware take turns, and the last one used gives the hints", (t) => {
	const wheel = plug(0, g29, [0.3, ...released().slice(1)]);
	const { input } = desk(t, wheel).sit();
	assert.equal(input.method, "keyboard");
	input.poll();
	input.release();
	input.poll();
	assert.equal(input.touched, false); // a wheel at rest is not a driver
	input.setKey("KeyW", true, 0);
	assert.equal(input.method, "keyboard");
	assert.ok(input.touched);
	input.poll();
	assert.equal(input.method, "keyboard");
	wheel.axes[2] = 0.5;
	input.poll();
	assert.equal(input.method, "wheel");
	input.steerTo(0.1);
	assert.equal(input.method, "pointer");
	input.setKey("KeyW", false, 1);
	assert.equal(input.method, "pointer"); // letting go is not using
	press(wheel, 7);
	input.poll();
	assert.equal(input.method, "wheel");
});

test("the device somebody picks up gets control", (t) => {
	const wheel = plug(0, g29, released());
	const pad = gamepad(1);
	const { input } = desk(t, wheel, pad).sit();
	input.poll();
	assert.equal(input.deviceName, "Logitech G29"); // a wheel comes first
	press(pad, 5);
	input.poll();
	assert.equal(input.deviceName, "Xbox controller");
	assert.equal(input.wheel, undefined);
	press(pad, 5, 0);
	input.poll();
	input.poll();
	assert.equal(input.deviceName, "Xbox controller");
	pad.axes[0] = 1;
	input.poll();
	input.poll();
	assert.equal(input.method, "gamepad");
	wheel.axes[5] = -1; // stamping on the brake of the wheel
	input.poll();
	assert.equal(input.deviceName, "Logitech G29");
	assert.equal(input.command().brake, true);
});

test("the gamepad keeps its layout, and its free buttons shift gears", (t) => {
	const pad = gamepad();
	const { input } = desk(t, pad).sit();
	input.poll();
	const tap = (button: number) => {
		press(pad, button);
		input.poll();
		const held = [...input.hardware.held];
		press(pad, button, 0);
		input.poll();
		return [...held, ...input.takeActions()];
	};
	const twice = (name: string) => [name, name];
	assert.deepEqual(tap(0), ["brake"]);
	assert.deepEqual(tap(1), twice("driverView"));
	assert.deepEqual(tap(2), ["creep"]);
	assert.deepEqual(tap(3), ["lean"]);
	assert.deepEqual(tap(4), ["mirrorLeft"]);
	assert.deepEqual(tap(5), ["mirrorRight"]);
	assert.deepEqual(tap(8), twice("parkingBrake"));
	assert.deepEqual(tap(9), twice("pause"));
	assert.deepEqual(tap(12), twice("gearUp"));
	assert.deepEqual(tap(13), twice("gearDown"));
	assert.deepEqual(tap(14), twice("signalLeft"));
	assert.deepEqual(tap(15), twice("signalRight"));
	// The triggers drive both ways in Assisted, and brake with a gearbox.
	press(pad, 6, 0.5);
	input.poll();
	assert.equal(input.command().pedal, -0.5);
	input.gear = "D";
	input.poll();
	assert.deepEqual(
		[input.command().pedal, input.command().brakePedal],
		[0, 0.5],
	);
	press(pad, 6, 0);

	// Its buttons can be changed as well. The sticks and triggers stay.
	const [{ key }] = input.hardware.ports;
	input.hardware.save(key, { buttons: { brake: { button: 1 } } });
	input.poll();
	press(pad, 0);
	input.poll();
	assert.equal(input.command().brake, false);
	press(pad, 1);
	press(pad, 7);
	input.poll();
	const { brake, brakePedal, pedal } = input.command();
	assert.deepEqual([brake, brakePedal, pedal], [true, undefined, 1]);
});

test("without storage a setup still works until the page closes", (t) => {
	const wheel = plug(0, moza, [0, -1, -1]);
	const { sit } = desk(t, wheel);
	replace(t, globalThis, "localStorage", {
		getItem: () => {
			throw new Error("denied");
		},
		setItem: () => {
			throw new Error("denied");
		},
	});
	const { input } = sit();
	input.poll();
	assert.equal(input.hardware.save("346e:0002", mozaSetup), false);
	input.poll();
	wheel.axes[1] = 1;
	input.poll();
	assert.equal(input.command().pedal, 1);
	wheel.axes[0] = 1;
	input.poll();
	input.command();
	assert.equal(input.command().source, "wheel");
	assert.ok(Math.abs(input.command().steerTo ?? 0) <= lock);
});
