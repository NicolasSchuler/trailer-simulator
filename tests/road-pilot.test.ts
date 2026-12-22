import assert from "node:assert/strict";
import test from "node:test";
import type { CarType } from "../src/cars.ts";
import { coaching } from "../src/coaching.ts";
import {
	carDimensions,
	type TrailerType,
	trailerProfiles,
} from "../src/profile.ts";
import { dt } from "../src/rig.ts";
import type { RoadCourse } from "../src/road-drive.ts";
import { RoadPilot } from "../src/road-pilot.ts";
import { type Command, Session } from "../src/session.ts";

const coast: Command = { pedal: 0, brake: false, slow: false, turn: 0 };
const rig = (car: CarType, type: TrailerType) => ({
	...trailerProfiles[type].d,
	...carDimensions(car),
});
function instructed(
	course: RoadCourse,
	car: CarType = "estate",
	type: TrailerType = "box",
) {
	const s = new Session(course, rig(car, type), "clear", false, "traffic");
	const pilot = new RoadPilot();
	const titles = new Set<string>();
	for (let i = 0; !s.outcome && !s.contact && s.elapsed < 700; i++) {
		s.tick(pilot.drive(s));
		if (i % 60 === 0) titles.add(coaching(s).title);
	}
	return { s, titles };
}
test("the instructor completes both courses cleanly with every trailer", () => {
	const rigs: [CarType, TrailerType][] = [
		["estate", "box"],
		["hatch", "utility"],
		["suv", "caravan"],
		["van", "boat"],
		["pickup", "transporter"],
		["estate", "covered"],
		["suv", "horse"],
		["pickup", "flatbed"],
	];
	for (const [i, [car, type]] of rigs.entries()) {
		const course = i % 2 ? "motorway" : "country";
		const { s } = instructed(course, car, type);
		const name = `${course}, ${car} + ${type}`;
		assert.equal(s.outcome, "Target reached", `${name}: ${s.contact}`);
		assert.deepEqual(s.road?.remarks, [], name);
		assert.ok(s.elapsed < 420, `${name} took ${s.elapsed} s`);
		assert.ok((s.road?.cup.level ?? 0) > 0.9, `${name}: smooth driving`);
	}
});

test("the coach announces what matters on each course", () => {
	const country = instructed("country").titles;
	for (const title of [
		"Check your mirrors",
		"Slow down for the bend",
		"Village ahead",
		"Pull in and stop",
	])
		assert.ok(country.has(title), `${title} in ${[...country]}`);
	const motorway = instructed("motorway").titles;
	for (const title of [
		"Build up speed",
		"Join the motorway",
		"Stay right",
		"Leave the motorway",
	])
		assert.ok(motorway.has(title), `${title} in ${[...motorway]}`);
});

test("the same drive gives exactly the same result", () => {
	const first = instructed("motorway").s,
		second = instructed("motorway").s;
	assert.deepEqual(first.pose, second.pose);
	assert.equal(first.elapsed, second.elapsed);
	assert.deepEqual(first.road?.traffic.vehicles, second.road?.traffic.vehicles);
});

test("rewinding restores the rig and all traffic, then waits for the driver", () => {
	const s = new Session(
		"motorway",
		rig("estate", "box"),
		"clear",
		false,
		"mixed",
	);
	const road = s.road;
	assert.ok(road);
	const pilot = new RoadPilot();
	while (road.travelled < 1500) s.tick(pilot.drive(s));
	const poses = [];
	for (let i = 0; i < 120 * 8; i++) {
		s.tick(coast);
		poses.push({ pose: s.pose, elapsed: s.elapsed });
	}
	const before = s.elapsed;
	s.rewind();
	const back = before - s.elapsed;
	assert.ok(back > 4 && back < 7, `went back ${back} s`);
	assert.ok(road.waiting);
	s.tick(coast);
	assert.ok(road.waiting, "nothing moves until a key is pressed");
	assert.equal(coaching(s).title, "Ready?");
	// Press a key, then repeat the same inputs: the same drive follows.
	road.waiting = false;
	for (let i = 0; i < 120 * 3; i++) s.tick(coast);
	const again = poses.find((p) => Math.abs(p.elapsed - s.elapsed) < dt / 2);
	assert.ok(again);
	assert.ok(
		Math.hypot(again.pose.x - s.pose.x, again.pose.z - s.pose.z) < 1e-6,
	);
});
