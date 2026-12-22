import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { type CarType, cars } from "../src/cars.ts";
import { dark, illuminate, type Lights } from "../src/lights.ts";
import { portrait } from "../src/portraits.ts";
import { carDimensions, trailerProfiles } from "../src/profile.ts";
import {
	body,
	carOf,
	type Dimensions,
	standard,
	type TrailerType,
} from "../src/rig.ts";
import { type TrafficKind, trafficSizes } from "../src/road-traffic.ts";
import { eyePoint } from "../src/view-setup.ts";
import {
	parkedTrailer,
	parkingModel,
	solid,
	trafficVehicle,
	vehicles,
} from "./vehicle-models.ts";

const carTypes = Object.keys(cars) as CarType[];
const trailerTypes = Object.keys(trailerProfiles) as TrailerType[];
const kinds = Object.keys(trafficSizes) as TrafficKind[];
const build = (d: Dimensions) => ({ d, ...vehicles(new T.Scene(), d) });
const near = (actual: number, expected: number, off: number, what: string) =>
	assert.ok(
		Math.abs(actual - expected) <= off,
		`${what}: ${actual.toFixed(3)} instead of ${expected.toFixed(3)}`,
	);

// Every car and every trailer once.
const rigs = trailerTypes.map((type, i) =>
	build({
		...trailerProfiles[type].d,
		...carDimensions(carTypes[i % carTypes.length]),
	}),
);

// The body fills the rectangle that collisions use, but never leaves it. Only
// mirrors, which count separately, door handles and the tow bar stick out.
function fits(name: string, d: Dimensions, ...roots: T.Object3D[]) {
	const { room } = solid(...roots);
	const { carFront, carBack } = body(d);
	const { width, height, mirror } = carOf(d);
	const whole = room(),
		ends = room(({ x }) => Math.abs(x) > 0.2),
		sides = room(({ y }) => y < 0.8 * mirror.y);
	const inside = (
		what: string,
		actual: number,
		limit: number,
		[gap, over]: number[],
	) =>
		assert.ok(
			actual > limit - gap && actual < limit + over,
			`${name} ${what}: ${actual.toFixed(3)}, footprint ${limit.toFixed(3)}`,
		);
	inside("front", -ends.min.z, carFront, [0.02, 0.004]);
	inside("back", ends.max.z, carBack, [0.035, 0.004]);
	inside("side", sides.max.x, width / 2, [0.02, 0.017]);
	inside("mirror", whole.max.x, mirror.reach, [0.01, 0.004]);
	inside("height", whole.max.y, height, [0.01, 0.002]);
	near(whole.min.x, -whole.max.x, 0.002, `${name} symmetry`);
	near(whole.min.y, 0, 0.002, `${name} tyres`);
}

test("every car fills its collision footprint at any wheelbase and overhang", () => {
	for (const { d, tractor, bonnet } of rigs.slice(0, carTypes.length)) {
		const car = d.car ?? "estate";
		fits(car, d, tractor, bonnet);
		for (const [wheelbase, overhang] of [
			[2.4, 0.85],
			[3.3, 1.4],
		]) {
			const rig = build({ ...d, wheelbase, overhang });
			fits(`${car}, wheelbase ${wheelbase} m`, rig.d, rig.tractor, rig.bonnet);
		}
		// Cars at the kerb are a simpler build of the same shape.
		const stock = { ...standard, ...carDimensions(car) };
		fits(`parked ${car}`, stock, parkingModel(car).parked);
	}
});

test("the driver looks into the glass of the door mirrors where reflections are taken", () => {
	for (const { d, tractor } of rigs.slice(0, carTypes.length)) {
		const { look, normal } = solid(tractor);
		const { reach, y, z } = carOf(d).mirror;
		for (const side of [-1, 1])
			for (const [across, up] of [
				[0.05, 0],
				[0.19, 0],
				[0.12, 0.04],
				[0.12, -0.04],
			]) {
				const glass = new T.Vector3(
					side * (reach - across),
					y + up,
					z - d.wheelbase,
				);
				const seen = look(glass.clone().setZ(glass.z + 0.3), glass);
				assert.ok(seen >= 0 && normal(seen).z > 0.99, `${d.car} mirror`);
			}
	}
});

// Only the bonnet group is drawn in the driver's view. The cockpit has its own
// dashboard, which ends 1.36 m ahead of the eyes and 32 cm below them.
test("the road never shows between the bonnet and the dashboard, wherever the driver sits", () => {
	const seats = [-0.08, 0, 0.08].flatMap((up) =>
		[-0.08, 0, 0.08].map((forward) => ({ up, forward })),
	);
	for (const { d, bonnet } of rigs.slice(0, carTypes.length)) {
		const { look } = solid(bonnet);
		for (const sport of [false, true])
			for (const { up, forward } of seats) {
				const { x, y, z } = eyePoint(carOf(d), sport);
				const eye = new T.Vector3(x, y + 0.022 + up, z + 0.106 - forward);
				eye.z -= d.wheelbase;
				const steepest = (0.32 + up) / (1.36 - forward);
				for (const right of [-0.3, 0, 0.3, 0.6, 0.9]) {
					// Look down from the horizon to the edge of the cockpit.
					const car = Array.from({ length: 16 }, (_, i) => {
						const ahead = new T.Vector3(right, (-steepest * i) / 15, -1);
						return look(eye, ahead.add(eye)) >= 0;
					});
					const first = car.indexOf(true);
					assert.ok(
						first < 0 || car.slice(first).every(Boolean),
						`${d.car}, sport ${sport}, seat ${up}/${forward}, ${right}: ${car.map(Number).join("")}`,
					);
				}
			}
	}
});

