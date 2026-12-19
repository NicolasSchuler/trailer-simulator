import { clearance } from "./clearance.ts";
import { DriveLog } from "./drive.ts";
import type { Lights } from "./lights.ts";
import type { View } from "./render.ts";
import { deviation, type Stage } from "./replay-analysis.ts";
import { axle, ball, handwheelDegrees, lock, type Point } from "./rig.ts";
import { coaching, Session } from "./session.ts";

export type ControlMethod = "keyboard" | "gamepad" | "pointer" | "wheel";
export interface Summary {
	duration: number;
	input: ControlMethod | "mixed" | "none";
	corrections: number;
	contacts: number;
	signals: number;
	checks: number;
	brakes: number;
	overshoots: number;
	lockSeconds: number;
	minClearance: number | null;
	clearanceTarget: string;
}

export interface RecordingEvent {
	time: number;
	kind:
		| "movement"
		| "signal"
		| "cancel"
		| "turn"
		| "brake"
		| "check"
		| "correction"
		| "contact"
		| "procedure"
		| "finish"
		| "failure"
		| "settings"
		| "gear"
		| "divergence"
		| "clearance";
	label: string;
	stage?: Stage;
}

const empty: Summary = {
	duration: 0,
	input: "none",
	corrections: 0,
	contacts: 0,
	signals: 0,
	checks: 0,
	brakes: 0,
	overshoots: 0,
	lockSeconds: 0,
	minClearance: null,
	clearanceTarget: "",
};

// Never clone the live Session wholesale. Its paths and rewind stack contain
// thousands of samples. Playback only needs one rig, its instruments and the
// state that controls the visual checks, obstacles and coupling equipment.
function snapshot(s: Session) {
	return {
		elapsed: s.elapsed,
		pose: { ...s.pose },
		speed: s.speed,
		distance: s.distance,
		direction: s.direction,
		cancelDirection: s.cancelDirection,
		blockedDirection: s.blockedDirection,
		indicator: s.indicator,
		look: s.look,
		spotterRequested: s.spotterRequested,
		attached: s.attached,
		couplingProgress: s.couplingProgress,
		rigWork: s.rigWork,
		brakeTest: s.brakeTest,
		brakeStarted: s.brakeStarted,
		brakeHeld: s.brakeHeld,
		instructorBrake: s.instructorBrake,
		procedureErrors: s.procedureErrors,
		strikes: s.strikes,
		contact: s.contact,
		failed: s.failed,
		outcome: s.outcome,
		playhead: s.playhead,
		wheels: { car: [...s.wheels.car], trailer: [...s.wheels.trailer] },
		counter: s.counter.copy(),
		log: Object.assign(new DriveLog(), s.log),
		encounter: s.encounter.copy(),
		steering: s.steering.copy(),
		dynamics: s.dynamics.copy(),
	};
}
type Frame = {
	state: ReturnType<typeof snapshot>;
	view: View;
	lights: Lights;
	done: string[];
	feedback: string;
	aim: number | null;
	clearance: number | null;
	clearanceTarget: string;
	minTime: number;
	stats: Summary;
	pinned: boolean;
	deviating: boolean;
};

// Route geometry and the challenge plan are immutable. Reuse the exact
// generated route, including the seed and parking positions, across forks.
function freshSession(source: Session, assessed = source.assessed) {
	const result = new Session(source.course, { ...source.d }, "clear", assessed);
	result.route = source.route;
	result.challenge = source.challenge;
	result.parkedVehicles = source.parkedVehicles.map((p) => ({ ...p }));
	return result;
}

function copyView(view: View): View {
	const result = { ...view };
	if (view.actors) result.actors = view.actors.map((actor) => ({ ...actor }));
	if (view.eyePose) result.eyePose = [...view.eyePose];
	if (view.setup)
		result.setup = {
			...view.setup,
			d: { ...view.setup.d },
			view: { ...view.setup.view },
		};
	return result;
}

