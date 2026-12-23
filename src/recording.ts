import { clearance } from "./clearance.ts";
import { coaching } from "./coaching.ts";
import { DriveLog } from "./drive.ts";
import { decimal, t } from "./language.ts";
import type { Lights } from "./lights.ts";
import type { Task } from "./procedure.ts";
import type { View } from "./render.ts";
import { deviation, type Stage } from "./replay-analysis.ts";
import { axle, ball, handwheelDegrees, type Point } from "./rig.ts";
import { Session } from "./session.ts";

export type ControlMethod = "keyboard" | "gamepad" | "pointer" | "wheel";
export interface Summary {
	duration: number;
	input: ControlMethod | "mixed" | "none";
	corrections: number;
	contacts: number;
	overshoots: number;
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
	overshoots: 0,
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
		reversed: s.reversed,
		reversedAgain: s.reversedAgain,
		farEnough: s.farEnough,
		noticed: [...s.noticed],
		cancelDirection: s.cancelDirection,
		blockedDirection: s.blockedDirection,
		indicator: s.indicator,
		look: s.look,
		seenLeft: s.seenLeft,
		seenRight: s.seenRight,
		marked: s.marked,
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
	slips: { item: string; first: Task }[];
	feedback: string;
	aim: number | null;
	clearance: number | null;
	clearanceTarget: string;
	minTime: number;
	stats: Summary;
	pinned: boolean;
	deviating: boolean;
};

// Whether the learner has done anything since the exercise was opened.
function touched(s: Session, view: View, lights: Lights, prev?: Frame) {
	if (
		s.speed ||
		s.contact ||
		s.outcome ||
		s.indicator ||
		s.procedure.done.size ||
		s.procedureErrors ||
		lights.brake
	)
		return true;
	if (!prev) return false;
	const { state } = prev;
	const looks = ["focus", "lean", "walk", "yaw", "pitch", "zoom"] as const;
	const lamps = ["beam", "signal", "fog"] as const;
	return (
		state.dynamics.gear !== s.dynamics.gear ||
		state.steering.angle !== s.steer ||
		state.spotterRequested !== s.spotterRequested ||
		looks.some((name) => view[name] !== prev.view[name]) ||
		lamps.some((name) => lights[name] !== prev.lights[name])
	);
}

type Note = Omit<RecordingEvent, "time">;
const signalNames = new Map([
	[-1, "Signal left"],
	[1, "Signal right"],
	[2, "Hazards on"],
]);
const direction = (was: number, now: number) =>
	now && Math.sign(now) !== Math.sign(was)
		? now > 0
			? "Move forward"
			: "Reverse"
		: undefined;

// What has changed since the last frame, in the words of the event list.
function news(s: Session, view: View, lights: Lights, prev?: Frame) {
	const was = prev?.state;
	const notes: Note[] = [];
	const { gear } = s.dynamics;
	if (gear && was && was.dynamics.gear !== gear)
		notes.push({ kind: "gear", label: t`Gear ${gear}` });
	if (prev && prev.view.weather !== view.weather)
		notes.push({ kind: "settings", label: "Weather changed" });
	if (prev && JSON.stringify(prev.view.setup) !== JSON.stringify(view.setup))
		notes.push({ kind: "settings", label: "Driver setup changed" });
	if ((was?.indicator ?? 0) !== s.indicator)
		notes.push(
			s.indicator
				? { kind: "signal", label: signalNames.get(s.indicator) ?? "" }
				: { kind: "cancel", label: "Signal cancelled" },
		);
	const moved = direction(was?.speed ?? 0, s.speed);
	if (moved) notes.push({ kind: "movement", label: moved });
	if (lights.brake && !prev?.lights.brake)
		notes.push({ kind: "brake", label: "Braking" });
	const wheel = Math.abs(handwheelDegrees(s.steer)),
		wheelBefore = Math.abs(handwheelDegrees(was?.steering.angle ?? 0));
	if (wheel >= 75 && wheelBefore < 75)
		notes.push({
			kind: "turn",
			label: s.steer > 0 ? "Steer right" : "Steer left",
		});
	if (s.log.stopped && !was?.log.stopped)
		notes.push({ kind: "check", label: "Stopped at the line" });
	for (const side of ["left", "right"] as const)
		if (s.log[side] && !was?.log[side])
			notes.push({ kind: "check", label: t`Checked ${side}` });
	return [...notes, ...results(s, prev)];
}
// Corrections, tasks, contacts and the end of the drive.
function results(s: Session, prev?: Frame) {
	const notes: Note[] = [];
	if (s.corrections > (prev?.stats.corrections ?? 0))
		notes.push({
			kind: "correction",
			label: t`Forward correction ${s.corrections}`,
		});
	for (const label of [...s.procedure.done].slice(prev?.done.length ?? 0))
		notes.push({ kind: "procedure", label });
	if (s.strikes > (prev?.stats.contacts ?? 0))
		notes.push({
			kind: "contact",
			label: s.contact || s.outcome || "Contact",
		});
	if (s.outcome && !s.contact)
		notes.push({ kind: s.failed ? "failure" : "finish", label: s.outcome });
	return notes;
}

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

