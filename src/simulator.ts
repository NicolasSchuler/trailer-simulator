import { keyFor } from "./actions.ts";
import { Engine } from "./audio.ts";
import type { ChallengePlan } from "./challenge.ts";
import { drawFaults, Inspection } from "./checks.ts";
import { type Cue, coaching } from "./coaching.ts";
import { walkingWords, wayBack } from "./control-words.ts";
import { type Course, courses, route } from "./course.ts";
import { DriveControls } from "./drive-controls.ts";
import { ExamDesk } from "./exam.ts";
import { anywhere } from "./gestures.ts";
import { Input } from "./input.ts";
import { Instructor } from "./instructor.ts";
import { t } from "./language.ts";
import { learningPath } from "./learning-path.ts";
import { restoreOptions } from "./options.ts";
import { el } from "./page.ts";
import {
	readLocal,
	restoreSetup,
	type Setup,
	writeLocal,
} from "./preferences.ts";
import { carDimensions, trailerProfiles } from "./profile.ts";
import { mastery, nextUp, type Reward } from "./progress.ts";
import { Recording, type Summary } from "./recording.ts";
import { Renderer } from "./render.ts";
import { Replay } from "./replay.ts";
import { type Stage, standardCorner } from "./replay-analysis.ts";
import { type Dimensions, rad } from "./rig.ts";
import { isRoad } from "./road-drive.ts";
import { RoadDynamics } from "./road-dynamics.ts";
import { RoadPilot } from "./road-pilot.ts";
import { createRoadScene } from "./road-scene.ts";
import { Session } from "./session.ts";
import { type SteeringSetup, steeringSetup } from "./steering.ts";
import { hush, say } from "./toast.ts";
import type { Weather } from "./weather.ts";
import { WheelSpring } from "./wheel-spring.ts";
import type { Windows } from "./windows.ts";
import { type Subject, stands } from "./work-view.ts";

// Where the learner is while the rig stands or moves.
type Place = "seat" | "window" | "outside";

interface Start {
	d?: Dimensions;
	solo?: boolean;
	plan?: ChallengePlan;
	weather?: Weather; // for this attempt only
	quiet?: boolean; // somebody else has something to say
}

const wetGrip = 0.68;
// These exercises need a braked trailer with all its equipment.
const equipment: readonly Course[] = ["prepare", "couple", "uncouple"];
const wiperModes = ["off", "intermittent", "continuous"] as const;

// Behind the start screen stands the exercise that it recommends. The open
// road takes a moment to build, so it waits until somebody chooses it.
function opening(): Course {
	const next = nextUp();
	return isRoad(next) || equipment.includes(next) ? "corner" : next;
}

const firstRoad = () =>
	learningPath.every((course) => !isRoad(course) || !mastery(course).stars);

// Everything that runs together: the current attempt, the machines that draw,
// sound and steer it, and the choices around it. Windows and displays read it
// and call its methods. Nothing else changes the attempt.
export class Simulator {
	readonly windows: Windows;
	readonly input: Input;
	readonly render: Renderer;
	readonly audio = new Engine();
	readonly drivetrain: DriveControls;
	readonly spring = WheelSpring.local();
	readonly instructor: Instructor;
	readonly exam: ExamDesk;

	setup = restoreSetup(
		readLocal("setup"),
		matchMedia("(prefers-reduced-motion: reduce)").matches,
	);
	keyboard = steeringSetup(readLocal("keyboard"));
	options = restoreOptions(readLocal("options"));
	weather = this.options.weather; // now, on this course
	// Rig and weather of the challenge of the day, kept when it starts again.
	private special?: Pick<Start, "d" | "weather">;
	private crooked = -3.5 * rad; // the bend at the start of "Reverse straight"
	private alone = false; // whether the learner drives Solo outside the exam

	session: Session;
	record = new Recording();
	inspection = new Inspection();
	pilot?: RoadPilot; // the instructor drives on the open road
	replay?: Replay;
	lamps = { beam: false, fog: false };
	place: Place = "seat";
	subject?: Subject; // what a walk outside is about, or else the whole rig
	finished = false; // the result has been presented
	reward?: Reward; // what the last attempt has earned
	earlier?: Summary; // the drive before under the same conditions
	changed = true; // draw once more although nothing moves
	waiting = false; // the car crawls until the wheel is near the mark

