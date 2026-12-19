import assert from "node:assert/strict";
import test from "node:test";
import { referenceRun, restoreSetup } from "../src/preferences.ts";
import { trailerProfiles } from "../src/profile.ts";
import { advance, angle, rad, steeringRatio } from "../src/rig.ts";

test("loading a school setup restores measurements and keeps the mirror footprint in sync", () => {
	const custom = restoreSetup(
		{
			d: {
				...trailerProfiles.caravan.d,
				wheelbase: 2.56,
				carMass: 1780,
				mass: 1460,
			},
			view: {
				fov: 72,
				handOverHand: false,
				extended: true,
				curvature: 0.73,
				seatHeight: -0.07,
				leftYaw: 12,
				rightPitch: -12,
			},
			sport: true,
			hands: false,
		},
		true,
	);
	assert.equal(custom.d.extendedMirrors, true);
	assert.equal(custom.motion, false);
	assert.equal(custom.view.seatHeight, -0.07);
	assert.equal(custom.view.fov, 72);
	assert.equal(custom.view.handOverHand, false);
	assert.equal(custom.d.trailerType, "caravan");
	assert.equal(custom.d.mass, 1460);
	assert.equal(custom.sport, true);
	assert.equal(custom.hands, false);
	assert.deepEqual(restoreSetup(JSON.parse(JSON.stringify(custom))), custom);
	assert.equal(
		restoreSetup({ ...custom, view: { extended: false } }).d.extendedMirrors,
		false,
	);
});
test("invalid saved settings fall back to usable dimensions and optics", () => {
	const defaults = restoreSetup(null);
	assert.equal(defaults.view.fov, 65);
	assert.equal(defaults.view.handOverHand, true);
	for (const trailerType of ["constructor", "__proto__", "missing", {}]) {
		const restored = restoreSetup({
			d: {
				trailerType,
				drawbar: 0,
				wheelbase: "2.9",
				mass: Infinity,
				height: -1,
				braked: "false",
			},
			view: {
				rightYaw: 15,
				seatHeight: 12,
				curvature: -1,
				extended: "no",
				fov: 12,
				handOverHand: "no",
			},
		});
		assert.deepEqual(restored, defaults);
	}
	assert.equal(
		restoreSetup({ d: { trailerType: "utility", height: 2.15 } }).d.height,
		trailerProfiles.utility.d.height,
	);
});

test("setup comparisons use a three-metre reverse and wet grip only changes the braking reference", () => {
	for (const { d } of Object.values(trailerProfiles)) {
		const dry = referenceRun(d, 1);
		const wet = referenceRun(d, 0.68);
		assert.ok(dry.stop > 0 && wet.stop > dry.stop);
		assert.ok(dry.tap > 0 && dry.tap < 0.7);
		assert.equal(wet.circle, dry.circle);
		assert.equal(wet.bend, dry.bend);
		let p = { x: 0, z: 0, yaw: 0, trailer: 0 };
		for (let i = 0; i < 600; i++)
			p = advance(p, (120 * rad) / steeringRatio, -0.005, d);
		assert.ok(
			Math.abs(dry.bend - Math.abs(angle(p.trailer - p.yaw) / rad)) < 0.001,
		);
	}
	const school = referenceRun(trailerProfiles.box.d, 1);
	const unbraked = referenceRun({ ...trailerProfiles.box.d, braked: false }, 1);
	assert.equal(school.circle.toFixed(2), "10.86");
	assert.equal(school.stop.toFixed(2), "0.58");
	assert.ok(unbraked.stop > school.stop * 1.3);
	assert.equal(school.tap.toFixed(2), "0.22");
});
