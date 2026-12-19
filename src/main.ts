import "./ui.css";
import "./practice.css";
import "./review.css";
import "./activities.css";
import "./challenge.css";
import "./instructor.css";
import { Engine } from "./audio.ts";
import { openCalibration } from "./calibration.ts";
import { type ChallengePlan, openChallenges, reroll } from "./challenge.ts";
import { checks, Inspection } from "./checks.ts";
import { type Course, courses } from "./course.ts";
import { DriveControls } from "./drive-controls.ts";
import { ExamDesk, stages } from "./exam.ts";
import { openGarage } from "./garage.ts";
import { icon, icons } from "./icons.ts";
import { frameSeconds, Input } from "./input.ts";
import { Instructor } from "./instructor.ts";
import { Flasher, stopLamps } from "./lights.ts";
import { drawMap } from "./map.ts";
import type { Traffic } from "./parking.ts";
import {
	readLocal,
	restoreSetup,
	type Setup,
	writeLocal,
} from "./preferences.ts";
import { trailerProfiles } from "./profile.ts";
import { Recording } from "./recording.ts";
import { Renderer, type View } from "./render.ts";
import {
	archive,
	practiceHistory,
	Replay,
	suggestion,
	summaryPanel,
} from "./review.ts";
import { type Dimensions, dt, handwheelDegrees, lock, rad } from "./rig.ts";
import { type Command, coaching, Session } from "./session.ts";
import { steeringSetup } from "./steering.ts";
import type { RoadUsers } from "./traffic.ts";
import type { Weather, WiperMode } from "./weather.ts";
import { WheelSpring } from "./wheel-spring.ts";

const el = <E extends HTMLElement = HTMLElement>(id: string) =>
	document.getElementById(id) as E;
const bind = (id: string, action: () => void) => {
	el(id).onclick = () => {
		action();
		dirty = true;
	};
};
const show = (id: string, visible: boolean) => {
	el(id).hidden = !visible;
};
const pressed = (id: string, toggle: boolean) => {
	el(id).setAttribute("aria-pressed", String(toggle));
};
const label = (id: string, text: string) => {
	if (el(id).textContent !== text) el(id).textContent = text;
};
const dialog = el<HTMLDialogElement>("dialog");
const canvas = el<HTMLCanvasElement>("world");
const map = el<HTMLCanvasElement>("map");
const timeline = el<HTMLInputElement>("timeline");
const audio = new Engine();
let setup = restoreSetup(
	readLocal("setup"),
	matchMedia("(prefers-reduced-motion: reduce)").matches,
);
let keyboard = steeringSetup(readLocal("keyboard"));
let record = new Recording();
let replay: Replay | undefined;
let liveView: View | undefined;
let setupDraft: HTMLElement | undefined;
let preview: Setup | undefined;
let stored = true;
let roadUsers: RoadUsers = "mixed";
let s = new Session("corner", setup.d);
s.steering.setup = keyboard;
let dirty = true,
	walk = false,
	windowView = false;
let traffic: Traffic = "clear",
	weather: Weather = "clear";
let lines = false,
	cues = true,
	beam = false,
	fog = false,
	inspection = new Inspection();
let messageTimeout = 0;
const nightPrompt = "Night driving · Press L for dipped headlights.";
let volume = 0.8;
const flasher = new Flasher();
const neutral: Command = { pedal: 0, turn: 0, brake: false, slow: false };
let lastCommand = neutral;
let resultShown = false;
const input = new Input(canvas, () => {
	dirty = true;
});
const drivetrain = new DriveControls(input, message);
const wheelSpring = WheelSpring.local();
drivetrain.configure(s);
const instructor = new Instructor({
	popup,
	close,
	brake: () => {
		s.instructorBrake = true;
	},
	rewind,
	start: (course: Course = "corner") => {
		reset(course, vehicleFor(course), false);
		return s;
	},
});
const exam = new ExamDesk({
	popup,
	close,
	session: () => s,
	menu: coursesMenu,
	start: (course, solo) => reset(course, vehicleFor(course), solo),
});
input.getSteering = () => s.steer;
input.canSteerFromView = () =>
	!windowView &&
	!walk &&
	!s.rigWork &&
	!s.inspecting &&
	!s.watching &&
	!s.outcome &&
	!replay &&
	!dialog.open;
