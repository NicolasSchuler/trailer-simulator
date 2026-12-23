import { picture, playPictures, reveal } from "./briefing.ts";
import { courses } from "./course.ts";
import { onward, option } from "./fields.ts";
import {
	additionalExercise,
	lessons,
	type Stage,
	stages,
} from "./instructor-training.ts";
import { t } from "./language.ts";
import type { Scene } from "./lesson-diagram.ts";
import { el } from "./page.ts";
import { readLocal } from "./preferences.ts";
import { type SignName, sign } from "./signs.ts";
import type { Simulator } from "./simulator.ts";
import { lessons as taught } from "./teaching.ts";

export const looks: Record<Stage, { sign: SignName; scene: Scene }> = {
	turnIn: { sign: "steerRight", scene: "point" },
	follow: { sign: "steerLeft", scene: "catch" },
	align: { sign: "centre", scene: "lineUp" },
};

const latest = (total: number, close: number) =>
	total > 1
		? t`${close} of your last ${total} tries were close to the example.`
		: t(
				close
					? "Your last try was close to the example."
					: "Your last try was not yet close to the example.",
			);

// Ten short tries at one moment of the left reverse. The moments are on the
// left, a closer look at the chosen one on the right.
export function openDrills(
	sim: Simulator,
	aids: () => void,
	chosen = sim.instructor.weakest,
	result = "",
) {
	const { windows, instructor } = sim;
	const { weakest, help, saved } = instructor;
	const other = additionalExercise(readLocal("history"));
	const row = (stage: Stage) => {
		const { total, misses } = instructor.tries(stage);
		const count = total
			? `<small>${t`${total - misses} of ${total} close`}</small>`
			: "";
		return `<li>${option(
			"lesson",
			stage,
			stage === chosen,
			`<i class="sign">${sign(looks[stage].sign)}</i><b>${lessons[stage].title}<small>${lessons[stage].when}</small></b>${stage === weakest ? `<small class="tag">${t("Try this one")}</small>` : count}`,
		)}</li>`;
	};
	windows.popup(
		"Drills with the instructor",
		`<form id="lessons"><div class="menu"><div class="drills">
		${result ? `<p class="remember">${result}</p>` : `<p>${t("Ten short tries at one moment of the left reverse. You start just before it, so you can feel the same thing again and again.")}</p>`}
		<ul class="places">${stages.map(row).join("")}</ul>
		${other ? `<section class="extras"><h3>${t("This would help too")}</h3>${onward("extraPractice", "practice", courses[other.course].title, other.reason)}</section>` : ""}
		${saved ? "" : `<p class="footnote">${t("This browser cannot save your progress.")}</p>`}
		</div><article id="closer"></article></div>
		<div class="row"><button type="button" id="toAids">${t`Steering hints: ${help}`}</button><button type="submit" class="action" id="begin" autofocus>${t("Start")}</button></div></form>`,
		"large",
	);
	const form = el<HTMLFormElement>("lessons");
	const show = () => {
		const { act, look } = taught.corner.steps[stages.indexOf(chosen)];
		const { total, misses } = instructor.tries(chosen);
		el("closer").innerHTML = `
		${picture(looks[chosen].scene)}
		<h3>${lessons[chosen].title}</h3>
		<p><b>${act}</b> ${look}</p>
		${total ? `<p class="footnote">${latest(total, total - misses)}</p>` : ""}`;
		playPictures(el("closer"));
	};
	form.onchange = () => {
		chosen = new FormData(form).get("lesson") as Stage;
		show();
		reveal("closer");
	};
	form.onsubmit = (e) => {
		e.preventDefault();
		instructor.begin(chosen);
	};
	show();
	const back = () => openDrills(sim, aids, chosen);
	windows.lead("toAids", aids, back);
	windows.lead("extraPractice", () => sim.showMenu(other?.course), back);
}
