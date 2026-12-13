import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { stopLine } from "../src/drive.ts";
import { Instructor } from "../src/instructor.ts";
import {
	additionalExercise,
	assessSegment,
	diagnose,
	forecast,
	progress,
	recommend,
	restoreProgress,
	segment,
	setLength,
	stages,
} from "../src/instructor-training.ts";
import { dark } from "../src/lights.ts";
import { readLocal, writeLocal } from "../src/preferences.ts";
import { trailerProfiles } from "../src/profile.ts";
import { Recording } from "../src/recording.ts";
import { advance, body, dt, handwheelDegrees, standard } from "../src/rig.ts";
import { coaching, Session } from "../src/session.ts";

const reverse = { turn: 0, brake: false, pedal: -1, slow: false };
const view = {
	yaw: 0,
	pitch: 0,
	walk: false,
	focus: 0,
	outside: false,
	lean: false,
	zoom: 8,
};

function follow() {
	const s = new Session("corner", standard);
	s.pauseAt("follow");
	s.takeOver();
	return s;
}

test("predict the growing bend from the live hitch and held steering without advancing the attempt", () => {
	const s = follow();
	s.speed = -1.08;
	s.steer = 0;
	const pose = { ...s.pose };
	const t = forecast(s);
	assert.match(t?.detail ?? "", /26° to 35°/);
	assert.equal(t?.pause, false);
	assert.deepEqual(s.pose, pose);
	assert.equal(s.strikes, 0);
	s.steer = s.route.path[Math.round(s.playhead) + 50].steer;
	assert.equal(forecast(s), undefined);
	s.steer = 0;
	s.pose = advance(s.pose, 0, -1.7, s.d);
	assert.equal(forecast(s)?.pause, true);
	assert.equal(s.contact, "");
	s.dynamics.longitudinal = 4.7;
	assert.equal(forecast(s), undefined);
});

test("predict crossing the stop line without logging a missed stop, and respect braking and Solo", () => {
	const s = new Session("drive", standard);
	s.pose = { ...s.pose, x: stopLine.x - body(s.d).carFront - 0.7 };
	s.speed = 2.3;
	const actual = structuredClone(s.log);
	assert.equal(forecast(s)?.title, "Stop before the line");
	assert.equal(forecast(s)?.pause, true);
	assert.deepEqual({ ...s.log }, actual);
	s.dynamics.longitudinal = -4.7;
	assert.equal(forecast(s), undefined);
	const solo = new Session("drive", standard, "clear", true);
	solo.pose = s.pose;
	solo.speed = s.speed;
	assert.equal(forecast(solo), undefined);
});

test("a missed change of steering is assigned to Follow and disappears on rewind", () => {
	const s = follow(),
		record = new Recording();
	for (let i = 0; i < 200; i++) {
		s.tick(reverse);
		record.capture(s, view, dark(), dt);
	}
	assert.deepEqual(diagnose(s, record), { follow: false });
	s.rewind();
	record.rewind(s);
	assert.equal(diagnose(s, record), undefined);
});

test("progress uses recent tries, restores help on a miss and recommends repeated weak stages", () => {
	const rows = restoreProgress([
		{ align: false },
		{ align: false },
		{ turnIn: false },
		{ align: true },
		{ align: "yes" },
		null,
		{ bogus: false },
	]);
	assert.deepEqual(progress(rows, "align"), { total: 3, misses: 2, streak: 0 });
	assert.equal(recommend(rows), "align");
	assert.equal(recommend([{ follow: false }, { follow: false }]), "follow");
	assert.equal(recommend([{ turnIn: false }]), "turnIn");
	const many = restoreProgress([
		...Array(32).fill({ follow: true }),
		{ follow: false },
	]);
	assert.equal(many.length, 30);
	assert.deepEqual(progress(many, "follow"), {
		total: 8,
		misses: 0,
		streak: 8,
	});
	const town = {
		course: "drive",
		passed: false,
		reason: "Check both directions before leaving the line.",
	};
	assert.equal(additionalExercise([town]), undefined);
	assert.equal(additionalExercise([town, town])?.course, "drive");
	assert.equal(
		additionalExercise(Array(3).fill({ summary: { overshoots: 2 } }))?.course,
		"point",
	);
	assert.equal(
		additionalExercise(
			Array(2).fill({ course: "corner", summary: { corrections: 2 } }),
		)?.course,
		"recover",
	);
});

