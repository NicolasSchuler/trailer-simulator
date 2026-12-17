import { type Course, courses } from "./course.ts";
import {
	type Alert,
	additionalExercise,
	assessSegment,
	diagnose,
	forecast,
	lessons,
	type Performance,
	progress,
	recommend,
	restoreProgress,
	type Stage,
	segment,
	setLength,
	stages,
} from "./instructor-training.ts";
import { cueFor, cues } from "./local-cues.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import type { Recording } from "./recording.ts";
import { phase } from "./replay-analysis.ts";
import { coaching, type Session } from "./session.ts";

type Cue = ReturnType<typeof coaching>;
const bank =
	import.meta.env &&
	import.meta.env.MODE !== "pages" &&
	import.meta.env.MODE !== "desktop"
		? Object.values(
				import.meta.glob<Record<string, string>>(
					"../output/coach-voice/local.json",
					{ eager: true, import: "default" },
				),
			)[0]
		: undefined;
interface Controls {
	popup(title: string, html: string): void;
	close(): void;
	brake(): void;
	rewind(): void;
	start(course?: Course): Session;
}
interface Preferences {
	help: "adaptive" | "full" | "quiet";
	voice: boolean;
	pause: boolean;
}
interface Drill {
	stage: Stage;
	end: number;
	scores: boolean[];
}
const get = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
	document.getElementById(id) as T;

function storedPreferences(): Preferences {
	const saved = readLocal("instructor") as Partial<Preferences> | null;
	return {
		help:
			saved?.help === "quiet" || saved?.help === "full"
				? saved.help
				: "adaptive",
		voice: saved?.voice === true,
		pause: saved?.pause !== false,
	};
}

function englishVoice() {
	if (
		typeof speechSynthesis === "undefined" ||
		typeof SpeechSynthesisUtterance === "undefined"
	)
		return;
	const voices = speechSynthesis
		.getVoices()
		.filter((v) => v.localService && /^en(-|_|$)/i.test(v.lang));
	return voices.find((v) => v.lang === "en-GB") ?? voices[0];
}

function standardCorner(s: Session) {
	return s.course === "corner" && !s.challenge;
}
function live(s: Session) {
	return (
		!s.assessed && !s.watching && !s.outcome && !s.rigWork && !s.inspecting
	);
}

export class Instructor {
	private controls: Controls;
	private prefs = storedPreferences();
	private log = restoreProgress(readLocal("drillHistory"));
	private drill?: Drill;
	private archived?: Session;
	private warning?: Alert;
	private voiced = "";
	private voiceTime = -Infinity;
	private scanTime = -Infinity;
	private pausedRisk?: string;
	private speaking = false;
	private utterance?: SpeechSynthesisUtterance;
	private speechToken = 0;
	private speechTimer?: ReturnType<typeof setTimeout>;
	private clip?: HTMLAudioElement;
	private persisted = true;

	constructor(controls: Controls) {
		this.controls = controls;
		if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();
	}
	silence() {
		this.speechToken++;
		clearTimeout(this.speechTimer);
		this.clip?.pause();
		if (
			typeof speechSynthesis !== "undefined" &&
			(this.speaking || speechSynthesis.speaking || speechSynthesis.pending)
		)
			speechSynthesis.cancel();
		this.utterance = undefined;
		this.speaking = false;
	}
	private say(text: string): boolean {
		const voice = englishVoice();
		if (!voice) {
			const key = cueFor(text);
			const source = key && bank?.[key];
			if (!source?.startsWith("data:audio/mp4;base64,")) return false;
			this.silence();
			this.clip ??= new Audio();
			this.clip.src = source;
			void this.clip.play().catch((err) => {
				if (err instanceof DOMException && err.name === "AbortError") return;
				const info = get("voiceInfo");
				if (info)
					info.textContent =
						"Audio could not start. Press Test voice to retry.";
			});
			return true;
		}
		const hadSpeech =
			this.speaking || speechSynthesis.speaking || speechSynthesis.pending;
		this.silence();
		const token = this.speechToken;
		const utterance = new SpeechSynthesisUtterance(text);
		utterance.voice = voice;
		utterance.lang = voice.lang;
		const done = () => {
			if (this.utterance === utterance) {
				this.utterance = undefined;
				this.speaking = false;
			}
		};
		utterance.onend = done;
		utterance.onerror = done;
		this.utterance = utterance;
		this.speaking = true;
		const speak = () => {
			if (token !== this.speechToken) return;
			speechSynthesis.speak(utterance);
		};
		if (hadSpeech) this.speechTimer = setTimeout(speak, 0);
		else speak();
		return true;
	}

