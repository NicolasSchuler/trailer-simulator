import type { PerspectiveCamera } from "three";
import { icon } from "./icons.ts";
import { decimal, shown, t, texts } from "./language.ts";
import { attribute, el, label, on, pressed } from "./page.ts";
import type { Recording, RecordingEvent } from "./recording.ts";
import { canCompare } from "./replay-analysis.ts";
import { Comparison, comparePanel } from "./replay-comparison.ts";
import { clamp, rad } from "./rig.ts";
import { minutes, safe, wheelWords } from "./words.ts";

type Frame = ReturnType<Recording["seek"]>;
type Kinds = readonly RecordingEvent["kind"][];

interface ReplayOptions {
	title: string;
	// An unfinished Solo drive may be watched, but it is not measured yet.
	measured: boolean;
	ended(): void;
	resume?(branch: ReturnType<Recording["branch"]>): void;
	camera?: PerspectiveCamera;
}

const clock = (seconds: number) =>
	minutes(seconds) + decimal((Math.floor(seconds * 10) % 10) / 10, 1).slice(1);
const pace = (speed: number) =>
	Math.abs(speed) < 0.02
		? t("Standing")
		: `${decimal(3.6 * Math.abs(speed), 1)} km/h${t(speed < 0 ? " back" : "")}`;
// Nobody wants to go back to a gear change or to every touch of the brake.
const routine: Kinds = ["gear", "settings", "cancel", "brake", "movement"];
const findings: Kinds = ["divergence", "clearance"];

const views = texts({
	recordedView: "As driven",
	aboveView: "From above",
	compareView: "Beside the example",
});
type ViewName = keyof typeof views;

const tool = (id: string, name: string, text: string) =>
	`<button type="button" class="quiet" id="${id}" title="${t(text)}" aria-label="${t(text)}"><i>${icon(name)}</i></button>`;
const reading = (id: string, name: string) =>
	`<div><dt>${t(name)}</dt><dd id="${id}"></dd></div>`;

// The film of a drive. It has its own clock, so it can stand still, run slowly
// and start again anywhere, while the real drive waits untouched.
export class Replay {
	private root = el("replay");
	private record: Recording;
	private options: ReplayOptions;
	private moments: RecordingEvent[];
	private comparison?: Comparison;
	private cursor: number;
	private rate = 1;
	private playing = true;
	private view: ViewName = "recordedView";
	private shown = -2; // index of the moment in the caption
	private dirty = true;

