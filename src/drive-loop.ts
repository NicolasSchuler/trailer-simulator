import type { Action } from "./actions.ts";
import type { Hud } from "./hud.ts";
import { frameSeconds, type Input } from "./input.ts";
import { t } from "./language.ts";
import {
	dark,
	drivingLamps,
	Flasher,
	type Lights,
	testedLamp,
	testingLamps,
} from "./lights.ts";
import { Pace } from "./pace.ts";
import type { View } from "./render.ts";
import { standardCorner } from "./replay-analysis.ts";
import { dt } from "./rig.ts";
import { RoadDynamics } from "./road-dynamics.ts";
import type { Command, Session } from "./session.ts";
import type { Simulator } from "./simulator.ts";
import { say } from "./toast.ts";
import type { Weather } from "./weather.ts";
import { workView } from "./work-picture.ts";

const neutral: Command = { pedal: 0, turn: 0, brake: false, slow: false };
const hudInterval = 50; // ms
// Success is worth a look into both mirrors before a window covers them.
const afterSuccess = 2600; // ms
const afterFailure = 1600;
const overShoulder = -2.8; // where a driver leaning out looks, rad
const eyesAhead = 1200; // ms after which an enlarged mirror leaves the road

interface LoopEvents {
	perform(action: Action): void;
	pause(): void;
	finish(): void; // the attempt has just ended
	result(): void; // time to talk about it
}

// One picture after another: read the controls, run the physics at its fixed
// rate, then draw, sound and record the result.
export class DriveLoop {
	private sim: Simulator;
	private hud: Hud;
	private events: LoopEvents;
	private previous = performance.now();
	private lag = 0;
	private command = neutral;
	private flasher = new Flasher();
	private pace = new Pace();
	private lastView = "";
	private lastHud = 0;
	private replayWeather?: Weather;
	private due?: { session: Session; at: number }; // the result window
	private grown?: Session; // the mirror of this drive has grown by itself
	private rolling = 0; // when the car set off behind an enlarged mirror
	private refused = false; // the car waits, although a pedal is pressed

	constructor(sim: Simulator, hud: Hud, events: LoopEvents) {
		this.sim = sim;
		this.hud = hud;
		this.events = events;
		window.addEventListener("blur", () => this.suspend());
		document.addEventListener("visibilitychange", () => {
			if (document.hidden) {
				this.suspend();
				sim.audio.pause();
			}
			this.previous = performance.now();
		});
		requestAnimationFrame(this.frame);
	}
	private frame = (now: number) => {
		const elapsed = frameSeconds(now, this.previous);
		this.previous = now;
		const { sim } = this;
		if (sim.replay) this.showReplay(elapsed);
		else {
			this.replayWeather = undefined;
			this.readButtons();
			if (document.hidden) sim.changed = true;
			else if (!sim.windows.open) this.drive(now, elapsed);
			else {
				this.due = undefined;
				if (sim.changed) this.standStill(now);
			}
		}
		requestAnimationFrame(this.frame);
	};
	// A window is open and time stands still, but what lies behind it may have
	// changed: another exercise, another car, a phone turned on its side.
	private standStill(now: number) {
		const { sim } = this;
		const { look, leaning } = this.gaze();
		this.light(now, sim.session);
		const view = this.viewFrom(look, leaning);
		view.actors = sim.session.encounter.actors;
		sim.render.draw(sim.session, view, true);
		this.hud.update(leaning, look.focus);
		sim.changed = false;
	}
	// Nobody holds the controls any more: the window lost the focus, or the
	// wheel was unplugged.
	private suspend() {
		const { sim } = this;
		sim.spring.stop();
		sim.input.release();
		sim.changed = true;
		if (sim.replay) {
			sim.replay.pause();
			sim.audio.pause();
		} else if (!sim.windows.open && sim.session.pauseOnControlLoss)
			this.events.pause();
	}
	private readButtons() {
		const { input, windows } = this.sim;
		const before = input.device;
		input.poll(document.hasFocus() && !document.hidden);
		const { device } = input;
		if (before && (before.index !== device?.index || before.id !== device?.id))
			this.suspend();
		for (const action of input.takeActions())
			if (!windows.open || action === "pause") this.events.perform(action);
	}

	// -------------------------------------------------------------- Driving ---

