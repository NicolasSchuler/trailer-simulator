import assert from "node:assert/strict";
import test from "node:test";
import { angle } from "../src/rig.ts";
import {
	bridges,
	type Corridor,
	corridors,
	point,
	roadsNear,
	type Site,
} from "../src/road-land.ts";
import {
	type Plant,
	planRoad,
	type Sign,
	signSize,
} from "../src/road-layout.ts";
import {
	bays,
	farLeftEdge,
	joinStart,
	leaveEnd,
	leaveStart,
	limitAt,
	placeAt,
	roadLength,
	slipStart,
} from "../src/road-map.ts";
import { buildTerrain } from "../src/road-terrain.ts";
import { move, within } from "../src/road-village-plan.ts";

const { height } = buildTerrain();
const layout = planRoad(height);
const { village } = layout;
const { country, motorway, opposite, ramp, exit } = corridors;

type Spot = Pick<Site, "x" | "y" | "z">;
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
const between = (a: Spot, b: Spot, t: number) => ({
	x: a.x + (b.x - a.x) * t,
	y: a.y + (b.y - a.y) * t,
	z: a.z + (b.z - a.z) * t,
});
// Points around the walls of a house or a car.
const outline = ({
	wide,
	deep,
	...at
}: Site & { wide: number; deep: number }) =>
	steps(8).flatMap((t) =>
		[-1, 1].flatMap((side) => [
			move(at, wide * (t - 0.5), (side * deep) / 2),
			move(at, (side * wide) / 2, deep * (t - 0.5)),
		]),
	);
const seenFrom = (c: Corridor, at: Spot) =>
	roadsNear(at.x, at.z).find((road) => road.corridor === c);

// Metres between a point and the tarmac of each road, unless that is on another
// level, as beside or below a bridge.
function gaps(at: Spot, tall: number) {
	return roadsNear(at.x, at.z).flatMap(({ corridor, d, q, y }) => {
		if (at.y + tall < y - 0.9 || at.y > y + 4.5) return [];
		if (d === corridor.from || d === corridor.to) return []; // beyond its end
		const own = Math.max(corridor.left(d) - q, q - corridor.right(d));
		const other = Math.max(opposite.left(d) - q, q - farLeftEdge);
		const gap = corridor === motorway ? Math.min(own, other) : own;
		return [{ road: corridor.name, d, gap }];
	});
}

test("nothing solid stands where somebody drives", () => {
	const faults: string[] = [];
	const clear = (what: string, at: Spot, room: number, tall = 3) => {
		for (const { road, d, gap } of gaps(at, tall))
			if (gap < room)
				faults.push(`${what} at ${road} ${d.toFixed(0)}: ${gap.toFixed(2)} m`);
	};
	for (const sign of layout.signs) {
		const wide = Math.max(...sign.faces.map((face) => signSize(face)[0]));
		for (const x of [-wide / 2, 0, wide / 2])
			clear(sign.faces.join("+"), move(sign, x, 0), 0.4);
	}
	for (const at of layout.posts) clear("post", at, 0.5);
	for (const { line } of layout.rails)
		for (const at of line) clear("rail", at, 0.44, 0.75);
	for (const at of layout.barrier) clear("noise barrier", at, 2);
	for (const at of layout.windsocks) clear("windsock", at, 2);
	for (const at of layout.pylons)
		for (const x of [-4, 4]) clear("pylon", move(at, x, 0), 6, 30);
	for (const at of layout.turbines) clear("wind turbine", at, 40, 90);
	for (const at of layout.bales) clear("bale", at, 4);
	for (const plant of [...layout.plants, ...layout.woods])
		clear(plant.kind, plant, plant.kind === "bush" ? 0.3 : 1.2);
	for (const house of village.houses)
		for (const at of outline(house)) clear(house.kind, at, 2);
	for (const car of village.parked)
		for (const at of outline({ ...car, wide: 2.05, deep: 5 }))
			clear("car", at, 0.3);
	for (const { from, to, kind } of village.fences)
		for (const t of steps(20)) clear(kind, between(from, to, t), 0.8);
	for (const at of village.lamps) clear("lamp", at, 0.3);
	for (const x of [-2, 2]) clear("bus shelter", move(village.shelter, x, 0), 1);
	assert.deepEqual(faults, []);
});

