import { type Course, dockError, type Route } from "./course.ts";
import { DriveLog } from "./drive.ts";
import type { Recording } from "./recording.ts";
import { measure, referenceAt } from "./replay-analysis.ts";
import { advance, angle, clamp, dt, rad } from "./rig.ts";
import type { Session } from "./session.ts";

export const stages = ["turnIn", "follow", "align"] as const;
export type Stage = (typeof stages)[number];

export const lessons = {
	turnIn: {
		title: "Start the bend",
		cue: "Find the opening in the left mirror. A little right steering swings the hitch out and points the trailer left.",
		duration: 2,
	},
	follow: {
		title: "Catch the trailer",
		cue: "Watch the inside wheel. Unwind through centre and steer left so the car follows the bend.",
		duration: 2.2,
	},
	align: {
		title: "Straighten the pair",
		cue: "Watch the trailer edge. Bring the car into line and ease towards centre as the bend closes.",
		duration: 6.8,
	},
};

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
	if (s.course !== "corner" || s.challenge || !record.ready || s.watching)
		return;
	const weak = record.events.find(
		(e) => e.kind === "divergence" && e.stage,
	)?.stage;
	const clean = s.outcome && !s.failed && !s.strikes;
	if (!weak && !clean) return;
	const start = record.seek(0).session.sample.distance;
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
			reason: `You missed a signal, stop or crossing check in ${town} recent town runs. Rehearse the sequence.`,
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
			reason: `You needed multiple forward corrections in ${corrections} recent turns. Try straightening from a bend in the yard.`,
		};
	const overshoots = runs.filter(
		(r) => Number.isFinite(r?.summary?.overshoots) && r.summary.overshoots > 0,
	).length;
	if (overshoots >= 2)
		return {
			course: "point",
			reason: `You steered past the cue in ${overshoots} recent attempts. Work on small corrections in the yard.`,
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
				? "The trailer finished close to the example. Notice its edge in the mirror at this point."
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
		s.brakeTest ||
		Math.abs(s.speed) < 0.035
	)
		return;
	const rate = Math.abs(s.speed);
	// If the learner is already braking, only project to their estimated
	// stop. Do not pause a successful approach while speed is falling.
	const deceleration = -Math.sign(s.speed) * s.dynamics.longitudinal;
	const stopping =
		deceleration > 0.3 ? rate ** 2 / (2 * deceleration) : Infinity;
	if (stopping < 0.015) return;
	const braking = brakingDistance(s);
	const alertDistance = braking + 0.2 * rate + 0.04;
	const horizon = Math.min(
		stopping,
		Math.max(alertDistance + 0.1, clamp(0.9 * rate + 0.15, 0.3, 1.6)),
	);
	const steps = Math.ceil(horizon / 0.07);
	const travel = (Math.sign(s.speed) * horizon) / steps;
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
			if (travel < 0 && distance >= braking) {
				const { back, lateral } = dockError(p, s.route.target, s.d);
				if (
					back >= 0 &&
					back < 0.17 &&
					Math.abs(lateral) < 0.14 &&
					Math.abs(angle(p.yaw)) < 14 * rad
				)
					canDock = true;
			}
		}
		log?.tick(p, s.d, s.speed, s.indicator, Math.abs(travel) / rate, s.look);
		if (log?.missed) {
			const bay = log.entered && log.missed.includes("right");
			const detail = bay
				? "Check the right side and signal before pulling in."
				: s.log.stopped
					? "Stay behind the line. Check both ways after traffic clears and keep the left signal on."
					: "Brake now. Continuing would take you across the line before you have stopped.";
			return {
				title: bay
					? "Check the right signal"
					: s.log.stopped
						? "Check before leaving"
						: "Stop before the line",
				detail,
				voice: detail,
				pause: distance <= alertDistance,
			};
		}
		const risk = s.contactAt(p);
		if (!risk) continue;
		if (canDock && (risk === "Drawbar reached" || risk === "Car at trailer"))
			return;
		const hitch = risk === "Hitch angle limit";
		const detail = hitch
			? `At this steering angle the hitch would reach its limit in about ${distance.toFixed(2)} m. Stop and check your surroundings.`
			: `On this line, contact is about ${distance.toFixed(2)} m away if the scene stays fixed. Stop and check both sides.`;
		return {
			title: hitch ? "Bend near the limit" : `Risk · ${risk}`,
			detail,
			voice: hitch
				? "Stop. The bend is near the hitch limit."
				: "Stop. This line leads to contact.",
			pause:
				distance <= alertDistance ||
				(hitch && Math.abs(s.bend) >= 39 * rad && stopping >= 0.25),
		};
	}
	if (!s.attached || s.speed >= 0 || stopping < 0.25) return;
	const now = Math.abs(s.bend) / rad;
	if (
		s.course === "corner" &&
		!s.challenge &&
		now < 4 &&
		Math.abs(s.steer) < rad
	) {
		const t = s.sample;
		if (
			t.distance >= s.route.turnIn &&
			t.distance < s.route.follow &&
			angle(t.trailer - t.yaw) - s.bend <= 12 * rad
		) {
			// Predict the same missed-opening threshold used by coaching.
			// Match by position, since a pull-up changes net travel.
			const ahead = advance(
				s.pose,
				s.steer,
				-Math.min(horizon, Math.max(0.35, alertDistance)),
				s.d,
			);
			const match = referenceAt(ahead, s.route.path);
			if (
				angle(match.trailer - match.yaw) - angle(ahead.trailer - ahead.yaw) >
				12 * rad
			) {
				return {
					title: "Catch the opening",
					detail:
						"The trailer is still nearly straight. Continuing would miss this example turn. Check the left wheel at the opening, then try right steering to point the trailer left.",
					voice: "Pause. The trailer is still straight at the opening.",
					pause: true,
					keepAim: true,
				};
			}
		}
	}
	if (now < 15) return;
	const held = advance(s.pose, s.steer, -1, s.d);
	const next = Math.abs(angle(held.trailer - held.yaw)) / rad;
	const steer = s.bend > 0 ? "left" : "right";
	// Building a bend at turn-in is intentional. Wait until it is visibly
	// ahead of the example or the driver must start following the trailer.
	if (s.course === "corner" && !s.challenge) {
		const t = s.sample;
		const expected = Math.abs(angle(t.trailer - t.yaw)) / rad;
		if (t.distance < s.route.follow && now < expected + 5) return;
	}
	if (next - now < 5 || next < 28) return;
	const urgent = now >= 39 && next >= 48;
	return {
		title: "Bend growing fast",
		detail: `Hold this wheel angle for 1 m and the bend grows from ${Math.round(now)}° to ${Math.round(next)}°. ${urgent ? "Stop and reassess." : `More ${steer} steering slows the growth.`}`,
		voice: urgent
			? "Stop. The bend is growing too quickly."
			: `The bend is growing. More ${steer} steering slows it down.`,
		pause: urgent,
		keepAim: !urgent,
	};
}
