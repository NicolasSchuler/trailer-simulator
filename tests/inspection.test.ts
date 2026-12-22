import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { checks, drawFaults, Inspection } from "../src/checks.ts";
import { deadLamps, type FaultName, faults } from "../src/faults.ts";
import { switchLamps } from "../src/illumination.ts";
import { dark, type Lamps, lampTest } from "../src/lights.ts";
import { Procedure, partOf } from "../src/procedure.ts";
import { standard } from "../src/rig.ts";
import { mixed, slipsOf, tipFor, wordsFor } from "../src/rig-work.ts";
import { Session } from "../src/session.ts";
import type { Simulator } from "../src/simulator.ts";
import { fiveLs } from "../src/teaching.ts";
import { workplace, workView } from "../src/work-picture.ts";
import { vehicles } from "./vehicle-models.ts";

const names = Object.keys(faults) as FaultName[];
const stopOf = (name: FaultName) =>
	checks.findIndex(({ wrong }) => wrong.includes(name));
// The same numbers every time, so that a failure can be repeated.
function numbers(seed: number) {
	let state = seed;
	return () => {
		state = (state * 48271) % 2147483647;
		return state / 2147483647;
	};
}
const wrongSteps = (round: readonly FaultName[], sees: boolean | "looks") => {
	const inspection = new Inspection(round);
	let wrong = 0;
	for (let clicks = 0; !inspection.complete; clicks++) {
		assert.ok(clicks < 200, "this round never ends");
		inspection.active = true;
		const { current, open, verdict, step } = inspection;
		if (verdict === "found") inspection.repair();
		else if (verdict === "mended") inspection.goOn();
		else {
			const fine = !open.some((name) => current?.wrong.includes(name));
			// Whoever does not look tries one answer, and then the other one.
			const good = sees === "looks" ? fine : sees === (verdict === "none");
			if (!inspection.judge(good)) wrong++;
			else assert.ok(inspection.step > step || inspection.verdict === "found");
		}
	}
	assert.equal(inspection.open.length, 0, "every fault has been repaired");
	return wrong;
};

// -------------------------------------------------------------- The faults ---

test("every stop can have a fault, and every fault belongs to one stop", () => {
	for (const { title, wrong } of checks) assert.ok(wrong.length, title);
	assert.deepEqual(
		checks.flatMap(({ wrong }) => wrong).toSorted(),
		names.toSorted(),
	);
});

test("a round has one or two faults, at different stops and not those of the last one", () => {
	const random = numbers(7);
	const seen = new Set<FaultName>();
	let last: FaultName[] = [];
	let pairs = 0;
	for (let i = 0; i < 2000; i++) {
		const round = drawFaults(last, random);
		assert.ok(round.length === 1 || round.length === 2);
		assert.equal(new Set(round.map(stopOf)).size, round.length);
		assert.ok(!round.some((name) => last.includes(name)));
		for (const name of round) seen.add(name);
		pairs += round.length - 1;
		last = round;
	}
	assert.equal(seen.size, names.length, "every fault comes up");
	assert.ok(pairs > 700 && pairs < 900, `${pairs} rounds with two faults`);
});

test("only looking earns a round without a wrong step", () => {
	const random = numbers(11);
	for (let i = 0; i < 200; i++) {
		const round = drawFaults([], random);
		assert.equal(wrongSteps(round, "looks"), 0, `${round}`);
		// Always "Looks good" first, and always "Something is wrong" first.
		assert.equal(wrongSteps(round, true), round.length, `${round}`);
		assert.ok(wrongSteps(round, false) >= checks.length - round.length - 1);
	}
});

test("a fault stays until it is reported, then it is repaired", () => {
	const inspection = new Inspection(["cable", "rightBrake"]);
	const before = inspection.open;
	assert.equal(inspection.judge(true), true, "the hitch has its own stop");
	assert.equal(inspection.judge(true), false);
	assert.equal(inspection.verdict, "missed");
	assert.equal(inspection.about, "cable");
	assert.equal(inspection.step, 1, "nobody gets past it");
	assert.equal(inspection.judge(false), true);
	assert.equal(inspection.judge(true), undefined, "first comes the repair");
	inspection.repair();
	assert.equal(inspection.verdict, "mended");
	assert.deepEqual(inspection.open, ["rightBrake"]);
	assert.deepEqual(before, ["cable", "rightBrake"], "a recording keeps this");
	inspection.goOn();
	assert.equal(inspection.step, 2);
	assert.equal(inspection.verdict, "none");
});

