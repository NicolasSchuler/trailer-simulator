import assert from "node:assert/strict";
import test from "node:test";
import { actions } from "../src/actions.ts";
import { DriveLog } from "../src/drive.ts";
import { controller, frameSeconds, Input } from "../src/input.ts";
import { dt, lock, rad, standard, steeringRatio } from "../src/rig.ts";
import { Session } from "../src/session.ts";
import { Steering } from "../src/steering.ts";
import { stands } from "../src/work-view.ts";

function controls() {
	const scene = Object.assign(new EventTarget() as HTMLCanvasElement, {
		getBoundingClientRect: () => ({
			left: 0,
			top: 0,
			width: 1200,
			height: 720,
		}),
		setPointerCapture: () => {},
	});
	const input = new Input(scene, () => {});
	input.waitForNeutral = false;
	input.wheelPoint = (x, y) => ({ x: (x - 600) / 150, y: (640 - y) / 150 });
	const pointer = (
		type: string,
		clientX: number,
		clientY = 490,
		pointerId = 1,
	) =>
		scene.dispatchEvent(
			Object.assign(new Event(type), {
				pointerId,
				button: 0,
				clientX,
				clientY,
			}),
		);
	const drag = () => {
		pointer("pointerdown", 600);
		pointer("pointermove", 750, 640);
		pointer("lostpointercapture", 750, 640);
	};
	const scroll = () =>
		scene.dispatchEvent(
			Object.assign(new Event("wheel"), {
				deltaX: 200,
				deltaY: 0,
			}),
		);
	return { input, pointer, drag, scroll };
}

function mockGamepad(t: import("node:test").TestContext) {
	const buttons = Array.from({ length: 8 }, () => ({ value: 0 }));
	const pad = {
		id: "test controls",
		connected: true,
		mapping: "standard",
		axes: [0, 0],
		buttons,
	};
	const previous = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
	Object.defineProperty(navigator, "getGamepads", {
		configurable: true,
		value: () => [pad],
	});
	t.after(() => {
		if (previous) Object.defineProperty(navigator, "getGamepads", previous);
		else Reflect.deleteProperty(navigator, "getGamepads");
	});
	return pad;
}
test("background input cannot drive an Assisted car or launch it when focus returns", (t) => {
	const { input } = controls();
	const pad = mockGamepad(t);
	const { buttons } = pad;
	input.poll();
	input.release();
	input.poll(false);
	buttons[7].value = 1;
	pad.axes[0] = 1;
	input.poll(false);
	assert.equal(input.command().pedal, 0);
	assert.equal(input.command().steerTo, undefined);
	input.poll(true);
	assert.equal(input.command().pedal, 0);
	buttons[7].value = pad.axes[0] = 0;
	input.poll(true);
	buttons[7].value = 1;
	input.poll(true);
	assert.equal(input.command().pedal, 1);
});

test("instructor braking ignores a held analogue brake until it is released and pressed again", (t) => {
	const pad = mockGamepad(t);
	const { buttons } = pad;
	for (const wheel of [false, true]) {
		const { input } = controls();
		input.gear = "D";
		if (wheel)
			input.wheel = {
				index: 0,
				steer: { axis: 0, rest: 0, end: 1 },
				brake: { axis: 1, rest: 0, end: 1 },
			};
		const pressure = (value: number) => {
			buttons[6].value = value;
			pad.axes[1] = value ? 0.035 + 0.965 * value : 0;
			input.poll();
		};
		pad.axes[0] = 0;
		pressure(0);
		pad.axes[0] = 0.5;
		pressure(0.03);
		assert.ok(input.command().brake);
		input.release();
		input.poll();
		// Pausing a normal drive must not disconnect the physical brake.
		assert.ok(Math.abs((input.command().brakePedal ?? 0) - 0.03) < 1e-8);
		const s = new Session("drive", standard);
		s.dynamics.setupTransmission("automatic");
		s.dynamics.select(4, 0, true, false);
		s.instructorBrake = true;
		s.speed = 1;
		for (let i = 0; i < 60; i++) {
			input.poll();
			const command = input.command(i, s.instructorBrake);
			assert.ok(!command.brake);
			assert.equal(command.brakePedal, undefined);
			s.tick(command);
		}
		assert.equal(s.instructorBrake, true);
		assert.equal(s.speed, 0);
		pressure(0);
		s.tick(input.command(61, s.instructorBrake));
		assert.equal(s.instructorBrake, true);
		pressure(0.35);
		assert.equal(input.waitForNeutral, true);
		const fresh = input.command(62, s.instructorBrake);
		assert.ok(fresh.brake);
		assert.ok(Math.abs((fresh.brakePedal ?? 0) - 0.35) < 1e-8);
		s.tick(fresh);
		assert.equal(s.instructorBrake, false);
		input.release();
		input.keys.add("Space");
		assert.equal(input.command(undefined, true).brake, true);
		assert.equal(input.command(undefined, true).brakePedal, undefined);
	}
});

