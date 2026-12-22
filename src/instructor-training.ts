import { type Course, dockError, type Route } from "./course.ts";
import { DriveLog } from "./drive.ts";
import { t, texts } from "./language.ts";
import { firstMistake } from "./mistakes.ts";
import { jackknifed } from "./parking.ts";
import type { Recording } from "./recording.ts";
import {
	measure,
	referenceAt,
	type Stage,
	standardCorner,
} from "./replay-analysis.ts";
import { advance, angle, clamp, dt, type Rig, rad } from "./rig.ts";
import type { Session } from "./session.ts";
import { about } from "./words.ts";

export type { Stage };
export const stages: readonly Stage[] = ["turnIn", "follow", "align"];

export const lessons = texts({
	turnIn: {
		title: "Start the bend",
		when: "The trailer reaches the opening",
		cue: "Find the opening in the left mirror. A little right steering swings the hitch out and points the trailer left.",
		duration: 2,
	},
	follow: {
		title: "Catch the trailer",
		when: "The trailer turns in, and the car has to follow",
		cue: "Watch the inside wheel. Unwind through centre and steer left so the car follows the bend.",
		duration: 2.2,
	},
	align: {
		title: "Straighten the pair",
		when: "The trailer is in the side street, the car not yet",
		cue: "Watch the trailer edge. Bring the car into line and ease towards centre as the bend closes.",
		duration: 6.8,
	},
});

export type Performance = Partial<Record<Stage, boolean>>;
export function restoreProgress(data: unknown): Performance[] {
	if (!Array.isArray(data)) return [];
	return data.slice(0, 30).flatMap((row) => {
		const clean: Performance = {};
		for (const stage of stages)
			if (typeof row?.[stage] === "boolean") clean[stage] = row[stage];
		return Object.keys(clean).length ? [clean] : [];
	});
}

// Use consecutive clean attempts for fading. A miss restores assistance on
// just that part of the manoeuvre. A skipped stage gives no training credit.
export function progress(rows: Performance[], stage: Stage) {
	const last = rows
		.map((row) => row[stage])
		.filter((value) => value !== undefined)
		.slice(0, 8);
	const miss = last.indexOf(false);
	const streak = miss === -1 ? last.length : miss;
	return {
		total: last.length,
		misses: last.filter((value) => !value).length,
		streak,
	};
}
export function recommend(rows: Performance[]): Stage {
	let chosen: Stage = "follow",
		highest = 0;
	for (const stage of stages) {
		const { streak, misses } = progress(rows, stage);
		const pressure = misses * 2 - streak;
		if (pressure > highest) {
			highest = pressure;
			chosen = stage;
		}
	}
	return chosen;
}

// Diagnose the first reference departure. A later bad approach to the kerb
// may simply be the consequence of a missed steering change several metres back.
export function diagnose(
	s: Session,
	record: Recording,
): Performance | undefined {
	if (!standardCorner(s) || !record.ready || s.watching) return;
	const since = record.forkTime;
	const weak =
		firstMistake(record, since)?.stage ??
		record.events.find(
			(e) =>
				e.kind === "divergence" && e.stage && (since === 0 || e.time > since),
		)?.stage;
	const clean = s.outcome && !s.failed && !s.strikes;
	if (!weak && !clean) return;
	const start = record.seek(since).session.sample.distance;
	const result: Performance = {};
	for (const stage of stages) {
		if (stage === weak) {
			result[stage] = false;
			break;
		}
		if (start <= s.route[stage] + 0.08) result[stage] = true;
	}
	return Object.keys(result).length ? result : undefined;
}

export function additionalExercise(
	data: unknown,
): { course: Course; reason: string } | undefined {
	if (!Array.isArray(data)) return;
	const runs = data.slice(0, 12);
	const town = runs.filter(
		(r) =>
			r?.course === "drive" &&
			r.passed === false &&
			typeof r.reason === "string" &&
			/signal|both sides|line|check|crossing|wait/i.test(r.reason),
	).length;
	if (town >= 2)
		return {
			course: "drive",
			reason: t`You missed a signal, stop or crossing check in ${town} recent town runs. Rehearse the sequence.`,
		};
	const corrections = runs.filter(
		(r) =>
			r?.course === "corner" &&
			Number.isFinite(r.summary?.corrections) &&
			r.summary.corrections > 1,
	).length;
	if (corrections >= 2)
		return {
			course: "recover",
			reason: t`You needed multiple forward corrections in ${corrections} recent turns. Try straightening from a bend in the yard.`,
		};
	const overshoots = runs.filter(
		(r) => Number.isFinite(r?.summary?.overshoots) && r.summary.overshoots > 0,
	).length;
	if (overshoots >= 2)
		return {
			course: "point",
			reason: t`You steered past the cue in ${overshoots} recent attempts. Work on small corrections in the yard.`,
		};
}

