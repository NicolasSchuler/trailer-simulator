import type { Recording } from "./recording.ts";
import type { Stage } from "./replay-analysis.ts";
import { angle, rad } from "./rig.ts";
import type { Session } from "./session.ts";

// What the wheel did wrong in reverse, and what to do next time. A number tells
// a learner how bad it was. Only the cause tells them what to change.
export interface Mistake {
	seen: string;
	next: string;
	stage: Stage; // of Reverse left, where it can be practised
}

const straight = 3 * rad; // closer to the centre than this is no steering
const other = 5 * rad; // further from the example's wheel is another angle
const bent = 6 * rad;
const inside = 20 * rad; // the trailer has turned into the street by now

export function mistakeIn(s: Session): Mistake | undefined {
	if (!s.attached || s.route.direction > 0) return undefined;
	const { bend, steer, sample, pose, route } = s;
	const example = angle(sample.trailer - sample.yaw);
	const left = bend > 0;
	if (s.course === "corner") {
		// Positive is the way into the side street, whichever side it is on.
		const side = s.challenge?.side ?? 1;
		const turned = angle(pose.trailer - route.start.trailer) * side;
		if (turned < inside && bend * side < -bent / 2) return wrongWay(left);
		// At the end the example is straight as well, so nothing is missing.
		const missing = Math.min(example * side, (example - bend) * side);
		if (missing > bent) return tooStraight(s, side);
	}
	if (Math.abs(bend) < bent) return undefined;
	// The hands follow the trailer: a bend to the left needs the wheel left. If
	// bend and wheel are like in the example, only the place is another one, and
	// the hands have done nothing wrong.
	const side = Math.sign(bend);
	const behind = (steer - sample.steer) * side;
	if ((bend - example) * side < bent && behind < other) return undefined;
	const followed = steer * side < 0;
	const stage = sample.distance < route.align ? "follow" : "align";
	const next = left
		? "Steer left as soon as you see its side in the left mirror."
		: "Steer right as soon as you see its side in the right mirror.";
	if (Math.abs(steer) < straight)
		return {
			seen: "Your wheel was straight while the trailer was already turning. In reverse the bend then grows by itself.",
			next,
			stage,
		};
	if (!followed)
		return {
			seen: left
				? "Your wheel stayed right while the trailer was already turning left."
				: "Your wheel stayed left while the trailer was already turning right.",
			next,
			stage,
		};
	return {
		seen: "You steered after the trailer, but too late or not far enough.",
		next: left
			? "Begin earlier, while you see only a little of its side in the left mirror."
			: "Begin earlier, while you see only a little of its side in the right mirror.",
		stage,
	};
}

// The first moment at which the rig left the example. Everything later may only
// be the consequence of it.
export function firstMistake(
	record: Recording,
	since = record.forkTime,
): Mistake | undefined {
	for (const { kind, time } of record.events) {
		if (kind !== "divergence" || (since > 0 && time <= since)) continue;
		const mistake = mistakeIn(record.seek(time).session);
		if (mistake) return mistake;
	}
	return undefined;
}

const wrongWay = (left: boolean): Mistake => ({
	seen: left
		? "Your wheel went right first, so the trailer turned left."
		: "Your wheel went left first, so the trailer turned right.",
	next: left
		? "To turn it right, begin with the wheel to the left."
		: "To turn it left, begin with the wheel to the right.",
	stage: "turnIn",
});

// The example bends more than the rig does.
function tooStraight({ bend, steer }: Session, side: number): Mistake {
	const left = side > 0;
	if (Math.abs(bend) < bent)
		return {
			seen: "The trailer's wheel rolled past the opening while you were still going straight.",
			next: left
				? "Steer right as soon as the trailer's wheel reaches the opening."
				: "Steer left as soon as the trailer's wheel reaches the opening.",
			stage: "turnIn",
		};
	return {
		seen:
			steer * side < 0
				? "You steered after the trailer too early, so it stopped turning."
				: "The trailer has not turned far enough for this corner.",
		next: "Let the bend grow a little longer before you follow the trailer.",
		stage: "follow",
	};
}