	// Set by main.ts, because the windows need the simulator first.
	showMenu: (chosen?: Course) => void = () => {};
	showResult: () => void = () => {};
	showDrills: (stage: Stage, result: string) => void = () => {};
	setUpWheel: () => void = () => {};
	begin: (course: Course) => void = () => {};
	started: () => void = () => {};

	constructor(canvas: HTMLCanvasElement, windows: Windows) {
		this.windows = windows;
		const { popup, close } = windows;
		this.input = new Input(canvas, () => {
			this.changed = true;
		});
		this.session = new Session(opening(), this.setup.d);
		if (standardCorner(this.session)) this.session.spotterRequested = false;
		this.drivetrain = new DriveControls(this.input, say, () =>
			this.setUpWheel(),
		);
		this.instructor = new Instructor({
			popup,
			close,
			interrupt: (open) => windows.interrupt(open),
			drills: (stage, result) => this.showDrills(stage, result),
			leaving: (action) => {
				windows.leaving = action;
			},
			brake: () => {
				this.session.instructorBrake = true;
			},
			rewind: () => this.rewind(),
			start: (course = "corner") => {
				this.start(course, { solo: false });
				return this.session;
			},
			join: (sample) => {
				this.session.demo(sample);
				this.takeOver();
			},
			introduce: (course) => this.begin(course),
		});
		this.exam = new ExamDesk({
			popup,
			close,
			session: () => this.session,
			menu: () => this.showMenu(),
			start: (course, solo) => this.start(course, { solo }),
		});
		const { d, route, course } = this.session;
		this.render = new Renderer(canvas, d, route, course);
		this.render.onRestored = () => {
			this.changed = true;
			this.replay?.resize();
		};
		this.render.openRoad = () => {
			const scene = createRoadScene();
			return {
				group: scene.group,
				update: ({ road }, camera, seconds) => {
					if (road) scene.update(road, camera.position, seconds);
				},
				dispose: scene.dispose,
			};
		};
		this.input.getSteering = () => this.session.steer;
		this.input.canSteerFromView = () =>
			this.atTheWheel && this.place === "seat";
		this.input.wheelPoint = (x, y) => this.render.wheelPoint(x, y);
		this.input.leastDistance = () => this.render.leastDistance;
		this.applyView(this.setup);
		this.setWeather(this.weather);
		this.applyOptions();
	}

	// ---------------------------------------------------------- The attempt ---

