import assert from "node:assert/strict";
import test from "node:test";
import { angle, rad } from "../src/rig.ts";
import {
	along,
	bays,
	bendSpeed,
	beyond,
	closingStraights,
	crossSection,
	joinEnd,
	joinStart,
	lanes,
	leaveEnd,
	leaveStart,
	limitAt,
	locate,
	placeAt,
	places,
	rigLimit,
	roadAt,
	roadBends,
	roadLength,
	slipStart,
	villageEnd,
	villageStart,
	wrap,
	zoneAt,
} from "../src/road-map.ts";

test("the loop closes smoothly without a kink or a doubled-back straight", () => {
	assert.ok(roadLength > 8500 && roadLength < 10500, `${roadLength}`);
	for (const straight of closingStraights)
		assert.ok(straight > 250, `solved straight of ${straight} m`);
	for (let s = 0; s < roadLength; s++) {
		const a = roadAt(s),
			b = roadAt(s + 1);
		const step = Math.hypot(b.x - a.x, b.z - a.z);
		assert.ok(Math.abs(step - 1) < 1e-3, `${step} m between metres at ${s}`);
		const course = Math.atan2(b.x - a.x, a.z - b.z);
		assert.ok(Math.abs(angle(course - a.yaw)) < 0.6 * rad, `kink at ${s}`);
		assert.ok(Math.abs(b.k - a.k) < 1.2e-3, `steering jerk at ${s}`);
		assert.ok(Math.abs(b.y - a.y) < 0.06, `${b.y - a.y} m step at ${s}`);
	}
});

test("bends and hills suit their kind of road", () => {
	const tightest = { country: 61, village: 109, slip: 69, motorway: 1390 };
	const steepest = {
		country: 0.06,
		village: 0.045,
		slip: 0.045,
		motorway: 0.02,
	};
	for (let s = 0; s < roadLength; s += 2) {
		const p = roadAt(s),
			zone = zoneAt(s);
		if (p.k) assert.ok(1 / Math.abs(p.k) > tightest[zone], `${zone} at ${s}`);
		assert.ok(Math.abs(p.grade) < steepest[zone], `${p.grade} at ${s}`);
	}
	// A bend sign must name a speed that a loaded rig can hold comfortably.
	for (const bend of roadBends) {
		assert.ok(bend.speed <= bendSpeed(1 / bend.radius));
		assert.ok(bend.to - bend.from > 30);
	}
});

test("every position on the road is found again, with and without a hint", () => {
	for (let i = 0; i < 400; i++) {
		const s = (i * 97.31) % roadLength,
			q = ((i * 1.37) % 16) - 8;
		const p = placeAt(s, q);
		for (const found of [locate(p), locate(p, s + 3), locate(p, wrap(s - 4))]) {
			assert.ok(Math.abs(along(found.s, s)) < 0.02, `s ${found.s} for ${s}`);
			assert.ok(Math.abs(found.q - q) < 0.02, `q ${found.q} for ${q}`);
		}
	}
	assert.ok(Math.abs(along(roadLength - 5, 5) - 10) < 1e-9);
	assert.ok(Math.abs(along(5, roadLength - 5) + 10) < 1e-9);
});

test("the driver's lane always lies on the tarmac and drifts gently", () => {
	let before = crossSection(0);
	for (let s = 1; s < roadLength; s++) {
		const c = crossSection(s);
		assert.ok(c.lane >= 3.2 && c.lane <= 3.75, `lane ${c.lane} at ${s}`);
		assert.ok(c.own - c.lane / 2 >= c.left - 1e-9, `left edge at ${s}`);
		assert.ok(c.own + c.lane / 2 <= c.right + 1e-9, `right edge at ${s}`);
		// Joining the motorway is the only lane change the driver has to make.
		if (Math.abs(s - joinStart) > 1.5 && Math.abs(s - leaveEnd) > 1.5)
			assert.ok(Math.abs(c.own - before.own) < 0.07, `jump at ${s}`);
		before = c;
	}
	const beside = crossSection((joinStart + joinEnd) / 2);
	assert.ok(beside.right > 7.5, "acceleration lane beside the right lane");
	assert.equal(crossSection(joinEnd + 90).extra, 0);
	assert.equal(crossSection(leaveStart + 5).extra, 1);
});

test("limits follow German rules for a car with trailer", () => {
	assert.equal(limitAt(villageStart + 5).rig, 50);
	assert.equal(limitAt(villageEnd + 50).rig, rigLimit);
	assert.equal(limitAt((joinEnd + leaveStart) / 2).posted, undefined);
	assert.equal(limitAt((joinEnd + leaveStart) / 2).rig, 80);
	for (let s = 0; s < roadLength; s += 10)
		assert.ok(limitAt(s).rig <= rigLimit);
});

test("parking lanes lie on straight, flat road outside the driving lane", () => {
	for (const bay of Object.values(bays)) {
		assert.ok(bay.to - bay.from > 25 && bay.right - bay.left > 2.6);
		for (let s = bay.from - 30; s < bay.to + 20; s += 2) {
			assert.ok(Math.abs(roadAt(s).k) < 1e-9, `bend beside a bay at ${s}`);
			const c = crossSection(s);
			assert.ok(c.own + c.lane / 2 < bay.left, `bay overlaps the lane at ${s}`);
		}
	}
	assert.ok(places.countryStart > bays.north.from);
	assert.ok(places.motorwayStart < slipStart);
});

test("other traffic lanes line up with the loop and cross on bridges", () => {
	for (const lane of Object.values(lanes))
		for (let t = 0; t < lane.length - 1; t += 5) {
			const a = lane.at(t),
				b = lane.at(t + 1);
			const step = Math.hypot(b.x - a.x, b.z - a.z);
			// Beside the reference line a bend is a little longer or shorter.
			assert.ok(Math.abs(step - 1) < 0.035, `${lane.name} ${step} at ${t}`);
			const course = Math.atan2(b.x - a.x, a.z - b.z);
			assert.ok(Math.abs(angle(course - a.yaw)) < 0.02, `${lane.name} at ${t}`);
			assert.ok(Math.abs(b.y - a.y) < 0.12, `${lane.name} step at ${t}`);
			assert.ok(Math.abs(lane.distanceOf(lane.loopAt(t)) - t) < 1e-9);
		}
	// Measure the headroom wherever a country lane passes over the motorway.
	for (const [near, side] of [
		[0, -1],
		[slipStart, 1],
	]) {
		let crossed = 0;
		for (let past = 20; past < 400; past++) {
			const over = beyond("country", near + side * past);
			const edge = side < 0 ? leaveEnd : joinStart;
			const start = roadAt(edge - (side < 0 ? 1e-6 : 0));
			const lateral =
				(over.x - start.x) * Math.cos(start.yaw) +
				(over.z - start.z) * Math.sin(start.yaw);
			if (lateral > 7 || lateral < -21) continue;
			crossed++;
			assert.ok(over.y - start.y > 5.2, `${over.y - start.y} m of headroom`);
		}
		assert.ok(crossed > 20, "the country road crosses the motorway");
	}
});
