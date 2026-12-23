import { cars } from "./cars.ts";
import { sites } from "./challenge.ts";
import { type Course, courses } from "./course.ts";
import { starRow } from "./fields.ts";
import { icon } from "./icons.ts";
import { t } from "./language.ts";
import { chapters, learningPath } from "./learning-path.ts";
import { optionChoices } from "./options.ts";
import { on } from "./page.ts";
import { trailerProfiles } from "./profile.ts";
import {
	type Badge,
	type BadgeId,
	badges,
	type Daily,
	dailyChallenge,
	type Exercise,
	forgetProgress,
	type Level,
	levelAt,
	mastery,
	nextUp,
	type Progress,
	type Reward,
	siteNames,
	storedProgress,
	streakOn,
	today,
} from "./progress.ts";
import { sign } from "./signs.ts";
import type { Windows } from "./windows.ts";
import { counted, lower } from "./words.ts";

// What a run has earned, and the book that keeps it. All words here are fixed
// or built from checked numbers, never copied from storage.

const bar = ({ from, next }: Level, points: number, words: string) =>
	`<progress class="bar" aria-label="${t("Way to the next level")}" max="${next ? next - from : 1}" value="${next ? points - from : 1}"></progress>
	<p class="legendLine"><span>${words}</span><span>${next ? t`${counted(next - points, "point")} to ${levelAt(next).name}` : t("The highest level")}</span></p>`;

const medal = (
	{ icon: name, title }: Badge,
	text: string,
	earned: boolean,
	heading = title,
) =>
	`<li data-earned="${earned}"><i>${icon(name)}</i><p><b>${heading}</b> <span>${text}</span></p></li>`;

// ----------------------------------------------------- After a finished run ---

// Every star stands beside the reason for it, so it is clear what to do next.
// Stars that the learner has not seen yet arrive one after the other.
export function rewardPanel(reward: Reward, seen?: Reward) {
	const {
		stars,
		criteria,
		points,
		total,
		level,
		levelUp,
		best,
		daily,
		streak,
	} = reward;
	const gained = points
		? `<b>${t`+${points} points`}</b>`
		: t(
				stars
					? "Already counted today. A better run earns more."
					: "Finishing the exercise earns the first star.",
			);
	const praise = [
		best && t("Your best try so far."),
		daily && t("Challenge of the day complete."),
		streak > 1 && t`${streak} practice days in a row.`,
	].filter(Boolean);
	return `<section class="reward" aria-label="${t("Your stars")}">
	<ol class="criteria">${criteria
		.map(
			({ label, met }, i) =>
				`<li data-met="${met}" data-new="${met && !seen?.criteria[i].met}"><i role="img" aria-label="${t(met ? "Star" : "No star yet")}">${icon("star")}</i><span>${label}</span></li>`,
		)
		.join("")}</ol>
	<div class="standing">${levelUp ? `<p class="levelUp">${t`New level: ${level.name}`}</p>` : ""}<p>${gained}</p>
	${bar(level, total, levelUp ? counted(total, "point") : level.name)}</div>
	${reward.badges.length ? `<ul class="medals">${reward.badges.map((badge) => medal(badge, badge.praise, true, t`New badge: ${badge.title}`)).join("")}</ul>` : ""}
	${praise.length ? `<p class="praise">${praise.join(" ")}</p>` : ""}
	</section>`;
}

// --------------------------------------------------------------- Logbook ---

type Opener = Pick<Windows, "popup" | "lead" | "dismiss">;
export interface LogbookActions {
	drives: string; // the list of recent drives, ready for the page
	begin(course: Course): void;
	show(exercise: Exercise): void; // a closer look at it, before the start
	challenge(daily: Daily): void;
}
const recent = (drives: string) =>
	drives && `<section><h3>${t("Recent drives")}</h3>${drives}</section>`;
const footnote = `<p class="footnote">${t("Stars, levels and badges are for fun. They say nothing about a driving test.")}</p>`;

// An empty book does not list what is missing. It says what will stand here,
// how to earn it and where to begin.
const early: readonly BadgeId[] = [
	"firstReverse",
	"coupled",
	"knowsWhy",
	"regular",
];
function firstPage(next: Course, drives: string) {
	const rungs = [
		t("You finish it."),
		t("You finish it clean, without touching anything."),
		t("You do that in Solo, or you know why it works."),
	];
	return `<p>${t`This book fills up while you drive. You start as <b>${levelAt(0).name}</b>, and good driving leads you up to <b>${levelAt(Infinity).name}</b>.`}</p>
	<section><h3>${t("Three stars for every exercise")}</h3>
	<ul class="rungs">${rungs.map((text, i) => `<li>${starRow(i + 1)}<span>${text}</span></li>`).join("")}</ul></section>
	<section><h3>${t("Your first badges")}</h3>
	<ul class="medals">${badges
		.filter(({ id }) => early.includes(id))
		.map((badge) => medal(badge, badge.how, false))
		.join("")}</ul></section>
	${recent(drives)}
	${footnote}
	<div class="row"><button type="button" id="leaveLogbook">${t("Done")}</button><button type="button" class="action" id="startFirst" autofocus>${t`Begin with ${courses[next].title}`}</button></div>`;
}