	get title() {
		return this.session.challenge?.title ?? courses[this.session.course].title;
	}
	get description() {
		const { challenge, course } = this.session;
		return challenge?.description ?? courses[course].description;
	}
	// What the coach says right now.
	get cue(): Cue {
		const { session: s, pilot, instructor } = this;
		const advice = coaching(s);
		return pilot ? { ...advice, aim: null } : instructor.cue(s, advice);
	}
	get atTheWheel() {
		const s = this.session;
		return (
			this.place !== "outside" &&
			!s.rigWork &&
			!s.inspecting &&
			!s.watching &&
			!s.outcome &&
			!this.pilot &&
			!this.replay &&
			!this.windows.open
		);
	}
	// Nobody can drive now, so the driving keys belong to the learner's feet.
	get onFoot() {
		const s = this.session;
		return (
			s.inspecting ||
			s.rigWork ||
			(this.place === "outside" &&
				(s.assessed || !!s.road || !!s.outcome || s.watching))
		);
	}
	rigFor(course: Course): Dimensions {
		const { d, view } = this.setup;
		if (d.braked || !(this.exam.run || equipment.includes(course))) return d;
		return {
			...trailerProfiles.box.d,
			...carDimensions(d.car),
			extendedMirrors: view.extended,
		};
	}
	start(
		course: Course,
		{
			d = this.rigFor(course),
			solo = this.alone,
			plan,
			weather,
			quiet = false,
		}: Start = {},
	) {
		const { options, render, drivetrain } = this;
		if (!this.exam.run) this.alone = solo;
		this.instructor.reset(this.session, this.record);
		this.letGo();
		this.input.creeping = false;
		this.sit();
		this.special = weather && { d, weather };
		this.setWeather(weather ?? options.weather);
		this.session = new Session(
			course,
			d,
			options.traffic,
			solo,
			options.roadUsers,
			plan,
		);
		const s = this.session;
		if (course === "straight") {
			// Once to the left, once to the right, or it would be a habit.
			this.crooked = -this.crooked;
			s.startOn(route(course, d, this.crooked));
		}
		if (standardCorner(s)) s.spotterRequested = false;
		s.steering.setup = this.keyboard;
		drivetrain.configure(s);
		this.applyGrip();
		if (s.road) s.road.laneHelp = options.laneHelp && !solo;
		this.pilot = undefined;
		this.record = new Recording();
		if (course === "prepare")
			this.inspection = new Inspection(drawFaults(this.inspection.round));
		this.finished = false;
		render.configure(d, s.route, course);
		render.park(s.challenge ? "clear" : options.traffic);
		hush();
		this.started();
		this.changed = true;
		return !quiet && this.greet(s);
	}
	// What the driver has to know at the start. Returns whether there was any.
	greet(s = this.session) {
		const dim = !this.lamps.beam && ["rain", "fog"].includes(this.weather);
		if (!this.setup.d.braked && s.d.braked)
			say("Equipment checks use the braked school box.");
		else if (dim && !s.assessed)
			say(
				"Switch on your lights {with beam}. Automatic lights only see the dark.",
			);
		else if (s.road && this.brakesWithReverse && firstRoad())
			say(
				t`Out here ${keyFor("reverse")} is the brake, just like Space. The car does not reverse on the road.`,
			);
		else return this.instructor.announceFading(s);
		return true;
	}
	// In the yard that key drives backwards.
	private get brakesWithReverse() {
		return (
			this.input.hands === "keys" && this.drivetrain.hints.reverse === "Brake"
		);
	}
	restart(plan = this.session.challenge?.plan) {
		const { course } = this.session;
		this.exam.run?.restart(this.session);
		const solo = !!this.exam.run || this.alone;
		this.start(course, { ...this.special, solo, plan });
	}
	// Guided and Solo do not mix within an attempt, so the switch starts a new
	// one. Whoever was under way can have that drive back.
	setSolo(solo: boolean) {
		const s = this.session;
		if (this.exam.run) this.exam.open(this.setup.d.braked);
		if (this.exam.run || solo === s.assessed) return;
		const back = this.shelve();
		const { special } = this;
		const plan = s.challenge?.plan;
		const quiet = !!back;
		const told = this.start(s.course, {
			d: s.d,
			...special,
			...{ solo, plan, quiet },
		});
		const text = t`${t(solo ? "Solo" : "Guided")}. New\u00a0start.`;
		if (back) say(text, undefined, { label: "Back to my drive", act: back });
		else if (!told) say(text);
	}
	private shelve() {
		const { session: s, record, special, weather, inspection } = this;
		const begun =
			Math.abs(s.distance) > 0.5 ||
			s.procedure.done.size > 0 ||
			(s.inspecting && inspection.step > 0);
		// A try with the instructor is over in seconds, and so is a new one.
		const brief = this.watching || this.instructor.drilling;
		if (!begun || s.outcome || brief) return undefined;
		const lamps = { ...this.lamps };
		return () => {
			this.resume(s, record);
			this.setWeather(weather);
			Object.assign(this, { special, inspection, lamps, alone: s.assessed });
			this.render.configure(s.d, s.route, s.course);
			this.render.park(s.challenge ? "clear" : this.options.traffic);
			this.applyOptions();
			// Nobody has their hands and feet in place yet.
			if (s.road) s.road.waiting = true;
			else s.instructorBrake = true;
			this.drivetrain.update(s);
			this.started();
		};
	}
	// Go on with a drive that has already begun.
	private resume(session: Session, record: Recording) {
		this.instructor.reset(this.session, this.record);
		this.session = session;
		this.record = record;
		this.finished = false;
		this.letGo();
		this.sit();
		// Since then the learner may have changed how the wheel turns.
		session.steering.setup = this.keyboard;
		this.drivetrain.tune(session);
	}
	rewind() {
		const s = this.session;
		if (!s.canRewind || this.pilot) return;
		this.letGo();
		s.rewind();
		s.steering.setup = this.keyboard;
		this.drivetrain.tune(s);
		this.applyGrip();
		if (!s.watching) this.record.rewind(s);
		this.changed = true;
	}
	// Hands and feet off, engine note and wheel motor off.
	letGo() {
		this.spring.stop();
		this.input.release();
		this.audio.reset();
	}

	// ------------------------------------------------------- Demonstrations ---