test("the walls at the junctions hold one road and stay out of the other", () => {
	for (const wall of layout.supports) {
		assert.ok(wall.length > 10);
		for (const at of wall) {
			const front = move(at, at.face, 0);
			for (const { corridor, out } of roadsNear(front.x, front.z))
				if (corridor === ramp || corridor === exit) assert.ok(out > -0.06);
			const d = seenFrom(country, at)?.d ?? 0;
			assert.ok(
				bridges().every(({ from, to }) => d < from || d > to),
				`wall across the bridge at ${d}`,
			);
		}
	}
});

test("the ground carries every road and never covers it", () => {
	for (const c of Object.values(corridors))
		for (let d = c.from + 1; d < c.to - 1; d += 2.3) {
			const left = c.left(d),
				right = c.right(d);
			for (const t of steps(8)) {
				const p = point(c, d, left + (right - left) * t);
				const under = p.y - height(p.x, p.z);
				assert.ok(under > 0.01, `${c.name} ${d}: ground ${-under} m too high`);
			}
			// The verge begins close below the edge, unless another road is near.
			for (const q of [left - 0.4, right + 0.4]) {
				const p = point(c, d, q);
				const alone = roadsNear(p.x, p.z).every(
					(road) => road.corridor === c || road.out > 25,
				);
				const drop = p.y - height(p.x, p.z);
				if (alone)
					assert.ok(drop > -0.1 && drop < 0.4, `${c.name} ${d}: verge ${drop}`);
			}
		}
});

test("signs stand beside their road and face the traffic", () => {
	for (const { faces, road, d, ...at } of layout.signs) {
		const c = corridors[road];
		const right = (seenFrom(c, at)?.q ?? 0) > 0;
		const turned = Math.abs(angle(at.yaw - c.at(d).yaw));
		assert.ok(turned < 0.3 || turned > Math.PI - 0.3, `${faces} at ${d}`);
		// Everybody reads signs on the right. Only arrows in a bend and warnings
		// on the motorway are repeated on the left.
		const repeated = /chevron|gusts/.test(faces[0]);
		assert.ok(right === turned < 1 || repeated, `${faces} at ${d}`);
	}
});

// What a driver believes to be the limit after a sign.
function reads(face: string, before: number | undefined) {
	const limit = /^limit(\d+)$/.exec(face);
	if (limit) return Number(limit[1]);
	if (face === "village") return 50;
	return /^end|^leaving/.test(face) ? undefined : before;
}
// Signs in the order in which a driver passes them.
const facing = (way: 1 | -1) =>
	layout.signs
		.map(({ yaw, road, d, faces, back }) => {
			const ahead = Math.cos(yaw - corridors[road].at(d).yaw) > 0;
			return { d, faces: ahead === way > 0 ? faces : back };
		})
		.sort((a, b) => way * (a.d - b.d));

test("the posted limits are the ones that the rules check", () => {
	const signs = facing(1);
	let believed: number | undefined = 60; // from the motorway exit
	for (let s = 0.5, i = 0; s < roadLength; s++) {
		for (; i < signs.length && signs[i].d < s; i++)
			for (const face of signs[i].faces) believed = reads(face, believed);
		assert.equal(believed, limitAt(s).posted, `limit at ${s}`);
	}
	// The other way along the country road.
	const back = facing(-1).filter(({ d }) => d < slipStart);
	believed = undefined;
	for (let s = slipStart - 10, i = 0; s > 70; s--) {
		for (; i < back.length && back[i].d > s; i++)
			for (const face of back[i].faces) believed = reads(face, believed);
		assert.equal(believed, limitAt(s).posted, `oncoming limit at ${s}`);
	}
});

test("signs about distances tell the truth", () => {
	const places = (face: string) =>
		layout.signs
			.filter(({ faces }) => faces.some((name) => name === face))
			.map(({ d }) => Math.round(d * 10) / 10);
	const left = (metres: number) => [
		Math.round((leaveStart - metres) * 10) / 10,
	];
	assert.deepEqual(places("beacon3"), left(300));
	assert.deepEqual(places("beacon2"), left(200));
	assert.deepEqual(places("beacon1"), left(100));
	assert.deepEqual(places("exitSoon"), left(1000));
	assert.deepEqual(places("exitNext"), left(500));
	const { north, south } = bays;
	assert.ok(Math.abs(north.from - 14 - places("in100")[0] - 100) < 10);
	assert.ok(Math.abs(south.from - 14 - places("in200")[0] - 200) < 10);
});

