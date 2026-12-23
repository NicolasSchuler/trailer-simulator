import { type Action, actions, keyFor } from "./actions.ts";
import { icon } from "./icons.ts";
import { t, texts } from "./language.ts";
import { attribute, el, label, pressed, show } from "./page.ts";
import type { Simulator } from "./simulator.ts";

// The strip along the lower edge: lights on the left, pedals and wheel in the
// middle, views on the right, each with the key that does the same.
interface Tool {
	action: Action;
	picture: string;
	text?: string;
}
const lights: Tool[] = [
	{ action: "signalLeft", picture: "left" },
	{ action: "signalRight", picture: "right" },
	{ action: "hazards", picture: "warning" },
	{ action: "beam", picture: "beam" },
	{ action: "fog", picture: "fog" },
	{ action: "wipers", picture: "wiper" },
];
const views: Tool[] = texts([
	{ action: "driverView", picture: "seat", text: "Seat" },
	{ action: "lean", picture: "window", text: "Window" },
	{ action: "walkAround", picture: "orbit", text: "Outside" },
	{ action: "map", picture: "map", text: "Map" },
	{ action: "paths", picture: "path", text: "Paths" },
]);
// Keys that belong together share one name.
const driving: { id: string; keys: Action[]; text: string }[] = texts([
	{ id: "forward", keys: ["forward"], text: "Forward" },
	{ id: "reverse", keys: ["reverse"], text: "Back" },
	{ id: "steer", keys: ["steerLeft", "steerRight"], text: "Steer" },
	{ id: "centre", keys: ["centre"], text: "Centre" },
	{ id: "brake", keys: ["brake"], text: "Brake" },
	{ id: "creep", keys: ["creep"], text: "Creep" },
	{ id: "cruise", keys: ["cruise"], text: "Hold speed" },
	{ id: "look", keys: ["lookLeft", "lookRight"], text: "Look" },
]);
// The symbols with their names. A phone shows neither keys nor tooltips.
export const symbols = [...lights, ...views].map(
	({ action, picture }) =>
		[`<i>${icon(picture)}</i>`, actions[action].label] as const,
);
const hint = (action: Action) => `${actions[action].label} (${keyFor(action)})`;
const tool = ({ action, picture, text = "" }: Tool) =>
	`<button type="button" class="quiet" data-action="${action}" id="tool-${action}" title="${hint(action)}" aria-label="${actions[action].label}" aria-pressed="false"><i>${icon(picture)}</i>${text && `<span>${text}</span>`}<kbd>${keyFor(action)}</kbd></button>`;
const key = (action: Action) =>
	`<button type="button" class="key" data-action="${action}" title="${hint(action)}" aria-label="${actions[action].label}">${keyFor(action)}</button>`;

export function buildStrip() {
	el("strip").innerHTML = `
	<div class="lights" role="group" aria-label="${t("Lights and wipers")}">${lights.map(tool).join("")}</div>
	<div class="keys" role="group" aria-label="${t("Driving keys")}">${driving.map(({ id, keys, text }) => `<span id="hint-${id}">${keys.map(key).join("")}<small id="${id}-text">${text}</small></span>`).join("")}</div>
	<div class="views" role="group" aria-label="${t("Views")}">${views.map(tool).join("")}</div>`;
	// The focus brings a hint into sight that had no room. Then back to the first.
	const hints = el("strip").children[1];
	hints.addEventListener("focusout", () => {
		hints.scrollTop = 0;
	});
}

const signals = [
	["signalLeft", -1],
	["signalRight", 1],
	["hazards", 2],
] as const;
// Someone who has driven this often knows where the pedals are.
const learned = 6;

export function updateStrip(sim: Simulator, leaning: boolean, drives: number) {
	const { session: s, lamps, options, render, place } = sim;
	const { transmission } = s.dynamics;
	attribute("strip", "data-weather", sim.weather);
	show("tool-wipers", sim.weather === "rain");
	// The keys work anyway. The buttons are there where a drive needs them, and
	// as long as something is switched on.
	const { weather } = sim;
	const quiet = s.inYard || s.course === "straight" || s.course === "couple";
	const bright = weather === "clear" || weather === "overcast";
	for (const [name, side] of signals)
		show(`tool-${name}`, !quiet || s.indicator === side);
	show("tool-beam", !!s.road || !bright || lamps.beam);
	show("tool-fog", weather === "fog" || lamps.fog);
	show("tool-paths", !s.assessed && !s.road);
	show("tool-lean", !s.road && place !== "outside");
	show("tool-map", !s.assessed);
	pressed("tool-wipers", render.conditions.wipers !== "off");
	pressed("tool-beam", lamps.beam);
	pressed("tool-fog", lamps.fog);
	pressed("tool-paths", options.paths && !s.assessed);
	pressed("tool-map", sim.mapOpen);
	pressed("tool-driverView", place === "seat" && !leaning);
	pressed("tool-lean", leaning);
	pressed("tool-walkAround", place === "outside");
	for (const [name, side] of signals) {
		pressed(`tool-${name}`, s.indicator === side);
		const { signal } = render.lights;
		attribute(
			`tool-${name}`,
			"data-lit",
			String(!!signal && (signal === side || signal === 2)),
		);
	}
	const pedals = transmission !== "assisted" || !!s.road;
	label("forward-text", pedals ? "Gas" : "Forward");
	label("reverse-text", pedals ? "Brake" : "Back");
	label("creep-text", transmission === "manual" ? "Clutch" : "Creep");
	show("hint-creep", !s.road || transmission === "manual");
	show("hint-centre", !s.road);
	show("hint-cruise", !!s.road);
	const known = options.hints === "auto" && drives >= learned;
	attribute(
		"strip",
		"data-hints",
		options.hints === "off" || known ? "off" : "on",
	);
	for (const button of el("strip").querySelectorAll<HTMLElement>(".key")) {
		const code = actions[button.dataset.action as Action].keys[0];
		button.classList.toggle("down", sim.input.keys.has(code));
	}
}
