import assert from "node:assert/strict";
import test from "node:test";
import { actionForKey, actionNames, actions, keyFor } from "../src/actions.ts";
import { Dynamics } from "../src/dynamics.ts";

test("every key belongs to exactly one action and has a printable label", () => {
	const seen = new Map<string, string>();
	for (const name of actionNames) {
		assert.ok(actions[name].label && keyFor(name), name);
		for (const key of actions[name].keys) {
			assert.equal(seen.get(key), undefined, `${key} is used twice`);
			seen.set(key, name);
			assert.equal(actionForKey(key), name);
		}
	}
	assert.equal(actionForKey("F13"), undefined);
});

test("the lever moves one gear at a time and keeps the interlocks", () => {
	const manual = new Dynamics();
	manual.setupTransmission("manual");
	assert.match(manual.shift(1, 0, false, false), /clutch/);
	assert.equal(manual.shift(1, 0, false, true), "");
	assert.equal(manual.gear, "1");
	manual.shift(1, 0, false, true);
	assert.equal(manual.shift(1, 0, false, true), "");
	assert.equal(manual.gear, "2", "the training ground stops at second gear");
	manual.openRoad = true;
	manual.shift(1, 1, false, true);
	assert.equal(manual.gear, "3");
	assert.match(manual.engage("R", 1, false, true), /Stop fully/);

	const automatic = new Dynamics();
	automatic.setupTransmission("automatic");
	assert.match(automatic.shift(1, 0, false, false), /Hold the brake/);
	automatic.shift(1, 0, true, false);
	assert.equal(automatic.gear, "R");
	automatic.shift(-1, 0, true, false);
	assert.equal(automatic.gear, "P");
	assert.equal(automatic.shift(-1, 0, true, false), "");
});
