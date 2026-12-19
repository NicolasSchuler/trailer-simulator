import assert from "node:assert/strict";
import test from "node:test";
import { Dynamics } from "../src/dynamics.ts";
import { trailerProfiles } from "../src/profile.ts";
import {
	advance,
	body,
	brakingDeceleration,
	dt,
	lock,
	rad,
	standard,
	trailerRate,
} from "../src/rig.ts";

const drive = { pedal: 1, brake: false, slow: false, turn: 0 };
const release = { ...drive, pedal: 0 };
const brake = { ...release, brake: true };

test("a loaded rig takes up torque progressively and accelerates more slowly than a car alone", () => {
	const car = new Dynamics();
	const rig = new Dynamics();
	let free = 0,
		towing = 0;
	for (let i = 0; i < 0.5 / dt; i++) {
		free = car.step(free, drive, 0, 0, standard, false);
		towing = rig.step(towing, drive, 0, 0, standard, true);
		if (!i) assert.ok(rig.longitudinal > 0 && rig.longitudinal < 0.2);
		assert.ok(free > towing);
		assert.equal(car.hitchForce, 0);
		assert.equal(car.trailerHeave, 0);
		assert.equal(car.trailerPitch, 0);
		assert.equal(car.trailerRoll, 0);
	}
	assert.ok(rig.longitudinal > 1 && rig.longitudinal < car.longitudinal);
	assert.ok(rig.hitchForce > 1000);
	assert.ok(rig.pitch > 0 && rig.heave < 0);
	assert.ok(rig.load > 0.8 && rig.rpm > 1200);
	const launchRpm = rig.rpm;
	for (let i = 0; i < 3 / dt; i++)
		towing = rig.step(towing, drive, 0, 0, standard, true);
	assert.equal(towing, 2.36);
	assert.ok(rig.hitchForce > 0 && rig.hitchForce < 200);
	assert.ok(rig.rpm < launchRpm && rig.rpm > 1000 && rig.load < 0.2);
});

test("speed caps and stop distances hold in both directions, including creep and analogue pedals", () => {
	for (const attached of [false, true])
		for (const [pedal, slow, target] of [
			[1, false, 2.36],
			[-1, false, -1.08],
			[1, true, 0.42],
			[-1, true, -0.42],
			[0.5, false, 1.18],
			[-0.5, true, -0.21],
		] as const) {
			const m = new Dynamics();
			let v = 0;
			for (let i = 0; i < 4 / dt; i++) {
				v = m.step(v, { ...drive, pedal, slow }, 0, 0, standard, attached);
				assert.ok(Math.abs(v) <= Math.abs(target));
				assert.ok(m.load >= 0 && m.load <= 1);
			}
			assert.equal(v, target);
			const soft = m.copy().step(v, release, 0, 0, standard, attached);
			let travel = 0;
			for (let i = 0; i < 1 / dt; i++) {
				const next = m.step(v, brake, 0, 0, standard, attached);
				if (!i) assert.ok(Math.abs(next) < Math.abs(soft));
				assert.ok(next * v >= 0);
				travel += ((v + next) * dt) / 2;
				v = next;
			}
			assert.equal(v, 0);
			const ideal = target ** 2 / (2 * brakingDeceleration);
			if (!attached) {
				assert.ok(Math.abs(Math.abs(travel) - ideal) < 0.0001);
			} else if (target > 0) {
				// Overrun damper lag lengthens coupled forward braking over solo,
				// especially on brief creep stops shorter than the 0.1 s lag.
				assert.ok(Math.abs(travel) > ideal && Math.abs(travel) < ideal * 1.48);
			} else {
				// Reverse auto-release leaves braking to the tow car alone.
				assert.ok(
					Math.abs(travel) > ideal * 1.35 && Math.abs(travel) < ideal * 1.6,
				);
			}
		}
});

