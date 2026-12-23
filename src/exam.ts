import { type Course, courses } from "./course.ts";
import { t, texts } from "./language.ts";
import { on } from "./page.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import type { Session } from "./session.ts";
import { sign } from "./signs.ts";
import type { Popup } from "./windows.ts";
import { counted, minutes, safe } from "./words.ts";

export const stages = [
	"couple",
	"prepare",
	"corner",
	"drive",
	"uncouple",
] as const;
type Stage = (typeof stages)[number];
const brief: Record<Stage, string> = texts({
	couple: "Reverse to the trailer, connect it and test its brake",
	prepare: "Walk around the rig, test the lamps, set seat and mirrors",
	corner: "Ask for a spotter, reverse into the side street, stop at the kerb",
	drive: "Stop at the line, watch the crossing, turn left and park",
	uncouple: "Secure both vehicles and disconnect the trailer",
});
const differences = texts([
	"In the test you may repeat the reverse once. Here you may repeat every part.",
	"The examiner picks two points of the safety check on the trailer. Here you go through all of them.",
	"The test drive takes at least 30 minutes, about half of it outside towns. Here it is a single junction.",
	"The examiner sees whether you look round and watch the traffic. The app only notices that you turned your view.",
]);
const realTest = () =>
	`<details><summary>${t("How the real test differs")}</summary><ul class="differences">${differences.map((text) => `<li>${text}</li>`).join("")}</ul></details>`;
interface Mark {
	course: Stage;
	status: "complete" | "retry" | "skipped";
	reason: string;
	restarts: number;
	contacts: number;
	corrections: number;
	errors: number;
	seconds: number;
}
export class MockExam {
	readonly rows: Mark[] = [];
	private restarts = 0;
	private errors = 0;
	private contacts = 0;
	private seconds = 0;
	get course(): Stage | undefined {
		return stages[this.rows.length];
	}
	get progress() {
		return t`Part ${this.rows.length + 1} of ${stages.length}`;
	}
	private matches(s: Session) {
		return (
			!!this.course && s.course === this.course && !s.challenge && s.assessed
		);
	}
	restart(s: Session) {
		if (!this.matches(s)) return;
		this.restarts++;
		this.errors += s.procedureErrors;
		this.contacts += s.strikes;
		this.seconds += s.elapsed;
	}
	advance(s: Session, skip = false) {
		const course = this.course;
		if (!course || !this.matches(s) || (!skip && !s.outcome)) return false;
		this.rows.push({
			course,
			status: !s.outcome
				? "skipped"
				: s.failed || s.strikes
					? "retry"
					: "complete",
			reason: s.outcome || "Skipped",
			restarts: this.restarts,
			errors: this.errors + s.procedureErrors,
			contacts: this.contacts + s.strikes,
			seconds: Math.round(this.seconds + s.elapsed),
			corrections: s.corrections,
		});
		this.restarts = this.errors = this.contacts = this.seconds = 0;
		return true;
	}
}
const clean = (r: Mark) => r.status === "complete" && !r.restarts && !r.errors;
type State = "done" | "again" | "now" | "open";
const part = (course: Stage, state: State, text: string, i: number) =>
	`<li${state === "now" ? " data-now" : ""}>${
		state === "done" || state === "again"
			? `<i class="sign">${sign(state === "done" ? "done" : "caution")}</i>`
			: `<i class="number">${i + 1}</i>`
	}<p><b>${courses[course].title}</b> <span>${text}</span></p></li>`;

