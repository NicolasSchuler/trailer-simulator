import { keyFor } from "./actions.ts";
import { shuffle } from "./challenge-window.ts";
import { icon } from "./icons.ts";
import { t } from "./language.ts";
import { openLogbookFor } from "./logbook-window.ts";
import { switchMode } from "./new-start.ts";
import { optionChoices } from "./options.ts";
import { el, on } from "./page.ts";
import type { Simulator } from "./simulator.ts";
import { say } from "./toast.ts";
import { counted } from "./words.ts";

interface PauseLinks {
	explain(): void;
	garage(): void;
	settings(): void;
	help(): void;
}
let links: PauseLinks;
export const linkPause = (next: PauseLinks) => {
	links = next;
};

const choice = (id: string, name: string, text: string, key = "") =>
	`<li><button type="button" class="quiet" id="${id}"><i>${icon(name)}</i><span>${t(text)}</span>${key && `<kbd>${key}</kbd>`}</button></li>`;

// The hub: everything one may want while the drive stands still. On a phone
// it also holds what has no room beside the title.
export function openPause(sim: Simulator) {
	const { session: s, windows, exam, options } = sim;
	if (s.outcome) return sim.showResult();
	const facts = [
		!exam.run && t(s.assessed ? "Solo" : "Guided"),
		optionChoices.weather[sim.weather],
		s.course === "corner" &&
			!s.challenge &&
			t`${s.corrections} of 3 forward corrections`,
		s.strikes && counted(s.strikes, "contact"),
	].filter(Boolean);
	const { sound } = options;
	windows.popup(
		"Paused",
		`<p><b>${t(sim.title)}</b><br><small>${facts.join(" · ")}</small></p>
	<ul class="choicesList">
	${choice("again", "reset", "Start again", keyFor("restart"))}
	${exam.run ? "" : choice("otherMode", s.assessed ? "instructor" : "wheel", s.assessed ? "Start again in Guided, with a coach" : "Start again in Solo, on your own")}
	${exam.run ? "" : choice("lesson", "book", "Explain this exercise")}
	${canReplay(sim) ? choice("watchRun", "replay", "Watch my drive", keyFor("review")) : ""}
	${s.challenge ? choice("shuffle", "practice", "Try another starting position") : ""}
	${exam.run ? choice("examProgress", "exam", "Mock exam progress") : choice("another", "flag", "Choose another exercise") + choice("toLogbook", "star", "Logbook")}
	${choice("toSettings", "sliders", "Settings")}
	${choice("toGarage", "car", "Garage")}
	${choice("toSound", sound ? "volume" : "mute", sound ? "Sound is on" : "Sound is off", keyFor("sound"))}
	${choice("toHelp", "help", "Help")}
	</ul>
	<div class="row"><button type="button" class="action" id="resume" autofocus>${t("Continue")}</button></div>`,
		"small",
	);
	const back = () => openPause(sim);
	on("resume", windows.close);
	on("again", () => {
		windows.close();
		sim.restart();
	});
	on("otherMode", () => {
		windows.close();
		switchMode(sim, !s.assessed);
	});
	windows.lead("lesson", links.explain, back);
	on("watchRun", () => watchDrive(sim));
	on("shuffle", () => shuffle(sim));
	windows.lead("examProgress", sim.showMenu, back);
	windows.lead("another", sim.showMenu, back);
	windows.lead("toLogbook", () => openLogbookFor(sim), back);
	windows.lead("toSettings", links.settings, back);
	windows.lead("toGarage", links.garage, back);
	on("toSound", () => {
		sim.toggleSound();
		openPause(sim);
		el("toSound").focus();
	});
	windows.lead("toHelp", links.help, back);
}

const canReplay = ({ session: s, record }: Simulator) =>
	record.moved && !s.watching;
// The film of this drive, and afterwards the pause or result window.
export function watchDrive(sim: Simulator) {
	if (canReplay(sim)) sim.startReplay(() => openPause(sim));
	else
		say(
			sim.session.road
				? "The open road has no replay. Rewind takes you back a few seconds."
				: "Drive a few metres first. Then you can watch yourself.",
		);
}
