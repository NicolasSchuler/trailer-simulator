import assert from "node:assert/strict";
import test from "node:test";
import { nextStep } from "../src/next-step.ts";
import type { Simulator } from "../src/simulator.ts";

test("the hardest step is practised in a drill before the first whole corner", () => {
	const begun: string[] = [];
	const path = (total: number, misses: number) =>
		({
			begin: (course: string) => begun.push(course),
			instructor: {
				begin: (stage: string) => begun.push(`drill ${stage}`),
				tries: () => ({ total, misses, streak: 0 }),
			},
		}) as unknown as Simulator;
	const fresh = nextStep(path(0, 0), "corner");
	assert.ok(fresh.drill);
	fresh.begin();
	// One good try is enough to go on. Only misses are not.
	assert.ok(nextStep(path(3, 3), "corner").drill);
	const ready = nextStep(path(3, 2), "corner");
	assert.ok(!ready.drill);
	ready.begin();
	assert.ok(!nextStep(path(0, 0), "forward").drill);
	assert.deepEqual(begun, ["drill follow", "corner"]);
});