test("what is wrong at the hitch can be reported from the first stop", () => {
	const inspection = new Inspection(["tyre", "jockey"]);
	for (const name of ["tyre", "jockey"]) {
		assert.equal(inspection.judge(false), true);
		assert.equal(inspection.about, name);
		inspection.repair();
		if (name === "tyre") inspection.verdict = "none";
	}
	const healthy = new Inspection(["fog"]);
	assert.equal(healthy.judge(false), false);
	assert.equal(healthy.verdict, "alarm");
	assert.equal(healthy.about, undefined);
});

// --------------------------------------------------------------- The words ---

test("the panel speaks in short sentences, and Solo gives no hints", () => {
	for (const [step, { wrong, detail, good }] of checks.entries())
		for (const about of wrong)
			for (const verdict of [
				"none",
				"missed",
				"alarm",
				"found",
				"mended",
			] as const) {
				const inspection = new Inspection([about]);
				Object.assign(inspection, { step, verdict });
				if (verdict !== "none" && verdict !== "alarm") inspection.about = about;
				for (const solo of [false, true]) {
					const text = wordsFor(inspection, solo);
					assert.match(text, /[.?]$/, text);
					assert.ok(text.length <= 130, `too long for a phone: ${text}`);
					for (const sentence of text.split(/(?<=[.?!])\s/))
						assert.ok(sentence.split(/\s/).length <= 18, sentence);
				}
				if (verdict !== "found" && verdict !== "mended") {
					const text = wordsFor(inspection, true);
					for (const hint of [detail, good, faults[about].again])
						assert.ok(!text.includes(hint), text);
				}
			}
	const start = new Inspection(["fog"]);
	for (const solo of [false, true])
		assert.match(wordsFor(start, solo), /^At least one thing .+ is wrong\./);
});

test("the result names each wrong step and what to learn from it", () => {
	const inspection = new Inspection(["tyre"]);
	const session = new Session("prepare", standard);
	const { tyre } = faults;
	assert.deepEqual(slipsOf({ session, inspection }), []);
	inspection.judge(true);
	inspection.judge(true);
	inspection.judge(false);
	inspection.repair();
	inspection.goOn();
	inspection.judge(false);
	assert.deepEqual(slipsOf({ session, inspection }), [
		{ title: "Overlooked: the flat tyre, 2 times", text: tyre.why, times: 2 },
		{ title: checks[1].fine, text: checks[1].good, times: 1 },
	]);
	const coupling = new Session("couple", standard);
	const { procedure } = coupling;
	procedure.choose("Connect electrics");
	const [slip] = slipsOf({ session: coupling, inspection });
	assert.equal(slip.title, "Too early: Connect electrics");
	assert.match(slip.text, /^First: Release trailer parking brake\. .+\.$/);
	// The same reason stands there once, however many steps ignored it.
	for (const task of ["Connect electrics", "Engage coupling"])
		procedure.choose(task);
	procedure.choose("Release trailer parking brake");
	procedure.choose("Check coupling lock");
	const slips = slipsOf({ session: coupling, inspection });
	assert.deepEqual(
		slips.map(({ title, times }) => [title, times]),
		[
			["Too early: Connect electrics, Engage coupling", 3],
			["Too early: Check coupling lock", 1],
		],
	);
	// Each of them fits on one line of a phone, and none is a sentence.
	for (const words of [
		...names.map((name) => faults[name].missed),
		...checks.map(({ fine }) => fine),
	])
		assert.ok(words.length <= 48 && !words.endsWith("."), words);
});