test("all three drills are reachable with on-screen keyboard cues for every trailer in tight streets", () => {
	for (const { d } of Object.values(trailerProfiles))
		for (const stage of stages) {
			const run = new Session("corner", d, "tight");
			const starts = new Set<number>();
			for (let i = 0; i < setLength; i++) {
				const { start, end } = segment(run.route, stage, i);
				assert.ok(run.route.path[start].distance < run.route[stage]);
				assert.ok(end < run.route.path[run.end].distance);
				starts.add(start);
			}
			assert.equal(starts.size, 5);
			const { start, end } = segment(run.route, stage, 0);
			run.demo(start);
			run.takeOver();
			let outcome: ReturnType<typeof assessSegment>;
			for (let i = 0; i < 200 && !outcome; i++) {
				const error =
					handwheelDegrees(coaching(run).aim ?? run.steer) -
					handwheelDegrees(run.steer);
				const cmd = {
					...reverse,
					turn: Math.abs(error) < 25 ? 0 : Math.sign(error),
				};
				for (let j = 0; j < 24 && !outcome; j++) {
					run.tick(cmd);
					outcome = assessSegment(run, end);
				}
				assert.ok(!forecast(run)?.pause);
			}
			assert.ok(outcome?.passed, `${stage} · ${d.trailerType}`);
			assert.equal(run.outcome, "");
		}
});

function replaceGlobal(t: TestContext, key: string, value: unknown) {
	const old = Object.getOwnPropertyDescriptor(globalThis, key);
	Object.defineProperty(globalThis, key, { configurable: true, value });
	t.after(() => {
		if (old) Object.defineProperty(globalThis, key, old);
		else Reflect.deleteProperty(globalThis, key);
	});
}

function ui(t: TestContext) {
	const storage = new Map<string, string>();
	replaceGlobal(t, "localStorage", {
		setItem: (k: string, v: string) => storage.set(k, v),
		getItem: (k: string) => storage.get(k),
	});
	const nodes = new Map();
	function node(id: string) {
		if (!nodes.has(id))
			nodes.set(id, {
				focus() {},
				remove() {
					nodes.delete(id);
				},
				closest: () => null,
			});
		return nodes.get(id);
	}
	replaceGlobal(t, "document", { getElementById: node, querySelector: node });
	const dialogs: string[] = [];
	const record = new Recording();
	let s = follow();
	const teacher = new Instructor({
		popup: (title) => dialogs.push(title),
		close: () => {},
		brake: () => {
			s.instructorBrake = true;
		},
		rewind: () => s.rewind(),
		start: () => {
			teacher.reset(s, record);
			s = new Session("corner", standard);
			return s;
		},
	});
	return {
		teacher,
		dialogs,
		node,
		record,
		get s() {
			return s;
		},
	};
}

test("ten-repetition flow fades guidance, ends without a course score and restores full help on demand", (t) => {
	const hud = ui(t);
	const { teacher, node, dialogs, record } = hud;
	teacher.open();
	node('[data-lesson="follow"]').onclick();
	for (let rep = 0; rep < setLength; rep++) {
		const s = hud.s;
		assert.equal(s.watching, false);
		const cue = teacher.cue(s, coaching(s));
		assert.equal(cue.aim === null, rep >= 2);
		assert.ok(cue.title.startsWith(`${rep + 1}/10`));
		const { end } = segment(s.route, "follow", rep);
		const finish = s.route.path.find((x) => x.distance >= end);
		assert.ok(finish);
		s.pose = finish;
		s.distance = -finish.distance;
		teacher.update(s, record);
		assert.equal(s.outcome, "");
		assert.match(
			dialogs.at(-1) ?? "",
			rep === 9 ? /Set complete · 10 of 10/ : /Repetition/,
		);
		node("nextRep").onclick();
	}
	assert.equal(hud.s.distance, 0);
	assert.equal(restoreProgress(readLocal("drillHistory")).length, 10);
	teacher.open();
	const mode = node("helpLevel");
	mode.value = "full";
	mode.onchange();
	const s = follow();
	assert.equal(teacher.cue(s, coaching(s)).aim, coaching(s).aim);
});

test("the instructor pauses once for a continuous risk and never intervenes in Solo", (t) => {
	const { teacher, s, dialogs, record } = ui(t);
	s.speed = -1.08;
	s.steer = 0;
	s.pose = advance(s.pose, 0, -1.7, s.d);
	for (let i = 0; i < 8; i++) {
		s.elapsed += 0.1;
		teacher.update(s, record);
	}
	assert.deepEqual(dialogs, ["Instructor pause"]);
	const solo = new Session("corner", standard, "clear", true);
	solo.pose = s.pose;
	solo.speed = s.speed;
	teacher.reset(s, record);
	teacher.update(solo, record);
	assert.equal(dialogs.length, 1);
});

test("spoken guidance is opt-in and uses an installed English voice only", (t) => {
	const lines: { voice: unknown; text: string }[] = [];
	const installed = { lang: "en-GB", localService: true };
	const voices = [
		{ lang: "en-US", localService: false },
		{ lang: "fr", localService: true },
	];
	replaceGlobal(t, "speechSynthesis", {
		getVoices: () => voices,
		cancel() {},
		speak: (v: (typeof lines)[number]) => lines.push(v),
	});
	replaceGlobal(
		t,
		"SpeechSynthesisUtterance",
		class {
			text: string;
			constructor(text: string) {
				this.text = text;
			}
		},
	);
	const { teacher, s, record } = ui(t);
	s.speed = -1;
	s.steer = 0;
	voices.push(installed);
	teacher.update(s, record);
	assert.equal(lines.length, 0);
	voices.pop();
	writeLocal("instructor", { voice: true });
	const enabled = new Instructor({
		popup() {},
		close() {},
		brake() {},
		rewind() {},
		start: () => s,
	});
	enabled.update(s, record);
	assert.equal(lines.length, 0);
	enabled.reset(s, record);
	voices.push(installed);
	enabled.update(s, record);
	assert.equal(lines[0].voice, installed);
	assert.match(lines[0].text, /bend/i);
});