	private drive(now: number, elapsed: number) {
		const { sim } = this;
		const { render, session: s } = sim;
		const { look, leaning, outside } = this.gaze();
		if (!sim.pilot) {
			s.look = outside || look.focus ? 0 : leaning ? overShoulder : look.yaw;
			s.glance = look.focus;
		}
		// Pulling out needs the mirror. After that it only hides the road.
		if (!s.road || !sim.input.focus || s.speed < 2) this.rolling = now;
		else if (now - this.rolling > eyesAhead) {
			sim.input.focus = 0;
			sim.changed = true;
		}
		this.growMirror(s);
		const wasRestless = this.restless;
		const before = {
			speed: s.speed,
			steer: s.steer,
			corrections: s.corrections,
			playing: s.playing,
			stopped: s.log.stopped,
			advice: s.encounter.advice,
		};
		this.advance(now, elapsed);
		if (
			sim.drivetrain.update(s) ||
			before.stopped !== s.log.stopped ||
			before.advice !== s.encounter.advice ||
			(s.outcome && !sim.finished)
		)
			sim.changed = true;
		if (s.assessed && s.corrections !== before.corrections && !s.failed)
			say(t`Forward correction · ${s.corrections} of 3`);
		this.announce(s);
		// A car that does not move has to say why.
		const refused = !!this.command.pedal && s.unwatched(this.command);
		if (refused && !this.refused)
			say("Ask for a spotter first. Nobody can see behind the trailer yet.");
		this.refused = refused;
		this.light(now, s);
		const view = this.viewFrom(look, leaning);
		const id = JSON.stringify(view);
		view.weather = sim.weather;
		view.setup = sim.setup;
		view.actors = s.encounter.actors;
		const turned = before.steer !== s.steer;
		if (
			wasRestless ||
			this.restless ||
			turned ||
			id !== this.lastView ||
			(s.contact && this.command.pedal)
		) {
			render.draw(s, view, sim.changed && !s.speed);
			if (
				sim.changed ||
				now - this.lastHud > hudInterval ||
				(turned && !s.speed) ||
				before.playing !== s.playing ||
				(before.speed && !s.speed)
			) {
				this.hud.update(leaning, look.focus);
				this.lastHud = now;
			}
			this.lastView = id;
			sim.changed = false;
		}
		this.remember(view);
		sim.record.capture(s, view, render.lights, elapsed, this.method);
		sim.instructor.update(s, sim.record);
		this.sound(s, view, elapsed > 0 ? (s.steer - before.steer) / elapsed : 0);
		if (s.outcome && !sim.instructor.holdsResult(s)) this.conclude(s, now);
	}
	// On a phone the mirrors are small. So the one that counts comes closer when
	// the turn begins, once per drive. A tap sends it back.
	private growMirror(s: Session) {
		const { sim } = this;
		const small = Math.min(window.innerWidth, window.innerHeight) < 480;
		if (this.grown === s || !small || sim.input.hands !== "touch") return;
		const { distance } = s.sample;
		const turning = standardCorner(s) && distance > s.route.turnIn - 1;
		if (s.speed >= 0 || s.watching || !(s.course === "point" || turning))
			return;
		this.grown = s;
		if (sim.place !== "seat" || sim.input.focus || sim.mapOpen) return;
		sim.input.focus = -1;
		sim.changed = true;
	}
	private conclude(s: Session, now: number) {
		const { sim, due, events } = this;
		if (!sim.finished) {
			events.finish();
			const wait = s.failed ? afterFailure : afterSuccess;
			this.due = { session: s, at: now + wait };
		} else if (due?.session === s && now >= due.at) {
			this.due = undefined;
			events.result();
		}
	}
	private gaze() {
		const { input, place } = this.sim;
		return {
			look: input.look(),
			outside: place === "outside",
			leaning: place === "window" || input.down("KeyZ") || input.pad.lean,
		};
	}
	private viewFrom(look: ReturnType<Input["look"]>, leaning: boolean): View {
		const { input, pilot, place, session: s } = this.sim;
		const outside = place === "outside";
		return {
			...look,
			lean: leaning,
			walk: outside,
			yaw: outside ? input.azimuth : pilot ? s.look : look.yaw,
			pitch: outside ? input.elevation : look.pitch,
			zoom: input.zoom,
			...workView(this.sim),
		};
	}
	// A parked rig costs nothing. Draw only while something can change.
	private get restless() {
		const { session: s, weather, render, changed } = this.sim;
		return !!(
			changed ||
			s.speed ||
			s.playing ||
			s.dynamics.active ||
			s.couplingProgress < 1 ||
			render.settling ||
			weather === "rain" ||
			(!s.outcome && (s.road || s.encounter.moving))
		);
	}
	// Sample the controls at the midpoint of each physics step, so that taps
	// made between two pictures count. DOM events use the same clock.
	private advance(now: number, elapsed: number) {
		const { sim } = this;
		const { input, session: s, onFoot } = sim;
		const outside = sim.place === "outside";
		// In Solo and on the road the car waits until the driver is back in it.
		const away =
			outside && !s.inspecting && !s.rigWork && (s.assessed || !!s.road);
		this.lag += elapsed;
		// The car waits for the wheel only where the gauge shows the mark.
		const aided = !s.assessed && !s.watching && sim.instructor.marks;
		const aim = aided ? sim.cue.aim : null;
		if (aim !== null && s.speed < 0) s.marked = true;
		if (
			s.assessed &&
			!s.road &&
			s.speed &&
			input.hands !== "touch" &&
			sim.options.soloGauge &&
			!sim.exam.run
		)
			s.gauged = true;
		while (this.lag >= dt) {
			const time = now - (this.lag - dt / 2) * 1000;
			const learner = input.command(time, s.instructorBrake);
			// A real wheel is rarely in its centre, so wait until somebody moves it.
			if (sim.pilot && input.touched && isDriving(learner)) sim.takeOver();
			if (onFoot || outside) input.stroll(dt, onFoot);
			this.command = onFoot
				? neutral
				: (sim.pilot?.drive(s) ?? this.pace.follow(s, learner, aim));
			if (away) s.settle();
			else s.tick(this.command);
			this.lag -= dt;
		}
		sim.waiting = this.pace.waiting;
		sim.spring.update(
			now,
			input,
			s,
			!outside &&
				!sim.pilot &&
				!input.waitForNeutral &&
				(this.command.source === "wheel" || this.command.source === "stick") &&
				document.hasFocus(),
		);
	}
	// Praise and faults noticed by the road, one at a time.
	private announce({ road }: Session) {
		const remark = road?.fresh.shift();
		if (remark && !this.sim.pilot)
			say(remark.title, remark.good ? "done" : "caution");
	}
	private light(now: number, s: Session) {
		const { sim } = this;
		const { render } = sim;
		const lights: Lights = s.inspecting
			? sim.inspection.lamps()
			: testingLamps(s)
				? { ...dark(), ...testedLamp(now).lamps }
				: { ...sim.lamps, ...drivingLamps(s, this.command) };
		if (this.flasher.selected !== lights.signal) sim.changed = true;
		lights.signal = this.flasher.pulse(lights.signal, now);
		const last = render.lights;
		if (
			(Object.keys(lights) as (keyof Lights)[]).some(
				(name) => last[name] !== lights[name],
			)
		)
			sim.changed = true;
		render.lights = lights;
		render.requested = s.spotterRequested || s.watching;
		render.showLines =
			sim.options.paths &&
			!s.assessed &&
			!s.rigWork &&
			!s.inspecting &&
			!s.outcome &&
			!s.brakeTest;
	}
	// A replay shows the same wipers, drops and head position again.
	private remember(view: View) {
		const { render, weather } = this.sim;
		const { conditions } = render;
		view.wiperPhase = conditions.wiperPhase;
		view.wiperElapsed = conditions.wiperElapsed;
		if (weather === "rain") {
			view.rainTime = conditions.rainTime;
			view.previousStroke = conditions.previousStroke;
		}
		view.eyePose = render.eyePose();
	}
	private get method() {
		const { command } = this;
		return isDriving(command) ? this.sim.input.method : undefined;
	}

