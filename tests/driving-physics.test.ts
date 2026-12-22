import assert from "node:assert/strict";
import test from "node:test";
import { coaching } from "../src/coaching.ts";
import {
	advance,
	axle,
	ball,
	carOf,
	type Dimensions,
	dt,
	handwheelDegrees,
	lock,
	type Rig,
	rad,
	standard,
	stationaryWheels,
	trailerHalfTrack,
	wheelTravel,
} from "../src/rig.ts";
import { Session } from "../src/session.ts";

const sizes: Dimensions[] = [standard];
for (const wheelbase of [2.4, 3.05])
	for (const overhang of [0.85, 1.3])
		for (const drawbar of [2.4, 3.9])
			for (const width of [1.86, 2.14])
				sizes.push({ wheelbase, overhang, drawbar, width });

const aligned: Rig = { x: 0, z: 0, yaw: 0, trailer: 0 };
const idle = { pedal: 0, turn: 0, slow: false, brake: false };
function close(actual: number, expected: number, tolerance = 1e-8) {
	assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);
}

test("straight travel solves the exact half-angle law in both directions", () => {
	// With the car straight, tan(bend/2) decays exponentially over forward
	// distance. It grows over reverse distance even with the wheel centred.
	for (const d of sizes) {
		for (const direction of [-1, 1]) {
			const start = 6 * rad;
			let p = { ...aligned, trailer: start };
			const travel = direction * (direction > 0 ? 2.36 : 1.08) * dt;
			const steps = Math.round(4.5 / Math.abs(travel));
			for (let i = 0; i < steps; i++) p = advance(p, 0, travel, d);
			const ratio = Math.exp((-travel * steps) / d.drawbar);
			close(Math.tan(p.trailer / 2), Math.tan(start / 2) * ratio);
			close(p.z, -travel * steps);
			close(p.x, 0);
		}
	}
});

test("initial reverse steering swings the hitch out while the trailer tail moves in", () => {
	for (const d of sizes) {
		for (const side of [-1, 1]) {
			const p = advance(aligned, side * lock, -0.01, d);
			const a = axle(p, d);
			const tailX = a.x - 1.36 * Math.sin(a.yaw);
			assert.ok(p.yaw * side < 0 && p.trailer * side > 0);
			assert.ok(ball(p, d).x * side > 0 && tailX * side < 0);
			// The trailer tyres roll backwards with almost no initial side motion.
			assert.ok(a.z > d.overhang + d.drawbar && Math.abs(a.x) < 0.00001);
		}
	}
});

test("steady bends share a turn centre and all six tyres roll their own arcs", () => {
	// Derive the hitch and trailer radii from the two right triangles at
	// the common turn centre, independently of the time integrator.
	const radius = 8;
	for (const d of sizes) {
		const hitchRadius = Math.hypot(radius, d.overhang);
		const axleRadius = Math.sqrt(hitchRadius ** 2 - d.drawbar ** 2);
		const bend =
			Math.atan(d.overhang / radius) + Math.asin(d.drawbar / hitchRadius);
		for (const side of [-1, 1]) {
			for (const direction of [-1, 1]) {
				const steer = side * Math.atan(d.wheelbase / radius);
				const step = direction * 1.08 * dt;
				const steps = Math.round(5 / dt);
				const sweep = (steps * step) / radius;
				let p = { ...aligned, trailer: -side * bend };
				let wheels = stationaryWheels();
				for (let i = 0; i < steps; i++) {
					const next = advance(p, steer, step, d);
					wheels = wheelTravel(wheels, p, next, step, d, true);
					p = next;
				}
				close(p.yaw, side * sweep);
				close(p.trailer - p.yaw, -side * bend);
				const centreX = side * radius;
				const a = axle(p, d);
				close(Math.hypot(a.x - centreX, a.z), axleRadius);
				for (const [index, tyreSide] of [-1, 1].entries()) {
					const rear = radius - tyreSide * side * carOf(standard).halfTrack;
					const front = Math.hypot(rear, d.wheelbase);
					const trailer = axleRadius - tyreSide * side * trailerHalfTrack(d);
					close(wheels.car[2 * index], rear * sweep);
					close(wheels.car[2 * index + 1], front * sweep);
					close(wheels.trailer[index], trailer * sweep);
				}
			}
		}
	}
});