export const setLength = 10;
export function segment(r: Route, stage: Stage, rep: number) {
	// Revisit the same decision point from five slightly different lead-ins
	// rather than teaching the driver to memorise a keypress duration.
	const lead = [0.6, 0.9, 0.4, 1.1, 0.75][rep % 5];
	const start = r.path.findIndex((point) => point.distance >= r[stage] - lead);
	return { start: Math.max(0, start), end: r[stage] + lessons[stage].duration };
}
export function assessSegment(s: Session, end: number) {
	const stoppedEarly = !!s.strikes || s.corrections > 0;
	if (!stoppedEarly && -s.distance < end && !s.outcome) return;
	const m = measure(s);
	const delta = m.bend,
		heading = Math.abs(m.heading),
		offset = Math.abs(m.lateral);
	const passed =
		!stoppedEarly && Math.abs(delta) <= 6 && heading <= 8 && offset <= 0.55;
	const text = s.strikes
		? "Contact ended this repetition. Check the trailer wheel and the front swing earlier."
		: s.corrections
			? "Pulling forward ended this short drill. Try the same section again at a crawl."
			: passed
				? "The trailer finished close to the example. Do you still know how much of its side you saw in the mirror?"
				: delta > 6
					? "More bend than the example. Try easing off right steering earlier so the car can follow."
					: delta < -6
						? "Less bend than the example. Compare when the opening reaches the trailer axle."
						: "The angle is close, but the trailer is off line. Compare the wheel and kerb in the left mirror.";
	return { passed, text, delta, heading, offset };
}

export interface Alert {
	title: string;
	detail: string;
	voice: string;
	pause: boolean;
	keepAim?: boolean;
}

// Simulate full braking with the same grip, grade, gear, load and current
// brake take-up as the live rig. A fixed lookahead can be shorter than the
// actual stopping distance in second gear, especially in the rain.
function brakingDistance(s: Session) {
	const model = s.dynamics.copy();
	const command = {
		turn: 0,
		brake: true,
		brakePedal: 1,
		slow: true,
		clutch: 1,
		pedal: 0,
	};
	let speed = s.speed,
		p = s.pose,
		distance = 0;
	for (let i = 0; i < 4 / dt && speed * s.speed > 0; i++) {
		model.heading = p.yaw;
		const next = model.step(
			speed,
			command,
			s.steer,
			s.attached ? angle(p.trailer - p.yaw) : 0,
			s.d,
			s.attached,
		);
		const travel = ((speed + next) * dt) / 2;
		distance += Math.abs(travel);
		p = advance(p, s.steer, travel, s.d);
		speed = next;
	}
	return distance;
}

// How far the rig still moves on its present line.
interface Reach {
	braking: number; // way to a full stop from now, m
	alert: number; // warn when something is closer than this
	stopping: number; // way with the braking already under way
	horizon: number; // how far to look
}
function reachOf(s: Session): Reach | undefined {
	const rate = Math.abs(s.speed);
	if (rate < 0.035) return undefined;
	// If the learner is already braking, only project to their estimated
	// stop. Do not pause a successful approach while speed is falling.
	const deceleration = -Math.sign(s.speed) * s.dynamics.longitudinal;
	const stopping =
		deceleration > 0.3 ? rate ** 2 / (2 * deceleration) : Infinity;
	if (stopping < 0.015) return undefined;
	const braking = brakingDistance(s);
	const alert = braking + 0.2 * rate + 0.04;
	const horizon = Math.min(
		stopping,
		Math.max(alert + 0.1, clamp(0.9 * rate + 0.15, 0.3, 1.6)),
	);
	return { braking, alert, stopping, horizon };
}

// The same signed-distance integrator and collision checks as actual
// driving. This is a conditional prediction, never an input or a score.
export function forecast(s: Session): Alert | undefined {
	if (
		s.assessed ||
		s.watching ||
		s.outcome ||
		s.contact ||
		s.rigWork ||
		s.inspecting ||
		s.brakeTest
	)
		return undefined;
	const reach = reachOf(s);
	if (!reach) return undefined;
	const ahead = lineAhead(s, reach);
	if (ahead) return ahead;
	// The bend only grows while reversing.
	if (!s.attached || s.speed >= 0 || reach.stopping < 0.25) return undefined;
	return missedOpening(s, reach) ?? growingBend(s);
}

