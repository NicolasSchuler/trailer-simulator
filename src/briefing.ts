import "./learning.css";
import { type Course, courses } from "./course.ts";
import { icon } from "./icons.ts";
import { t } from "./language.ts";
import {
	diagram,
	prefersStill,
	type Scene,
	scene,
	stepAt,
} from "./lesson-diagram.ts";
import { el, label, on } from "./page.ts";
import { sign } from "./signs.ts";
import { lessons, reasonFor, type Step } from "./teaching.ts";
import type { Popup } from "./windows.ts";

// How the lessons get on screen: an introduction before an exercise, the
// reason behind a sentence of the coach, and one question after a good run.

// --------------------------------------------------------- Moving pictures ---

const moving = `<i>${icon("pause")}</i>`;
const still = `<i>${icon("play")}</i>`;
// The button stops the movement for everyone who wants to look in peace.
export const picture = (id: Scene) =>
	`<div class="picture"><canvas data-scene="${id}" role="img" aria-label="${t(scene(id).about)}"></canvas>
	<button type="button" class="quiet" aria-label="${t("Pause the picture")}">${moving}</button></div>`;

// Start every lesson picture inside `root`. Each one stops by itself as soon
// as it has left the page. Steps light up while the picture shows them.
export function playPictures(root: ParentNode = el("content")) {
	const steps = root.querySelectorAll<HTMLElement>("[data-step]");
	root
		.querySelectorAll<HTMLCanvasElement>("canvas[data-scene]")
		.forEach((canvas, i) => {
			play(canvas, i ? [] : [...steps]);
		});
}
function play(canvas: HTMLCanvasElement, steps: HTMLElement[]) {
	const id = canvas.dataset.scene as Scene;
	const button = canvas.nextElementSibling as HTMLButtonElement;
	// Someone who asked for less motion gets the key moment as a still picture.
	let running = !prefersStill();
	let seconds = running ? 0 : scene(id).moment;
	let last = performance.now();
	let shown = 0; // width of the picture on screen
	const label = () => {
		button.innerHTML = running ? moving : still;
		button.setAttribute(
			"aria-label",
			t(running ? "Pause the picture" : "Play the picture"),
		);
	};
	const frame = (now: number) => {
		if (!canvas.isConnected) return;
		const width = canvas.clientWidth; // 0 while its section is closed
		if (width && running) seconds += Math.min(now - last, 100) / 1000;
		last = now;
		if (width && (running || width !== shown)) {
			shown = width;
			diagram(canvas, id, seconds, false);
			const current = stepAt(id, seconds);
			for (const step of steps)
				step.toggleAttribute("data-now", Number(step.dataset.step) === current);
		}
		requestAnimationFrame(frame);
	};
	button.onclick = () => {
		running = !running;
		label();
	};
	label();
	requestAnimationFrame(frame);
}

// Bring a closer look into sight, if it is not. On a phone it stands above or
// below the list.
export const reveal = (id: string) =>
	el(id).scrollIntoView({
		block: "nearest",
		behavior: prefersStill() ? "auto" : "smooth",
	});

// ------------------------------------------------------------ Introduction ---

export interface BriefingActions {
	start(): void;
	demo?(): void;
	skipNext(always: boolean): void;
	skipped?: boolean; // the learner has already ticked the box
	startLabel?: string;
	voice?: { on: boolean; choose(on: boolean): void }; // if the device has one
}

const step = ({ act, look, sign: name }: Step, i: number) =>
	`<li data-step="${i}"><i class="${name ? "sign" : "number"}">${name ? sign(name) : i + 1}</i>
	<p><b>${act}</b> <span>${look}</span></p></li>`;

