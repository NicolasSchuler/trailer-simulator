import { explain, openBriefing, playPictures } from "./briefing.ts";
import { type Course, courses } from "./course.ts";
import { t } from "./language.ts";
import { startAfresh } from "./new-start.ts";
import { on } from "./page.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import { mastery } from "./progress.ts";
import type { Simulator } from "./simulator.ts";
import { say } from "./toast.ts";

// Where the lessons meet the drive: an introduction before the first try of an
// exercise, and an answer to "Why?" at any time.

// Exercises that the learner wants to start without an introduction.
function skipped(): Course[] {
	const saved = readLocal("briefings");
	return Array.isArray(saved)
		? saved.filter((course) => Object.hasOwn(courses, course))
		: [];
}

export function introduce(sim: Simulator, course: Course) {
	sim.windows.close();
	const brief = !mastery(course).stars && !skipped().includes(course);
	sim.start(course, { quiet: brief });
	if (!brief) return;
	openLesson(sim);
	sim.windows.leaving = () => sim.greet();
}

function openLesson(sim: Simulator, startLabel?: string) {
	const { windows, session, instructor } = sim;
	const { course } = session;
	openBriefing(windows.popup, course, {
		start: windows.close,
		demo: sim.canWatch
			? () => {
					windows.leaving = undefined;
					windows.close();
					startAfresh(sim, () => sim.watch());
				}
			: undefined,
		startLabel,
		// Only backwards the eyes have no time for the card.
		voice: session.route.direction < 0 ? instructor.voice : undefined,
		skipped: skipped().includes(course),
		skipNext: (always) => {
			const others = skipped().filter((other) => other !== course);
			writeLocal("briefings", always ? [...others, course] : others);
		},
	});
}

// The reason behind the sentence that the coach is saying now, or the whole
// lesson. In Solo there is no running advice to explain, only the lesson.
export function explainNow(sim: Simulator, whole = false) {
	const { session: s, windows, exam } = sim;
	if (exam.run) {
		say("Explanations are back after the mock exam.");
		return;
	}
	if (whole || s.assessed || s.rigWork || s.inspecting || s.outcome)
		return openLesson(sim, "Back to driving");
	const { title } = sim.cue;
	windows.popup(
		title,
		`${explain(s.course, title)}
	<div class="row"><button type="button" id="lesson">${t("The whole lesson")}</button><button type="button" class="action" id="resume" autofocus>${t("Got it")}</button></div>`,
		"small",
	);
	playPictures();
	windows.lead(
		"lesson",
		() => openLesson(sim, "Back to driving"),
		() => explainNow(sim),
	);
	on("resume", windows.close);
}