test("each word to remember gets its meaning when its task is done", () => {
	const session = new Session("couple", standard);
	const { procedure } = session;
	for (const task of procedure.stages.flat()) {
		assert.ok(procedure.choose(task));
		const part = fiveLs.find(({ tasks }) =>
			tasks.some((name: string) => name === task),
		);
		const tip = tipFor(session, task);
		assert.ok(tip.startsWith(`Right. ${part ? `${part.word}: ` : ""}`), tip);
		assert.ok(tip.length <= 70, `too long for a phone: ${tip}`);
	}
	// Right, but not the one with the ring
	assert.match(
		tipFor(session, "Connect electrics", "Check coupling lock"),
		/^Also right\. Lead: .+ The ring still waits\.$/,
	);
	// A wrong choice brings the reason instead, and Solo stays silent.
	const wrong = new Session("couple", standard);
	wrong.procedure.choose("Connect electrics");
	assert.match(
		tipFor(wrong, "Connect electrics"),
		/^Not yet\. First: Release trailer parking brake\. /,
	);
	const exam = new Session("couple", standard, "clear", true);
	exam.procedure.choose("Release trailer parking brake");
	assert.doesNotMatch(
		tipFor(exam, "Release trailer parking brake"),
		/Right|ring|First/,
	);
});

// ------------------------------------------------------------ On the model ---

