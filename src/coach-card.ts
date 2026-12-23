import type { Cue } from "./coaching.ts";
import { controlWords } from "./control-words.ts";
import { type CueSign, cueSign } from "./cue-sign.ts";
import { shown, t } from "./language.ts";
import { attribute, el, label, picture, show } from "./page.ts";
import { clamp, lock } from "./rig.ts";
import type { Session } from "./session.ts";
import { limitSign, sign } from "./signs.ts";
import type { Simulator } from "./simulator.ts";
import { gist, SteadyCue } from "./steady-cue.ts";
import { lower, onAim, wheelWords } from "./words.ts";

// Small angles matter most, so the middle of the gauge gets more room.
const spread = 0.72;
const toGauge = (steer: number) =>
	Math.sign(steer) * Math.abs(steer / lock) ** spread;
const fromGauge = (x: number) =>
	Math.sign(x) * Math.abs(clamp(x, -1, 1)) ** (1 / spread) * lock;

// The gauge shows how far to turn the wheel, the words say which way. With the
// mark in sight they do so while the wheel is far off, without it always.
// Some sentences say it themselves.
export function saysTheWay(
	cue: Cue,
	steer: number,
	marks: boolean,
	now: boolean,
) {
	if (cue.aim === null || !cue.wheel || /\{with steer/.test(cue.detail))
		return false;
	return !marks || Math.abs(cue.aim - steer) > (now ? 1 : 3) * onAim;
}

const percent = (share: number) => `${(50 + 50 * share).toFixed(1)}%`;

// The coach: a road sign, one instruction, and the steering gauge. The gauge
// is also a control. On a touch screen it replaces the steering wheel.
export class CoachCard {
	private sim: Simulator;
	private last?: CueSign;
	private gist = "";
	private good = false; // the wheel stands where it should
	private steady = new SteadyCue();
	private driven?: { session: Session; elapsed: number };
	private turning = false; // the words say which way to turn the wheel
	private steps = el("progress").children;

	constructor(sim: Simulator) {
		this.sim = sim;
		this.listen();
	}
	update(training: boolean) {
		const { session: s, instructor, canWatch, watching, cue: live } = this.sim;
		const aim = training && instructor.marks && !watching ? live.aim : null;
		const cue = this.calm(s).next(live, performance.now());
		const { marks } = instructor;
		const way = { ...live, detail: cue.detail };
		this.turning =
			training && !watching && saysTheWay(way, s.steer, marks, this.turning);
		const advice = t(cue.detail);
		const detail = controlWords(
			this.turning ? `${live.wheel} ${advice}` : advice,
		);
		label("tipTitle", cue.title);
		label("tip", detail);
		// A screen reader says new advice once, not every metre that goes by.
		const spoken = `${shown(cue.title)}. ${detail}`;
		if (gist(spoken) !== this.gist) label("spoken", spoken);
		this.gist = gist(spoken);
		this.last = cueSign(cue, s, this.last);
		const name = this.last;
		picture("cueSign", String(name), () =>
			typeof name === "number" ? limitSign(name) : sign(name),
		);
		const urgent = cue.part < 0 || !!s.contact;
		attribute("guide", "data-urgent", String(urgent));
		[...this.steps].forEach((step, i) => {
			step.classList.toggle("done", i <= cue.part);
		});
		show("progress", !s.road && !s.inYard);
		show("why", training);
		show("watch", canWatch && !watching);
		show("rewind", training && !s.nearHitch && !watching);
		show("stepOut", s.nearHitch);
		show("stepOutKey", this.sim.input.hands === "keys");
		this.steer(aim);
	}
	// Whoever stands, starts again or goes back in time reads the latest words.
	private calm(s: Session) {
		const { steady, driven } = this;
		const same = driven?.session === s && driven.elapsed <= s.elapsed;
		if (!same || !(s.speed || s.playing)) steady.reset();
		this.driven = { session: s, elapsed: s.elapsed };
		return steady;
	}
	// The gauge alone, for a driver in Solo with a touch screen.
	steer(aim: number | null) {
		const { steer, steering } = this.sim.session;
		const { road } = steering;
		el("now").style.left = percent(
			road ? clamp((steer - road.neutral) / road.limit, -1, 1) : toGauge(steer),
		);
		label(
			"wheelNow",
			aim !== null && this.sim.waiting
				? "The car waits for the wheel"
				: wheelWords(steer),
		);
		attribute(
			"gauge",
			"aria-valuenow",
			String(Math.round((100 * steer) / lock)),
		);
		attribute("gauge", "aria-valuetext", wheelWords(steer));
		show("aim", aim !== null);
		// Once it is right, a hair's breadth does not make it wrong again.
		const slack = this.good ? 1.5 * onAim : onAim;
		const good = aim !== null && Math.abs(aim - steer) < slack;
		this.good = good;
		attribute("gauge", "data-matched", String(good));
		label(
			"wheelAim",
			aim === null
				? ""
				: good
					? "Hold it there"
					: t`Aim: ${lower(wheelWords(aim))}`,
		);
		if (aim !== null)
			el("aim").style.left = percent(clamp(toGauge(aim), -0.94, 0.94));
	}
	private listen() {
		const { sim } = this;
		const gauge = el("gauge");
		let finger: number | undefined;
		const follow = (e: PointerEvent) => {
			const { left, width } = el("scale").getBoundingClientRect();
			const share = clamp(((e.clientX - left) / width) * 2 - 1, -1, 1);
			if (sim.session.road) sim.input.steerTo(share * lock, "stick");
			else sim.input.steerTo(fromGauge(share), "bar");
			sim.changed = true;
		};
		gauge.addEventListener("pointerdown", (e) => {
			if (finger !== undefined || !sim.atTheWheel) return;
			finger = e.pointerId;
			gauge.setPointerCapture(e.pointerId);
			follow(e);
		});
		gauge.addEventListener("pointermove", (e) => {
			if (e.pointerId === finger && sim.atTheWheel) follow(e);
		});
		// Hands off: the wheel comes back by itself while the car rolls.
		const release = (e: PointerEvent) => {
			if (e.pointerId !== finger) return;
			finger = undefined;
			sim.input.pointerTarget = undefined;
			sim.changed = true;
		};
		gauge.addEventListener("pointerup", release);
		gauge.addEventListener("lostpointercapture", release);
	}
}
