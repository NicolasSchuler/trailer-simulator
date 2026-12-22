import { openChallenges, startDaily } from "./challenge-window.ts";
import type { Course } from "./course.ts";
import { recentDrives } from "./history.ts";
import { openLogbook } from "./logbook.ts";
import { siteNames } from "./progress.ts";
import type { Simulator } from "./simulator.ts";

// Stars, badges and earlier drives.
export const openLogbookFor = (sim: Simulator) =>
	openLogbook(sim.windows, {
		drives: recentDrives(),
		begin: sim.begin,
		show(exercise) {
			const site = siteNames.find((name) => name === exercise);
			if (site) openChallenges(sim, site);
			else sim.showMenu(exercise as Course);
		},
		challenge: (daily) => startDaily(sim, daily),
	});
