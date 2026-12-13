import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { Dynamics } from "../src/dynamics.ts";
import {
	DriverHead,
	forwardFieldOfView,
	projectGrip,
	steeringColumn,
	suspend,
	towBallHeight,
	wheelRadius,
} from "../src/head.ts";
import { axle, standard } from "../src/rig.ts";

test("the entire wheel fits the driver's normal frame and stays grabbable through a turn", () => {
	const shaft = steeringColumn();
	const driver = new DriverHead();
	for (const aspect of [1280 / 604, 1440 / 784, 820 / 433, 390 / 667]) {
		const camera = new T.PerspectiveCamera(forwardFieldOfView(aspect), aspect);
		driver.reset();
		for (const braking of [false, true]) {
			for (let frame = 0; frame < 60; frame++) {
				const t = (braking ? 1 : 0) + frame / 60;
				driver.place(camera, t, 0, 0, 2, 0.2, braking ? -5 : 0, 1, true);
			}
			camera.updateMatrixWorld(true);
			for (const sport of [false, true]) {
				for (const radius of [1, 1.13, 1.8]) {
					for (let i = 0; i < 32; i++) {
						const angle = (i * Math.PI) / 16;
						const x = radius * Math.cos(angle),
							y = radius * Math.sin(angle);
						const local = new T.Vector3(x, y, 0).multiplyScalar(
							wheelRadius(sport),
						);
						const p = shaft.localToWorld(local).project(camera);
						if (radius <= 1.13)
							assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 0.97);
						const grip = projectGrip(
							camera,
							shaft,
							sport,
							new T.Vector2(p.x, p.y),
						);
						assert.ok(grip && Math.hypot(grip.x - x, grip.y - y) < 1e-10);
					}
				}
			}
		}
	}
});

test("braking carries the driver forward, a right turn pushes left, and the head returns to rest", () => {
	const driver = new DriverHead();
	const head = new T.PerspectiveCamera();
	driver.place(head, 0, 0, 0, 0, 0, 0, 0, true);
	const seat = head.position.clone();
	const ahead = head.quaternion.clone();
	driver.place(head, 0.02, 0, 0, 2, 0.4, -4, 1, true);
	const first = head.position.clone();
	for (let i = 2; i < 20; i++)
		driver.place(head, i / 50, 0, 0, 2, 0.4, -4, 1, true);
	assert.ok(head.position.z < first.z && first.z < seat.z);
	assert.ok(head.position.x < first.x && first.x < seat.x);
	assert.ok(head.position.distanceTo(seat) < 0.03);
	assert.ok(head.rotation.x < 0 && head.rotation.z > 0);
	assert.ok(driver.settling);
	for (let i = 20; i < 75; i++)
		driver.place(head, i / 50, 0, 0, 0, 0, 0, 0, true);
	assert.equal(driver.settling, false);
	assert.ok(head.position.equals(seat));
	assert.ok(head.quaternion.equals(ahead));
	driver.place(head, 2, 0, 0, 2, 0.4, -4, 1, false);
	assert.equal(driver.settling, false);
	assert.ok(head.position.equals(seat));
	assert.ok(head.quaternion.equals(ahead));
	driver.place(head, 2.1, -1.2, 0.1, 2, 0.4, -4, 1, true);
	assert.equal(head.rotation.y, 1.2, "a side check uses the requested heading");
});

test("the same acceleration gives the same driver pose at 24 and 120 fps", () => {
	function sample(fps: number) {
		const driver = new DriverHead(),
			camera = new T.PerspectiveCamera();
		for (let i = 0; i <= fps / 8; i++) {
			driver.place(camera, i / fps, 0, 0, -1, -0.19, 1.5, 0.8, true);
		}
		return camera;
	}
	const slow = sample(24),
		fast = sample(120);
	assert.ok(slow.position.distanceTo(fast.position) < 1e-10);
	assert.ok(slow.rotation.y > 0, "looking into the reverse turn");
	assert.ok(Math.abs(slow.rotation.y - fast.rotation.y) < 1e-10);
});

test("the drawbar remains on the ball through suspension braking and roll while articulated", () => {
	const car = new T.Group(),
		trailer = new T.Group();
	const carBody = new T.Group(),
		trailerBody = new T.Group();
	car.add(carBody);
	trailer.add(trailerBody);
	const p = { x: 14.8, z: 8.5, yaw: 0.37, trailer: 0.91 };
	const a = axle(p, standard);
	car.position.set(p.x, 0, p.z);
	car.rotation.y = -p.yaw;
	trailer.position.set(a.x, 0, a.z);
	trailer.rotation.y = -a.yaw;
	const dynamics = new Dynamics();
	const brake = { pedal: 0, turn: 1, brake: true, slow: false };
	let speed = 2.3;
	for (let i = 0; i < 100; i++) {
		speed = dynamics.step(
			speed,
			brake,
			0.49,
			p.trailer - p.yaw,
			standard,
			true,
		);
		suspend(
			carBody,
			standard.overhang,
			dynamics.heave,
			dynamics.pitch,
			dynamics.roll,
		);
		suspend(
			trailerBody,
			-standard.drawbar,
			dynamics.trailerHeave,
			dynamics.trailerPitch,
			dynamics.trailerRoll,
		);
		const ball = carBody.localToWorld(
			new T.Vector3(0, towBallHeight, standard.overhang),
		);
		const socket = trailerBody.localToWorld(
			new T.Vector3(0, towBallHeight, -standard.drawbar),
		);
		assert.ok(ball.distanceTo(socket) < 1e-11);
	}
});
