import { type CarType, cars } from "./cars.ts";
import { type ChallengePlan, sites } from "./challenge.ts";
import { type Course, courses } from "./course.ts";
import { decimal, t, texts } from "./language.ts";
import { learningPath } from "./learning-path.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import { carDimensions, type TrailerType, trailerProfiles } from "./profile.ts";
import type { Recording } from "./recording.ts";
import type { Dimensions } from "./rig.ts";
import { isRoad } from "./road-drive.ts";
import type { Session } from "./session.ts";
import type { Weather } from "./weather.ts";
import { capital, counted } from "./words.ts";

// Stars, points and badges for good driving. Time spent earns nothing, a loss
// is never shown, and no exercise is ever locked. Everything down to the last
// section is pure: the progress so far and the day are passed in.

type Site = ChallengePlan["site"];
// Whatever can earn stars: the courses and the harder places.
export type Exercise = Course | Site;
type Stars = 0 | 1 | 2 | 3;

export interface RunResult {
	course: Course;
	site?: Site;
	seed?: number; // starting position in a harder place
	assessed: boolean;
	failed: boolean;
	contacts: number;
	corrections: number;
	errors: number; // wrong steps at the hitch, remarks on the open road
	overshoots: number;
	minClearance: number | null; // closest gap to anything, metres
	kerb?: number; // distance to the kerb after a reverse, metres
	car: CarType;
	trailer: TrailerType;
	weather: Weather;
	marked?: boolean; // the amber mark has shown how far to steer
	smoothness?: number; // share of the coffee that is left
	swayed?: boolean;
	understood?: boolean;
}
interface Criterion {
	label: string;
	met: boolean;
}
export interface Level {
	number: number;
	name: string;
	from: number;
	next?: number; // points for the next level
}
export interface Badge {
	id: BadgeId;
	title: string;
	icon: string;
	how: string; // how to earn it
	praise: string; // what it says about your driving
}
export interface Reward {
	stars: Stars;
	criteria: Criterion[];
	points: number;
	total: number;
	level: Level;
	levelUp: boolean;
	badges: Badge[]; // new ones
	best: boolean; // better than every earlier try
	streak: number; // practice days in a row
	daily: boolean; // completed the challenge of the day
	question: boolean; // the question about the reason is still open
	next?: Course; // where to go on after a finished run
}

// The figures of the best try of one exercise.
interface Try {
	contacts: number;
	corrections: number;
	errors: number;
	overshoots: number;
	gap: number | null; // metres
	kerb: number | null; // metres
	coffee: number | null;
}
interface Done {
	stars: 1 | 2 | 3;
	last: string; // day
	best: Try;
}
interface Days {
	last: string;
	streak: number;
	longest: number;
}
export interface Progress {
	points: number;
	done: Partial<Record<Exercise, Done>>;
	understood: Course[];
	badges: Partial<Record<BadgeId, string>>; // with the day
	trailers: TrailerType[]; // driven without a contact
	days: Days;
	today: {
		day: string;
		stars: Partial<Record<Exercise, Stars>>;
		daily: boolean;
		missed: Course[]; // whose question got a wrong answer
	};
}
export const emptyProgress = (): Progress => ({
	points: 0,
	done: {},
	understood: [],
	badges: {},
	trailers: [],
	days: { last: "", streak: 0, longest: 0 },
	today: { day: "", stars: {}, daily: false, missed: [] },
});

const names = <T extends string>(list: Record<T, unknown>) =>
	Object.keys(list) as T[];
export const siteNames = names(sites);
const exercises: readonly Exercise[] = [...names(courses), ...siteNames];
const courseOf = (exercise: Exercise): Course =>
	exercise in sites ? "corner" : (exercise as Course);
const withItem = <T>(list: readonly T[], item: T) =>
	list.includes(item) ? [...list] : [...list, item];

// ----------------------------------------------------------------- Stars ---

const hitchWork: readonly Course[] = ["prepare", "couple", "uncouple"];
const yard: readonly Course[] = ["point", "recover"];
// Remarks that a clean drive on the open road may still have.
const allowance: Partial<Record<Course, number>> = {
	country: 1,
	motorway: 1,
	tour: 2,
};
// In the plain left reverse the amber mark goes away as soon as it can.
const leftReverse = (run: RunResult) => run.course === "corner" && !run.site;
const untouched = (run: RunResult) => !run.failed && !run.contacts;

