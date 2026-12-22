import assert from "node:assert/strict";
import test from "node:test";
import { lock, rad, steeringRatio } from "../src/rig.ts";
import {
	buttonAxis,
	defaultLinearity,
	hatStep,
	type Mapping,
	pressed,
	steeringAngle,
	wheelAxes,
} from "../src/wheel.ts";
import { Guide, rotationFrom } from "../src/wheel-guide.ts";
import {
	deviceKey,
	deviceName,
	inStartUpMode,
	isKnownWheel,
	knownRotation,
	preset,
	pressName,
} from "../src/wheel-profiles.ts";
import { parseMapping, parseMappings } from "../src/wheel-store.ts";

const g29 = "G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)";

test("every browser's way of writing vendor and product gives the same key", () => {
	for (const id of [
		g29,
		"046d-c24f-G29 Driving Force Racing Wheel",
		"46d-c24f-G29 Driving Force Racing Wheel",
		"Logitech (STANDARD GAMEPAD Vendor: 046D Product: C24F)",
	])
		assert.equal(deviceKey(id), "046d:c24f", id);
	assert.equal(deviceKey("eb7-20-FANATEC Wheel"), "0eb7:0020");
	// Without ids the description itself identifies the device.
	const xinput = "Xbox 360 Controller (XInput WHEEL)";
	assert.equal(deviceKey(xinput), xinput);
	assert.equal(deviceKey(` ${"x".repeat(300)}`).length, 80);
});

test("devices get a short name, known wheels their own", () => {
	assert.equal(deviceName(g29), "Logitech G29");
	assert.equal(
		deviceName("Generic  USB Joystick (Vendor: 0079 Product: 0006)"),
		"Generic USB Joystick",
	);
	assert.equal(deviceName("0079-0006-Generic Joystick"), "Generic Joystick");
	assert.equal(
		deviceName("Xbox 360 Controller (XInput STANDARD GAMEPAD)"),
		"Xbox controller",
	);
	assert.equal(
		deviceName(
			"DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
		),
		"PlayStation controller",
	);
	assert.equal(deviceName(""), "Controller");
	assert.equal(knownRotation("044f:b677"), 1080);
	assert.equal(knownRotation("346e:0002"), undefined);
	assert.ok(isKnownWheel("346e:0002") && !isKnownWheel("0079:0006"));
	assert.ok(!isKnownWheel("constructor"));
	assert.ok(inStartUpMode("046d:c294") && !inStartUpMode("046d:c24f"));
});

test("only wheels with a documented layout drive without a setup", () => {
	const windows = preset(g29, 10);
	const linux = preset(g29, 6);
	assert.equal(windows?.brake?.axis, 5);
	assert.equal(linux?.brake?.axis, 3);
	assert.equal(windows?.rotation, 900);
	assert.deepEqual(windows?.gears?.R, { button: 18 });
	// Released pedals read +1. Nothing may drive before they are heard.
	const resting = [0, 1, 1, 0, 0, 1, 0, 0, 0, 3.2857];
	assert.deepEqual(wheelAxes(resting, windows ?? {}), {
		steer: 0,
		accelerator: 0,
		brake: 0,
		clutch: 0,
	});
	const unheard = resting.map(() => Number.NaN);
	assert.equal(wheelAxes(unheard, windows ?? {}).accelerator, 0);
	// The four directions of the D-pad exist in both ways of counting.
	assert.deepEqual(windows?.buttons?.lookRight, { hat: 9, step: 2 });
	assert.deepEqual(linux?.buttons?.lookRight, { axis: 4, rest: 0, end: 1 });
	// Unusual axis counts and undocumented wheels go through the setup.
	assert.equal(preset(g29, 8), undefined);
	assert.equal(
		preset("Thrustmaster (Vendor: 044f Product: b66e)", 10),
		undefined,
	);
	assert.equal(preset("046d-c29b-G27", 10)?.gears, undefined);
});

