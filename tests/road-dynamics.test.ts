import assert from "node:assert/strict";
import test from "node:test";
import type { CarType } from "../src/cars.ts";
import type { Transmission } from "../src/drivetrain.ts";
import { forwardGears, fullTorque, ratios } from "../src/engine.ts";
import {
	carDimensions,
	type TrailerType,
	trailerProfiles,
} from "../src/profile.ts";
import { angle, dt, type Rig, rad, standard } from "../src/rig.ts";
import { RoadDynamics } from "../src/road-dynamics.ts";
import { type Command, Session } from "../src/session.ts";

const idle: Command = { pedal: 0, brake: false, slow: false, turn: 0 };
const gas = { ...idle, pedal: 1 };
const reverse = { ...idle, pedal: -1 };
const brake = { ...idle, brake: true };

function setup(
	car: CarType = "estate",
	type: TrailerType = "box",
	mode: Transmission = "assisted",
	attached = true,
) {
	const d = { ...trailerProfiles[type].d, ...carDimensions(car) };
	const dynamics = new RoadDynamics();
	dynamics.setupTransmission(mode);
	let speed = 0,
		way = 0;
	return {
		dynamics,
		get speed() {
			return speed;
		},
		get way() {
			return way;
		},
		from(kmh: number) {
			speed = kmh / 3.6;
			way = 0;
			dynamics.reset(speed);
		},
		run(command: Command, seconds: number, until?: (v: number) => boolean) {
			let time = 0;
			for (; time < seconds && !until?.(speed); time += dt) {
				speed = dynamics.step(speed, command, 0, 0, d, attached);
				way += speed * dt;
				assert.ok(Number.isFinite(speed));
			}
			return time;
		},
	};
}

test("a load makes the car slower, a stronger engine makes it quicker", () => {
	const to80 = (car: CarType, type: TrailerType, attached = true) =>
		setup(car, type, "assisted", attached).run(gas, 60, (v) => v >= 80 / 3.6);
	const solo = to80("estate", "box", false);
	const box = to80("estate", "box");
	const caravan = to80("estate", "caravan");
	assert.ok(solo > 5 && solo < 9, `solo ${solo} s`);
	assert.ok(solo < box && box < caravan && caravan < 17, `${box}, ${caravan}`);
	assert.ok(to80("hatch", "caravan") > caravan);
});

test("stopping distances from 80 km/h are realistic and grow in the wet", () => {
	const stop = (command: Command, grip = 1) => {
		const s = setup();
		s.from(80);
		s.dynamics.grip = grip;
		s.run(command, 30, (v) => v === 0);
		return s.way;
	};
	const firm = stop(brake);
	assert.ok(firm > 34 && firm < 46, `${firm} m`);
	assert.ok(stop(brake, 0.6) > 1.3 * firm);
	assert.ok(stop(reverse) > firm, "S brakes more gently than Space");
	assert.ok(stop({ ...brake, brakePedal: 0.3 }) > 1.5 * firm);
});

test("a swaying trailer calms down fastest when the driver brakes and holds the wheel", () => {
	const swing = (car: CarType, type: TrailerType, reaction: Command) => {
		const d = { ...trailerProfiles[type].d, ...carDimensions(car) };
		const dynamics = new RoadDynamics();
		dynamics.setupTransmission("assisted");
		let speed = 100 / 3.6,
			rig: Rig = { x: 0, z: 0, yaw: 0, trailer: 0 },
			later = 0;
		dynamics.reset(speed);
		const bend = () => angle(rig.trailer - rig.yaw);
		for (let time = 0; time < 7; time += dt) {
			// Two quick jerks at the wheel start the swing.
			const steer = (time < 0.35 ? 2 : time < 0.7 ? -2 : 0) * rad;
			const command = time < 1.6 ? { ...idle, pedal: 0.5 } : reaction;
			const next = dynamics.step(speed, command, steer, bend(), d, true);
			rig = dynamics.travelOn(rig, speed, next, steer, d, true);
			speed = next;
			assert.ok(Math.abs(bend()) < 15 * rad, `${car} with ${type}`);
			if (time > 3.6) later = Math.max(later, Math.abs(bend()));
		}
		return later / rad;
	};
	for (const [car, type] of [
		["estate", "box"],
		["estate", "caravan"],
		["suv", "horse"],
	] as const) {
		const coasting = swing(car, type, idle);
		assert.ok(swing(car, type, reverse) < 0.7 * coasting, `${type} with S`);
		assert.ok(swing(car, type, brake) < 0.7 * coasting, `${type} full brake`);
	}
});

test("lifting off lets the car roll out, and holding S never reverses at once", () => {
	const s = setup();
	s.from(80);
	const roll = s.run(idle, 60, (v) => v <= 60 / 3.6);
	assert.ok(roll > 7 && roll < 20, `80 to 60 km/h in ${roll} s`);
	s.run(reverse, 30, (v) => v === 0);
	s.run(reverse, 2);
	assert.equal(s.speed, 0, "a held brake key keeps the car standing");
	s.run(idle, 0.2);
	s.run(reverse, 2);
	assert.ok(s.speed < -0.5, "a second press reverses");
});

