import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { DeviceNews } from "../src/device-news.ts";
import {
	keptSettings,
	restoreDriveSettings,
	sliders,
} from "../src/drive-settings.ts";
import type { Transmission } from "../src/drivetrain.ts";
import { GearLever } from "../src/gear-lever.ts";
import { Input } from "../src/input.ts";
import { dt, standard } from "../src/rig.ts";
import { type Command, Session } from "../src/session.ts";
import type { SignName } from "../src/signs.ts";
import { clutchTravel, type LeverGear, type Mapping } from "../src/wheel.ts";

const rest: Command = { pedal: 0, turn: 0, slow: false, brake: false };

// A driver with the lever in one hand: a session, the keys and one wheel with
// paddles on buttons 0 and 1 and an H-pattern shifter on buttons 10 to 16.
function drive(
	t: TestContext,
	mode: Transmission,
	course: "corner" | "country" = "corner",
	mapping?: Mapping,
) {
	const pad = {
		id: "Test Wheel (Vendor: 1234 Product: 0001)",
		index: 0,
		connected: true,
		mapping: "",
		axes: [0.01, -1, -1],
		buttons: Array.from({ length: 20 }, () => ({ value: 0, pressed: false })),
	};
	const ports = mapping ? [pad] : [];
	const before = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
	Object.defineProperty(navigator, "getGamepads", {
		configurable: true,
		value: () => ports,
	});
	t.after(() => {
		if (before) Object.defineProperty(navigator, "getGamepads", before);
		else Reflect.deleteProperty(navigator, "getGamepads");
	});
	const said: string[] = [];
	const offered: string[] = [];
	const say = (text: string, _sign?: SignName, offer?: { label: string }) => {
		said.push(text);
		offered.push(offer?.label ?? "");
	};
	const input = new Input(
		new EventTarget() as unknown as HTMLCanvasElement,
		() => {},
	);
	if (mapping) {
		input.poll();
		input.hardware.save("1234:0001", mapping);
	}
	const lever = new GearLever(input, say);
	const begin = () => {
		const s = new Session(course, standard);
		s.dynamics.setupTransmission(mode);
		return s;
	};
	const desk = {
		s: begin(),
		input,
		lever,
		said,
		offered,
		pad,
		ports,
		begin,
		news: new DeviceNews(input, say, () => {}),
		// One picture: poll, perform, then as many ticks as asked for.
		run(ticks = 1, command: Command = rest) {
			input.poll();
			for (const action of input.takeActions()) lever.perform(action, desk.s);
			for (let i = 0; i < ticks; i++) desk.s.tick(command);
			lever.update(desk.s);
		},
		shift(gear?: LeverGear) {
			for (let i = 10; i < 17; i++) pad.buttons[i].value = 0;
			if (gear)
				pad.buttons[
					10 + ["1", "2", "3", "4", "5", "6", "R"].indexOf(gear)
				].value = 1;
			desk.run();
		},
		tap(button: number) {
			pad.buttons[button].value = 1;
			desk.run();
			pad.buttons[button].value = 0;
			desk.run();
		},
		press(code: string) {
			return lever.key({ code, preventDefault() {} } as KeyboardEvent, desk.s);
		},
		hold(code: string, down = true) {
			input.setKey(code, down, 0);
		},
		get gear() {
			return desk.s.dynamics.gear;
		},
	};
	desk.run();
	said.length = 0;
	return desk;
}
const pedals: Mapping = {
	steer: { axis: 0, rest: 0, end: 1 },
	accelerator: { axis: 1, rest: -1, end: 1 },
	brake: { axis: 2, rest: -1, end: 1 },
};
const paddles: Mapping = {
	...pedals,
	buttons: { gearUp: { button: 0 }, gearDown: { button: 1 } },
};
const shifter: Mapping = {
	...pedals,
	gears: Object.fromEntries(
		["1", "2", "3", "4", "5", "6", "R"].map((gear, i) => [
			gear,
			{ button: 10 + i },
		]),
	),
};

test("actions of the gearbox do what the keys always did, and others are ignored", (t) => {
	const desk = drive(t, "manual");
	const { lever, said, s } = desk;
	lever.perform("beam", s);
	lever.perform("gearUp", s);
	assert.deepEqual(said, [
		"Press the clutch {with creep} before changing gear.",
	]);
	desk.hold("ShiftLeft");
	lever.perform("gearUp", s);
	assert.equal(desk.gear, "1");
	lever.perform("gearDown", s);
	lever.perform("gearDown", s);
	assert.equal(desk.gear, "R");
	assert.equal(desk.input.gear, "R");
	lever.perform("parkingBrake", s);
	assert.equal(s.dynamics.parkingBrake, false);
	lever.perform("restartEngine", s);
	assert.deepEqual(said.slice(1), [
		"Parking brake released.",
		"Engine already running.",
	]);
	s.outcome = "clear";
	lever.perform("gearUp", s);
	assert.equal(desk.gear, "R");
});