	// ---------------------------------------------------- Replay and sound ---

	private showReplay(elapsed: number) {
		const { sim } = this;
		const { render, audio } = sim;
		if (document.hidden) return;
		sim.replay?.update(
			elapsed,
			({ view, session, lights }, overhead, playing) => {
				if (view.weather && this.replayWeather !== view.weather) {
					this.replayWeather = view.weather;
					render.conditions.set(view.weather);
				}
				if (view.setup) sim.applyView(view.setup);
				render.lights = lights;
				render.requested = session.spotterRequested;
				render.showLines = false;
				const shown = { ...view, overhead };
				render.draw(session, shown, !playing);
				if (playing) this.sound(session, shown, session.steering.rate);
				else audio.pause();
			},
		);
	}
	private sound(s: Session, view: View, steerRate: number) {
		const { audio, render, windows, options } = this.sim;
		if (!audio.enabled || windows.open) return;
		const { dynamics: d } = s;
		// Share the camera of this picture, including head motion, the view out
		// of the window and the height of a viewer outside.
		const world = render.camera.matrixWorld.elements;
		const { yaw } = s.pose;
		audio.update({
			buffet: d instanceof RoadDynamics ? d.carWind : 0,
			other: s.road?.traffic.heard(
				{ x: world[12], z: world[14] },
				{ x: Math.sin(yaw) * s.speed, z: -Math.cos(yaw) * s.speed },
			),
			rpm: d.rpm,
			load: d.load,
			speed: s.speed,
			steering: s.steer,
			steerRate,
			longitudinal: d.longitudinal,
			lateral: d.lateral,
			roughness: d.roughness,
			hitchForce: d.hitchForce,
			pose: s.pose,
			dimensions: s.d,
			parked: s.parked,
			gear: s.gear,
			signal: render.lights.signal,
			brake: render.lights.brake,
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
			volume: options.volume,
			procedureStep: s.procedure.done.size,
		});
	}
}

const isDriving = ({ turn, pedal, brake, source }: Command) =>
	!!(turn || pedal || brake || source);
