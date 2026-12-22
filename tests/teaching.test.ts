import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { cars } from "../src/cars.ts";
import { type ChallengePlan, sites } from "../src/challenge.ts";
import { coaching } from "../src/coaching.ts";
import { type Course, courses } from "../src/course.ts";
import { forecast } from "../src/instructor-training.ts";
import {
	diagram,
	frame,
	type Scene,
	scene,
	scenes,
	stepAt,
} from "../src/lesson-diagram.ts";
import { jackknifed } from "../src/parking.ts";
import { Procedure } from "../src/procedure.ts";
import {
	carDimensions,
	type TrailerType,
	trailerProfiles,
} from "../src/profile.ts";
import {
	advance,
	angle,
	axle,
	body,
	dt,
	lock,
	type Rig,
	rad,
	standard,
} from "../src/rig.ts";
import { isRoad } from "../src/road-drive.ts";
import { type Command, Session } from "../src/session.ts";
import { fiveLs, lessons, reasonFor } from "../src/teaching.ts";

const allCourses = Object.keys(courses) as Course[];
const roads = allCourses.filter(isRoad);
const others = allCourses.filter((course) => !isRoad(course));

// ------------------------------------------- A reason for every sentence ---

const source = (file: string) =>
	readFileSync(new URL(`../src/${file}.ts`, import.meta.url), "utf8");
