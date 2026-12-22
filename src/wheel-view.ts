import { t } from "./language.ts";
import type { Guide } from "./wheel-guide.ts";

// The driver's wheel and pedals as a picture that moves along with them. The
// mark shows where the top of the wheel has gone.
const pedals = {
	clutch: t("Clutch [picture]"),
	brake: t("Brake"),
	accelerator: t("Throttle"),
};

export const wheelView = `<div class="wheelView" aria-hidden="true">
	<div class="rim"><svg viewBox="0 0 140 140">
		<g>
			<path class="spokes" d="M22 66q26 0 30 8M118 66q-26 0-30 8M70 90v30"/>
			<path class="hub" d="M52 62h36v14q-6 14-18 14t-18-14z"/>
			<circle cx="70" cy="70" r="51"/>
			<path class="mark" d="M70 11v16"/>
		</g>
		<path class="arrow" d="M80 5a66 66 0 0 1 54 54m-11-9 11 9 6-13"/>
	</svg><output></output></div>
	${Object.entries(pedals)
		.map(
			([role, name]) =>
				`<div class="travel" data-role="${role}"><span><b></b></span>${name}</div>`,
		)
		.join("")}
</div>`;

export function showWheel(
	view: Element,
	{ turn, ...travel }: ReturnType<Guide["view"]>,
) {
	const degrees = Math.round(turn);
	const side = t(degrees < 0 ? " left" : degrees > 0 ? " right" : "");
	const output = view.querySelector("output");
	const text = `${Math.abs(degrees)}°${side}`;
	if (output && output.textContent !== text) output.textContent = text;
	const wheel = view.querySelector("g");
	if (wheel) wheel.style.transform = `rotate(${turn.toFixed(1)}deg)`;
	for (const bar of view.querySelectorAll<HTMLElement>("[data-role]")) {
		const share = travel[bar.dataset.role as keyof typeof travel];
		bar.style.setProperty("--travel", share.toFixed(3));
	}
}
