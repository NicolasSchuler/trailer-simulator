import { picture, playPictures, reveal } from "./briefing.ts";
import { sites } from "./challenge.ts";
import { openChallenges } from "./challenge-window.ts";
import { type Course, courses } from "./course.ts";
import { openDrills } from "./drills-window.ts";
import { onward, option, starRow } from "./fields.ts";
import { t } from "./language.ts";
import { languageButton, listenToLanguage } from "./language-switch.ts";
import { chapters, learningPath } from "./learning-path.ts";
import { openLogbookFor } from "./logbook-window.ts";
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

const stop = (course: Course, next: Course, chosen: Course) => {
	const done = mastery(course);
	const state = done.stars ? "done" : course === next ? "next" : "open";
	const end =
		state === "next"
			? `<small class="tag">${t("Next up")}</small>`
			: starRow(done.stars);
	return `<li data-state="${state}">${option(
		"course",
		course,
		course === chosen,
		`<i class="sign">${sign(signs[course])}</i><b>${courses[course].title}</b>${end}`,
	)}</li>`;
};

interface MenuLinks {
	begin(course: Course): void;
	aids(): void; // where the learner decides how much help they want
}

// The start screen, and later the way to another exercise: the path on the
// left, a closer look at the chosen exercise on the right.
export function openMenu(
	sim: Simulator,
	links: MenuLinks,
	chosen = nextUp(learningPath),
) {
	const { exam, windows, setup } = sim;
	if (exam.run) return exam.open(setup.d.braked);
	const next = nextUp(learningPath);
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
					`<section><h3>${title}</h3><ol class="path">${courses.map((course) => stop(course, next, chosen)).join("")}</ol></section>`,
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
		const lesson = lessons[chosen];
		const { best, stars } = mastery(chosen);
		el("closer").innerHTML = `
		${picture(lesson.how)}
		<h3>${courses[chosen].title}</h3>
		<p>${lesson.goal}</p>
		<p class="remember">${lesson.remember}</p>`;
		label("best", best ? t`Best: ${best}` : "");
		label("begin", stars ? "Practise again" : "Start");
		playPictures(el("closer"));
	};
	form.onchange = () => {
		chosen = new FormData(form).get("course") as Course;
		show();
		reveal("closer");
	};
	form.onsubmit = (e) => {
		e.preventDefault();
		links.begin(chosen);
	};
	show();
	// Whoever is far along the path sees where they are.
	for (const seen of [":checked", "#closer"])
		form.querySelector(seen)?.scrollIntoView({ block: "nearest" });
	const back = () => openMenu(sim, links, chosen);
	windows.lead("drills", () => openDrills(sim, links.aids), back);
	windows.lead("challenges", () => openChallenges(sim), back);
	windows.lead("mockExam", () => exam.open(setup.d.braked), back);
	windows.lead("logbook", () => openLogbookFor(sim), back);
	listenToLanguage(sim);
}