test("switches have the names printed on the device", () => {
	assert.equal(pressName({ button: 4 }, g29), "Right paddle");
	assert.equal(pressName({ button: 23 }, g29), "Enter");
	assert.equal(
		pressName({ button: 4 }, "G27 (Vendor: 046d Product: c29b)"),
		"Right paddle",
	);
	assert.equal(
		pressName({ button: 0 }, "G27 (Vendor: 046d Product: c29b)"),
		"Button 1",
	);
	assert.equal(pressName({ button: 0 }, "Pad", true), "A");
	assert.equal(pressName({ button: 3 }, "0eb7-0001-Wheel"), "Button 4");
	assert.equal(pressName({ hat: 9, step: 6 }, g29), "D-pad left");
	assert.equal(pressName({ axis: 5, rest: 0, end: -1 }, g29), "D-pad up");
	assert.equal(pressName({ axis: 5, rest: 0, end: -1 }), "Lever 6 back");
});

test("damaged storage never drives the car and never costs more than it has to", () => {
	const steer = { axis: 0, rest: 0, end: 1 };
	const brake = { axis: 5, rest: 1, end: -1 };
	for (const damaged of [
		{ steer, brake: { axis: 5, rest: 1, end: 1 } }, // no travel
		{ steer, brake: { axis: -1, rest: 1, end: -1 } },
		{ steer, brake: { axis: 1.5, rest: 1, end: -1 } },
		{ steer, brake: { axis: "5", rest: 1, end: -1 } },
		{ steer, brake: { axis: 5, rest: 1, end: Number.NaN } },
		{ steer, brake: { ...brake, device: 7 } },
		{ steer, brake: null },
		[steer, brake],
		"wheel",
		null,
	])
		assert.equal(parseMapping(damaged), undefined, JSON.stringify(damaged));
	const mapping = parseMapping({
		steer: { ...steer, extra: 1 },
		brake,
		rotation: 9000,
		deadZone: 0.02,
		linearity: "1",
		vibration: 1,
		buttons: {
			pause: { button: 9 },
			hazards: { button: -1 },
			wipers: { hat: 9, step: 8 },
			forward: { button: 1 }, // not meant for buttons
			toString: { button: 2 },
		},
		gears: {},
	});
	assert.deepEqual(mapping, {
		steer,
		brake,
		deadZone: 0.02,
		buttons: { pause: { button: 9 } },
	});
	// One damaged device leaves the others alone, and the list stays short.
	const many = Object.fromEntries(
		Array.from({ length: 30 }, (_, i) => [`device ${i}`, { steer }]),
	);
	const devices = { ...many, broken: { steer: 1 }, "046d:c24f": { steer } };
	const mappings = parseMappings({ devices });
	assert.ok(mappings.has("046d:c24f") && !mappings.has("broken"));
	assert.ok(mappings.size < 15);
	for (const data of [undefined, [], { devices: [1] }, { devices: "x" }])
		assert.equal(parseMappings(data).size, 0);
});

test("a real wheel turns the car's wheel one to one around the centre and reaches full lock at its stop", () => {
	const rim = (degrees: number, feel?: Mapping) =>
		(steeringAngle(degrees / ((feel?.rotation ?? 900) / 2), feel) *
			steeringRatio) /
		rad;
	// Most of the travel of a 900° wheel, and all of one that turns further.
	for (const degrees of [-200, -10, 0, 1, 90, 280])
		assert.ok(Math.abs(rim(degrees) - degrees) < 1e-9, String(degrees));
	for (const degrees of [-500, 300, 520])
		assert.ok(
			Math.abs(rim(degrees, { rotation: 1080 }) - degrees) < 1e-9,
			String(degrees),
		);
	for (const rotation of [180, 270, 540, 900, 1050, 1080, 2520]) {
		assert.equal(steeringAngle(1, { rotation }), lock, String(rotation));
		assert.equal(steeringAngle(-1, { rotation }), -lock, String(rotation));
		let last = -1;
		for (let position = 0; position <= 1.001; position += 0.01) {
			const angle = steeringAngle(Math.min(1, position), { rotation });
			assert.ok(angle >= last, `${rotation} at ${position}`);
			last = angle;
		}
	}
	// The driver decides how much of the travel stays one to one.
	assert.ok(Math.abs(rim(400, { linearity: 0.9 }) - 400) < 1e-9);
	assert.ok(rim(100, { linearity: 0 }) > 103);
	assert.ok(defaultLinearity({ rotation: 1080 }) === 1);
	assert.ok(defaultLinearity({ rotation: 180 }) === 0);
});

