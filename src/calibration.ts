import "./calibration.css";
import {
	measure,
	movement,
	recommend,
	tapTarget,
	turnTarget,
} from "./calibration-drill.ts";
import { handwheelDegrees } from "./rig.ts";
import {
	defaultSteering,
	type SteeringSetup,
	steeringLimits,
} from "./steering.ts";

const controls = [
	["tap", "Tap sensitivity"],
	["sweep", "Sustained turn"],
	["returnRate", "Rolling return"],
] as const;

const dial = `<div class="responseDial" aria-hidden="true">
	<svg viewBox="0 0 124 124">
		<circle cx="62" cy="62" r="52" stroke="#313941" stroke-width="12" fill="#141b21"/>
		<circle cx="62" cy="62" r="52" stroke="#68727b" stroke-width="3" stroke-dasharray="1 9.21" fill="none"/>
		<path id="responseGoal" d="M56 2H68L62 11Z" fill="#83e9bf"/>
		<path id="responseNeedle" d="M62 7V20" stroke="#ffbf48" stroke-width="5" stroke-linecap="round"/>
	</svg>
	<b id="responseAngle"></b>
</div>`;

const content = `<section id="calibration">
	<div class="responsePanel">
		<div id="responseInput">
			${dial}
			<div aria-live="polite">
				<div id="responseStatus"></div>
				<h3 id="responseStep"></h3>
				<p id="responseHelp"></p>
			</div>
		</div>
		<table id="responseResults" hidden>
			<thead><tr><th>Steering drill</th><th>First run</th><th id="responseComparison"></th></tr></thead>
			<tbody><tr><th>Mean error</th><td id="firstError"></td><td id="newError"></td></tr>
			<tr><th>Total overshoot</th><td id="firstOvershoot"></td><td id="newOvershoot"></td></tr></tbody>
		</table>
		<div class="responseFooter">
			<span id="responseNote" role="status"></span>
			<button type="button" id="responseRepeat">Start over</button>
		</div>
	</div>
	<p class="footnote" id="responseExplain"></p>
	${controls
		.map(
			([id, label]) => `<label class="responseSlider">${label}
			<input id="steer-${id}" type="range" min="${steeringLimits[id][0] * 100}" max="${steeringLimits[id][1] * 100}" step="1" aria-label="${label}">
			<output id="read-${id}" for="steer-${id}"></output>
		</label>`,
		)
		.join("")}
	<p class="footnote">Rolling return controls how quickly the wheel unwinds as you move. At rest the wheel holds its angle.</p>
	<div class="row"><button id="responseDefaults" type="button">Use defaults</button>
	<button id="responseApply" type="button" class="action">Apply steering</button></div>
</section>`;