function cleanRule(run: RunResult) {
	const { course } = run;
	const remarks = allowance[course];
	if (remarks)
		return t`No contact, at most ${remarks === 1 ? "one remark" : "two remarks"}`;
	if (hitchWork.includes(course)) return t("Every step right the first time");
	if (course === "forward")
		return t("No contact, and a signal before the turn");
	if (leftReverse(run))
		return t(
			"No contact, a look round, at most one forward correction, and all that without the amber mark",
		);
	return t(
		course === "corner"
			? "No contact, at most one forward correction"
			: "No contact",
	);
}
// Three stars, each builds on the one before it.
function criteriaFor(run: RunResult, understood: boolean): Criterion[] {
	const finished = !run.failed;
	const clean =
		untouched(run) &&
		!(leftReverse(run) && run.marked) &&
		run.corrections <= 1 &&
		run.errors <= (allowance[run.course] ?? 0);
	return [
		{ label: t("Finished"), met: finished },
		{ label: cleanRule(run), met: clean },
		{
			label: t(
				"Clean in Solo, or clean with the right answer to “Do you know why?”",
			),
			met: clean && (run.assessed || understood),
		},
	];
}
const count = (criteria: Criterion[]) =>
	criteria.filter(({ met }) => met).length as Stars;

// Fewer mistakes first, then a calmer cup and more air around the rig. More
// than half a metre of air is no better than half a metre.
const quality = (t: Try) =>
	-100 * t.contacts -
	10 * (t.errors + t.corrections) -
	t.overshoots +
	(t.coffee ?? 0) / 2 +
	Math.min(t.gap ?? 0, 0.5);

// One short fact about the best try. It holds nothing but checked numbers and
// fixed words, so it may go into the page as it is.
function fact(exercise: Exercise, best: Try) {
	const course = courseOf(exercise);
	const parts: (string | false | 0)[] = [
		best.contacts && counted(best.contacts, "contact"),
	];
	if (isRoad(course))
		parts.push(
			best.coffee !== null && t`coffee ${Math.round(best.coffee * 100)}% full`,
			counted(best.errors, "remark"),
		);
	else if (hitchWork.includes(course))
		parts.push(
			best.errors
				? counted(best.errors, "wrong step")
				: t("every step right the first time"),
		);
	else if (yard.includes(course))
		parts.push(
			best.overshoots
				? t`wheel turned too far ${["once", "twice"][best.overshoots - 1] ?? t`${best.overshoots} times`}`
				: t("steady hands on the wheel"),
		);
	else
		parts.push(
			best.kerb !== null
				? t`${decimal(best.kerb, 2)}\u00a0m from the kerb`
				: !best.contacts &&
						best.gap !== null &&
						t`closest gap ${decimal(best.gap, 2)}\u00a0m`,
			course === "corner" && counted(best.corrections, "correction"),
		);
	const text = parts.filter(Boolean).join(", ");
	return text ? capital(text) : undefined;
}

interface Mastery {
	stars: Stars;
	best?: string;
}
export function mastery(
	exercise: Exercise,
	progress = storedProgress(),
): Mastery {
	const done = progress.done[exercise];
	if (!done) return { stars: 0 };
	// Whoever knows the reason has mastered what they drove clean in Guided.
	const knows = progress.understood.includes(courseOf(exercise));
	return {
		stars: done.stars === 2 && knows ? 3 : done.stars,
		best: fact(exercise, done.best),
	};
}

// The first exercise without a star. After that the one with the fewest, and
// among equals the one that was practised longest ago.
export function nextUp(
	path: readonly Course[] = learningPath,
	progress = storedProgress(),
): Course {
	const stars = (course: Course) => mastery(course, progress).stars;
	const last = (course: Course) => progress.done[course]?.last ?? "";
	return (
		path.find((course) => !stars(course)) ??
		path.toSorted(
			(a, b) => stars(a) - stars(b) || last(a).localeCompare(last(b)),
		)[0]
	);
}

// ---------------------------------------------------------------- Levels ---

const levels = texts([
	[0, "Fresh at the hitch"],
	[150, "Mirror reader"],
	[400, "Bend catcher"],
	[750, "Corner artist"],
	[1200, "Trailer whisperer"],
	[1700, "Master of the yard"],
] as const);
export function levelAt(points: number): Level {
	const index = levels.findLastIndex(([from]) => points >= from);
	const [from, name] = levels[index];
	return { number: index + 1, name, from, next: levels[index + 1]?.[0] };
}

// ------------------------------------------------------- Practice on days ---