// A short drill keeps the actual displayed frames at up to 60 Hz. For long
// drives, thin the samples progressively while keeping the entire timeline
// and retaining each event and the smallest measured gap at its exact time.
const maxFrames = 12000;
const maxEvents = 300;

export class Recording {
	private frames: Frame[] = [];
	private marks: RecordingEvent[] = [];
	private interval = 1 / 60;
	private playback?: Session;
	private sweep?: { direction: number; aim: number; valid: boolean };

	get duration() {
		return this.frames.at(-1)?.stats.duration ?? 0;
	}
	get ready() {
		return this.duration > 0;
	}
	get summary(): Summary {
		return { ...(this.frames.at(-1)?.stats ?? empty) };
	}
	get events(): RecordingEvent[] {
		const last = this.frames.at(-1);
		if (!last || last.stats.minClearance === null) return this.marks;
		const { minClearance, clearanceTarget } = last.stats;
		const closest: RecordingEvent = {
			time: last.minTime,
			kind: "clearance",
			label: `Closest gap · ${clearanceTarget} · ${minClearance.toFixed(2)} m`,
		};
		return [closest, ...this.marks].sort((a, b) => a.time - b.time);
	}
	get startTime() {
		const problem = this.marks.find(
			(e) => e.kind === "contact" || e.kind === "failure",
		);
		return problem ? Math.max(0, problem.time - 3) : 0;
	}

	private overshot(s: Session, prev: Frame, aim: number | null) {
		if (aim === null || prev.aim === null) {
			// Retired cues must never penalise a recovery or a pull-up.
			this.sweep = undefined;
			return false;
		}
		const before = handwheelDegrees(prev.state.steering.angle);
		const after = handwheelDegrees(s.steer);
		const direction = Math.sign(after - before);
		if (!direction) return false;
		if (!this.sweep || direction !== this.sweep.direction) {
			this.sweep = {
				direction,
				aim: prev.aim,
				valid: direction * (prev.aim - before) > 0,
			};
		}
		// Avoid scoring an overshoot when the cue itself moved past the driver.
		if (Math.abs(aim - this.sweep.aim) > 10) this.sweep.valid = false;
		if (!this.sweep.valid || direction * (after - aim) < 30) return false;
		this.sweep.valid = false;
		return true;
	}

