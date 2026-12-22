import assert from "node:assert/strict";
import test from "node:test";
import { Group, type Mesh, Vector3 } from "three";
import { driverHands, HandMotion, rimAt } from "../src/hands.ts";
import { wheelRadius } from "../src/head.ts";
import { lock, rad, steeringRatio } from "../src/rig.ts";

const fullLock = lock * steeringRatio;
const frame = 1 / 60;

// Turn the wheel through these angles at the given speed, in pictures per
// second as on a screen, and look at the hands after every picture.
function* turning(
	motion: HandMotion,
	stops: number[],
	speed: number,
	seconds = frame,
) {
	let rotation = 0;
	motion.step(rotation, seconds);
	for (const stop of stops)
		while (rotation !== stop) {
			const step = speed * seconds;
			const left = stop - rotation;
			rotation =
				Math.abs(left) <= step ? stop : rotation + Math.sign(left) * step;
			motion.step(rotation, seconds);
			yield rotation;
		}
}
const rest = (motion: HandMotion, rotation: number, seconds: number) => {
	for (let t = 0; t < seconds; t += frame) motion.step(rotation, frame);
};
const spot = ({ side, angle }: HandMotion["hands"][number]) =>
	new Vector3(side * Math.cos(angle), Math.sin(angle), 0).multiplyScalar(
		wheelRadius(false),
	);

test("the hands never cross and one of them always holds the wheel, at any speed", () => {
	for (const degrees of [30, 120, 300, 585, 1100])
		for (const seconds of [1 / 120, frame, 1 / 20]) {
			const motion = new HandMotion();
			const stops = [fullLock, -fullLock, 90 * rad, -40 * rad, 0];
			for (const _ of turning(motion, stops, degrees * rad, seconds)) {
				const [left, right] = motion.hands;
				const label = `${degrees}°/s, ${Math.round(1 / seconds)} fps`;
				assert.ok(left.holding || right.holding, label);
				// Twelve and six o'clock stay free, so the arms cannot cross either.
				for (const { angle } of [left, right])
					assert.ok(Math.abs(angle) <= 80 * rad + 1e-9, label);
				assert.ok(spot(left).distanceTo(spot(right)) > 0.09, label);
			}
		}
});

test("small corrections need no new hold, and a holding hand moves with the rim", () => {
	const motion = new HandMotion();
	const stops = [30, -30, 25, -20, 10].map((angle) => angle * rad);
	const [left, right] = motion.hands;
	const start = right.angle;
	for (const rotation of turning(motion, stops, 90 * rad)) {
		assert.ok(left.holding && right.holding);
		assert.ok(Math.abs(right.angle - start - rotation) < 1e-9);
		assert.ok(Math.abs(left.angle - start + rotation) < 1e-9);
	}
	rest(motion, 10 * rad, 2);
	assert.equal(motion.settling, false);
	assert.ok(Math.abs(right.angle - start - 10 * rad) < 1e-9, "stays there");
});

test("at rest both hands come back to a quarter to three, at full lock as well", () => {
	for (const stop of [fullLock, -fullLock, 200 * rad, 77 * rad, -130 * rad]) {
		const motion = new HandMotion();
		for (const _ of turning(motion, [stop], 500 * rad));
		rest(motion, stop, 1.6);
		assert.equal(motion.settling, false, `${stop / rad}`);
		for (const { angle, open } of motion.hands) {
			assert.equal(open, 0);
			assert.ok(angle > -25 * rad && angle < 51 * rad, `${angle / rad}`);
		}
	}
});

test("a hand changes its hold no faster than a person could, even if the wheel is thrown around", () => {
	for (const degrees of [120, 300, 585, 1100]) {
		const motion = new HandMotion();
		let before: Vector3[] | undefined;
		for (const _ of turning(motion, [fullLock, 0], degrees * rad)) {
			const now = motion.hands.map(spot);
			for (const [i, hand] of motion.hands.entries()) {
				if (!before || hand.holding) continue;
				const speed = before[i].distanceTo(now[i]) / frame;
				assert.ok(speed < 3.4, `${degrees}°/s: ${speed.toFixed(1)} m/s`);
			}
			before = now;
		}
	}
});

test("a hand that is on its way when the wheel stops goes straight home", () => {
	const motion = new HandMotion();
	let rotation = 0;
	for (const now of turning(motion, [fullLock], 400 * rad)) {
		rotation = now;
		if (motion.hands[0].open > 0.2) break;
	}
	assert.ok(rotation < fullLock);
	for (let t = 0; t < 1.5; t += frame) {
		motion.step(rotation, frame);
		assert.ok(motion.hands[0].angle < 40 * rad, "no detour over the top");
	}
	assert.equal(motion.settling, false);
});

test("a jump in a replay puts both hands back at once, always in the same place", () => {
	const seen = [0, 300 * rad].map((from) => {
		const motion = new HandMotion();
		motion.step(from, frame);
		motion.step(from + 20 * rad, frame);
		motion.step(-260 * rad, frame);
		assert.equal(motion.settling, false);
		return motion.hands.map(({ angle, open }) => [angle, open]);
	});
	assert.deepEqual(seen[0], seen[1]);
});

test("on the flat bottom of the Sport rim the hand follows the straight edge", () => {
	const radius = wheelRadius(true);
	for (let local = -Math.PI; local < Math.PI; local += rad / 2) {
		for (const rotation of [0, 40 * rad, -200 * rad]) {
			const rim = rimAt(local + rotation, rotation, true);
			const height = rim.radius * Math.sin(local);
			assert.ok(
				Math.abs(rim.radius - radius) < 1e-8 ||
					Math.abs(height + 0.835 * radius) < 1e-8,
			);
			if (Math.sin(local) < -0.96)
				assert.ok(Math.abs(Math.cos(rim.tilt - rotation)) < 1e-8);
		}
		assert.equal(rimAt(local, 0, false).radius, wheelRadius(false));
	}
});

test("gloves and sleeves stay together, each on its own half, down to the elbow", () => {
	for (const sport of [false, true]) {
		const shaft = new Group();
		const wheel = new Group();
		shaft.add(wheel);
		const hands = driverHands(wheel, sport);
		const driver = shaft.getObjectByName("Driver");
		assert.ok(driver);
		const [leftGlove, leftSleeve, rightGlove, rightSleeve] =
			driver.children as Mesh[];
		const pairs = [
			{ side: -1, glove: leftGlove, sleeve: leftSleeve },
			{ side: 1, glove: rightGlove, sleeve: rightSleeve },
		];
		for (let t = 0; t < 4; t += frame) {
			wheel.rotation.z = fullLock * Math.sin(t * 1.6);
			hands.update(true, frame);
			for (const { side, glove, sleeve } of pairs) {
				assert.ok(glove.position.distanceTo(sleeve.position) < 0.12);
				for (const along of [0, 0.1, 0.2, 0.38]) {
					const arm = new Vector3(0, 0, along)
						.applyQuaternion(sleeve.quaternion)
						.add(sleeve.position);
					assert.ok(arm.x * side > 0, `${sport} ${t.toFixed(2)} s ${along}`);
				}
			}
		}
		hands.update(false, frame);
		assert.equal(driver.visible, false);
		assert.equal(hands.settling, false, "hidden hands ask for no pictures");
	}
});