export const dayOf = (date: Date) =>
	[
		date.getFullYear(),
		String(date.getMonth() + 1).padStart(2, "0"),
		String(date.getDate()).padStart(2, "0"),
	].join("-");
const dayNumber = (day: string) => Math.round(Date.parse(day) / 864e5);
const daysBetween = (from: string, to: string) =>
	from ? dayNumber(to) - dayNumber(from) : Infinity;

function practised(days: Days, day: string): Days {
	const pause = daysBetween(days.last, day);
	if (pause <= 0) return days;
	// One missed day does not end a row of practice days.
	const streak = pause <= 2 ? days.streak + 1 : 1;
	return { last: day, streak, longest: Math.max(days.longest, streak) };
}
// Practice days in a row, as long as the row can still go on.
export const streakOn = ({ last, streak }: Days, day: string) =>
	daysBetween(last, day) <= 2 ? streak : 0;

// ------------------------------------------------- The challenge of the day ---

export interface Daily {
	day: string;
	plan: ChallengePlan;
	car: CarType;
	trailer: TrailerType;
	weather: Weather;
	goal: { text: string; met(run: RunResult): boolean };
}
const goals: readonly Daily["goal"][] = texts([
	{
		text: "Do it in one go, without pulling forward.",
		met: (run) => !run.corrections,
	},
	{
		text: "Keep at least 20 cm of air all round.",
		met: ({ minClearance }) => minClearance === null || minClearance >= 0.2,
	},
	{
		text: "Pull forward at least once, before it gets tight.",
		met: (run) => run.corrections > 0,
	},
	{
		text: "Drive in Solo, with your mirrors only.",
		met: (run) => run.assessed,
	},
]);
const skies: readonly Weather[] = [
	...(["clear", "overcast", "rain", "clear", "night"] as const),
	...(["overcast", "clear", "fog", "overcast"] as const),
];
const turn = <T>(list: readonly T[], n: number) => list[n % list.length];

// The same for everyone on the same day. The lists have different lengths, so
// the same mix needs at least 40 days to come back, and then the seed gives it
// another start position.
export function dailyChallenge(day: string): Daily {
	const n = dayNumber(day);
	const trailer = turn(names(trailerProfiles), 3 * n);
	const { mass } = trailerProfiles[trailer].d;
	const able = names(cars).filter((car) => cars[car].towLimit >= mass);
	const goal = turn(goals, n);
	return {
		day,
		plan: {
			site: turn(siteNames, 2 * n),
			width: turn([8.5, 9.6, 7.7], n),
			radius: turn([9.6, 8.5, 7.6], Math.floor(n / 3)),
			// Air is measured to people as well, so nobody walks past on such a day.
			crossing:
				goal === goals[1]
					? "none"
					: turn(["none", "pedestrian", "cyclist"], Math.floor(n / 2)),
			seed: 1 + (Math.imul(n, 0x9e3779b1) >>> 2),
		},
		car: turn(able, n),
		trailer,
		weather: turn(skies, n),
		goal,
	};
}
export const dailyRig = ({ car, trailer }: Daily): Dimensions => ({
	...trailerProfiles[trailer].d,
	...carDimensions(car),
});
function meetsDaily(run: RunResult, day: string) {
	const { plan, car, trailer, goal } = dailyChallenge(day);
	return (
		run.site === plan.site &&
		run.seed === plan.seed &&
		run.car === car &&
		run.trailer === trailer &&
		untouched(run) &&
		goal.met(run)
	);
}

// ---------------------------------------------------------------- Badges ---

interface Rule extends Omit<Badge, "id"> {
	earned(progress: Progress, run?: RunResult): boolean;
}
const clean =
	(wanted: (run: RunResult) => boolean): Rule["earned"] =>
	(_, run) =>
		!!run && untouched(run) && wanted(run);

