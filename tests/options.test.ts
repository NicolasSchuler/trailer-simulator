import assert from "node:assert/strict";
import test from "node:test";
import {
	optionChoices,
	optionDefaults,
	restoreOptions,
} from "../src/options.ts";

test("stored options come back unchanged", () => {
	const chosen = {
		...optionDefaults,
		weather: "night",
		traffic: "tight",
		roadUsers: "off",
		paths: true,
		hints: "always",
		soloGauge: true,
		sound: false,
		volume: 0.2,
		quality: "low",
		frameRate: true,
	} as const;
	assert.deepEqual(restoreOptions(JSON.parse(JSON.stringify(chosen))), chosen);
});

test("anything unknown in the storage falls back to its default", () => {
	for (const broken of [undefined, null, 7, "night", [], {}])
		assert.deepEqual(restoreOptions(broken), optionDefaults);
	const mixed = restoreOptions({
		weather: "hail",
		traffic: "toString",
		quality: 3,
		paths: "yes",
		volume: 40,
		sound: false,
		extra: true,
	});
	assert.deepEqual(mixed, { ...optionDefaults, sound: false });
	assert.equal(restoreOptions({ volume: Number.NaN }).volume, 0.7);
	assert.equal(restoreOptions({ volume: 0 }).volume, 0);
});

test("every default is one of the choices on offer", () => {
	for (const [name, choices] of Object.entries(optionChoices)) {
		const value = optionDefaults[name as keyof typeof optionChoices];
		assert.ok(Object.hasOwn(choices, value), name);
	}
});
