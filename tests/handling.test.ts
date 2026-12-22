import assert from "node:assert/strict";
import test from "node:test";
import { type CarType, cars } from "../src/cars.ts";
import { calm, Handling, type Surroundings } from "../src/handling.ts";
import {
	carDimensions,
	type TrailerType,
	trailerProfiles,
} from "../src/profile.ts";
import {
	advance,
	angle,
	type Dimensions,
	dt,
	type Rig,
	rad,
} from "../src/rig.ts";

const straight: Rig = { x: 0, z: 0, yaw: 0, trailer: 0 };
const rig = (car: CarType, type: TrailerType): Dimensions => ({
	...trailerProfiles[type].d,
	...carDimensions(car),
});

// Push the trailer sideways for a moment, then compare successive swings.
function swing(d: Dimensions, kmh: number, patch: Partial<Surroundings> = {}) {
	const model = new Handling();
	let p = straight;
	const peaks: { time: number; size: number }[] = [];
	let before = 0,
		last = 0;
	for (let i = 0; i < 120 * 14; i++) {
		const time = i * dt;
		p =
			model.step(p, kmh / 3.6, 0, 0, d, true, {
				...calm,
				...patch,
				trailerWind: time < 0.35 ? 1800 : 0,
			}) ?? p;
		const bend = Math.abs(angle(p.trailer - p.yaw));
		if (time > 0.5 && last > before && last > bend)
			peaks.push({ time, size: last });
		before = last;
		last = bend;
	}
	assert.ok(peaks.length > 4, "the trailer swings");
	return {
		keeps: peaks[3].size / peaks[1].size, // share left after a full swing
		period: peaks[3].time - peaks[1].time,
	};
}

test("a trailer swings about once every one and a half seconds and calms down", () => {
	for (const type of Object.keys(trailerProfiles) as TrailerType[]) {
		// Tow each trailer with a car that may legally pull it.
		const car = (["estate", "suv", "pickup"] as const).find(
			(name) => cars[name].towLimit >= trailerProfiles[type].d.mass,
		);
		assert.ok(car, type);
		const at80 = swing(rig(car, type), 80);
		assert.ok(at80.keeps < 0.45, `${type} keeps ${at80.keeps} of a swing`);
		assert.ok(at80.period > 0.8 && at80.period < 1.8, `${type}`);
	}
});

test("speed and a light tow ball make a trailer nervous", () => {
	const caravan = rig("estate", "caravan");
	const by = (kmh: number, noseWeight = 0.06) =>
		swing(caravan, kmh, { noseWeight }).keeps;
	assert.ok(by(60) < by(80) && by(80) < by(100) && by(100) < by(120));
	assert.ok(by(80, 0.02) > 1.25 * by(80), "tail-heavy settles more slowly");
	assert.ok(by(100) < 0.6, "well loaded, 100 km/h is stable");
	const heavy = { ...caravan, mass: 1700 };
	assert.ok(
		swing(heavy, 125, { noseWeight: 0.02 }).keeps > 1,
		"overloaded at the back, the swing builds up by itself",
	);
});

test("at walking pace the tyres follow the exact geometric path", () => {
	const d = rig("estate", "box");
	for (const degrees of [-20, -6, 8, 18]) {
		const model = new Handling();
		let slipping = straight,
			rolling = straight;
		for (let i = 0; i < 120 * 4; i++) {
			slipping =
				model.step(slipping, 3.1, 0, degrees * rad, d, true) ?? slipping;
			rolling = advance(rolling, degrees * rad, 3.1 * dt, d);
		}
		const gap = Math.hypot(slipping.x - rolling.x, slipping.z - rolling.z);
		assert.ok(gap < 0.35, `${gap} m after 12 m at ${degrees}°`);
		assert.ok(Math.abs(angle(slipping.trailer - rolling.trailer)) < 3 * rad);
	}
	// Below that speed the model hands over completely.
	assert.equal(new Handling().step(straight, 2, 0, 0.1, d, true), undefined);
});

test("cornering force ends where the tyres' grip ends", () => {
	const d = rig("estate", "box");
	// A swinging trailer can pull harder than the tyres, so test the car alone.
	const corner = (degrees: number, grip: number) => {
		const model = new Handling();
		let p = straight,
			most = 0;
		for (let i = 0; i < 120 * 3; i++) {
			p =
				model.step(p, 80 / 3.6, 0, degrees * rad, d, false, {
					...calm,
					grip,
				}) ?? p;
			most = Math.max(most, Math.abs(model.lateral));
		}
		return { most, effort: model.effort };
	};
	const gentle = corner(1, 1);
	assert.ok(gentle.most > 1.6 && gentle.most < 2.7, `${gentle.most} m/s²`);
	assert.ok(gentle.effort < 0.35);
	assert.ok(corner(1.4, 1).most < 1.55 * gentle.most, "almost linear");
	assert.ok(corner(9, 1).most < 9.6 && corner(9, 1).most > 7);
	assert.ok(corner(9, 0.5).most < 0.75 * corner(9, 1).most, "less in the wet");
	assert.ok(corner(9, 0.5).effort > 0.95);
});

test("left and right, and a solo car, behave the same way", () => {
	const d = rig("suv", "horse");
	const turn = (side: number, attached: boolean) => {
		const model = new Handling();
		let p = straight;
		for (let i = 0; i < 240; i++)
			p = model.step(p, 20, -1, side * 1.5 * rad, d, attached) ?? p;
		return p;
	};
	const right = turn(1, true),
		left = turn(-1, true);
	assert.ok(Math.abs(right.x + left.x) < 1e-9 && right.x > 1);
	assert.ok(Math.abs(right.trailer + left.trailer) < 1e-9);
	const solo = turn(1, false);
	assert.ok(solo.x > 1 && solo.trailer === 0);
});
