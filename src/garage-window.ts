import { openCalibration } from "./calibration.ts";
import { type GarageTab, openGarage, restarts } from "./garage.ts";
import { t } from "./language.ts";
import { startAfresh } from "./new-start.ts";
import { type Setup, writeLocal } from "./preferences.ts";
import type { Simulator } from "./simulator.ts";
import { say } from "./toast.ts";

const temporary = t(
	"This browser cannot save. The change lasts until you leave.",
);

// Look at the car from ahead on its left, and at the trailer from behind.
const corners: Record<
	Exclude<GarageTab, "seat">,
	[azimuth: number, elevation: number, zoom: number]
> = { car: [-2.42, 0.2, 8.4], trailer: [-0.82, 0.22, 9.4] };
function look(sim: Simulator, tab: GarageTab) {
	if (tab === "seat") sim.sit();
	else sim.lookFrom(...corners[tab]);
}

let unused: Setup | undefined; // chosen, but not applied

// Try a car, a trailer or a seat position on the real picture, then keep it or
// go back to how it was.
export function openGarageFor(sim: Simulator, draft?: Setup) {
	const { windows, render } = sim;
	unused = undefined;
	const goBack = sim.rememberView();
	let kept = false;
	let latest = draft ?? sim.setup;
	openGarage(
		sim.setup,
		sim.session.dynamics.grip,
		windows.popup,
		(next: Setup, tab: GarageTab) => {
			latest = next;
			render.vehicle(next.d);
			sim.applyView(next);
			look(sim, tab);
			sim.changed = true;
		},
		(next: Setup, save: boolean) => {
			kept = true;
			windows.close();
			const saved = sim.adopt(next) && (!save || writeLocal("school", next));
			if (!saved) say(temporary);
			else if (save) say("Saved as your driving school's rig.", "done");
		},
		draft,
	);
	const back = () => openGarageFor(sim, latest);
	windows.lead("calibrate", () => openKeyboard(sim), back);
	windows.leaving = () => {
		goBack();
		if (kept) return;
		sim.applyView(sim.setup);
		render.vehicle(sim.session.d);
		sim.changed = true;
		if (JSON.stringify(latest) !== JSON.stringify(sim.setup)) unused = latest;
	};
}

// Closing the garage applies nothing. Whoever is back at the wheel can still
// have what they chose, also when they came from the pause window.
export function offerChoice(sim: Simulator) {
	const setup = unused;
	unused = undefined;
	if (!setup) return;
	const adopt = () => sim.adopt(setup);
	say("Your choice in the garage was not applied.", undefined, {
		label: "Use it",
		act: () =>
			restarts(setup.d, sim.setup.d) ? startAfresh(sim, adopt) : adopt(),
	});
}

export function openKeyboard(sim: Simulator) {
	const { windows, keyboard } = sim;
	openCalibration(windows, keyboard, (next) =>
		say(sim.setKeyboard(next) ? "Keyboard steering saved." : temporary, "done"),
	);
}