// ------------------------------------------------- Walking round the rig ---

const atTheHitch = () => {
	const all = controls();
	const { reach, azimuth, elevation, distance } = stands.hitch;
	Object.assign(all.input, { orbit: true, reach });
	all.input.walkTo(azimuth, elevation, distance);
	return all;
};
test("a long swipe ends at the last good place, and the way back begins at once", () => {
	const { input, pointer } = atTheHitch();
	const { azimuth, elevation } = stands.hitch.reach;
	pointer("pointerdown", 600);
	pointer("pointermove", 360);
	assert.equal(input.azimuth, azimuth[1]);
	pointer("pointermove", 380, 1490);
	assert.ok(input.azimuth < azimuth[1] - 0.1);
	assert.equal(input.elevation, elevation[1]);
	pointer("pointermove", 1200, -500);
	assert.equal(input.azimuth, azimuth[0]);
	assert.equal(input.elevation, elevation[0]);
});

test("the driving keys walk round and come closer, but only when nobody can drive", () => {
	const { zoom, azimuth } = stands.hitch.reach;
	const hold = (key: string, byKeys = true, seconds = 3) => {
		const { input } = atTheHitch();
		input.setKey(key, true, 0);
		for (let time = 0; time < seconds; time += dt) {
			input.command(time);
			input.stroll(dt, byKeys);
		}
		return input;
	};
	for (const key of ["ArrowRight", "KeyD"])
		assert.equal(hold(key).azimuth, azimuth[1], key);
	for (const key of ["ArrowLeft", "KeyA"])
		assert.equal(hold(key).azimuth, azimuth[0], key);
	for (const key of ["ArrowUp", "KeyW"])
		assert.equal(hold(key).zoom, zoom[0], key);
	for (const key of ["ArrowDown", "KeyS"])
		assert.equal(hold(key).zoom, zoom[1], key);
	assert.equal(hold("KeyD", false).azimuth, stands.hitch.azimuth);
	// One second is enough for a good look at the other side.
	const second = hold("ArrowLeft", true, 0.5).azimuth - stands.hitch.azimuth;
	assert.ok(second < -0.4 && second > -0.5, `${second}`);
	// In the seat there is only a head to turn.
	const { input } = controls();
	input.setKey("KeyD", true, 0);
	input.command(0);
	for (let time = 0; time < 1; time += dt) input.stroll(dt, true);
	assert.ok(input.yaw > 0.8, `${input.yaw}`);
	assert.equal(input.azimuth, controls().input.azimuth);
});

test("the right stick walks too", (t) => {
	const pad = mockGamepad(t);
	const { input } = atTheHitch();
	pad.axes.push(1, -1);
	input.poll();
	for (let time = 0; time < 2; time += dt) input.stroll(dt, false);
	const { azimuth, zoom } = stands.hitch.reach;
	assert.equal(input.azimuth, azimuth[1]);
	assert.equal(input.zoom, zoom[0]);
});

test("the same lower-screen drag steers in the cockpit and looks around at the window", () => {
	const { input, pointer, drag, scroll } = controls();
	let window = false;
	input.canSteerFromView = () => !window;
	pointer("pointerdown", 600);
	pointer("pointermove", 750, 640);
	assert.equal(input.command().steerTo, Math.PI / 2 / steeringRatio);
	assert.equal(input.look().yaw, 0);
	pointer("pointerup", 750, 640);
	// Releasing a rim drag clears steerTo so the wheel holds at rest and unwinds when rolling.
	assert.equal(input.command().steerTo, undefined);
	window = true;
	drag();
	scroll();
	assert.equal(input.command().steerTo, undefined);
	assert.ok(input.look().yaw > 0);
	window = false;
	input.centreView();
	assert.equal(input.command().steerTo, undefined);
	scroll();
	assert.equal(input.command().steerTo, 200 * rad * 0.038);
});

