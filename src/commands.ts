import { type Action, actionForKey, actions } from "./actions.ts";
import { explainNow } from "./explain-window.ts";
import { startAfresh } from "./new-start.ts";
import { on } from "./page.ts";
import { openPause, watchDrive } from "./pause-window.ts";
import { goBack, stepOut } from "./rig-work.ts";
import type { Simulator } from "./simulator.ts";

type Perform = (action: Action) => void;

// What a single press does. Actions that last as long as they are held, like
// steering and braking, go straight to the Input class instead.
export function commands(sim: Simulator): Perform {
	// Checks and tasks have a place of their own. Every view key leads there, so
	// that nobody loses sight of what the panel asks.
	const look = (elsewhere: () => void) => {
		const { inspecting, rigWork } = sim.session;
		if (inspecting || rigWork) goBack(sim);
		else elsewhere();
	};
	const table: Partial<Record<Action, () => void>> = {
		cruise: () => sim.toggleCruise(),
		signalLeft: () => sim.signal(-1),
		signalRight: () => sim.signal(1),
		hazards: () => sim.signal(2),
		beam: () => sim.toggleBeam(),
		fog: () => sim.toggleFog(),
		wipers: () => sim.cycleWipers(),
		driverView: () => look(() => sim.sit()),
		lean: () => look(() => sim.lean()),
		walkAround: () => look(() => sim.walk()),
		map: () => sim.toggleMap(),
		paths: () => sim.togglePaths(),
		stepOut: () => stepOut(sim),
		explain: () => explainNow(sim),
		rewind: () => sim.rewind(),
		restart: () => startAfresh(sim, () => sim.restart()),
		review: () => watchDrive(sim),
		sound: () => sim.toggleSound(),
		pause: () => (sim.windows.open ? sim.windows.close() : openPause(sim)),
	};
	return (action) => {
		const act = table[action];
		if (act) act();
		else sim.drivetrain.perform(action, sim.session);
		sim.changed = true;
	};
}

// The letter printed on the key counts: Y and Z trade places on a German one.
const position = (e: KeyboardEvent) =>
	e.code === "KeyY" && e.key.toLowerCase() === "z" ? "KeyZ" : e.code;

export function listenToKeys(sim: Simulator, perform: Perform) {
	const { input, windows } = sim;
	const down = new Map<string, string>();

	// Space on a focused button presses that button, unless the rig could roll.
	const pressesButton = (e: KeyboardEvent) => {
		const { session: s } = sim;
		if (e.code !== "Space" || !(e.target instanceof HTMLButtonElement))
			return false;
		if (!e.target.matches(":focus-visible")) return false;
		const { gear, parkingBrake } = s.dynamics;
		const secured = !gear || gear === "P" || gear === "N" || parkingBrake;
		return (
			s.rigWork ||
			s.inspecting ||
			!!s.outcome ||
			(s.watching && e.target.id !== "playback") ||
			(!s.speed && secured && !s.road)
		);
	};
	// Enter belongs to the button that has the focus. Without one it leaves the
	// car at the hitch.
	const leavesCar = (target: HTMLElement) =>
		sim.session.nearHitch && !target.matches(":focus-visible");
	// Escape goes one step back at a time: from the big map to the road, from
	// the window or outside to the seat, and only then into the pause.
	const stepBack = (): Action => {
		const { inspecting, rigWork } = sim.session;
		if (sim.mapOpen) return "map";
		const away = sim.place !== "seat" && !inspecting && !rigWork;
		return away ? "driverView" : "pause";
	};
	window.addEventListener("keydown", (e) => {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		sim.startSound();
		if (sim.replay) return sim.replay.key(e);
		if (windows.open) {
			const again = document.getElementById("again");
			if (sim.session.outcome && e.code === "KeyR" && !e.repeat) again?.click();
			return;
		}
		if (e.target instanceof HTMLInputElement && e.code.startsWith("Arrow"))
			return;
		if (sim.drivetrain.key(e, sim.session)) {
			sim.changed = true;
			return;
		}
		if (pressesButton(e)) return;
		const code = position(e);
		const action = actionForKey(code);
		if (!action) return;
		const target = e.target instanceof HTMLElement ? e.target : document.body;
		if (action === "stepOut" && !leavesCar(target)) return;
		e.preventDefault();
		if (actions[action].hold) {
			if (e.repeat && !input.keys.has(code)) return;
			// Whoever drives on has done with the last button.
			if (sim.atTheWheel && actions[action].group === "drive") target.blur();
			down.set(e.code, code);
			input.setKey(code, true, e.timeStamp);
			sim.changed = true;
			if (code === "Space" && sim.session.watching && !e.repeat)
				sim.play(!sim.session.playing);
		} else if (!e.repeat) perform(action === "pause" ? stepBack() : action);
	});
	window.addEventListener("keyup", (e) => {
		if (e.key === "Meta") {
			for (const held of down.values()) input.setKey(held, false, e.timeStamp);
			down.clear();
			sim.changed = true;
			return;
		}
		const code = down.get(e.code) ?? position(e);
		down.delete(e.code);
		input.setKey(code, false, e.timeStamp);
		sim.changed = true;
	});
	window.addEventListener("blur", () => down.clear());
}

// Every button with data-action does the same as its key. Hold it like a pedal
// if the action lasts, otherwise click it.
export function listenToButtons(sim: Simulator, perform: Perform) {
	const { input } = sim;
	for (const button of document.querySelectorAll<HTMLButtonElement>(
		"button[data-action]",
	)) {
		const action = button.dataset.action as Action;
		// Leaning out lasts as long as the key is held. On a button that would tie
		// up the hand that steers, so there it is a switch.
		if (!actions[action].hold || action === "lean") {
			button.onclick = () => perform(action);
			continue;
		}
		const code = actions[action].keys[0];
		let finger: number | undefined;
		const release = (e: PointerEvent) => {
			if (finger !== e.pointerId) return;
			finger = undefined;
			input.setKey(code, false, e.timeStamp);
			sim.changed = true;
		};
		button.onpointerdown = (e) => {
			if (finger !== undefined || (e.pointerType === "mouse" && e.button))
				return;
			e.preventDefault();
			// Creep is a switch for a finger. A clutch has to be held.
			if (
				action === "creep" &&
				e.pointerType === "touch" &&
				!sim.drivetrain.hints.creep
			) {
				input.creeping = !input.creeping;
				sim.changed = true;
				return;
			}
			finger = e.pointerId;
			button.setPointerCapture(e.pointerId);
			input.setKey(code, true, e.timeStamp);
			sim.changed = true;
		};
		button.onpointerup = release;
		button.onpointercancel = release;
		button.onlostpointercapture = release;
	}
	on("take", () => sim.takeOver());
}