test("the automatic uses its gears and stays below the red line", () => {
	const s = setup();
	const used = new Set<number>();
	let most = 0;
	s.run(gas, 40, () => {
		most = Math.max(most, s.dynamics.rpm);
		used.add(Math.round(s.dynamics.rpm / 500));
		return false;
	});
	assert.ok(most < 4500 && most > 3000, `${most} rpm`);
	s.from(80);
	s.run({ ...idle, pedal: 0.25 }, 6);
	assert.ok(s.dynamics.rpm < 2300, "relaxed revs while cruising");
	assert.ok(fullTorque(2000) > fullTorque(900));
	for (let i = 1; i < forwardGears.length; i++)
		assert.ok(ratios[forwardGears[i]] < ratios[forwardGears[i - 1]]);
});

test("cruise control holds the speed uphill and ends when braking", () => {
	const s = setup("estate", "caravan");
	assert.match(s.dynamics.toggleCruise(5), /from 30/);
	s.from(80);
	s.dynamics.toggleCruise(s.speed);
	s.run(idle, 20);
	assert.ok(Math.abs(s.speed * 3.6 - 80) < 2);
	s.dynamics.grade = 4;
	s.run(idle, 25);
	assert.ok(s.speed * 3.6 > 75, `${s.speed * 3.6} km/h uphill`);
	s.run(brake, 0.1);
	assert.equal(s.dynamics.cruise, undefined);
});

test("a manual car moves off without a clutch pedal and refuses a wrong gear", () => {
	for (const pedal of [0.25, 0.5, 1]) {
		const s = setup("pickup", "transporter", "manual");
		s.dynamics.toggleParkingBrake(0);
		assert.equal(s.dynamics.engage("1", 0, false, false), "");
		s.run({ ...idle, pedal }, 6);
		assert.ok(!s.dynamics.stalled, `stalled at ${pedal}`);
		assert.ok(s.speed > 1, `${s.speed} m/s at ${pedal}`);
	}
	const s = setup("estate", "box", "manual");
	s.dynamics.toggleParkingBrake(0);
	s.dynamics.engage("1", 0, false, false);
	s.run(gas, 4);
	for (const gear of ["2", "3", "4"] as const) {
		assert.equal(s.dynamics.engage(gear, s.speed, false, false), "");
		s.run(gas, 3);
	}
	assert.ok(s.speed * 3.6 > 45, `${s.speed * 3.6} km/h`);
	assert.match(s.dynamics.engage("1", s.speed, false, false), /Too fast/);
	assert.match(s.dynamics.engage("R", s.speed, false, false), /Stop fully/);
});

test("every rig pulls away uphill in every gearbox", () => {
	const rigs = [
		["estate", "box"],
		["hatch", "caravan"],
		["pickup", "transporter"],
	] as const;
	// The steepest climb of the road is 5.7 %.
	for (const mode of ["assisted", "automatic", "manual"] as const)
		for (const [car, type] of rigs)
			for (const grade of [2, 4, 6]) {
				const name = `${mode}, ${car} with ${type}, ${grade} %`;
				const s = setup(car, type, mode);
				s.dynamics.grade = grade;
				if (mode !== "assisted")
					s.dynamics.engage(mode === "manual" ? "1" : "D", 0, true, true);
				s.dynamics.parkingBrake = false;
				let back = 0;
				s.run(gas, 6, () => {
					back = Math.min(back, s.way);
					return false;
				});
				assert.ok(s.speed > 5, `${name}: ${s.speed} m/s`);
				assert.ok(
					back > (mode === "manual" ? -0.05 : -0.01),
					`${name}: ${back}`,
				);
				assert.ok(mode !== "assisted" || !back, name);
			}
});

test("whoever has a clutch pedal needs it for every gear", () => {
	const s = setup("estate", "box", "manual");
	const open = { ...gas, clutch: 1 };
	s.run(open, 0.2);
	s.dynamics.toggleParkingBrake(0);
	assert.equal(s.dynamics.engage("1", 0, false, false), "");
	for (let clutch = 1; clutch > 0; clutch -= 0.02)
		s.run({ ...gas, clutch }, 0.05);
	s.run({ ...gas, clutch: 0 }, 1);
	assert.ok(s.speed > 3, `${s.speed} m/s`);
	assert.match(s.dynamics.engage("2", s.speed, false, false), /the clutch/);
	s.run({ ...open, pedal: 0 }, 0.2);
	assert.equal(s.dynamics.engage("2", s.speed, false, false), "");
});