test("other traffic has the size that it needs on the road", () => {
	for (const kind of kinds) {
		const { front, back, width, height } = trafficSizes[kind];
		const vehicle = trafficVehicle(kind);
		assert.equal(vehicle.front, front);
		near(vehicle.length, front + back, 1e-6, `${kind} length`);
		const { room } = solid(vehicle.group);
		const whole = room();
		near(-whole.min.z, front, 0.03, `${kind} front`);
		near(whole.max.z, back, 0.03, `${kind} back`);
		near(whole.max.y, height, 0.01, `${kind} height`);
		near(room(({ y }) => y < 0.85).max.x, width / 2, 0.03, `${kind} side`);
	}
});

// Triangles and draw calls.
function cost(...roots: T.Object3D[]) {
	const sum = { triangles: 0, calls: 0 };
	for (const root of roots)
		root.traverse((part) => {
			if (!(part instanceof T.Mesh) || !part.visible) return;
			if (!part.material.visible) return;
			const { index, attributes }: T.BufferGeometry = part.geometry;
			const corners = index?.count ?? attributes.position.count;
			sum.triangles +=
				(corners / 3) * (part instanceof T.InstancedMesh ? part.count : 1);
			sum.calls++;
		});
	return sum;
}
const everything: Lights = {
	beam: true,
	fog: true,
	brake: true,
	reverse: true,
	signal: 2,
};

test("any car with any trailer stays within 60,000 triangles and 40 draw calls", () => {
	const most = (lights: Lights, count: keyof ReturnType<typeof cost>) => {
		const parts = rigs.map((rig) => {
			illuminate(rig.carLamps, lights, true, true);
			illuminate(rig.trailerLamps, lights, true, false);
			return [cost(rig.tractor, rig.bonnet), cost(rig.boxTrailer)];
		});
		return [0, 1].reduce(
			(sum, i) => sum + Math.max(...parts.map((part) => part[i][count])),
			0,
		);
	};
	assert.ok(most(dark(), "triangles") <= 60000);
	assert.ok(most(dark(), "calls") <= 20);
	assert.ok(most(everything, "calls") <= 40);
});

test("thirty other vehicles are cheap: few calls each and shared shapes", () => {
	const shapes = (root: T.Object3D) => {
		const found: T.BufferGeometry[] = [];
		root.traverse((part) => {
			if (part instanceof T.Mesh) found.push(part.geometry);
		});
		return found;
	};
	for (const kind of kinds) {
		const [one, other] = [trafficVehicle(kind), trafficVehicle(kind)];
		illuminate(one.lights, everything, true, true);
		const { triangles, calls } = cost(one.group);
		assert.ok(triangles <= 4100, `${kind}: ${triangles} triangles`);
		assert.ok(calls <= 4, `${kind}: ${calls} calls`);
		assert.deepEqual(
			shapes(one.group).map(({ uuid }) => uuid),
			shapes(other.group).map(({ uuid }) => uuid),
		);
		// Each vehicle has its own colour and switches its own lamps.
		assert.notEqual(one.paint, other.paint);
		assert.equal(other.lights.brake.emissiveIntensity, 0, kind);
	}
});

test("the garage has a complete picture of every vehicle", () => {
	const [width, height] = [138, 80];
	const pictures: [string, T.Object3D, number][] = [
		...carTypes.map((car): [string, T.Object3D, number] => [
			car,
			parkingModel(car).parked,
			6,
		]),
		...trailerTypes.map((type): [string, T.Object3D, number] => [
			type,
			parkedTrailer(type),
			6.6,
		]),
	];
	for (const [name, model, metres] of pictures) {
		const pixels = portrait(model, width, height, metres);
		// Only the soft shade on the ground may reach the edge.
		const solidAt = (x: number, y: number) =>
			pixels[4 * (y * width + x) + 3] === 255;
		let area = 0;
		for (let y = 0; y < height; y++) {
			assert.ok(!solidAt(0, y) && !solidAt(width - 1, y), `${name} is cut off`);
			for (let x = 0; x < width; x++) if (solidAt(x, y)) area++;
		}
		for (let x = 0; x < width; x++)
			assert.ok(
				!solidAt(x, 0) && !solidAt(x, height - 1),
				`${name} is cut off`,
			);
		assert.ok(area > 0.09 * width * height, `${name} fills ${area} pixels`);
	}
});