	private remember(row: Performance) {
		this.log = [row, ...this.log.slice(0, 29)];
		this.persisted = writeLocal("drillHistory", this.log);
	}

	finish(s: Session, record: Recording) {
		this.silence();
		if (this.archived === s || this.drill) return;
		const row = diagnose(s, record);
		if (row) this.remember(row);
		this.archived = s;
	}
	reset(s: Session, record: Recording) {
		this.finish(s, record);
		this.archived = undefined;
		this.drill = undefined;
		this.clearAlerts();
	}
	private clearAlerts() {
		this.voiceTime = this.scanTime = -Infinity;
		this.voiced = "";
		this.warning = undefined;
		this.pausedRisk = undefined;
		this.silence();
	}
	private level(stage: Stage) {
		if (this.prefs.help === "full") return 0;
		if (this.prefs.help === "quiet") return 2;
		const successes = progress(this.log, stage).streak;
		return successes >= 4 ? 2 : successes >= 2 ? 1 : 0;
	}
	// The driver-facing cue may fade. The reference used for scoring,
	// replay and comparisons always comes from the original coaching model.
	cue(s: Session, base: Cue): Cue {
		if (!live(s)) return base;
		const prefix = this.drill
			? `${this.drill.scores.length + 1}/${setLength} · `
			: "";
		const cue = { ...base, title: prefix + base.title };
		if (this.warning && s.speed && !s.contact) {
			const { title, detail, keepAim } = this.warning;
			const visible =
				keepAim &&
				(!standardCorner(s) ||
					this.level(this.drill?.stage ?? phase(s.route, s.sample.distance)) ===
						0);
			return {
				...base,
				title: prefix + title,
				detail,
				aim: visible ? base.aim : null,
			};
		}
		if (!standardCorner(s) || base.part < 0 || base.aim === null) return cue;
		const q = s.sample.distance;
		const stage = this.drill?.stage ?? phase(s.route, q);
		const level = this.level(stage);
		if (level > 0) {
			cue.aim = null;
			cue.detail =
				level === 1
					? lessons[stage].cue
					: "Try this stage by eye. Compare the trailer edges and check the kerb.";
		} else if (
			q > s.route.follow - 0.42 &&
			q < s.route.follow + 0.12 &&
			s.steer >= 0 &&
			base.aim < s.steer
		) {
			cue.detail =
				"Unwind towards the left. With a bend already in place, straight wheels still let it grow.";
		}
		return cue;
	}

	private speakCue(s: Session) {
		if (!this.prefs.voice) return;
		const cue = coaching(s);
		const urgent =
			!!this.warning ||
			!!s.contact ||
			cue.part < 0 ||
			cue.title.startsWith("Stop");
		let id = this.warning?.title ?? cue.title;
		let text = this.warning?.voice ?? cue.detail;
		if (!urgent && standardCorner(s) && this.prefs.help === "quiet") return;
		if (!urgent && standardCorner(s) && cue.aim !== null) {
			const q = s.sample.distance;
			const level = this.level(this.drill?.stage ?? phase(s.route, q));
			if (level === 2) return;
			if (q < s.route.turnIn - 1) text = cues.approach;
			else if (q < s.route.turnIn) {
				id = "Opening ahead";
				text = cues.opening;
			} else if (
				q >= s.route.follow - 0.55 &&
				q < s.route.follow + 0.12 &&
				s.steer >= 0 &&
				cue.aim < s.steer
			) {
				id = "Change steering";
				text = cues.unwind;
			} else
				text =
					cue.part === 1
						? cues.point
						: cue.part === 2
							? cues.follow
							: cues.straighten;
		}
		if (
			s.course === "drive" &&
			(cue.title === "Check the crossing" ||
				cue.title === "Check the main road")
		)
			id = text;
		if (id === this.voiced || (!urgent && s.elapsed - this.voiceTime < 1.6))
			return;
		if (!this.say(text)) return;
		this.voiced = id;
		this.voiceTime = s.elapsed;
	}

