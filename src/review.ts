import type { PerspectiveCamera } from "three";
import { type Course, courses } from "./course.ts";
import { icon } from "./icons.ts";
import type { Traffic } from "./parking.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import type { Recording, Summary } from "./recording.ts";
import { canCompare } from "./replay-analysis.ts";
import { Comparison, comparePanel } from "./replay-comparison.ts";
import { clamp, type Dimensions, handwheelDegrees, rad } from "./rig.ts";
import type { Session } from "./session.ts";
import type { Weather } from "./weather.ts";

const time = (s: number) =>
	`${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const replayTime = (s: number) => `${time(s)}.${Math.floor(s * 10) % 10}`;
const gap = (m: number | null) =>
	m === null ? "—" : `${Math.max(m, 0).toFixed(2)} m`;
const wheel = (s: Session) => {
	const deg = handwheelDegrees(s.steer);
	return `${Math.abs(deg)}°${deg < 0 ? " L" : deg > 0 ? " R" : ""}`;
};
function escapeText(value: unknown) {
	return String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");
}

interface Result {
	course: Course;
	challenge?: string;
	title?: string;
	ended: number;
	mode: string;
	passed: boolean;
	rig: string;
	vehicle: Dimensions;
	conditions: string;
	reason: string;
	summary: Summary;
}
function history(): Result[] {
	const source = readLocal("history");
	if (!Array.isArray(source)) return [];
	return source
		.filter(
			(r) =>
				r &&
				typeof r.course === "string" &&
				Object.hasOwn(courses, r.course) &&
				Number.isFinite(r.ended) &&
				typeof r.mode === "string" &&
				typeof r.rig === "string" &&
				typeof r.reason === "string" &&
				typeof r.summary === "object" &&
				r.summary &&
				typeof r.summary.input === "string" &&
				[
					"signals",
					"checks",
					"brakes",
					"contacts",
					"corrections",
					"overshoots",
				].every((k) => Number.isFinite(r.summary[k])) &&
				Number.isFinite(r.summary.duration) &&
				Number.isFinite(r.summary.lockSeconds),
		)
		.slice(0, 30);
}
export function archive(
	s: Session,
	summary: Summary,
	weather: Weather,
	layout: Traffic,
) {
	const entry: Result = {
		course: s.course,
		challenge: s.challenge?.id,
		title: s.challenge?.title,
		ended: Date.now(),
		mode: s.assessed ? "Solo" : "Guided",
		passed: !s.failed && !s.strikes,
		rig: s.d.trailerType ?? "box",
		vehicle: s.d,
		conditions: [
			weather,
			layout,
			s.encounter.mode,
			s.dynamics.transmission,
			s.dynamics.grade,
			s.dynamics.texture,
			s.dynamics.noseWeight,
			s.dynamics.offset,
			s.steering.resistance,
			s.steering.centering,
			s.steering.setup.tap,
			s.steering.setup.sweep,
			s.steering.setup.returnRate,
		].join("/"),
		reason: s.outcome,
		summary,
	};
	return writeLocal("history", [entry, ...history()].slice(0, 30));
}
function comparison(entry: Result, earlier: Result[]) {
	if (!entry.vehicle || entry.summary.input === "none") return "";
	const last = earlier.find(
		(r) =>
			r.course === entry.course &&
			r.challenge === entry.challenge &&
			r.mode === entry.mode &&
			r.summary.input === entry.summary.input &&
			r.conditions === entry.conditions &&
			JSON.stringify(r.vehicle) === JSON.stringify(entry.vehicle),
	);
	if (!last) return "";
	const before = last.summary,
		after = entry.summary;
	return `<p class="footnote">Previous → this run with the same vehicle, mode, controls and conditions<br>
	Overshoots ${before.overshoots} → ${after.overshoots} · Near lock ${before.lockSeconds.toFixed(1)} → ${after.lockSeconds.toFixed(1)} s${entry.course === "corner" ? ` · Corrections ${before.corrections} → ${after.corrections}` : ""}</p>`;
}
function metrics(summary: Summary) {
	return `<div class="metrics">
	<span>Closest gap<b>${gap(Number.isFinite(summary.minClearance) ? summary.minClearance : null)}</b></span>
	<span>Corrections<b>${escapeText(summary.corrections)}</b></span>
	<span>Contacts<b>${escapeText(summary.contacts)}</b></span>
	<span>Signals<b>${escapeText(summary.signals)}</b></span>
	<span>Side checks<b>${escapeText(summary.checks)}</b></span>
	<span>Braking<b>${escapeText(summary.brakes)}</b></span>
	<span>Overshoots<b>${escapeText(summary.overshoots)}</b></span>
	<span>Near lock<b>${summary.lockSeconds.toFixed(1)} s</b></span></div>`;
}
export function practiceHistory() {
	const rows = history();
	return `<h3>Recent results · ${rows.length}</h3>
	<p class="footnote">Up to 30 summaries stay in this browser. Replay is available for the current attempt until you restart.</p>
	${
		rows
			.map(
				(entry, i) => `<details class="historyEntry"><summary>
	<span class="${entry.passed ? "complete" : "retry"}">${entry.passed ? "✓" : "↻"}</span>
	<span>${typeof entry.title === "string" ? escapeText(entry.title) : courses[entry.course].title}<small>${escapeText(entry.mode)} · ${escapeText(entry.rig)} · ${escapeText(entry.summary.input)}</small></span>
	<small>${new Date(entry.ended).toLocaleString("en-GB", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</small></summary>
	<p>${escapeText(entry.reason)} · ${time(entry.summary.duration)}</p>${metrics(entry.summary)}${comparison(entry, rows.slice(i + 1))}</details>`,
			)
			.join("") || "<p>Finish an exercise to start your history.</p>"
	}
	<details class="definitions"><summary>How to read the results</summary><p class="footnote">A signal is a stalk or hazard selection. Side checks count accepted observations at the town stop. Braking includes automatic braking. Near lock measures time moving at 95% or more of maximum steering. An overshoot passes a stable suggested wheel angle by at least 30°. Closest gap measures the smallest sampled clearance to nearby objects.</p>
	<p class="footnote">Compare aligns the example at the nearest point to the rear axle of the car. A red marker shows the first recorded frame with a 6° hitch difference, 8° heading difference or 55 cm lateral offset from the example. Other routes may also be valid. Drive from here continues in Guided and replaces the rest of the replay.</p></details>`;
}

export function suggestion(
	s: Session,
	summary: Summary,
): { course: Course; text: string } {
	if (s.course === "drive" && s.failed)
		return {
			course: "drive",
			text: "Practise the crossing. Signal, stop and check both ways again after traffic passes.",
		};
	if (
		s.course === "couple" ||
		s.course === "prepare" ||
		s.course === "uncouple"
	)
		return {
			course: s.course,
			text: "Repeat this exercise to practise the sequence.",
		};
	if (s.corrections > 1 || Math.abs(s.bend) > 35 * rad)
		return {
			course: "recover",
			text: "Practise pulling forward to reduce the bend before another reverse.",
		};
	if (summary.overshoots > 0 || s.strikes > 0)
		return {
			course: "point",
			text: "Try shorter steering taps in the yard. Compare the wheel angle with the change in hitch angle.",
		};
	return {
		course: "corner",
		text: "Practise the left reverse and compare your turn-in point with the example.",
	};
}
export function summaryPanel(record: Recording, includeMetrics = true) {
	if (!record.ready)
		return '<p class="footnote">Start a manoeuvre to record a replay.</p>';
	const summary = record.summary;
	return `<div class="summaryPanel"><button class="watchRun" id="watchRun"><i>${icon("replay")}</i><span>Replay my drive</span><time>${replayTime(record.duration)}</time></button>
	${includeMetrics ? metrics(summary) : ""}</div>`;
}

type Frame = ReturnType<Recording["seek"]>;
export class Replay {
	private root = document.getElementById("replay") as HTMLElement;
	private events: Recording["events"];
	private bar: HTMLInputElement;
	private index = -2;
	private playing = true;
	private cursor: number;
	private rate = 1;
	private overhead = false;
	private readings: boolean;
	private dirty = true;
	private record: Recording;
	private ended: () => void;
	private frame: Frame;
	private comparison?: Comparison;
	private comparing = false;
	constructor(
		record: Recording,
		title: string,
		overheadAllowed: boolean,
		ended: () => void,
		resume?: (branch: ReturnType<Recording["branch"]>) => void,
		camera?: PerspectiveCamera,
	) {
		this.record = record;
		this.readings = overheadAllowed;
		this.events = record.events.filter(
			(e) =>
				overheadAllowed || (e.kind !== "divergence" && e.kind !== "clearance"),
		);
		this.ended = ended;
		this.cursor = record.startTime;
		this.frame = record.seek(this.cursor);
		this.root.hidden = false;
		document.body.classList.add("replaying");
		const pins = this.events
			.map(
				(e) =>
					`<span class="pin ${e.kind}" style="left:${clamp((100 * e.time) / (record.duration || 1), 0, 100)}%"></span>`,
			)
			.join("");
		const analysis =
			overheadAllowed &&
			camera &&
			!this.frame.session.inspecting &&
			this.frame.session.course !== "uncouple";
		const branch = overheadAllowed && resume && record.canBranch;
		this.root.innerHTML = `<div class="replayHead"><strong><i>${icon("replay")}</i>Replay <span>· ${escapeText(title)}</span></strong>
		<div class="segmented">${overheadAllowed ? '<button id="recordedView" aria-pressed="true">As driven</button><button id="aboveView" aria-pressed="false">Overhead</button>' : "<span>As driven</span>"}${analysis ? '<button id="compareView" aria-pressed="false">Compare</button>' : ""}</div>
		<button id="exitRun">Exit <i>${icon("close")}</i></button></div>
		<div class="runInfo"><span id="eventCaption"></span><span id="runReadings"></span></div>
		${analysis ? comparePanel : ""}
		<div class="replayBar"><div class="transport">
		<button id="runPlay" aria-label="Pause replay"><i>${icon("pause")}</i></button>
		<time id="runTime"></time>
		<div class="track">${pins}<input id="seekRun" type="range" min="0" max="${record.duration}" step="any" aria-label="Replay position"></div>
		<time>${replayTime(record.duration)}</time>
		<select id="runRate" aria-label="Playback speed"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
		${branch ? `<button id="driveHere" title="Continue in Guided from this frame, replacing the rest of the replay" aria-label="Drive from here in Guided"><i>${icon("wheel")}</i><span>Drive from here</span></button>` : ""}
		</div>
		<nav aria-label="Jump to event" id="runEvents">${this.events.map((e, i) => `<button data-index="${i}" data-kind="${e.kind}"><time>${replayTime(e.time)}</time>${escapeText(e.label)}</button>`).join("")}</nav></div>`;
		const button = (id: string) =>
			document.getElementById(id) as HTMLButtonElement;
		this.bar = document.getElementById("seekRun") as HTMLInputElement;
		this.bar.oninput = () => this.jump(Number(this.bar.value));
		(document.getElementById("runRate") as HTMLSelectElement).onchange = (
			e,
		) => {
			this.rate = Number((e.target as HTMLSelectElement).value);
		};
		button("exitRun").onclick = () => this.close();
		button("runPlay").onclick = () => this.toggle();
		if (branch && resume)
			button("driveHere").onclick = () => {
				const fork = record.branch(this.cursor);
				this.detach();
				resume(fork);
			};
		for (const b of this.root.querySelectorAll<HTMLButtonElement>(
			"[data-index]",
		))
			b.onclick = () => this.jump(this.events[Number(b.dataset.index)].time);
		if (overheadAllowed) {
			const set = (overhead: boolean, compare = false) => {
				this.overhead = overhead;
				this.comparing = compare;
				if (compare) this.pause();
				else this.comparison?.hide();
				button("recordedView").setAttribute("aria-pressed", String(!overhead));
				button("aboveView").setAttribute(
					"aria-pressed",
					String(overhead && !compare),
				);
				if (analysis)
					button("compareView").setAttribute("aria-pressed", String(compare));
				this.dirty = true;
			};
			button("recordedView").onclick = () => set(false);
			button("aboveView").onclick = () => set(true);
			if (analysis && camera) {
				const departure = this.events.find((e) => e.kind === "divergence");
				this.comparison = new Comparison(
					camera,
					record.trace(),
					() => {
						if (this.comparing) {
							this.pause();
							this.dirty = true;
						}
					},
					departure ? () => this.jump(departure.time) : undefined,
				);
				button("compareView").onclick = () => set(true, true);
			}
		}
		button("runPlay").focus();
	}
	private detach() {
		document.body.classList.remove("replaying");
		this.root.hidden = true;
		this.root.replaceChildren();
	}
	close() {
		this.detach();
		this.ended();
	}
	pause() {
		if (this.playing) this.toggle();
	}
	private toggle() {
		this.dirty = true;
		this.playing = !this.playing;
		if (this.playing && this.cursor >= this.record.duration) this.cursor = 0;
		const button = document.getElementById("runPlay") as HTMLButtonElement;
		button.innerHTML = `<i>${icon(this.playing ? "pause" : "play")}</i>`;
		button.setAttribute(
			"aria-label",
			this.playing ? "Pause replay" : "Play replay",
		);
	}
	private jump(to: number) {
		this.pause();
		this.cursor = clamp(to, 0, this.record.duration);
		this.dirty = true;
	}
	key(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		if (target?.id === "trialWheel" && e.code.startsWith("Arrow")) return;
		if (e.code === "Escape" && target instanceof HTMLSelectElement) return;
		if (
			e.code === "Space" &&
			((target instanceof HTMLButtonElement && target.id !== "runPlay") ||
				target instanceof HTMLSelectElement ||
				target?.tagName === "SUMMARY")
		)
			return;
		if (e.code === "Escape" || e.code === "KeyP") this.close();
		else if (e.code === "Space") this.toggle();
		else if (e.code === "ArrowLeft" || e.code === "ArrowRight")
			this.jump(
				this.cursor +
					(e.code === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 0.1 : 1),
			);
		else return;
		e.preventDefault();
	}
	resize() {
		this.dirty = true;
	}
	update(
		dt: number,
		draw: (frame: Frame, overhead: boolean, playing: boolean) => void,
	) {
		if (!this.dirty && !this.playing) return;
		this.dirty = false;
		if (this.playing) {
			this.cursor = Math.min(
				this.cursor + dt * this.rate,
				this.record.duration,
			);
			if (this.cursor >= this.record.duration) this.pause();
		}
		this.frame = this.record.seek(this.cursor);
		const { session: s, clearance, lights } = this.frame;
		draw(this.frame, this.overhead, this.playing);
		if (this.comparison) {
			(document.getElementById("compareView") as HTMLButtonElement).disabled =
				!canCompare(s) && !this.comparing;
			if (this.comparing) this.comparison.draw(s);
		}
		this.bar.value = String(this.cursor);
		(document.getElementById("runTime") as HTMLElement).textContent =
			replayTime(this.cursor);
		const idx = this.events.findLastIndex((e) => e.time <= this.cursor);
		if (idx !== this.index) {
			this.index = idx;
			(document.getElementById("eventCaption") as HTMLElement).textContent =
				idx < 0 ? "Start of attempt" : this.events[idx].label;
			const current = this.root.querySelector<HTMLButtonElement>(
				`[data-index="${idx}"]`,
			);
			this.root
				.querySelector("[aria-current]")
				?.removeAttribute("aria-current");
			current?.setAttribute("aria-current", "true");
			current?.scrollIntoView({ block: "nearest", inline: "nearest" });
		}
		const signal =
			({ [-1]: "←", 1: "→", 2: "↔" } as Record<number, string>)[s.indicator] ??
			"";
		(document.getElementById("runReadings") as HTMLElement).textContent = [
			`${s.gear} ${(Math.abs(s.speed) * 3.6).toFixed(1)} km/h`,
			`Wheel ${wheel(s)}`,
			this.readings ? `Hitch ${(s.bend / rad).toFixed(1)}°` : "",
			signal + (lights.brake ? " Brake" : ""),
			s.course === "corner" ? `Pull-ups ${s.corrections}` : "",
			!this.readings || clearance === null ? "" : `Gap ${gap(clearance)}`,
		]
			.filter(Boolean)
			.join("  ·  ");
	}
}
