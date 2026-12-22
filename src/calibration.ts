import {
	measure,
	movement,
	recommend,
	tapTarget,
	turnTarget,
} from "./calibration-drill.ts";
import { t, texts } from "./language.ts";
import { attribute, el, label, on, show } from "./page.ts";
import { handwheelDegrees } from "./rig.ts";
import {
	defaultSteering,
	type SteeringSetup,
	steeringLimits,
} from "./steering.ts";
import type { Windows } from "./windows.ts";
import { wheelWords } from "./words.ts";

const sliders = texts([
	["tap", "A short tap"],
	["sweep", "Holding the key"],
	["returnRate", "Coming back to straight"],
] as const);

const right = ["KeyD", "ArrowRight"];
const left = ["KeyA", "ArrowLeft"];
// Three taps, one long turn and the way back.
const inputs = 5;
const steps = {
	tap: {
		title: "Tap three times",
		text: "Tap D or the right arrow quickly. Every tap should bring the white mark to the amber one.",
		target: tapTarget,
		keys: right,
	},
	hold: {
		title: "Now hold the key",
		text: "Hold D or the right arrow for half a turn. Let go when the marks meet.",
		target: turnTarget,
		keys: right,
	},
	back: {
		title: "And back to straight",
		text: "Hold A or the left arrow. Let go when the wheel is straight again.",
		target: 0,
		keys: left,
	},
};
const stepAt = (done: number) =>
	done < 3 ? steps.tap : done < 4 ? steps.hold : steps.back;

const content = `<p>${t("Everybody taps a little differently. Try the wheel, and I set the keys to suit your fingers.")}</p>
<div class="tryKeys">
	<svg id="keyDial" viewBox="0 0 120 120" aria-hidden="true">
		<g id="keyWheel"><circle cx="60" cy="60" r="44"/><path d="M19 60h82M60 62v40"/><path class="now" d="M60 11v10"/></g>
		<path id="keyGoal" d="M52 0h16l-8 10z"/>
	</svg>
	<div>
		<div aria-live="polite"><h3 id="keyTitle"></h3><p id="keyText"></p></div>
		<p class="footnote" id="keyNote" role="status"></p>
		<button type="button" id="keyAgain">${t("Start over")}</button>
	</div>
</div>
<h3>${t("Or set it by hand")}</h3>
<div class="sliders">${sliders
	.map(
		([id, name]) =>
			`<label class="line"><span>${name}</span><input id="steer-${id}" type="range" min="${steeringLimits[id][0] * 100}" max="${steeringLimits[id][1] * 100}" step="1"><output id="read-${id}" for="steer-${id}"></output></label>`,
	)
	.join("")}</div>
<p class="footnote">${t("More means faster. The wheel only comes back by itself while the car rolls.")}</p>
<div class="row"><button type="button" id="keyDefaults">${t("Defaults")}</button><button type="button" class="action" id="keyApply">${t("Use these keys")}</button></div>`;