icons();
let render: Renderer;
try {
	render = new Renderer(canvas, s.d, s.route, s.course);
	input.wheelPoint = (x, y) => render.wheelPoint(x, y);
	applyView(setup);
	show("loading", false);
} catch (e) {
	label(
		"loading",
		"Could not start 3D rendering. Enable WebGL 2 and hardware acceleration, then reload.",
	);
	throw e;
}
function message(text: string) {
	clearTimeout(messageTimeout);
	label("toast", text);
	show("toast", true);
	messageTimeout = window.setTimeout(() => show("toast", false), 3000);
}
function driver() {
	if (walk) show("toast", false);
	input.centreView();
	windowView = false;
	walk = false;
	input.orbit = false;
	el("chart").classList.remove("enlarged");
	dirty = true;
}
function vehicleFor(course: Course): Dimensions {
	return !setup.d.braked &&
		(exam.run || ["prepare", "couple", "uncouple"].includes(course))
		? { ...trailerProfiles.box.d, extendedMirrors: setup.view.extended }
		: setup.d;
}
function reset(
	course = s.course,
	d: Dimensions = vehicleFor(course),
	assessed = s.assessed,
	plan?: ChallengePlan,
) {
	instructor.reset(s, record);
	wheelSpring.stop();
	driver();
	input.release();
	lastCommand = neutral;
	audio.reset();
	s = new Session(course, d, traffic, assessed, roadUsers, plan);
	s.dynamics.grip = weather === "rain" ? 0.68 : 1;
	s.steering.setup = keyboard;
	drivetrain.configure(s);
	liveView = undefined;
	record = new Recording();
	resultShown = false;
	inspection = new Inspection();
	render.configure(d, s.route, course);
	render.park(s.challenge ? "clear" : traffic);
	if (s.inspecting) showCheck();
	label("exercise", s.challenge?.title ?? courses[course].title);
	show("toast", false);
	if (s.rigWork) procedure();
	if (!setup.d.braked && d.braked)
		message("Equipment checks use the braked school box.");
	else if (s.course === "drive" && roadUsers !== "off")
		message("Moving traffic · Stop, wait for a gap and recheck both ways.");
	dirty = true;
}
function restart() {
	exam.run?.restart(s);
	reset(s.course, vehicleFor(s.course), s.assessed, s.challenge?.plan);
}
function mode(on: boolean) {
	if (exam.run) return exam.open(setup.d.braked);
	if (on !== s.assessed) reset(s.course, s.d, on, s.challenge?.plan);
}
function windowToggle() {
	const next = !windowView;
	driver();
	windowView = next;
}
function inspect() {
	if (s.rigWork) return;
	const next = !walk;
	if (next && s.assessed && s.speed) {
		message("Stop before walking around in Solo.");
		return;
	}
	input.release();
	driver();
	walk = next;
	input.orbit = walk;
	input.azimuth = -1.05;
	input.elevation = 0.29;
	input.zoom = 9.6;
	if (walk)
		message(
			s.assessed && !s.inspecting && !s.outcome
				? "Return to Driver to move in Solo."
				: "Drag to rotate. Scroll to move closer.",
		);
}
function focus(side: number) {
	const next = input.focus === side ? 0 : side;
	driver();
	input.focus = next;
}
function popup(heading: string, html: string) {
	wheelSpring.stop();
	instructor.silence();
	input.release();
	label("modalHeading", heading);
	el("content").innerHTML = html;
	if (!dialog.open) dialog.showModal();
	dialog.scrollTop = 0;
	audio.pause(!!s.outcome);
}
function close() {
	input.release();
	if (dialog.open && el("lessonResume")) {
		s.instructorBrake = true;
		message("Instructor braking · Use a drive or brake pedal to take over.");
	}
	if (preview) {
		preview = undefined;
		applyView(setup);
		render.vehicle(s.d);
	}
	lastCommand = neutral;
	dialog.close();
	dirty = true;
	if (setupDraft) {
		const draft = setupDraft;
		setupDraft = undefined;
		popup("Vehicle setup", "");
		el("content").append(draft);
		el("vehicleTab").click();
	}
}
dialog.addEventListener("cancel", (e) => {
	e.preventDefault();
	close();
});
let backdropDown = false;
dialog.addEventListener("pointerdown", (e) => {
	if (e.target !== dialog) {
		backdropDown = false;
		return;
	}
	const b = dialog.getBoundingClientRect();
	backdropDown =
		e.clientX < b.left ||
		e.clientX > b.right ||
		e.clientY < b.top ||
		e.clientY > b.bottom;
});
dialog.addEventListener("click", (e) => {
	if (!backdropDown || e.target !== dialog) {
		backdropDown = false;
		return;
	}
	backdropDown = false;
	const b = dialog.getBoundingClientRect();
	if (
		e.clientX < b.left ||
		e.clientX > b.right ||
		e.clientY < b.top ||
		e.clientY > b.bottom
	)
		close();
});
function coursesMenu() {
	if (exam.run) return exam.open(setup.d.braked);
	const order: Course[] = [
		"point",
		"recover",
		"straight",
		"forward",
		"prepare",
		"couple",
		"corner",
		"drive",
		"uncouple",
	];
	popup(
		"Choose an exercise",
		`<div id="activities">
		<button id="instructor"><i>${icon("instructor")}</i><b>Instructor</b><small>Voice & drills</small></button>
		<button id="challenges"><i>${icon("practice")}</i><b>Challenges</b><small>Five new sites</small></button>
		<button id="mockExam"><i>${icon("exam")}</i><b>Mock exam</b><small>Five stages</small></button>
		</div><div class="practiceList">` +
			order
				.map((id) => {
					const c = courses[id];
					return (
						(id === "point"
							? '<h3 class="separator">Learn the controls</h3>'
							: id === "prepare"
								? '<h3 class="separator">Practise the BE test</h3>'
								: "") +
						`<button data-course="${id}" class="choice" aria-pressed="${!s.challenge && s.course === id}"><b>${c.title}</b><small>${c.kind}</small><span>${c.description}</span></button>`
					);
				})
				.join("") +
			'</div><p class="footnote">Changing exercises starts a new attempt. Based on German Klasse BE. This is a closed practice ground.</p>',
	);
	bind("instructor", () => instructor.open());
	bind("challenges", () =>
		openChallenges(
			popup,
			close,
			(plan: ChallengePlan) =>
				reset("corner", vehicleFor("corner"), s.assessed, plan),
			s.challenge?.plan,
		),
	);
	bind("mockExam", () => exam.open(setup.d.braked));
	for (const b of document.querySelectorAll<HTMLButtonElement>(
		"[data-course]",
	)) {
		b.onclick = () => {
			close();
			reset(b.dataset.course as Course);
		};
	}
}
function options() {
	const choice = (value: string, title: string, current: string) =>
		`<option value="${value}" ${value === current ? "selected" : ""}>${title}</option>`;
	popup(
		"Practice settings",
		`<form id="practiceForm" novalidate>
  <span class="option">Weather</span>
  <select name="weather" aria-label="Weather">${["clear", "overcast", "rain", "fog", "night"].map((v) => choice(v, v[0].toUpperCase() + v.slice(1), weather)).join("")}</select>
  <span class="option">Street layout</span>
  <select name="traffic" aria-label="Street layout">${choice("clear", "Open streets", traffic)}${choice("parked", "Parked cars", traffic)}${choice("tight", "Tight gaps and blocked lanes", traffic)}</select>
  <span class="option">Moving road users · Drive through town</span>
  <select name="roadUsers" aria-label="Moving road users">${choice("mixed", "Car, cyclist and pedestrian", roadUsers)}${choice("traffic", "Cross traffic", roadUsers)}${choice("crossing", "Cyclist and pedestrian", roadUsers)}${choice("off", "Empty junction", roadUsers)}</select>
  <span class="option">Windscreen wipers · I</span>
  <select name="wipers" aria-label="Windscreen wipers">${["off", "intermittent", "continuous"].map((m) => choice(m, m[0].toUpperCase() + m.slice(1), render.conditions.wipers)).join("")}</select>
  <p class="footnote">Changing the street layout or active traffic restarts this exercise. Rain reduces grip under heavy braking. Press I to change the wipers while driving.</p>
  ${drivetrain.form()}
  <h3>Sound</h3>
  <label class="check"><input name="enabled" type="checkbox" ${audio.enabled ? "checked" : ""}>Vehicle and surroundings</label>
  <label class="mix">Volume<input type="range" min="1" max="100" step="1" id="volume" name="volume" value="${Math.round(volume * 100)}"><output id="volumeLabel" for="volume">${Math.round(volume * 100)}%</output></label>
  <details id="engineRecording"><summary>Use my own idle sound</summary>
  <p class="footnote">Choose 1–8 seconds of steady idle, mono or stereo, up to 12 MiB. Longer clips use the first 8 seconds. Loading changes the engine immediately for this session. The file stays on this device.</p>
  <input id="idleFile" aria-label="Engine idle recording" type="file" accept="audio/*">
  <label>Recorded idle speed <input id="idleRpm" type="number" min="500" max="1500" value="820" required> rpm</label>
  <div class="row"><button type="button" id="loadIdle">Load recording</button><button type="button" id="clearIdle">Use original</button></div>
  <p class="footnote" role="status" id="idleStatus"></p></details>
  <h3>Guided mode</h3>
  <label class="check"><input name="lines" type="checkbox" ${lines ? "checked" : ""}>Show wheel paths on the road</label>
  <label class="check"><input name="cues" type="checkbox" ${cues ? "checked" : ""}>Suggest a steering angle</label>
  <p class="footnote">The mint lines follow your current steering. They turn orange for a nearby obstruction or hitch limit. The amber dot suggests where to steer.</p>
  <div class="row"><button id="practiceCancel" type="button">Cancel</button><button type="submit" class="action">Apply settings</button></div></form>`,
	);
	bind("practiceCancel", close);
	const form = el<HTMLFormElement>("practiceForm");
	drivetrain.bind(form);
	const idleFile = el<HTMLInputElement>("idleFile");
	const idleRpm = el<HTMLInputElement>("idleRpm");
	const idleStatus = el("idleStatus");
	const load = el<HTMLButtonElement>("loadIdle");
	function sourceLabel() {
		idleStatus.textContent = audio.recordingName
			? `Active · ${audio.recordingName}`
			: "Original engine sound active";
	}
	sourceLabel();
	load.onclick = async () => {
		const file = idleFile.files?.[0];
		if (!file) {
			idleStatus.textContent = "Choose an audio file first.";
			return;
		}
		if (!idleRpm.reportValidity()) return;
		load.disabled = true;
		idleStatus.textContent = "Preparing idle loop…";
		try {
			await audio.useRecording(file, idleRpm.valueAsNumber);
			sourceLabel();
			if (audio.recordingName)
				(form.elements.namedItem("enabled") as HTMLInputElement).checked = true;
		} catch (error) {
			idleStatus.textContent =
				error instanceof Error
					? error.message
					: "The file could not be opened.";
		} finally {
			load.disabled = false;
		}
	};
	bind("clearIdle", () => {
		void audio.useRecording(null, 0);
		idleFile.value = "";
		sourceLabel();
	});
	const slider = el<HTMLInputElement>("volume");
	slider.oninput = () => {
		label("volumeLabel", `${slider.value}%`);
		(form.elements.namedItem("enabled") as HTMLInputElement).checked = true;
	};
	form.onsubmit = (e) => {
		e.preventDefault();
		const values = new FormData(form);
		const driveChanged = drivetrain.apply(form);
		weather = String(values.get("weather")) as Weather;
		lines = values.has("lines");
		cues = values.has("cues");
		volume = Number(values.get("volume")) / 100;
		if (audio.enabled !== values.has("enabled")) toggleSound();
		applyWeather();
		render.conditions.wipers = values.get("wipers") as WiperMode;
		close();
		const next = String(values.get("traffic")) as Traffic;
		const users = values.get("roadUsers") as RoadUsers;
		const newAttempt =
			driveChanged ||
			traffic !== next ||
			(users !== roadUsers && s.course === "drive");
		roadUsers = users;
		if (newAttempt) {
			traffic = next;
			restart();
		}
		if (weather === "night" && !beam) message(nightPrompt);
	};
}
function applyWeather() {
	const weatherIcon = el("options").querySelector("i");
	if (weatherIcon)
		weatherIcon.innerHTML = icon(weather === "clear" ? "sun" : weather);
	label("weatherLabel", weather[0].toUpperCase() + weather.slice(1));
	render.conditions.set(weather);
	s.dynamics.grip = weather === "rain" ? 0.68 : 1;
}
function showCheck() {
	const check = inspection.current;
	driver();
	walk = inspection.step !== checks.length - 1;
	input.orbit = walk;
	input.azimuth = check.angle;
	input.elevation = inspection.step === 1 ? 0.44 : 0.183;
	input.zoom =
		inspection.step === 1 ? 2.45 : inspection.step === 0 ? 9.8 : 8.42;
	label("inspectionTitle", check.title);
	label("inspectionAction", check.detail);
	label("testLamp", inspection.active ? "Switch off" : "Test lights");
	show("testLamp", !!check.lamp);
	el<HTMLButtonElement>("confirm").disabled =
		!!check.lamp && !inspection.active;
	label("confirm", `Confirm · ${inspection.step + 1} / ${checks.length}`);
}
function signal(n: number) {
	if (s.inspecting || s.rigWork || s.outcome) return;
	s.toggleIndicator(n);
	dirty = true;
}
function applyView(value: Setup) {
	render.viewSetup = { ...value.view };
	render.motionEnabled = value.motion;
	render.handsVisible = value.hands;
	render.style(value.sport);
	label("cockpitName", value.sport ? "Sport" : "Touring");
}
function previewSetup(value: Setup) {
	preview = value;
	render.vehicle(value.d);
	applyView(value);
	render.draw(s, {
		yaw: 0,
		pitch: 0,
		walk: false,
		lean: false,
		outside: false,
		zoom: 9.6,
		focus: 0,
		actors: s.encounter.actors,
	});
}
function calibration() {
	if (el<HTMLFormElement>("setup").dataset.edited === "true") {
		setupDraft = el("setup");
		setupDraft.remove();
	}
	render.vehicle(s.d);
	preview = undefined;
	applyView(setup);
	openCalibration(popup, close, keyboard, (next) => {
		keyboard = next;
		s.steering.setup = next;
		message(
			writeLocal("keyboard", next)
				? "Keyboard response saved."
				: "Keyboard adjusted for this session.",
		);
	});
}
function settings() {
	openGarage(
		setup,
		s.dynamics.grip,
		popup,
		previewSetup,
		(next, save) => {
			setup = next;
			applyView(next);
			const saved = writeLocal("setup", next);
			const school = save && writeLocal("school", next);
			preview = undefined;
			close();
			const rig = vehicleFor(s.course);
			if (
				(Object.keys(rig) as (keyof Dimensions)[]).some(
					(k) => rig[k] !== s.d[k],
				)
			)
				restart();
			else render.vehicle(s.d);
			if (!saved || (save && !school))
				message("Storage unavailable. Settings apply to this session.");
			else if (school) message("School rig and view saved.");
		},
		calibration,
	);
}
function cycleWipers() {
	if (weather !== "rain") {
		message("Select Rain in Practice settings to use the wipers.");
		return;
	}
	const w = render.conditions;
	w.wipers =
		w.wipers === "off"
			? "intermittent"
			: w.wipers === "intermittent"
				? "continuous"
				: "off";
	message(`Wipers · ${w.wipers}`);
	dirty = true;
}
function reviewMenu() {
	popup(
		"Practice review",
		summaryPanel(record, !s.assessed || !!s.outcome) +
			practiceHistory() +
			'<div class="row"><button id="reviewClose">Back to practice</button></div>',
	);
	bind("reviewClose", close);
	if (record.ready) bind("watchRun", () => beginReplay(reviewMenu));
}
function beginReplay(back: () => void) {
	if (!record.ready) return;
	const liveLights = render.lights,
		showLines = render.showLines;
	close();
	show("toast", false);
	audio.reset();
	replayWeather = weather;
	replay = new Replay(
		record,
		s.challenge?.title ?? courses[s.course].title,
		!s.assessed || !!s.outcome,
		() => {
			replay = undefined;
			applyView(setup);
			audio.reset();
			render.conditions.set(weather);
			input.release();
			dirty = true;
			// Restore the actual attempt without running an unpaused tick.
			render.lights = liveLights;
			render.showLines = showLines;
			render.requested = s.spotterRequested;
			if (liveView) render.draw(s, liveView);
			back();
		},
		exam.run || (s.assessed && !s.outcome) ? undefined : resumeReplay,
		render.camera,
	);
}
function resumeReplay(branch: ReturnType<Recording["branch"]>) {
	replay = undefined;
	instructor.reset(s, record);
	s = branch.session;
	record = branch.record;
	liveView = branch.view;
	resultShown = false;
	audio.reset();
	input.release();
	driver();
	weather = branch.view.weather ?? weather;
	beam = branch.lights.beam;
	fog = branch.lights.fog;
	applyWeather();
	applyView(setup);
	render.lights = branch.lights;
	render.requested = s.spotterRequested;
	render.showLines = false;
	render.draw(s, liveView);
	if (s.rigWork) procedure();
	drivetrain.update(s);
	previous = performance.now();
	lag = 0;
	dirty = true;
	pause();
}
function help() {
	popup(
		"Driving controls",
		`<p>${s.challenge?.description ?? courses[s.course].description}</p>
  <p>Open the exercise menu for the instructor, personalised drills, reversing challenges and mock exam. Change gearbox, terrain and weather in Practice settings.</p>
  <dl><dt>W / S</dt><dd>Assisted · Drive forward / reverse. Release to slow to a stop. With a gearbox selected, accelerate / brake.</dd>
  <dt>Automatic</dt><dd>Hold the brake to shift. 1 · Park, 2 · Reverse, 3 · Neutral, 4 · Drive.</dd>
  <dt>Manual</dt><dd>Hold Shift for the clutch. 1 · Neutral, 2 · Reverse, 3 · First, 4 · Second. Press O to restart after a stall. Use 5 for the parking brake in either gearbox mode.</dd>
  <dt>A / D</dt><dd>Tap for a small correction. Hold to turn faster. The wheel gently unwinds while rolling. Hold C to centre it.</dd>
  <dt>Space / Shift</dt><dd>Brake / creep. In Manual, Shift operates the clutch.</dd>
  <dt>Mouse or trackpad</dt><dd>Grab the rim and turn it in an arc, or scroll to steer. Drag the view to look around. The keys along the bottom of the screen are clickable.</dd>
  <dt>Q / E</dt><dd>Hold for a larger mirror, or click a mirror to keep it enlarged.</dd>
  <dt>B / X</dt><dd>Hold to look left / right at a junction.</dd>
  <dt>Z / F</dt><dd>Lean out of the driver’s window and look back / return to the front.</dd>
  <dt>J / K / U</dt><dd>Signal left / right or use hazards. Indicators cancel as the wheel returns after a turn. Press the same key again to cancel manually.</dd>
  <dt>L / G</dt><dd>Dipped beams and position lamps / rear fog. Brake and reverse lights follow the pedals and gear.</dd>
  <dt>N</dt><dd>Toggle sound. Set volume in Practice settings. Use Vehicle setup to hide hands or turn off camera motion.</dd>
  <dt>T / I</dt><dd>Toggle Guided wheel paths / cycle wipers in rain. Change weather, parked cars and town traffic in Practice settings.</dd>
  <dt>P</dt><dd>Open replay and history. Space plays or pauses a replay. Use the arrow keys to seek, Shift for fine steps and Esc to exit.</dd>
  <dt>Setup</dt><dd>Choose a trailer, adjust the seat and mirrors, save your school rig or calibrate keyboard steering.</dd>
  <dt>V / M</dt><dd>Walk around the rig / expand the guided map.</dd>
  <dt>Backspace / R</dt><dd>Rewind / restart. Esc pauses.</dd></dl>
  <h3>Gamepad · ${input.pad.active ? "Connected" : "Press a button to connect"}</h3>
  <p>Left stick steers, right stick looks around. In Assisted the right trigger drives forward and the left reverses. With a gearbox the right trigger accelerates and the left brakes. Select gears on screen or by number. Bumpers enlarge the mirrors. A brakes, X operates the clutch in Manual and slows the car otherwise, Y leans out, B centres the view, D-pad left and right signal. Menu pauses.</p>
  <h3>Read the guide</h3>
  <p>White shows your wheel position. The amber dot suggests where to steer. The dashed line on the map is an example path for this setup. The white line predicts your current steering. If the coach asks you to stop or reposition, the amber steering target disappears.</p>
  <p>Green marks the finish lane or bay for the whole rig. In Reverse left, the brighter strip shows the 1 m band for the wider vehicle’s right edge. In the yard and straight drills, green marks the trailer axle zone. The amber ring shows an example axle stop. Direction, alignment and stopping still count.</p>
  <p>Changing modes starts a fresh attempt. In Solo, stop before walking around and return to Driver to move. Request a spotter before reversing left. In real lessons keep them in view and stop if you lose sight of them. The simulator cannot assess your awareness.</p>
  <p class="footnote">Practice only. Traffic is scripted. Grades, road texture and vehicle loads are approximations. Confirm procedures and vehicle-specific reference points with your instructor.</p>`,
	);
}
function pause() {
	if (dialog.open) {
		close();
		return;
	}
	if (s.outcome) return finish();
	popup(
		"Paused",
		`<p>${s.challenge?.description ?? courses[s.course].description}</p>
    <p>${s.course === "corner" ? `Forward corrections · ${s.corrections} of 3<br>` : ""}Contact stops · ${s.strikes}</p>
    ${record.ready && !s.watching ? summaryPanel(record, !s.assessed) : ""}
    ${exam.run ? '<button id="examProgress">Mock exam progress</button>' : s.challenge ? '<button id="shuffle">Try a new starting position</button>' : ""}
    <div class="row"><button id="again">Restart exercise</button><button class="action" id="resume">Resume</button></div>`,
	);
	bind("again", () => {
		close();
		restart();
	});
	if (el("examProgress")) bind("examProgress", coursesMenu);
	if (el("shuffle")) bind("shuffle", shuffle);
	bind("resume", close);
	if (el("watchRun")) bind("watchRun", () => beginReplay(pause));
}
function shuffle() {
	if (!s.challenge) return;
	close();
	reset("corner", s.d, s.assessed, reroll(s.challenge.plan));
}
function finishActions(tip: ReturnType<typeof suggestion>) {
	if (exam.run) {
		const next =
			exam.run.rows.length === stages.length - 1
				? "Final report"
				: s.failed
					? "Record &amp; continue"
					: "Next stage";
		return `<div class="examActions"><button id="other">Progress</button><button id="again">Retry stage</button><button id="nextExam" class="action">${next}</button></div>`;
	}
	const drill =
		tip.course !== s.course
			? `<button id="drill">Practise · ${courses[tip.course].title} →</button>`
			: "";
	const practice = s.challenge
		? '<button id="shuffle">Try a new starting position</button>'
		: `<p class="footnote">${tip.text}</p>${drill}`;
	return `${practice}<div class="row"><button id="other">More exercises</button><button class="action" id="again">Try again</button></div>`;
}
function finish() {
	if (!s.outcome) return;
	if (!resultShown) {
		instructor.finish(s, record);
		stored = archive(s, record.summary, weather, traffic);
	}
	resultShown = true;
	const tip = suggestion(s, record.summary);
	show("toast", false);
	const driving = ["corner", "straight", "forward"].includes(s.course);
	popup(
		s.outcome,
		`${exam.run ? `<p class="examLabel">Mock exam · ${exam.run.progress} · ${courses[s.course].title}</p>` : ""}
    <p>${driving && !s.failed ? `${s.challenge ? "Axle to target" : "Kerb gap"} · ${s.result.gap.toFixed(2)} m<br>` : ""}${driving ? `Hitch angle · ${Math.abs(s.bend / rad).toFixed(1)}°<br>` : ""}
    ${s.procedureErrors ? `Sequence errors · ${s.procedureErrors}<br>` : ""}
    ${s.course === "corner" ? `Forward corrections · ${s.corrections} of 3<br>` : ""}Contact stops · ${s.strikes}</p>
    <p>${exam.run ? "Record this outcome or retry the stage." : s.failed ? "This attempt has ended. Restart to try again." : s.strikes ? "Target reached with contact. Try another run without touching the kerb or other vehicles." : "Practice complete. This covers the exercise only."}</p>
    ${summaryPanel(record)}
	${!stored ? '<p class="footnote">This browser could not save the summary.</p>' : ""}
	${finishActions(tip)}`,
	);
	if (el("nextExam")) bind("nextExam", () => exam.advance());
	if (el("shuffle")) bind("shuffle", shuffle);
	bind("again", () => {
		close();
		restart();
	});
	if (el("drill"))
		bind("drill", () => {
			close();
			reset(tip.course, vehicleFor(tip.course), false);
		});
	if (el("watchRun")) bind("watchRun", () => beginReplay(finish));
	bind("other", () => {
		close();
		coursesMenu();
	});
}
function procedure() {
	if (!s.rigWork || s.outcome) return;
	driver();
	input.release();
	label(
		"procedureHeading",
		s.course === "couple" ? "Connect the trailer" : "Disconnect the trailer",
	);
	const items = s.procedure.stages.flat().sort();
	el("checklist").innerHTML = items
		.map(
			(item, i) =>
				`<button id="task${i}" ${s.procedure.done.has(item) ? "disabled" : ""}>${item}</button>`,
		)
		.join("");
	label(
		"taskTip",
		s.procedure.feedback ||
			(s.assessed
				? "Select the next task."
				: `Next, ${s.procedure.available[0]?.toLowerCase()}.`),
	);
	items.forEach((item, i) => {
		bind(`task${i}`, () => {
			s.handleProcedure(item);
			if (s.rigWork) {
				procedure();
				const same = document.getElementById(
					`task${i}`,
				) as HTMLButtonElement | null;
				const next =
					(same && !same.disabled ? same : null) ??
					el("checklist").querySelector<HTMLButtonElement>(
						"button:not(:disabled)",
					);
				next?.focus();
			}
		});
	});
}
function rewind() {
	if (!s.canRewind) return;
	input.release();
	audio.reset();
	lastCommand = neutral;
	s.rewind();
	if (!s.watching) record.rewind(s);
	dirty = true;
}
function setPlaying(on: boolean) {
	if (!s.canDemo) return;
	s.playing = on;
	if (on && s.playhead >= s.end) s.playhead = 0;
	s.demo(s.playhead);
	dirty = true;
}
bind("options", options);
bind("wiper", cycleWipers);
bind("review", reviewMenu);
bind("testLamp", () => {
	inspection.active = !inspection.active;
	showCheck();
});
bind("confirm", () => {
	if (inspection.confirm()) {
		if (inspection.complete) {
			s.outcome = "Checks reviewed";
		} else showCheck();
	}
});
bind("signalLeft", () => signal(-1));
bind("signalRight", () => signal(1));
bind("hazards", () => signal(2));
bind("beam", () => {
	beam = !beam;
	if (!beam) fog = false;
	else if (el("toast").textContent === nightPrompt) show("toast", false);
});
bind("fog", () => {
	fog = !fog;
	if (fog && !beam) el("beam").click();
});
bind("lines", () => {
	if (s.assessed) {
		message("Wheel paths are available in Guided mode.");
		return;
	}
	lines = !lines;
});
bind("close", close);
bind("choose", coursesMenu);
bind("help", help);
bind("car", settings);
bind("pause", pause);
bind("guided", () => mode(false));
bind("solo", () => mode(true));
bind("reset", restart);
function toggleSound() {
	audio.toggle();
	pressed("sound", audio.enabled);
	el("sound").title = audio.enabled ? "Mute sound (N)" : "Enable sound (N)";
	el("soundIcon").innerHTML = icon(audio.enabled ? "volume" : "mute");
}
bind("sound", toggleSound);
bind("lean", windowToggle);
bind("driver", driver);
bind("orbit", inspect);
bind("leftMirror", () => focus(-1));
bind("rightMirror", () => focus(1));
bind("chart", () => el("chart").classList.toggle("enlarged"));
bind("rewind", rewind);
bind("stepOut", () => {
	if (s.stepOut()) procedure();
});
bind("result", finish);
bind("spotter", () => {
	s.spotterRequested = true;
	message("Spotter requested. Keep visual contact.");
});
bind("watch", () => {
	if (!s.canDemo) return;
	reset();
	timeline.max = String(s.end);
	setPlaying(true);
});
bind("playback", () => setPlaying(!s.playing));
const moments = [
	["atTurn", "turnIn"],
	["atFollow", "follow"],
	["atAlign", "align"],
] as const;
for (const [id, point] of moments) bind(id, () => s.pauseAt(point));
bind("take", () => {
	s.takeOver();
	record = new Recording();
	input.release();
});
timeline.oninput = () => {
	if (!s.canDemo || !s.watching) return;
	s.playing = false;
	s.demo(Number(timeline.value));
	dirty = true;
};
const keys = [
	"KeyA",
	"KeyS",
	"KeyW",
	"KeyD",
	"ArrowUp",
	"ArrowDown",
	"ArrowLeft",
	"ArrowRight",
	"KeyC",
	"ShiftLeft",
	"ShiftRight",
	"Space",
	"KeyQ",
	"KeyE",
	"KeyZ",
	"KeyB",
	"KeyX",
];
// Honour the printed Z on German QWERTZ as well as US QWERTY keyboards.
const drivingKey = (e: KeyboardEvent) =>
	e.code === "KeyY" && e.key.toLowerCase() === "z" ? "KeyZ" : e.code;
