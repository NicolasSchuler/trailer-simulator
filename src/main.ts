import "./language-choice.ts";
import "./theme.css";
import "./ui.css";
import "./windows.css";
import "./replay.css";
import { commands, listenToButtons, listenToKeys } from "./commands.ts";
import type { Course } from "./course.ts";
import { openDrills } from "./drills-window.ts";
import { DriveLoop } from "./drive-loop.ts";
import { explainNow, introduce } from "./explain-window.ts";
import { offerChoice, openGarageFor, openKeyboard } from "./garage-window.ts";
import { openHelp } from "./help-window.ts";
import { drivesDone } from "./history.ts";
import { Hud } from "./hud.ts";
import { icons } from "./icons.ts";
import { openMenu } from "./menu-window.ts";
import { followHash, startAfresh, switchMode } from "./new-start.ts";
import { el, label, on, show } from "./page.ts";
import { linkPause, openPause } from "./pause-window.ts";
import { conclude, openResult } from "./results-window.ts";
import { listenToRigWork, showCheck, showTasks } from "./rig-work.ts";
import { openSettings, type SettingsTab } from "./settings-window.ts";
import { Simulator } from "./simulator.ts";
import { say } from "./toast.ts";
import { clickWithEveryFinger, followTouch } from "./touch.ts";
import { openWheelSetup } from "./wheel-setup.ts";
import { Windows } from "./windows.ts";

icons();
const windows = new Windows(
	() => {
		sim.spring.stop();
		sim.instructor.silence();
		sim.input.release();
		sim.audio.pause(!!sim.session.outcome);
	},
	() => {
		sim.input.release();
		sim.changed = true;
		if (sim.session.outcome) el("result").focus();
		offerChoice(sim);
	},
);
const sim = startUp();
const hud = new Hud(sim);
hud.drives = drivesDone();
const perform = commands(sim);

function startUp() {
	try {
		const sim = new Simulator(el<HTMLCanvasElement>("world"), windows);
		show("loading", false);
		return sim;
	} catch (error) {
		label(
			"loading",
			"The 3D picture could not start. Turn on WebGL 2 and hardware acceleration in the browser, then reload the page.",
		);
		throw error;
	}
}

// --- Windows ---------------------------------------------------------------

const menu = (chosen?: Course) =>
	openMenu(
		sim,
		{
			begin: (course) => introduce(sim, course),
			aids: () => settings("aids"),
		},
		chosen,
	);
const settings = (tab?: SettingsTab) =>
	openSettings(
		sim,
		{
			keyboard: () => openKeyboard(sim),
			wheel: () =>
				openWheelSetup(windows.popup, sim.input, () => settings("driving")),
		},
		tab,
	);
sim.setUpWheel = () => openWheelSetup(windows.popup, sim.input, windows.close);
const garage = () => openGarageFor(sim);
const help = () => openHelp(sim);
sim.showMenu = menu;
sim.showDrills = (stage, result) =>
	openDrills(sim, () => settings("aids"), stage, result);
sim.showResult = () => openResult(sim);
sim.begin = (course) => introduce(sim, course);
sim.started = () => {
	if (sim.session.inspecting) showCheck(sim);
	if (sim.session.rigWork) showTasks(sim);
};
linkPause({
	explain: () => explainNow(sim, true),
	garage,
	settings: () => settings(),
	help,
});

// --- Controls --------------------------------------------------------------

listenToKeys(sim, perform);
listenToButtons(sim, perform);
listenToRigWork(sim);
followTouch(sim);
clickWithEveryFinger();
on("choose", () => menu());
on("garage", garage);
on("settings", () => settings());
on("help", help);
on("guided", () => switchMode(sim, false));
on("solo", () => switchMode(sim, true));
on("leftMirror", () => sim.enlarge(-1));
on("rightMirror", () => sim.enlarge(1));
on("result", sim.showResult);
on("spotter", () => {
	sim.session.spotterRequested = true;
	say("The spotter is there. If you lose sight of them, stop.");
});
on("watch", () => startAfresh(sim, () => sim.watch()));
on("playback", () => sim.play(!sim.session.playing));
const timeline = el<HTMLInputElement>("timeline");
timeline.oninput = () => sim.seek(Number(timeline.value));
for (const button of el("moments").querySelectorAll("button"))
	button.onclick = () =>
		sim.session.pauseAt(button.dataset.moment as "turnIn" | "follow" | "align");
// Any press may have changed something. Draw once more to be sure.
document.addEventListener("click", () => {
	sim.startSound();
	sim.changed = true;
});
new ResizeObserver(() => {
	sim.render.resize();
	sim.replay?.resize();
	sim.changed = true;
}).observe(el("stage"));

new DriveLoop(sim, hud, {
	perform,
	pause: () => openPause(sim),
	finish: () => {
		if (sim.session.driven !== "demonstration") hud.drives++;
		conclude(sim);
	},
	result: () => windows.interrupt(sim.showResult),
});

window.addEventListener("hashchange", () => followHash(sim, location.hash));
if (!followHash(sim, location.hash, true)) menu();

if (
	import.meta.env?.MODE === "pages" &&
	"serviceWorker" in navigator &&
	location.protocol.startsWith("http")
)
	window.addEventListener("load", () => {
		navigator.serviceWorker.register("./sw.js").catch(() => {});
	});
