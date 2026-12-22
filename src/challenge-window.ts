import { reveal } from "./briefing.ts";
import { cars } from "./cars.ts";
import { type ChallengePlan, entrance, reroll, sites } from "./challenge.ts";
import { check, option, radios, starRow } from "./fields.ts";
import { icon } from "./icons.ts";
import { decimal, t } from "./language.ts";
import { drawMap } from "./map.ts";
import { optionChoices } from "./options.ts";
import { el, on } from "./page.ts";
import { trailerProfiles } from "./profile.ts";
import {
	type Daily,
	dailyChallenge,
	dailyRig,
	mastery,
	siteNames,
	today,
} from "./progress.ts";
import type { Dimensions } from "./rig.ts";
import { Session } from "./session.ts";
import type { Simulator } from "./simulator.ts";

type Site = ChallengePlan["site"];
const standard: ChallengePlan = {
	site: "driveway",
	width: 8.5,
	radius: 8.5,
	crossing: "none",
	seed: 0,
};
const widths = [
	["9.6", t("Wide [street]")],
	["8.5", t("Normal")],
	["7.7", t("Narrow")],
] as const;
const corners = [
	["9.6", t("Wide [corner]")],
	["8.5", t("Normal")],
	["7.6", t("Tight")],
] as const;
const crossings = [
	["none", t("Nobody")],
	["pedestrian", t("Pedestrian")],
	["cyclist", t("Cyclist")],
] as const;

// Draw the place as it will be on the map, with this very rig in it. A small
// picture has only room for what makes the place different, its entrance.
function drawPlan(
	id: string,
	plan: ChallengePlan,
	d: Dimensions,
	small = false,
) {
	const canvas = el<HTMLCanvasElement>(id);
	const density = Math.min(window.devicePixelRatio, 3);
	canvas.width = Math.round(canvas.clientWidth * density);
	canvas.height = Math.round(canvas.clientHeight * density);
	const s = new Session("corner", d, "clear", false, "off", plan);
	const x = s.challenge?.worldX(entrance - 2) ?? 0;
	const entry = { x, z: 0, width: 24, length: 15 };
	drawMap(canvas, s, small ? entry : undefined);
}
const describe = ({ car, trailer, weather }: Daily) =>
	[
		cars[car].label,
		trailerProfiles[trailer].label,
		optionChoices.weather[weather],
	].join("\u00a0· ");

// Places where the reverse is harder than in the test, and a new one of them
// every day. The list is on the left, a plan of the place on the right.
export function openChallenges(sim: Simulator, asked?: Site) {
	const { windows, session } = sim;
	const daily = dailyChallenge(today());
	const rig = sim.rigFor("corner");
	const plan = { ...(session.challenge?.plan ?? standard) };
	let chosen: Site | "daily" =
		asked ?? (session.challenge ? plan.site : "daily");
	const entry = (id: Site | "daily", title: string, note: string, end = "") =>
		`<li>${option(
			"site",
			id,
			id === chosen,
			`<canvas id="plan-${id}" class="plan"></canvas><b>${t(title)}<small>${t(note)}</small></b>${end}`,
		)}</li>`;
	windows.popup(
		"Harder places",
		`<form id="places"><div class="menu">
	<ul class="places">
	${entry("daily", "Challenge of the day", sites[daily.plan.site].title, `<i>${icon("sun")}</i>`)}
	${siteNames
		.map((id) =>
			entry(
				id,
				sites[id].title,
				t`${decimal(sites[id].width, 1)} m wide, on the ${id === "blind" ? "right" : "left"}`,
				starRow(mastery(id).stars),
			),
		)
		.join("")}
	</ul>
	<article id="closer">
		<canvas id="sitePlan" role="img" aria-label="${t("Plan of the place")}"></canvas>
		<h3 id="siteTitle"></h3>
		<p id="siteText"></p>
		<div id="siteChoice">
		<p id="siteGoal" class="remember"></p>
		<div id="siteOptions">
		${radios("width", "Street", widths, String(plan.width))}
		${radios("radius", "Corner", corners, String(plan.radius))}
		${radios("crossing", "Crossing behind you", crossings, plan.crossing)}
		${check("vary", !!plan.seed, "Start at a new angle every time")}
		</div></div>
	</article></div>
	<div class="row"><button type="button" id="allExercises">${t("All exercises")}</button><button type="submit" class="action" id="begin" autofocus>${t("Start")}</button></div></form>`,
		"large",
	);
	const form = el<HTMLFormElement>("places");
	const show = () => {
		const today = chosen === "daily";
		const site = chosen === "daily" ? daily.plan.site : chosen;
		plan.site = site;
		el("siteTitle").textContent = t(sites[site].title);
		el("siteText").textContent = today
			? describe(daily)
			: t(sites[site].description);
		el("siteGoal").textContent = today ? daily.goal.text : "";
		el("siteGoal").hidden = !today;
		el("siteOptions").inert = today;
		drawPlan(
			"sitePlan",
			today ? daily.plan : plan,
			today ? dailyRig(daily) : rig,
		);
	};
	form.onchange = ({ target }) => {
		const values = new FormData(form);
		chosen = values.get("site") as Site | "daily";
		plan.width = Number(values.get("width"));
		plan.radius = Number(values.get("radius"));
		plan.crossing = values.get("crossing") as ChallengePlan["crossing"];
		show();
		if ((target as HTMLInputElement).name === "site") reveal("closer");
	};
	form.onsubmit = (e) => {
		e.preventDefault();
		windows.close();
		if (chosen === "daily") return startDaily(sim, daily);
		plan.seed = 0;
		const vary = new FormData(form).has("vary");
		sim.start("corner", { plan: vary ? reroll(plan) : plan });
	};
	on("allExercises", () => sim.showMenu());
	drawPlan("plan-daily", daily.plan, dailyRig(daily), true);
	for (const site of siteNames)
		drawPlan(`plan-${site}`, { ...standard, site }, rig, true);
	show();
}
export function startDaily(sim: Simulator, daily = dailyChallenge(today())) {
	const { plan, weather } = daily;
	sim.windows.close();
	sim.start("corner", { plan, d: dailyRig(daily), weather });
}
// The same place with a new starting position.
export function shuffle(sim: Simulator) {
	const { challenge } = sim.session;
	if (!challenge) return;
	sim.windows.close();
	sim.restart(reroll(challenge.plan));
}
