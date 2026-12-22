import { type Course, courses } from "./course.ts";
import { decimal, t } from "./language.ts";
import { on } from "./page.ts";
import type { Simulator } from "./simulator.ts";

const worthKeeping = 300; // metres

// In the yard a new start costs seconds. On the open road it throws minutes
// away, so ask whoever has pressed one key or button.
export function startAfresh(sim: Simulator, start: () => void) {
	const { windows, session, pilot } = sim;
	const { road, outcome } = session;
	if (!road || outcome || pilot || road.travelled < worthKeeping)
		return start();
	windows.popup(
		"Start again?",
		`<p>${t`You have driven ${decimal(road.travelled / 1000, 1)} km. A new start takes you back to the beginning.`}</p>
	<div class="row"><button type="button" id="startAfresh">${t("Start again")}</button><button type="button" class="action" id="driveOn" autofocus>${t("Drive on")}</button></div>`,
		"small",
	);
	on("driveOn", windows.close);
	on("startAfresh", () => {
		windows.close();
		start();
	});
}

// The switch in the header. During the exam it opens the list of its parts.
export function switchMode(sim: Simulator, solo: boolean) {
	if (sim.exam.run) return sim.setSolo(solo);
	if (solo !== sim.session.assessed) startAfresh(sim, () => sim.setSolo(solo));
}

// A link such as #country opens that exercise directly.
export function followHash(sim: Simulator, hash: string, initial = false) {
	const course = hash.slice(1);
	if (!Object.hasOwn(courses, course)) return false;
	if (sim.exam.run) {
		sim.exam.open(sim.setup.d.braked);
		return true;
	}
	if (sim.replay) sim.replay.close();
	const go = () => {
		sim.windows.close();
		sim.start(course as Course);
	};
	if (initial) go();
	else startAfresh(sim, go);
	return true;
}
