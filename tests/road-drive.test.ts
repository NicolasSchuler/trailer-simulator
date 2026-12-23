import assert from "node:assert/strict";
import test from "node:test";
import type { CarType } from "../src/cars.ts";
import { coaching } from "../src/coaching.ts";
import { courses } from "../src/course.ts";
import { Cup } from "../src/cup.ts";
import {
	carDimensions,
	type TrailerType,
	trailerProfiles,
} from "../src/profile.ts";
import { dt } from "../src/rig.ts";
import { isRoad, type RoadCourse } from "../src/road-drive.ts";
import {
	bays,
	joinStart,
	limitAt,
	placeAt,
	slipStart,
	villageStart,
} from "../src/road-map.ts";
import { type Command, Session } from "../src/session.ts";

const coast: Command = { pedal: 0, brake: false, slow: false, turn: 0 };
const rig = (car: CarType, type: TrailerType) => ({
	...trailerProfiles[type].d,
	...carDimensions(car),
});
// Put a rig on the road at a chosen place and speed, without other traffic.
function placed(
	s0: number,
	q: number,
	kmh: number,
	course: RoadCourse = "tour",
) {
	const s = new Session(course, rig("estate", "box"));
	const road = s.road;
	assert.ok(road);
	const p = placeAt(s0, q);
	s.pose = { x: p.x, z: p.z, yaw: p.yaw, trailer: p.yaw };
	s.speed = kmh / 3.6;
	Object.assign(road, { s: s0, q, travelled: 1000 });
	s.dynamics.reset(s.speed);
	return { s, road };
}
const drive = (s: Session, c: Partial<Command>, seconds: number) => {
	for (let i = 0; i < seconds / dt && !s.contact && !s.outcome; i++)
		s.tick({ ...coast, ...c });
};

test("careless driving is noticed", () => {
	const fast = placed(villageStart + 60, 1.625, 70);
	drive(fast.s, { pedal: 0.4 }, 3);
	assert.ok(fast.road.remarks.some((r) => r.title === "Too fast"));
	assert.equal(limitAt(fast.road.s).rig, 50);

	const wide = placed(300, -0.4, 50);
	drive(wide.s, { pedal: 0.2 }, 2);
	assert.ok(wide.road.remarks.some((r) => r.title === "Over the centre line"));

	const verge = placed(300, 3.2, 50);
	drive(verge.s, { pedal: 0.2 }, 1.5);
	assert.ok(verge.road.remarks.some((r) => r.title === "Wheels on the verge"));

	const away = new Session("country", rig("estate", "box"));
	drive(away, { pedal: 1, steerTo: -0.12, source: "wheel" }, 4);
	const titles = away.road?.remarks.map((r) => r.title) ?? [];
	assert.ok(titles.includes("Pulled out without signalling"), `${titles}`);
	assert.ok(titles.includes("Pulled out without a look left"), `${titles}`);
});

test("leaving the road stops the drive, and going back is possible", () => {
	const { s, road } = placed(600, 1.75, 70);
	for (let i = 0; i < 240; i++) s.tick({ ...coast, pedal: 0.3 });
	drive(s, { pedal: 0.3, steerTo: 0.06, source: "wheel" }, 6);
	assert.equal(s.contact, "Off the road");
	assert.equal(s.speed, 0);
	assert.ok(road.stuck);
	assert.match(coaching(s).detail, /^Rewind.*steer early, in small moves\./);
	s.rewind();
	assert.equal(s.contact, "");
	assert.ok(s.speed > 5);

	const folded = placed(600, 1.75, 70);
	folded.s.pose = { ...folded.s.pose, trailer: folded.s.pose.yaw + 1.2 };
	drive(folded.s, { pedal: 0.2 }, 0.2);
	assert.equal(folded.s.contact, "The trailer has jack-knifed");
	assert.match(
		coaching(folded.s).detail,
		/^Rewind.*slow down while the road is still straight\./,
	);

	const missed = placed(slipStart - 5, 1.75, 60);
	drive(missed.s, { pedal: 0.2, steerTo: 0, source: "wheel" }, 5);
	assert.equal(missed.s.contact, "You drove past the slip road");

	const rail = placed(joinStart + 700, 1.8, 80);
	drive(rail.s, { pedal: 0.4, steerTo: 0.03, source: "wheel" }, 6);
	assert.equal(rail.s.contact, "Contact with the guard rail");
	assert.ok(rail.s.failed);
	assert.equal(coaching(rail.s).detail, "Restart to practise again.");
});