const rules = texts({
	firstReverse: {
		title: "First clean reverse",
		icon: "back",
		how: "Reverse to the target without a contact.",
		praise:
			"You have brought a trailer to its target in reverse, and nothing was touched.",
		earned: clean(({ course }) =>
			["point", "straight", "corner"].includes(course),
		),
	},
	coupled: {
		title: "Five L's",
		icon: "lock",
		how: "Couple the trailer with every step right the first time.",
		praise: "Lock, leash, legs, lead, lights. You know them by heart.",
		earned: clean((run) => run.course === "couple" && !run.errors),
	},
	oneTake: {
		title: "One take",
		icon: "corner",
		how: "Finish the left reverse without pulling forward and without the amber mark.",
		praise: "You turned in at the right moment and followed in time.",
		earned: clean((run) => leftReverse(run) && !run.corrections && !run.marked),
	},
	secondLook: {
		title: "Pull forward, try again",
		icon: "undo",
		how: "Finish the left reverse after two or three forward corrections, without a contact.",
		praise: "Stopping and pulling forward is good driving, not a mistake.",
		earned: clean((run) => leftReverse(run) && run.corrections >= 2),
	},
	byEye: {
		title: "By eye",
		icon: "orbit",
		how: "Finish the left reverse in Solo without a contact.",
		praise: "No suggestions, only you and your mirrors.",
		earned: clean((run) => leftReverse(run) && run.assessed),
	},
	blindSide: {
		title: "Blind side",
		icon: "right",
		how: "Finish the blind-side reverse without a contact.",
		praise: "You hardly saw the trailer, and the mirror was enough.",
		earned: clean((run) => run.site === "blind"),
	},
	everyPlace: {
		title: "Fits anywhere",
		icon: "path",
		how: "Finish all five harder places.",
		praise: "Driveway, parking bay, farm gate, garage and blind side.",
		earned: ({ done }) => siteNames.every((site) => done[site]),
	},
	everyTrailer: {
		title: "Every trailer",
		icon: "car",
		how: "Finish an exercise without a contact with each of the eight trailers.",
		praise: "Short ones bend fast, long ones slowly. You can handle both.",
		earned: ({ trailers }) => trailers.length === names(trailerProfiles).length,
	},
	night: {
		title: "Night shift",
		icon: "night",
		how: "Finish an exercise at night without a contact.",
		praise: "You found your way by lamps and mirrors.",
		earned: clean((run) => run.weather === "night"),
	},
	rain: {
		title: "Wet road",
		icon: "rain",
		how: "Finish an exercise in the rain without a contact.",
		praise: "Stopping takes longer in the wet. You left yourself the room.",
		earned: clean((run) => run.weather === "rain"),
	},
	sway: {
		title: "Calm hands",
		icon: "wheel",
		how: "Calm a swaying trailer and still arrive without a contact.",
		praise: "Foot off, hands still, slow down. You did the right thing.",
		earned: clean((run) => !!run.swayed),
	},
	coffee: {
		title: "Not a drop",
		icon: "cup",
		how: "Arrive on the open road with at least 95% of your coffee.",
		praise: "What keeps coffee in the cup keeps a load in its place.",
		earned: clean((run) => (run.smoothness ?? 0) >= 0.95),
	},
	quietDrive: {
		title: "Quiet coach",
		icon: "flag",
		how: "Arrive on the open road without a single remark.",
		praise: "Speed, lane, distance and signals: all in order.",
		earned: clean((run) => isRoad(run.course) && !run.errors),
	},
	knowsWhy: {
		title: "Knows why",
		icon: "book",
		how: "Answer six of the twelve questions right.",
		praise: "You do not just do it. You understand it.",
		earned: ({ understood }) => understood.length >= 6,
	},
	regular: {
		title: "Three days",
		icon: "sun",
		how: "Practise on three days. One missed day in between is fine.",
		praise: "Short and regular beats long and rare.",
		earned: ({ days }) => days.longest >= 3,
	},
	daily: {
		title: "Challenge met",
		icon: "practice",
		how: "Complete a daily challenge with its goal.",
		praise: "A strange place, a new trailer, and you made it fit.",
		earned: ({ today }) => today.daily,
	},
	fullCircle: {
		title: "Full circle",
		icon: "star",
		how: "Finish all twelve exercises.",
		praise: "From the first metre to the motorway.",
		earned: ({ done }) => learningPath.every((course) => done[course]),
	},
} satisfies Record<string, Rule>);
export type BadgeId = keyof typeof rules;
export const badges: readonly Badge[] = names(rules).map((id) => {
	const { title, icon, how, praise } = rules[id];
	return { id, title, icon, how, praise };
});

// --------------------------------------------------------------- Rewards ---

const worth = { star: 10, newStar: 20, reason: 10, daily: 30, badge: 25 };

// Look for new badges, add up the points and find the level.
function settle(
	before: Progress,
	after: Progress,
	points: number,
	day: string,
	run?: RunResult,
) {
	const fresh = badges.filter(
		({ id }) => !before.badges[id] && rules[id].earned(after, run),
	);
	const gained = points + worth.badge * fresh.length;
	const total = before.points + gained;
	const level = levelAt(total);
	return {
		progress: {
			...after,
			points: total,
			badges: {
				...before.badges,
				...Object.fromEntries(fresh.map(({ id }) => [id, day])),
			},
		},
		news: {
			points: gained,
			total,
			level,
			levelUp: level.number > levelAt(before.points).number,
			badges: fresh,
			streak: streakOn(after.days, day),
		},
	};
}