test("without a gearbox the lever only matters to the pedals of a wheel", (t) => {
	const keys = drive(t, "assisted");
	assert.deepEqual(keys.lever.gears(keys.s), []);
	assert.equal(keys.press("Digit1"), false);
	keys.lever.perform("gearDown", keys.s);
	keys.lever.perform("restartEngine", keys.s);
	assert.equal(keys.s.gear, "R"); // this exercise starts backwards
	assert.deepEqual(keys.said, []);

	const desk = drive(t, "assisted", "corner", paddles);
	assert.deepEqual(desk.lever.gears(desk.s), ["R", "D"]);
	assert.equal(desk.s.gear, "R");
	desk.pad.axes[1] = 1;
	desk.input.poll();
	assert.equal(desk.input.command().pedal, -1);
	assert.match(desk.lever.hint(desk.s), /backwards/);
	// A paddle pulled by habit at speed must not turn the throttle into a brake.
	desk.s.speed = -1.5;
	desk.tap(0);
	assert.equal(desk.s.gear, "R");
	assert.deepEqual(desk.said, ["Stop before changing direction."]);
	desk.s.speed = 0;
	desk.tap(0);
	assert.equal(desk.s.gear, "D");
	desk.input.poll();
	assert.equal(desk.input.command().pedal, 1);
	assert.ok(desk.press("Digit1"));
	assert.equal(desk.s.gear, "R");
	// Driving with the keys in between leaves the throttle pointing that way.
	desk.pad.axes[1] = -1;
	desk.run(20, { ...rest, pedal: 1 });
	assert.equal(desk.s.gear, "D");
	assert.equal(desk.input.direction, 1);
});

test("number keys go by place in the yard and by name on the open road", (t) => {
	const yard = drive(t, "manual");
	yard.hold("ShiftLeft");
	assert.ok(yard.press("Digit3"));
	assert.equal(yard.gear, "1");
	assert.equal(yard.press("Digit5"), false); // the parking brake
	assert.equal(yard.press("Digit6"), false);
	assert.equal(yard.press("KeyW"), false);

	const road = drive(t, "manual", "country");
	assert.ok(road.lever.keysNameGears(road.s));
	assert.ok(road.press("Digit1"));
	assert.equal(road.gear, "1");
	assert.equal(road.press("Digit5"), false);
	road.s.speed = 22;
	assert.ok(road.press("Numpad5"));
	assert.equal(road.gear, "5");
	road.press("Digit1");
	assert.equal(road.gear, "5");
	assert.match(road.said.at(-1) ?? "", /Too fast for gear 1/);
	road.lever.perform("gearDown", road.s);
	assert.equal(road.gear, "4");
});

test("the gear follows an H-pattern lever once the clutch is down", (t) => {
	const desk = drive(t, "manual", "corner", shifter);
	assert.equal(desk.gear, "N");
	desk.shift("1");
	assert.equal(desk.gear, "N");
	assert.equal(desk.said.length, 1); // it says why once, not in every picture
	desk.run(20);
	assert.equal(desk.said.length, 1);
	desk.hold("ShiftLeft");
	desk.run();
	assert.equal(desk.gear, "1");
	desk.shift();
	assert.equal(desk.gear, "N");
	desk.shift("R");
	assert.equal(desk.gear, "R");
	desk.shift("4");
	assert.equal(desk.gear, "R");
	assert.match(desk.said.at(-1) ?? "", /yard only needs/);

	// A rewind puts the gearbox in neutral. The real lever is still in first.
	desk.shift("1");
	desk.hold("ShiftLeft", false);
	const { length } = desk.said;
	desk.s.rewind();
	assert.equal(desk.gear, "N");
	desk.run(5);
	assert.equal(desk.said.length, length);
	desk.hold("ShiftLeft");
	desk.run();
	assert.equal(desk.gear, "1");
	// The same goes for a new start.
	desk.s = desk.begin();
	desk.run();
	assert.equal(desk.gear, "1");

	const road = drive(t, "manual", "country", shifter);
	road.shift("1");
	assert.equal(road.gear, "1"); // the clutch works by itself there
	road.s.speed = 15;
	road.shift("4");
	assert.equal(road.gear, "4");
});