	get canWatch() {
		const s = this.session;
		return s.road ? !s.assessed && !s.outcome : s.canDemo;
	}
	get watching() {
		return !!this.pilot || this.session.watching;
	}
	watch() {
		if (!this.canWatch) return;
		this.restart();
		if (this.session.road) {
			this.session.driven = "demonstration";
			this.drivetrain.lend(this.session);
			this.pilot = new RoadPilot();
		} else this.play(true);
	}
	play(on: boolean) {
		const s = this.session;
		if (!s.canDemo) return;
		s.playing = on;
		if (on && s.playhead >= s.end) s.playhead = 0;
		s.demo(s.playhead);
		this.changed = true;
	}
	seek(position: number) {
		const s = this.session;
		if (!s.canDemo || !s.watching) return;
		s.playing = false;
		s.demo(position);
		this.changed = true;
	}
	takeOver() {
		if (this.session.outcome) return;
		if (this.session.exampleDone) return this.restart();
		if (this.pilot) {
			this.pilot = undefined;
			this.session.driven = "partly";
			this.drivetrain.handBack(this.session);
			this.session.road?.clearHistory();
			this.session.look = 0;
			say("You have the wheel.");
		} else {
			this.session.takeOver();
			this.record = new Recording();
		}
		this.input.release();
		this.changed = true;
	}

	// -------------------------------------------------------- Point of view ---

	sit() {
		if (this.place === "outside") hush();
		// The same keys that walked would now press the pedals.
		if (this.onFoot) this.input.release();
		this.input.centreView();
		this.input.orbit = false;
		this.place = "seat";
		el("chart").classList.remove("enlarged");
		this.changed = true;
	}
	lean() {
		const next = this.place !== "window";
		this.sit();
		if (next) this.place = "window";
	}
	walk() {
		const s = this.session;
		const next = this.place !== "outside";
		if (next && s.speed && (s.assessed || s.road)) {
			say(
				s.road
					? "Stop before you get out."
					: "Stop before walking around in Solo.",
			);
			return;
		}
		this.input.release();
		this.sit();
		if (!next) return;
		this.lookFrom(-1.05, 0.29, 9.6);
		const { hands } = this.input;
		say(`${walkingWords(hands, !this.onFoot)} ${wayBack(hands)}`);
	}
	lookFrom(
		azimuth: number,
		elevation: number,
		zoom: number,
		subject?: Subject,
	) {
		this.place = "outside";
		this.subject = subject;
		const reach = subject ? stands[subject].reach : anywhere;
		Object.assign(this.input, { orbit: true, azimuth, elevation, zoom, reach });
	}
	// Stand in front of one part of the rig.
	lookAt(subject: Subject) {
		const { azimuth, elevation, distance } = stands[subject];
		this.lookFrom(azimuth, elevation, distance, subject);
	}
	// For a window that looks at the rig in its own way. Returns the way back.
	rememberView() {
		const { place, subject, input } = this;
		const { orbit, azimuth, elevation, zoom, reach } = input;
		return () => {
			this.place = place;
			this.subject = subject;
			Object.assign(input, { orbit, azimuth, elevation, zoom, reach });
			this.changed = true;
		};
	}
	get mapOpen() {
		return !el("chart").hidden && el("chart").classList.contains("enlarged");
	}
	toggleMap() {
		if (!el("chart").hidden) el("chart").classList.toggle("enlarged");
	}
	enlarge(side: number) {
		const next = this.input.focus === side ? 0 : side;
		this.sit();
		this.input.focus = next;
	}

	// ------------------------------------------------- Lights, wipers, cruise ---

	signal(side: number) {
		const s = this.session;
		if (s.inspecting || s.rigWork || s.outcome) return;
		s.toggleIndicator(side);
		this.changed = true;
	}
	toggleBeam() {
		const { lamps } = this;
		lamps.beam = !lamps.beam;
		if (!lamps.beam) lamps.fog = false;
		this.changed = true;
	}
	toggleFog() {
		const { lamps } = this;
		lamps.fog = !lamps.fog;
		if (lamps.fog) lamps.beam = true;
		this.changed = true;
	}
	cycleWipers() {
		const { conditions } = this.render;
		if (this.weather !== "rain") {
			say("The wipers work in rain. Choose it in Settings.");
			return;
		}
		const next = (wiperModes.indexOf(conditions.wipers) + 1) % 3;
		conditions.wipers = wiperModes[next];
		say(t`Wipers · ${conditions.wipers}`);
		this.changed = true;
	}
	toggleCruise() {
		const { dynamics, speed } = this.session;
		say(
			dynamics instanceof RoadDynamics
				? dynamics.toggleCruise(speed)
				: "Cruise control works on the open road.",
		);
		this.changed = true;
	}
	togglePaths() {
		if (this.session.assessed) {
			say("Wheel paths are available in Guided mode.");
			return;
		}
		this.choose({ paths: !this.options.paths });
	}

