import "./in-german.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { type Cue, coaching } from "../src/coaching.ts";
import { controlWords } from "../src/control-words.ts";
import { type Course, courses } from "../src/course.ts";
import { cueSign } from "../src/cue-sign.ts";
import { german } from "../src/german/index.ts";
import { forecast } from "../src/instructor-training.ts";
import { type Language, shown, speak, t } from "../src/language.ts";
import { trailerProfiles } from "../src/profile.ts";
import { dt } from "../src/rig.ts";
import { RoadPilot } from "../src/road-pilot.ts";
import { type Command, Session } from "../src/session.ts";
import { fiveLs, lessons } from "../src/teaching.ts";

// ----------------------------------------- Every exercise in both languages ---

// One who does what the coach says, and some who make mistakes.
type Driver = (cue: Cue, s: Session) => Partial<Command>;
const drivers: Record<string, Driver> = {
	careful: ({ title, detail, aim, stop }, { steer, route }) => {
		const brake = stop || aim === null;
		const gap = (aim ?? steer) - steer;
		const ahead = /[Pp]ull forward/.test(title + detail) ? 1 : route.direction;
		return {
			pedal: brake ? 0 : ahead,
			brake,
			turn: Math.abs(gap) < 0.02 ? 0 : Math.sign(gap),
		};
	},
	straight: (_, { route }) => ({ pedal: route.direction }),
	left: (_, { route }) => ({ pedal: route.direction, turn: -1 }),
	right: (_, { route }) => ({ pedal: route.direction, turn: 1 }),
	hasty: (_, { route, elapsed }) => ({
		pedal: elapsed % 9 < 6 ? route.direction : 1,
		turn: Math.sign(Math.sin(elapsed * 1.7) + Math.sin(elapsed * 0.61)),
	}),
};

// Drives an exercise and notes five times a second what the learner reads and
// hears, looked up in the way that the coach's card and voice do it.
function drive(course: Course, driver: string, language: Language) {
	speak(language, german);
	const s = new Session(course, trailerProfiles.box.d, "clear", false, "mixed");
	s.spotterRequested = true;
	const pilot = driver === "careful" && s.road ? new RoadPilot() : undefined;
	const read: string[] = [];
	const signs: unknown[] = [];
	let command: Partial<Command> = {};
	for (let i = 0; i < 90 / dt && !s.outcome && !s.contact; i++) {
		if (i % 24 === 0) {
			const cue = coaching(s);
			const risk = forecast(s);
			read.push(
				shown(cue.title),
				t(cue.detail),
				cue.wheel ?? "",
				shown(risk?.title.replace("Risk · ", "") ?? ""),
				t(risk?.detail ?? ""),
				t(risk?.voice ?? ""),
			);
			signs.push(cueSign(cue, s));
			command = drivers[driver](cue, s);
		}
		const still = { pedal: 0, brake: false, slow: false, turn: 0 };
		s.tick(pilot?.drive(s) ?? { ...still, ...command });
		if (s.nearHitch) s.stepOut();
	}
	const faults = s.road?.remarks.map(({ title }) => shown(title)) ?? [];
	read.push(shown(s.outcome), shown(s.contact), ...faults);
	return {
		read: read.map((text) => controlWords(text)),
		drive: [signs, s.pose, s.speed, s.elapsed, s.strikes],
	};
}

// Words that German does not have.
const english =
	/\b(?:the|and|with|your?|is|are|for|from|at|back|left|right|stop|brake|steer|wheel|trailer|mirrors?|signal|speed|road)\b/i;

test("the coach never falls back to English, and the drive stays the same", () => {
	const known = new Map<string, string>();
	for (const course of Object.keys(courses) as Course[])
		for (const driver of Object.keys(drivers)) {
			const before = drive(course, driver, "en");
			const after = drive(course, driver, "de");
			const where = `${course}, ${driver}`;
			assert.deepEqual(after.drive, before.drive, where);
			assert.equal(after.read.length, before.read.length, where);
			before.read.forEach((text, i) => {
				if (text) known.set(text, after.read[i]);
			});
		}
	for (const [before, after] of known) {
		assert.notEqual(after, before);
		assert.doesNotMatch(after, english, before);
	}
	// It has heard the coach on every kind of course.
	for (const title of ["Follow the trailer", "Join the motorway"])
		assert.ok(known.has(title), title);
	assert.ok(known.size > 200, `only ${known.size} texts`);
});

// ------------------------------------------ Texts that the app takes apart ---

test("the lines to remember follow the tasks at the trailer", () => {
	speak("de", german);
	const line = fiveLs.map(({ word }) => t(word)).join(", ");
	assert.equal(lessons.couple.remember.toLowerCase(), `${line}.`.toLowerCase());
	// One sentence for securing the trailer and one for letting it go.
	assert.equal(lessons.uncouple.remember.split(/(?<=\.) /).length, 2);
});

test("the lists of buttons name every button", () => {
	const lists = Object.entries(german).filter(([key]) =>
		/(,\S[^,]*){9}/.test(key),
	);
	assert.equal(lists.length, 2);
	for (const [key, list] of lists)
		assert.equal(list.split(",").length, key.split(",").length, key);
});

test("sentences name the keys of a German keyboard", () => {
	speak("de", german);
	const sentence = "Signal {with signalLeft}, brake {with brake}.";
	assert.equal(
		controlWords(sentence, "keys"),
		"Signal mit J, brake mit der Leertaste.",
	);
	assert.equal(controlWords(sentence, "touch"), "Signal, brake.");
});

test("no two windows share a title, because the way back is found by it", () => {
	const folder = new URL("../src/", import.meta.url);
	const titles = new Set<string>();
	for (const file of readdirSync(folder).filter((name) => /\.ts$/.test(name))) {
		const source = readFileSync(new URL(file, folder), "utf8");
		for (const [, title] of source.matchAll(/popup\(([^,]*),/g))
			for (const [, name] of title.matchAll(/"([A-Z][^"]+)"/g))
				titles.add(name);
	}
	assert.ok(titles.size > 12, [...titles].join());
	assert.equal(new Set([...titles].map((name) => t(name))).size, titles.size);
});
