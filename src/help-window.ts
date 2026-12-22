import {
	type Action,
	type ActionGroup,
	actionNames,
	actions,
	keyLabel,
} from "./actions.ts";
import { t, texts } from "./language.ts";
import { el } from "./page.ts";
import { limitSign, type SignName, sign } from "./signs.ts";
import type { Simulator } from "./simulator.ts";
import { symbols } from "./strip.ts";
import { tabList, tabPanel, tabs } from "./tabs.ts";
import { gamepadButtons, pressName } from "./wheel-profiles.ts";
import { safe } from "./words.ts";

const groups: Record<ActionGroup, string> = texts({
	drive: "Driving",
	gearbox: "Gearbox",
	lights: "Lights and wipers",
	view: "Looking around",
	session: "Practice",
});
const kbd = (keys: readonly string[]) =>
	[...new Set(keys.map(keyLabel))].map((key) => `<kbd>${key}</kbd>`).join(" ");
const list = (rows: readonly (readonly [string, string])[]) =>
	`<dl class="keys">${rows.map(([key, text]) => `<div><dt>${t(key)}</dt><dd>${t(text)}</dd></div>`).join("")}</dl>`;

const inGroup = (group: ActionGroup) =>
	actionNames.filter((name) => actions[name].group === group);
const row = (name: Action) =>
	[kbd(actions[name].keys), actions[name].label] as const;

const selecting = list([
	[
		`${kbd(["Digit1", "Digit2", "Digit3", "Digit4"])}`,
		"Automatic: P, R, N, D. Hold the brake to shift.",
	],
	[
		`${kbd(["Digit1", "Digit2", "Digit3", "Digit4"])}`,
		"Manual: neutral, reverse, first, second. Hold the clutch to shift.",
	],
]);

const pad = () =>
	list([
		["Left stick", "Steer"],
		["Right trigger", "Drive forward, or accelerate"],
		["Left trigger", "Reverse, or brake with a gearbox or on the road"],
		["Right stick", "Look around"],
		...actionNames.flatMap((name) => {
			const press = gamepadButtons[name];
			return press
				? [[pressName(press, "", true), actions[name].label] as const]
				: [];
		}),
	]);

const meanings: readonly (readonly [SignName, string, string])[] = texts([
	[
		"steerLeft",
		"Blue circle",
		"Do this now. A wheel means steering, a plain arrow means driving.",
	],
	[
		"caution",
		"Red triangle",
		"Look out. Something needs your attention before you go on.",
	],
	["stop", "Stop", "Brake until you stand still."],
	["done", "Green circle", "Reached, or well done."],
]);
// The displays around the view, drawn in small like the real ones.
const drawing = (inside: string) =>
	`<svg viewBox="0 0 48 48" aria-hidden="true">${inside}</svg>`;
const displays: readonly (readonly [string, string, string])[] = texts([
	[
		limitSign(80),
		"Speed limit",
		"The limit for you, with a trailer. In Guided it stands beside your speed on the open road.",
	],
	[
		drawing(
			'<rect y="13" width="48" height="22" rx="4" fill="var(--raised)"/><path d="M24 13v22" stroke="var(--muted)" stroke-width="2"/><rect x="30" y="14" width="15" height="20" rx="3" fill="#ffbf4838" stroke="var(--amber)" stroke-width="2"/><rect x="13" y="13" width="4.5" height="22" rx="2" fill="#fff"/>',
		),
		"Steering gauge",
		"White is your wheel, amber is the coach's hint. When both meet, the gauge turns green. When the coach asks you to stop, there is no hint, because there is nothing to steer.",
	],
	[
		drawing(
			'<g fill="none" stroke="#8b979f" stroke-width="6"><circle cx="24" cy="24" r="19"/><path d="M6 24h36M24 24v18" stroke-width="5"/></g><circle cx="24" cy="24" r="6.5" fill="#8b979f"/><path d="M20 5.4a19 19 0 0 1 8 0" fill="none" stroke="var(--amber)" stroke-width="7"/>',
		),
		"Gold mark on the rim",
		"At the top, it tells you that the front wheels point straight ahead. After a full turn it is there again, so look at the gauge too.",
	],
	[
		drawing(
			'<path d="M3 9v30M45 9v30" stroke="#fff" stroke-width="3"/><rect x="12" y="12" width="20" height="10" rx="3" fill="var(--amber)"/><rect x="15" y="26" width="22" height="10" rx="3" fill="#b9c6ce"/>',
		),
		"Your lane",
		"Below your speed on the open road, in Guided. The white lines are the edges of your lane, amber is the car and grey is the trailer. What sticks out turns red.",
	],
	[
		drawing(
			'<path d="M8 16h26v14a9 9 0 0 1-9 9h-8a9 9 0 0 1-9-9z" fill="#fff"/><path d="M11.500 19.500h19v4h-19z" fill="#8a5a33"/><g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M35 20.500h2a5 5 0 0 1 0 10h-3"/><path d="M16 6q-2 2.500 0 5M26 6q-2 2.500 0 5" stroke-width="2.500"/></g>',
		),
		"Coffee",
		"On the map of the open road. It shows how much is left in your cup. Smooth driving keeps it there.",
	],
]);
const meaning = (picture: string, title: string, text: string) =>
	`<li><i class="sign">${picture}</i><p><b>${title}</b><br>${text}</p></li>`;