test("temporary side glances, mirrors and gamepad look cannot steer by mouse or trackpad", () => {
	for (const key of ["KeyZ", "KeyX", "KeyB", "KeyQ", "KeyE"]) {
		const { input, drag, scroll } = controls();
		input.keys.add(key);
		scroll();
		drag();
		assert.equal(input.command().steerTo, undefined, key);
	}
	for (const view of [
		{ lean: true },
		{ look: 0.8 },
		{ pitch: 1 },
		{ focus: 1 },
	]) {
		const { input, drag, scroll } = controls();
		Object.assign(input.pad, view);
		scroll();
		drag();
		assert.equal(input.command().steerTo, undefined);
	}
	const { input, drag, scroll } = controls();
	input.focus = -1;
	scroll();
	drag();
	assert.equal(input.command().steerTo, undefined);
	input.orbit = true;
	const distance = input.zoom;
	scroll();
	assert.ok(input.zoom > distance);
	assert.equal(input.command().steerTo, undefined);
});

test("the bar under the thumb steers wherever the driver looks", () => {
	for (const grip of ["bar", "stick"] as const) {
		const { input, pointer } = controls();
		input.canSteerFromView = () => false; // leaning out of the window
		input.steerTo(0.2, grip);
		assert.equal(input.command().steerTo, 0.2);
		// The other thumb enlarges a mirror, then turns the head.
		input.focus = -1;
		assert.equal(input.command().steerTo, 0.2);
		pointer("pointerdown", 400, 300, 2);
		pointer("pointermove", 700, 300, 2);
		assert.ok(input.look().yaw > 1);
		assert.equal(input.command().steerTo, 0.2);
		// Keys still win, and a new start lets go.
		input.setKey("KeyA", true, 0);
		assert.equal(input.command().steerTo, undefined);
		input.setKey("KeyA", false, 0);
		input.steerTo(0.2, grip);
		input.release();
		assert.equal(input.command().steerTo, undefined);
	}
});

test("two fingers zoom around the rig, and the one that stays turns nothing", () => {
	const { input, pointer } = controls();
	Object.assign(input, { orbit: true, zoom: 8, azimuth: 0 });
	pointer("pointerdown", 500, 400, 1);
	pointer("pointerdown", 700, 400, 2);
	pointer("pointermove", 400, 400, 1);
	pointer("pointermove", 800, 400, 2);
	assert.equal(input.zoom, 4, "fingers twice as far apart, rig twice as near");
	assert.equal(input.azimuth, 0);
	pointer("pointermove", 2000, 400, 2);
	assert.equal(input.zoom, 2.4, "never inside the rig");
	pointer("lostpointercapture", 2000, 400, 2);
	pointer("pointermove", 300, 400, 1);
	assert.equal(input.azimuth, 0);
	pointer("lostpointercapture", 300, 400, 1);
	pointer("pointerdown", 500, 400, 1);
	pointer("pointermove", 600, 400, 1);
	assert.notEqual(input.azimuth, 0, "a new touch turns the view again");
	// In the driver's seat a second finger changes nothing.
	Object.assign(input, { orbit: false, zoom: 8 });
	pointer("lostpointercapture", 600, 400, 1);
	pointer("pointerdown", 100, 100, 1);
	pointer("pointerdown", 300, 100, 2);
	pointer("pointermove", 900, 100, 2);
	assert.equal(input.zoom, 8);
});

test("behind the trailer, stepping back begins where the eye really is", () => {
	const behind = () => {
		const all = controls();
		Object.assign(all.input, { orbit: true, zoom: 2.4 });
		all.input.leastDistance = () => 6;
		return all;
	};
	const { input, pointer, scroll } = behind();
	pointer("pointerdown", 600);
	pointer("pointermove", 750);
	pointer("lostpointercapture", 750);
	assert.equal(
		input.zoom,
		2.4,
		"on the other side they are as close as before",
	);
	scroll();
	assert.ok(input.zoom > 6, `${input.zoom}`);

	const fingers = behind();
	fingers.pointer("pointerdown", 400, 400, 1);
	fingers.pointer("pointerdown", 800, 400, 2);
	fingers.pointer("pointermove", 600, 400, 1);
	assert.equal(fingers.input.zoom, 12);

	const keys = behind();
	keys.input.stroll(dt, true);
	assert.equal(keys.input.zoom, 2.4, "nobody has pressed anything");
	keys.input.setKey("KeyS", true, 0);
	keys.input.command(0);
	keys.input.stroll(dt, true);
	assert.ok(keys.input.zoom > 6, `${keys.input.zoom}`);
});

test("a wheel drag cannot resume after switching away from the driving view", () => {
	const { input, pointer } = controls();
	pointer("pointerdown", 560);
	input.keys.add("KeyZ");
	pointer("pointermove", 640);
	input.keys.clear();
	pointer("pointermove", 720);
	assert.equal(input.command().steerTo, undefined);
});

