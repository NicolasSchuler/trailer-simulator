import assert from "node:assert/strict";
import test from "node:test";
import { evaluate } from "../src/assessment.ts";
import { cornerRadius, endRoad, halfRoad } from "../src/course.ts";
import { DriveLog, driveAdvice } from "../src/drive.ts";
import { drawMap } from "../src/map.ts";
import { straightCones } from "../src/parking.ts";
import {
	advance,
	body,
	carOf,
	outline,
	type Point,
	standard,
} from "../src/rig.ts";
import { Session } from "../src/session.ts";

// Capture the map's world coordinates before the canvas scales them to pixels.
function marks(s: Session) {
	const fills: { x: number; z: number; width: number; length: number }[] = [];
	const circles: Point[] = [];
	const frame = { scale: 0, x: 0, z: 0 };
	const context = new Proxy(
		{
			scale(scale: number) {
				frame.scale = scale;
			},
			translate(x: number, z: number) {
				if (frame.scale && !frame.x) {
					frame.x = -x;
					frame.z = -z;
				}
			},
			fillRect(x: number, z: number, width: number, length: number) {
				fills.push({ x, z, width, length });
			},
			arc(x: number, z: number) {
				circles.push({ x, z });
			},
		},
		{ get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
	);
	drawMap(
		{
			width: 630,
			height: 492,
			getContext: () => context,
		} as unknown as HTMLCanvasElement,
		s,
	);
	const { x, z } = s.route.target;
	if (s.attached)
		assert.ok(
			circles.some((p) => p.x === x && p.z === z),
			"example axle stop",
		);
	return { fills, circles, frame };
}

test("the marked lanes include a longer reverse and an earlier right turn finish", () => {
	for (const course of ["corner", "forward"] as const) {
		const s = new Session(course, standard);
		const reverse = course === "corner";
		const stop = reverse
			? advance(s.route.path[s.end], 0, -5, s.d)
			: s.route.path.find((p) => evaluate(p, s.d, course, s.route).done);
		assert.ok(stop);
		s.pose = stop;
		assert.ok(s.result.done);
		assert.equal(s.contactAt(stop), "");
		assert.ok(Math.abs(s.parked.x - s.route.target.x) > 4.99);

		const { fills } = marks(s);
		const lane = fills.find((r) => r.x === -endRoad && r.length === halfRoad);
		assert.ok(lane);
		assert.equal(lane.z, reverse ? 0 : -halfRoad);
		assert.equal(lane.width, endRoad - (halfRoad + cornerRadius));
		assert.equal(
			fills.some(
				(r) =>
					r.x === lane.x &&
					r.width === lane.width &&
					r.length === 1 &&
					r.z === halfRoad - 1,
			),
			reverse,
		);
		const b = body(s.d);
		for (const p of [
			...outline(stop, carOf(standard).width, b.carFront, b.carBack),
			...outline(s.parked, s.d.width, b.boxFront, b.boxBack),
		]) {
			assert.ok(p.x >= lane.x && p.x <= lane.x + lane.width);
			assert.ok(p.z >= lane.z && p.z <= lane.z + lane.length);
		}
	}
});

test("the town map shows the full 14 m bay and the bumper crossing line", () => {
	const s = new Session("drive", standard);
	const { fills } = marks(s);
	const bay = fills.find((r) => r.z === -37);
	assert.deepEqual(bay, { x: halfRoad - 2.7, z: -37, width: 2.7, length: 14 });
	const line = fills.find((r) => r.x === -5.4);
	assert.deepEqual(line, {
		x: -5.4,
		z: 0.05,
		width: 0.4,
		length: halfRoad - 0.1,
	});
	for (const offset of [-0.01, 0.01]) {
		const log = new DriveLog();
		const p = { ...s.pose, x: line.x - body(s.d).carFront + offset };
		log.tick(p, s.d, 0, -1, 0.25, 0);
		assert.equal(log.stopped, offset < 0);
		assert.equal(log.entered, offset > 0);
		if (log.stopped) {
			const tip = driveAdvice(p, s.d, s.route, log);
			assert.match(tip.detail, /left \{with lookLeft\} and right/);
		}
	}
	// With the observation and indicator checks complete, the trailer tail
	// crossing the near stripe can finish the exercise before the example.
	s.log.entered = true;
	s.log.signalRight = true;
	const z = bay.z + bay.length - s.d.overhang - s.d.drawbar - body(s.d).boxBack;
	const aligned = { x: 3.1, yaw: 0, trailer: 0 };
	const approach = driveAdvice({ ...aligned, z: z + 0.3 }, s.d, s.route, s.log);
	assert.match(approach.detail, /½ m short/);
	const inside = driveAdvice({ ...aligned, z: z - 0.3 }, s.d, s.route, s.log);
	assert.ok(inside.done);
});

test("straight and yard drills mark the trailer axle interval", () => {
	for (const course of ["straight", "point", "recover"] as const) {
		const s = new Session(course, standard);
		const { fills, circles } = marks(s);
		const zone = fills.find((r) => r.z === s.route.target.z - 1.1);
		assert.ok(zone);
		assert.equal(zone.length, 2.2);
		if (course === "straight") {
			assert.equal(zone.x, halfRoad - s.d.width / 2 - 1);
			assert.equal(zone.width, 1);
			for (const cone of straightCones(s.route.target)) {
				assert.ok(circles.some((p) => p.x === cone.x && p.z === cone.z));
			}
		} else {
			assert.equal(zone.x, s.route.target.x - 1.15);
			assert.equal(zone.width, 2.3);
			for (const x of [76.4, 83.6])
				for (const z of [-4, 4])
					assert.ok(circles.some((p) => p.x === x && p.z === z));
		}
	}
});

test("the complete long rig fits on the map at each driving start", () => {
	const longest = { wheelbase: 3.05, overhang: 1.3, drawbar: 3.9, width: 2.14 };
	const b = body(longest);
	for (const course of [
		"corner",
		"forward",
		"straight",
		"couple",
		"drive",
		"point",
		"recover",
	] as const) {
		const s = new Session(course, longest);
		const { frame } = marks(s);
		assert.ok(frame.scale > 0);
		for (const p of [
			...outline(s.pose, carOf(standard).width, b.carFront, b.carBack),
			...outline(s.parked, s.d.width, b.boxFront, b.boxBack),
		]) {
			assert.ok(Math.abs(p.x - frame.x) * frame.scale < 315, course);
			assert.ok(Math.abs(p.z - frame.z) * frame.scale < 246, course);
		}
	}
});