// The titles in every place that `pattern` captures. A title comes before the
// first comma. "a ? b : c" holds two of them.
function titlesIn(file: string, pattern: RegExp) {
	const found = [...source(file).matchAll(pattern)].flatMap(([, code]) =>
		[...code.split(",")[0].matchAll(/"([A-Z][^"]+)"/g)].map(
			([, title]) => title,
		),
	);
	assert.ok(found.length, `no titles found in ${file}.ts, is the scan blind?`);
	return found;
}
const said =
	/\b(?:stage|tip|remark|praise|cue|warning|alert|stopHere|wayOut)\(([^;]*?),/g;
const listed = /return \[([^\]]*?),/g;
const returned = /return ([^;[]*);/g;
const property = /title:([^;]*?),\n/g;
const ending = /(?:fail\(|outcome = |missed =\s*)("[^"]+")/g;

const users = ["car", "cyclist", "pedestrian"];
const forecasts = [
	...titlesIn("instructor-training", property),
	...titlesIn("instructor-training", said),
	...titlesIn("instructor-training", /const title = ([^;]*);/g),
];
const roadTitles = new Set([
	...titlesIn("road-drive", said),
	...titlesIn("road-drive", listed),
	...titlesIn("road-drive", returned),
	...["Pulled out", "Joined", "Left"].flatMap((move) => [
		`${move} without signalling`,
		`${move} without a look left`,
	]),
	...["lorry", "bus", "car"].flatMap((other) => [
		`Contact with the oncoming ${other}`,
		`Contact with the ${other} ahead`,
		`Contact with the ${other} beside you`,
	]),
	"Target reached",
	...forecasts,
]);
const streetTitles = new Set([
	...titlesIn("coaching", said),
	...titlesIn("coaching", /const reason =([^;]*);/g),
	...titlesIn("session", ending),
	...titlesIn("yard", said),
	...titlesIn("drive", said),
	...titlesIn("drive", ending),
	...titlesIn("challenge", said),
	...titlesIn("challenge", property),
	...titlesIn("way-out", property),
	...titlesIn("checks", property),
	...forecasts,
	...titlesIn("rig-work", ending),
	...titlesIn("traffic", returned),
	...titlesIn("parking", returned),
	...titlesIn("course", returned),
	jackknifed,
	...new Procedure(true).stages.flat(),
	...new Procedure(false).stages.flat(),
	...users.flatMap((user) => [
		`Wait for the ${user} before leaving the line.`,
		`Contact with the ${user}.`,
		`Contact with ${user}`,
	]),
	...["Car", "Trailer", "Mirror", "Drawbar"].flatMap((part) =>
		[
			...["kerb", "street end", "back wall", "end fence", "gate"],
			...["farm fence", "garage wall", "driveway fence"],
		].map((obstacle) => `${part} at ${obstacle}`),
	),
	...["Car", "Trailer"].flatMap((part) => [
		`${part} at the cone`,
		`${part} at the yard edge`,
	]),
]);

test("every title of the coach has a reason in plain words", () => {
	for (const [titles, group] of [
		[roadTitles, roads],
		[streetTitles, others],
	] as const)
		for (const title of titles)
			for (const course of group) {
				const reason = reasonFor(course, title);
				assert.ok(reason, `"${title}" has no reason in ${course}`);
				assert.match(reason.why, /^[A-Z80].*[.?!]$/, title);
				if (reason.scene) assert.ok(scenes.includes(reason.scene), title);
			}
	assert.equal(reasonFor("corner", "Something new"), undefined);
	assert.equal(reasonFor("corner", "constructor"), undefined);
	// Counters and warnings in front of a title do not change its reason.
	assert.deepEqual(
		reasonFor("corner", "Risk · Trailer at the kerb"),
		reasonFor("corner", "Trailer at the kerb"),
	);
});

// Drive with random mistakes, but the same ones every time. Every other driver
// follows the coach as well as they can.
function wander(s: Session, seed: number, seconds: number) {
	let state = seed;
	const random = () => {
		state = (state * 48271) % 2147483647;
		return state / 2147483647;
	};
	const pick = <T>(...list: T[]) => list[Math.floor(random() * list.length)];
	const obedient = seed % 2 === 0;
	const shown = new Set<string>();
	const command: Command = { pedal: 0, brake: false, slow: false, turn: 0 };
	for (let i = 0; i * dt < seconds && !s.outcome; i++) {
		if (i % 45 === 0) {
			const ahead = s.travelDirection;
			command.pedal = obedient ? ahead : pick(ahead, ahead, ahead, 0, -ahead);
			command.brake = !obedient && random() < 0.12;
			command.slow = obedient || random() < 0.5;
			command.turn = pick(-1, 0, 1);
			s.look = pick(0, -Math.PI / 2, Math.PI / 2);
			if (random() < 0.1) s.toggleIndicator(pick(-1, 1));
			if (s.contact && random() < 0.3) s.rewind();
		}
		if (i % 6 === 0) {
			const { title, aim } = coaching(s);
			shown.add(title);
			if (obedient) {
				command.brake = /^(Stop|Brake|Check)/.test(title);
				command.turn = Math.sign(Math.round(((aim ?? 0) - s.steer) / rad));
			}
		}
		if (i % 24 === 0) shown.add(forecast(s)?.title ?? s.contact);
		s.tick(command);
	}
	shown.delete("");
	return shown.add(coaching(s).title);
}

test("nothing the coach says on a clumsy drive is missing from that list", () => {
	const places = Object.keys(sites) as ChallengePlan["site"][];
	const street = new Set<string>();
	const road = new Set<string>();
	for (const seed of [1, 2, 3, 4]) {
		for (const course of others) {
			if (course === "prepare") continue; // its titles are on the checklist
			const s = new Session(course, standard, "tight", false, "mixed");
			for (const title of wander(s, seed, 40)) street.add(title);
		}
		const site = places[seed];
		const crossing = seed % 2 ? "pedestrian" : "none";
		const plan = { site, width: 8.5, radius: 8.5, seed, crossing } as const;
		const s = new Session("corner", standard, "tight", false, "off", plan);
		for (const title of wander(s, seed, 40)) street.add(title);
	}
	for (const [i, course] of roads.entries()) {
		const s = new Session(course, standard, "clear", false, "traffic");
		for (const title of wander(s, i + 1, 20)) road.add(title);
	}
	for (const title of street)
		assert.ok(streetTitles.has(title.replace("Risk · ", "")), title);
	for (const title of road) assert.ok(roadTitles.has(title), title);
	assert.ok(street.size >= 35, `only ${street.size} titles seen`);
	assert.ok(road.size >= 6, `only ${road.size} titles seen on the road`);
});

// ------------------------------------------------------------ The lessons ---

test("every exercise has a short, complete lesson", () => {
	assert.deepEqual(Object.keys(lessons).sort(), allCourses.toSorted());
	for (const course of allCourses) {
		const lesson = lessons[course];
		const { goal, picture, steps, why, remember, mistake, check } = lesson;
		assert.equal(steps.length, 4, course);
		assert.ok(remember.length <= 62, `${course}: too long to remember`);
		// A step carries the sign of the coach, or all of them have numbers.
		const signs = steps.filter(({ sign }) => sign).length;
		assert.ok(signs === 0 || signs === steps.length, course);
		assert.equal(check.answers.length, 3, course);
		assert.equal(check.answers.filter(({ right }) => right).length, 1, course);
		assert.match(check.question, /\?$/, course);
		assert.ok(scenes.includes(lesson.how), course);
		assert.ok(!lesson.because || scenes.includes(lesson.because), course);
		const texts = [
			...[goal, picture.title, picture.text, why, remember],
			...Object.values(mistake),
			...steps.flatMap(({ act, look }) => [act, look]),
			...check.answers.flatMap(({ text, because }) => [text, because]),
			check.question,
		];
		for (const text of texts) {
			assert.ok(text, course);
			// The texts go into the page as they are.
			assert.doesNotMatch(text, /[<>&"]/, text);
			assert.doesNotMatch(text, /\d (?:c?m|km\/h|kg)\b/, `unit alone: ${text}`);
			for (const sentence of text.split(/(?<=[.?!])\s/))
				assert.ok(sentence.split(/\s/).length <= 22, `too long: ${sentence}`);
		}
		const words = [why, picture.text].join(" ").split(/\s/).length;
		assert.ok(words <= 95, `${course}: ${words} words`);
	}
});

test("the right answer is not always in the same place", () => {
	const places = allCourses.map((course) =>
		lessons[course].check.answers.findIndex(({ right }) => right),
	);
	for (const place of [0, 1, 2])
		assert.ok(
			places.filter((other) => other === place).length >= 3,
			`${place}`,
		);
});

test("the five L's follow the checklist for coupling", () => {
	const procedure = new Procedure(true);
	const work = [
		...["Release trailer parking brake", "Engage coupling"],
		...fiveLs.flatMap(({ tasks }) => tasks),
		"Inspect trailer brakes",
	];
	assert.deepEqual(procedure.stages.flat(), work);
	for (const task of work) assert.ok(procedure.choose(task), task);
	assert.ok(procedure.complete);
	const line = fiveLs.map(({ word }) => word.toLowerCase()).join(", ");
	assert.equal(lessons.couple.remember.toLowerCase(), `${line}.`);
});

// ------------------------------------- What the lessons say about physics ---

const profiles = Object.entries(trailerProfiles).map(
	([type, { d }]) => [type as TrailerType, d] as const,
);
const straight: Rig = { x: 0, z: 0, yaw: 0, trailer: 0 };
const degreesOf = (p: Rig) => Math.abs(angle(p.trailer - p.yaw)) / rad;
const bent = (degrees: number): Rig => ({
	...straight,
	trailer: degrees * rad,
});

test("in reverse the tail follows the hand at the bottom of the wheel", () => {
	for (const [type, d] of profiles)
		for (const side of [-1, 1]) {
			// Steering right moves the hand at the bottom to the left.
			const p = advance(straight, side * 8 * rad, -2, d);
			const tail = axle(p, d);
			assert.equal(Math.sign(tail.x), -side, type);
			assert.equal(Math.sign(angle(p.trailer - p.yaw)), side, type);
		}
});

test("a third of a turn starts the bend that the first exercise wants", () => {
	const steer = (360 / 3 / 15) * rad;
	let p = straight;
	let metres = 0;
	while (degreesOf(p) < 9 && metres < 10) {
		p = advance(p, steer, -0.05, standard);
		metres += 0.05;
	}
	assert.ok(metres > 1 && metres < 4, `${metres} m`);
});

test("two metres forward halve the bend, and two metres back double it", () => {
	for (const [type, d] of profiles) {
		const forward = degreesOf(advance(bent(20), 0, 2, d)) / 20;
		const back = degreesOf(advance(bent(5), 0, -2, d)) / 5;
		assert.ok(forward > 0.4 && forward < 0.65, `${type}: ${forward}`);
		assert.ok(back > 1.55 && back < 2.3, `${type}: ${back}`);
	}
	// The question after the second exercise.
	const left = degreesOf(advance(bent(20), 0, 2, standard));
	assert.ok(Math.abs(left - 10) < 1, `${left}°`);
});

test("past a certain bend no steering helps, only pulling forward", () => {
	const reverse = (degrees: number) =>
		degreesOf(advance(bent(degrees), -lock, -0.5, standard));
	assert.ok(reverse(30) < 30, "full steering still catches a bend of 30°");
	assert.ok(reverse(70) > 70, "nothing catches a bend of 70°");
	assert.ok(degreesOf(advance(bent(70), 0, 0.5, standard)) < 70);
});

test("in a forward turn the trailer cuts in, and a longer one more", () => {
	// Lateral offset between the two tracks in a steady right-hand circle.
	const cut = (d: typeof standard) => {
		let p = straight;
		for (let i = 0; i < 4000; i++) p = advance(p, 20 * rad, 0.02, d);
		const radius = d.wheelbase / Math.tan(20 * rad);
		const centre = {
			x: p.x + radius * Math.cos(p.yaw),
			z: p.z + radius * Math.sin(p.yaw),
		};
		const a = axle(p, d);
		return radius - Math.hypot(a.x - centre.x, a.z - centre.z);
	};
	const short = cut(standard);
	const long = cut({ ...standard, drawbar: standard.drawbar + 1 });
	assert.ok(short > 0.3 && long > short + 0.2, `${short} and ${long}`);
});

test("the numbers for the road are right", () => {
	const perSecond = (kmh: number) => kmh / 3.6;
	assert.equal(Math.round(perSecond(80)), 22);
	assert.equal(Math.round(perSecond(50)), 14);
	assert.equal(Math.round(perSecond(100)), 28);
	assert.equal(Math.round(perSecond(80) * 5), 111); // "about 110 m"
	assert.ok(Math.abs((80 / 50) ** 2 - 2.5) < 0.1);
	const sideways = perSecond(80) * Math.sin(2 * rad);
	assert.ok(sideways > 0.74 && sideways < 0.8, "almost 80 cm");
	// The left of three motorway lanes is closed to rigs longer than 7 m.
	for (const [type, d] of profiles)
		for (const car of Object.keys(cars) as (keyof typeof cars)[]) {
			const rig = { ...d, ...carDimensions(car) };
			const { carFront, boxBack } = body(rig);
			const length = carFront + rig.overhang + rig.drawbar + boxBack;
			assert.ok(length > 7, `${car} with ${type}: ${length} m`);
		}
});

// ----------------------------------------------------- The moving pictures ---

// A stand-in for the drawing surface that writes down every call.
function paint(id: Scene, seconds: number) {
	const log: unknown[] = [];
	const state: Record<string, unknown> = {
		measureText: (text: string) => ({ width: text.length * 7.6 }),
	};
	const surface = new Proxy(state, {
		get: (own, key: string) =>
			own[key] ??
			((...values: unknown[]) => {
				log.push(key, ...values);
			}),
		set: (own, key: string, value) => {
			own[key] = value;
			log.push(key, value);
			return true;
		},
	});
	const canvas = { clientWidth: 360, getContext: () => surface };
	diagram(canvas as unknown as HTMLCanvasElement, id, seconds, false);
	return log;
}

test("the pictures depend on nothing but the time, and they repeat", () => {
	for (const id of scenes) {
		const { length, moment, about } = scene(id);
		assert.ok(length >= 4 && length <= 20, `${id}: ${length} s`);
		assert.ok(moment >= 0 && moment < length, id);
		assert.doesNotMatch(about, /[<>&"]/, id);
		assert.match(about, /\.$/, id);
		for (let part = 0; part < 1; part += 0.05) {
			const seconds = part * length;
			const picture = paint(id, seconds);
			assert.ok(picture.length > 40, `${id} is empty at ${seconds} s`);
			for (const value of picture)
				if (typeof value === "number")
					assert.ok(Number.isFinite(value), `${id} at ${seconds} s`);
		}
		assert.deepEqual(paint(id, moment), paint(id, moment), id);
	}
	assert.ok(frame.width / frame.height === 1.5);
});

test("the picture beside the steps shows each step in turn", () => {
	for (const course of allCourses) {
		const { how, steps } = lessons[course];
		const { length, steps: starts } = scene(how);
		assert.ok(starts, `${course}: ${how} has no steps`);
		assert.equal(starts.length, steps.length, course);
		assert.equal(starts[0], 0, course);
		const order = [];
		for (let t = 0; t < length; t += 0.05) order.push(stepAt(how, t));
		assert.deepEqual(order, order.toSorted(), course);
		assert.deepEqual([...new Set(order)], [0, 1, 2, 3], course);
		assert.equal(stepAt(how, length + 0.01), 0, `${course} starts again`);
	}
});

// ------------------------------------------------------------ On the page ---

test("the window for a reason holds the reason, its picture and its hook", async () => {
	registerHooks({
		load: (url, context, next) =>
			url.endsWith(".css")
				? { format: "module", source: "", shortCircuit: true }
				: next(url, context),
	});
	const { explain } = await import("../src/briefing.ts");
	const known = explain("corner", "Too much bend");
	const { why, hook, scene: id } = reasonFor("corner", "Too much bend") ?? {};
	assert.ok(why && known.includes(why));
	assert.ok(hook && known.includes(hook));
	assert.ok(id && known.includes(`data-scene="${id}"`));
	assert.match(known, /<canvas[^>]+aria-label="[^"]+"/);
	// A title without a reason of its own still gets the lesson.
	const unknown = explain("corner", "<b>Something new</b>");
	assert.ok(unknown.includes(lessons.corner.why));
	assert.ok(!unknown.includes("Something new"));
});