	update(s: Session, record: Recording, _challenge?: boolean) {
		if (
			this.drill &&
			s.outcome &&
			!s.assessed &&
			!s.watching &&
			!s.rigWork &&
			!s.inspecting
		) {
			const result = assessSegment(s, this.drill.end);
			if (result) {
				this.completed(s, this.drill, result);
				return;
			}
		}
		if (!live(s)) return;
		if (s.elapsed < this.scanTime) this.clearAlerts();
		if (this.drill) {
			const result = assessSegment(s, this.drill.end);
			if (result) {
				this.completed(s, this.drill, result);
				return;
			}
		}
		if (s.elapsed - this.scanTime < 0.08) return;
		this.scanTime = s.elapsed;
		this.warning = forecast(s);
		// Stopping under the instructor brake temporarily shortens the
		// forecast. Rearm only after the learner actually moves clear.
		if (!this.warning && !s.instructorBrake && Math.abs(s.speed) > 0.2)
			this.pausedRisk = undefined;
		const risk = this.warning?.title.startsWith("Bend ")
			? "bend"
			: this.warning?.title;
		if (
			this.warning?.pause &&
			this.prefs.pause &&
			this.pausedRisk !== risk &&
			!s.instructorBrake
		) {
			this.pausedRisk = risk;
			this.warningDialog(s, this.warning, record.ready);
			return;
		}
		if (s.speed || s.contact || this.voiced) this.speakCue(s);
	}

	private warningDialog(s: Session, risk: Alert, ready: boolean) {
		const rewind = ready && s.canRewind && !!s.history.length;
		this.controls.popup(
			"Instructor pause",
			`
			<section class="teaching">
			<strong>${risk.title}</strong>
			<p>${risk.detail}</p>
			<p class="footnote">The simulation is paused. Release the controls. The instructor will brake on return. Hold the brake or accelerate to take over.</p>
			<label><input id="keepPausing" type="checkbox" checked> Pause again for new risks</label>
			<div class="row">${rewind ? '<button id="lessonRewind">Rewind</button>' : ""}<button id="lessonResume" class="action">Resume braking</button></div>
			</section>`,
		);
		if (this.prefs.voice) this.say(risk.voice);
		this.voiced = risk.title;
		this.voiceTime = s.elapsed;
		get<HTMLInputElement>("keepPausing").onchange = (e) => {
			this.prefs.pause = (e.target as HTMLInputElement).checked;
			writeLocal("instructor", this.prefs);
		};
		get("lessonResume").onclick = () => {
			this.silence();
			this.controls.brake();
			this.controls.close();
		};
		if (rewind)
			get("lessonRewind").onclick = () => {
				this.clearAlerts();
				get("lessonResume").remove();
				this.controls.close();
				this.controls.rewind();
			};
	}

	private begin(stage: Stage, scores: boolean[]) {
		this.silence();
		this.controls.close();
		const s = this.controls.start("corner");
		const { start, end } = segment(s.route, stage, scores.length);
		s.demo(start);
		s.takeOver();
		this.drill = { stage, end, scores };
	}

	private completed(
		s: Session,
		drill: Drill,
		result: NonNullable<ReturnType<typeof assessSegment>>,
	) {
		const { stage } = drill;
		const scores = [...drill.scores, result.passed];
		const done = scores.length === setLength;
		const count = scores.filter(Boolean).length;
		this.remember({ [stage]: result.passed });
		this.drill = undefined;
		this.archived = s;
		this.clearAlerts();
		const caption = done
			? `Set complete · ${count} of ${setLength} on target`
			: `Repetition ${scores.length} of ${setLength}`;
		this.controls.popup(
			caption,
			`
			<section class="teaching">
			<strong>${lessons[stage].title} · ${result.passed ? "On target" : "Try again"}</strong>
			<div aria-hidden="true" class="repTrack">${Array.from({ length: setLength }, (_, i) => `<b class="${i >= scores.length ? "" : scores[i] ? "hit" : "miss"}"></b>`).join("")}</div>
			<p>${result.text}</p>
			<dl class="repStats">
				<div><dt>Bend error</dt><dd>${Math.abs(result.delta).toFixed(1)}°</dd></div>
				<div><dt>Heading error</dt><dd>${result.heading.toFixed(1)}°</dd></div>
				<div><dt>Axle offset</dt><dd>${result.offset.toFixed(2)} m</dd></div>
			</dl>
			<p class="footnote">Compared at the same position along the example. Practice targets are 6° of bend error, 8° of trailer heading error and 0.55 m of sideways offset. Contact or a pull-up ends the repetition.</p>
			<p class="footnote">${count} of ${scores.length} on target. ${done ? "Try the whole corner next." : "Choosing Continue drive ends the set."}</p>
			<div class="row"><button id="endDrill">Continue drive</button><button id="nextRep" class="action">${done ? "Full reverse left" : "Next repetition"}</button></div>
			</section>`,
		);
		get("nextRep").onclick = () => {
			if (done) {
				this.controls.close();
				this.controls.start("corner");
			} else this.begin(stage, scores);
		};
		get("endDrill").onclick = () => this.controls.close();
		get("nextRep").focus({ preventScroll: true });
	}