test("reversing direction brakes through rest before the gear and wheel rotation change", () => {
	const s = new Session("corner", standard);
	for (let i = 0; i < 2 / dt; i++) s.tick({ ...idle, pedal: -1 });
	close(s.speed, -1.08);
	const start = s.distance;
	for (let i = 0; i < 1 / dt && s.speed; i++) {
		s.tick({ ...idle, pedal: 1 });
		assert.ok(s.speed <= 0);
		assert.equal(s.gear, "R");
		assert.equal(s.corrections, 0);
	}
	close(s.speed, 0);
	// In reverse the overrun brake disengages, so only the car's brakes stop the 2.59 t rig.
	const reverseStop = start - s.distance;
	assert.ok(reverseStop > (1.08 ** 2 / (2 * 4.7)) * 1.35 && reverseStop < 0.21);
	const before = s.wheels;
	s.tick({ ...idle, pedal: 1 });
	assert.ok(s.speed > 0);
	assert.equal(s.gear, "D");
	assert.equal(s.corrections, 1);
	assert.ok(s.wheels.car[0] > before.car[0]);
	assert.ok(s.wheels.trailer[0] > before.trailer[0]);
});

// The driver can tap left/right or release every 200 ms. No direct steering
// angle, pose changes, baked sample movement or automatic wheel centring.
const interval = Math.round(0.2 / dt);
function followCue(s: Session, slow: boolean, brake = false) {
	const cue = coaching(s);
	// Read only angles displayed on the dashboard. Reject an unexpected
	// recovery message, even if the hidden reference could still reach the goal.
	if (cue.aim === null) {
		assert.ok(
			cue.part === 3,
			JSON.stringify({ course: s.course, d: s.d, slow, cue }),
		);
		brake = true;
	}
	const error =
		handwheelDegrees(cue.aim ?? s.steer) - handwheelDegrees(s.steer);
	// A 200 ms tap turns the rim about 50 degrees including run-out.
	// Allow half a tap of error before correcting at either driving speed.
	const turn = Math.abs(error) < 25 ? 0 : Math.sign(error);
	const pedal = brake ? 0 : s.route.direction;
	for (let j = 0; j < interval; j++) s.tick({ turn, slow, pedal, brake });
}

test("rounded steering cues and the stop prompt work from beginner drills through tight gaps", () => {
	for (const course of [
		"corner",
		"forward",
		"straight",
		"couple",
		"point",
		"recover",
	] as const) {
		for (const d of sizes) {
			for (const slow of [false, true]) {
				const s = new Session(course, d, "tight");
				for (
					let i = 0;
					i < 85 / dt && !s.outcome && !s.contact && !s.nearHitch;
					i += interval
				)
					followCue(s, slow);
				const setup = JSON.stringify({ course, d, slow });
				assert.equal(s.strikes, 0, `${s.contact} ${setup}`);
				if (course === "couple") assert.ok(s.nearHitch, setup);
				else assert.equal(s.outcome, "Target reached", setup);
			}
		}
	}
});

test("town steering cues can put the whole rig in the bay after a stop and both observations", () => {
	for (const d of sizes) {
		for (const slow of [false, true]) {
			const s = new Session("drive", d, "tight");
			s.toggleIndicator(-1);
			let signalledRight = false;
			for (let i = 0; i < 160 / dt && !s.outcome && !s.contact; i += interval) {
				const lineGap = -5.4 - d.wheelbase - 0.87 - s.pose.x;
				const clear = s.log.stopped && s.log.left && s.log.right;
				const stop = !clear && lineGap < (slow ? 0.6 : 1.28);
				const park = s.pose.z <= (slow ? -30 : -29.3);
				s.look = !s.log.stopped || clear ? 0 : s.log.left ? 1 : -1;
				// Act once on the same instruction the driver sees. Reasserting
				// the stalk each tick would mask premature self-cancellation.
				if (!signalledRight && coaching(s).title === "Pull in ahead") {
					s.toggleIndicator(1);
					signalledRight = true;
				}
				followCue(s, slow, stop || park);
			}
			const setup = JSON.stringify({ d, slow });
			assert.ok(signalledRight, setup);
			assert.equal(s.strikes, 0, `${s.contact} ${setup}`);
			assert.equal(s.outcome, "Road exercise complete", setup);
		}
	}
});