const todayOf = ({ today }: Progress, day: string): Progress["today"] =>
	today.day === day ? today : { day, stars: {}, daily: false, missed: [] };

export function award(
	before: Progress,
	run: RunResult,
	day: string,
): { progress: Progress; reward: Reward } {
	const exercise = run.site ?? run.course;
	const understood = run.understood
		? withItem(before.understood, run.course)
		: before.understood;
	const knows = understood.includes(run.course);
	const criteria = criteriaFor(run, knows);
	const stars = count(criteria);
	const held = mastery(exercise, before).stars;
	const earlier = before.done[exercise];
	const now: Try = {
		contacts: run.contacts,
		corrections: run.corrections,
		errors: run.errors,
		overshoots: run.overshoots,
		gap: run.minClearance,
		kerb: run.kerb ?? null,
		coffee: run.smoothness ?? null,
	};
	const better = !earlier || quality(now) > quality(earlier.best);
	const today = todayOf(before, day);
	// Repeating an exercise on the same day earns points only when it gets better.
	const already = today.stars[exercise] ?? 0;
	const daily = !today.daily && meetsDaily(run, day);

	const after: Progress = {
		...before,
		understood,
		trailers: untouched(run)
			? withItem(before.trailers, run.trailer)
			: before.trailers,
		days: practised(before.days, day),
		today: {
			day,
			stars: {
				...today.stars,
				[exercise]: Math.max(already, stars) as Stars,
			},
			daily: today.daily || daily,
			missed: today.missed,
		},
	};
	if (stars)
		after.done = {
			...before.done,
			[exercise]: {
				stars: Math.max(stars, earlier?.stars ?? 1) as Done["stars"],
				last: day,
				best: better ? now : earlier.best,
			},
		};
	const { progress, news } = settle(
		before,
		after,
		worth.star * Math.max(0, stars - already) +
			worth.newStar * Math.max(0, stars - held) +
			(daily ? worth.daily : 0),
		day,
		run,
	);
	const best = stars > 0 && !!earlier && better;
	const next = stars ? nextUp(learningPath, progress) : undefined;
	const question = stars > 0 && !knows && !today.missed.includes(run.course);
	return {
		progress,
		reward: { stars, criteria, best, daily, question, next, ...news },
	};
}

// The answer was wrong, and now the right one is known. Asked again at once, the
// question would only test the memory. So it waits for another day.
export function misunderstand(
	before: Progress,
	course: Course,
	day: string,
): Progress {
	const today = todayOf(before, day);
	return {
		...before,
		today: { ...today, missed: withItem(today.missed, course) },
	};
}
// The question was answered right. Clean Guided runs now count as mastered.
export function understand(
	before: Progress,
	course: Course,
	last: Reward,
	day: string,
): { progress: Progress; reward: Reward } {
	const after = {
		...before,
		understood: withItem(before.understood, course),
	};
	const stars = (progress: Progress) =>
		exercises.reduce((sum, e) => sum + mastery(e, progress).stars, 0);
	const { progress, news } = settle(
		before,
		after,
		before.understood.includes(course)
			? 0
			: worth.reason + worth.newStar * (stars(after) - stars(before)),
		day,
	);
	const [finished, steady, mastered] = last.criteria;
	const criteria = [finished, steady, { ...mastered, met: steady.met }];
	return {
		progress,
		reward: {
			...last,
			...news,
			criteria,
			stars: count(criteria),
			question: false,
			next: nextUp(learningPath, progress),
		},
	};
}

// --------------------------------------------------------- Stored progress ---

const isObject = (data: unknown): data is Record<string, unknown> =>
	typeof data === "object" && data !== null && !Array.isArray(data);
const part = (data: unknown, key: string) =>
	isObject(data) && Object.hasOwn(data, key) ? data[key] : undefined;
const whole = (data: unknown, most = 1e6) =>
	typeof data === "number" &&
	Number.isSafeInteger(data) &&
	data >= 0 &&
	data <= most
		? data
		: 0;
const measure = (data: unknown, most: number) =>
	typeof data === "number" && data >= 0 && data <= most ? data : null;
