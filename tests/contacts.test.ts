import assert from "node:assert/strict";
import test from "node:test";
import { route } from "../src/course.ts";
import {
	blocked,
	coneContact,
	detachedContact,
	straightCones,
} from "../src/parking.ts";
import {
	axle,
	ball,
	body,
	carOf,
	dt,
	offset,
	outline,
	standard,
} from "../src/rig.ts";
import { Session } from "../src/session.ts";

const d = standard;
const reverse = { pedal: -1, brake: false, slow: false, turn: 0 };

test("the tight straight pull-up stops at the parked tow ball before the bumpers meet", () => {
	const s = new Session("straight", d, "tight", true);
	for (let i = 0; i < 1.35 / dt; i++) s.tick({ ...reverse, pedal: 1 });
	for (let i = 0; i < 1 / dt; i++)
		s.tick({ ...reverse, pedal: 0, brake: true });
	assert.equal(s.contact, "Car at parked car");
	assert.ok(s.failed);
	assert.equal(s.strikes, 1);
	assert.equal(s.speed, 0);
	const bumper = s.pose.z - body(d).carFront;
	const surface = ball(s.parkedVehicles[0], standard).z + 0.03;
	assert.ok(bumper >= surface && bumper < surface + 0.02);
});

test("either car's tow ball can touch a bumper or the other ball when uncoupled", () => {
	for (const yaw of [0, Math.PI / 2, -0.81]) {
		const p = { x: 2, z: 1, yaw, trailer: yaw };
		for (const gap of [0, 0.01]) {
			const ahead = {
				...offset(p, 0, -body(d).carFront - d.overhang - 0.03 - gap),
				yaw,
				trailer: yaw,
			};
			const behind = {
				...offset(p, 0, 2 * d.overhang + 0.06 + gap),
				yaw: yaw + Math.PI,
			};
			const expected = gap === 0 ? "Car at parked car" : "";
			assert.equal(blocked(p, d, [ahead], false), expected);
			assert.equal(blocked(ahead, d, [p], false), expected);
			assert.equal(blocked(p, d, [behind], false), expected);
		}
	}
});

test("a tow ball clears a mirror and a high side rail but can strike a trailer wheel", () => {
	const p = { x: 0, z: 0, yaw: 0, trailer: 0 };
	const across = (x: number, z: number) => ({
		x: x + d.overhang,
		z,
		yaw: Math.PI / 2,
		trailer: Math.PI / 2,
	});
	const byMirror = across(1.1, -2.13);
	assert.equal(blocked(p, d, [byMirror]), "");
	assert.equal(blocked(byMirror, d, [p], false), "");
	const trailer = axle(p, d);
	const byWheel = across(0.95, trailer.z);
	assert.equal(blocked(p, d, [byWheel]), "Trailer at parked car");
	assert.equal(blocked(p, d, [byWheel], false), "");
	assert.equal(blocked(p, d, [across(0.95, trailer.z + 0.87)]), "");
	const behind = {
		x: 0,
		z: trailer.z + body(d).boxBack + d.overhang + 0.03,
		yaw: Math.PI,
	};
	assert.equal(blocked(p, d, [behind]), "Trailer at parked car");
	assert.equal(blocked(p, d, [{ ...behind, z: behind.z + 0.01 }]), "");
});

test("the ball can reach the raised socket but an overrun hits the drawbar in any orientation", () => {
	for (const yaw of [0, Math.PI / 2, -0.81]) {
		const socket = { x: 4, z: -6, yaw };
		const parked = { ...offset(socket, 0, d.drawbar), yaw };
		const contact = (side: number, back: number) =>
			detachedContact(
				{ ...offset(socket, side, back - d.overhang), yaw },
				d,
				parked,
			);
		assert.equal(contact(0, 0), "");
		assert.equal(contact(0, 0.049), "");
		assert.equal(contact(0, 0.05), "Drawbar reached");
		// Near the damper, move the 3 cm ball clear of its 7.5 cm half-width.
		assert.equal(contact(0.104, 0.09), "Drawbar reached");
		assert.equal(contact(0.106, 0.09), "");
		assert.equal(contact(0.6, 0.15), "Drawbar reached", "bumper at socket");
		assert.equal(contact(1.3, 1.21), "Drawbar reached", "bumper at A-frame");
		assert.equal(contact(1.3, 1.18), "");
		const width = (d.width + carOf(standard).width) / 2;
		assert.equal(contact(width, 1.45), "Car at trailer");
		assert.equal(contact(width + 0.01, 1.45), "");
	}
});

