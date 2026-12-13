import { type Course, courses } from "./course.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import type { Session } from "./session.ts";

export const stages = [
	"couple",
	"prepare",
	"corner",
	"drive",
	"uncouple",
] as const;
type Stage = (typeof stages)[number];
const brief: Record<Stage, string> = {
	couple:
		"Reverse to the drawbar, connect the trailer and complete the brake check.",
	prepare:
		"Inspect the combination, operate the lamps and confirm the driving position.",
	corner:
		"Request a spotter. Reverse into the side street and stop parallel to the kerb.",
	drive:
		"Stop at the line, observe the crossing, turn left and pull in on the right.",
	uncouple: "Secure the vehicles and complete the disconnection sequence.",
};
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
		return `${this.rows.length + 1} / ${stages.length}`;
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
const safe = (text: string) =>
	text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function report(rows: Mark[]) {
	const complete = rows.filter((r) => r.status === "complete").length;
	const clean = rows.filter(
		(r) => r.status === "complete" && !r.restarts && !r.errors,
	).length;
	const seconds = rows.reduce((n, r) => n + r.seconds, 0);
	const review =
		rows.find((r) => r.status !== "complete") ??
		rows.find((r) => r.restarts || r.errors);
	return `<div class="examStats"><span>Completed<b>${complete} / 5</b></span><span>First try<b>${clean} / 5</b></span><span>Time driving & checking<b>${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}</b></span></div>
 <ol class="examPlan">${rows
		.map((r, i) => {
			const facts = [
				r.restarts && `${r.restarts} restart${r.restarts === 1 ? "" : "s"}`,
				r.errors && `${r.errors} sequence error${r.errors === 1 ? "" : "s"}`,
				r.contacts &&
					`${r.contacts} contact stop${r.contacts === 1 ? "" : "s"}`,
				r.course === "corner" &&
					r.status !== "skipped" &&
					`${r.corrections} forward correction${r.corrections === 1 ? "" : "s"} on last try`,
			]
				.filter(Boolean)
				.join(" · ");
			return `<li class="${r.status === "complete" ? "done" : "revisit"}"><b>${i + 1}</b><div><strong>${courses[r.course].title}</strong><small>${safe(r.reason)}${facts ? ` · ${facts}` : ""}</small></div></li>`;
		})
		.join("")}</ol>
 <p class="footnote">First try means completed without a restart or sequence error. The driving section uses one junction. This practice report cannot certify road readiness.</p>
 <div class="row"><button id="leaveReport">Exercises</button>${review ? `<button id="retryPart" class="action" data-part="${review.course}">Practise · ${courses[review.course].title}</button>` : '<button class="action" id="repeatExam">Repeat exam</button>'}</div>`;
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
	popup: (title: string, html: string) => void;
	close: () => void;
	start: (course: Course, solo: boolean) => void;
	menu: () => void;
	session: () => Session;
};
function click(id: string, action: () => void) {
	const target = document.getElementById(id);
	if (target) target.onclick = action;
}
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
			"Mock exam report",
			report(rows) +
				(saved
					? ""
					: '<p class="footnote">Storage unavailable. This report is temporary.</p>'),
		);
		click("leaveReport", this.actions.menu);
		click("repeatExam", () => this.start());
		click("retryPart", () => {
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
		const index = current?.rows.length ?? 0;
		const listing = stages
			.map(
				(id, i) =>
					`<li class="${i < index ? (current?.rows[i].status === "complete" ? "done" : "revisit") : i === index ? "current" : ""}"><b>${i + 1}</b><div><strong>${courses[id].title}</strong><small>${i < index ? safe(current?.rows[i].reason ?? "") : brief[id]}</small></div></li>`,
			)
			.join("");
		this.actions.popup(
			current ? `Mock exam · ${current.progress}` : "BE mock exam",
			`
   <p>${current ? "Solo mode · Choose a stage result or resume driving." : "Five consecutive Solo exercises. Retry a stage or record its result and continue."}</p>
   <ol class="examPlan">${listing}</ol>
   <p class="footnote">Each stage starts in position. The junction stands in for a longer road drive. This is a practice sequence with a final report.${braked ? "" : " All stages will use the braked school box."}</p>
   <div class="examActions">${current ? `<button id="quitExam">Leave exam</button><button id="skipStage">${this.actions.session().outcome ? "Record result" : "Skip stage"}</button><button class="action" id="resumeExam">Resume</button>` : `<button id="examBack">Back</button>${previous ? '<button id="examLast">Last report</button>' : ""}<button class="action" id="startExam">Start exam</button>`}</div>`,
		);
		click("examBack", this.actions.menu);
		if (previous) click("examLast", () => this.review(previous));
		click("startExam", () => this.start());
		click("resumeExam", this.actions.close);
		click("skipStage", () => this.advance(true));
		click("quitExam", () => {
			this.actions.popup(
				"Leave mock exam?",
				'<p>Your exercise results stay in practice history. Leaving now discards the unfinished report.</p><div class="row"><button id="leaveNow">Leave exam</button><button id="stay" class="action">Continue exam</button></div>',
			);
			click("stay", this.actions.close);
			click("leaveNow", () => {
				this.run = undefined;
				this.actions.menu();
			});
		});
	}
}