test("pointer steering takes over after a controller disconnects or while a stick is held", () => {
	const { input, pointer, scroll } = controls();
	input.pad = controller({ axes: [0.75], buttons: [] });
	assert.ok((input.command().steerTo ?? 0) > 0);
	input.pad = controller();
	assert.equal(input.command().steerTo, undefined);
	scroll();
	assert.equal(input.command().steerTo, 200 * rad * 0.038);
	input.pad = controller({ axes: [-0.75], buttons: [] });
	assert.ok((input.command().steerTo ?? 0) < 0);
	pointer("pointerdown", 600);
	pointer("pointermove", 750, 640);
	assert.equal(input.command().steerTo, Math.PI / 2 / steeringRatio);
	pointer("lostpointercapture", 750, 640);
	assert.equal(input.command().steerTo, undefined);
	input.pad.steer = 0;
	assert.equal(input.command().steerTo, undefined);
	input.pad.steer = -0.5;
	assert.ok((input.command().steerTo ?? 0) < 0);
	input.pad.steer = 0;
	assert.equal(input.command().steerTo, 0);
});

test("releasing a pointer rim drag lets rolling self-centring unwind and physical wheels use wheel source and rotation", (t) => {
	const { input, pointer } = controls();
	const rack = new Steering();
	input.getSteering = () => rack.angle;
	pointer("pointerdown", 600);
	pointer("pointermove", 750, 640);
	for (let i = 0; i < 15; i++) rack.step(input.command(), 0);
	const dragged = rack.angle;
	assert.ok(Math.abs(dragged - Math.PI / 2 / steeringRatio) < 1e-4);
	pointer("pointerup", 750, 640);
	assert.equal(input.command().steerTo, undefined);
	// Holds at rest, then unwinds while rolling forward.
	for (let i = 0; i < 60; i++) rack.step(input.command(), 0);
	assert.equal(rack.angle, dragged);
	for (let i = 0; i < 120; i++) rack.step(input.command(), 2);
	assert.ok(rack.angle < dragged * 0.8);

	// Mapped hardware wheel uses source: "wheel" and 1:1 rotation range.
	const pad = mockGamepad(t);
	input.wheel = {
		index: 0,
		rotation: 900,
		steer: { axis: 0, rest: 0, end: 1 },
	};
	pad.axes[0] = 0;
	input.poll();
	// 20% of ±450° (accounting for 0.8% deadzone) = 90° rim angle = 6° road angle.
	pad.axes[0] = 0.008 + 0.992 * 0.2;
	input.poll();
	// The pointer left the car's wheel elsewhere, so it turns over to the real
	// one quickly instead of jumping.
	const cmd = input.command();
	assert.equal(cmd.source, "wheel");
	const step = (cmd.steerTo ?? 0) - rack.angle;
	assert.ok(step > 0 && step < (6 * rad) / steeringRatio);
	for (let i = 0; i < 60; i++) rack.step(input.command(), 0);
	assert.ok(Math.abs(rack.angle - (90 * rad) / steeringRatio) < 1e-6);
	// The stop of a 900° wheel is full lock, although the car's wheel has 1050°.
	pad.axes[0] = 1;
	input.poll();
	assert.equal(input.command().steerTo, lock);
});

test("a keyboard driver can check both directions from the stop line and move off", () => {
	const { input } = controls();
	const log = new DriveLog();
	const stopped = { x: -9.35, z: 1.75, yaw: Math.PI / 2, trailer: Math.PI / 2 };
	for (const key of [actions.lookLeft.keys[0], actions.lookRight.keys[0]]) {
		input.keys.add(key);
		assert.ok(input.look().yaw * (key === "KeyX" ? -1 : 1) > 1);
		log.tick(stopped, standard, 0, -1, 0.25, input.look().yaw);
		input.keys.delete(key);
		assert.equal(input.look().yaw, 0);
	}
	assert.ok(log.stopped && log.left && log.right);
	log.tick({ ...stopped, x: -8.8 }, standard, 1, -1, 0.1, input.look().yaw);
	assert.ok(log.entered);
	assert.equal(log.missed, "");
});