// Follow the present line and report the first thing that is in the way.
function lineAhead(s: Session, reach: Reach): Alert | undefined {
	const rate = Math.abs(s.speed);
	const steps = Math.ceil(reach.horizon / 0.07);
	const travel = (Math.sign(s.speed) * reach.horizon) / steps;
	let p = s.pose;
	let canDock = false;
	const log =
		s.course === "drive" ? Object.assign(new DriveLog(), s.log) : undefined;
	for (let i = 1; i <= steps; i++) {
		p = advance(p, s.steer, travel, s.d);
		const distance = i * Math.abs(travel);
		if (!s.attached) {
			// The trailer is parked. An aligned approach normally points at
			// the drawbar. Keep the docking cue while the car can still stop
			// inside the coupling window short of the socket.
			p.trailer = s.route.target.yaw;
			canDock ||= travel < 0 && distance >= reach.braking && atSocket(p, s);
		}
		log?.tick(p, s.d, s.speed, s.indicator, Math.abs(travel) / rate, s.look);
		if (log?.missed) return missedSignal(s, log, distance <= reach.alert);
		const risk = s.contactAt(p);
		if (!risk) continue;
		if (canDock && (risk === "Drawbar reached" || risk === "Car at trailer"))
			return undefined;
		return contactAhead(s, risk, distance, reach);
	}
	return undefined;
}
function atSocket(p: Rig, s: Session) {
	const { back, lateral } = dockError(p, s.route.target, s.d);
	return (
		back >= 0 &&
		back < 0.17 &&
		Math.abs(lateral) < 0.14 &&
		Math.abs(angle(p.yaw)) < 14 * rad
	);
}
function missedSignal(s: Session, log: DriveLog, pause: boolean): Alert {
	const alert = (title: string, detail: string) => ({
		title,
		detail,
		voice: detail,
		pause,
	});
	if (log.entered && log.missed.includes("right"))
		return alert(
			"Check the right signal",
			"Check the right side and signal before pulling in.",
		);
	return s.log.stopped
		? alert(
				"Check before leaving",
				"Stay behind the line. Check both ways after traffic clears and keep the left signal on.",
			)
		: alert(
				"Stop before the line",
				"Brake now. Continuing would take you across the line before you have stopped.",
			);
}
function contactAhead(
	s: Session,
	risk: string,
	distance: number,
	{ alert, stopping }: Reach,
): Alert {
	const far = about(distance);
	if (risk === jackknifed)
		return {
			title: "Bend near the limit",
			detail: t`If you go on like this, the trailer touches the car in about ${far}. Stop, look around and pull forward.`,
			voice: "Stop. The trailer is about to jack-knife.",
			pause:
				distance <= alert || (Math.abs(s.bend) >= 39 * rad && stopping >= 0.25),
		};
	return {
		title: `Risk · ${risk}`,
		detail: t`If you go on like this, you touch it in about ${far}. Stop and check both sides.`,
		voice: "Stop. This line leads to contact.",
		pause: distance <= alert,
	};
}

// The trailer is still straight where the example has already started to turn.
function missedOpening(s: Session, reach: Reach): Alert | undefined {
	if (
		s.course !== "corner" ||
		s.challenge ||
		Math.abs(s.bend) / rad >= 4 ||
		Math.abs(s.steer) >= rad
	)
		return undefined;
	const t = s.sample;
	if (
		t.distance < s.route.turnIn ||
		t.distance >= s.route.follow ||
		angle(t.trailer - t.yaw) - s.bend > 12 * rad
	)
		return undefined;
	// Predict the same missed-opening threshold used by coaching. Match by
	// position, since a pull-up changes net travel.
	const way = Math.min(reach.horizon, Math.max(0.35, reach.alert));
	const ahead = advance(s.pose, s.steer, -way, s.d);
	const match = referenceAt(ahead, s.route.path);
	const behind =
		angle(match.trailer - match.yaw) - angle(ahead.trailer - ahead.yaw);
	if (behind <= 12 * rad) return undefined;
	return {
		title: "Catch the opening",
		detail:
			"The trailer is at the opening and still straight. Steer right now, and it turns left.",
		voice: "Pause. The trailer is still straight at the opening.",
		pause: true,
		keepAim: true,
	};
}

const rough = 5; // degrees, so that the sentence does not flicker
const tardy = 12 * rad; // even quick hands lag behind the mark by less
function growingBend(s: Session): Alert | undefined {
	const now = Math.abs(s.bend) / rad;
	if (now < 15) return undefined;
	const held = advance(s.pose, s.steer, -1, s.d);
	const next = Math.abs(angle(held.trailer - held.yaw)) / rad;
	// The example builds a bend as well. Wait until this one is visibly ahead of
	// it, or until the wheel should have come round to follow the trailer.
	if (s.course === "corner") {
		const t = s.sample;
		const expected = Math.abs(angle(t.trailer - t.yaw)) / rad;
		const behind = Math.sign(s.bend) * (s.steer - s.steeringFor(t));
		const late = t.distance >= s.route.follow && behind > tardy;
		if (now < expected + 5 && !late) return undefined;
	}
	if (next - now < 5 || next < 28) return undefined;
	const steer = s.bend > 0 ? "left" : "right";
	const growth = t`If you hold the wheel like this, the bend grows to ${Math.round(next / rough) * rough}° within a metre.`;
	const title = "Bend growing fast";
	if (now >= 39 && next >= 48)
		return {
			title,
			detail: t`${growth} Stop and reassess.`,
			voice: "Stop. The bend is growing too quickly.",
			pause: true,
			keepAim: false,
		};
	return {
		title,
		detail: t`${growth} More ${steer} steering slows the growth.`,
		voice: t`The bend is growing. More ${steer} steering slows it down.`,
		pause: false,
		keepAim: true,
	};
}
