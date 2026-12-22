import assert from "node:assert/strict";
import { Session as Inspector, type Profiler } from "node:inspector";
import test from "node:test";
import { setFlagsFromString } from "node:v8";
import type { Session } from "../src/session.ts";

// Guards the cost of a physics tick without a stopwatch. V8 counts how often
// each function and each loop in src/ runs, so a busy computer gets the same
// numbers as a fast one. Optimized code skips some counters, which would make
// them depend on timing. The optimizers are therefore off in this file.
setFlagsFromString("--no-opt");
setFlagsFromString("--no-maglev");
const inspector = new Inspector();
inspector.connect();
inspector.post("Profiler.enable");
inspector.post("Profiler.startPreciseCoverage", {
	callCount: true,
	detailed: true,
});
// Only code that is loaded after this point has counters.
const { trailerProfiles } = await import("../src/profile.ts");
const { Session: Simulation } = await import("../src/session.ts");

const { box, horse } = trailerProfiles;
const site = {
	site: "parking",
	width: 7.7,
	radius: 7.6,
	crossing: "cyclist",
	seed: 7,
} as const;

// Calls and loop passes per tick. Each limit leaves about half as much again
// as the drive needs. Raise one only for a feature that is worth the time.
const drives: [name: string, limit: number, start: () => Session][] = [
	["yard", 400, () => new Simulation("point", box.d)],
	["coupling", 700, () => new Simulation("couple", box.d)],
	["tight corner", 1800, () => new Simulation("corner", box.d, "tight")],
	["parked cars", 2400, () => new Simulation("straight", horse.d, "parked")],
	[
		"town with traffic",
		1700,
		() => new Simulation("drive", box.d, "tight", false, "mixed"),
	],
	[
		"challenge with a cyclist",
		2000,
		() => new Simulation("corner", box.d, "clear", false, "off", site),
	],
	["country road", 700, () => new Simulation("country", box.d)],
	["motorway", 700, () => new Simulation("motorway", box.d)],
];

// A range of code that runs more often than the code around it is a function
// that was called or the body of a loop.
function repeats(ranges: Profiler.CoverageRange[]) {
	const around: Profiler.CoverageRange[] = [];
	let sum = 0;
	for (const range of ranges) {
		while ((around.at(-1)?.endOffset ?? Infinity) <= range.startOffset)
			around.pop();
		if (range.count > (around.at(-1)?.count ?? 0)) sum += range.count;
		around.push(range);
	}
	return sum;
}

// What ran since the last call, by file and function.
function takeCounts() {
	const counts = new Map<string, number>();
	inspector.post("Profiler.takePreciseCoverage", (error, { result }) => {
		if (error) throw error;
		for (const { url, functions } of result)
			for (const { functionName, ranges } of functions) {
				const file = /\/src\/([^/]+)$/.exec(url)?.[1];
				const name = `${file} ${functionName || "(callback)"}`;
				if (file) counts.set(name, (counts.get(name) ?? 0) + repeats(ranges));
			}
	});
	return counts;
}

for (const [name, limit, start] of drives)
	test(`A tick stays affordable: ${name}`, () => {
		const ticks = 300;
		const session = start();
		const pedal = session.route.direction || 1;
		takeCounts();
		for (let i = 0; i < ticks; i++)
			session.tick({ pedal, brake: false, slow: true, turn: 0 });
		const counts = [...takeCounts()].sort(([, a], [, b]) => b - a);
		const perTick = counts.reduce((sum, [, count]) => sum + count, 0) / ticks;
		assert.equal(session.outcome, "", "The drive ended too early to measure.");
		assert.ok(perTick > 50, `Only ${perTick} counted. Are the counters on?`);
		const busiest = counts
			.slice(0, 5)
			.map(([name, count]) => `${name} ${Math.round(count / ticks)}`);
		assert.ok(
			perTick <= limit,
			`${Math.round(perTick)} calls and loop passes per tick, the limit is ${limit}. Most frequent: ${busiest.join(", ")}`,
		);
	});
