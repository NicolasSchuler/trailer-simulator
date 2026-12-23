import { type Cue, coaching } from "./coaching.ts";
import { controlWords } from "./control-words.ts";
import type { Course } from "./course.ts";
import { check, radios } from "./fields.ts";
import {
	type Alert,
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
import { decimal, inGerman, shown, t } from "./language.ts";
import { cueFor, cues } from "./local-cues.ts";
import { firstMistake, mistakeIn } from "./mistakes.ts";
import { el, label, on } from "./page.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import type { Recording } from "./recording.ts";
import { phase, standardCorner } from "./replay-analysis.ts";
import type { Session } from "./session.ts";
import { sign } from "./signs.ts";
import { reasonFor } from "./teaching.ts";
import { say } from "./toast.ts";
import type { Popup } from "./windows.ts";
import { lower } from "./words.ts";

const bank =
	!inGerman() &&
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
	popup: Popup;
	// Opens a window that nobody has asked for.
	interrupt(open: () => void): void;
	// Runs once when the window that is open now goes away.
	leaving(action?: () => void): void;
	close(): void;
	brake(): void;
	rewind(): void;
	start(course?: Course): Session;
	// Take over the example at one of its samples.
	join(sample: number): void;
	// Start an exercise with its introduction, if it is new to the learner.
	introduce(course: Course): void;
	// Back to the choice of drills, with the result of the last one.
	drills(stage: Stage, result: string): void;
}
interface Preferences {
	help: "adaptive" | "full" | "quiet";
	voice: boolean;
	pause: boolean;
	alone: Stage[]; // moments that the learner steers without the amber mark
}
interface Drill {
	stage: Stage;
	end: number;
	scores: boolean[];
}
const helpLevels = [
	["adaptive", "As needed"],
	["full", "Always"],
	["quiet", "Never"],
] as const;
const helpNotes: Record<Preferences["help"], string> = {
	adaptive:
		"An amber mark in the steering gauge shows a good angle. In Reverse left it goes away after two good tries, and the words after four. A miss brings them back.",
	full: "An amber mark in the steering gauge always shows a good angle.",
	quiet:
		"No amber mark. The coach says which way to turn, but in Reverse left you steer by eye. Warnings before a contact stay on.",
};

function storedPreferences(): Preferences {
	const saved = readLocal("instructor") as Partial<Preferences> | null;
	return {
		help:
			saved?.help === "quiet" || saved?.help === "full"
				? saved.help
				: "adaptive",
		voice: saved?.voice === true,
		pause: saved?.pause !== false,
		alone: stages.filter((stage) => saved?.alone?.includes?.(stage)),
	};
}

function localVoice() {
	if (
		typeof speechSynthesis === "undefined" ||
		typeof SpeechSynthesisUtterance === "undefined"
	)
		return;
	const voices = speechSynthesis
		.getVoices()
		.filter(
			(v) =>
				v.localService &&
				(inGerman() ? /^de(-|_|$)/i : /^en(-|_|$)/i).test(v.lang),
		);
	const best = inGerman() ? "de-DE" : "en-GB";
	return voices.find((v) => v.lang === best) ?? voices[0];
}

const guided = (s: Session) =>
	!s.assessed && !s.watching && !s.rigWork && !s.inspecting;
const live = (s: Session) => guided(s) && !s.outcome;
// Before the trailer's wheel reaches the opening there is nothing to steer yet.
const approaching = ({ sample, route }: Session) =>
	sample.distance < route.turnIn - 0.04;
const lookFirst = 2600; // ms for the mirrors, before a window covers them