	// --------------------------------------------------------------- Replay ---

	startReplay(back: () => void) {
		const { record, render, session, exam } = this;
		if (!record.ready) return;
		const { lights, showLines } = render;
		// An unfinished Solo attempt may be watched, but not measured.
		const hidden = session.assessed && !session.outcome;
		this.windows.close();
		hush();
		this.audio.reset();
		this.replay = new Replay(record, {
			title: this.title,
			measured: !hidden,
			ended: () => {
				this.replay = undefined;
				this.applyView(this.setup);
				this.letGo();
				render.conditions.set(this.weather);
				// Restore the actual attempt without running an unpaused tick.
				render.lights = lights;
				render.showLines = showLines;
				render.requested = session.spotterRequested;
				this.changed = true;
				back();
			},
			resume: exam.run || hidden ? undefined : (branch) => this.branch(branch),
			camera: render.camera,
		});
	}
	// Drive on from a moment of the replay.
	private branch({
		session,
		record,
		view,
		lights,
	}: ReturnType<Recording["branch"]>) {
		const { render } = this;
		this.replay = undefined;
		this.alone = false; // the coach is there from here on
		this.resume(session, record);
		this.setWeather(view.weather ?? this.weather);
		this.lamps = { beam: lights.beam, fog: lights.fog };
		this.applyOptions();
		this.applyView(this.setup);
		render.lights = lights;
		render.requested = session.spotterRequested;
		render.showLines = false;
		render.draw(session, view);
		this.drivetrain.update(session);
		this.started();
	}

	// ------------------------------------------------------------- Settings ---

	// Change some options, keep them for next time and use them at once.
	choose(change: Partial<Simulator["options"]>) {
		Object.assign(this.options, change);
		writeLocal("options", this.options);
		if (change.weather) this.setWeather(change.weather);
		this.applyOptions();
	}
	// The light sensor of a car sees the dark, but neither rain nor fog.
	private setWeather(weather: Weather) {
		const { lamps } = this;
		if (weather === "night") lamps.beam = true;
		else if (this.weather === "night") lamps.beam = lamps.fog = false;
		this.weather = weather;
		this.render.conditions.set(weather);
	}
	private applyOptions() {
		const { options, render, session } = this;
		render.quality = options.quality;
		if (session.road)
			session.road.laneHelp = options.laneHelp && !session.assessed;
		this.applyGrip();
		this.changed = true;
	}
	private applyGrip() {
		this.session.dynamics.grip = this.weather === "rain" ? wetGrip : 1;
	}
	toggleSound() {
		this.choose({ sound: !this.options.sound });
		this.startSound();
	}
	// Browsers only let sound begin with a click or a key press.
	startSound() {
		if (this.audio.enabled !== this.options.sound) this.audio.toggle();
	}
	setKeyboard(next: SteeringSetup) {
		this.keyboard = next;
		this.session.steering.setup = next;
		return writeLocal("keyboard", next);
	}
	// Take over a new vehicle or seat. A different rig starts the exercise again.
	adopt(next: Setup) {
		const { course, d } = this.session;
		// The challenge of the day has a rig of its own. Compare what the driver
		// had chosen before.
		const before = this.rigFor(course);
		this.setup = next;
		this.applyView(next);
		const saved = writeLocal("setup", next);
		const rig = this.rigFor(course);
		const same = (Object.keys(rig) as (keyof Dimensions)[]).every(
			(key) => rig[key] === before[key],
		);
		if (same) this.render.vehicle(d);
		else {
			this.special = undefined;
			this.restart();
		}
		return saved;
	}
	applyView(setup: Setup) {
		const { render } = this;
		render.viewSetup = { ...setup.view };
		render.motionEnabled = setup.motion;
		render.handsVisible = setup.hands;
		render.style(setup.sport, setup.paint);
	}
}