// Crowns of trees and bushes are the largest things that could hide a sign.
function crown({ kind, height: h }: Plant) {
	if (kind === "bush") return { up: 0.45 * h, radius: 0.55 * h };
	const slim = kind === "birch" || kind === "spruce";
	return { up: 0.6 * h, radius: (slim ? 0.24 : 0.34) * h };
}
function hidden(sign: Sign, seat: Spot) {
	const target = { x: sign.x, y: sign.y + sign.foot + 0.4, z: sign.z };
	for (const t of steps(20)) {
		const p = between(seat, target, t * 0.97);
		if (height(p.x, p.z) > p.y) return "the ground";
		const house = village.houses.find((h) => within(h, p));
		if (house) return house.kind;
	}
	const dx = target.x - seat.x,
		dz = target.z - seat.z,
		away = Math.hypot(dx, dz);
	return layout.plants.find((plant) => {
		const t = ((plant.x - seat.x) * dx + (plant.z - seat.z) * dz) / away ** 2;
		if (t < 0 || t > 1 - 1 / away) return false;
		const { up, radius } = crown(plant);
		const p = between(seat, target, t);
		return (
			Math.hypot(p.x - plant.x, p.y - plant.y - up, p.z - plant.z) < radius
		);
	})?.kind;
}

test("a driver sees every sign in time", () => {
	const faults: string[] = [];
	for (const sign of layout.signs) {
		const { faces, road, d } = sign;
		if (/^km|chevron/.test(faces[0]) || (road === "country" && d > slipStart))
			continue;
		if (Math.cos(sign.yaw - corridors[road].at(d).yaw) < 0) continue;
		for (const before of [70, 50, 30]) {
			const s = (d - before + roadLength) % roadLength;
			const slip = (s > slipStart && s < joinStart) || s > leaveEnd;
			const { x, y, z } = placeAt(s, slip ? 5.2 : 1.4);
			const by = hidden(sign, { x, y: y + 1.25, z });
			if (by)
				faults.push(`${faces} at ${d.toFixed(0)}: ${by} ${before} m before`);
		}
	}
	assert.deepEqual(faults, []);
});

test("delineators and rails follow the road without a gap", () => {
	for (const c of [ramp, exit, motorway]) {
		const posts = layout.posts
			.flatMap((post) => seenFrom(c, post) ?? [])
			.filter(({ q, d, out }) => {
				const beside = c !== motorway || (d > joinStart && d < leaveEnd);
				return beside && q > 0 && out < 1.6;
			})
			.map(({ d }) => d)
			.sort((a, b) => a - b);
		assert.ok(posts.length > 4);
		for (let i = 1; i < posts.length; i++)
			assert.ok(posts[i] - posts[i - 1] < 51, `${c.name} at ${posts[i]}`);
	}
	for (const { line } of layout.rails)
		for (let i = 1; i < line.length; i++) {
			const a = line[i - 1],
				b = line[i];
			const step = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
			assert.ok(step > 1 && step < 5.5, `${step} m in a rail`);
		}
});

test("the houses of the village have room and stand on the ground", () => {
	const { houses, fences, lamps, parked } = village;
	assert.ok(houses.length > 60, `${houses.length} houses`);
	for (const kind of ["shop", "church", "school", "station", "barn"])
		assert.ok(
			houses.some((house) => house.kind === kind),
			`no ${kind}`,
		);
	const fenced = fences.flatMap(({ from, to }) =>
		steps(12).map((t) => between(from, to, t)),
	);
	const things = [...fenced, ...lamps, ...parked, ...layout.plants];
	for (const house of houses) {
		const walls = outline(house);
		const where = `${house.kind} at ${house.x.toFixed(0)}, ${house.z.toFixed(0)}`;
		for (const other of houses)
			if (other !== house)
				assert.ok(!walls.some((p) => within(other, p)), `${where}: overlap`);
		assert.ok(!things.some((p) => within(house, p)), `${where}: not empty`);
		for (const p of walls) {
			const over = house.y - height(p.x, p.z);
			assert.ok(over < 2 && over > -0.5, `${where}: ${over} m up`);
		}
	}
});

test("the same road is laid out every time", () => {
	const again = planRoad(buildTerrain().height);
	assert.equal(JSON.stringify(again), JSON.stringify(layout));
});