function dailyCard(daily: Daily, done: boolean) {
	const { plan, car, trailer, weather, goal } = daily;
	return `<section class="daily"><h3>${t("Challenge of the day")}</h3>
	<p><b>${t(sites[plan.site].title)}</b><br>
	${t`${cars[car].label} with ${lower(trailerProfiles[trailer].label)}. Weather: ${lower(optionChoices.weather[weather])}.`}<br>
	${t`Your goal: ${lower(goal.text)}`}</p>
	${done ? `<p class="reached"><i class="sign">${sign("done")}</i>${t("Done for today. A new one waits tomorrow.")}</p>` : `<button type="button" class="action" id="startDaily">${t("Take the challenge")}</button>`}</section>`;
}

function starList(progress: Progress) {
	const entry = (exercise: Exercise, title: string) => {
		const { stars, best } = mastery(exercise, progress);
		return `<li><button type="button" class="quiet" id="show-${exercise}">${title}</button>${starRow(stars)}${best ? `<small>${best}</small>` : ""}</li>`;
	};
	const group = (title: string, entries: string[]) =>
		`<section><h3>${title}</h3><ul class="results">${entries.join("")}</ul></section>`;
	return [
		...chapters.map((chapter) =>
			group(
				chapter.title,
				chapter.courses.map((course) => entry(course, courses[course].title)),
			),
		),
		group(
			t("Harder places"),
			siteNames.map((site) => entry(site, t(sites[site].title))),
		),
	].join("");
}

export function openLogbook(windows: Opener, actions: LogbookActions) {
	const progress = storedProgress();
	const again = () => openLogbook(windows, actions);
	if (!progress.points) {
		const next = nextUp(learningPath, progress);
		windows.popup("Logbook", firstPage(next, actions.drives));
		on("leaveLogbook", () => windows.dismiss());
		on("startFirst", () => actions.begin(next));
		return;
	}
	const day = today();
	const daily = dailyChallenge(day);
	const { points, days } = progress;
	const level = levelAt(points);
	const streak = streakOn(days, day);
	const done = progress.today.day === day && progress.today.daily;
	const earned = badges.filter(({ id }) => progress.badges[id]);
	const open = badges.filter(({ id }) => !progress.badges[id]);
	windows.popup(
		"Logbook",
		`<div class="logbook">
		<section class="standing"><h3>${t`Level ${level.number}: ${level.name}`}</h3>
		${bar(level, points, counted(points, "point"))}
		<p class="praise">${
			streak > 1
				? t`${streak} practice days in a row.`
				: days.longest > 1
					? t`Your longest row: ${days.longest} practice days.`
					: t("Good driving earns points, not time.")
		}</p></section>
		${dailyCard(daily, done)}
		<div class="resultGroups">${starList(progress)}</div>
		<section><h3>${t`Badges: ${earned.length} of ${badges.length}`}</h3>
		<ul class="medals">${earned.map((badge) => medal(badge, badge.praise, true)).join("")}${open.map((badge) => medal(badge, badge.how, false)).join("")}</ul></section>
		${recent(actions.drives)}
		${footnote}
		</div>
		<div class="row"><button type="button" id="forget">${t("Reset progress")}</button><button type="button" id="leaveLogbook" autofocus>${t("Done")}</button></div>`,
		"large",
	);
	on("startDaily", () => actions.challenge(daily));
	on("leaveLogbook", () => windows.dismiss());
	windows.lead("forget", () => confirmReset(windows), again);
	for (const exercise of [...learningPath, ...siteNames])
		windows.lead(`show-${exercise}`, () => actions.show(exercise), again);
}

function confirmReset(windows: Opener) {
	windows.popup(
		"Reset your progress?",
		`<p>${t("This deletes your stars, points, badges and practice days in this browser. It cannot be undone.")}</p>
		<p>${t("All exercises stay open, and the list of your recent drives stays as it is.")}</p>
		<div class="row"><button type="button" id="wipe">${t("Delete progress")}</button><button type="button" class="action" id="keepAll" autofocus>${t("Keep it")}</button></div>`,
		"small",
	);
	on("keepAll", () => windows.dismiss());
	on("wipe", () => {
		forgetProgress();
		windows.dismiss();
	});
}
