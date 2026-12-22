import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { actions } from "../src/actions.ts";
import { controlWords, walkingWords, wayBack } from "../src/control-words.ts";
import { lock } from "../src/rig.ts";
import {
	about,
	closeBy,
	counted,
	minutes,
	safe,
	wheelWords,
} from "../src/words.ts";

test("a sentence names the control that this driver has in hand", () => {
	const signal = "Signal left {with signalLeft}.";
	const start = "When the lane is clear, press {forward} and steer.";
	assert.equal(controlWords(signal, "keys"), "Signal left with J.");
	assert.equal(controlWords(signal, "touch"), "Signal left.");
	assert.equal(controlWords(signal, "wheel"), "Signal left.");
	assert.equal(
		controlWords("Press the clutch {with creep} or select neutral.", "keys"),
		"Press the clutch with Shift or select neutral.",
	);
	assert.match(controlWords(start, "keys"), /press W and/);
	assert.match(controlWords(start, "touch"), /press Gas and/);
	assert.match(controlWords(start, "wheel"), /press the throttle and/);
	assert.match(controlWords(start, "pad"), /press the right trigger and/);
	// Numbers never lose their unit at the end of a line.
	assert.equal(
		controlWords("50 km/h in 25 m, then stop within ½ m", "keys"),
		"50\u00a0km/h in 25\u00a0m, then stop within ½\u00a0m",
	);
});

test("the hint outside names the controls that work at that moment", () => {
	for (const hands of ["keys", "wheel"] as const) {
		assert.match(walkingWords(hands), /arrow keys/);
		assert.doesNotMatch(walkingWords(hands, true), /keys/, "they still drive");
	}
	for (const hands of ["touch", "pad"] as const)
		assert.equal(walkingWords(hands, true), walkingWords(hands));
	assert.match(walkingWords("touch"), /pinch/);
	assert.match(walkingWords("pad"), /right stick/);
	assert.equal(controlWords(wayBack("keys"), "keys"), "Get back in with F.");
	assert.match(wayBack("touch"), /seat button/);
});

test("every control named in a sentence exists, and no sentence names a key itself", () => {
	const folder = new URL("../src/", import.meta.url);
	let found = 0;
	for (const file of readdirSync(folder)) {
		if (!file.endsWith(".ts")) continue;
		const source = readFileSync(new URL(file, folder), "utf8");
		for (const [, name] of source.matchAll(/\{with (\w+)\}/g)) {
			if (file === "control-words.ts") continue;
			found++;
			assert.ok(Object.hasOwn(actions, name), `${file}: ${name}`);
		}
	}
	assert.ok(found > 8);
	for (const file of [
		"road-drive.ts",
		"session.ts",
		"drivetrain.ts",
		"drive.ts",
		"traffic.ts",
	]) {
		const source = readFileSync(new URL(file, folder), "utf8");
		assert.doesNotMatch(
			source,
			/"[^"\n]*(?:\b(?:[Pp]ress|[Hh]old|with) (?:[A-Z\d]|Shift|Space|Backspace)\b|\([A-Z]\))[^"\n]*"/,
			file,
		);
	}
});

test("numbers read like speech", () => {
	assert.equal(counted(0, "contact"), "no contacts");
	assert.equal(counted(1, "contact"), "1 contact");
	assert.equal(counted(2, "try", "tries"), "2 tries");
	assert.equal(minutes(65.9), "1:05");
	assert.deepEqual([0.2, 1.4, 9.4, 12, 48].map(about), [
		"½ m",
		"1 m",
		"9 m",
		"10 m",
		"50 m",
	]);
	// Just before the hitch every hand's breadth counts.
	assert.deepEqual([0.01, 0.18, 0.44, 0.46, 0.74, 1.4].map(closeBy), [
		"10 cm",
		"20 cm",
		"40 cm",
		"½ m",
		"½ m",
		"1 m",
	]);
	assert.equal(wheelWords(0), "Straight");
	assert.equal(wheelWords(-lock), "Full lock left");
	assert.equal(wheelWords(lock / 4.375), "⅓ turn right");
	assert.equal(safe("<b>&"), "&lt;b&gt;&amp;");
});