test("pedal curves keep both ends, and the dead zone hides an uneasy centre", () => {
	const wheel: Mapping = {
		steer: { axis: 0, rest: 0, end: 1 },
		brake: { axis: 1, rest: 1, end: -1 },
		accelerator: { axis: 2, rest: 0, end: 1 },
		brakeResponse: 2,
		throttleResponse: 0.5,
		deadZone: 0.05,
	};
	const half = wheelAxes([0.04, 0, 0.5], wheel);
	assert.equal(half.steer, 0);
	assert.ok(half.brake > 0.65 && half.brake < 0.75);
	assert.ok(half.accelerator > 0.2 && half.accelerator < 0.27);
	const full = wheelAxes([1, -1, 1], wheel);
	assert.deepEqual([full.steer, full.brake, full.accelerator], [1, 1, 1]);
	const none = wheelAxes([0, 1, 0], wheel);
	assert.deepEqual([none.steer, none.brake, none.accelerator], [0, 0, 0]);
});

test("a hat reads as eight directions, and a diagonal presses its neighbours", () => {
	const values = [-1, -0.714, -0.4286, -0.1429, 0.1429, 0.4286, 0.7143, 1];
	assert.deepEqual(values.map(hatStep), [0, 1, 2, 3, 4, 5, 6, 7]);
	for (const neutral of [1.2857, 3.2857, 0, Number.NaN])
		assert.equal(hatStep(neutral), undefined, String(neutral));
	const up = { hat: 0, step: 0 };
	assert.ok(
		pressed([1], up) && pressed([-0.714], up) && !pressed([-0.4286], up),
	);
	const right = { hat: 0, step: 2 };
	assert.ok(pressed([-0.714], right) && !pressed([-1], right));
	const lever = { axis: 0, rest: -1, end: 1 };
	assert.ok(pressed([0.4], lever) && !pressed([-0.6], lever));
	const buttons: number[] = [];
	buttons[buttonAxis + 3] = 1;
	assert.ok(
		pressed(buttons, { button: 3 }) && !pressed(buttons, { button: 2 }),
	);
});

test("a quarter turn tells the rotation in spite of an unsteady hand", () => {
	for (const rotation of [180, 270, 540, 900, 1080, 2520])
		for (const quarter of [86, 90, 94])
			assert.equal(
				rotationFrom((quarter * 2) / rotation),
				rotation,
				`${rotation} from ${quarter}`,
			);
	// What the maker says counts when it fits, but not when the driver has
	// changed it in the wheel's own software.
	assert.equal(rotationFrom(0.75, 240), 240);
	assert.equal(rotationFrom(0.2, 1080), 900);
	assert.equal(rotationFrom(180 / 800), 800);
});

