import assert from "node:assert/strict";
import test from "node:test";
import { groundUnder } from "../src/ground.ts";
import { axle, standard } from "../src/rig.ts";
import { placeAt, roadAt, roadLength } from "../src/road-map.ts";

const stand = (s: number, q = 1.6) => {
	const p = placeAt(s, q);
	const rig = { x: p.x, z: p.z, yaw: p.yaw, trailer: p.yaw };
	const trailer = axle(rig, standard);
	return { rig, trailer, ground: groundUnder(rig, trailer, standard, s) };
};

test("car and trailer stand on the road and point up its climbs all around the loop", () => {
	for (let s = 0; s < roadLength; s += 37) {
		const { ground } = stand(s);
		const road = roadAt(s);
		assert.ok(Math.abs(ground.car.y - placeAt(s, 1.6).y) < 0.01, `${s}`);
		assert.ok(Math.abs(Math.tan(ground.car.pitch) - road.grade) < 0.02, `${s}`);
		// The outer side of a bend lies higher, which lifts the right wheels.
		assert.ok(Math.abs(Math.tan(ground.car.roll) + road.camber) < 0.02, `${s}`);
		assert.ok(Math.abs(ground.trailer.roll - ground.car.roll) < 0.03, `${s}`);
	}
});

test("the drawbar meets the tow ball on every crest and in every dip", () => {
	for (let s = 0; s < roadLength; s += 53) {
		const { ground } = stand(s);
		const ball = ground.car.y - Math.tan(ground.car.pitch) * standard.overhang;
		const eye =
			ground.trailer.y + Math.tan(ground.trailer.pitch) * standard.drawbar;
		assert.ok(Math.abs(ball - eye) < 1e-9, `${s}`);
	}
});

test("a hint about the position saves the search but does not change the result", () => {
	const { rig, trailer, ground } = stand(1234);
	assert.ok(
		Math.abs(groundUnder(rig, trailer, standard).car.y - ground.car.y) < 1e-6,
	);
});