const pressedKeys = new Map<string, string>();
window.addEventListener("keydown", (e) => {
	if (e.metaKey || e.ctrlKey || e.altKey) return;
	if (replay) {
		replay.key(e);
		return;
	}
	if (dialog.open) {
		if (s.outcome && e.code === "KeyR" && !e.repeat && el("again"))
			el("again").click();
		return;
	}
	if (e.target === timeline && e.code.startsWith("Arrow")) return;
	if (drivetrain.key(e, s)) {
		dirty = true;
		return;
	}
	if (
		e.code === "Space" &&
		e.target instanceof HTMLButtonElement &&
		e.target.matches(":focus-visible") &&
		(s.rigWork ||
			s.inspecting ||
			!!s.outcome ||
			(s.watching && e.target.id !== "playback") ||
			(!s.speed &&
				(!s.dynamics.gear ||
					s.dynamics.gear === "P" ||
					s.dynamics.gear === "N" ||
					s.dynamics.parkingBrake)))
	)
		return;
	const key = drivingKey(e);
	if (keys.includes(key)) {
		e.preventDefault();
		if (e.repeat && !input.keys.has(key)) return;
		pressedKeys.set(e.code, key);
		input.setKey(key, true, e.timeStamp);
		dirty = true;
		if (e.code === "Space" && s.watching && !e.repeat) setPlaying(!s.playing);
		return;
	}
	if (e.repeat) return;
	switch (e.code) {
		case "Escape":
			e.preventDefault();
			pause();
			break;
		case "KeyP":
			reviewMenu();
			break;
		case "KeyI":
			cycleWipers();
			break;
		case "KeyN":
			toggleSound();
			break;
		case "KeyT":
			el("lines").click();
			break;
		case "KeyJ":
			signal(-1);
			break;
		case "KeyK":
			signal(1);
			break;
		case "KeyU":
			signal(2);
			break;
		case "KeyG":
			el("fog").click();
			break;
		case "KeyL":
			el("beam").click();
			break;
		case "KeyR":
			restart();
			break;
		case "KeyH":
			help();
			break;
		case "KeyM":
			if (!el("chart").hidden) el("chart").click();
			break;
		case "KeyV":
			inspect();
			break;
		case "KeyF":
			driver();
			break;
		case "Backspace":
			e.preventDefault();
			rewind();
			break;
	}
});
window.addEventListener("keyup", (e) => {
	const key = pressedKeys.get(e.code) ?? drivingKey(e);
	pressedKeys.delete(e.code);
	input.setKey(key, false, e.timeStamp);
	dirty = true;
});
const keyButtons = document.querySelectorAll<HTMLButtonElement>("[data-key]");
for (const b of keyButtons) {
	let activePointer: number | undefined;
	const release = (e: PointerEvent) => {
		if (activePointer !== e.pointerId) return;
		activePointer = undefined;
		input.setKey(b.dataset.key ?? "", false, e.timeStamp);
		dirty = true;
	};
	b.onpointerdown = (e) => {
		if (e.pointerType === "mouse" && e.button !== 0) return;
		if (activePointer !== undefined) return;
		e.preventDefault();
		activePointer = e.pointerId;
		try {
			b.setPointerCapture(e.pointerId);
		} catch {}
		input.setKey(b.dataset.key ?? "", true, e.timeStamp);
		dirty = true;
	};
	b.onlostpointercapture = release;
	b.onpointerup = release;
	b.onpointercancel = release;
}
function suspendControls() {
	wheelSpring.stop();
	pressedKeys.clear();
	input.release();
	dirty = true;
	if (replay) {
		replay.pause();
		audio.pause();
		return;
	}
	if (!dialog.open && s.pauseOnControlLoss) pause();
}
window.addEventListener("blur", suspendControls);
document.addEventListener("visibilitychange", () => {
	if (document.hidden) {
		suspendControls();
		audio.pause();
	}
	previous = performance.now();
});
new ResizeObserver(() => {
	render.resize();
	replay?.resize();
	if (dialog.open && preview && el("viewPanel") && !el("viewPanel").hidden)
		previewSetup(preview);
	else if (dialog.open && liveView && !preview) render.draw(s, liveView);
	dirty = true;
}).observe(el("stage"));
function refreshHud(leaning: boolean, focusSide: number) {
	const solo = s.assessed;
	const canSee = !s.rigWork && !walk && !leaning;
	const guide =
		!s.outcome &&
		!s.rigWork &&
		!s.inspecting &&
		!walk &&
		(!solo || s.brakeTest || s.nearHitch);
	const training = guide && !solo && !s.brakeTest;
	show("inspection", s.inspecting && !inspection.complete);
	show("lightControls", !s.inspecting && !s.rigWork);
	show("wiper", weather === "rain");
	pressed("wiper", render.conditions.wipers !== "off");
	el("wiper").title = `Wipers · ${render.conditions.wipers} (I)`;
	pressed("beam", beam);
	pressed("fog", fog);
	pressed("lines", !solo && lines);
	for (const [id, n] of [
		["signalLeft", -1],
		["signalRight", 1],
		["hazards", 2],
	] as const) {
		pressed(id, s.indicator === n);
		el(id).classList.toggle(
			"blink",
			render.lights.signal === n || render.lights.signal === 2,
		);
	}
	show("lines", !solo);
	show("leftMirror", canSee);
	show("rightMirror", canSee);
	show("readout", canSee && !s.inspecting && !s.outcome && s.spotterRequested);
	label("gear", s.gear);
	label("speed", Math.abs(s.speed * 3.6).toFixed(1));
	pressed("leftMirror", focusSide < 0);
	pressed("rightMirror", focusSide > 0);
	pressed("guided", !solo);
	pressed("solo", solo);
	label("solo", exam.run ? exam.run.progress : "Solo");
	pressed("orbit", walk);
	pressed("lean", leaning);
	pressed("driver", canSee);
	show("views", !s.rigWork);
	show("tasks", s.rigWork);
	show("spotter", !s.spotterRequested && !s.outcome && !walk);
	show("result", !!s.outcome);
	show("coach", guide);
	show("chart", training);
	show("steering", training);
	show("demo", s.canDemo && s.watching && !walk);
	show("watch", s.canDemo && !s.watching);
	show("rewind", training && !s.nearHitch);
	show("stepOut", guide && s.nearHitch);
	if (s.watching) {
		timeline.value = String(Math.round(s.playhead));
		for (const [id, point] of moments)
			pressed(id, Math.abs(s.route[point] + s.distance) < 0.021);
		const b = el("playback");
		if (b.dataset.state !== String(s.playing)) {
			b.innerHTML = `<i>${icon(s.playing ? "pause" : "play")}</i>`;
			b.dataset.state = String(s.playing);
		}
	}
	if (guide) {
		const c = instructor.cue(s, coaching(s));
		label("tipTitle", c.title);
		label("tip", c.detail);
		document.querySelectorAll("#progress b").forEach((b, i) => {
			b.classList.toggle("done", i <= c.part);
		});
		const deg = handwheelDegrees(s.steer);
		label(
			"wheelValue",
			`${Math.abs(deg)}°${deg < 0 ? " L" : deg > 0 ? " R" : ""}`,
		);
		const target = training && cues && !s.watching ? c.aim : null;
		show("steerCue", target !== null);
		show("steerAim", target !== null);
		if (target !== null) {
			const aim = handwheelDegrees(target);
			label(
				"steerAim",
				aim === 0 ? "Centre" : `Aim ${Math.abs(aim)}° ${aim < 0 ? "L" : "R"}`,
			);
			el("steerCue").style.left = `${50 + (target / lock) * 50}%`;
		} else label("steerAim", "");
		label("bend", `Hitch ${Math.abs(s.bend / rad).toFixed(1)}°`);
		el("steerNow").style.left = `${50 + (s.steer / lock) * 50}%`;
		if (training) drawMap(map, s);
		label(
			"mapInfo",
			s.challenge
				? `Axle to target · ${s.result.gap.toFixed(2)} m`
				: s.course === "corner"
					? s.result.clear
						? `Kerb gap · ${s.result.gap.toFixed(2)} m`
						: `Forward corrections · ${s.corrections} / 3`
					: s.attached
						? "Trailer axle path"
						: "Hitch approach",
		);
	}
	for (const b of keyButtons)
		b.classList.toggle("down", input.keys.has(b.dataset.key ?? ""));
}
let previous = performance.now(),
	lag = 0,
	lastView = "",
	lastHud = 0;