test("a copy continues exactly like the original", () => {
	const s = setup();
	s.run(gas, 5);
	const twin: RoadDynamics = s.dynamics.copy();
	assert.notStrictEqual(twin.handling as unknown, s.dynamics.handling);
	const d = trailerProfiles.box.d;
	assert.equal(
		twin.step(s.speed, gas, 0.01, 0, d, true),
		s.dynamics.step(s.speed, gas, 0.01, 0, d, true),
	);
	assert.equal(twin.rpm, s.dynamics.rpm);
});

test("whoever takes over from the instructor gets their own gearbox in a gear that fits", () => {
	for (const speed of [4, 9, 14, 22]) {
		const s = new Session("country", standard);
		const d = s.dynamics as RoadDynamics;
		s.speed = speed;
		d.reset(speed);
		d.changeGearbox("manual", speed);
		assert.equal(d.parkingBrake, false);
		assert.ok(d.rpm > 1000 && d.rpm < 3600, `${speed} m/s: ${d.rpm} rpm`);
		const { gear } = d;
		for (let t = 0; t < 1; t += dt)
			s.tick({ pedal: 0.3, turn: 0, slow: false, brake: false });
		assert.equal(d.gear, gear);
		assert.equal(d.stalled, false);
		assert.ok(Math.abs(s.speed - speed) < 1.5, `${speed} -> ${s.speed}`);
		d.changeGearbox("automatic", s.speed);
		assert.equal(d.gear, "D");
	}
	const s = new Session("country", standard);
	const d = s.dynamics as RoadDynamics;
	d.changeGearbox("manual", 0);
	assert.equal(d.gear, "N");
	assert.equal(d.parkingBrake, true);
});

test("road camber pushes the rig downhill to the right and adds to felt lateral acceleration", () => {
	const d = { ...trailerProfiles.box.d, ...carDimensions("estate") };
	const dynamics = new RoadDynamics();
	dynamics.setupTransmission("assisted");
	dynamics.grade = 5;
	dynamics.uphill = Math.PI / 2; // rises towards +X, so falls to the left
	dynamics.heading = Math.PI; // facing +Z, so right is -X; flip uphill to fall right
	dynamics.uphill = -Math.PI / 2; // rises towards -X; facing +Z, falls to the right (-X)
	// Use heading = 0 (facing -Z): right is +X, so uphill = -Math.PI/2 rises -X and falls +X (right).
	dynamics.heading = 0;
	let speed = 20;
	let rig: Rig = { x: 0, z: 0, yaw: 0, trailer: 0 };
	dynamics.reset(speed);
	for (let i = 0; i < 60; i++) {
		const next = dynamics.step(
			speed,
			idle,
			0,
			angle(rig.trailer - rig.yaw),
			d,
			true,
		);
		rig = dynamics.travelOn(rig, speed, next, 0, d, true);
		speed = next;
	}
	assert.ok(rig.x > 0.01, `expected drift to the right (+x), got ${rig.x}`);
	assert.ok(Math.abs(dynamics.lateral - dynamics.handling.lateral) > 0.3);
});

test("assisted gamepad trigger brakes proportionally and cruise cancels on clutch, crash or pause", () => {
	const light = setup();
	light.from(80);
	light.run({ ...idle, pedal: -0.1 }, 1.5);
	const hard = setup();
	hard.from(80);
	hard.run({ ...idle, pedal: -1 }, 1.5);
	assert.ok(
		light.speed > hard.speed + 2,
		`light ${light.speed} vs hard ${hard.speed}`,
	);

	const manual = setup("estate", "box", "manual");
	manual.from(45);
	manual.dynamics.parkingBrake = false;
	manual.dynamics.changeGearbox("manual", manual.speed);
	manual.dynamics.toggleCruise(manual.speed);
	assert.ok(manual.dynamics.cruise !== undefined);
	manual.run({ ...idle, clutch: 1 }, 0.05);
	assert.equal(manual.dynamics.cruise, undefined);

	manual.dynamics.toggleCruise(manual.speed);
	assert.ok(manual.dynamics.cruise !== undefined);
	manual.dynamics.pauseDrive();
	assert.equal(manual.dynamics.cruise, undefined);
});

test("cruise control in automatic does not hunt gears at 38 km/h", () => {
	const s = setup("estate", "box", "automatic");
	s.from(38);
	s.dynamics.changeGearbox("automatic", s.speed);
	s.dynamics.toggleCruise(s.speed);
	const seen = new Set<string>();
	let last = s.dynamics.rpm;
	let jumps = 0;
	s.run(idle, 20, () => {
		if (Math.abs(s.dynamics.rpm - last) > 300) jumps++;
		last = s.dynamics.rpm;
		seen.add(s.dynamics.gear ?? "");
		return false;
	});
	assert.ok(jumps <= 1, `automatic hunted ${jumps} times at 38 km/h`);
	assert.ok(
		Math.abs(s.speed * 3.6 - 38) < 2,
		`speed drifted to ${s.speed * 3.6}`,
	);
});