// Help on the controls and on everything the display shows. The keys come from
// the table that the keyboard itself reads.
export function openHelp(sim: Simulator) {
	const { input, windows } = sim;
	windows.popup(
		"Help",
		`${tabList("Help", { keys: "Keys", mouse: "Mouse and touch", pad: "Gamepad", display: "What you see" })}
	${tabPanel("keys", `<div class="columns">${(Object.keys(groups) as ActionGroup[]).map((group) => `<div><h3>${groups[group]}</h3>${list(inGroup(group).map(row))}${group === "gearbox" ? selecting : ""}</div>`).join("")}</div>`)}
	${tabPanel(
		"mouse",
		`<div class="columns"><div><h3>${t("Mouse or trackpad")}</h3>${list([
			["Drag the rim", "Steer like at a real wheel"],
			["Scroll", "Steer in small steps"],
			["Drag the view", "Look around. Double-click to look ahead again."],
			["Click a mirror", "Enlarge it, and once more to close it"],
			["Click the map", "Enlarge it"],
		])}</div><div><h3>${t("Phone or tablet")}</h3>${list([
			[
				"Steering bar",
				"Slide it. The amber mark shows where the coach would steer.",
			],
			["Pedals", "Hold them down. Creep makes the car as slow as it can go."],
			["Drag the view", "Look around"],
			["Tap a mirror", "Enlarge it"],
		])}</div><div><h3>${t("Symbols below the view")}</h3>${list(symbols)}</div></div>`,
	)}
	${tabPanel("pad", `<p>${input.deviceName ? t`${safe(input.deviceName)} is connected.` : t("Press a button on the gamepad to connect it. Steering wheels have their own setup in Settings.")}</p><div class="columns one">${pad()}</div>`)}
	${tabPanel(
		"display",
		`<ul class="legend">${meanings.map(([name, title, text]) => meaning(sign(name), title, text)).join("")}${displays.map((display) => meaning(...display)).join("")}</ul>
		<h3>${t("The map")}</h3><p>${t("The dashed line is one good path for this rig, not the only one. The white line shows where the trailer goes if you hold the wheel as it is. Green is where the whole rig has to end up. On the open road, amber stretches need less speed than you have now, and red ones need your brake.")}</p>
		<h3>${t("What this can teach you")}</h3><p>${t("The rig follows the same geometry and forces as a real one, but every car and trailer has its own turning points. Traffic is scripted, and nothing here watches where you really look. Use it to understand and to practise, and let your instructor judge your driving.")}</p>`,
	)}
	<details><summary>${t("Licences")}</summary><pre id="notices"></pre></details>`,
		"large",
	);
	const first = { wheel: "keys", keys: "keys", touch: "mouse", pad: "pad" };
	tabs(el("content"), first[input.hands]);
	const notices = document.getElementById("licences");
	el("notices").textContent =
		notices instanceof HTMLTemplateElement
			? notices.content.textContent
			: t("Rangierplatz is available under the MIT License.");
}
