import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { coaching } from "../src/coaching.ts";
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
import { Session } from "../src/session.ts";

const reverse = { turn: 0, brake: false, pedal: -1, slow: false };
const view = {
	yaw: 0,
	pitch: 0,
	walk: false,
	focus: 0,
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
	// The wheel may still be straight here, but not half a metre later.
	assert.equal(forecast(s), undefined);
	s.pose = advance(s.pose, 0, -0.5, s.d);
	const pose = { ...s.pose };
	const t = forecast(s);
	assert.match(t?.detail ?? "", /grows to 40° within a metre/);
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
	// Stands in for the page: whatever a window looks for is there.
	const nodes = new Map();
	function node(id: string) {
		if (!nodes.has(id)) {
			const parent = { querySelector: node };
			nodes.set(id, { ...parent, parentElement: parent });
		}
		return nodes.get(id);
	}
	replaceGlobal(t, "document", { getElementById: node });
	const dialogs: string[] = [];
	const record = new Recording();
	let s = follow();
	let leave: (() => void) | undefined;
	const close = () => {
		const action = leave;
		leave = undefined;
		action?.();
	};
	const choices: string[] = [];
	const teacher = new Instructor({
		popup: (title) => {
			leave = undefined;
			dialogs.push(title);
		},
		interrupt: (open) => open(),
		drills: (stage, result) => choices.push(`${stage}: ${result}`),
		leaving: (action) => {
			leave = action;
		},
		close,
		brake: () => {
			s.instructorBrake = true;
		},
		rewind: () => s.rewind(),
		start: () => {
			teacher.reset(s, record);
			s = new Session("corner", standard);
			return s;
		},
		join: (sample) => {
			s.demo(sample);
			s.takeOver();
		},
		introduce: (course) => choices.push(`introduce ${course}`),
	});
	return {
		teacher,
		dialogs,
		close,
		choices,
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
	let clock = 0;
	t.mock.method(performance, "now", () => clock);
	teacher.begin("follow");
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
		// First a look into the mirror while the car stops, then the window.
		assert.equal(dialogs.length, rep);
		assert.equal(teacher.cue(s, coaching(s)).title, "Spot on");
		for (let i = 0; i < 1 / dt; i++) s.tick(reverse);
		assert.equal(s.speed, 0);
		assert.equal(s.outcome, "");
		clock += 3000;
		teacher.update(s, record);
		assert.match(
			dialogs.at(-1) ?? "",
			rep === 9 ? /^10 of 10 close/ : /^Spot on$/,
		);
		node("nextRep").onclick();
	}
	assert.equal(hud.choices.at(-1), "introduce corner");
	assert.equal(restoreProgress(readLocal("drillHistory")).length, 10);
	assert.deepEqual(teacher.tries("follow"), { total: 8, misses: 0, streak: 8 });
	// The settings window holds these choices.
	const form = {
		elements: { namedItem: node },
		change() {},
		addEventListener(_: string, action: () => void) {
			this.change = action;
		},
	};
	teacher.bind(form as unknown as HTMLFormElement);
	const s = follow();
	assert.equal(teacher.cue(s, coaching(s)).aim, null);
	node("help").value = "full";
	form.change();
	assert.equal(teacher.cue(s, coaching(s)).aim, coaching(s).aim);
	assert.ok(teacher.marks);
	node("help").value = "quiet";
	form.change();
	assert.equal(teacher.cue(s, coaching(s)).aim, null);
	assert.ok(!teacher.marks);
});

test("after fading, reversing again after a forward correction does not bring back the amber mark", (t) => {
	const { teacher } = ui(t);
	writeLocal(
		"drillHistory",
		Array(2).fill({ turnIn: true, follow: true, align: true }),
	);
	const faded = new Instructor({
		popup() {},
		interrupt() {},
		drills() {},
		leaving() {},
		close() {},
		brake() {},
		rewind() {},
		start: () => follow(),
		join() {},
		introduce() {},
	});
	// Mid-corner after pulling forward: going forward keeps recovery aim, reversing again hides the mark.
	const mid = follow();
	mid.speed = 0.4;
	const pulling = faded.cue(mid, coaching(mid));
	assert.equal(pulling.way, 1);
	assert.notEqual(pulling.aim, null);
	mid.speed = 0;
	mid.reversedAgain = 0;
	const baseMid = coaching(mid);
	assert.equal(baseMid.title, "Reverse again");
	assert.equal(faded.cue(mid, baseMid).aim, null);
	// During the approach as well, reversing again avoids referring to a hidden mark.
	const early = new Session("corner", standard);
	early.pose = { ...early.route.path[20] };
	early.reversedAgain = 0;
	const baseEarly = coaching(early);
	assert.equal(baseEarly.title, "Reverse again");
	const fadedEarly = faded.cue(early, baseEarly);
	assert.equal(fadedEarly.aim, null);
	assert.match(fadedEarly.detail, /^Go slowly/);
	// Confirm the live instructor in the same test respects unfaded runs.
	assert.notEqual(teacher.cue(mid, baseMid).aim, null);
});