// The angle that the steering is measured against, in degrees at the rim. On
// the way out of a mistake there is none, whatever the coach suggests.
function judged(s: Session) {
	if (s.rigWork || s.inspecting) return null;
	const { aim, part } = coaching(s);
	return aim === null || part < 0 ? null : handwheelDegrees(aim);
}

export class Recording {
	private frames: Frame[] = [];
	private marks: RecordingEvent[] = [];
	private interval = 1 / 60;
	private playback?: Session;
	private forked = 0;
	private sweep?: { direction: number; aim: number; valid: boolean };

	get forkTime() {
		return this.forked;
	}

	get duration() {
		return this.frames.at(-1)?.stats.duration ?? 0;
	}
	get ready() {
		return this.duration > 0;
	}
	// Whether there is a drive to watch, and not only a lamp that was tested.
	get moved() {
		return this.frames.some(({ state }) => state.speed);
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
			label: t`Closest gap: ${decimal(minClearance, 2)} m, ${t(clearanceTarget)}`,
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
		// Kilometres of open road would fill the memory. Rewind covers the last
		// seconds there.
		if (s.watching || s.road) return;
		const prev = this.frames.at(-1);
		if (prev?.state.outcome) return;
		this.playback ??= freshSession(s);
		const began = this.ready || !!input || touched(s, view, lights, prev);
		if (prev && !began) {
			// A tab left open before the first input must cost one frame only.
			prev.state.elapsed = s.elapsed;
			prev.view = copyView(view);
			return;
		}
		const delta = Math.max(0, elapsedSeconds);
		const stats = this.summary;
		stats.duration += began ? delta : 0;
		if (input && stats.input !== input)
			stats.input = stats.input === "none" ? input : "mixed";
		stats.corrections = s.corrections;
		stats.contacts = s.strikes;
		const aim = judged(s);
		if (prev && this.overshot(s, prev, aim)) stats.overshoots++;

		const difference = deviation(s, prev?.deviating ?? false);
		const notes = news(s, view, lights, prev);
		if (difference.label)
			notes.unshift({
				kind: "divergence",
				label: difference.label,
				stage: difference.stage,
			});
		for (const note of notes) this.mark({ time: stats.duration, ...note });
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
		this.keep({
			state: snapshot(s),
			view: scene,
			lights: { ...lights },
			done: [...s.procedure.done],
			slips: s.procedure.slips.map((slip) => ({ ...slip })),
			feedback: s.procedure.feedback,
			aim,
			clearance: gap.distance,
			clearanceTarget: gap.target,
			minTime,
			stats,
			pinned: notes.length > 0,
			deviating: difference.active,
		});
	}
	private mark(event: RecordingEvent) {
		if (this.marks.length === maxEvents) {
			// Keep the first actions and any first failure even under key spam.
			const index = this.marks.findIndex(
				(e, i) => i >= 20 && e.kind !== "contact" && e.kind !== "failure",
			);
			this.marks.splice(index < 0 ? 20 : index, 1);
		}
		this.marks.push(event);
	}
	// Replace the last frame if it came too soon after the one before it and
	// nothing happened in it. Halve the detail when the memory is full.
	private keep(frame: Frame) {
		const [before, last] = [this.frames.at(-2), this.frames.at(-1)];
		if (
			before &&
			last &&
			!frame.state.outcome &&
			!last.pinned &&
			last.stats.duration !== frame.minTime &&
			last.stats.duration - before.stats.duration < this.interval - 1e-8
		)
			this.frames.pop();
		this.frames.push(frame);
		if (this.frames.length <= maxFrames) return;
		const pins = new Set(this.marks.map((m) => m.time));
		pins.add(frame.minTime);
		this.frames = this.frames.filter(
			(kept, i) => i % 2 === 0 || pins.has(kept.stats.duration),
		);
		this.interval *= 2;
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
			noticed: [...f.noticed],
			wheels: { car: [...f.wheels.car], trailer: [...f.wheels.trailer] },
			counter: f.counter.copy(),
			log: Object.assign(new DriveLog(), f.log),
			encounter,
			dynamics: f.dynamics.copy(),
			steering: f.steering.copy(),
		});
		session.procedure.done = new Set(frame.done);
		session.procedure.slips.splice(
			0,
			session.procedure.slips.length,
			...frame.slips.map((slip) => ({ ...slip })),
		);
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
		fork.session.driven = "partly";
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
		record.forked = fork.time;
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