test("the instructor catches a missed opening and a detached approach before the actual failure", () => {
	for (const course of ["couple", "corner"] as const) {
		const s = new Session(course, standard);
		let warned = false,
			paused = false;
		for (let i = 0; i < 1300; i++) {
			s.tick(reverse);
			if (s.contact || coaching(s).title === "Missed the opening") break;
			if (i % 12) continue;
			const snapshot = { ...s.pose };
			const risk = forecast(s);
			assert.deepEqual(s.pose, snapshot);
			if (!risk) continue;
			assert.equal(
				risk.title,
				course === "corner" ? "Catch the opening" : "Risk · Drawbar reached",
			);
			if (!paused && risk.pause) {
				assert.ok(course === "corner" || warned);
				assert.ok(!s.contact);
				paused = true;
			}
			warned = true;
		}
		assert.ok(paused);
		if (course === "corner")
			assert.equal(coaching(s).title, "Missed the opening");
		else assert.equal(s.contact, "Drawbar reached");
	}
});

test("successful keyboard approaches to the hitch and left reverse are not interrupted", () => {
	for (const { d } of Object.values(trailerProfiles))
		for (const slow of [false, true])
			for (const course of ["corner", "couple"] as const) {
				const s = new Session(course, d, "tight");
				for (
					let i = 0;
					i < 800 && !s.strikes && !s.outcome && !s.nearHitch;
					i++
				) {
					const cue = coaching(s);
					const diff =
						handwheelDegrees(cue.aim ?? s.steer) - handwheelDegrees(s.steer);
					const turn = Math.abs(diff) < 25 ? 0 : Math.sign(diff);
					const brake = cue.aim === null;
					for (let j = 0; j < 24; j++) {
						s.tick({ turn, slow, brake, pedal: brake ? 0 : -1 });
						if (j % 10 === 0) {
							const warning = forecast(s);
							assert.ok(
								!warning?.pause,
								`${d.trailerType} · ${warning?.title}`,
							);
							if (course === "couple") assert.equal(warning, undefined);
						}
					}
				}
				assert.equal(s.strikes, 0);
				if (course === "couple") assert.ok(s.nearHitch);
				else assert.equal(s.outcome, "Target reached");
			}
});

test("manual second gear has enough distance to stop after an instructor pause, dry or wet", () => {
	for (const { d } of Object.values(trailerProfiles))
		for (const grip of [1, 0.68]) {
			const s = new Session("drive", d);
			s.dynamics.setupTransmission("manual");
			s.dynamics.gear = "2";
			s.dynamics.grip = grip;
			s.dynamics.parkingBrake = false;
			s.dynamics.clutch = 0;
			s.dynamics.rpm = 1650;
			s.speed = 3.8;
			let paused = false;
			for (let i = 0; i < 1400 && !s.outcome && !s.log.stopped; i++) {
				if (!paused && i % 12 === 0 && forecast(s)?.pause) {
					assert.ok(s.speed > 3.75);
					s.instructorBrake = true;
					paused = true;
				}
				s.tick({ ...reverse, pedal: paused ? 0 : 1 });
			}
			assert.ok(
				paused && s.log.stopped,
				`${d.trailerType} · ${grip} · ${s.outcome}`,
			);
			assert.equal(s.speed, 0);
			assert.equal(s.log.missed, "");
		}
});

test("a paused keyboard drill can rewind without braking, resume under brake and continue to the next repetition", (t) => {
	const hud = ui(t);
	const { teacher, node, dialogs, record } = hud;
	teacher.open();
	node('[data-lesson="turnIn"]').onclick();
	const s = hud.s;
	const command = (pedal: number) => {
		for (let i = 0; i < 10; i++) s.tick({ ...reverse, pedal });
		record.capture(s, view, dark(), 10 * dt);
		teacher.update(s, record);
	};
	for (let i = 0; i < 80 && dialogs.length === 1; i++) command(-1);
	assert.equal(dialogs.at(-1), "Instructor pause");
	node("lessonRewind").onclick();
	assert.ok(!s.instructorBrake);
	record.rewind(s);
	for (let i = 0; i < 80 && dialogs.length === 2; i++) command(-1);
	assert.equal(dialogs.length, 3);
	node("lessonResume").onclick();
	for (let i = 0; i < 15; i++) command(0);
	assert.ok(s.instructorBrake);
	assert.equal(s.speed, 0);
	for (let i = 0; i < 80 && dialogs.length === 3; i++) command(-1);
	assert.equal(dialogs.at(-1), "Repetition 1 of 10");
	node("nextRep").onclick();
	assert.ok(teacher.cue(hud.s, coaching(hud.s)).title.startsWith("2/10"));
});