test("an H-pattern lever also moves an automatic, but never out of Park by itself", (t) => {
	const desk = drive(t, "automatic", "corner", shifter);
	assert.equal(desk.gear, "P");
	desk.hold("Space");
	desk.run(5);
	assert.equal(desk.gear, "P");
	desk.shift("2");
	assert.equal(desk.gear, "D");
	desk.shift("R");
	assert.equal(desk.gear, "R");
	desk.shift();
	assert.equal(desk.gear, "N");

	const assisted = drive(t, "assisted", "corner", shifter);
	assisted.shift("3");
	assert.equal(assisted.s.gear, "D");
	assisted.shift();
	assert.equal(assisted.s.gear, "D");
	assisted.s.speed = 1;
	assisted.shift("R");
	assert.equal(assisted.s.gear, "D"); // not before it stands
	assisted.s.speed = 0;
	assisted.run();
	assert.equal(assisted.s.gear, "R");
	assert.deepEqual(assisted.said, []);
});

test("a clutch pedal that comes up without haste pulls away at idle", (t) => {
	let last = 0;
	for (let percent = 0; percent <= 100; percent++) {
		const now = clutchTravel(percent / 100);
		assert.ok(now >= last && now - last < 0.03, `jump at ${percent}%`);
		last = now;
	}
	assert.equal(clutchTravel(0), 0);
	assert.equal(last, 1);
	for (const gear of ["1", "R"] as const) {
		const { s, lever, hold } = drive(t, "manual");
		hold("ShiftLeft");
		lever.choose(gear, s);
		lever.perform("parkingBrake", s);
		const ticks = 4 / dt;
		for (let i = 0; i <= ticks; i++)
			s.tick({ ...rest, clutch: clutchTravel(1 - i / ticks) });
		assert.ok(!s.dynamics.stalled, `stalled in ${gear}`);
		assert.ok(Math.abs(s.speed) > 1, `only ${s.speed} m/s in ${gear}`);
	}
});

test("the display always names the next step on the way to driving off", (t) => {
	const { lever, s, hold, run } = drive(t, "manual");
	const hint = () => lever.hint(s);
	assert.match(hint(), /Hold the clutch/);
	hold("ShiftLeft");
	lever.choose("1", s);
	assert.match(hint(), /Release the parking brake/);
	lever.perform("parkingBrake", s);
	run(2, { ...rest, slow: true });
	assert.match(hint(), /^\d+ rpm · Clutch 100%$/);
	// Letting go against the brakes stalls it.
	run(5 / dt, { ...rest, brake: true });
	assert.equal(hint(), "Stalled");
	assert.match(
		(() => {
			const road = drive(t, "manual", "country");
			return road.lever.hint(road.s);
		})(),
		/Choose first gear/,
	);
	const automatic = drive(t, "automatic");
	assert.match(automatic.lever.hint(automatic.s), /Hold the brake/);
});

test("the driver hears once about a device and about whatever holds it back", (t) => {
	const desk = drive(t, "assisted", "corner", pedals);
	const { news, said, offered, pad, input } = desk;
	const look = (focused = true) => {
		input.poll(focused);
		news.update();
	};
	look();
	look();
	assert.deepEqual(said, ["Test Wheel is connected."]);
	look(false); // another window has the focus
	look();
	assert.equal(said.length, 1);
	pad.axes[1] = 1;
	input.release();
	look();
	look();
	assert.match(said[1], /Let go of the throttle/);
	assert.equal(said.length, 2);
	pad.connected = false;
	look();
	pad.connected = true;
	look();
	assert.match(said[2], /^Test Wheel is connected. Let go of the throttle/);
	pad.axes[1] = -1;
	// Pedals of their own that are not there.
	input.hardware.save("1234:0001", {
		...pedals,
		brake: { axis: 0, rest: 1, end: -1, device: "0eb7:6204" },
	});
	look();
	look();
	assert.equal(said[3], "The pedals of Test Wheel are not connected.");
	desk.ports[0] = { ...pad, id: "Other Wheel (Vendor: 1234 Product: 0002)" };
	look();
	assert.equal(said[4], "Other Wheel is not set up yet.");
	// Only this one comes with a button.
	assert.deepEqual(offered, ["", "", "", "", "Set it up"]);
	assert.equal(said.length, 5);
});

test("the gearbox and the steering are kept for the next visit, the road is not", () => {
	const usual = restoreDriveSettings(null);
	assert.equal(usual.transmission, "assisted");
	for (const [name, , min, max, , value] of sliders) {
		assert.equal(usual[name], value);
		assert.ok(value >= min && value <= max);
	}
	const changed = {
		...usual,
		transmission: "manual" as const,
		resistance: 150,
		grade: 6,
	};
	const back = restoreDriveSettings(
		JSON.parse(JSON.stringify(keptSettings(changed))),
	);
	assert.deepEqual(back, { ...changed, grade: 0 });
	for (const broken of [
		{ transmission: "toString" },
		{ transmission: 3, resistance: 1e9 },
		{ centering: "100" },
		[],
		"manual",
	])
		assert.deepEqual(restoreDriveSettings(broken), usual);
});
