import assert from "node:assert/strict";
import test from "node:test";
import { coaching } from "../src/coaching.ts";
import { Pace } from "../src/pace.ts";
import { trailerProfiles } from "../src/profile.ts";
import { advance, angle, axle, dt, lock, rad, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";
import { yardAdvice, yardContact, yardRoute } from "../src/yard.ts";

for (const course of ["point", "recover"] as const) {
	test(`${course} requires motion, clears cones, and ends with the prescribed bend`, () => {
		for (const drawbar of [2.4, 3.1, 3.9]) {
			for (const wheelbase of [2.4, 3.05]) {
				for (const overhang of [0.85, 1.3]) {
					const d = { wheelbase, drawbar, overhang, width: 2.14 };
					const r = yardRoute(course, d);
					let p = r.start;
					assert.equal(yardAdvice(course, p, d, r).done, false);
					assert.equal(
						yardAdvice(
							course,
							{ ...p, trailer: course === "point" ? 12 * rad : 0 },
							d,
							r,
						).done,
						false,
					);
					for (let i = 1; i < r.path.length; i++) {
						const t = r.path[i - 1];
						p = advance(
							p,
							t.steer,
							(r.path[i].distance - t.distance) * r.direction,
							d,
						);
						assert.equal(yardContact(p, d), "");
					}
					assert.ok(
						Math.hypot(axle(p, d).x - r.target.x, axle(p, d).z - r.target.z) <
							1e-8,
					);
					const bend = (p.trailer - p.yaw) / rad;
					if (course === "point") {
						assert.equal(r.direction, -1);
						assert.ok(bend >= 9 && bend <= 17 && p.trailer > 0 && p.yaw < 0);
					} else {
						assert.equal(r.direction, 1);
						assert.ok(Math.abs(bend) < 3);
					}
					assert.ok(yardAdvice(course, p, d, r).done);
					assert.equal(
						yardAdvice(course, { ...p, x: p.x + 2 }, d, r).done,
						false,
					);
				}
			}
		}
	});
}

test("the first bend must be to the left, while straightening needs aligned headings", () => {
	const point = yardRoute("point", standard);
	const p = point.path[point.path.length - 1];
	assert.equal(
		yardAdvice(
			"point",
			{ ...p, trailer: -p.trailer, yaw: -p.yaw },
			standard,
			point,
		).done,
		false,
	);
	const recover = yardRoute("recover", standard);
	const q = recover.path[recover.path.length - 1];
	assert.equal(
		yardAdvice("recover", { ...q, trailer: 9 * rad }, standard, recover).done,
		false,
	);
});

test("the yard stops the car or trailer at a cone or boundary and guards the hitch angle", () => {
	const p = { x: 76.4, z: 6, yaw: 0, trailer: 0 };
	assert.equal(yardContact(p, standard), "Car at the cone");
	assert.equal(yardContact({ ...p, z: 0 }, standard), "Trailer at the cone");
	assert.equal(
		yardContact({ ...p, x: 80, z: 19 }, standard),
		"Trailer at the yard edge",
	);
	assert.equal(
		yardContact({ ...p, x: 80, z: -20 }, standard),
		"Car at the yard edge",
	);
	assert.equal(yardContact({ ...p, x: 80, trailer: 56 * rad }, standard), "");
	assert.equal(
		yardContact({ ...p, x: 80, trailer: 85 * rad }, standard),
		"Trailer jack-knifed",
	);
});

test("full-lock forward 180-degree turns clear the drawbar, while reverse bumper contact permits forward recovery", () => {
	for (const type of ["box", "covered", "utility", "horse"] as const) {
		const d = trailerProfiles[type].d;
		let p = { x: 80, z: 12, yaw: 0, trailer: 0 };
		while (Math.abs(p.yaw) < Math.PI) {
			p = advance(p, lock, 0.02, d);
			assert.equal(yardContact(p, d), "", type);
		}
		assert.ok(Math.abs(angle(p.trailer - p.yaw)) > 50 * rad, type);
	}
	const s = new Session("point", standard);
	s.pose = { x: 80, z: 0, yaw: 0, trailer: 0 };
	for (let i = 0; i < 20 / dt && !s.contact; i++) {
		s.tick({
			pedal: -1,
			turn: 0,
			steerTo: lock,
			source: "wheel",
			slow: false,
			brake: false,
		});
	}
	assert.equal(s.contact, "Trailer jack-knifed");
	const limitBend = Math.abs(s.bend);
	assert.ok(limitBend > 78 * rad && limitBend < 85 * rad);
	for (let i = 0; i < 2 / dt; i++) {
		s.tick({
			pedal: 1,
			turn: 0,
			steerTo: 0,
			source: "wheel",
			slow: false,
			brake: false,
		});
	}
	assert.equal(s.contact, "");
	assert.ok(Math.abs(s.bend) < limitBend - 20 * rad);
});

// A learner first reads "Stop at the cones", then finds the brake.
test("the first two lessons leave time to react, with every trailer", () => {
	const reaction = 1.5; // s
	const failed: string[] = [];
	for (const course of ["point", "recover"] as const)
		for (const [kind, { d }] of Object.entries(trailerProfiles)) {
			const s = new Session(course, d);
			const pace = new Pace();
			let told = Infinity;
			for (let t = 0; t < 40 && !s.outcome; t += dt) {
				const { aim, stop } = coaching(s);
				if (stop) told = Math.min(told, t);
				const brake = t > told + reaction;
				const off = (aim ?? s.steer) - s.steer;
				const command = {
					pedal: brake ? 0 : s.travelDirection,
					brake,
					slow: false,
					turn: Math.abs(off) < 0.6 * rad ? 0 : Math.sign(off),
				};
				s.tick(pace.follow(s, command));
			}
			if (s.outcome !== "Target reached") failed.push(`${course}, ${kind}`);
		}
	assert.deepEqual(failed, []);
});