test("a short tap on a mirror or look key is a glance, a held key looks as long as it is held", (t) => {
	const { input } = controls();
	let now = 1000;
	t.mock.method(performance, "now", () => now);
	const tap = (code: string, ms: number) => {
		input.setKey(code, true, now);
		now += ms;
		input.setKey(code, false, now);
	};
	tap("KeyQ", 90);
	assert.equal(input.look().focus, -1);
	now += 1000;
	assert.equal(input.look().focus, -1);
	now += 300;
	assert.equal(input.look().focus, 0);
	tap("KeyB", 90);
	assert.ok(input.look().yaw > 1);
	// Another key ends the glance, and a long press leaves nothing behind.
	tap("KeyX", 90);
	assert.ok(input.look().yaw < -1);
	now += 1300;
	tap("KeyE", 800);
	assert.equal(input.look().focus, 0);
	// Steering is no glance.
	tap("KeyA", 90);
	assert.equal(input.look().yaw, 0);
});

test("grabbing the visible rim gives the same angle at any scale and either side of the wheel", () => {
	for (const radius of [72, 120, 190]) {
		const { input, pointer } = controls();
		input.wheelPoint = (x, y) => ({
			x: (x - 600) / radius,
			y: (500 - y) / (0.8 * radius),
		});
		const at = (kind: string, degrees: number) =>
			pointer(
				kind,
				600 + radius * Math.sin(degrees * rad),
				500 - 0.8 * radius * Math.cos(degrees * rad),
			);
		for (const start of [0, 90, 160, 270]) {
			at("pointerdown", start);
			at("pointermove", start + 45);
			const target = input.command().steerTo;
			assert.ok(
				target !== undefined &&
					Math.abs((target * steeringRatio) / rad - 45) < 1e-8,
			);
			at("lostpointercapture", start + 45);
			input.release();
		}
		at("pointerdown", 0);
		for (let turn = 30; turn <= 600; turn += 30) at("pointermove", turn);
		assert.equal(input.command().steerTo, lock);
		at("pointermove", 570);
		assert.ok(
			Math.abs(
				(input.command().steerTo ?? 0) - (lock - (30 * rad) / steeringRatio),
			) < 1e-8,
		);
	}
});

test("dragging across the dashboard or hub looks around instead of turning an invisible wheel", () => {
	for (const y of [360, 640]) {
		const { input, pointer } = controls();
		pointer("pointerdown", 600, y);
		pointer("pointermove", 650, y);
		assert.equal(input.command().steerTo, undefined);
		assert.ok(input.look().yaw > 0);
	}
});

test("short keyboard taps between rendered frames are replayed at the same physics time", () => {
	const simulate = (frame: number) => {
		const { input } = controls();
		const steering = new Steering();
		let lag = 0;
		let previous = 0;
		for (let now = frame; now <= 600; now += frame) {
			for (const [stamp, pressed] of [
				[11, true],
				[34, true],
				[82, false],
			] as const) {
				if (stamp > previous && stamp <= now)
					input.setKey("KeyD", pressed, stamp);
			}
			lag += frameSeconds(now, previous);
			while (lag >= dt) {
				steering.step(input.command(now - (lag - dt / 2) * 1000), 0);
				lag -= dt;
			}
			previous = now;
		}
		return steering.angle;
	};
	const fast = simulate(10);
	assert.ok(fast > 0);
	assert.equal(simulate(40), fast);
	assert.equal(simulate(100), fast);
	assert.equal(simulate(150), fast);
	assert.equal(simulate(200), fast);
	assert.equal(frameSeconds(4000, 1000), 0.25);
	assert.equal(frameSeconds(990, 1000), 0);
	const { input } = controls();
	input.setKey("KeyD", true, 30);
	input.release();
	assert.equal(input.command(100).turn, 0);
});

test("the touch bar is a rim in the yard and a stick on the open road", () => {
	const { input } = controls();
	const settle = (course: "corner" | "country", kmh: number) => {
		const s = new Session(course, standard);
		if (s.road) s.road.laneHelp = false;
		input.steerTo(0.9 * lock, s.road ? "stick" : "bar");
		assert.equal(input.command().source, s.road ? "stick" : "pointer");
		for (let i = 0; i < 120; i++) {
			s.speed = kmh / 3.6;
			s.tick(input.command());
		}
		return Math.abs(s.steer / rad) * steeringRatio;
	};
	const between = (degrees: number, low: number, high: number) =>
		assert.ok(degrees > low && degrees < high, `${degrees}° at the wheel`);
	between(settle("corner", 0), 0.89 * 525, 0.91 * 525);
	// The faster the car, the less the end of the bar turns the wheel.
	between(settle("country", 30), 110, 180);
	between(settle("country", 80), 20, 40);
	input.release();
	assert.equal(input.pointerTarget, undefined);
});

test("creep that a finger has switched on outlasts a window", () => {
	const { input } = controls();
	input.creeping = true;
	input.release();
	assert.ok(input.command().slow);
	input.creeping = false;
	assert.ok(!input.command().slow);
});