test("after the second forward correction the instructor names the cause, once per attempt", (t) => {
	const { teacher, s, dialogs, record, node } = ui(t);
	const forward = { ...reverse, pedal: 1 };
	const stand = { ...reverse, pedal: 0, brake: true };
	const correct = (run: Session) => {
		for (const command of [reverse, stand, forward, stand])
			for (let i = 0; i < 1.2 / dt; i++) {
				run.tick(command);
				teacher.update(run, record);
			}
	};
	const told = () =>
		dialogs.filter((title) => title === "Pulled forward twice").length;
	correct(s);
	assert.deepEqual([s.corrections, told()], [1, 0]);
	correct(s);
	assert.deepEqual([s.corrections, told()], [2, 1]);
	node("lessonResume").onclick();
	assert.ok(s.instructorBrake);
	s.instructorBrake = false;
	correct(s);
	assert.equal(told(), 1);
	const solo = new Session("corner", standard, "clear", true);
	solo.spotterRequested = true;
	teacher.reset(solo, record);
	correct(solo);
	correct(solo);
	assert.deepEqual([solo.corrections, told()], [2, 1]);
});

test("the instructor pauses once for a continuous risk and never intervenes in Solo", (t) => {
	const { teacher, s, dialogs, record, node } = ui(t);
	s.speed = -1.08;
	s.steer = 0;
	s.pose = advance(s.pose, 0, -1.7, s.d);
	for (let i = 0; i < 8; i++) {
		s.elapsed += 0.1;
		teacher.update(s, record);
	}
	assert.deepEqual(dialogs, ["Stop for a moment"]);
	assert.ok(!s.instructorBrake);
	node("lessonResume").onclick();
	assert.ok(s.instructorBrake);
	const solo = new Session("corner", standard, "clear", true);
	solo.pose = s.pose;
	solo.speed = s.speed;
	teacher.reset(s, record);
	teacher.update(solo, record);
	assert.equal(dialogs.length, 1);
});

