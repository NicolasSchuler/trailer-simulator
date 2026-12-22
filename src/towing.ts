import { inGerman, t } from "./language.ts";
import type { referenceRun } from "./preferences.ts";
import { body, carOf, type Dimensions } from "./rig.ts";

// What a car and a trailer mean for each other: the weight that the law allows
// and how the pair behaves.
export const kilograms = (n: number) =>
	inGerman()
		? `${n.toLocaleString("de-DE")}\u00a0kg`
		: `${n.toLocaleString("en-GB")} kg`;

// The car's registration document states what it may tow: field O.1 for a
// trailer with a brake of its own, field O.2 for one without. The second is
// never more than half the car's weight or 750 kg.
const withoutBrake = 750;
const halfOf = (mass: number) => Math.floor(mass / 20) * 10;
export const towLimit = (d: Dimensions) => {
	const { mass, towLimit } = carOf(d);
	return d.braked ? towLimit : Math.min(withoutBrake, halfOf(mass));
};

type Loaded = Dimensions & { mass: number };
export function weightCheck(d: Loaded) {
	const limit = towLimit(d),
		weight = kilograms(d.mass);
	if (d.mass <= limit)
		return {
			allowed: true,
			share: d.mass / limit,
			title: t("Allowed on the road"),
			text: d.braked
				? t`${weight}. This car may tow ${kilograms(limit)}.`
				: t`${weight}. Without a brake it may weigh ${kilograms(limit)}.`,
		};
	const rule = d.braked
		? "this car may tow (field O.1 of its registration document)"
		: "it may weigh without a brake (field O.2 of the car's registration document)";
	return {
		allowed: false,
		share: 1,
		title: t("Too heavy for the road"),
		text: t`${weight} is ${kilograms(d.mass - limit)} more than ${t(rule)}. You can still try it here.`,
	};
}

// A pair of vehicles with the results of its reference manoeuvres.
export interface Behaviour extends ReturnType<typeof referenceRun> {
	d: Dimensions;
}
// What a learner will notice first, compared with the rig they know.
export function manner(now: Behaviour, known: Behaviour, name: string) {
	const ratio = (key: "bend" | "stop" | "tap" | "circle") =>
		now[key] / known[key];
	const bend = ratio("bend");
	const first =
		bend > 1.05
			? t`Bends faster than ${name}. Steer less and correct sooner.`
			: bend < 0.95
				? t`Bends more slowly than ${name}. Start the turn earlier, then wait.`
				: t`Bends much like ${name}.`;
	const others: [boolean, string][] = [
		[ratio("stop") > 1.06, "It needs more room to stop."],
		[ratio("circle") > 1.05, "The car needs more room to turn."],
		[ratio("tap") < 0.8, "It takes longer to get going."],
		[ratio("tap") > 1.15, "It jumps at a touch of the pedal."],
	];
	const next = others.find(([applies]) => applies);
	return next ? `${first} ${t(next[1])}` : first;
}

// Both pairs from above after the same three metres in reverse. The car points
// right, and one unit is a metre.
export function fromAbove(now: Behaviour, known: Behaviour) {
	const trailer = (name: string, { d, bend }: Behaviour) => {
		const { boxFront, boxBack } = body(d);
		const [front, back] = [boxFront - d.drawbar, -boxBack - d.drawbar];
		return `<g class="${name}" transform="rotate(${bend.toFixed(1)})"><path d="M0 0L${front} -.45M0 0L${front} .45"/><rect x="${back}" y="${-d.width / 2}" width="${front - back}" height="${d.width}" rx=".08"/></g>`;
	};
	const { width } = carOf(now.d);
	return `<svg viewBox="-6 -3 8 4.2" aria-hidden="true">${trailer("known", known)}<path class="car" d="M3 ${-width / 2}H.5q-.32 0-.32 .32V${width / 2 - 0.32}q0 .32 .32 .32H3z"/><path class="glass" d="M.55 -.62q-.2 .62 0 1.240l.42-.1q-.12-.52 0-1.040z"/>${trailer("now", now)}<circle r=".09"/></svg>`;
}
