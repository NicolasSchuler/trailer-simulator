import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { type CarType, cars } from "../src/cars.ts";
import {
	DriverHead,
	eyePose,
	forwardFieldOfView,
	projectGrip,
	restoreEyePose,
	steeringColumn,
	wheelRadius,
} from "../src/head.ts";
import { blocked, mirrors } from "../src/parking.ts";
import { carDimensions } from "../src/profile.ts";
import { standard } from "../src/rig.ts";
import {
	aimMirror,
	defaultViewSetup,
	towingMirrors,
	type ViewSetup,
} from "../src/view-setup.ts";

function mirror(
	side: number,
	patch: Partial<ViewSetup> = {},
	body = new T.Group(),
) {
	const camera = new T.PerspectiveCamera(29, 768 / 392, 0.05, 340);
	aimMirror(
		camera,
		side,
		{ ...defaultViewSetup, ...patch },
		body,
		cars.estate,
		2.73,
		false,
	);
	const ray = camera.getWorldDirection(new T.Vector3());
	return { ray, position: camera.position, fov: camera.getEffectiveFOV() };
}

test("independent mirror angles point outwards and up on each side, retaining the stock view at zero", () => {
	const left = mirror(-1);
	const right = mirror(1);
	assert.ok(Math.abs(left.ray.x + right.ray.x) < 1e-10);
	assert.ok(left.ray.z > 0.97 && left.ray.y < -0.12);
	const leftAim = { leftYaw: 6, leftPitch: 5 };
	const rightAim = { rightYaw: 6, rightPitch: 5 };
	const adjustedLeft = mirror(-1, leftAim);
	const adjustedRight = mirror(1, rightAim);
	assert.ok(adjustedLeft.ray.x < left.ray.x && adjustedLeft.ray.y > left.ray.y);
	assert.ok(
		adjustedRight.ray.x > right.ray.x && adjustedRight.ray.y > right.ray.y,
	);
	assert.deepEqual(mirror(-1, rightAim), left);
	assert.deepEqual(mirror(1, leftAim), right);
});

test("seat adjustment changes the reflected ray, the towing extension widens the base and curvature widens the field", () => {
	for (const side of [-1, 1]) {
		const flat = mirror(side);
		const raised = mirror(side, { seatHeight: 0.07 });
		assert.deepEqual(raised.position, flat.position);
		assert.ok(raised.ray.y < flat.ray.y);
		const extended = mirror(side, { extended: true });
		assert.ok((extended.position.x - flat.position.x) * side > 0.2);
		const convex = mirror(side, { curvature: 1 });
		assert.ok(convex.fov > flat.fov + 8);
		assert.deepEqual(convex.ray, flat.ray);
		const body = new T.Group();
		body.rotation.set(0.1, 0.72, -0.01);
		body.position.set(-5.3, 1.3, 0.96);
		const moved = mirror(side, { seatHeight: 0.07 }, body);
		assert.ok(
			moved.ray.distanceTo(raised.ray.applyQuaternion(body.quaternion)) < 1e-10,
		);
		assert.ok(
			moved.position.distanceTo(body.localToWorld(raised.position)) < 1e-10,
		);
	}
});

test("field of view follows the driver's choice within limits and leaves room in portrait", () => {
	assert.equal(forwardFieldOfView(2), 65);
	assert.equal(forwardFieldOfView(2, 20), 50);
	assert.equal(forwardFieldOfView(2, 73), 73);
	assert.equal(forwardFieldOfView(2, 105), 82);
	assert.equal(forwardFieldOfView(0.55, 55), 80);
});

test("the wheel remains in frame and grabbable at all seat extremes", () => {
	const driver = new DriverHead(),
		shaft = steeringColumn();
	for (const aspect of [2.05, 0.53]) {
		const head = new T.PerspectiveCamera(forwardFieldOfView(aspect), aspect);
		for (const height of [-0.08, 0.08])
			for (const forward of [-0.08, 0.08]) {
				driver.place(head, 0, 0, 0, 0, 0, 0, 0, false, height, forward);
				head.updateMatrixWorld(true);
				assert.ok(Math.abs(head.position.y - (0.022 + height)) < 1e-10);
				assert.ok(Math.abs(head.position.z - (0.106 - forward)) < 1e-10);
				for (const sport of [true, false]) {
					for (let i = 0; i < 32; i++) {
						const a = (i * Math.PI) / 16;
						const x = Math.cos(a),
							y = Math.sin(a);
						const rim = shaft.localToWorld(
							new T.Vector3(x, y, 0).multiplyScalar(wheelRadius(sport)),
						);
						const clip = rim.project(head);
						assert.ok(Math.max(Math.abs(clip.x), Math.abs(clip.y)) < 1);
						const grabbed = projectGrip(
							head,
							shaft,
							sport,
							new T.Vector2(clip.x, clip.y),
						);
						assert.ok(
							grabbed && Math.hypot(grabbed.x - x, grabbed.y - y) < 1e-10,
						);
					}
				}
			}
	}
});

test("the extended mirror collision width matches the clip-ons and detects narrow side clearances", () => {
	const p = { x: 0, z: 0, yaw: 0, trailer: 0 };
	const d = { ...standard, extendedMirrors: true };
	for (const car of Object.keys(cars) as CarType[]) {
		const fitted = { ...d, ...carDimensions(car) };
		const clipOns = towingMirrors();
		clipOns.fit(cars[car]);
		clipOns.root.position.z = -fitted.wheelbase;
		const bounds = new T.Box3().setFromObject(clipOns.root, true);
		const wings = mirrors(p, fitted);
		for (const side of [-1, 1]) {
			const edge = Math.max(...wings.map((q) => side * q.x));
			const rendered = side === 1 ? bounds.max.x : -bounds.min.x;
			assert.ok(edge >= rendered && edge - rendered < 0.001, car);
		}
		assert.ok(Math.min(...wings.map((q) => q.z)) <= bounds.min.z, car);
		assert.ok(Math.max(...wings.map((q) => q.z)) >= bounds.max.z, car);
	}
	for (const side of [-1, 1]) {
		const parked = { x: side * 2.5, z: 0, yaw: 0 };
		assert.equal(blocked(p, standard, [parked]), "");
		assert.equal(blocked(p, d, [parked]), "Car at parked car");
		assert.equal(blocked(p, d, [{ ...parked, x: side * 2.65 }]), "");
	}
});

test("seeking directly to a braking moment restores the original camera and wheel projection", () => {
	const driver = new DriverHead(),
		head = new T.PerspectiveCamera();
	driver.place(head, 0, 0, 0, 2, 0.3, 0, 0, true);
	driver.place(head, 0.06, 0.18, 0, 1.7, 0.3, -4.7, 0.6, true, 0.04, 0.025);
	const saved = eyePose(head);
	head.updateMatrixWorld(true);
	const projected = new T.Vector3(0, -0.373, -0.582).project(head);
	driver.place(head, 3, 1.52, 0, 0, 0, 0, 0, false);
	const replay = new T.PerspectiveCamera();
	restoreEyePose(replay, saved);
	replay.updateMatrixWorld(true);
	assert.deepEqual(eyePose(replay), saved);
	assert.ok(
		new T.Vector3(0, -0.373, -0.582).project(replay).distanceTo(projected) <
			1e-10,
	);
});
