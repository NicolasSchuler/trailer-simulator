import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { archive, drivesDone, readings, recentDrives } from "../src/history.ts";
import { readLocal, writeLocal } from "../src/preferences.ts";
import { Recording } from "../src/recording.ts";
import { standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";

function substitute(t: TestContext, key: string, value: unknown) {
	const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
	Object.defineProperty(globalThis, key, { configurable: true, value });
	t.after(() => {
		if (descriptor) Object.defineProperty(globalThis, key, descriptor);
		else Reflect.deleteProperty(globalThis, key);
	});
}
// A name, the note on what is good, and the figure.
const reading = (name: string, figure: string) =>
	new RegExp(`${name}<small>[^<]+</small></dt><dd>${figure}<`);

test("history only compares matching runs, escapes text and keeps thirty summaries", (t) => {
	const values = new Map<string, string>();
	substitute(t, "localStorage", {
		getItem: (k: string) => values.get(k),
		setItem: (k: string, v: string) => values.set(k, v),
	});
	const session = new Session("corner", standard);
	session.outcome = "Test <unknown>";
	const summary = { ...new Recording().summary, input: "keyboard" as const };
	writeLocal("history", [
		{ course: "constructor" },
		null,
		{ course: "corner", summary: { duration: 0 } },
	]);
	assert.equal(drivesDone(), 0);
	assert.equal(recentDrives(), "");
	const first = { ...summary, overshoots: 2 };
	assert.equal(archive(session, first, "clear", "clear"), undefined);
	archive(session, { ...summary, input: "gamepad" }, "clear", "clear");
	archive(session, summary, "rain", "clear");
	archive(session, summary, "clear", "tight");
	session.steering.centering = 0.6;
	archive(session, summary, "clear", "clear");
	session.steering.centering = 1;
	session.steering.setup.tap = 1.15;
	archive(session, summary, "clear", "clear");
	session.steering.setup.tap = 1;
	archive(
		new Session("corner", { ...standard, drawbar: 3.72 }),
		summary,
		"clear",
		"clear",
	);
	archive(
		new Session("corner", standard, "clear", true),
		summary,
		"clear",
		"clear",
	);
	assert.doesNotMatch(recentDrives(), /before:/);
	assert.deepEqual(archive(session, summary, "clear", "clear"), first);
	const list = recentDrives();
	assert.match(list, reading("Steered too far", "0×<small>before: 2×"));
	assert.doesNotMatch(list, /<unknown>/);
	assert.match(list, /&lt;unknown&gt;/);
	for (let i = 0; i < 30; i++)
		archive(session, { ...summary, duration: i }, "clear", "clear");
	const recent = readLocal("history") as { summary: { duration: number } }[];
	assert.equal(recent.length, 30);
	assert.equal(recent[0].summary.duration, 29);
	assert.equal(recent.at(-1)?.summary.duration, 0);
});
test("readings leave out what did not happen, but always tell the contacts", () => {
	const { summary } = new Recording();
	assert.match(readings(summary), reading("Contacts", "0"));
	assert.doesNotMatch(readings(summary), /Closest gap|corrections|before/);
	const drive = { ...summary, minClearance: 0.314, corrections: 2 };
	assert.match(readings(drive), reading("Closest gap", "0\\.31 m"));
	assert.match(readings(drive), reading("Forward corrections", "2"));
	assert.doesNotMatch(readings(drive), /too far/);
	assert.match(
		readings(summary, drive),
		reading("Forward corrections", "0<small>before: 2"),
	);
});

test("out-of-range stored timestamps are dropped instead of breaking the logbook", (t) => {
	const values = new Map<string, string>();
	substitute(t, "localStorage", {
		getItem: (k: string) => values.get(k),
		setItem: (k: string, v: string) => values.set(k, v),
	});
	const summary = { ...new Recording().summary, input: "keyboard" as const };
	const good = {
		course: "corner",
		ended: Date.now(),
		mode: "Guided",
		passed: true,
		rig: "box",
		vehicle: standard,
		conditions: "",
		reason: "Target reached",
		summary,
	};
	writeLocal("history", [{ ...good, ended: 1e300 }, good]);
	assert.equal(drivesDone(), 1);
	assert.doesNotThrow(() => recentDrives());
});