test("going back undoes the mistakes of these seconds and invents no new ones", () => {
	const wide = placed(300, -0.4, 50);
	drive(wide.s, { pedal: 0.2 }, 2);
	assert.equal(wide.road.remarks.length, 1);
	drive(wide.s, { pedal: 0.2, steerTo: -0.2, source: "wheel" }, 6);
	assert.equal(wide.s.strikes, 1);
	for (let i = 0; i < 3; i++) wide.s.rewind();
	assert.deepEqual([wide.s.strikes, wide.road.remarks], [0, []]);

	// Signal, look, pull out. The indicator goes off by itself after that.
	const away = new Session("country", rig("estate", "box"));
	const { road } = away;
	assert.ok(road);
	away.indicator = -1;
	away.look = -1;
	drive(away, {}, 1.5);
	away.look = 0;
	const out = () => road.q < bays.north.left - 1;
	for (let i = 0; i < 1200 && !out(); i++)
		away.tick({ ...coast, pedal: 1, steerTo: -0.1, source: "wheel" });
	assert.ok(out(), `${road.q}`);
	away.indicator = 0;
	drive(away, { pedal: 0.4, steerTo: 0.1, source: "wheel" }, 1);
	assert.deepEqual(road.remarks, []);
	const { travelled } = road;
	const rewound = Math.min(26, Math.floor(away.elapsed / 0.2));
	assert.ok(rewound > 5);
	away.rewind();
	assert.ok(road.travelled < travelled);
	away.indicator = -1;
	for (let i = 0; i < 1200 && !out(); i++)
		away.tick({ ...coast, pedal: 1, steerTo: -0.1, source: "wheel" });
	away.indicator = 0;
	drive(away, { pedal: 0.4, steerTo: 0.1, source: "wheel" }, 1);
	assert.deepEqual(road.remarks, []);
});

test("lane help keeps a key driver parallel to the road, not in the middle", () => {
	const { s, road } = placed(700, 1.2, 45);
	drive(s, { pedal: 0.25 }, 7);
	assert.equal(s.contact, "", "the bend is followed without steering");
	assert.ok(Math.abs(road.q - 1.2) < 0.75, `drifted to ${road.q}`);
	assert.ok(Math.abs(road.q - 1.75) > 0.1, "but nobody centres the car");
	const alone = placed(700, 1.75, 45);
	alone.road.laneHelp = false;
	drive(alone.s, { pedal: 0.25 }, 9);
	assert.equal(alone.s.contact, "Off the road", "without help one must steer");
	// A tap to the left moves the car left and no further.
	const tap = placed(5900, 1.875, 80);
	drive(tap.s, { pedal: 0.3, turn: -1 }, 0.35);
	drive(tap.s, { pedal: 0.3 }, 3);
	const moved = 1.875 - tap.road.q;
	assert.ok(moved > 0.15 && moved < 1.6, `${moved} m after a tap`);
});

test("the cup spills in an emergency stop and survives gentle driving", () => {
	const ride = (push: (t: number) => [number, number]) => {
		const cup = new Cup();
		for (let t = 0; t < 20; t += dt) cup.step(...push(t), dt);
		return cup.level;
	};
	assert.equal(
		ride((t) => [Math.min(1.5, t), 0]),
		1,
	);
	assert.equal(
		ride((t) => [0, 2 * Math.sin(t * 0.5)]),
		1,
	);
	assert.ok(ride((t) => [t > 2 && t < 5 ? -7 : 0, 0]) < 0.8);
});

