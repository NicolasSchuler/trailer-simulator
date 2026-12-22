import type { Cue } from "./coaching.ts";
import { lateralDistance } from "./course.ts";
import { jackknifed } from "./parking.ts";
import { angle, axle, rad } from "./rig.ts";
import type { Session } from "./session.ts";
import { onAim, wheelWay } from "./words.ts";

// The way out of a mistake in reverse. Rolling on only closes the bend, so the
// rig goes forward again, along the example, until it fits it. Then first the
// wheel, then the pedal. Whoever does only what the card says has to arrive.

// How well the rig has to fit before it may reverse again, and how much way it
// needs in front of the target to put anything right.
const turned = 5 * rad;
const room = 1.7; // m
const runUp = 6; // m in front of the start: from here a new start is quicker
const inLine = 4 * rad; // everybody would call this straight
const settled = 0.5; // m until reversing again is nothing special any more

// What to wait for while the rig rolls forward. Nobody can see which bend fits
// a corner, so there the coach says when to stop.
const opening = {
	stop: "Stop. Then pull forward until the trailer's wheel is in front of the opening again.",
	go: "Pull forward {with forward} until the trailer's wheel is in front of the opening again.",
	done: "The trailer's wheel is in front of the opening again.",
};
const bend = {
	stop: "Stop. Then pull forward, and the bend gets smaller.",
	go: "Pull forward {with forward} until I say stop. The bend gets smaller.",
	done: "That is far enough. With this bend you can go on.",
};
const line = {
	stop: "Stop. Then pull forward until car and trailer are in line again.",
	go: "Pull forward {with forward} until car and trailer are in line again.",
	done: "Car and trailer are in line again.",
};
const aside = {
	stop: "Stop. Then pull forward until I say stop.",
	go: "Pull forward {with forward} until I say stop.",
	done: "That is far enough.",
};
const straight = (s: Session) => Math.abs(s.bend) < inLine;
function wordsFor(s: Session) {
	if (!s.attached) return aside;
	if (s.course === "straight") return line;
	if (!straight(s)) return bend;
	const { trailer } = s.route.start;
	const early = Math.abs(angle(s.pose.trailer - trailer)) < 3 * inLine;
	return s.course === "corner" && early ? opening : aside;
}

// Metres beside the example. In front of its start the line simply goes on:
// standing there is no mistake.
export function offTheLine({ pose, sample, route }: Session) {
	return sample === route.path[0]
		? Math.abs(lateralDistance(pose, sample))
		: Math.hypot(pose.x - sample.x, pose.z - sample.z);
}
// Metres in front of the start.
export function beforeTheStart({ pose, route }: Session) {
	const { x, z, yaw } = route.start;
	const ahead = (pose.x - x) * Math.sin(yaw) - (pose.z - z) * Math.cos(yaw);
	return Math.max(0, ahead);
}

// Whether the rig has gone forward far enough. Said once, it stays said while
// the driver brakes, unless the rig really leaves the line again.
export function farEnough(s: Session) {
	const { pose, sample, route, d } = s;
	const left = route.path[s.end].distance - sample.distance;
	const wanted = s.course === "straight" ? 0 : sample.trailer - sample.yaw;
	// The last vehicle has to arrive. The less way is left, the less of an error
	// beside the line it can still take back.
	const beside = s.attached
		? lateralDistance(axle(pose, d), axle(sample, d))
		: lateralDistance(pose, sample);
	const error = Math.max(
		Math.abs(beside) / Math.min(s.attached ? 0.35 : 0.2, 0.05 + 0.06 * left),
		Math.abs(angle(pose.yaw - sample.yaw)) / turned,
		s.attached ? Math.abs(angle(s.bend - wanted)) / turned : 0,
	);
	return error < 0.4 || (error < (s.farEnough ? 1.5 : 1) && left > room);
}

const tooFar = (s: Session): Cue | undefined =>
	beforeTheStart(s) > runUp
		? {
				title: "Too far away",
				detail: "Start again {with restart}. That is quicker from here.",
				part: -1,
				aim: null,
				stop: s.speed !== 0,
			}
		: undefined;

// What went wrong, and what to do now.
export function wayOut(mistake: string, s: Session): Cue {
	const lost = tooFar(s);
	if (lost) return lost;
	const { stop, go } = wordsFor(s);
	const cue = { title: mistake, part: -1 };
	// The mark is for driving forward, so it waits until the rig stands.
	return s.speed < 0
		? { ...cue, detail: stop, aim: null, stop: true }
		: forward({ ...cue, detail: go }, s);
}

// While the rig rolls forward again.
export function goingForward(s: Session): Cue {
	const { go, done } = wordsFor(s);
	if (!s.farEnough)
		return (
			tooFar(s) ?? forward({ title: "Pull forward", detail: go, part: -1 }, s)
		);
	const cue = { part: 0, aim: null, stop: true };
	return s.reversed
		? { ...cue, title: "Stop and reverse again", detail: done }
		: {
				...cue,
				title: "Stop and reverse",
				detail: "This exercise goes backwards. Reverse {with reverse}.",
			};
}

// The rig stands where it may reverse again, or has only just set off.
export function reverseAgain(s: Session, part: number): Cue | undefined {
	if (s.reversedAgain > settled || s.sample === s.route.path[0])
		return undefined;
	const aim = s.goalSteering;
	const ready = Math.abs(aim - s.steer) < 2 * onAim;
	return {
		title: "Reverse again",
		detail: s.speed
			? "Go slowly and watch the trailer in the mirror."
			: ready
				? "The wheel is right. Reverse slowly {with reverse}."
				: "First turn the wheel, then reverse {with reverse}.",
		part,
		aim,
		wheel: wheelWay(s.steer, aim),
		way: -1,
	};
}

// Something is in the way, so only the other direction is left.
export function afterContact(s: Session): Cue {
	const cue = { title: s.contact, part: -1 };
	if (s.contact === jackknifed)
		return forward(
			{
				...cue,
				detail: "Pull forward {with forward}. The bend gets smaller at once.",
			},
			s,
		);
	if (s.blockedDirection < 0)
		return forward(
			{ ...cue, detail: "Move away from it: pull forward {with forward}." },
			s,
		);
	return {
		...cue,
		detail: "Move away from it: reverse {with reverse}.",
		aim: null,
		way: -1,
	};
}

function forward(cue: Omit<Cue, "aim">, s: Session): Cue {
	// An exercise that goes forward anyway has no line to come back to.
	if (s.route.direction > 0) return { ...cue, aim: null, way: 1 };
	const aim = s.steeringFor(s.sample, 1);
	return { ...cue, aim, wheel: wheelWay(s.steer, aim), way: 1 };
}