let replayWeather: Weather = "clear";
function soundFor(s: Session, view: View, steerRate: number) {
	if (audio.enabled && !dialog.open) {
		const d = s.dynamics,
			light = render.lights;
		// Share the camera used for this frame, including head motion,
		// the view out the window and the height of the exterior camera.
		const world = render.camera.matrixWorld.elements;
		audio.update({
			rpm: d.rpm,
			load: d.load,
			speed: s.speed,
			steering: s.steer,
			steerRate: steerRate,
			longitudinal: d.longitudinal,
			lateral: d.lateral,
			roughness: d.roughness,
			hitchForce: d.hitchForce,
			pose: s.pose,
			dimensions: s.d,
			parked: s.parked,
			gear: s.gear,
			signal: light.signal,
			brake: light.brake,
			attached: s.attached,
			impact: !!s.contact,
			rain: view.weather === "rain",
			wiper: view.wiperPhase ?? render.conditions.wiperPhase,
			view:
				view.walk || view.overhead
					? "walk"
					: s.rigWork
						? "outside"
						: view.lean
							? "lean"
							: "driver",
			listener: {
				x: world[12],
				y: world[13],
				z: world[14],
				rightX: world[0],
				rightY: world[1],
				rightZ: world[2],
			},
			volume,
			procedureStep: s.procedure.done.size,
		});
	}
}
function frame(now: number) {
	const elapsed = frameSeconds(now, previous);
	previous = now;
	if (replay) {
		if (!document.hidden)
			replay.update(elapsed, ({ view, session, lights }, overhead, playing) => {
				if (view.weather && replayWeather !== view.weather) {
					replayWeather = view.weather;
					render.conditions.set(replayWeather);
				}
				if (view.setup) applyView(view.setup);
				render.lights = lights;
				render.requested = session.spotterRequested;
				render.showLines = false;
				const selected = { ...view, overhead };
				render.draw(session, selected);
				if (playing) soundFor(session, selected, session.steering.rate);
				else audio.pause();
			});
		requestAnimationFrame(frame);
		return;
	}
	const oldPad = input.pad;
	const device = input.device;
	const pressedPause = input.poll(document.hasFocus() && !document.hidden);
	if (
		device &&
		(device.index !== input.device?.index || device.id !== input.device?.id)
	)
		suspendControls();
	else if (
		pressedPause &&
		document.hasFocus() &&
		(!dialog.open || el("resume"))
	)
		pause();
	if (!dialog.open && !document.hidden) {
		if (input.pad.indicator && input.pad.indicator !== oldPad.indicator)
			signal(input.pad.indicator);
		if (input.pad.resetView && !oldPad.resetView) driver();
		const walkingInSolo = s.assessed && walk && !s.inspecting;
		const gaze = input.look();
		s.look =
			walk || gaze.focus
				? 0
				: input.down("KeyZ") || input.pad.lean || windowView
					? -2.8
					: gaze.yaw;
		const old = s.speed,
			steer = s.steer,
			corrections = s.corrections,
			playing = s.playing,
			stopped = s.log.stopped;
		const wasActive = s.dynamics.active || (!s.outcome && s.encounter.moving);
		const advice = s.encounter.advice;
		lag += elapsed;
		while (lag >= dt) {
			// Sample at the midpoint of each physics step, including taps made
			// between rendered frames. DOM events and rAF use the same time origin.
			const sampled = input.command(
				now - (lag - dt / 2) * 1000,
				s.instructorBrake,
			);
			lastCommand = walkingInSolo ? neutral : sampled;
			if (walkingInSolo) s.settle();
			else s.tick(sampled);
			lag -= dt;
		}
		if (drivetrain.update(s)) dirty = true;
		const cmd = lastCommand;
		wheelSpring.update(
			now,
			input,
			s,
			!walk &&
				!input.waitForNeutral &&
				(cmd.source === "wheel" || cmd.source === "stick") &&
				document.hasFocus(),
		);
		const light = s.inspecting
			? inspection.lamps()
			: {
					signal: s.indicator,
					beam,
					brake:
						s.instructorBrake ||
						(s.dynamics.gear && !s.watching
							? cmd.brake
							: stopLamps(
									s.speed,
									cmd.pedal,
									cmd.brake,
									s.watching,
									s.dynamics.longitudinal,
								)),
					reverse: s.gear === "R",
					fog,
				};
		if (flasher.selected !== light.signal) dirty = true;
		light.signal = flasher.pulse(light.signal, now);
		const last = render.lights;
		if (
			last.signal !== light.signal ||
			last.brake !== light.brake ||
			last.reverse !== light.reverse
		)
			dirty = true;
		render.lights = light;
		render.requested = s.spotterRequested;
		render.showLines =
			lines &&
			!s.assessed &&
			!s.rigWork &&
			!s.inspecting &&
			!s.outcome &&
			!s.brakeTest;
		if (s.log.stopped !== stopped || advice !== s.encounter.advice)
			dirty = true;
		if (s.assessed && s.corrections !== corrections && !s.failed)
			message(`Forward correction · ${s.corrections} of 3`);
		if (!resultShown && s.outcome) dirty = true;
		const lean = windowView || input.down("KeyZ") || input.pad.lean;
		const view: View = {
			...gaze,
			outside: s.rigWork,
			lean,
			walk,
			yaw: walk ? input.azimuth : gaze.yaw,
			pitch: walk ? input.elevation : gaze.pitch,
			zoom: input.zoom,
		};
		const id = JSON.stringify(view);
		view.weather = weather;
		view.setup = setup;
		view.actors = s.encounter.actors;
		if (
			weather === "rain" ||
			render.settling ||
			wasActive ||
			(!s.outcome && s.encounter.moving) ||
			s.couplingProgress < 1 ||
			s.dynamics.active ||
			dirty ||
			old ||
			s.speed ||
			playing ||
			steer !== s.steer ||
			id !== lastView ||
			(s.contact && cmd.pedal)
		) {
			render.draw(s, view);
			if (
				dirty ||
				now - lastHud > 50 ||
				(steer !== s.steer && !s.speed) ||
				playing !== s.playing ||
				(old && !s.speed)
			) {
				refreshHud(lean, gaze.focus);
				lastHud = now;
			}
			lastView = id;
			dirty = false;
		}
		view.wiperPhase = render.conditions.wiperPhase;
		view.wiperElapsed = render.conditions.wiperElapsed;
		if (weather === "rain") {
			view.rainTime = render.conditions.rainTime;
			view.previousStroke = render.conditions.previousStroke;
		}
		view.eyePose = render.eyePose();
		liveView = view;
		const method =
			cmd.turn || cmd.source === "centre"
				? "keyboard"
				: cmd.source === "pointer"
					? "pointer"
					: cmd.source === "wheel" ||
							cmd.source === "stick" ||
							(cmd.pedal && input.pad.pedal) ||
							(cmd.brake && input.pad.brake)
						? input.wheel
							? "wheel"
							: "gamepad"
						: cmd.pedal || cmd.brake
							? "keyboard"
							: undefined;
		record.capture(s, view, light, elapsed, method);
		instructor.update(s, record, !!s.challenge);
		soundFor(s, view, elapsed > 0 ? (s.steer - steer) / elapsed : 0);
		// Let the final contact or coupling sound start before fading the scene.
		if (s.outcome && !resultShown) finish();
	}
	requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (
	import.meta.env?.MODE === "pages" &&
	"serviceWorker" in navigator &&
	location.protocol.startsWith("http")
) {
	window.addEventListener("load", () => {
		navigator.serviceWorker.register("./sw.js").catch(() => {});
	});
}