test("whoever follows the mark round the corner is never warned", () => {
	const place = { width: 8.5, radius: 8.5, seed: 0, crossing: "none" } as const;
	const drives: Record<string, Session> = {
		// Harder places, also with the entrance on the right.
		driveway: new Session("corner", standard, "tight", false, "off", {
			site: "driveway",
			...place,
		}),
		blind: new Session("corner", standard, "tight", false, "off", {
			site: "blind",
			...place,
		}),
	};
	for (const [kind, { d }] of Object.entries(trailerProfiles))
		drives[kind] = new Session("corner", d);
	const warned: string[] = [];
	for (const [kind, s] of Object.entries(drives)) {
		let mark = 0;
		for (let i = 0; i < 40 / dt && !s.outcome; i++) {
			const { aim, stop } = coaching(s);
			if (i % 15 === 0) mark = aim ?? s.steer; // eight looks a second
			s.tick({
				pedal: stop ? 0 : -1,
				brake: !!stop,
				slow: false,
				turn: 0,
				steerTo: mark,
				source: "pointer",
			});
			if (i % 10 === 0) {
				const risk = forecast(s);
				if (risk) warned.push(`${kind}: ${risk.title}`);
			}
		}
		assert.match(s.outcome, /reached/i, kind);
	}
	assert.deepEqual(warned, []);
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
	// The introduction offers the voice only where the device has one.
	const offered = () => teacher.voice?.on;
	assert.equal(offered(), undefined);
	voices.push(installed);
	assert.equal(offered(), false);
	teacher.update(s, record);
	assert.equal(lines.length, 0);
	voices.pop();
	writeLocal("instructor", { voice: true });
	const enabled = new Instructor({
		popup() {},
		interrupt() {},
		drills() {},
		leaving() {},
		close() {},
		brake() {},
		rewind() {},
		start: () => s,
		join() {},
		introduce() {},
	});
	enabled.update(s, record);
	assert.equal(lines.length, 0);
	enabled.reset(s, record);
	voices.push(installed);
	enabled.update(s, record);
	assert.equal(lines[0].voice, installed);
	assert.match(lines[0].text, /bend/i);
	// It names keys instead of reading placeholders, and says which way to turn.
	for (const course of ["forward", "point", "straight"] as const) {
		const next = new Session(course, standard);
		next.steer = course === "point" ? 0 : -0.2;
		next.speed = next.travelDirection * 0.5;
		enabled.reset(next, new Recording());
		enabled.update(next, new Recording());
		const said = lines.at(-1)?.text ?? "";
		assert.doesNotMatch(said, /[{}]/, course);
		assert.match(said, /^(Ease the wheel|Steer a little right)/, course);
	}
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

test("whoever closes the window after a drill can drive on, and no try counts twice", (t) => {
	const hud = ui(t);
	const { teacher, dialogs, record, close } = hud;
	let clock = 0;
	t.mock.method(performance, "now", () => clock);
	teacher.begin("follow");
	const { s } = hud;
	const { end } = segment(s.route, "follow", 0);
	const finish = s.route.path.find((x) => x.distance >= end);
	assert.ok(finish);
	s.pose = finish;
	s.distance = -finish.distance;
	s.speed = -0.4;
	teacher.update(s, record);
	// Until the window has opened, nothing can be undone and nothing moves.
	assert.ok(teacher.drilling && teacher.holdsResult(s) && !s.canRewind);
	clock += 3000;
	teacher.update(s, record);
	assert.equal(dialogs.length, 1);
	assert.ok(!teacher.drilling);
	close();
	assert.ok(!s.halted && s.canRewind && !teacher.holdsResult(s));
	for (let i = 0; i < 1 / dt; i++) s.tick(reverse);
	assert.ok(s.speed < -0.3);
	const kept = JSON.stringify(readLocal("drillHistory"));
	teacher.reset(s, record);
	teacher.finish(s, record);
	assert.equal(JSON.stringify(readLocal("drillHistory")), kept);
});

test("a drive that was left half-way counts once it has been driven to the end", (t) => {
	const { teacher, record } = ui(t);
	const kept = () => restoreProgress(readLocal("drillHistory")).length;
	const s = new Session("corner", standard);
	const drive = () => {
		s.tick(reverse);
		record.capture(s, view, dark(), dt);
	};
	record.capture(s, view, dark(), 0);
	drive();
	// The learner switches to Solo, and then wants to have this drive back.
	teacher.reset(s, record);
	assert.equal(kept(), 0);
	teacher.reset(new Session("corner", standard, "clear", true), record);
	drive();
	s.outcome = "Target reached";
	drive();
	teacher.finish(s, record);
	assert.equal(kept(), 1);
	teacher.reset(s, record);
	assert.equal(kept(), 1);
});

test("a paused keyboard drill can rewind without braking, resume under brake and continue to the next repetition", (t) => {
	const hud = ui(t);
	const { teacher, node, dialogs, record } = hud;
	let clock = 0;
	t.mock.method(performance, "now", () => clock);
	teacher.begin("turnIn");
	const s = hud.s;
	const command = (pedal: number) => {
		for (let i = 0; i < 10; i++) s.tick({ ...reverse, pedal });
		clock += 10_000 * dt;
		record.capture(s, view, dark(), 10 * dt);
		teacher.update(s, record);
	};
	for (let i = 0; i < 80 && dialogs.length === 0; i++) command(-1);
	assert.equal(dialogs.at(-1), "Stop for a moment");
	node("lessonRewind").onclick();
	assert.ok(!s.instructorBrake);
	record.rewind(s);
	for (let i = 0; i < 80 && dialogs.length === 1; i++) command(-1);
	assert.equal(dialogs.length, 2);
	node("lessonResume").onclick();
	for (let i = 0; i < 15; i++) command(0);
	assert.ok(s.instructorBrake);
	assert.equal(s.speed, 0);
	for (let i = 0; i < 120 && dialogs.length === 2; i++) command(-1);
	assert.equal(s.speed, 0);
	assert.match(dialogs.at(-1) ?? "", /^(Spot on|Not quite yet)$/);
	node("nextRep").onclick();
	assert.ok(teacher.cue(hud.s, coaching(hud.s)).title.startsWith("2/10"));
});

test("diagnose ignores divergences and completed stages from before a replay fork", () => {
	const s = follow();
	const record = new Recording();
	for (let i = 0; i < 200; i++) {
		s.tick(reverse);
		record.capture(s, view, dark(), dt);
	}
	assert.deepEqual(diagnose(s, record), { follow: false });
	const forked = record.branch(record.duration);
	forked.session.outcome = "Target reached";
	forked.record.capture(forked.session, view, dark(), dt);
	assert.equal(forked.record.forkTime > 0, true);
	assert.deepEqual(diagnose(forked.session, forked.record), { align: true });

	const late = new Session("corner", standard);
	const lateRecord = new Recording();
	late.demo(
		late.route.path.findIndex((p) => p.distance >= late.route.align + 0.5),
	);
	late.takeOver();
	lateRecord.capture(late, view, dark(), 0);
	late.tick(reverse);
	lateRecord.capture(late, view, dark(), dt, "keyboard");
	const postAlign = lateRecord.branch(lateRecord.duration);
	postAlign.session.outcome = "Target reached";
	postAlign.record.capture(postAlign.session, view, dark(), dt);
	assert.equal(diagnose(postAlign.session, postAlign.record), undefined);
});