	constructor(record: Recording, options: ReplayOptions) {
		const { measured, resume, camera } = options;
		this.record = record;
		this.options = options;
		this.cursor = record.startTime;
		this.moments = record.events.filter(
			({ kind }) =>
				!routine.includes(kind) && (measured || !findings.includes(kind)),
		);
		const { session: s } = record.seek(this.cursor);
		const example =
			measured && !!camera && !s.inspecting && s.course !== "uncouple";
		const branch = measured && !!resume && record.canBranch;
		document.body.classList.add("replaying");
		this.root.innerHTML = this.markup(example, branch);
		this.root.hidden = false;
		this.listen();
		if (example) this.compare(camera);
		el("runPlay").focus();
	}
	private markup(example: boolean, branch: boolean) {
		const { title, measured } = this.options;
		const { duration } = this.record;
		const offered = (Object.keys(views) as ViewName[]).filter(
			(name) => name !== "compareView" || example,
		);
		const pins = this.moments.map(
			({ kind, time }) =>
				`<b class="pin" data-kind="${kind}" style="--at:${clamp(time / (duration || 1), 0, 1).toFixed(4)}"></b>`,
		);
		const chips = this.moments.map(
			({ kind, time, label: text }, i) =>
				`<button type="button" data-index="${i}" data-kind="${kind}"><time>${minutes(time)}</time>${safe(shown(text))}</button>`,
		);
		return `<div class="replayHead"><h1>${t`Replay: ${safe(shown(title))}`}</h1>
		${measured ? `<fieldset class="segmented" aria-label="${t("Point of view")}">${offered.map((name) => `<button type="button" id="${name}" aria-pressed="${name === this.view}">${views[name]}</button>`).join("")}</fieldset>` : ""}
		<button type="button" class="quiet" id="exitRun" title="${t("Close (Esc)")}"><span>${t("Close")}</span><i>${icon("close")}</i></button></div>
		${example ? comparePanel : ""}
		<div class="replayBar"><div class="readings"><p id="eventCaption"></p><dl>
		${reading("runSpeed", "Speed")}${reading("runWheel", "Wheel")}${measured ? reading("runBend", "Bend") + reading("runGap", "Gap") : ""}</dl></div>
		<div class="transport">
		${tool("lastMoment", "previous", "Go to the moment before")}
		<button type="button" id="runPlay" title="${t("Play or pause (Space)")}" aria-label="${t("Pause the replay")}"><i>${icon("pause")}</i></button>
		${tool("nextMoment", "next", "Go to the next moment")}
		<time id="runTime"></time>
		<div class="track">${pins.join("")}<input id="seekRun" type="range" min="0" max="${duration}" step="any" aria-label="${t("Position in the replay")}"></div>
		<time>${clock(duration)}</time>
		<select id="runRate" aria-label="${t("Speed of the replay")}"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
		${branch ? `<button type="button" class="action" id="driveHere" title="${t("Take the wheel at this moment, in Guided")}"><i>${icon("wheel")}</i>${t("Drive from here")}</button>` : ""}
		</div>
		<nav id="runEvents" aria-label="${t("Moments of this drive")}">${chips.join("")}</nav></div>`;
	}
	private listen() {
		const { record, options, moments } = this;
		const bar = el<HTMLInputElement>("seekRun");
		bar.oninput = () => this.jump(Number(bar.value));
		const rate = el<HTMLSelectElement>("runRate");
		rate.onchange = () => {
			this.rate = Number(rate.value);
		};
		on("exitRun", () => this.close());
		on("runPlay", () => this.toggle());
		on("lastMoment", () =>
			this.jump(
				moments.findLast(({ time }) => time < this.cursor - 0.05)?.time ?? 0,
			),
		);
		on("nextMoment", () =>
			this.jump(
				moments.find(({ time }) => time > this.cursor + 0.05)?.time ??
					record.duration,
			),
		);
		on("driveHere", () => {
			const branch = record.branch(this.cursor);
			this.detach();
			options.resume?.(branch);
		});
		for (const name of Object.keys(views) as ViewName[])
			on(name, () => this.look(name));
		for (const chip of this.root.querySelectorAll<HTMLElement>("[data-index]"))
			chip.onclick = () => this.jump(moments[Number(chip.dataset.index)].time);
	}
	private compare(camera: PerspectiveCamera) {
		const left = this.moments.find(({ kind }) => kind === "divergence");
		this.comparison = new Comparison(
			camera,
			this.record.trace(),
			() => {
				if (this.view !== "compareView") return;
				this.pause();
				this.dirty = true;
			},
			left && (() => this.jump(left.time)),
		);
	}
	private look(name: ViewName) {
		pressed(this.view, false);
		pressed(name, true);
		this.view = name;
		// Two lines can only be compared while they stand still.
		if (name === "compareView") this.pause();
		else this.comparison?.hide();
		this.dirty = true;
	}
	private detach() {
		document.body.classList.remove("replaying");
		this.root.hidden = true;
		this.root.replaceChildren();
	}
	close() {
		this.detach();
		this.options.ended();
	}
	pause() {
		if (this.playing) this.toggle();
	}
	private toggle() {
		this.dirty = true;
		this.playing = !this.playing;
		if (this.playing && this.cursor >= this.record.duration) this.cursor = 0;
		el("runPlay").innerHTML = `<i>${icon(this.playing ? "pause" : "play")}</i>`;
		attribute(
			"runPlay",
			"aria-label",
			t(this.playing ? "Pause the replay" : "Play the replay"),
		);
	}
	private jump(to: number) {
		this.pause();
		this.cursor = clamp(to, 0, this.record.duration);
		this.dirty = true;
	}
	key(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		const choosing = target instanceof HTMLSelectElement;
		if (target?.id === "trialWheel" && e.code.startsWith("Arrow")) return;
		if (e.code === "Escape" && choosing) return;
		// Space on a focused button presses that button.
		if (
			e.code === "Space" &&
			((target instanceof HTMLButtonElement && target.id !== "runPlay") ||
				choosing ||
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
		const { record, comparison, view } = this;
		if (this.playing) {
			this.cursor = Math.min(this.cursor + dt * this.rate, record.duration);
			if (this.cursor >= record.duration) this.pause();
		}
		const frame = record.seek(this.cursor);
		draw(frame, view !== "recordedView", this.playing);
		if (comparison) {
			const comparing = view === "compareView";
			el<HTMLButtonElement>("compareView").disabled =
				!comparing && !canCompare(frame.session);
			// The camera of this very picture places the lines on the road.
			if (comparing) comparison.draw(frame.session);
		}
		this.describe(frame);
	}
	private describe({ session: s, clearance, clearanceTarget }: Frame) {
		el<HTMLInputElement>("seekRun").value = String(this.cursor);
		label("runTime", clock(this.cursor));
		label("runSpeed", pace(s.speed));
		label("runWheel", wheelWords(s.steer));
		if (this.options.measured) {
			label(
				"runBend",
				s.attached ? `${Math.round(Math.abs(s.bend / rad))}°` : "Not coupled",
			);
			label(
				"runGap",
				clearance === null
					? "Nothing near"
					: `${decimal(clearance, 2)} m${s.contact ? "" : `, ${t(clearanceTarget)}`}`,
			);
		}
		const now = this.moments.findLastIndex(({ time }) => time <= this.cursor);
		if (now === this.shown) return;
		this.shown = now;
		label("eventCaption", this.moments[now]?.label ?? "The start");
		this.root.querySelector("[aria-current]")?.removeAttribute("aria-current");
		const chip = this.root.querySelector(`[data-index="${now}"]`);
		chip?.setAttribute("aria-current", "true");
		chip?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}
}