const aDay = (data: unknown) =>
	typeof data === "string" &&
	/^\d{4}-\d{2}-\d{2}$/.test(data) &&
	Number.isFinite(Date.parse(data))
		? data
		: "";
const known = <T extends string>(data: unknown, allowed: readonly T[]) =>
	Array.isArray(data) ? allowed.filter((item) => data.includes(item)) : [];
// Keep the known keys that hold something valid.
function valid<K extends string, V>(
	data: unknown,
	keys: readonly K[],
	read: (value: unknown) => V | undefined,
) {
	const found: Partial<Record<K, V>> = {};
	for (const key of keys) {
		const value = read(part(data, key));
		if (value) found[key] = value;
	}
	return found;
}
const starsIn = (data: unknown) => whole(data, 3) as Stars;

// Stored data may be old, damaged or edited. Copy what is valid, drop the rest.
export function restoreProgress(data: unknown): Progress {
	const days = part(data, "days");
	const today = part(data, "today");
	const last = aDay(part(days, "last"));
	const streak = last ? whole(part(days, "streak")) : 0;
	return {
		points: whole(part(data, "points")),
		done: valid(part(data, "done"), exercises, (entry): Done | undefined => {
			const stars = starsIn(part(entry, "stars"));
			const best = part(entry, "best");
			if (!stars) return;
			return {
				stars,
				last: aDay(part(entry, "last")),
				best: {
					contacts: whole(part(best, "contacts")),
					corrections: whole(part(best, "corrections")),
					errors: whole(part(best, "errors")),
					overshoots: whole(part(best, "overshoots")),
					gap: measure(part(best, "gap"), 100),
					kerb: measure(part(best, "kerb"), 100),
					coffee: measure(part(best, "coffee"), 1),
				},
			};
		}),
		understood: known(part(data, "understood"), names(courses)),
		badges: valid(part(data, "badges"), names(rules), aDay),
		trailers: known(part(data, "trailers"), names(trailerProfiles)),
		days: {
			last,
			streak,
			longest: Math.max(streak, whole(part(days, "longest"))),
		},
		today: {
			day: aDay(part(today, "day")),
			stars: valid(part(today, "stars"), exercises, starsIn),
			daily: part(today, "daily") === true,
			missed: known(part(today, "missed"), names(courses)),
		},
	};
}

// The progress of this browser. What cannot be stored lasts until the page is
// closed, and it is newer than anything in the storage.
let unsaved: Progress | undefined;
export const storedProgress = () =>
	unsaved ?? restoreProgress(readLocal("progress"));
function keep(progress: Progress) {
	unsaved = writeLocal("progress", progress) ? undefined : progress;
}
export const today = () => dayOf(new Date());

// What a finished attempt says about the driving.
export function runOf(
	s: Session,
	record: Recording,
	weather: Weather,
): RunResult {
	const { road, challenge, d } = s;
	const { overshoots, minClearance } = record.summary;
	const parked = !challenge && ["corner", "straight"].includes(s.course);
	const remarks = road?.remarks ?? [];
	return {
		course: s.course,
		site: challenge?.plan.site,
		seed: challenge?.plan.seed,
		assessed: s.assessed && !s.gauged,
		failed: s.failed,
		contacts: s.strikes,
		corrections: s.corrections,
		errors: s.procedureErrors + remarks.length + s.noticed.length,
		overshoots,
		minClearance,
		kerb: parked ? s.result.gap : undefined,
		car: d.car ?? "estate",
		trailer: d.trailerType ?? "box",
		weather,
		marked: s.marked,
		smoothness: road?.cup.level,
		swayed: remarks.some(({ title }) => title === "The trailer swayed"),
	};
}
// Call this once for every attempt that has come to its end. Demonstrations and
// drives that the learner joined halfway earn nothing.
export function judge(
	s: Session,
	record: Recording,
	weather: Weather,
	day = today(),
) {
	if (s.driven !== "whole") return;
	const run = runOf(s, record, weather);
	const { progress, reward } = award(storedProgress(), run, day);
	keep(progress);
	return reward;
}
// Call this when the question of a course was answered. It returns the reward of
// the last run with everything that a right answer has added.
export function recordAnswer(
	course: Course,
	right: boolean,
	last: Reward,
	day = today(),
) {
	const before = storedProgress();
	if (!right) {
		keep(misunderstand(before, course, day));
		return { ...last, question: false };
	}
	const { progress, reward } = understand(before, course, last, day);
	keep(progress);
	return reward;
}
export const forgetProgress = () => keep(emptyProgress());