export function report(rows: Mark[]) {
	const complete = rows.filter((r) => r.status === "complete").length;
	const seconds = rows.reduce((n, r) => n + r.seconds, 0);
	const review =
		rows.find((r) => r.status !== "complete") ?? rows.find((r) => !clean(r));
	const facts = (r: Mark) =>
		[
			safe(t(r.reason)),
			r.restarts && counted(r.restarts, "restart"),
			r.errors && counted(r.errors, "wrong step"),
			r.contacts && counted(r.contacts, "contact"),
			r.course === "corner" &&
				r.status !== "skipped" &&
				counted(r.corrections, "forward correction"),
		]
			.filter(Boolean)
			.join(" · ");
	return `<p>${t`You finished ${complete} of ${rows.length} parts, ${rows.filter(clean).length} of them on the first try, in ${minutes(seconds)} min.`}</p>
	<ol class="steps">${rows.map((r, i) => part(r.course, r.status === "complete" ? "done" : "again", facts(r), i)).join("")}</ol>
	${realTest()}
	<p class="footnote">${t("This is practice. Only your examiner can judge whether you are ready for the road.")}</p>
	<div class="row"><button type="button" id="leaveReport">${t("All exercises")}</button>${
		review
			? `<button type="button" id="retryPart" class="action" data-part="${review.course}" autofocus>${t`Practise: ${courses[review.course].title}`}</button>`
			: `<button type="button" class="action" id="repeatExam" autofocus>${t("Repeat the exam")}</button>`
	}</div>`;
}
function savedReport(): Mark[] | undefined {
	const data = readLocal("exam");
	if (!Array.isArray(data) || data.length !== stages.length) return;
	if (
		data.every(
			(r, i) =>
				r?.course === stages[i] &&
				["complete", "retry", "skipped"].includes(r.status) &&
				typeof r.reason === "string" &&
				[r.restarts, r.contacts, r.seconds, r.corrections, r.errors].every(
					(n) => Number.isSafeInteger(n) && n >= 0,
				),
		)
	)
		return data;
}
type ExamActions = {
	popup: Popup;
	close: () => void;
	// In the mode from before the exam, unless one is named.
	start: (course: Course, solo?: boolean) => void;
	menu: () => void;
	session: () => Session;
};
export class ExamDesk {
	run?: MockExam;
	private actions: ExamActions;
	constructor(actions: ExamActions) {
		this.actions = actions;
	}
	private start() {
		this.actions.close();
		this.run = new MockExam();
		this.actions.start(stages[0], true);
	}
	private review(rows: Mark[], saved = true) {
		this.actions.popup(
			"Your mock exam",
			(saved
				? ""
				: `<p class="footnote">${t("This browser cannot save the report.")}</p>`) +
				report(rows),
		);
		on("leaveReport", this.actions.menu);
		on("repeatExam", () => this.start());
		on("retryPart", () => {
			const course = document.getElementById("retryPart")?.dataset
				.part as Stage;
			this.actions.close();
			this.actions.start(course, false);
		});
	}
	advance(skip = false) {
		const run = this.run;
		if (!run?.advance(this.actions.session(), skip)) return;
		if (run.course) {
			this.actions.close();
			this.actions.start(run.course, true);
		} else {
			this.run = undefined;
			this.review(run.rows, writeLocal("exam", run.rows));
		}
	}
	open(braked: boolean) {
		const current = this.run;
		const previous = savedReport();
		const index = current?.rows.length ?? -1;
		// A part that is over waits for its record until the driver goes on.
		const { outcome, failed, strikes } = this.actions.session();
		const over = !!current && !!outcome;
		const listing = stages.map((course, i) => {
			const mark = current?.rows[i];
			const finished = over && i === index;
			const good = mark ? mark.status === "complete" : !failed && !strikes;
			const state =
				mark || finished
					? good
						? "done"
						: "again"
					: i === index + Number(over)
						? "now"
						: "open";
			const text = mark?.reason ?? (finished ? outcome : "");
			return part(course, state, text ? safe(t(text)) : brief[course], i);
		});
		const leave = `<button type="button" id="quitExam">${t("Leave the exam")}</button>`;
		const next =
			index + 1 < stages.length
				? t`Go to part ${index + 2}`
				: t("Final report");
		const buttons = current
			? over
				? `${leave}<button type="button" id="skipStage" class="action" autofocus>${next}</button>`
				: `${leave}<button type="button" id="skipStage">${t("Skip this part")}</button><button type="button" class="action" id="resumeExam" autofocus>${t("Continue")}</button>`
			: `<button type="button" id="examBack">${t("All exercises")}</button>${previous ? `<button type="button" id="examLast">${t("Last report")}</button>` : ""}<button type="button" class="action" id="startExam" autofocus>${t("Start the exam")}</button>`;
		this.actions.popup(
			current
				? t`Mock exam, part ${index + 1} of ${stages.length}`
				: "Mock exam",
			`<p>${t(current ? "You drive on your own. The report comes at the end." : "Five parts in a row, on your own: no hints, no map, no rewind. You can repeat a part, but the report will show it.")}</p>
			<ol class="steps">${listing.join("")}</ol>
			${current ? "" : realTest()}
			${braked ? "" : `<p class="footnote">${t("The exam uses the braked box trailer of the driving school.")}</p>`}
			<div class="row">${buttons}</div>`,
		);
		on("examBack", this.actions.menu);
		if (previous) on("examLast", () => this.review(previous));
		on("startExam", () => this.start());
		on("resumeExam", this.actions.close);
		on("skipStage", () => this.advance(true));
		on("quitExam", () => {
			this.actions.popup(
				"Leave the mock exam?",
				`<p>${t("Your drives stay in the logbook. The report of this exam is lost.")}</p><div class="row"><button type="button" id="leaveNow">${t("Leave")}</button><button type="button" id="stay" class="action" autofocus>${t("Stay")}</button></div>`,
				"small",
			);
			on("stay", this.actions.close);
			on("leaveNow", () => {
				this.run = undefined;
				this.actions.start(this.actions.session().course);
				this.actions.menu();
			});
		});
	}
}
