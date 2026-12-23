import { check, radios, select } from "./fields.ts";
import { icon } from "./icons.ts";
import { idleRecording, listenToRecording } from "./idle-recording.ts";
import { decimal, type Language, t } from "./language.ts";
import { language, languages, switchLanguage } from "./language-switch.ts";
import { type Options, optionChoices } from "./options.ts";
import { el, label, show } from "./page.ts";
import type { Simulator } from "./simulator.ts";
import { tabList, tabPanel, tabs } from "./tabs.ts";
import type { Weather } from "./weather.ts";
import { lower } from "./words.ts";

interface SettingsLinks {
	keyboard(): void; // calibrate the keyboard
	wheel(): void; // set up a steering wheel
}
export type SettingsTab = "conditions" | "driving" | "picture" | "aids";

type List = keyof typeof optionChoices;
const choices = (name: List) =>
	Object.entries(optionChoices[name]) as [string, string][];
const pictures = {
	clear: "sun",
	overcast: "overcast",
	rain: "rain",
	fog: "fog",
	night: "night",
};

// Every change takes effect at once. Only a different street or gearbox needs a
// new start, and that waits until the window closes.
export function openSettings(
	sim: Simulator,
	links: SettingsLinks,
	first: SettingsTab = "conditions",
) {
	const { options, windows, drivetrain, instructor, input } = sim;
	const before = { ...options };
	windows.popup(
		"Settings",
		`<form id="settingsForm" novalidate>
	${tabList("Settings", {
		conditions: "Conditions",
		driving: "Driving",
		picture: "Sound and picture",
		aids: "Aids",
	})}
	${tabPanel(
		"conditions",
		`${radios("weather", "Weather", choices("weather"), sim.weather, pictures)}
		<div class="pair">${select("traffic", "Streets", choices("traffic"), options.traffic)}
		${select("roadUsers", "Who else is out there", choices("roadUsers"), options.roadUsers)}</div>
		${drivetrain.road()}
		<p class="footnote" id="restartNote" hidden>${t("The exercise starts again with this change when you close the window.")}</p>`,
	)}
	${tabPanel(
		"driving",
		`${drivetrain.gearbox()}
		<div class="devices">
			<button type="button" id="setUpWheel"><i>${icon("wheel")}</i><span>${t("Steering wheel and pedals")}<small id="wheelFound"></small></span></button>
			<button type="button" id="setUpKeys"><i>${icon("keys")}</i><span>${t("Keyboard steering")}<small>${t("Find the speed that suits your fingers")}</small></span></button>
		</div>`,
	)}
	${tabPanel(
		"picture",
		`${check("sound", options.sound, "Sound")}
		<label class="line">${t("Volume")}<input type="range" min="0" max="100" name="volume" value="${Math.round(options.volume * 100)}"><output id="volumeNow"></output></label>
		${idleRecording}
		${radios("quality", "Picture quality", choices("quality"), options.quality)}
		<p class="footnote" id="qualityNow"></p>
		${check("frameRate", options.frameRate, "Show the frame rate")}
		${sim.exam.run ? "" : radios("language", "Language", Object.entries(languages) as [Language, string][], language())}`,
	)}
	${tabPanel(
		"aids",
		`<p>${t("These help you in Guided. In Solo only the last two stay.")}</p>
		${instructor.aids(`${check("paths", options.paths, "Show where the wheels will go", "Mint lines on the road, orange near an obstacle.")}
		${check("laneHelp", options.laneHelp, "Help me stay in my lane", "Gentle steering support on the open road.")}`)}
		${check("soloGauge", options.soloGauge, "Show the steering gauge in Solo", "Without the amber mark. The drive then counts like one in Guided.")}
		${radios("hints", "Key hints below the view", choices("hints"), options.hints)}`,
	)}
	<div class="row"><button type="submit" class="action">${t("Done")}</button></div></form>`,
	);
	const form = el<HTMLFormElement>("settingsForm");
	tabs(form, first);
	drivetrain.bind(form);
	const release = instructor.bind(form);
	listenToRecording(sim, form);
	const { idle, name } = input.hardware;
	label(
		"wheelFound",
		idle
			? t`${idle.name} is not set up yet`
			: name
				? t`${name} is connected`
				: "Press a button on it to connect",
	);
	const describe = () => {
		label("volumeNow", t`${Math.round(options.volume * 100)}%`);
		const { fps, quality, scale } = sim.render.stats;
		label(
			"qualityNow",
			t`Now ${lower(optionChoices.quality[quality])} at ${decimal(scale, 1)}× resolution, last ${fps} pictures per second. Automatic keeps the drive smooth.`,
		);
	};
	const streetChanged = () =>
		options.traffic !== before.traffic ||
		(options.roadUsers !== before.roadUsers &&
			(sim.session.course === "drive" || !!sim.session.road));
	form.oninput = () => {
		const values = new FormData(form);
		const text = (name: List) => String(values.get(name));
		const weather = text("weather") as Weather;
		sim.choose({
			// The challenge of the day brings its own, which is not a choice.
			...(weather !== sim.weather && { weather }),
			traffic: text("traffic") as Options["traffic"],
			roadUsers: text("roadUsers") as Options["roadUsers"],
			quality: text("quality") as Options["quality"],
			hints: text("hints") as Options["hints"],
			volume: Number(values.get("volume")) / 100,
			sound: values.has("sound"),
			paths: values.has("paths"),
			laneHelp: values.has("laneHelp"),
			soloGauge: values.has("soloGauge"),
			frameRate: values.has("frameRate"),
		});
		sim.startSound();
		show("restartNote", streetChanged());
		describe();
		// First everybody else may hear about the change, because the question
		// before a drive is lost takes the place of this window.
		const spoken = values.get("language") as Language | null;
		if (spoken && spoken !== language())
			setTimeout(() => switchLanguage(sim, spoken));
	};
	describe();
	form.onsubmit = (e) => {
		e.preventDefault();
		windows.dismiss();
	};
	windows.leaving = () => {
		release();
		if (drivetrain.apply(form) || streetChanged()) sim.restart();
	};
	const back = () => openSettings(sim, links, "driving");
	windows.lead("setUpWheel", links.wheel, back);
	windows.lead("setUpKeys", links.keyboard, back);
}