	open() {
		const choice = recommend(this.log);
		const other = additionalExercise(readLocal("history"));
		const order = [choice, ...stages.filter((s) => s !== choice)];
		this.controls.popup(
			"Driving instructor",
			`
		<section class="teaching">
			<label class="assistLevel">Guidance in Reverse left
				<select id="helpLevel">
					<option value="adaptive">Adaptive</option>
					<option value="full">Full cues</option>
					<option value="quiet">By eye</option>
				</select>
			</label>
			<p class="footnote" id="levelNote"></p>
			<label><input type="checkbox" id="pauseEarly" ${this.prefs.pause ? "checked" : ""}> Pause before a predicted mistake</label>
			<div class="voiceRow"><label><input id="speakCues" type="checkbox" ${this.prefs.voice ? "checked" : ""}> Spoken cues</label>
				<button type="button" id="tryVoice">Test voice</button>
			</div>
			<p class="footnote" id="voiceInfo" role="status"></p>
			<hr>
			<h3>Personal practice · Reverse left</h3>
			<p class="footnote">Start a new Guided drive with ten short repetitions. Each begins just before the steering change. Results count the last eight tries per stage.</p>
			${order
				.map((stage) => {
					const score = progress(this.log, stage);
					const tip = score.total
						? `${score.total - score.misses} of ${score.total} close to the example`
						: "No attempts yet";
					return `<button class="lesson" data-lesson="${stage}">
				<b>${lessons[stage].title}</b><span>${tip}</span>
				<small>${stage === choice ? "Suggested · " : ""}Start 10 →</small>
				</button>`;
				})
				.join("")}
			${other ? `<p class="footnote">${other.reason}</p><button id="extraPractice">Practise · ${courses[other.course].title} →</button>` : ""}
			<details><summary>How the instructor chooses</summary>
				<p class="footnote">The first noticeable departure from the example points to a stage to practise. Repeated misses carry more weight. A clean run helps restore confidence. The examples describe one possible path. Different successful lines may also work.</p>
			</details>
			<div class="row"><span id="saveTeacher" role="status"></span><button class="action" id="returnToDrive">Back to drive</button></div>
		</section>`,
		);
		const note = get("levelNote");
		const mode = get<HTMLSelectElement>("helpLevel");
		const check = get<HTMLInputElement>("speakCues");
		const pause = get<HTMLInputElement>("pauseEarly");
		mode.value = this.prefs.help;
		function explain() {
			note.textContent =
				mode.value === "adaptive"
					? "Two clean tries in a stage hide its steering target. Four also fade spoken prompts. A miss restores help. Solo always runs without coaching."
					: mode.value === "quiet"
						? "Practise Reverse left without steering targets. Spoken warnings remain available in Guided."
						: "Keep the prompts and steering targets in Guided. You can hide the targets in Practice settings.";
		}
		explain();
		const status = get("saveTeacher");
		status.textContent = this.persisted
			? "Guided only · Changes apply now"
			: "Progress stays in this tab.";
		const change = () => {
			this.prefs = {
				help: mode.value as Preferences["help"],
				voice: check.checked,
				pause: pause.checked,
			};
			if (!this.prefs.voice) this.silence();
			status.textContent = writeLocal("instructor", this.prefs)
				? "Saved in this browser"
				: "Applied in this tab";
			explain();
		};
		mode.onchange = check.onchange = pause.onchange = change;
		const preview = get("tryVoice");
		const info = get("voiceInfo");
		const voices = () => {
			const voice = englishVoice();
			check.disabled = preview.disabled = !voice && !bank?.preview;
			info.textContent = voice
				? `On-device English voice · ${voice.name}`
				: bank?.preview
					? "Offline English cues · Key steering prompts and warnings. Read the coach for details."
					: "Spoken cues need a local English voice. Text coaching is available.";
		};
		voices();
		if (typeof speechSynthesis !== "undefined") {
			speechSynthesis.addEventListener("voiceschanged", voices);
			check
				.closest("dialog")
				?.addEventListener(
					"close",
					() => speechSynthesis.removeEventListener("voiceschanged", voices),
					{ once: true },
				);
		}
		preview.onclick = () => this.say(cues.preview);
		for (const stage of stages) {
			const button = document.querySelector<HTMLButtonElement>(
				`[data-lesson="${stage}"]`,
			);
			if (button) button.onclick = () => this.begin(stage, []);
		}
		if (other)
			get("extraPractice").onclick = () => {
				this.silence();
				this.controls.close();
				this.controls.start(other.course);
			};
		get("returnToDrive").onclick = () => {
			this.silence();
			this.controls.close();
		};
	}
}