test("forward overrun builds gradually and relieves compression, while reverse braking tensions the hitch", () => {
	const settled = new Dynamics();
	for (let i = 0; i < 3 / dt; i++)
		settled.step(0, release, 0, 0, standard, true);
	const staticHeave = settled.heave;
	const m = settled.copy();
	let v = 2.36;
	v = m.step(v, brake, 0, 0, standard, true);
	const peak = m.hitchForce;
	assert.ok(peak < -2000);
	const earlyDecel = -m.longitudinal;
	for (let i = 1; i < 0.25 / dt; i++)
		v = m.step(v, brake, 0, 0, standard, true);
	// Overrun builds after the 0.1 s damper lag, increasing deceleration and relieving hitch compression.
	assert.ok(-m.longitudinal > earlyDecel * 1.25);
	assert.ok(m.hitchForce < 0 && m.hitchForce > peak / 2);
	assert.ok(m.pitch < 0 && m.heave > staticHeave);
	for (let i = 0; i < 1 / dt && v > 0; i++) {
		v = m.step(v, brake, 0, 0, standard, true);
		assert.ok(m.hitchForce <= 0);
	}
	assert.equal(v, 0);
	m.reset();
	v = m.step(-1.08, brake, 0, 0, standard, true);
	assert.ok(m.hitchForce > 2000);
	for (let i = 1; i < 0.2 / dt; i++) v = m.step(v, brake, 0, 0, standard, true);
	assert.ok(m.pitch > 0);
});

test("disabling overrun brake lengthens stopping distance and light braking is unaffected by rain", () => {
	function measureStop(
		d: typeof standard,
		grip: number,
		brakePedal = 1,
		v = 8 / 3.6,
	) {
		const m = new Dynamics();
		m.grip = grip;
		let dist = 0;
		for (let i = 0; i < 5 / dt && v > 0; i++) {
			const next = m.step(v, { ...brake, brakePedal }, 0, 0, d, true);
			dist += ((v + next) * dt) / 2;
			v = next;
		}
		assert.equal(v, 0);
		return dist;
	}
	const box = trailerProfiles.box.d;
	const brakedStop = measureStop(box, 1);
	const unbrakedStop = measureStop({ ...box, braked: false }, 1);
	assert.ok(
		unbrakedStop > brakedStop * 1.3 && unbrakedStop < brakedStop * 1.55,
		`unbraked ${unbrakedStop} vs braked ${brakedStop}`,
	);
	// Light 20% service braking stays below wet adhesion and matches dry vs wet.
	const lightDry = measureStop(box, 1, 0.2);
	const lightWet = measureStop(box, 0.68, 0.2);
	assert.ok(Math.abs(lightDry - lightWet) < 1e-6);
	// Full braking lengthens in rain.
	const fullWet = measureStop(box, 0.68, 1);
	assert.ok(fullWet > brakedStop * 1.35);
});

test("straightening a heavy articulated trailer in Neutral transfers kinetic energy consistently", () => {
	const horse = { ...trailerProfiles.horse.d, trailerType: "box" as const };
	const size = body(horse);
	const yawRadius =
		Math.hypot(horse.width, size.boxFront + size.boxBack) / Math.sqrt(12);
	const meff = (bend: number) => {
		const ratio = Math.cos(bend);
		const bt = trailerRate(bend, 0, horse);
		return (
			horse.carMass +
			horse.mass *
				(ratio ** 2 + (yawRadius * bt) ** 2 + (0.05 * horse.drawbar * bt) ** 2)
		);
	};
	// Compare coasting straight vs straightening from 50° to isolate the inertial coupling.
	function coast(initialBend: number) {
		const d = new Dynamics();
		d.setupTransmission("automatic");
		d.select(3, 0, true, false);
		let p = { x: 0, z: 0, yaw: 0, trailer: initialBend };
		let v = 3;
		for (let i = 0; i < 1.5 / dt; i++) {
			const bend = p.trailer - p.yaw;
			const next = d.step(v, release, 0, bend, horse, true);
			p = advance(p, 0, ((v + next) * dt) / 2, horse);
			v = next;
		}
		return { v, bend: p.trailer - p.yaw };
	}
	const straight = coast(0);
	const bent = coast(50 * rad);
	// Straightening increases effective mass, slowing the rig significantly more than straight rolling drag.
	assert.ok(bent.v < straight.v - 0.35);
	const straightRetention =
		(0.5 * meff(0) * straight.v ** 2) / (0.5 * meff(0) * 3 ** 2);
	const bentRetention =
		(0.5 * meff(bent.bend) * bent.v ** 2) / (0.5 * meff(50 * rad) * 3 ** 2);
	assert.ok(Math.abs(bentRetention - straightRetention) < 0.08);
});