	capture(
		s: Session,
		view: View,
		lights: Lights,
		elapsedSeconds: number,
		input?: ControlMethod,
	) {
		if (s.watching) return;
		const prev = this.frames.at(-1);
		if (prev?.state.outcome) return;
		this.playback ??= freshSession(s);
		const was = prev?.state;
		const delta = Math.max(0, elapsedSeconds);
		const began = !!(
			this.ready ||
			input ||
			s.speed ||
			s.contact ||
			s.outcome ||
			s.indicator ||
			s.procedure.done.size ||
			lights.brake ||
			(prev &&
				(prev.state.dynamics.gear !== s.dynamics.gear ||
					prev.state.steering.angle !== s.steer ||
					prev.state.spotterRequested !== s.spotterRequested ||
					view.focus !== prev.view.focus ||
					view.lean !== prev.view.lean ||
					view.walk !== prev.view.walk ||
					view.yaw !== prev.view.yaw ||
					view.pitch !== prev.view.pitch ||
					view.zoom !== prev.view.zoom ||
					lights.beam !== prev.lights.beam ||
					lights.signal !== prev.lights.signal ||
					lights.fog !== prev.lights.fog))
		);
		if (prev && !began) {
			// A tab left open before the first input must cost one frame only.
			prev.state.elapsed = s.elapsed;
			prev.view = copyView(view);
			return;
		}
		const stats = this.summary;
		stats.duration += began ? delta : 0;
		if (input && stats.input !== input)
			stats.input = stats.input === "none" ? input : "mixed";
		stats.corrections = s.corrections;
		stats.contacts = s.strikes;
		if (Math.abs(s.steer) >= 0.95 * lock && s.speed !== 0)
			stats.lockSeconds += delta;
		const target = s.rigWork || s.inspecting ? null : coaching(s).aim;
		const aim = target === null ? null : handwheelDegrees(target);
		if (prev && this.overshot(s, prev, aim)) stats.overshoots++;
		let pinned = false;
		const mark = (
			kind: RecordingEvent["kind"],
			label: string,
			stage?: Stage,
		) => {
			pinned = true;
			if (this.marks.length === maxEvents) {
				// Keep the first actions and any first failure even under key spam.
				const index = this.marks.findIndex(
					(e, i) => i >= 20 && e.kind !== "contact" && e.kind !== "failure",
				);
				this.marks.splice(index < 0 ? 20 : index, 1);
			}
			this.marks.push({ time: stats.duration, kind, label, stage });
		};
		const difference = deviation(s, prev?.deviating ?? false);
		if (difference.label)
			mark("divergence", difference.label, difference.stage);
		if (s.dynamics.gear && was && was.dynamics.gear !== s.dynamics.gear)
			mark("gear", `Gear ${s.dynamics.gear}`);
		if (prev && prev.view.weather !== view.weather)
			mark("settings", "Weather changed");
		if (prev && JSON.stringify(prev.view.setup) !== JSON.stringify(view.setup))
			mark("settings", "Driver setup changed");
		if ((was?.indicator ?? 0) !== s.indicator) {
			if (!s.indicator) mark("cancel", "Signal cancelled");
			else {
				stats.signals++;
				mark(
					"signal",
					s.indicator === 2
						? "Hazards on"
						: s.indicator < 0
							? "Signal left"
							: "Signal right",
				);
			}
		}
		if (s.speed && Math.sign(s.speed) !== Math.sign(was?.speed ?? 0))
			mark("movement", s.speed > 0 ? "Move forward" : "Reverse");
		if (lights.brake && !prev?.lights.brake) {
			stats.brakes++;
			mark("brake", "Braking");
		}
		if (
			Math.abs(handwheelDegrees(s.steer)) >= 75 &&
			Math.abs(handwheelDegrees(was?.steering.angle ?? 0)) < 75
		)
			mark("turn", s.steer > 0 ? "Steer right" : "Steer left");
		if (s.log.stopped && !was?.log.stopped)
			mark("check", "Stopped at the line");
		for (const side of ["left", "right"] as const) {
			if (s.log[side] && !was?.log[side]) {
				stats.checks++;
				mark("check", `Checked ${side}`);
			}
		}
		if (s.corrections > (prev?.stats.corrections ?? 0))
			mark("correction", `Forward correction ${s.corrections}`);
		const done = [...s.procedure.done];
		for (const task of done.slice(prev?.done.length ?? 0))
			mark("procedure", task);
		if (stats.contacts > (prev?.stats.contacts ?? 0))
			mark("contact", s.contact || s.outcome || "Contact");
		if (s.outcome && !s.contact)
			mark(s.failed ? "failure" : "finish", s.outcome);
		const scene = copyView(
			view.actors ? view : { ...view, actors: s.encounter.actors },
		);
		const gap = clearance(s, scene.actors);
		let minTime = prev?.minTime ?? 0;
		if (
			gap.distance !== null &&
			(stats.minClearance === null || gap.distance < stats.minClearance)
		) {
			stats.minClearance = gap.distance;
			stats.clearanceTarget = gap.target;
			minTime = stats.duration;
		}
		const previousKept = this.frames.at(-2);
		if (
			prev &&
			previousKept &&
			!s.outcome &&
			!prev.pinned &&
			prev.stats.duration !== minTime &&
			prev.stats.duration - previousKept.stats.duration < this.interval - 1e-8
		)
			this.frames.pop();
		this.frames.push({
			state: snapshot(s),
			view: scene,
			lights: { ...lights },
			done,
			feedback: s.procedure.feedback,
			aim,
			clearance: gap.distance,
			clearanceTarget: gap.target,
			minTime,
			stats,
			pinned,
			deviating: difference.active,
		});
		if (this.frames.length > maxFrames) {
			const pins = new Set(this.marks.map((m) => m.time));
			pins.add(minTime);
			this.frames = this.frames.filter(
				(frame, i) => i % 2 === 0 || pins.has(frame.stats.duration),
			);
			this.interval *= 2;
		}
	}
	rewind(s: Session) {
		while (
			this.frames.length > 1 &&
			(this.frames.at(-1)?.state.elapsed ?? 0) > s.elapsed
		)
			this.frames.pop();
		const end = this.duration;
		this.marks = this.marks.filter((m) => m.time <= end);
		this.sweep = undefined;
	}