// Five inputs on a wheel that stands still show how this person taps and
// holds. The suggestion moves the sliders, and nothing counts until it is used.
export function openCalibration(
	windows: Windows,
	current: SteeringSetup,
	apply: (next: SteeringSetup) => void,
) {
	windows.popup("Keyboard steering", content);
	let setup = { ...current };
	let times: number[] = []; // of this round, ms
	let first: { times: number[]; error: number; far: boolean } | undefined;
	let held: { code: string; start: number } | undefined;
	let frame = 0;

	const from = () =>
		times.length === 4 ? movement(setup, times[3]) : undefined;
	const turn = (steer: number) => {
		const degrees = handwheelDegrees(steer);
		attribute("keyWheel", "transform", `rotate(${degrees} 60 60)`);
		const off = Math.abs(degrees - stepAt(times.length).target);
		attribute("keyDial", "data-matched", String(off < 8));
	};
	const release = () => {
		held = undefined;
		cancelAnimationFrame(frame);
	};
	const showSliders = () => {
		for (const [id] of sliders) {
			const percent = Math.round(setup[id] * 100);
			el<HTMLInputElement>(`steer-${id}`).value = String(percent);
			label(`read-${id}`, t`${percent}%`);
		}
	};
	const ask = (note = "") => {
		const { title, text, target } = stepAt(times.length);
		attribute("keyGoal", "transform", `rotate(${target} 60 60)`);
		turn(from() ?? 0);
		label("keyTitle", title);
		label("keyText", text);
		label("keyNote", note);
		label("keyAgain", "Start over");
		show("keyAgain", times.length > 0);
	};
	// How well the inputs fit the sliders as they are now.
	const answer = (title: string, again: boolean) => {
		if (!first) return;
		const { error } = measure(setup, again ? times : first.times);
		const now = t`${error.toFixed(0)}° off the mark`;
		const then = `${first.error.toFixed(0)}°`;
		label("keyTitle", title);
		label(
			"keyText",
			again
				? t`This time you were ${now} on average, the first time ${then}.`
				: t`You were ${then} off the mark on average, mostly ${first.far ? "too far" : "not far enough"}. With these keys the same taps would be ${now}.`,
		);
		label("keyNote", "");
		label("keyAgain", "Try it");
		show("keyAgain", true);
	};
	const adjust = () => {
		release();
		showSliders();
		if (times.length === inputs) return answer("With these sliders", false);
		const begun = times.length > 0;
		times = [];
		ask(begun ? "New setting, so we start over." : "");
	};
	const finish = () => {
		const again = !!first;
		if (!first) {
			const { error, overshoot } = measure(setup, times);
			first = { times, error, far: overshoot > (inputs * error) / 2 };
			setup = recommend(setup, times);
			showSliders();
		}
		answer(again ? "Better?" : "This should suit you", again);
	};

	for (const [id] of sliders) {
		const slider = el<HTMLInputElement>(`steer-${id}`);
		slider.oninput = () => {
			setup[id] = slider.valueAsNumber / 100;
			adjust();
		};
	}
	on("keyDefaults", () => {
		setup = { ...defaultSteering };
		adjust();
	});
	on("keyAgain", () => {
		release();
		times = [];
		ask();
		el("modalHeading").focus();
	});
	on("keyApply", () => {
		windows.dismiss();
		apply({ ...setup });
	});

	const animate = (now: number) => {
		if (!held) return;
		turn(movement(setup, now - held.start, from(), false));
		frame = requestAnimationFrame(animate);
	};
	const down = (e: KeyboardEvent) => {
		if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
		if (held || times.length === inputs) return;
		// The arrows also move a slider that has the focus.
		if (e.code.startsWith("Arrow") && e.target instanceof HTMLInputElement)
			return;
		if (!stepAt(times.length).keys.includes(e.code)) return;
		e.preventDefault();
		held = { code: e.code, start: e.timeStamp };
		frame = requestAnimationFrame(animate);
	};
	const up = (e: KeyboardEvent) => {
		if (!held || held.code !== e.code) return;
		const ms = e.timeStamp - held.start;
		release();
		const tapping = times.length < 3;
		if (ms < 5 || (tapping ? ms > 300 : ms < 200 || ms > 2000))
			return ask(
				tapping ? "That was long. Tap it only." : "Hold it a little longer.",
			);
		const reached = wheelWords(movement(setup, ms, from()));
		times.push(ms);
		if (times.length === inputs) finish();
		else
			ask(
				times.length < 3
					? t`${reached}. ${3 - times.length} to go.`
					: `${reached}.`,
			);
	};
	const events = new AbortController();
	const { signal } = events;
	const dialog = el("dialog");
	dialog.addEventListener("keydown", down, { signal });
	dialog.addEventListener("keyup", up, { signal });
	const interrupt = () => {
		if (!held) return;
		release();
		ask();
	};
	window.addEventListener("blur", interrupt, { signal });
	windows.leaving = () => {
		release();
		events.abort();
	};
	showSliders();
	ask();
}