test("the advice to look into the mirrors ends once the car rolls out", () => {
	const s = new Session("country", rig("estate", "box"));
	assert.equal(coaching(s).title, "Check your mirrors");
	// Signalling is not enough, somebody has to look as well.
	s.toggleIndicator(-1);
	drive(s, {}, 0.2);
	assert.match(coaching(s).detail, /shoulder/);
	// The driver sets off all the same. Now the eyes belong on the road.
	drive(s, { pedal: 1 }, 3);
	assert.ok(s.speed > 2);
	assert.equal(coaching(s).title, "Pull out gently");
});

test("road courses are part of the course list and start in a lay-by", () => {
	for (const course of ["country", "motorway", "tour"] as const) {
		assert.ok(isRoad(course) && courses[course].title);
		const s = new Session(course, rig("estate", "caravan"));
		assert.ok(s.road);
		const bay = course === "motorway" ? bays.south : bays.north;
		assert.ok(s.road.q > bay.left && s.road.q < bay.right);
		assert.equal(s.contact, "");
		drive(s, {}, 1);
		assert.equal(s.speed, 0);
	}
	assert.ok(!isRoad("drive"));
});

test("open-road instructor brake stops the rig, clears on pedal or rewind, and crash clears cruise", () => {
	const { s, road } = placed(600, 1.75, 45, "country");
	s.instructorBrake = true;
	drive(s, {}, 3);
	assert.equal(s.speed, 0);
	assert.equal(s.instructorBrake, true);
	drive(s, { pedal: 0.4 }, 0.2);
	assert.equal(s.instructorBrake, false);

	s.instructorBrake = true;
	s.rewind();
	assert.equal(s.instructorBrake, false);
	assert.ok(road.canRewind || road.waiting);

	road.clearHistory();
	assert.equal(road.canRewind, false);

	const crash = placed(600, 1.75, 80, "country");
	const cd = crash.s.dynamics as import("../src/road-dynamics.ts").RoadDynamics;
	cd.toggleCruise(crash.s.speed);
	assert.ok(cd.cruise !== undefined);
	drive(crash.s, { pedal: 0.3, steerTo: 0.08, source: "wheel" }, 8);
	assert.ok(crash.s.contact);
	assert.equal(cd.cruise, undefined);
	crash.s.outcome = crash.s.contact;
	for (let i = 0; i < 1200; i++) crash.s.tick(coast);
	assert.equal(cd.active, false);
});

test("free drive judges joining the motorway again on a second lap", () => {
	const first = placed(joinStart + 20, 1.8, 70, "tour");
	drive(first.s, { pedal: 0.3 }, 0.5);
	const afterFirst = first.road.remarks.filter(
		(r) => r.title === "Joined without signalling",
	).length;
	assert.equal(afterFirst, 1);

	const p = placeAt(slipStart - 20, 1.75);
	first.s.pose = { x: p.x, z: p.z, yaw: p.yaw, trailer: p.yaw };
	first.s.speed = 0;
	Object.assign(first.road, { s: slipStart - 20, q: 1.75 });
	drive(first.s, {}, 10);
	assert.equal(first.road.joined, false);

	const p2 = placeAt(joinStart + 20, 1.8);
	first.s.pose = { x: p2.x, z: p2.z, yaw: p2.yaw, trailer: p2.yaw };
	first.s.speed = 70 / 3.6;
	Object.assign(first.road, { s: joinStart + 20, q: 1.8 });
	drive(first.s, { pedal: 0.3 }, 0.5);
	const afterSecond = first.road.remarks.filter(
		(r) => r.title === "Joined without signalling",
	).length;
	assert.equal(afterSecond, 2);
});
