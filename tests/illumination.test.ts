import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { dippedBeam, Illumination, switchLamps } from "../src/illumination.ts";
import { dark, type Lights, lamps } from "../src/lights.ts";
import { body, standard } from "../src/rig.ts";

const lit = (on: Partial<Lights>): Lights => ({ ...dark(), ...on });
const height = 0.66;
// Light that arrives on a level road, measured from a lamp at the origin.
const onRoad = (ahead: number, right: number) =>
	dippedBeam(right / ahead, -height / ahead);

test("the dipped beam shows the right-hand kerb at 55 m but ends at 42 m on the left", () => {
	const kerb = 1.2,
		oncoming = -3.5;
	assert.ok(onRoad(55, kerb) > 0.4 && onRoad(61, kerb) > 0);
	assert.ok(onRoad(35, oncoming) > 0.4);
	assert.equal(onRoad(43, oncoming), 0);
	// The middle of the lane is dark before the kerb is.
	assert.equal(onRoad(60, -0.6), 0);
});

test("the dipped beam does not dazzle anybody, and its edge is sharp", () => {
	// Eyes of an oncoming driver, 1.2 m above the road
	for (const ahead of [15, 30, 60, 100])
		assert.equal(dippedBeam(-3.5 / ahead, (1.2 - height) / ahead), 0);
	// On a wall 10 m away, light turns to darkness within 5 cm.
	const wall = (y: number) => dippedBeam(-0.1, (y - height) / 10);
	const levels = Array.from({ length: 60 }, (_, i) => wall(i / 50));
	const top = levels.findLastIndex((v) => v > 0.5),
		end = levels.findLastIndex((v) => v > 0);
	assert.ok(top > 0 && (end - top) / 50 <= 0.05);
});

test("car and trailer light up together, but only the last rear fog lamp burns", () => {
	const banks = { carLamps: lamps(), trailerLamps: lamps() };
	const power = (lights: Partial<Lights>, connected: boolean) => {
		switchLamps(banks, lit(lights), connected);
		const read = (bank: typeof banks.carLamps) =>
			Object.fromEntries(
				Object.entries(bank).map(([name, m]) => [name, m.emissiveIntensity]),
			);
		return { car: read(banks.carLamps), trailer: read(banks.trailerLamps) };
	};
	const fog = power({ beam: true, fog: true }, true);
	assert.equal(fog.car.fog, 0);
	assert.ok(fog.trailer.fog > 0 && fog.car.tail > 0 && fog.trailer.tail > 0);
	const alone = power({ beam: true, fog: true }, false);
	assert.ok(alone.car.fog > 0);
	assert.ok(Object.values(alone.trailer).every((v) => v === 0));
	const stop = power({ beam: true, brake: true }, true);
	for (const { brake, tail } of [stop.car, stop.trailer])
		assert.ok(brake > 4 * tail);
	for (const [signal, on, off] of [
		[-1, "left", "right"],
		[1, "right", "left"],
	] as const)
		for (const bank of Object.values(power({ signal }, true)))
			assert.ok(bank[on] > 0 && bank[off] === 0);
	for (const bank of Object.values(power({ signal: 2 }, true)))
		assert.ok(bank.left > 0 && bank.left === bank.right);
	const back = power({ reverse: true }, true);
	assert.ok(back.car.reverse > 0 && back.trailer.reverse > 0);
});

test("the light behind the rig comes from the last vehicle and from the side that flashes", () => {
	const scene = new T.Scene();
	const lighting = new Illumination(scene);
	lighting.active = true;
	const bonnet = new T.Group(),
		boxTrailer = new T.Group();
	bonnet.position.set(100, 0, -6);
	boxTrailer.position.set(100, 0, 0);
	const beams = [-0.7, 0.7].map((x) => new T.Vector3(x, height, -3.3));
	const rear = scene.getObjectByName("Light behind the rig");
	assert.ok(rear instanceof T.SpotLight);
	const { carBack, boxBack } = body(standard);
	const shine = (on: Partial<Lights>, connected = true) => {
		const rig = { bonnet, boxTrailer, beams };
		lighting.update(lit(on), rig, standard, connected);
		const { r, g, b } = rear.color;
		return { x: rear.position.x - 100, z: rear.position.z, r, g, b };
	};
	shine({});
	assert.equal(rear.intensity, 0);
	const reversing = shine({ reverse: true });
	assert.ok(rear.intensity > 0);
	assert.ok(Math.abs(reversing.z - boxBack) < 0.2);
	assert.ok(rear.target.position.z > rear.position.z + 2);
	assert.ok(Math.abs(shine({ reverse: true }, false).z - (carBack - 6)) < 0.2);
	assert.ok(reversing.b > 3 * shine({ brake: true }).b);
	assert.ok(shine({ brake: true }).r > 3 * shine({ beam: true }).r);
	assert.ok(shine({ signal: -1 }).x < -0.5 && shine({ signal: 1 }).x > 0.5);
	assert.equal(shine({ signal: 2 }).x, 0);
});