	private indexAt(seconds: number) {
		if (!this.frames.length) throw new RangeError("No attempt to replay");
		let lo = 0,
			hi = this.frames.length;
		while (lo + 1 < hi) {
			const i = (lo + hi) >> 1;
			if (this.frames[i].stats.duration <= seconds) lo = i;
			else hi = i;
		}
		return lo;
	}

	// Reuse a dedicated display Session to avoid recomputing the reference path
	// at every seek. No input, scoring or physics ticks run on this projection.
	seek(seconds: number) {
		if (!this.playback) throw new RangeError("No attempt to replay");
		return this.restore(this.playback, this.frames[this.indexAt(seconds)]);
	}
	private restore(session: Session, frame: Frame) {
		const f = frame.state;
		const view = copyView(frame.view);
		const encounter = f.encounter.copy();
		encounter.actors = [...(view.actors ?? [])];
		Object.assign(session, f, {
			pose: { ...f.pose },
			wheels: { car: [...f.wheels.car], trailer: [...f.wheels.trailer] },
			counter: f.counter.copy(),
			log: Object.assign(new DriveLog(), f.log),
			encounter,
			dynamics: f.dynamics.copy(),
			steering: f.steering.copy(),
		});
		session.procedure.done = new Set(frame.done);
		session.procedure.feedback = frame.feedback;
		return {
			session,
			view,
			lights: { ...frame.lights },
			time: frame.stats.duration,
			clearance: frame.clearance,
			clearanceTarget: frame.clearanceTarget,
			minClearance: frame.stats.minClearance,
			deviating: frame.deviating,
		};
	}

	// A terminal frame carries the assessment result, not a controllable pose.
	// Prefer the last live frame before it. The original film stays immutable.
	branch(seconds: number) {
		if (
			!this.playback ||
			this.playback.inspecting ||
			(this.playback.assessed && !this.frames.at(-1)?.state.outcome)
		)
			throw new RangeError(
				"Finish the Solo exercise before practising a replay",
			);
		let i = this.indexAt(seconds);
		while (i > 0 && this.frames[i].state.outcome) i--;
		const frame = this.frames[i];
		if (frame.state.outcome) throw new RangeError("No earlier driving frame");
		const fork = this.restore(freshSession(this.playback, false), frame);
		const record = new Recording();
		record.frames = this.frames.slice(0, i);
		// During the initial stationary period capture() updates the most
		// recent frame in place. Give that frame its own state and view.
		record.frames.push({
			...frame,
			state: snapshot(fork.session),
			view: copyView(frame.view),
		});
		record.marks = this.marks.filter((m) => m.time <= fork.time);
		record.interval = this.interval;
		record.playback = freshSession(fork.session);
		return { ...fork, record };
	}

	get canBranch() {
		return (
			!!this.playback &&
			!this.playback.inspecting &&
			(!this.playback.assessed || !!this.frames.at(-1)?.state.outcome) &&
			!this.frames[0].state.outcome
		);
	}

	trace() {
		const points: Point[] = [];
		if (!this.playback) return points;
		const { d } = this.playback;
		for (const { state } of this.frames) {
			if (state.brakeTest || state.rigWork || state.outcome) break;
			const point = state.attached ? axle(state.pose, d) : ball(state.pose, d);
			const last = points.at(-1);
			if (!last || Math.hypot(last.x - point.x, last.z - point.z) >= 0.08)
				points.push(point);
		}
		return points;
	}
}
