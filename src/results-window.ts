import { explain, openCheck, playPictures } from "./briefing.ts";
import { shuffle } from "./challenge-window.ts";
import type { Course } from "./course.ts";
import { stages } from "./exam.ts";
import { archive, readings } from "./history.ts";
import { decimal, t, texts } from "./language.ts";
import { rewardPanel } from "./logbook.ts";
import { firstMistake } from "./mistakes.ts";
import { nextStep } from "./next-step.ts";
import { on } from "./page.ts";
import { judge, recordAnswer } from "./progress.ts";
import type { Recording, Summary } from "./recording.ts";
import { standardCorner } from "./replay-analysis.ts";
import { rad } from "./rig.ts";
import { slipsOf } from "./rig-work.ts";
import { type Zone, zoneAt } from "./road-map.ts";
import type { Session } from "./session.ts";
import { sign } from "./signs.ts";
import type { Simulator } from "./simulator.ts";
import { reasonFor } from "./teaching.ts";
import { say } from "./toast.ts";
import { capital, counted, lower, minutes } from "./words.ts";

const good: Partial<Record<Course, string>> = {
	point: "9 to 17°",
	recover: "up to 3°",
};

// What a passenger would say about the drive, in one sentence.
function describeRun({ session: s, record, instructor }: Simulator) {
	const { road } = s;
	const facts: string[] = [];
	const target = good[s.course];
	const verdict = target
		? t`Your bend: ${Math.abs(s.bend / rad).toFixed(0)}°. Good is ${t(target)}. `
		: "";
	if (road) {
		facts.push(
			t`${decimal(road.travelled / 1000, 1)} km in ${minutes(s.elapsed)} min`,
			t`${Math.round(road.cup.level * 100)}% of the coffee left`,
			counted(road.remarks.length, "remark"),
		);
	} else if (["corner", "straight", "forward"].includes(s.course)) {
		const { gap } = s.result;
		if (!s.failed && Number.isFinite(gap))
			facts.push(
				t`${decimal(gap, 2)} m ${s.challenge ? "from axle to target" : "to the kerb"}`,
			);
		if (s.course === "corner")
			facts.push(counted(s.corrections, "forward correction"));
	}
	if (s.procedureErrors) facts.push(counted(s.procedureErrors, "wrong step"));
	if (s.strikes) facts.push(counted(s.strikes, "contact") + whereIn(record));
	const figures = facts.length ? `${capital(facts.join(", "))}. ` : "";
	const help = s.gauged
		? t("You had the steering gauge in sight, so this counts like Guided.")
		: s.marked && !s.failed
			? t(
					standardCorner(s) && instructor.fades
						? "The amber mark showed you how far to steer. After two good tries it stays away."
						: "The amber mark showed you how far to steer.",
				)
			: "";
	return `${verdict}${figures}${help}`.trim();
}
// What the rig has touched, each part once.
function whereIn(record: Recording) {
	const touched = record.events
		.filter(({ kind }) => kind === "contact")
		.map(({ label }) => lower(t(label).replace(/\.$/, "")));
	return touched.length ? ` (${[...new Set(touched)].join(", ")})` : "";
}

const whereabouts: Record<Zone, string> = texts({
	country: "on the country road",
	village: "in the village",
	slip: "on the slip road",
	motorway: "on the motorway",
});
const spoken = 3; // more than three things at once help nobody

const noted = (what: string, why: string, where = "") =>
	`<li><i class="sign">${sign("caution")}</i><p><b>${what}</b> <small>${where}</small> <span>${why}</span></p></li>`;
const listOf = (rows: string[]) =>
	rows.length
		? `<h3>${t("What your instructor noticed")}</h3><ul class="steps remarks">${rows.join("")}</ul>`
		: "";
const because = (course: Course, title: string) => {
	const reason = reasonFor(course, title);
	return `${reason?.hook ?? ""} ${reason?.why ?? ""}`;
};

// What the instructor noticed on the open road: how often, where, and why it
// matters. The most frequent fault comes first.
function remarksOf({ course, road }: Session) {
	const places = new Map<string, string[]>();
	for (const { title, s } of road?.remarks ?? [])
		places.set(title, [...(places.get(title) ?? []), whereabouts[zoneAt(s)]]);
	const list = [...places].sort((a, b) => b[1].length - a[1].length);
	const rows = list.slice(0, spoken).map(([title, where]) => {
		const times = where.length > 1 ? t`, ${where.length} times` : "";
		const places = [...new Set(where)].join(", ");
		return noted(t(title) + times, because(course, title), places);
	});
	const others = list.slice(spoken).map(([title]) => lower(t(title)));
	return `${listOf(rows)}${others.length ? `<p>${t`Also: ${others.join(", ")}.`}</p>` : ""}`;
}
// And at low speed: the one thing that went wrong first, and what to change.
function lessonOf(sim: Simulator) {
	const { session: s, record, exam } = sim;
	const rows = s.noticed.map((title) =>
		noted(t(title), because(s.course, title)),
	);
	const slips = slipsOf(sim);
	for (const { title, text } of slips.slice(0, spoken))
		rows.push(noted(title, text));
	const more = slips.slice(spoken).reduce((sum, { times }) => sum + times, 0);
	const calm = !s.failed && !s.strikes && s.reversedAgain === Infinity;
	const mistake = calm || !record.ready ? undefined : firstMistake(record);
	if (mistake) rows.unshift(noted(t(mistake.seen), t(mistake.next)));
	const drill = mistake && standardCorner(s) && !exam.run;
	return {
		text: `${listOf(rows)}${more ? `<p>${t`And ${counted(more, "more wrong step")}.`}</p>` : ""}${drill ? button("practise", "Practise this moment") : ""}`,
		stage: mistake?.stage,
	};
}