// Moves scripted devices the way a person would and lets the guide listen at
// 60 pictures per second.
function drill(
	devices: Record<string, number[]>,
	known: (device: string) => Mapping = () => ({}),
) {
	const guide = new Guide(known);
	let now = 1000;
	let jitter = 0;
	const wait = (ms: number) => {
		for (const end = now + ms; now < end; now += 1000 / 60) {
			const frame = Object.entries(devices).map(([device, axes]) => {
				const noise = jitter * Math.sin(now * 1.7);
				return [device, axes.map((n) => n + noise)] as const;
			});
			guide.hear(new Map(frame), now);
		}
	};
	const move = (device: string, axis: number, to: number, ms = 200) => {
		const from = devices[device][axis];
		const parts = Math.max(1, Math.round(ms / 20));
		for (let i = 1; i <= parts; i++) {
			devices[device][axis] = from + ((to - from) * i) / parts;
			wait(20);
		}
	};
	const pedal = (device: string, axis: number, to: number) => {
		const rest = devices[device][axis];
		move(device, axis, to);
		wait(150);
		move(device, axis, rest);
		wait(400);
	};
	const press = (device: string, button: number) => {
		devices[device][buttonAxis + button] = 1;
		wait(80);
		devices[device][buttonAxis + button] = 0;
		wait(80);
	};
	const centre = () => {
		guide.next();
		wait(1000);
	};
	// Let the guide show the result and go on by itself.
	const settle = () => wait(1000);
	return {
		guide,
		wait,
		move,
		pedal,
		press,
		centre,
		settle,
		shake: (range: number) => {
			jitter = range;
		},
	};
}
const withButtons = (axes: number[], count = 24) => {
	for (let i = 0; i < count; i++) axes[buttonAxis + i] = 0;
	return axes;
};
const own = "044f:b66e";

test("the setup learns a whole wheel, one step at a time", () => {
	const devices = {
		[own]: withButtons([0.004, 1, 1, 0, 0, 1, 0, 0, 0, 3.2857]),
	};
	const { guide, move, wait, pedal, press, centre, settle } = drill(devices);
	centre();
	assert.equal(guide.step, "steer");
	assert.ok(!guide.canFinish);
	move(own, 0, 0.6);
	assert.ok(guide.view(new Map([[own, devices[own]]])).turn > 200);
	move(own, 0, 1);
	wait(300);
	assert.ok(guide.learned);
	settle();
	// Still at the stop: nothing is measured before the wheel was centred.
	assert.equal(guide.step, "rotation");
	settle();
	assert.ok(!guide.learned);
	move(own, 0, 0, 400);
	move(own, 0, 0.17, 400);
	settle();
	assert.equal(guide.draft.rotation, 1080);
	settle();
	assert.equal(guide.step, "accelerator");
	pedal(own, 2, -1);
	assert.ok(guide.learned);
	settle();
	// Press the wrong pedal first.
	pedal(own, 2, -1);
	assert.equal(guide.note, "That is the throttle.");
	assert.ok(!guide.learned && !guide.draft.brake);
	pedal(own, 5, -0.8);
	assert.equal(guide.note, "");
	settle();
	assert.equal(guide.step, "clutch");
	guide.next();
	assert.equal(guide.step, "paddles");
	press(own, 4);
	press(own, 5);
	settle();
	assert.equal(guide.step, "shifter");
	for (const button of [12, 13, 14, 14, 15, 16]) press(own, button);
	assert.equal(guide.target, "6");
	guide.next(); // a lever with five gears
	press(own, 18);
	settle();
	assert.equal(guide.step, "buttons");
	press(own, 7);
	assert.equal(guide.draft.buttons?.hazards, undefined);
	guide.target = "hazards";
	press(own, 7);
	guide.target = "lookLeft";
	move(own, 9, 0.7143, 1);
	wait(50);
	assert.equal(guide.target, undefined);

	const { result } = guide;
	assert.deepEqual(result, parseMapping(JSON.parse(JSON.stringify(result))));
	assert.deepEqual(result.steer, { axis: 0, rest: 0, end: 1 });
	assert.deepEqual(result.buttons, {
		gearUp: { button: 4 },
		gearDown: { button: 5 },
		hazards: { button: 7 },
		lookLeft: { hat: 9, step: 6 },
	});
	assert.deepEqual(Object.keys(result.gears ?? {}), [
		"1",
		"2",
		"3",
		"4",
		"5",
		"R",
	]);
	assert.equal(result.clutch, undefined);
	const live = (throttle: number, brake: number) => {
		const { accelerator, brake: braking } = wheelAxes(
			[0, 1, throttle, 0, 0, brake],
			result,
		);
		return [accelerator, braking];
	};
	assert.deepEqual(live(1, 1), [0, 0]);
	assert.deepEqual(live(-1, -0.8), [1, 1]);
});

