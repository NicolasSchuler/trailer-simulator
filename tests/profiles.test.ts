import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { evaluate } from "../src/assessment.ts";
import { collision, route } from "../src/course.ts";
import { DriveLog, driveAdvice, drivingRoute } from "../src/drive.ts";
import { Dynamics } from "../src/dynamics.ts";
import { blocked, parkedCars } from "../src/parking.ts";
import { trailerProfiles } from "../src/profile.ts";
import {
	axleOffset,
	body,
	type Dimensions,
	dt,
	lock,
	standard,
} from "../src/rig.ts";
import { retireModel } from "../src/shapes.ts";

const drive = { turn: 0, brake: false, pedal: 1, slow: false };
const brake = { ...drive, brake: true, pedal: 0 };

function stop(d: Dimensions, grip: number, v = 8 / 3.6) {
	const vehicle = new Dynamics();
	vehicle.grip = grip;
	vehicle.reset(v);
	assert.equal(vehicle.grip, grip);
	let distance = 0;
	for (let i = 0; i < 5 / dt && v; i++) {
		const next = vehicle.step(v, brake, 0, 0, d, true);
		assert.ok(Math.abs(next) < Math.abs(v) && next * v >= 0);
		distance += (Math.abs(next + v) * dt) / 2;
		v = next;
	}
	assert.equal(v, 0);
	return distance;
}

test("available grip changes braking distance for every profile, forwards and in reverse", () => {
	for (const { d } of Object.values(trailerProfiles)) {
		for (const initial of [8 / 3.6, -1.08]) {
			const dry = stop(d, 1, initial);
			const wet = stop(d, 0.68, initial);
			assert.ok(wet > dry * 1.35 && wet < dry * 1.65, d.trailerType);
		}
	}
	const heavy = trailerProfiles.horse.d;
	assert.ok(stop({ ...heavy, braked: false }, 1) > stop(heavy, 1));
	assert.equal(stop({ ...heavy, braked: false }, 1, -1), stop(heavy, 1, -1));
	const school = trailerProfiles.box.d;
	assert.ok(stop({ ...school, braked: false }, 1) > stop(school, 1) * 1.3);
	assert.equal(stop({ ...school, braked: false }, 1, -1), stop(school, 1, -1));
});

function accelerate(d: Dimensions, bend = 0, grip = 1) {
	const dynamics = new Dynamics();
	dynamics.grip = grip;
	let v = 0;
	for (let i = 0; i < 0.5 / dt; i++)
		v = dynamics.step(v, drive, 0, bend, d, true);
	return v;
}

test("payload and driven-axle traction affect launch, tandem scrub is specific to steering", () => {
	const utility = trailerProfiles.utility.d;
	const pair = trailerProfiles.horse.d;
	assert.ok(accelerate(utility) > accelerate(standard));
	assert.ok(accelerate(standard) > accelerate(pair));
	assert.ok(accelerate({ ...standard, carMass: 2100 }) < accelerate(standard));
	assert.ok(accelerate(standard, 0, 0.35) < accelerate(standard));
	const single = { ...pair, trailerType: "box" as const };
	assert.equal(accelerate(pair), accelerate(single));
	assert.ok(accelerate(pair, 0.58) < accelerate(single, 0.58));
	assert.equal(axleOffset(single), 0);
	assert.ok(axleOffset(pair) > 0.3);
});

test("representative rigs still have clear approaches and achievable finishes in tight streets", () => {
	for (const { d } of Object.values(trailerProfiles)) {
		for (const course of ["corner", "forward", "straight", "drive"] as const) {
			const r = course === "drive" ? drivingRoute(d) : route(course, d);
			const obstacles = parkedCars(course, "tight");
			for (const p of r.path) {
				const contact = collision(p, d) || blocked(p, d, obstacles, true);
				if (contact)
					assert.fail([d.trailerType, course, contact, p.distance].join(" "));
				assert.ok(Math.abs(p.steer) <= lock);
			}
			const end = r.path[r.path.length - 1];
			const log = Object.assign(new DriveLog(), {
				entered: true,
				signalRight: true,
			});
			const result =
				course === "drive"
					? driveAdvice(end, d, r, log)
					: evaluate(end, d, course, r);
			assert.ok(result.done, `${d.trailerType} ${course}`);
		}
	}
});

test("the selected trailer's mesh matches its stated height, axles and position of both rear indicators", async () => {
	// Skip only the cosmetic canvas painting. Build the actual trailer meshes.
	const noop = () => {};
	const ctx = {
		createRadialGradient: () => ({ addColorStop: noop }),
		fillRect: noop,
		fillText: noop,
		fill: noop,
		stroke: noop,
		arc: noop,
		beginPath: noop,
		moveTo: noop,
		lineTo: noop,
	};
	const mock = !("document" in globalThis);
	if (mock)
		Object.assign(globalThis, {
			document: { createElement: () => ({ getContext: () => ctx }) },
		});
	try {
		const { vehicles } = await import("../src/vehicles.ts");
		for (const { d } of Object.values(trailerProfiles)) {
			const rig = vehicles(new T.Scene(), d);
			const bounds = new T.Box3().setFromObject(rig.trailerBody, true);
			const end = body(d).boxBack;
			assert.ok(
				Math.abs(bounds.max.y - d.height) < 0.005,
				`${d.trailerType} height ${bounds.max.y}`,
			);
			assert.ok(
				Math.abs(bounds.max.z - end) < 0.05,
				`${d.trailerType} back ${bounds.max.z}`,
			);
			assert.ok(
				Math.abs(bounds.max.x - d.width / 2) < 0.01,
				`${d.trailerType} width ${bounds.max.x}`,
			);
			const span = axleOffset(d);
			assert.deepEqual(
				rig.wheels.map((w) => w.position.z),
				span ? [-span, -span, span, span] : [0, 0],
			);
			rig.trailerBody.updateMatrixWorld(true);
			const panels: T.Mesh[] = [];
			rig.trailerBody.traverse((part) => {
				if (part instanceof T.Mesh) panels.push(part);
			});
			for (const side of [-1, 1]) {
				const p = new T.Vector3((d.width / 2 - 0.121) * side, 0.471, end + 2);
				const ray = new T.Raycaster(p, new T.Vector3(0, 0, -1));
				const hit = ray.intersectObjects(panels, false)[0]?.object;
				assert.ok(
					hit instanceof T.Mesh &&
						hit.material ===
							(side < 0 ? rig.trailerLamps.left : rig.trailerLamps.right),
					`${d.trailerType} indicator`,
				);
			}
		}
	} finally {
		if (mock) Reflect.deleteProperty(globalThis, "document");
	}
});

test("replacing a trailer frees its private meshes but preserves shared geometry and textures", () => {
	const scene = new T.Scene();
	const old = new T.Group();
	const unit = new T.BoxGeometry();
	const texture = new T.Texture();
	const paint = new T.MeshBasicMaterial({ map: texture });
	const left = new T.Mesh(unit, paint);
	const gone = new T.InstancedMesh(
		new T.CylinderGeometry(),
		new T.MeshStandardMaterial({ map: texture }),
		2,
	);
	old.add(left, gone);
	scene.add(left.clone());
	const freed: string[] = [];
	const watch = {
		unit,
		paint,
		texture,
		gone,
		shape: gone.geometry,
		material: gone.material,
	};
	for (const [name, item] of Object.entries(watch))
		item.dispose = () => freed.push(name);
	retireModel(scene, [old]);
	assert.deepEqual(freed.sort(), ["gone", "material", "shape"]);
});