export function openBriefing(
	popup: Popup,
	course: Course,
	{
		start,
		demo,
		skipNext,
		skipped = false,
		startLabel = "Start",
		voice,
	}: BriefingActions,
) {
	const lesson = lessons[course];
	const { slip, looks, fix } = lesson.mistake;
	popup(
		courses[course].title,
		`<div class="briefing">${picture(lesson.how)}
		<div class="plan"><p class="goal">${lesson.goal}</p>
		<ol class="steps">${lesson.steps.map(step).join("")}</ol></div>
		<p class="remember">${lesson.remember}</p>
		<div class="analogy"><h3>${lesson.picture.title}</h3><p>${lesson.picture.text}</p></div>
		</div>
		<details class="deeper" id="deeper"><summary>${t("Why it works, and the usual mistake")}</summary>
		<div class="briefing">${lesson.because ? picture(lesson.because) : ""}<div class="plan"><p class="goal">${lesson.why}</p>
		<ul class="steps">
		<li><i class="sign">${sign("caution")}</i><p><b>${slip}</b> <span>${looks}</span></p></li>
		<li><i class="sign">${sign("done")}</i><p><b>${t("Do this instead")}</b> <span>${fix}</span></p></li></ul></div>
		</div></details>
		<div class="pair">${voice ? `<label class="line"><input type="checkbox" id="speakLesson" ${voice.on ? "checked" : ""}>${t("Read the advice aloud")}</label>` : ""}
		<label class="line"><input type="checkbox" id="skipLesson" ${skipped ? "checked" : ""}>${t("Skip this introduction next time")}</label></div>
		<div class="row">${demo ? `<button type="button" id="showMe"><i>${icon("play")}</i>${t("Watch the demo")}</button>` : ""}<button type="button" class="action" id="startLesson" autofocus>${t(startLabel)}</button></div>`,
		"large",
	);
	const deeper = el<HTMLDetailsElement>("deeper");
	deeper.ontoggle = () => {
		if (deeper.open)
			deeper.scrollIntoView({ behavior: prefersStill() ? "auto" : "smooth" });
	};
	const box = el<HTMLInputElement>("skipLesson");
	box.onchange = () => skipNext(box.checked);
	if (voice) {
		const speak = el<HTMLInputElement>("speakLesson");
		speak.onchange = () => voice.choose(speak.checked);
	}
	if (demo) on("showMe", demo);
	on("startLesson", start);
	playPictures();
}

// -------------------------------------------------------------------- Why? ---

// The reason behind a title of the coach, for a small window. Call
// playPictures() once the markup is on the page.
export function explain(course: Course, title: string) {
	const lesson = lessons[course];
	const {
		why,
		hook,
		scene: id,
	} = reasonFor(course, title) ?? { why: lesson.why, hook: lesson.remember };
	return `<div class="reason"><p>${why}</p>${id ? picture(id) : ""}${hook ? `<p class="remember">${hook}</p>` : ""}</div>`;
}

// ------------------------------------------------------------ One question ---

// One tap answers it. Both ways the reason appears where the eye already is.
// The answer counts at once, however the window closes after that.
export function openCheck(
	popup: Popup,
	course: Course,
	answered: (understood: boolean) => void,
	done: () => void,
) {
	const { question, answers } = lessons[course].check;
	popup(
		"Do you know why?",
		`<p class="question" id="question">${question}</p>
		<ol class="answers" aria-labelledby="question">${answers
			.map(
				({ text }) =>
					`<li><button type="button">${text}</button><p role="status"></p></li>`,
			)
			.join("")}</ol>
		<div class="row"><small id="later" role="status"></small><button type="button" id="endCheck">${t("Skip")}</button></div>`,
	);
	const end = el("endCheck");
	end.onclick = done;
	const list = el("content").querySelector(".answers") as HTMLElement;
	const buttons = [...list.querySelectorAll("button")];
	const notes = [...list.querySelectorAll("p")];
	const reveal = (i: number, words: string) => {
		const { right, because } = answers[i];
		buttons[i].dataset.state = right ? "right" : "wrong";
		buttons[i].insertAdjacentHTML(
			"beforeend",
			right ? `<i class="sign">${sign("done")}</i>` : `<i>${icon("close")}</i>`,
		);
		notes[i].textContent = `${words} ${because}`;
		notes[i].scrollIntoView({ block: "nearest" });
	};
	buttons.forEach((button, chosen) => {
		button.onclick = () => {
			const understood = !!answers[chosen].right;
			answered(understood);
			for (const other of buttons) other.disabled = true;
			if (!understood) {
				const right = answers.findIndex((answer) => answer.right);
				reveal(right, t("This one is right."));
				label("later", "The question comes back tomorrow.");
			}
			reveal(chosen, t(understood ? "Yes." : "Not quite."));
			end.textContent = t("Continue");
			end.className = "action";
			end.focus();
		};
	});
}