test("the setup copes with jitter, a loose socket and pedals on half an axis", () => {
	const { guide, wait, move, pedal, centre, settle, shake } = drill({
		[own]: [0, 0, 0, 0],
	});
	shake(0.015);
	centre();
	move(own, 0, -1);
	wait(400);
	settle();
	guide.next(); // keep the usual rotation
	pedal(own, 1, 1);
	settle();
	pedal(own, 2, -1);
	settle();
	const { steer, accelerator, brake } = guide.result;
	assert.deepEqual(steer, { axis: 0, rest: 0, end: -1 });
	assert.ok(accelerator && accelerator.axis === 1 && accelerator.end > 0.9);
	assert.ok(brake && brake.axis === 2 && brake.end < -0.9);
	for (const noise of [-0.015, 0.015]) {
		const released = wheelAxes([0, noise, noise], guide.result);
		assert.deepEqual([released.accelerator, released.brake], [0, 0]);
		const held = wheelAxes([0, 1 + noise, -1 + noise], guide.result);
		assert.deepEqual([held.accelerator, held.brake], [1, 1]);
	}

	// An axis that jumps all the time cannot become a pedal.
	const loose = [0, 1, 0];
	const uneasy = drill({ [own]: loose });
	uneasy.guide.next();
	for (let i = 0; i < 200; i++) {
		loose[2] = i % 2 ? 0.9 : -0.9;
		uneasy.wait(16);
	}
	assert.equal(uneasy.guide.step, "steer");
	uneasy.guide.next();
	assert.equal(uneasy.guide.step, "accelerator");
	for (let i = 0; i < 60; i++) {
		loose[2] = i % 2 ? 0.9 : -0.9;
		uneasy.wait(16);
	}
	assert.ok(!uneasy.guide.learned);
	uneasy.pedal(own, 1, -1);
	assert.equal(uneasy.guide.draft.accelerator?.axis, 1);
});

test("two pedals on one axis work, with a note about it", () => {
	const { guide, pedal, centre, wait } = drill({ [own]: [0, 0] });
	centre();
	guide.next();
	assert.equal(guide.step, "accelerator"); // without a wheel no rotation
	pedal(own, 1, -1);
	wait(1000);
	pedal(own, 1, 1);
	assert.match(guide.note, /share one axis/);
	wait(3000);
	assert.equal(guide.step, "brake"); // time to read the note
	const at = (value: number) => wheelAxes([0, value], guide.result);
	assert.ok(at(-1).accelerator === 1 && at(-1).brake === 0);
	assert.ok(at(1).accelerator === 0 && at(1).brake === 1);
	assert.ok(at(0).accelerator === 0 && at(0).brake === 0);
});

test("pedals and shifter may be devices of their own, even if they show up late", () => {
	const devices: Record<string, number[]> = { [own]: withButtons([0, 0, 0]) };
	const { guide, move, wait, pedal, press, centre, settle } = drill(devices);
	centre();
	move(own, 0, 1);
	wait(300);
	settle();
	guide.next();
	assert.equal(guide.step, "accelerator");
	// The browser shows the pedals only now, halfway down.
	devices["0eb7:6204"] = [-0.2, 1, 1];
	wait(50);
	assert.equal(guide.step, "centre");
	assert.match(guide.note, /Another device/);
	devices["0eb7:6204"][0] = 1;
	centre();
	assert.equal(guide.step, "accelerator");
	pedal("0eb7:6204", 0, -1);
	settle();
	pedal("0eb7:6204", 1, -1);
	settle();
	guide.next();
	guide.next();
	assert.equal(guide.step, "shifter");
	devices.shifter = withButtons([]);
	wait(50);
	guide.back(); // do not bother to centre everything for a shifter
	assert.equal(guide.step, "shifter");
	press("shifter", 0);
	assert.equal(guide.device, own);
	assert.deepEqual(guide.result.accelerator?.device, "0eb7:6204");
	assert.deepEqual(guide.result.gears, { 1: { button: 0, device: "shifter" } });
	assert.equal(guide.result.steer?.device, undefined);
});

