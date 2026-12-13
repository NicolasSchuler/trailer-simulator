import assert from "node:assert/strict";
import test from "node:test";
import { Group, Mesh, Vector3 } from "three";
import { crossoverPose, driverHands, gripPose } from "../src/hands.ts";
import { wheelRadius } from "../src/head.ts";
import { lock, rad, steeringRatio } from "../src/rig.ts";

test("hand-over-hand steering keeps one grip closed and clears the opposite glove", () => {
	for (const sport of [false, true]) {
		const limit = lock * steeringRatio;
		let previous: Vector3[] | undefined;
		for (let theta = -limit; theta <= limit; theta += rad / 4) {
			const grips = [-1, 1].map((side) => crossoverPose(theta, side, sport));
			assert.ok(grips.some((hand) => hand.relaxed === 0));
			const points = grips.map(
				({ radius, angle, lift }) =>
					new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, lift),
			);
			assert.ok(points[0].distanceTo(points[1]) > 0.09);
			// A quarter degree of wheel travel should never teleport a wrist,
			// including where the next hand-over-hand cycle starts.
			if (previous)
				for (const i of [0, 1])
					assert.ok(points[i].distanceTo(previous[i]) < 0.004);
			previous = points;
		}
		for (const direction of [-1, 1]) {
			for (const side of [-1, 1])
				assert.ok(
					side *
						Math.cos(crossoverPose(direction * 100 * rad, side, sport).angle) <
						0,
				);
		}
	}
});

test("the hands alternate on their own side of the rim right through both locks", () => {
	for (const sport of [false, true]) {
		const limit = lock * steeringRatio;
		for (let theta = -limit; theta <= limit; theta += rad / 4) {
			const l = gripPose(theta, -1, sport),
				r = gripPose(theta, 1, sport);
			assert.ok(l.relaxed === 0 || r.relaxed === 0);
			for (const side of [-1, 1]) {
				const h = side < 0 ? l : r;
				assert.ok(h.relaxed >= 0 && h.relaxed <= 1);
				assert.ok(side * Math.cos(h.angle) > 0.75);
				const localY = h.radius * Math.sin(h.angle - theta);
				const circularRadius = sport ? 0.181 : 0.186;
				assert.ok(
					Math.abs(h.radius - circularRadius) < 1e-8 ||
						(sport && Math.abs(localY + 0.835 * circularRadius) < 1e-8),
				);
				// On the flat segment the back of the hand follows the straight
				// edge, even if the contact point is off-centre.
				if (sport && Math.sin(h.angle - theta) < -0.96)
					assert.ok(Math.abs(Math.cos(h.tiltOnRim - theta)) < 1e-8);
				const after = gripPose(theta + rad / 4, side, sport);
				const step = after.angle - h.angle;
				assert.ok(Math.abs(step) < rad, "no jumps at a regrip");
				if (!h.relaxed && !after.relaxed)
					assert.ok(
						Math.abs(step - rad / 4) < 1e-8,
						"follows the same point on the rim",
					);
			}
		}
	}
});

test("the open hand returns smoothly at both keyboard and drag speeds, including over the flat rim corners", () => {
	for (const sport of [false, true]) {
		const shaft = new Group();
		const wheel = new Group();
		shaft.add(wheel);
		const hands = driverHands(wheel, sport);
		const driver = shaft.getObjectByName("Driver");
		assert.ok(driver);
		const last = driver.children.map(() => new Vector3());
		const limit = lock * steeringRatio;
		const step = rad / 4;
		// The poses follow angle, so a ratio to rim travel bounds speed
		// for any input. The wrist travels farther as it also pivots.
		const rimTravel = wheelRadius(sport) * step;
		for (let rotation = -limit; rotation <= limit; rotation += step) {
			wheel.rotation.z = rotation;
			hands.update(true);
			driver.children.forEach((part, i) => {
				assert.ok(part instanceof Mesh);
				const maxTravel = rimTravel * (part.morphTargetInfluences ? 1.8 : 2.8);
				if (rotation > -limit)
					assert.ok(part.position.distanceTo(last[i]) < maxTravel);
				last[i].copy(part.position);
			});
		}
	}
});

test("hand positions, finger curl and sleeve attachment are reproducible after seeking or changing view", () => {
	const shaft = new Group();
	const wheel = new Group();
	shaft.add(wheel);
	const hands = driverHands(wheel, true);
	const driver = shaft.getObjectByName("Driver");
	assert.ok(driver);
	const pose = () => {
		driver.updateMatrixWorld(true);
		return driver.children.map((part) => {
			assert.ok(part instanceof Mesh);
			const sphere = part.geometry.boundingSphere;
			assert.ok(sphere && sphere.radius < 0.25 && sphere.radius > 0.05);
			return [
				...part.matrixWorld.elements,
				...(part.morphTargetInfluences ?? []),
			];
		});
	};
	wheel.rotation.z = 31 * rad;
	hands.update(true);
	const first = pose();
	assert.ok(first.some((p) => p[16] > 0.9));
	hands.update(false);
	assert.equal(driver.visible, false);
	wheel.rotation.z = -45 * rad;
	hands.update(true);
	assert.equal(driver.visible, true);
	assert.notDeepEqual(pose(), first);
	wheel.rotation.z = 31 * rad;
	hands.update(true);
	assert.deepEqual(pose(), first);
});
