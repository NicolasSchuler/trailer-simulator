import { t } from "./language.ts";

// Everything a driver can do, in one place. The keyboard, the on-screen key
// hints, wheel and gamepad buttons, the controls page and the documentation
// check all read this table, so none of them can drift from the others.
export type ActionGroup = "drive" | "gearbox" | "lights" | "view" | "session";

export interface ActionSpec {
	label: string;
	group: ActionGroup;
	keys: readonly string[]; // KeyboardEvent.code
	hold?: boolean; // active while held, otherwise once per press
	button?: boolean; // can be assigned to a wheel or gamepad button
}

const define = <Name extends string>(table: Record<Name, ActionSpec>) => {
	for (const spec of Object.values<ActionSpec>(table))
		spec.label = t(spec.label);
	return table;
};

export const actions = define({
	forward: {
		label: "Drive forward or accelerate",
		group: "drive",
		keys: ["KeyW", "ArrowUp"],
		hold: true,
	},
	reverse: {
		label: "Reverse or brake",
		group: "drive",
		keys: ["KeyS", "ArrowDown"],
		hold: true,
	},
	steerLeft: {
		label: "Steer left",
		group: "drive",
		keys: ["KeyA", "ArrowLeft"],
		hold: true,
	},
	steerRight: {
		label: "Steer right",
		group: "drive",
		keys: ["KeyD", "ArrowRight"],
		hold: true,
	},
	centre: {
		label: "Centre the wheel",
		group: "drive",
		keys: ["KeyC"],
		hold: true,
	},
	brake: {
		label: "Brake",
		group: "drive",
		keys: ["Space"],
		hold: true,
		button: true,
	},
	creep: {
		label: "Creep, or clutch in Manual",
		group: "drive",
		keys: ["ShiftLeft", "ShiftRight"],
		hold: true,
		button: true,
	},
	cruise: {
		label: "Hold this speed on the open road",
		group: "drive",
		keys: ["Digit0", "Numpad0"],
		button: true,
	},
	gearUp: {
		label: "Shift up",
		group: "gearbox",
		keys: ["Period"],
		button: true,
	},
	gearDown: {
		label: "Shift down",
		group: "gearbox",
		keys: ["Comma"],
		button: true,
	},
	parkingBrake: {
		label: "Parking brake",
		group: "gearbox",
		keys: ["Digit5", "Numpad5"],
		button: true,
	},
	restartEngine: {
		label: "Restart a stalled engine",
		group: "gearbox",
		keys: ["KeyO"],
		button: true,
	},
	signalLeft: {
		label: "Signal left",
		group: "lights",
		keys: ["KeyJ"],
		button: true,
	},
	signalRight: {
		label: "Signal right",
		group: "lights",
		keys: ["KeyK"],
		button: true,
	},
	hazards: {
		label: "Hazard lights",
		group: "lights",
		keys: ["KeyU"],
		button: true,
	},
	beam: {
		label: "Dipped headlights",
		group: "lights",
		keys: ["KeyL"],
		button: true,
	},
	fog: { label: "Rear fog lamp", group: "lights", keys: ["KeyG"] },
	wipers: {
		label: "Cycle the wipers",
		group: "lights",
		keys: ["KeyI"],
		button: true,
	},
	mirrorLeft: {
		label: "Enlarge the left mirror",
		group: "view",
		keys: ["KeyQ"],
		hold: true,
		button: true,
	},
	mirrorRight: {
		label: "Enlarge the right mirror",
		group: "view",
		keys: ["KeyE"],
		hold: true,
		button: true,
	},
	lookLeft: {
		label: "Look left",
		group: "view",
		keys: ["KeyX"],
		hold: true,
		button: true,
	},
	lookRight: {
		label: "Look right",
		group: "view",
		keys: ["KeyB"],
		hold: true,
		button: true,
	},
	lean: {
		label: "Lean out and look back",
		group: "view",
		keys: ["KeyZ"],
		hold: true,
		button: true,
	},
	driverView: {
		label: "Return to the driver's seat",
		group: "view",
		keys: ["KeyF"],
		button: true,
	},
	walkAround: {
		label: "Walk around the rig",
		group: "view",
		keys: ["KeyV"],
		button: true,
	},
	map: { label: "Expand the map", group: "view", keys: ["KeyM"] },
	paths: { label: "Show wheel paths", group: "view", keys: ["KeyT"] },
	stepOut: {
		label: "Step out at the hitch",
		group: "session",
		keys: ["Enter", "NumpadEnter"],
	},
	explain: {
		label: "Explain this step",
		group: "session",
		keys: ["KeyH"],
		button: true,
	},
	rewind: {
		label: "Rewind a few seconds",
		group: "session",
		keys: ["Backspace"],
		button: true,
	},
	restart: {
		label: "Restart the exercise",
		group: "session",
		keys: ["KeyR"],
		button: true,
	},
	review: {
		label: "Watch the last drive again",
		group: "session",
		keys: ["KeyP"],
	},
	sound: { label: "Toggle sound", group: "session", keys: ["KeyN"] },
	pause: {
		label: "Pause",
		group: "session",
		keys: ["Escape"],
		button: true,
	},
});
export type Action = keyof typeof actions;

export const actionNames = Object.keys(actions) as Action[];
const byKey = new Map<string, Action>();
for (const name of actionNames)
	for (const key of actions[name].keys) byKey.set(key, name);
export const actionForKey = (code: string) => byKey.get(code);

const printed: Record<string, string> = {
	Space: t("Space"),
	Backspace: t("Backspace"),
	Escape: t("Esc"),
	Period: ".",
	Comma: ",",
	ShiftLeft: t("Shift"),
	ShiftRight: t("Shift"),
	ArrowUp: "↑",
	ArrowDown: "↓",
	ArrowLeft: "←",
	ArrowRight: "→",
};
// The label on the key cap, as shown in hints and in the documentation.
export const keyLabel = (code: string) =>
	printed[code] ?? code.replace(/^(Key|Digit|Numpad)/, "");
export const keyFor = (name: Action) => keyLabel(actions[name].keys[0]);