test("an off-axis car reverses past the socket without hitting a phantom wall", () => {
	const s = new Session("couple", d);
	for (let i = 0; i < 12 / dt && s.dock.back > -0.1; i++)
		s.tick(
			i < 2.5 / dt ? { ...reverse, turn: -1 } : { ...reverse, steerTo: 0 },
		);
	const shape = body(d);
	const car = outline(
		s.pose,
		carOf(standard).width,
		shape.carFront,
		shape.carBack,
	);
	const trailer = outline(s.parked, d.width, shape.boxFront, shape.boxBack);
	assert.ok(s.dock.back <= -0.1 && s.dock.lateral > 5.5);
	assert.ok(
		Math.min(...trailer.map((p) => p.x)) - Math.max(...car.map((p) => p.x)) >
			1.25,
	);
	assert.equal(s.strikes, 0);
	assert.equal(s.contact, "");
});

test("a stationary overshoot or a collision cannot substitute for a clean hitch approach", () => {
	const s = new Session("couple", d);
	const end = s.route.path.at(-1);
	assert.ok(end);
	s.pose = { ...end, z: end.z + 0.02 };
	assert.equal(s.contactAt(s.pose), "");
	assert.equal(s.nearHitch, false);
	assert.equal(s.stepOut(), false);
	for (let i = 0; i < 1 / dt; i++) s.tick(reverse);
	assert.equal(s.contact, "Drawbar reached");
	assert.equal(s.nearHitch, false);
	assert.equal(s.stepOut(), false);
});

test("straight exercise uses the actual marker footprints, including near misses", () => {
	const target = route("straight", d).target;
	const [left, farLeft] = straightCones(target);
	const carX = left.x + 0.175 + carOf(standard).width / 2;
	const boxX = left.x + 0.175 + d.width / 2;
	const byCone = (x: number, z: number) =>
		coneContact({ x, z, yaw: 0, trailer: 0 }, d, target);
	assert.equal(byCone(carX, farLeft.z), "Car at the cone");
	assert.equal(byCone(carX + 0.01, farLeft.z), "");
	const z = left.z - d.drawbar - d.overhang;
	assert.equal(byCone(boxX, z), "Trailer at the cone");
	assert.equal(byCone(boxX + 0.01, z), "");
});

test("a cone between the A-frame beams clears both, but either beam can strike it", () => {
	const target = route("straight", d).target;
	const [left] = straightCones(target);
	const yaw = Math.PI / 4;
	const acrossCone = (side: number) => {
		const p = offset({ ...left, yaw }, side, -d.overhang - 0.9);
		return coneContact({ ...p, yaw, trailer: yaw }, d, target);
	};
	assert.equal(acrossCone(0), "");
	assert.equal(acrossCone(-0.24), "Drawbar at the cone");
	assert.equal(acrossCone(0.24), "Drawbar at the cone");
});

test("a short steering input can no longer take the trailer through a cone", () => {
	const s = new Session("straight", d);
	for (let i = 0; i < 10.1 / dt; i++)
		s.tick({ ...reverse, turn: i >= 4 / dt && i < 4.15 / dt ? 1 : 0 });
	assert.equal(s.contact, "Trailer at the cone");
	assert.equal(s.strikes, 1);
	assert.equal(s.speed, 0);
	assert.equal(s.outcome, "");
});

test("all supported rig extremes can approach the hitch and pass between the cones", () => {
	const rigs = [standard];
	for (const wheelbase of [2.4, 3.05])
		for (const overhang of [0.85, 1.3])
			for (const drawbar of [2.4, 3.9])
				for (const width of [1.86, 2.14])
					rigs.push({ wheelbase, overhang, drawbar, width });
	for (const rig of rigs) {
		for (const course of ["couple", "straight"] as const) {
			const s = new Session(course, rig, "tight");
			const obstacle = s.route.path.find((p) => s.contactAt(p));
			assert.equal(obstacle, undefined, JSON.stringify({ course, rig }));
			s.pose = s.route.path[s.end];
			if (course === "couple") assert.ok(s.nearHitch);
			else assert.ok(s.result.done);
		}
	}
});
