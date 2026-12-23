import { picture, playPictures, reveal } from "./briefing.ts";
import { sites } from "./challenge.ts";
import { openChallenges } from "./challenge-window.ts";
import { type Course, courses } from "./course.ts";
import { looks, openDrills } from "./drills-window.ts";
import { onward, option, starRow } from "./fields.ts";
import { lessons as drills } from "./instructor-training.ts";
import { t } from "./language.ts";
import { languageButton, listenToLanguage } from "./language-switch.ts";
import { chapters, learningPath, rehearsal } from "./learning-path.ts";
import { openLogbookFor } from "./logbook-window.ts";
import { nextStep } from "./next-step.ts";
import { el, label } from "./page.ts";
import {
	dailyChallenge,
	levelAt,
	mastery,
	nextUp,
	storedProgress,
	today,
} from "./progress.ts";
import { type SignName, sign } from "./signs.ts";
import type { Simulator } from "./simulator.ts";
import { lessons } from "./teaching.ts";

const signs: Record<Course, SignName> = {
	point: "steerRight",
	recover: "ahead",
	straight: "back",
	forward: "turnRight",
	corner: "backLeft",
	prepare: "look",
	couple: "couple",
	uncouple: "uncouple",
	drive: "stop",
	country: "hill",
	motorway: "motorway",
	tour: "village",
};

const inTest: readonly Course[] = ["corner", "prepare", "couple", "uncouple"];

// The drill that belongs before an exercise stands among the exercises.
type Stop = Course | "rehearsal";
const line = (
	stop: Stop,
	state: "done" | "next" | "open",
	chosen: Stop,
	symbol: SignName,
	title: string,
	result: string,
) =>
	`<li data-state="${state}">${option(
		"course",
		stop,
		stop === chosen,
		`<i class="sign">${sign(symbol)}</i><b>${title}</b>${state === "next" ? `<small class="tag">${t("Next up")}</small>` : result}`,
	)}</li>`;
const exercise = (course: Course, next: Stop, chosen: Stop) => {
	const { stars } = mastery(course);
	const state = stars ? "done" : course === next ? "next" : "open";
	return line(
		course,
		state,
		chosen,
		signs[course],
		courses[course].title +
			(inTest.includes(course)
				? `<small>${t("Part of the BE test")}</small>`
				: ""),
		starRow(stars),
	);
};

interface MenuLinks {
	begin(course: Course): void;
	aids(): void; // where the learner decides how much help they want
}

// The start screen, and later the way to another exercise: the path on the
// left, a closer look at the chosen exercise on the right.
export function openMenu(sim: Simulator, links: MenuLinks, chosen?: Stop) {
	const { exam, windows, setup } = sim;
	if (exam.run) {
		exam.open(setup.d.braked);
		return;
	}
	const upcoming = nextUp(learningPath);
	const next: Stop = nextStep(sim, upcoming).drill ? "rehearsal" : upcoming;
	let current = chosen ?? next;
	const { stage, before } = rehearsal;
	const { total, misses } = sim.instructor.tries(stage);
	const drill = () =>
		line(
			"rehearsal",
			total > misses ? "done" : next === "rehearsal" ? "next" : "open",
			current,
			looks[stage].sign,
			`${drills[stage].title}<small>${t("Ten short tries")}</small>`,
			total ? `<small>${t`${total - misses} of ${total} close`}</small>` : "",
		);
	const fresh = learningPath.every((course) => !mastery(course).stars);
	const level = levelAt(storedProgress().points);
	const daily = t(sites[dailyChallenge(today()).plan.site].title);
	windows.popup(
		fresh ? "Learn to drive with a trailer" : "Choose an exercise",
		`<form id="exercises"><div class="menu">
		<div class="paths">
		${chapters
			.map(
				({ title, courses }) =>
					`<section><h3>${title}</h3><ol class="path">${courses.map((course) => (course === before ? drill() : "") + exercise(course, next, current)).join("")}</ol></section>`,
			)
			.join("")}
		<section class="extras"><h3>${t("More practice")}</h3><div>
		${onward("drills", "instructor", "Drills with the instructor", "Ten short tries at your weakest moment")}
		${onward("challenges", "practice", "Harder places", t`Challenge of the day: ${daily}`)}
		${onward("mockExam", "exam", "Mock exam", "Five parts in a row, on your own")}
		${onward("logbook", "star", "Logbook", t`Level ${level.number}: ${level.name}`)}
		</div></section></div>
		<article id="closer"></article></div>
		<div class="row"><div>${languageButton}<small id="best"></small></div><button type="submit" class="action" id="begin" autofocus></button></div></form>`,
		"large",
	);
	const form = el<HTMLFormElement>("exercises");
	const show = () => {
		if (current === "rehearsal") {
			el("closer").innerHTML = `
			${picture(looks[stage].scene)}
			<h3>${drills[stage].title}</h3>
			<p>${t("The trailer already turns in, and you take over there. Steer left in time, so that the car follows. Ten short tries of the moment that decides about Reverse left.")}</p>
			<p class="remember">${drills[stage].cue}</p>`;
			label("best", "");
			label("begin", "Start");
			return playPictures(el("closer"));
		}
		const lesson = lessons[current];
		const { best, stars } = mastery(current);
		el("closer").innerHTML = `
		${picture(lesson.how)}
		<h3>${courses[current].title}</h3>
		<p>${lesson.goal}</p>
		<p class="remember">${lesson.remember}</p>`;
		label("best", best ? t`Best: ${best}` : "");
		label("begin", stars ? "Practise again" : "Start");
		playPictures(el("closer"));
	};
	form.onchange = () => {
		current = new FormData(form).get("course") as Stop;
		show();
		reveal("closer");
	};
	form.onsubmit = (e) => {
		e.preventDefault();
		if (current === "rehearsal") sim.instructor.begin(stage);
		else links.begin(current);
	};
	show();
	// Whoever is far along the path sees where they are.
	for (const seen of [":checked", "#closer"])
		form.querySelector(seen)?.scrollIntoView({ block: "nearest" });
	const back = () => openMenu(sim, links, current);
	windows.lead("drills", () => openDrills(sim, links.aids), back);
	windows.lead("challenges", () => openChallenges(sim), back);
	windows.lead("mockExam", () => exam.open(setup.d.braked), back);
	windows.lead("logbook", () => openLogbookFor(sim), back);
	listenToLanguage(sim);
}