const rig = vehicles(new T.Scene(), standard);
// How much of a lamp's lens is drawn on each side.
function lit(bank: Lamps, root: T.Object3D, name: keyof Lamps) {
	const areas = { left: 0, right: 0 };
	if (!bank[name].emissiveIntensity) return areas;
	const [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
	root.traverse((o) => {
		if (!(o instanceof T.Mesh) || o.material !== bank[name]) return;
		const { geometry } = o;
		// The renderer calls this for each picture.
		Reflect.apply(o.onBeforeRender, o, []);
		const { start, count } = geometry.drawRange;
		const { index, attributes } = geometry;
		assert.ok(index);
		const end = Math.min(index.count, start + count);
		for (let i = start; i < end; i += 3) {
			for (const [k, p] of [a, b, c].entries())
				p.fromBufferAttribute(attributes.position, index.getX(i + k));
			const side = a.x + b.x + c.x < 0 ? "left" : "right";
			areas[side] += new T.Triangle(a, b, c).getArea();
		}
	});
	return areas;
}

// The learner stands where the panel wants them.
function working(session: Session, inspection = new Inspection()) {
	const sim = { session, inspection, place: "outside" } as Simulator;
	sim.subject = workplace(sim) ?? "rig";
	return sim;
}
test("rings and names are for Guided, and they never tell what is wrong", () => {
	const seen = (solo: boolean, overlooked: boolean, fault: FaultName) => {
		const session = new Session("prepare", standard, "clear", solo);
		const inspection = new Inspection([fault]);
		inspection.step = stopOf(fault);
		inspection.active = true;
		if (overlooked) assert.equal(inspection.judge(true), false);
		return workView(working(session, inspection));
	};
	for (const fault of names) {
		const { from } = checks[stopOf(fault)];
		if (!from) continue;
		const before = seen(false, false, fault);
		assert.deepEqual(before.marks, [], "no ring before a choice");
		assert.deepEqual(seen(false, true, fault).marks, [fault]);
		// The same names, whatever is wrong at this stop.
		for (const other of checks[stopOf(fault)].wrong)
			assert.deepEqual(seen(false, false, other).names, before.names);
		assert.equal(!before.names?.length, from === "rig", fault);
		for (const overlooked of [false, true]) {
			const solo = seen(true, overlooked, fault);
			assert.ok(!solo.marks?.length && !solo.names?.length, fault);
			assert.deepEqual(solo.faults, [fault]);
		}
	}
	const lamps = seen(false, false, "left").names;
	assert.deepEqual(lamps, ["left", "right"], "the other side stays dark");
});

test("while coupling, all parts at the hitch have a name and the next one a ring", () => {
	const session = new Session("couple", standard);
	const exam = new Session("couple", standard, "clear", true);
	session.rigWork = exam.rigWork = true;
	const { procedure } = session;
	const parts = [
		"brakes",
		"cable",
		"coupling",
		"jockey",
		"lever",
		"lock",
		"plug",
	];
	while (procedure.available[0] !== "Check trailer lights") {
		const [next] = procedure.available;
		const { subject, marks, names } = workView(working(session));
		assert.deepEqual(marks, [partOf[next]]);
		assert.deepEqual(
			names?.toSorted(),
			subject === "hitch" ? parts : [partOf[next]],
		);
		const solo = workView(working(exam));
		assert.ok(!solo.marks?.length && !solo.names?.length);
		assert.equal(solo.subject, "hitch", "the place does not tell it either");
		procedure.choose(next);
		exam.procedure.choose(next);
	}
	// Now the ring follows the lamp that is lit.
	const { subject, marks } = workView(working(session));
	assert.equal(subject, "rear");
	assert.ok(lampTest.some((test) => test.marks === marks));
	assert.deepEqual(workView(working(session)).names, marks);
});

test("in the light test the rings stand around lamps that burn", () => {
	for (const { name, lamps, marks } of lampTest) {
		switchLamps(rig, { ...dark(), ...lamps }, true);
		assert.ok(marks.length, name);
		for (const mark of marks) {
			const { dead } = faults[mark];
			assert.ok(dead?.on === "trailer", mark);
			const { left, right } = lit(rig.trailerLamps, rig.trailerBody, dead.lamp);
			const burning = { "-1": left, "0": left + right, "1": right };
			assert.ok(burning[dead.side ?? 0] > 0, `${name}: ${mark}`);
		}
	}
	switchLamps(rig, dark(), true);
});

test("a dead lamp is dark while its partner burns, and burns again after the repair", () => {
	for (const [step, { lamp }] of checks.entries())
		for (const name of checks[step].wrong) {
			const { dead } = faults[name];
			if (!dead || !lamp) continue;
			const lights = { ...dark(), ...lamp };
			const own = dead.on === "car";
			const bank = own ? rig.carLamps : rig.trailerLamps;
			const root = own ? rig.carBody : rig.trailerBody;
			switchLamps(rig, lights, true, deadLamps([], lights));
			const healthy = lit(bank, root, dead.lamp);
			switchLamps(rig, lights, true, deadLamps([name], lights));
			const failed = lit(bank, root, dead.lamp);
			if (dead.side) {
				const [gone, partner] =
					dead.side < 0
						? (["left", "right"] as const)
						: (["right", "left"] as const);
				assert.ok(healthy[gone] > 1e-4, name);
				assert.equal(failed[gone], 0, name);
				assert.equal(failed[partner], healthy[partner], name);
			} else {
				assert.ok(healthy.left + healthy.right > 1e-4, name);
				assert.equal(failed.left + failed.right, 0, name);
			}
		}
	switchLamps(rig, dark(), true);
});

test("the poor contact shows only while both sides flash", () => {
	for (const signal of [-1, 1])
		assert.deepEqual(
			deadLamps(["leftContact", "rightContact"], { ...dark(), signal }),
			[],
		);
	const both = { ...dark(), signal: 2 };
	switchLamps(rig, both, true, deadLamps(["leftContact"], both));
	assert.equal(rig.trailerLamps.left.emissiveIntensity, 0);
	assert.ok(rig.trailerLamps.right.emissiveIntensity > 0);
	assert.ok(rig.carLamps.left.emissiveIntensity > 0, "the car is healthy");
	switchLamps(rig, dark(), true);
});

test("the halo of a dead lamp goes out with it", () => {
	const lights = { ...dark(), beam: true };
	switchLamps(rig, lights, true, deadLamps(["leftTail"], lights));
	const [halo] = rig.trailerBody.getObjectsByProperty("renderOrder", 3);
	assert.ok(halo instanceof T.Mesh);
	const { uniforms } = halo.material;
	Reflect.apply(halo.onBeforeRender, halo, []);
	assert.equal(uniforms.failed.value.filter(Boolean).length, 1);
	switchLamps(rig, dark(), true);
	Reflect.apply(halo.onBeforeRender, halo, []);
	assert.ok(uniforms.failed.value.every((side: number) => !side));
});

// ------------------------------------------------- The list at the coupling ---

test("the list of tasks never gives the order away", () => {
	const random = numbers(3);
	for (const join of [true, false]) {
		const { stages } = new Procedure(join);
		const order = stages.flat();
		const tops = new Set<string>();
		for (let i = 0; i < 300; i++) {
			const list = mixed(order, random);
			assert.deepEqual(list.toSorted(), order.toSorted());
			assert.notEqual(list[0], order[0]);
			assert.notDeepEqual(list, order);
			tops.add(list[0]);
		}
		assert.equal(tops.size, order.length - 1);
		// The alphabet of Solo is not the right order either.
		assert.notEqual(order.toSorted()[0], order[0]);
		for (const task of order) assert.ok(partOf[task], task);
	}
});
