import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { cars } from "../src/cars.ts";
import { sites } from "../src/challenge.ts";
import { clearance } from "../src/clearance.ts";
import { type Course, courses } from "../src/course.ts";
import { archive } from "../src/history.ts";
import { learningPath } from "../src/learning-path.ts";
import {
	type LogbookActions,
	openLogbook,
	rewardPanel,
} from "../src/logbook.ts";
import { on } from "../src/page.ts";
import { type TrailerType, trailerProfiles } from "../src/profile.ts";
import {
	award,
	type BadgeId,
	badges,
	dailyChallenge,
	dailyRig,
	dayOf,
	emptyProgress,
	judge,
	levelAt,
	mastery,
	misunderstand,
	nextUp,
	type Progress,
	type RunResult,
	recordAnswer,
	restoreProgress,
	runOf,
	siteNames,
	storedProgress,
	streakOn,
	understand,
} from "../src/progress.ts";
import { Recording } from "../src/recording.ts";
import { standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";

const day = "2026-12-21";
const drive = (extra: Partial<RunResult> = {}): RunResult => ({
	course: "corner",
	assessed: false,
	failed: false,
	contacts: 0,
	corrections: 0,
	errors: 0,
	overshoots: 0,
	minClearance: 0.4,
	kerb: 0.5,
	car: "estate",
	trailer: "box",
	weather: "clear",
	...extra,
});
type Attempt = Partial<RunResult> & { on?: string };
// Drive one attempt after the other. The last reward counts.
function play(...attempts: Attempt[]) {
	let progress = emptyProgress();
	let reward = award(progress, drive(), day).reward;
	for (const { on = day, ...extra } of attempts)
		({ progress, reward } = award(progress, drive(extra), on));
	return { progress, reward };
}
// The day after `from`, or the one that many days later.
const later = (days: number, from = day) =>
	new Date(Date.parse(from) + days * 864e5).toISOString().slice(0, 10);

// --------------------------------------------------------- Stars and points ---

test("stars go to finished, clean and mastered drives", () => {
	const cases: [Attempt, number][] = [
		[{ failed: true, contacts: 1 }, 0],
		[{ failed: true, assessed: true }, 0],
		[{ contacts: 1 }, 1],
		[{ corrections: 2 }, 1],
		[{ corrections: 1 }, 2],
		[{ corrections: 1, assessed: true }, 3],
		[{ contacts: 1, assessed: true }, 1],
		[{ understood: true }, 3],
		[{ understood: true, corrections: 3 }, 1],
		[{ course: "couple", errors: 1 }, 1],
		[{ course: "couple" }, 2],
		[{ course: "country", errors: 1 }, 2],
		[{ course: "country", errors: 2 }, 1],
		[{ course: "tour", errors: 2 }, 2],
		[{ course: "motorway", errors: 0, assessed: true }, 3],
		[{ site: "garage", assessed: true }, 3],
		// With the mark the simulator has steered along. Only the plain corner
		// can be driven without it, because there it fades.
		[{ marked: true }, 1],
		[{ marked: true, understood: true }, 1],
		[{ marked: true, site: "farm" }, 2],
		[{ marked: true, course: "straight" }, 2],
		[{ errors: 1 }, 1], // did not look round
	];
	for (const [attempt, stars] of cases) {
		const { reward, progress } = play(attempt);
		const name = JSON.stringify(attempt);
		assert.equal(reward.stars, stars, name);
		assert.equal(reward.criteria.length, 3);
		// Stars build on each other, so there is never a gap.
		const met = reward.criteria.map((criterion) => criterion.met);
		assert.deepEqual(met, met.toSorted().reverse(), name);
		const exercise = attempt.site ?? attempt.course ?? "corner";
		assert.equal(mastery(exercise, progress).stars, stars, name);
		assert.equal(reward.points > 0, stars > 0, name);
	}
});

test("a better drive earns points, the same drive again earns none", () => {
	const first = play({ corrections: 2 });
	const again = play(
		{ corrections: 2 },
		{ corrections: 3 },
		{ corrections: 2 },
	);
	assert.equal(again.progress.points, first.progress.points);
	assert.equal(again.reward.points, 0);
	const better = play({ corrections: 2 }, { corrections: 1 });
	assert.ok(better.reward.points > 0 && better.reward.best);
	assert.ok(!again.reward.best);
	// A worse day takes nothing away.
	const worse = play({ assessed: true }, { contacts: 2, on: later(1) });
	assert.equal(mastery("corner", worse.progress).stars, 3);
	assert.ok(worse.progress.points > play({ assessed: true }).progress.points);
	// Practising ten times in a day is worth no more than doing it well once.
	const grind = play(...Array.from({ length: 10 }, () => ({ assessed: true })));
	assert.equal(grind.progress.points, play({ assessed: true }).progress.points);
});

test("the right answer completes a clean guided drive", () => {
	const { progress, reward } = play({ corrections: 1 });
	assert.ok(reward.question && reward.stars === 2);
	const known = understand(progress, "corner", reward, day);
	assert.equal(known.reward.stars, 3);
	assert.ok(known.reward.points > 0 && !known.reward.question);
	assert.equal(known.reward.total, known.progress.points);
	assert.equal(mastery("corner", known.progress).stars, 3);
	assert.equal(play({ understood: true }).reward.question, false);
	// Answering twice is worth nothing more.
	const twice = understand(known.progress, "corner", known.reward, day);
	assert.equal(twice.progress.points, known.progress.points);
	// Knowing the reason does not make up for contacts.
	const rough = play({ contacts: 1 });
	const answer = understand(rough.progress, "corner", rough.reward, day);
	assert.equal(answer.reward.stars, 1);
	assert.equal(mastery("corner", answer.progress).stars, 1);
	// The harder places build on the same reason.
	const farm = play({ site: "farm" });
	const both = understand(farm.progress, "corner", farm.reward, day);
	assert.equal(mastery("farm", both.progress).stars, 3);
	assert.equal(play({ failed: true }).reward.question, false);
});

test("a wrong answer brings the question back on another day, not at once", () => {
	const { progress } = play({});
	const wrong = misunderstand(progress, "corner", day);
	assert.equal(wrong.points, progress.points);
	assert.deepEqual(restoreProgress(JSON.parse(JSON.stringify(wrong))), wrong);
	assert.equal(award(wrong, drive(), day).reward.question, false);
	// Only this one question waits.
	const other = award(wrong, drive({ course: "straight" }), day);
	assert.equal(other.reward.question, true);
	assert.equal(award(wrong, drive(), "2026-12-22").reward.question, true);
});

test("a turn without a signal costs the second star of Right turn", () => {
	const forward = { course: "forward" } as const;
	assert.equal(play({ ...forward, errors: 1 }).reward.stars, 1);
	assert.equal(play(forward).reward.stars, 2);
});

test("levels rise with the points and never hide an exercise", () => {
	assert.equal(levelAt(0).number, 1);
	let last = 0;
	for (let points = 0; points <= 4000; points += 10) {
		const { number, from, next } = levelAt(points);
		assert.ok(number >= last && from <= points);
		assert.ok(next === undefined || next > points);
		last = number;
	}
	assert.equal(last, 6);
	// Good driving in every exercise is enough for the highest level.
	let progress = emptyProgress();
	const ups: number[] = [];
	for (const [i, exercise] of [...learningPath, ...siteNames].entries()) {
		const site = siteNames.find((name) => name === exercise);
		const course = site ? "corner" : (exercise as Course);
		const run = drive({ course, site, assessed: true, understood: true });
		const result = award(progress, run, later(Math.floor(i / 4)));
		progress = result.progress;
		if (result.reward.levelUp) ups.push(result.reward.level.number);
	}
	assert.deepEqual(ups, [2, 3, 4, 5, 6]);
});

test("practice days in a row survive one missed day", () => {
	const row = (...days: number[]) =>
		play(...days.map((days) => ({ on: later(days) }))).progress.days;
	assert.equal(row(0, 0, 0).streak, 1);
	assert.equal(row(0, 1, 2).streak, 3);
	assert.equal(row(0, 2, 4).streak, 3);
	assert.deepEqual(row(0, 1, 2, 5), { last: later(5), streak: 1, longest: 3 });
	// A clock that was set back breaks nothing.
	assert.equal(row(3, 0).streak, 1);
	assert.equal(streakOn(row(0, 1), later(3)), 2);
	assert.equal(streakOn(row(0, 1), later(4)), 0);
	assert.equal(dayOf(new Date(2027, 0, 5, 23, 59)), "2027-01-05");
	// The change to summer time makes a day one hour shorter.
	const spring = ["2027-03-27", "2027-03-28", "2027-03-29"];
	assert.equal(play(...spring.map((on) => ({ on }))).progress.days.streak, 3);
});

test("the next exercise is the first open one, then the weakest", () => {
	assert.equal(nextUp(learningPath, emptyProgress()), learningPath[0]);
	const [first, second, ...rest] = learningPath;
	assert.equal(nextUp(learningPath, play({ course: first }).progress), second);
	const every = [first, second, ...rest].map(
		(course): Attempt => ({ course, assessed: course !== "drive" }),
	);
	assert.equal(nextUp(learningPath, play(...every).progress), "drive");
	assert.equal(play({ failed: true }).reward.next, undefined);
	assert.equal(play({ course: first }).reward.next, second);
});

test("the best try is told in one exact fact", () => {
	const best = (...attempts: Attempt[]) =>
		mastery(
			attempts[0].site ?? attempts[0].course ?? "corner",
			play(...attempts).progress,
		).best;
	assert.equal(best({}), "0.50\u00a0m from the kerb, no corrections");
	assert.equal(
		best({ corrections: 1 }),
		"0.50\u00a0m from the kerb, 1 correction",
	);
	assert.equal(
		best({ site: "farm", kerb: undefined }),
		"Closest gap 0.40\u00a0m, no corrections",
	);
	assert.equal(
		best({ course: "drive", kerb: undefined }),
		"Closest gap 0.40\u00a0m",
	);
	assert.equal(best({ course: "couple" }), "Every step right the first time");
	assert.equal(best({ course: "couple", errors: 2 }), "2 wrong steps");
	assert.equal(best({ course: "point" }), "Steady hands on the wheel");
	for (const [overshoots, often] of ["once", "twice", "3 times"].entries())
		assert.equal(
			best({ course: "recover", overshoots: overshoots + 1 }),
			`Wheel turned too far ${often}`,
		);
	const road = { course: "country", smoothness: 0.964, errors: 1 } as const;
	assert.equal(best(road), "Coffee 96% full, 1 remark");
	// A later, worse try does not replace it.
	assert.equal(
		best({ kerb: 0.31 }, { kerb: 0.9, contacts: 1 }),
		best({ kerb: 0.31 }),
	);
	assert.equal(mastery("corner", emptyProgress()).best, undefined);
});

// ---------------------------------------------------------------- Badges ---

test("every badge can be earned, and only once", () => {
	const ways: Record<BadgeId, Attempt[]> = {
		firstReverse: [{ course: "straight" }],
		coupled: [{ course: "couple" }],
		oneTake: [{}],
		secondLook: [{ corrections: 2 }],
		byEye: [{ assessed: true }],
		blindSide: [{ site: "blind" }],
		everyPlace: siteNames.map((site) => ({ site })),
		everyTrailer: (Object.keys(trailerProfiles) as TrailerType[]).map(
			(trailer) => ({ trailer }),
		),
		night: [{ weather: "night" }],
		rain: [{ weather: "rain" }],
		sway: [{ course: "motorway", swayed: true, errors: 1 }],
		coffee: [{ course: "tour", smoothness: 0.95 }],
		quietDrive: [{ course: "country" }],
		knowsWhy: learningPath
			.slice(0, 6)
			.map((course) => ({ course, understood: true })),
		regular: [0, 2, 4].map((days) => ({ on: later(days) })),
		daily: [asked(day)],
		fullCircle: learningPath.map((course) => ({ course })),
	};
	assert.deepEqual(badges.map(({ id }) => id).sort(), Object.keys(ways).sort());
	for (const { id } of badges) {
		const { progress, reward } = play(...ways[id]);
		assert.ok(progress.badges[id], id);
		assert.ok(
			reward.badges.some((badge) => badge.id === id),
			`${id} comes with the last of these drives`,
		);
		const before = play(...ways[id].slice(0, -1)).progress;
		assert.ok(!before.badges[id], `${id} is not given away`);
		const after = play(...ways[id], ways[id][ways[id].length - 1]);
		assert.ok(!after.reward.badges.some((badge) => badge.id === id), id);
		// No badge for a failed drive or one with a contact.
		if (["regular", "knowsWhy", "everyPlace", "fullCircle"].includes(id))
			continue;
		const rough = ways[id].map((way) => ({ ...way, contacts: 1 }));
		assert.ok(!play(...rough).progress.badges[id], `${id} with a contact`);
	}
});

// ------------------------------------------------- The challenge of the day ---

// A drive that fulfils the challenge of that day.
function asked(on: string): Attempt {
	const { plan, car, trailer, weather, goal } = dailyChallenge(on);
	const attempt = { site: plan.site, seed: plan.seed, car, trailer, weather };
	for (const assessed of [false, true])
		for (const corrections of [0, 1]) {
			const extra = { ...attempt, assessed, corrections, on };
			if (goal.met(drive(extra))) return extra;
		}
	assert.fail(`${on}: ${goal.text} cannot be met`);
}

test("the challenge of the day is the same for everyone and can be met", () => {
	const seen = { sites: new Set(), trailers: new Set(), cars: new Set() };
	const mixes = new Map<string, number>();
	for (let i = 0; i < 160; i++) {
		const on = later(i);
		const daily = dailyChallenge(on);
		const { plan, car, trailer, weather, goal } = daily;
		assert.deepEqual({ ...dailyChallenge(on) }, daily);
		const d = dailyRig(daily);
		assert.ok(cars[car].towLimit >= trailerProfiles[trailer].d.mass, on);
		// Air is measured to people as well, and they come as close as they like.
		if (goal.text.includes("air")) assert.equal(plan.crossing, "none", on);
		seen.sites.add(plan.site);
		seen.trailers.add(trailer);
		seen.cars.add(car);
		// The same mix does not come back within a month.
		const mix = [plan.site, trailer, car, weather, goal.text].join();
		assert.ok(i - (mixes.get(mix) ?? -Infinity) > 31, `${on} repeats ${mix}`);
		mixes.set(mix, i);
		// Following the example reaches the target without a contact.
		const s = new Session("corner", d, "clear", false, "off", plan);
		const { path } = s.route;
		let air = Infinity;
		for (let j = 0; j < path.length; j += 25) {
			assert.equal(s.contactAt(path[j]), "", `${on} at ${j}`);
			s.pose = path[j];
			air = Math.min(air, clearance(s).distance ?? Infinity);
		}
		s.pose = path[path.length - 1];
		assert.ok(s.result.done, on);
		const example = { ...asked(on), minClearance: air };
		assert.ok(goal.met(drive(example)), `${on}: ${goal.text} ${air} m`);
	}
	assert.equal(seen.sites.size, siteNames.length);
	assert.equal(seen.trailers.size, Object.keys(trailerProfiles).length);
	assert.equal(seen.cars.size, Object.keys(cars).length);
});

test("only the challenge itself completes the day", () => {
	const wanted = asked(day);
	const { reward, progress } = play(wanted);
	assert.ok(reward.daily && progress.today.daily);
	assert.equal(play(wanted, wanted).reward.daily, false);
	assert.equal(play({ ...wanted, seed: 7 }).reward.daily, false);
	assert.equal(play({ ...wanted, contacts: 1 }).reward.daily, false);
	assert.equal(play({ ...wanted, on: later(1) }).reward.daily, false);
	// The next day brings a new one.
	assert.ok(play(wanted, asked(later(1))).reward.daily);
});

// ------------------------------------------------------- Stored progress ---

const rich = () => {
	const { progress, reward } = play(
		...learningPath.map((course) => ({ course, smoothness: 0.9 })),
		{ site: "garage", on: later(1) },
	);
	return understand(progress, "corner", reward, later(1)).progress;
};

test("stored progress survives a reload, damaged data does not get in", () => {
	const progress = rich();
	assert.deepEqual(
		restoreProgress(JSON.parse(JSON.stringify(progress))),
		progress,
	);
	const nothing = emptyProgress();
	for (const data of [null, undefined, 7, "x", [], [progress], true])
		assert.deepEqual(restoreProgress(data), nothing);
	const evil = '<img src=x onerror="alert(1)">';
	const damaged = JSON.parse(`{
		"points": -5, "understood": ["corner", "corner", ${JSON.stringify(evil)}, 4],
		"badges": { "night": ${JSON.stringify(evil)}, "rain": "2026-02-03", "unknown": "2026-02-03" },
		"trailers": { "0": "box" },
		"done": {
			"__proto__": { "stars": 3 }, "constructor": { "stars": 3 },
			"corner": { "stars": 9 }, "straight": { "stars": 2.5 }, "point": { "stars": "3" },
			"drive": { "stars": 2, "last": ${JSON.stringify(evil)},
				"best": { "contacts": ${JSON.stringify(evil)}, "gap": "1", "kerb": -1, "coffee": 40 } }
		},
		"days": { "last": "2026-99-99", "streak": 1e9, "longest": -1 },
		"today": { "day": 5, "stars": { "corner": 7 }, "daily": "yes" }
	}`);
	const saved = restoreProgress(damaged);
	assert.deepEqual(saved, {
		...nothing,
		understood: ["corner"],
		badges: { rain: "2026-02-03" },
		done: {
			drive: {
				stars: 2,
				last: "",
				best: {
					...{ contacts: 0, corrections: 0, errors: 0, overshoots: 0 },
					...{ gap: null, kerb: null, coffee: null },
				},
			},
		},
	} satisfies Progress);
	// Driving on from there works.
	const { reward } = award(saved, drive({ course: "drive" }), day);
	assert.equal(reward.stars, 2);
	assert.ok(Number.isSafeInteger(reward.total));
});

test("a finished attempt becomes a result", () => {
	const record = new Recording();
	const s = new Session("corner", standard);
	s.pose = s.route.path[s.route.path.length - 1];
	const parked = runOf(s, record, "fog");
	assert.equal(parked.weather, "fog");
	assert.ok(parked.kerb !== undefined && parked.kerb < 1);
	assert.equal(parked.site, undefined);
	// A gauge in Solo helps, so the drive counts like a guided one.
	const eased = new Session("corner", standard, "clear", true);
	assert.ok(runOf(eased, record, "clear").assessed);
	eased.gauged = eased.marked = true;
	const { assessed: alone, marked } = runOf(eased, record, "clear");
	assert.deepEqual([alone, marked], [false, true]);
	const { plan } = dailyChallenge(day);
	const place = new Session("corner", standard, "clear", true, "off", plan);
	const { site, seed, kerb, assessed } = runOf(place, record, "clear");
	assert.deepEqual([site, seed, kerb], [plan.site, plan.seed, undefined]);
	assert.ok(assessed);
	const couple = new Session("couple", standard);
	couple.procedureErrors = 2;
	assert.equal(runOf(couple, record, "clear").errors, 2);
	const road = new Session("country", standard);
	assert.ok(road.road);
	road.road.remarks.push({ title: "The trailer swayed", s: 0, time: 0 });
	road.road.remarks.push({ title: "Too fast", s: 0, time: 0 });
	const trip = runOf(road, record, "night");
	assert.deepEqual([trip.errors, trip.swayed, trip.kerb], [2, true, undefined]);
	assert.equal(trip.smoothness, road.road.cup.level);
});

// ----------------------------------------------------------- On the page ---

function substitute(t: TestContext, key: string, value: unknown) {
	const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
	Object.defineProperty(globalThis, key, { configurable: true, value });
	t.after(() => {
		if (descriptor) Object.defineProperty(globalThis, key, descriptor);
		else Reflect.deleteProperty(globalThis, key);
	});
}
const noGaps = /undefined|NaN|null|\[object/;

test("the panel after a drive names every star, the points and the news", () => {
	const drives: Attempt[][] = [
		[{ failed: true, contacts: 1 }],
		[{ corrections: 2 }],
		[{ corrections: 2 }, { corrections: 3 }],
		[...learningPath.map((course) => ({ course })), { assessed: true }],
	];
	for (const attempts of drives) {
		const { reward } = play(...attempts);
		const html = rewardPanel(reward);
		assert.doesNotMatch(html, noGaps);
		for (const { label } of reward.criteria) assert.ok(html.includes(label));
		for (const { title } of reward.badges) assert.ok(html.includes(title));
		assert.equal(html.match(/data-met="true"/g)?.length ?? 0, reward.stars);
		assert.equal(html.includes("+"), reward.points > 0);
	}
	const { reward } = play({}, { course: "straight" });
	assert.ok(reward.levelUp && rewardPanel(reward).includes("New level"));

	// A star arrives once, not again each time the window opens.
	const arriving = (seen?: typeof reward) =>
		rewardPanel(reward, seen).match(/data-new="true"/g)?.length ?? 0;
	assert.equal(arriving(), reward.stars);
	assert.equal(arriving(reward), 0);
	const { reward: before } = play({ failed: true });
	assert.equal(arriving(before), reward.stars - before.stars);
});

test("the logbook shows all exercises, keeps the drives and asks before a reset", (t) => {
	const values = new Map<string, string>();
	substitute(t, "localStorage", {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => values.set(key, value),
	});
	// Just enough of a page to press the buttons of a window.
	type Part = { onclick?: () => void; querySelectorAll(): Part[] };
	let parts = new Map<string, Part>();
	substitute(t, "document", {
		getElementById: (id: string) => {
			if (!parts.has(id)) parts.set(id, { querySelectorAll: () => [] });
			return parts.get(id);
		},
	});
	const press = (id: string) => parts.get(id)?.onclick?.();
	let page = { title: "", html: "" };
	const started: unknown[] = [];
	const trail: (() => void)[] = [];
	const windows = {
		popup(title: string, html: string) {
			page = { title, html };
			parts = new Map();
		},
		lead(id: string, open: () => void, back: () => void) {
			on(id, () => {
				trail.push(back);
				open();
			});
		},
		dismiss() {
			const back = trail.pop();
			if (back) back();
			else started.push("left");
		},
	};
	const actions: LogbookActions = {
		drives: "<p>Two drives</p>",
		begin: (course) => started.push(course),
		show: (exercise) => started.push(exercise),
		challenge: (daily) => started.push(daily),
	};
	values.set("rangierplatz.progress", JSON.stringify(rich()));
	openLogbook(windows, actions);
	assert.equal(page.title, "Logbook");
	assert.doesNotMatch(page.html, noGaps);
	for (const { title } of [...Object.values(courses), ...Object.values(sites)])
		assert.ok(page.html.includes(title), title);
	for (const { title } of badges) assert.ok(page.html.includes(title), title);
	assert.ok(page.html.includes(actions.drives));
	assert.match(page.html, /nothing about a driving test/);
	press("startDaily");
	press("leaveLogbook");
	assert.equal(started.length, 2);
	press("show-corner");
	press("show-blind");
	assert.deepEqual(started.slice(2), ["corner", "blind"]);
	trail.length = 0;

	press("forget");
	assert.match(page.html, /recent drives stays/);
	press("keepAll");
	assert.equal(page.title, "Logbook");
	assert.ok(page.html.includes(actions.drives));
	assert.ok(storedProgress().points > 0);
	press("forget");
	press("wipe");
	assert.equal(page.title, "Logbook");
	assert.ok(page.html.includes(actions.drives));
	assert.deepEqual(storedProgress(), emptyProgress());
	// An empty book invites to the first exercise and has nothing to delete.
	assert.doesNotMatch(page.html, /No points|not finished|0 of|id="forget"/i);
	press("startFirst");
	assert.equal(started.at(-1), learningPath[0]);
	press("leaveLogbook");
	assert.equal(started.at(-1), "left");
});

test("a drive and an answer are kept, even when the storage is full", (t) => {
	const values = new Map<string, string>();
	let full = false;
	substitute(t, "localStorage", {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			if (full) throw new Error("QuotaExceededError");
			values.set(key, value);
		},
	});
	const finish = (course: Course) => {
		const s = new Session(course, standard);
		s.outcome = "Target reached";
		const reward = judge(s, new Recording(), "clear", day);
		assert.ok(reward);
		return reward;
	};
	const reward = finish("straight");
	assert.equal(reward.stars, 2);
	assert.equal(storedProgress().points, reward.total);
	const known = recordAnswer("straight", true, reward, day);
	assert.equal(known.stars, 3);
	assert.equal(mastery("straight").stars, 3);
	assert.equal(storedProgress().points, known.total);
	assert.ok(values.get("rangierplatz.progress")?.includes(String(known.total)));
	// The older state in the storage does not hide what came after it.
	full = true;
	const later = finish("recover");
	assert.ok(later.total > known.total);
	assert.equal(storedProgress().points, later.total);
	assert.equal(mastery("recover").stars, 2);
	full = false;
	const last = finish("forward");
	assert.ok(values.get("rangierplatz.progress")?.includes(String(last.total)));
	assert.equal(mastery("recover").stars, 2);
});

test("only a drive of one's own, from the start to the finish, counts", (t) => {
	const values = new Map<string, string>();
	substitute(t, "localStorage", {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => values.set(key, value),
	});
	const before = structuredClone(storedProgress());
	const finish = (prepare: (s: Session) => void) => {
		const s = new Session("corner", standard);
		prepare(s);
		s.outcome = "Parked";
		const record = new Recording();
		const kept = values.get("rangierplatz.history");
		archive(s, record.summary, "clear", "clear");
		return {
			reward: judge(s, record, "clear", day),
			archived: values.get("rangierplatz.history") !== kept,
		};
	};
	const nothing = { reward: undefined, archived: false };
	assert.deepEqual(
		finish((s) => s.demo(s.end)),
		nothing,
	);
	// A drill, or the learner took over the example
	assert.deepEqual(
		finish((s) => {
			s.demo(s.end - 40);
			s.takeOver();
		}),
		nothing,
	);
	assert.deepEqual(storedProgress(), before);
	// Nobody has moved yet when the example is taken over at its start.
	const own = finish((s) => {
		s.demo(0);
		s.takeOver();
	});
	assert.ok(own.reward && own.archived);
});