// The open road is not recorded. Its few figures come from the drive itself.
const summaryOf = ({ session: s, record }: Simulator): Summary =>
	s.road
		? { ...record.summary, duration: s.elapsed, contacts: s.strikes }
		: record.summary;

// The attempt is over. Judge and keep it at once, and say how it ended. The
// window follows when the driver has seen where the rig stands.
export function conclude(sim: Simulator) {
	const { session: s } = sim;
	settle(sim, summaryOf(sim));
	if (s.driven !== "demonstration") say(s.outcome, s.failed ? "stop" : "done");
}
function settle(sim: Simulator, summary: Summary) {
	const { session: s, record, options } = sim;
	if (sim.finished) return;
	sim.finished = true;
	sim.instructor.finish(s, record);
	sim.earlier = archive(s, summary, sim.weather, options.traffic);
	sim.reward = judge(s, record, sim.weather);
}

const noStars = texts({
	whole: "",
	partly: "You joined part of the way, so this does not count for your stars. ",
	demonstration:
		"The instructor was driving, so this does not count for your stars. ",
});

const button = (id: string, text: string) =>
	`<button type="button" id="${id}">${t(text)}</button>`;
const main = (id: string, text: string) =>
	`<button type="button" id="${id}" class="action" autofocus>${t(text)}</button>`;

// One thing to do next stands out: go on in the exam, try again, answer why it
// worked, or move on to the next exercise.
function buttonsFor(sim: Simulator, asked: boolean) {
	const { session: s, exam, reward } = sim;
	const { run } = exam;
	if (run) {
		const last = run.rows.length === stages.length - 1;
		const text = last
			? "Final report"
			: s.failed
				? "Record and go on"
				: "Next part";
		return `${button("other", "Progress")}${button("again", "Try again")}${main("nextStage", text)}`;
	}
	const all = button("other", "All exercises");
	if (s.driven === "demonstration")
		return `${all}${main("again", "Now you drive")}`;
	if (s.driven === "partly")
		return `${all}${main("again", "Drive it from the start")}`;
	const next = reward?.next;
	if (reward?.question && !asked)
		return `${all}${button("again", "Try again")}${main("askWhy", "Do you know why?")}`;
	if (next && next !== s.course)
		return `${all}${button("again", "Try again")}${main("next", t`Next: ${nextStep(sim, next).title}`)}`;
	return `${all}${main("again", "Try again")}`;
}

export function openResult(sim: Simulator, asked = false, seen = sim.reward) {
	const { session: s, record, exam, windows } = sim;
	if (!s.outcome) return;
	const summary = summaryOf(sim);
	settle(sim, summary);
	const { reward } = sim;
	const { run } = exam;
	const facts = noStars[s.driven] + describeRun(sim);
	const lesson = s.road ? undefined : lessonOf(sim);
	const remarks = lesson?.text ?? remarksOf(s);
	windows.popup(
		s.driven === "demonstration" ? "That is how it looks" : s.outcome,
		`${s.failed && !run ? explain(s.course, s.outcome) : ""}
		${facts ? `<p>${facts}</p>` : ""}
		${s.driven === "demonstration" ? "" : remarks}
		${reward ? rewardPanel(reward, seen) : ""}
		${reward?.question && asked && !run ? button("askWhy", "Do you know why?") : ""}
		${record.moved ? `<button type="button" id="watchRun">${t("Watch my drive")}</button><details><summary>${t("All readings")}</summary>${readings(summary, sim.earlier)}</details>` : ""}
		${s.challenge && !run ? button("shuffle", "Try another starting position") : ""}
		<div class="row">${buttonsFor(sim, asked)}</div>`,
	);
	playPictures();
	const back = () => openResult(sim, asked);
	windows.lead("other", sim.showMenu, back);
	let answered = false;
	const answer = (right: boolean) => {
		answered = true;
		if (reward) sim.reward = recordAnswer(s.course, right, reward);
	};
	// The new star fills in front of the learner. A skipped question stays.
	const after = (skipped: boolean) =>
		openResult(sim, asked || skipped || answered, reward);
	windows.lead(
		"askWhy",
		() => openCheck(windows.popup, s.course, answer, () => after(true)),
		() => after(false),
	);
	on("again", () => {
		windows.close();
		sim.restart();
	});
	on("next", () => {
		if (reward?.next) nextStep(sim, reward.next).begin();
	});
	on("nextStage", () => exam.advance());
	on("shuffle", () => shuffle(sim));
	on("practise", () => {
		if (lesson?.stage) sim.instructor.begin(lesson.stage);
	});
	on("watchRun", () => sim.startReplay(() => openResult(sim)));
}