test("turning the steering wheel loads an angled drawbar without a kick on reset", () => {
	for (const speed of [2.36, -1.08]) {
		const cmd = { ...drive, pedal: Math.sign(speed) };
		const bend = 24 * rad;
		const start = 10 * rad;
		const end = start + 0.3 * rad;
		const m = new Dynamics();
		const step = (steer: number) => {
			assert.equal(m.step(speed, cmd, steer, bend, standard, true), speed);
			return m.hitchForce;
		};
		const steady = step(end);
		assert.equal(step(end), steady);
		step(start);
		// Only the change in hitch velocity projected onto the drawbar
		// differs from a rig at the same speed, steer and articulation.
		const axial = (steer: number) =>
			speed *
			(Math.cos(bend) -
				((standard.overhang * Math.tan(steer)) / standard.wheelbase) *
					Math.sin(bend));
		const expected = (900 * (axial(end) - axial(start))) / dt;
		assert.ok(Math.abs(step(end) - steady - expected) < 1e-8);
		assert.equal(step(end), steady);
		step(start);
		m.reset(speed);
		assert.equal(step(end), steady);
	}
});

test("seeking to a signed travel distance reproduces the road after the suspension settles", () => {
	for (const speed of [2.36, -1.08]) {
		const cmd = { ...drive, pedal: Math.sign(speed) };
		const moving = new Dynamics();
		const seek = new Dynamics();
		for (let i = 0; i < 2 / dt; i++)
			moving.step(speed, cmd, 0, 0, standard, true);
		seek.reset(speed, 2 * speed);
		for (let i = 0; i < 4 / dt; i++) {
			moving.step(speed, cmd, 0, 0, standard, true);
			seek.step(speed, cmd, 0, 0, standard, true);
		}
		for (const key of ["roughness", "heave", "roll", "trailerHeave"] as const)
			assert.ok(Math.abs(seek[key] - moving[key]) < 1e-8, key);
	}
});

test("roll follows the turn, road inputs excite independent axles and the vertical ball joint stays closed", () => {
	for (const turn of [-1, 1]) {
		const m = new Dynamics();
		const steering = turn * 25 * rad;
		const dims = { ...standard, drawbar: turn === 1 ? 2.4 : 3.9 };
		let v = 0,
			rough = 0,
			up = 0,
			down = 0;
		for (let i = 0; i < 5 / dt; i++) {
			v = m.step(v, drive, steering, 0, dims, true);
			const ball = m.heave - dims.overhang * Math.sin(m.pitch);
			const socket = m.trailerHeave + dims.drawbar * Math.sin(m.trailerPitch);
			assert.ok(Math.abs(ball - socket) < 1e-10);
			assert.ok(Math.abs(m.pitch) < 2 * rad && Math.abs(m.roll) < rad);
			assert.ok(m.roughness >= 0 && m.roughness <= 1);
			if (i > 3 / dt) {
				assert.ok(m.roll * turn > 0 && m.lateral * turn > 0);
				assert.ok(
					Math.abs(m.lateral - (v * v * Math.tan(steering)) / dims.wheelbase) <
						1e-9,
				);
				rough = Math.max(rough, m.roughness);
				up = Math.max(up, m.trailerHeave);
				down = Math.min(down, m.trailerHeave);
			}
		}
		assert.ok(rough > 0.1 && up - down > 0.001);
	}
});

test("motion after an impact settles at rest, reset and copy isolate independent attempts", () => {
	const m = new Dynamics();
	let v = 0;
	for (let i = 0; i < 0.5 / dt; i++)
		v = m.step(v, drive, lock, 0.4, standard, true);
	const snapshot = m.copy();
	const duplicate = m.copy();
	m.impact(v);
	assert.equal(m.hitchForce, 0);
	assert.ok(m.active);
	assert.notDeepEqual(snapshot, m);
	for (let i = 0; i < 4 / dt; i++) {
		assert.equal(m.step(0, release, lock, 0.4, standard, true), 0);
		const next = snapshot.step(v, brake, lock, 0.4, standard, true);
		assert.equal(next, duplicate.step(v, brake, lock, 0.4, standard, true));
		v = next;
	}
	assert.deepEqual(snapshot, duplicate);
	assert.equal(m.active, false);
	assert.ok(Math.abs(m.rpm - 820) < 1e-3);
	m.reset();
	assert.deepEqual(m, new Dynamics());
});