test("an axis that the browser has not heard yet rests at an end or in the middle", () => {
	const devices = { [own]: [0.01, Number.NaN, Number.NaN] };
	const { guide, move, wait, pedal, centre, settle } = drill(devices);
	centre();
	move(own, 0, 1);
	wait(300);
	settle();
	guide.next();
	devices[own][1] = 0.93; // first reading of a pedal that rests at +1
	wait(20);
	move(own, 1, -1);
	wait(150);
	move(own, 1, 1);
	wait(400);
	assert.ok(guide.learned);
	const { accelerator } = guide.draft;
	assert.ok(accelerator && accelerator.rest === 1 && accelerator.end < -0.9);
	settle();
	pedal(own, 1, -1);
	assert.equal(guide.note, "That is the throttle.");
});

test("triggers and other analogue buttons can be pedals, plain buttons cannot", () => {
	const devices = { pad: withButtons([0, 0, 0, 0], 17) };
	const { guide, move, wait, pedal, press, centre, settle } = drill(devices);
	centre();
	move("pad", 0, 1);
	wait(300);
	settle();
	guide.next();
	press("pad", 0);
	wait(400);
	assert.ok(!guide.learned);
	pedal("pad", buttonAxis + 7, 1);
	assert.equal(guide.draft.accelerator?.axis, buttonAxis + 7);
	settle();
	pedal("pad", buttonAxis + 6, 1);
	settle();
	guide.next();
	// A pedal is no switch any more.
	guide.target = "gearUp";
	press("pad", 7);
	assert.equal(guide.target, "gearUp");
	press("pad", 5);
	assert.deepEqual(guide.draft.buttons?.gearUp, { button: 5, device: "pad" });
});

test("back never loses an answer or jumps forward again, and remove takes one back", () => {
	const { guide, move, wait, pedal, press, centre, settle } = drill({
		[own]: withButtons([0, 1, 1]),
	});
	centre();
	move(own, 0, 1);
	wait(300);
	settle();
	guide.next();
	pedal(own, 1, -1);
	settle();
	assert.equal(guide.step, "brake");
	guide.back();
	wait(3000);
	assert.equal(guide.step, "accelerator");
	assert.ok(guide.canFinish && guide.assigned);
	guide.remove();
	assert.ok(!guide.canFinish);
	assert.equal(guide.assigned, undefined);
	pedal(own, 2, -1);
	assert.equal(guide.draft.accelerator?.axis, 2);
	settle();
	guide.next();
	guide.next();
	press(own, 3);
	press(own, 2);
	settle();
	press(own, 9);
	assert.equal(guide.target, "2");
	press(own, 9);
	assert.equal(guide.note, "That is gear 1.");
	guide.target = "1";
	guide.remove();
	// An empty shifter would hold the car in neutral.
	assert.equal(guide.result.gears, undefined);
});

test("setting a wheel up again keeps its buttons and settings, but not its axes", () => {
	const known = preset(g29, 10) ?? {};
	const key = "046d:c24f";
	const { guide, move, wait, centre, settle, press } = drill(
		{ [key]: withButtons([0, 1, 1, 0, 0, 1, 0, 0, 0, 3.2857]) },
		() => ({ ...known, brakeResponse: 1.5 }),
	);
	centre();
	move(key, 0, 1);
	wait(300);
	settle();
	assert.deepEqual(guide.result.buttons, known.buttons);
	assert.deepEqual(guide.result.gears, known.gears);
	assert.equal(guide.result.brakeResponse, 1.5);
	assert.equal(guide.result.brake, undefined);
	// A button that gets a new function gives up the old one.
	guide.go("buttons");
	guide.target = "wipers";
	press(key, 2);
	assert.equal(guide.draft.buttons?.hazards, undefined);
	assert.match(guide.note, /Hazard lights/);
	// The setup that was there before is not touched.
	assert.deepEqual(known.buttons?.hazards, { button: 2 });
});