export class Instructor {
	private controls: Controls;
	private prefs = storedPreferences();
	private log = restoreProgress(readLocal("drillHistory"));
	private drill?: Drill;
	private judged = new WeakSet<Session>(); // no attempt counts twice
	private warning?: Alert;
	private voiced = "";
	private voiceTime = -Infinity;
	private scanTime = -Infinity;
	private pausedRisk?: string;
	private explained = false; // why this attempt needs so many corrections
	private stops = new Map<string, number>(); // windows in this attempt
	private over?: { cue: Cue; at: number; open: () => void }; // a drill
	private speaking = false;
	private utterance?: SpeechSynthesisUtterance;
	private speechToken = 0;
	private speechTimer?: ReturnType<typeof setTimeout>;
	private clip?: HTMLAudioElement;
	private clipBlocked = false;
	saved = true; // this browser keeps the results of the drills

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
		const voice = localVoice();
		if (!voice) {
			if (this.clipBlocked) return false;
			const key = cueFor(text);
			const source = key && bank?.[key];
			if (!source?.startsWith("data:audio/mp4;base64,")) return false;
			this.silence();
			this.clip ??= new Audio();
			this.clip.src = source;
			void this.clip.play().catch((err) => {
				if (err instanceof DOMException && err.name === "AbortError") return;
				this.clipBlocked = true;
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
		this.saved = writeLocal("drillHistory", this.log);
	}

	// From the first metre of a try until its window has opened.
	get drilling() {
		return !!(this.drill || this.over);
	}
	// A try says itself how it went, also when it ends inside the target. Then
	// there is no window with the result.
	holdsResult(s: Session) {
		return this.drilling || s.halted;
	}
	finish(s: Session, record: Recording) {
		this.silence();
		if (this.judged.has(s) || this.drill) return;
		// Whoever has left it half-way may come back and drive it to the end.
		const row = diagnose(s, record);
		if (!row) return;
		this.remember(row);
		this.judged.add(s);
	}
	reset(s: Session, record: Recording) {
		this.finish(s, record);
		this.drill = undefined;
		this.over = undefined;
		this.stops.clear();
		this.explained = false;
		this.clearAlerts();
	}
	// Say it once when the amber mark goes away. Without a word it looks like a
	// fault. Returns whether it was time to say so.
	announceFading(s: Session) {
		const { prefs } = this;
		if (!standardCorner(s) || !guided(s) || prefs.help !== "adaptive")
			return false;
		const before = prefs.alone;
		prefs.alone = stages.filter((stage) => this.level(stage) > 0);
		writeLocal("instructor", prefs);
		if (prefs.alone.every((stage) => before.includes(stage))) return false;
		say(
			"Two good tries. Where you are sure, the amber mark now stays away.",
			"done",
			{
				label: "Keep it",
				act: () => {
					prefs.help = "full";
					writeLocal("instructor", prefs);
				},
			},
		);
		return true;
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
		if (this.over) return this.over.cue;
		const prefix = this.drill
			? `${this.drill.scores.length + 1}/${setLength} · `
			: "";
		const cue = { ...base, title: prefix + base.title };
		// "Stop" and the way out of a mistake need no second opinion.
		if (base.stop || (base.way && base.part < 0)) return cue;
		if (!base.way && this.warning && s.speed && !s.contact) {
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
				wheel: visible ? base.wheel : undefined,
			};
		}
		if (!standardCorner(s) || base.part < 0 || base.aim === null) return cue;
		const q = s.sample.distance;
		const stage = this.drill?.stage ?? phase(s.route, q);
		const level = this.level(stage);
		if (level > 0) {
			cue.aim = null;
			cue.wheel = undefined;
			// The way to the opening stays: it says when to begin.
			if (!approaching(s))
				cue.detail =
					level === 1
						? lessons[stage].cue
						: "Try this stage by eye. Compare the trailer edges and check the kerb.";
			else if (base.way)
				cue.detail = "Go slowly and watch the trailer in the mirror.";
		} else if (
			!base.way &&
			q > s.route.follow - 0.42 &&
			q < s.route.follow + 0.12 &&
			s.steer >= 0 &&
			base.aim < s.steer
		) {
			cue.detail =
				"Steer left {with steerLeft}, through the centre. The bend keeps growing even with straight wheels.";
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
		// Ears cannot see the gauge, so say which way the wheel has to turn.
		const { wheel = "" } = cue;
		const kept = [t("Keep the wheel straight."), t("Hold the wheel there.")];
		const turn = kept.includes(wheel) ? "" : wheel;
		let text = this.warning?.voice ?? `${turn} ${t(cue.detail)}`.trim();
		if (!urgent && standardCorner(s) && this.prefs.help === "quiet") return;
		const looking = cue.title === "Look round first";
		if (!urgent && !looking && standardCorner(s) && cue.aim !== null) {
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
		if (!this.say(controlWords(t(text)))) return;
		this.voiced = id;
		this.voiceTime = s.elapsed;
	}

	update(s: Session, record: Recording) {
		if (this.over) {
			if (performance.now() < this.over.at) return;
			const { open } = this.over;
			this.over = undefined;
			return this.controls.interrupt(open);
		}
		if (this.drill && guided(s)) {
			const result = assessSegment(s, this.drill.end);
			if (result) return this.completed(s, this.drill, result);
		}
		if (!live(s)) return;
		if (s.elapsed < this.scanTime) this.clearAlerts();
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
			const { warning } = this;
			this.controls.interrupt(() =>
				this.warningDialog(s, warning, record.ready),
			);
			return;
		}
		const stuck = standardCorner(s) && !this.drill && s.corrections >= 2;
		if (stuck && !s.speed && this.prefs.pause && !this.explained)
			return this.controls.interrupt(() => this.secondCorrection(record));
		if (s.speed || s.contact || this.voiced) this.speakCue(s);
	}

	// Pulling forward twice is allowed. But then the cause lies further back, and
	// another try would only repeat it.
	private secondCorrection(record: Recording) {
		const { controls } = this;
		const mistake = record.ready ? firstMistake(record) : undefined;
		this.explained = true;
		controls.popup(
			"Pulled forward twice",
			`<p>${mistake ? t(mistake.seen) : t("That is allowed, and one more is too. Mostly the bend got too big because the wheel went left too late.")}</p>
			<p class="remember">${t(mistake?.next ?? "Steer left as soon as you see the side of the trailer in the left mirror.")}</p>
			<div class="row"><button type="button" id="lessonResume">${t("Carry on")}</button><button type="button" id="practise" class="action" autofocus>${t("Practise this moment")}</button></div>`,
			"small",
		);
		controls.leaving(controls.brake);
		on("practise", () => this.begin(mistake?.stage ?? "follow"));
		on("lessonResume", controls.close);
	}

	private warningDialog(s: Session, risk: Alert, ready: boolean) {
		const { controls, prefs } = this;
		const rewind = ready && s.canRewind && !!s.history.length;
		const title = risk.title.replace("Risk · ", "");
		const times = (this.stops.get(title) ?? 0) + 1;
		this.stops.set(title, times);
		// A number says how bad it is. The cause says what to change.
		const mistake = mistakeIn(s);
		const cause = risk.title.startsWith("Bend ") ? mistake : undefined;
		const seen = t(cause?.seen ?? risk.detail);
		const next = cause ? t(cause.next) : reasonFor(s.course, risk.title)?.why;
		const again = times > 1 && standardCorner(s) && !this.drill;
		controls.popup(
			"Stop for a moment",
			`<div class="notice"><i class="sign">${sign("caution")}</i><div><h3>${shown(title)}</h3><p>${seen}</p></div></div>
			${next ? `<p>${next}</p>` : ""}
			${again ? `<p><button type="button" id="practise">${t("Practise this moment")}</button></p>` : ""}
			<p class="footnote">${t(rewind ? "If you carry on, I hold the brake until you use a pedal." : "I hold the brake until you use a pedal.")}</p>
			${check("pauseEarly", true, "Stop me again before the next mistake")}
			<div class="row">${
				rewind
					? `<button type="button" id="lessonResume">${t("Carry on")}</button><button type="button" id="lessonRewind" class="action" autofocus>${t("Rewind 3 seconds")}</button>`
					: `<button type="button" id="lessonResume" class="action" autofocus>${t("Carry on")}</button>`
			}</div>`,
			"small",
		);
		// However the window closes, the instructor's foot is on the brake.
		controls.leaving(() => {
			this.silence();
			controls.brake();
		});
		if (prefs.voice) this.say(t(risk.voice));
		this.voiced = risk.title;
		this.voiceTime = s.elapsed;
		const box = el("content").querySelector("input") as HTMLInputElement;
		box.onchange = () => {
			prefs.pause = box.checked;
			writeLocal("instructor", prefs);
		};
		const stage = mistake?.stage ?? phase(s.route, s.sample.distance);
		on("practise", () => this.begin(stage));
		on("lessonResume", controls.close);
		on("lessonRewind", () => {
			this.clearAlerts();
			controls.leaving(undefined);
			controls.close();
			controls.rewind();
		});
	}

	// ---------------------------------------------------------------- Drills ---

	get weakest() {
		return recommend(this.log);
	}
	tries(stage: Stage) {
		return progress(this.log, stage);
	}
	begin(stage: Stage, scores: boolean[] = []) {
		this.silence();
		this.controls.close();
		const { route } = this.controls.start("corner");
		const { start, end } = segment(route, stage, scores.length);
		this.controls.join(start);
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
		this.judged.add(s);
		this.clearAlerts();
		const { controls } = this;
		const verdict = result.passed ? "Spot on" : "Not quite yet";
		const summary = t`${count} of ${scores.length} close to the example`;
		const open = () => {
			controls.popup(
				done ? summary : verdict,
				`<ol class="tries" aria-label="${t`${count} of ${scores.length} tries were close`}">${Array.from({ length: setLength }, (_, i) => `<li data-state="${i >= scores.length ? "open" : scores[i] ? "hit" : "miss"}"></li>`).join("")}</ol>
			<p>${t(result.text)}</p>
			<details><summary>${t("All readings")}</summary><dl class="facts">
				<div><dt>${t("Bend")}</dt><dd>${t`${decimal(Math.abs(result.delta), 1)}° off`}</dd></div>
				<div><dt>${t("Direction of the trailer")}</dt><dd>${t`${decimal(result.heading, 1)}° off`}</dd></div>
				<div><dt>${t("Sideways")}</dt><dd>${t`${decimal(result.offset, 2)} m off`}</dd></div>
			</dl><p class="footnote">${t("Measured against the example at the same place. Close means up to 6° of bend, 8° of direction and 0.55 m sideways. Other good paths exist.")}</p></details>
			<div class="row"><button type="button" id="endDrill">${t("Stop here [button]")}</button><button type="button" id="nextRep" class="action" autofocus>${done ? t("Now the whole corner") : t`Try ${scores.length + 1} of ${setLength}`}</button></div>`,
			);
			on("nextRep", () => {
				if (done) controls.introduce("corner");
				else this.begin(stage, scores);
			});
			on("endDrill", () => {
				controls.close();
				controls.start("corner");
				controls.drills(stage, `${summary}.`);
			});
			// Whoever closes the window may drive on from here.
			controls.leaving(() => {
				s.halted = false;
				controls.brake();
			});
		};
		// The car stops, and there is time for the one picture to remember.
		s.halted = true;
		const cue: Cue = {
			title: verdict,
			detail: "Look into the left mirror. This is where the trailer is now.",
			part: 3,
			aim: null,
		};
		this.over = { cue, at: performance.now() + lookFirst, open };
	}

	// -------------------------------------------------------------- Settings ---

	get help() {
		const [, name] = helpLevels.find(([id]) => id === this.prefs.help) ?? [];
		return lower(t(name ?? ""));
	}
	// The choice to have the advice read aloud, where this device can do it.
	get voice() {
		if (!localVoice() && !bank?.preview) return undefined;
		const { prefs } = this;
		return {
			on: prefs.voice,
			choose: (on: boolean) => {
				prefs.voice = on;
				if (on) {
					this.clipBlocked = false;
					this.say(t(cues.preview));
				} else this.silence();
				writeLocal("instructor", prefs);
			},
		};
	}
	// Whether the steering gauge shows the coach's angle at all.
	get marks() {
		return this.prefs.help !== "quiet";
	}
	// Whether it goes away for somebody who can do without it.
	get fades() {
		return this.prefs.help === "adaptive";
	}
	// Other aids may stand in the same list.
	aids(others: string) {
		const { help, pause, voice } = this.prefs;
		return `<div>${radios("help", "Steering hints", helpLevels, help)}<p class="footnote" id="levelNote"></p></div>
			<div class="checks">${check("pause", pause, "Stop me before a mistake", "The picture freezes, and you can rewind.")}
			${check("voice", voice, "Speak to me", " ")}
			${others}</div>`;
	}
	// Returns what to do when the window closes.
	bind(form: HTMLFormElement) {
		const { prefs } = this;
		const field = (name: string) =>
			form.elements.namedItem(name) as HTMLInputElement;
		const voice = field("voice");
		const note = voice.parentElement?.querySelector("small") as HTMLElement;
		const describe = () => label("levelNote", helpNotes[prefs.help]);
		const listen = () => {
			const found = localVoice();
			voice.disabled = !found && !bank?.preview;
			note.textContent = found
				? t`With the voice ${found.name} of this device`
				: t(
						bank?.preview
							? "Short recorded sentences"
							: "This device has no English voice",
					);
		};
		describe();
		listen();
		form.addEventListener("change", () => {
			const speaks = voice.checked && !prefs.voice;
			prefs.help = field("help").value as Preferences["help"];
			prefs.pause = field("pause").checked;
			prefs.voice = voice.checked;
			if (voice.checked) this.clipBlocked = false;
			if (speaks) this.say(t(cues.preview));
			else if (!prefs.voice) this.silence();
			writeLocal("instructor", prefs);
			describe();
		});
		if (typeof speechSynthesis === "undefined") return () => this.silence();
		speechSynthesis.addEventListener("voiceschanged", listen);
		return () => {
			this.silence();
			speechSynthesis.removeEventListener("voiceschanged", listen);
		};
	}
}