export function openCalibration(
	popup: (heading: string, html: string) => void,
	close: () => void,
	current: SteeringSetup,
	apply: (next: SteeringSetup) => void,
) {
	popup("Keyboard steering", content);
	const get = <E extends HTMLElement = HTMLElement>(id: string) =>
		document.getElementById(id) as E;
	const card = get("calibration");
	const dialog = get<HTMLDialogElement>("dialog");
	const note = get("responseNote");
	const repeat = get<HTMLButtonElement>("responseRepeat");
	const explanation = get("responseExplain");
	let setup = { ...current };
	let times: number[] = [];
	let original:
		| { times: number[]; result: ReturnType<typeof measure> }
		| undefined;
	let held: { code: string; start: number } | undefined;
	let frame = 0;
	const unwinding = () => times.length === 4;
	const startAngle = () =>
		unwinding() ? movement(setup, times[3]) : undefined;
	function showAngle(degrees: number) {
		get("responseNeedle").setAttribute("transform", `rotate(${degrees} 62 62)`);
		get("responseAngle").textContent =
			degrees === 0 ? "0°" : `${Math.abs(degrees)}° ${degrees < 0 ? "L" : "R"}`;
	}
	function syncControls() {
		for (const [id] of controls) {
			const percent = Math.round(setup[id] * 100);
			get<HTMLInputElement>(`steer-${id}`).value = String(percent);
			get(`read-${id}`).textContent = `${percent}%`;
		}
	}
	function showStep() {
		const tapping = times.length < 3;
		const target = tapping ? tapTarget : unwinding() ? 0 : turnTarget;
		get("responseInput").hidden = false;
		get("responseResults").hidden = true;
		get("responseGoal").setAttribute("transform", `rotate(${target} 62 62)`);
		showAngle(handwheelDegrees(startAngle() ?? 0));
		get("responseStatus").textContent =
			`${original ? "Retest" : "Step"} ${tapping ? 1 : unwinding() ? 3 : 2} of 3`;
		get("responseStep").textContent = tapping
			? `Quick taps · ${times.length} / 3`
			: unwinding()
				? "Return to centre"
				: "Sustained turn";
		get("responseHelp").textContent = tapping
			? `Tap D or → three times. Aim for ${target}° each time. The dial resets after every tap.`
			: unwinding()
				? "Hold A or ← and release as the wheel returns to 0°."
				: `Hold D or → and release as the wheel reaches ${target}° right.`;
		repeat.textContent = "Start over";
		if (!times.length) note.textContent = "Amber wheel · Mint target";
		explanation.textContent = original
			? "Repeat the drill with your new settings to compare both runs."
			: "Try the drill for a suggested setup or adjust the sliders yourself. Your drive stays paused.";
	}
	function showResults(mode: "suggestion" | "manual" | "retest") {
		if (!original) return;
		const retested = mode === "retest";
		get("responseInput").hidden = true;
		get("responseResults").hidden = false;
		repeat.textContent = "Repeat drill";
		const after = measure(setup, retested ? times : original.times);
		const before = original.result;
		get("responseComparison").textContent = retested ? "Retest" : "Estimate";
		get("firstError").textContent = `${before.error.toFixed(1)}°`;
		get("firstOvershoot").textContent = `${before.overshoot}°`;
		get("newError").textContent = `${after.error.toFixed(1)}°`;
		get("newOvershoot").textContent = `${after.overshoot}°`;
		const middle = (retested ? times : original.times)
			.slice(0, 3)
			.sort((a, b) => a - b)[1];
		note.textContent = `Typical tap · ${Math.round(middle)} ms`;
		explanation.textContent = retested
			? "Measured over five inputs. Mean error includes short turns. Overshoot counts only travel beyond the target."
			: mode === "suggestion"
				? "The sliders show your suggested setup. Estimates use the original key timings. Repeat the drill to measure the difference."
				: "Estimates use your original key timings with these settings. Repeat the drill to measure the difference.";
	}
	function cancelKey() {
		held = undefined;
		cancelAnimationFrame(frame);
	}
	function adjust() {
		cancelKey();
		syncControls();
		if (times.length === 5) showResults("manual");
		else {
			const partial = times.length > 0;
			times = [];
			showStep();
			if (partial) note.textContent = "Settings changed · Drill reset";
		}
	}
	for (const [id] of controls) {
		const range = get<HTMLInputElement>(`steer-${id}`);
		range.oninput = () => {
			setup[id] = range.valueAsNumber / 100;
			adjust();
		};
	}
	get("responseDefaults").onclick = () => {
		setup = { ...defaultSteering };
		adjust();
	};
	repeat.onclick = () => {
		cancelKey();
		times = [];
		showStep();
	};
	get("responseApply").onclick = () => {
		apply({ ...setup });
		close();
	};
	function animate(now: number) {
		if (!held || !dialog.open || !card.isConnected) return;
		showAngle(
			handwheelDegrees(movement(setup, now - held.start, startAngle(), false)),
		);
		frame = requestAnimationFrame(animate);
	}
	function keydown(event: KeyboardEvent) {
		if (
			!card.isConnected ||
			!dialog.open ||
			event.repeat ||
			event.ctrlKey ||
			event.metaKey ||
			event.altKey ||
			held ||
			times.length === 5
		)
			return;
		if (
			event.code.startsWith("Arrow") &&
			event.target instanceof HTMLInputElement
		)
			return;
		const keys = unwinding() ? ["KeyA", "ArrowLeft"] : ["KeyD", "ArrowRight"];
		if (!keys.includes(event.code)) return;
		event.preventDefault();
		held = { code: event.code, start: event.timeStamp };
		frame = requestAnimationFrame(animate);
	}
	function keyup(event: KeyboardEvent) {
		if (!held || held.code !== event.code || !card.isConnected || !dialog.open)
			return;
		const ms = event.timeStamp - held.start;
		cancelKey();
		if (
			ms < 5 ||
			(times.length < 3 && ms > 300) ||
			(times.length >= 3 && (ms < 200 || ms > 2000))
		) {
			showStep();
			note.textContent =
				times.length < 3
					? "Try a short tap under 300 ms."
					: "Try a hold of 0.2 to 2 seconds.";
			return;
		}
		const angle = handwheelDegrees(movement(setup, ms, startAngle()));
		times.push(ms);
		if (times.length < 5) {
			showStep();
			note.textContent = `Last input · ${Math.round(ms)} ms · ${angle}° R`;
		} else {
			const retested = !!original;
			if (!original) {
				original = { times, result: measure(setup, times) };
				setup = recommend(setup, times);
				syncControls();
			}
			showResults(retested ? "retest" : "suggestion");
		}
	}
	// The popup content is replaced on each visit. Keep key listeners local
	// to this dialog and discard an unfinished gesture on blur or Escape.
	const events = new AbortController();
	const { signal } = events;
	dialog.addEventListener("keydown", keydown, { signal });
	dialog.addEventListener("keyup", keyup, { signal });
	window.addEventListener(
		"blur",
		() => {
			if (held) {
				cancelKey();
				showStep();
			}
		},
		{ signal },
	);
	dialog.addEventListener(
		"close",
		() => {
			if (dialog.open && card.isConnected) return;
			cancelKey();
			events.abort();
		},
		{ signal },
	);
	syncControls();
	showStep();
	repeat.focus({ preventScroll: true });
}
