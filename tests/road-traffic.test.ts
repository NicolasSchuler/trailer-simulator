import assert from "node:assert/strict";
import test from "node:test";
import { overlaps } from "../src/parking.ts";
import { dt, outline } from "../src/rig.ts";
import {
	along,
	joinStart,
	motorwayLane,
	placeAt,
	roadLength,
} from "../src/road-map.ts";
import {
	footprint,
	type Learner,
	RoadTraffic,
	trafficSizes,
} from "../src/road-traffic.ts";

const observer = (patch: Partial<Learner> = {}): Learner => ({
	s: joinStart + 900,
	q: motorwayLane / 2,
	trailerQ: motorwayLane / 2,
	speed: 22,
	signal: 0,
	front: 3.6,
	back: 5.6,
	halfWidth: 1,
	...patch,
});

test("other drivers keep apart, overtake and never drive through each other", () => {
	const traffic = new RoadTraffic(11);
	const me = observer();
	let changes = 0,
		seen = 0;
	const lanes = new Map<number, string>();
	for (let i = 0; i < 120 * 120; i++) {
		me.s += (me.speed * dt) % roadLength;
		traffic.step(me, dt);
		seen = Math.max(seen, traffic.vehicles.length);
		for (const v of traffic.vehicles) {
			if (lanes.has(v.id) && lanes.get(v.id) !== v.lane) changes++;
			lanes.set(v.id, v.lane);
			assert.ok(v.speed >= 0 && v.speed < 42);
		}
		if (i % 30) continue;
		// The country road crosses the motorway on a bridge.
		const poses = traffic.vehicles.map((v) => traffic.pose(v));
		const feet = traffic.vehicles.map((v, n) => footprint(poses[n], v.kind));
		for (let a = 0; a < feet.length; a++)
			for (let b = a + 1; b < feet.length; b++)
				assert.ok(
					Math.abs(poses[a].y - poses[b].y) > 3 || !overlaps(feet[a], feet[b]),
					`collision after ${i * dt} s`,
				);
	}
	assert.ok(seen > 12 && seen < 60, `${seen} vehicles`);
	assert.ok(changes > 3, `${changes} lane changes`);
	assert.ok(lanes.size > 40);
});

test("traffic behind slows down for a slower trailer instead of hitting it", () => {
	const traffic = new RoadTraffic(5);
	const me = observer({ speed: 12 });
	for (let i = 0; i < 120 * 60; i++) {
		me.s += me.speed * dt;
		traffic.step(me, dt);
		const rear = placeAt(me.s - (me.back - me.front) / 2, me.q);
		const own = outline(
			rear,
			2 * me.halfWidth,
			(me.front + me.back) / 2,
			(me.front + me.back) / 2,
		);
		for (const v of traffic.vehicles)
			assert.ok(
				!overlaps(own, footprint(traffic.pose(v), v.kind)),
				`${v.kind} hits the trailer after ${i * dt} s`,
			);
	}
});

test("whoever is cut off brakes, even if the lane beside it is free", () => {
	for (const kind of ["truck", "estate"] as const)
		for (const [speed, room] of [
			[14, 12],
			[17, 8],
			[20, 8],
		]) {
			const traffic = new RoadTraffic(1);
			const me = observer({ speed });
			traffic.step(me, dt);
			const [v] = traffic.vehicles;
			const cruise = { speed: 24, wish: 24, shift: 0, settled: 9 };
			Object.assign(v, { kind, lane: "right", ...cruise });
			v.at += along(traffic.loopPosition(v), me.s);
			v.at -= me.back + trafficSizes[kind].front + room;
			for (let i = 0; i < 120 * 6; i++) {
				me.s += me.speed * dt;
				traffic.vehicles = [v];
				traffic.step(me, dt);
				const middle = placeAt(me.s - (me.back - me.front) / 2, me.q);
				const half = (me.front + me.back) / 2;
				const own = outline(middle, 2 * me.halfWidth, half, half);
				assert.ok(
					!overlaps(own, footprint(traffic.pose(v), kind)),
					`${kind} ${room} m behind a rig at ${speed} m/s, ${i * dt} s`,
				);
			}
		}
});

test("no lorry pushes a rig that is not on the motorway yet", () => {
	const traffic = new RoadTraffic(3);
	const me = observer({ q: 5.6, trailerQ: 5.6, speed: 16 });
	let lorries = 0;
	for (me.s = joinStart - 400; me.s < joinStart - 5; me.s += me.speed * dt) {
		traffic.step(me, dt);
		lorries += traffic.vehicles.filter(
			(v) => v.kind === "truck" && v.lane === "right",
		).length;
		assert.deepEqual(traffic.wash(me, -4.2), { car: 0, trailer: 0 });
	}
	assert.ok(lorries > 0, "there are lorries to be wrong about");
});

test("an overtaking lorry first pushes the trailer away, then draws it in", () => {
	const traffic = new RoadTraffic(1);
	const me = observer();
	traffic.step(me, dt);
	const [lorry] = traffic.vehicles;
	Object.assign(lorry, { kind: "truck", lane: "left", speed: 25, shift: 0 });
	traffic.vehicles = [lorry];
	const forces: number[] = [];
	const base = lorry.at;
	for (let x = -40; x < 40; x++) {
		// Slide the lorry along until its nose has passed the trailer.
		lorry.at = base;
		const gap = along(me.s, traffic.loopPosition(lorry));
		lorry.at = base - gap - trafficSizes.truck.front + x;
		forces.push(traffic.wash(me, -4.2).trailer);
	}
	const push = Math.max(...forces),
		pull = Math.min(...forces);
	assert.ok(push > 300 && pull < -300, `${push} N, ${pull} N`);
	assert.ok(forces.indexOf(push) < forces.indexOf(pull));
	assert.ok(Math.abs(forces[0]) < 1 && Math.abs(forces.at(-1) ?? 9) < 5);
});

test("the ears follow the loudest vehicle and hear whether it comes or goes", () => {
	const traffic = new RoadTraffic(5);
	const me = observer({ s: 900, q: 1.7, trailerQ: 1.7 });
	const place = () => placeAt(me.s, me.q);
	let coming = 0,
		going = 0,
		quiet = 0;
	for (let i = 0; i < 120 * 60; i++) {
		const from = place();
		me.s += me.speed * dt;
		traffic.step(me, dt);
		if (i % 12) continue;
		const ear = place();
		const heard = traffic.heard(ear, {
			x: (ear.x - from.x) / dt,
			z: (ear.z - from.z) / dt,
		});
		if (!heard) {
			quiet++;
			continue;
		}
		const far = Math.hypot(heard.x - ear.x, heard.z - ear.z);
		assert.ok(Math.abs(heard.closing) < 75, `${heard.closing} m/s`);
		if (far > 30 || far < 8) continue;
		// Somebody driving the other way comes closer fast, then leaves fast.
		if (heard.closing > 25) coming++;
		if (heard.closing < -25) going++;
	}
	assert.ok(coming > 3 && going > 3, `${coming} coming, ${going} going`);
	assert.ok(quiet < 200, `${quiet} silent moments`);
});
