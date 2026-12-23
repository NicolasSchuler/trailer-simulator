import { maxKerbGap } from "./assessment.ts";
import { lateralDistance, type Sample } from "./course.ts";
import { driveAdvice } from "./drive.ts";
import { t } from "./language.ts";
import { straightMarkerHalfLength } from "./parking.ts";
import { angle, brakingDeceleration, rad } from "./rig.ts";
import type { Session } from "./session.ts";
import {
	afterContact,
	beforeTheStart,
	goingForward,
	offTheLine,
	reverseAgain,
	wayOut,
} from "./way-out.ts";
import { about, capital, closeBy, onAim, wheelWay } from "./words.ts";
import { yardAdvice } from "./yard.ts";

export interface Cue {
	title: string;
	detail: string; // what to do and where to look
	part: number; // step of the manoeuvre, -1 for a warning
	aim: number | null; // suggested angle of the front wheels
	wheel?: string; // the way to that angle, for whoever sees no gauge
	stop?: boolean; // brake now
	way?: number; // on the way out of a mistake: 1 for forward, -1 for back
}
const cue = (
	title: string,
	detail: string,
	part: number,
	aim: number | null = null,
	wheel?: string,
): Cue => ({ title, detail, part, aim, wheel });
const warning = (title: string, detail: string) => cue(title, detail, -1);
const stopHere = (title: string, detail: string): Cue => ({
	...cue(title, detail, 3),
	stop: true,
});

// The one thing to do next. The coach card, the road signs, the recording and
// the instructor all read it.
export function coaching(s: Session): Cue {
	if (s.outcome) return warning(s.outcome, "Restart to practise again.");
	if (s.road)
		return s.contact
			? warning(
					s.contact,
					offTheRoad[s.contact] ??
						"Rewind {with rewind}, or start again {with restart}.",
				)
			: s.road.coach(s);
	if (s.contact) return afterContact(s);
	if (s.brakeTest) return brakeCheck(s);
	if (s.challenge) return s.challenge.coach(s);
	const place = compare(s);
	if (s.inYard) return yard(place);
	if (s.course === "drive") return town(place);
	return s.attached ? lane(place) : coupling(place);
}

// What to do differently on the second try.
const offTheRoad: Record<string, string> = {
	"Off the road":
		"Rewind {with rewind}. Then look far along the road and steer early, in small moves.",
	"Contact with the guard rail":
		"Rewind {with rewind}. Then only press the wheel lightly, and look far ahead.",
	"The trailer has jack-knifed":
		"Rewind {with rewind}. Then slow down while the road is still straight.",
};

function brakeCheck(s: Session): Cue {
	const kmh = 3.6 * s.speed;
	if (s.brakeStarted || (kmh >= 5 && kmh <= 8))
		return stopHere(
			"Brake now",
			"Hold the brake {with brake} until you stand.",
		);
	const detail =
		kmh > 8
			? "Too fast for this check. Slow down to 8 km/h, then brake."
			: "Drive forward {with forward}. Brake as soon as you do 5 km/h.";
	return { ...cue("Brake check", detail, 3), way: 1 };
}

// Where the rig is, next to the same moment of the example drive.
interface Place {
	s: Session;
	example: Sample;
	aim: number;
	turned: number; // difference of heading, always positive
	beside: number; // metres from the example's line, always positive
	bend: number; // degrees at the hitch
	wheelOffLine: boolean;
}
function compare(s: Session): Place {
	const { pose, sample: example } = s;
	const aim = s.steeringFor(example);
	return {
		s,
		example,
		aim,
		turned: Math.abs(angle(pose.yaw - example.yaw)),
		beside: Math.abs(lateralDistance(pose, example)),
		bend: s.bend / rad,
		wheelOffLine: Math.abs(s.steer - aim) > 2 * rad,
	};
}
// Along the exit straight, driving farther than the example can still be a
// valid finish. Limit steering advice by heading and cross-track error.
const missedTurn = ({ turned, beside }: Place) =>
	turned > 18 * rad || beside > 1.35;
const retryTurn = () =>
	warning(
		"Off the example path",
		"Stop and check all around. Rewind to practise the turn from the approach.",
	);

// The wrong way round shows in the wheel long before it shows at the trailer.
// Said at once, nothing has gone wrong yet.
const wrongSide = ({ s, aim, bend }: Place) =>
	aim > 0 && s.steer < -2 * onAim && bend < 4;
const otherSide = (aim: number): Cue => ({
	...warning(
		"Wrong way round",
		"To send the trailer left, first steer right {with steerRight}.",
	),
	aim,
	way: -1,
});

type Tip = ReturnType<typeof yardAdvice>;
const steered = (tip: Tip, aim: number): Cue => ({
	...tip,
	stop: tip.done,
	aim: tip.done || tip.part < 0 ? null : aim,
});
function yard(place: Place) {
	const { s, aim } = place;
	const tip = yardAdvice(s.course, s.pose, s.d, s.route);
	if (s.course === "recover" || tip.done) return steered(tip, aim);
	if (s.speed > 0) return goingForward(s);
	if (tip.part < 0) return wayOut(tip.title, s);
	const early = beforeTheStart(s);
	if (early > 0.3)
		return cue(
			"Back to the start",
			`Reverse straight {with reverse}. The lesson begins in ${about(early)}.`,
			0,
			aim,
		);
	if (!tip.part && s.speed && wrongSide(place)) return otherSide(aim);
	// First the wheel, then the pedal. A little off is good enough.
	const past = s.steer - aim;
	const close = Math.abs(past) < 2 * onAim;
	if (close && !tip.part)
		tip.detail =
			"Now reverse {with reverse} and watch the left mirror. The trailer's tail goes left.";
	else if (!close && past > 0)
		tip.detail =
			"That was a little too far. Turn the wheel back to the left {with steerLeft}.";
	return reverseAgain(s, tip.part) ?? steered(tip, aim);
}

function town(place: Place) {
	const { s, aim } = place;
	const tip = driveAdvice(s.pose, s.d, s.route, s.log);
	if (!tip.done && tip.part >= 0 && missedTurn(place)) return retryTurn();
	if (s.encounter.advice && !tip.done)
		return {
			...cue("Check the crossing", s.encounter.advice, 1, aim),
			stop: true,
		};
	return steered(tip, aim);
}

function coupling({ s, aim, turned, beside }: Place) {
	if (s.nearHitch)
		return cue("At the hitch", "Step out to connect the trailer.", 3);
	const { back, lateral } = s.dock;
	const off = Math.abs(lateral);
	if (s.speed > 0) return goingForward(s);
	// Far away there is still room to come back into line.
	if (
		back < 0 ||
		(back < 0.2 && off >= 0.14) ||
		beside > 0.15 + 0.08 * back ||
		turned > 12 * rad
	)
		return wayOut("Out of line", s);
	const again = reverseAgain(s, 1);
	if (again) return again;
	const reaction = 0.3 * Math.abs(s.speed);
	const braking = s.speed ** 2 / (2 * brakingDeceleration);
	if (back < 0.17 + reaction + braking && off < 0.14)
		return stopHere(
			"Brake at the hitch",
			"Stop with the ball just short of the coupling, then step out.",
		);
	const side = lateral < 0 ? "left" : "right";
	const place =
		off < 0.05
			? "exactly in line"
			: off < 0.14
				? `a little to the ${side}`
				: `to the ${side}`;
	// Where the coupling is does not say what to do. While the wheel is still
	// straight, the next turn of it does.
	const next = Math.abs(aim) < onAim && off >= 0.14 ? steersSoon(s) : 0;
	return cue(
		"Line up the hitch",
		t`The coupling is ${closeBy(back)} behind you, ${place}. ${t(
			next < 0
				? "Roll back {with reverse}, then steer left."
				: next > 0
					? "Roll back {with reverse}, then steer right."
					: "Stop just before it.",
		)}`,
		1,
		aim,
		wheelWay(s.steer, aim),
	);
}
// Which way the example turns the wheel within the next metre.
function steersSoon({ route: { path }, sample }: Session) {
	const soon = path.find(
		({ distance, steer }) =>
			distance > sample.distance && Math.abs(steer) > 4 * rad,
	);
	return soon && soon.distance < sample.distance + 1
		? Math.sign(soon.steer)
		: 0;
}

// The exercises with a line to follow: straight back, right and round the
// corner in reverse.
function lane(place: Place) {
	const { s, bend } = place;
	if (Math.abs(bend) > 46 && s.speed <= 0) return wayOut("Check the angle", s);
	const { follow, finished } =
		lanes[s.course as keyof typeof lanes] ?? lanes.corner;
	if (s.result.done)
		return stopHere("Stop here", t`${t(finished)} Brake to finish.`);
	if (s.route.direction > 0 && s.speed < 0)
		return warning(
			"Repositioning",
			"Check the mirrors and your surroundings. Stop before changing direction.",
		);
	return follow(place);
}
const lanes = {
	straight: {
		follow: straight,
		finished: "The trailer axle is between the markers.",
	},
	forward: {
		follow: forward,
		finished:
			"Both vehicles are clear of the junction and aligned in the lane.",
	},
	corner: {
		follow: corner,
		finished:
			"Both vehicles are parallel, clear of the corner and within the kerb limit.",
	},
};

function straight({ s, aim, bend }: Place) {
	const remaining = s.route.target.z - s.parked.z;
	if (remaining < -straightMarkerHalfLength)
		return {
			...warning(
				"Past the markers",
				"Pull forward {with forward} until the trailer's wheel is between the cones.",
			),
			aim: s.steeringFor(s.sample, 1),
			way: 1,
		};
	if (s.speed > 0) return goingForward(s);
	const again = reverseAgain(s, 1);
	if (again) return again;
	// The trailer shows on the side to which its tail has swung.
	return cue(
		"Reverse straight",
		Math.abs(bend) > 1.5
			? t`More trailer in the ${bend > 0 ? "left" : "right"} mirror means: steer a little to the ${bend > 0 ? "left" : "right"}.`
			: t`Reverse {with reverse} and compare both mirrors. ${capital(about(remaining))} to the stop mark.`,
		1,
		aim,
		wheelWay(s.steer, aim),
	);
}

function forward(place: Place) {
	if (missedTurn(place)) return retryTurn();
	const { s, example, aim } = place;
	const { turnIn, align } = s.route;
	const wheel = wheelWay(s.steer, aim);
	const way = turnIn - example.distance;
	if (way > 0 && way < 3 && s.indicator !== 1)
		return cue(
			"Signal right first",
			"Nobody behind you knows about your turn yet. Signal right {with signalRight}.",
			0,
			aim,
			wheel,
		);
	if (way > 0)
		return cue(
			"Approach the junction",
			t`${t(
				s.indicator !== 1
					? "Check the mirrors, then signal right {with signalRight}."
					: "Go at a crawl {with creep}.",
			)} The turn begins in ${about(way)}.`,
			0,
			aim,
			wheel,
		);
	if (example.distance < align - 0.5)
		return cue(
			"Right turn",
			"Watch the trailer's inside wheel in the right mirror. It cuts the corner, so leave it room.",
			1,
			aim,
			wheel,
		);
	return cue(
		"Straighten up",
		"Drive on until the whole trailer has cleared the junction.",
		3,
		aim,
		wheel,
	);
}

const lastLook = 1.5; // m before the opening, then the distance counts
function corner(place: Place) {
	const { s, example, aim, bend } = place;
	const { turnIn, follow, align } = s.route;
	if (s.speed > 0) return goingForward(s);
	const step = [follow, align].filter((end) => example.distance >= end).length;
	if (!s.spotterRequested && !s.watching)
		return cue(
			"Ask for a spotter",
			"You cannot see behind the trailer. Let somebody stand there before you reverse. If you lose sight of them, stop.",
			0,
		);
	const first = offTheExample(place) ?? reverseAgain(s, 1 + step);
	if (first) return first;
	const wheel = wheelWay(s.steer, aim);
	const way = turnIn - example.distance + beforeTheStart(s);
	if (way > lastLook && !s.watching && !(s.seenLeft && s.seenRight))
		return cue(
			"Look round first",
			t`Look ${t(s.seenLeft ? "right {with lookRight}" : s.seenRight ? "left {with lookLeft}" : "left {with lookLeft} and right {with lookRight}")}. When you turn in, the nose of the car swings out into the road.`,
			0,
			aim,
			wheel,
		);
	if (way > 0.04)
		return cue(
			"Approach the corner",
			Math.abs(bend) > 1.5
				? "Line up the trailer before it reaches the opening. Compare both mirrors."
				: t`Reverse straight {with reverse} and watch the left mirror. The trailer's wheel reaches the opening in ${about(way)}.`,
			0,
			aim,
			wheel,
		);
	if (example.distance < follow && wrongSide(place)) return otherSide(aim);
	if (example.distance < align && s.pose.trailer < 1.27)
		return turning(place, wheel);
	if (Math.abs(bend) > 3) return straightening(place, wheel);
	return cue(
		"Finish parallel",
		"Roll on until the corner is clear, then stop parallel to the kerb {with brake}.",
		3,
		aim,
		wheel,
	);
}

// Distance alone cannot tell whether the trailer has started to turn. Retire
// the reference as soon as the real bend or heading departs too far from it.
// These are coaching thresholds, never scoring boundaries.
function offTheExample({ s, example, bend }: Place) {
	const { pose, result } = s;
	if (result.clear && result.gap > maxKerbGap)
		return wayOut("More than 1 m to the kerb", s);
	const bendError = angle(s.bend - (example.trailer - example.yaw)) / rad;
	const headingError = angle(pose.trailer - example.trailer) / rad;
	const wrongWay = bend < -6;
	if (
		!wrongWay &&
		offTheLine(s) <= 1.75 &&
		Math.abs(headingError) <= 14 &&
		Math.abs(bendError) <= 12
	)
		return undefined;
	const reason = wrongWay
		? "Trailer turning right"
		: bendError < -12 && bend < 4
			? "Missed the opening"
			: bendError > 12
				? "Too much bend"
				: "Off the example path";
	return wayOut(reason, s);
}

// The paused example and an exact handover are already at the target. Explain
// the next movement as the driver resumes reversing: does the example turn the
// wheel to the left or to the right from here? Once the driver deviates,
// follow the live feedback angle instead.
function nextTurn({ s, example, aim }: Place) {
	const { path } = s.route;
	const at = Math.round(s.playhead);
	if (s.pose !== path[at] || s.steer !== aim || !path[at + 1]) return 0;
	return Math.sign(path[at + 1].steer - example.steer);
}

function turning(place: Place, wheel: string) {
	const { s, example, aim, bend } = place;
	const next = nextTurn(place);
	if (bend < 6 || (example.distance < s.route.follow && aim >= 0)) {
		let detail = "Watch the trailer's wheel enter the side street.";
		if (next < 0 && aim > 0)
			detail =
				"Set off like this, then ease the wheel off to the left {with steerLeft}. Watch the trailer's wheel enter the side street.";
		else if (bend < 4 && aim > 0 && s.steer <= aim)
			detail =
				"Steer right {with steerRight}, and the trailer goes left. Watch its wheel at the opening.";
		else if (next > 0)
			detail =
				"Steer a little further right as you reverse. Watch the trailer start to turn left.";
		return cue("Point the trailer", detail, 1, aim, wheel);
	}
	return cue(
		"Follow the trailer",
		next < 0 && aim <= 0
			? "As you reverse, steer left {with steerLeft} after the trailer. Watch its inside wheel and the car's nose."
			: "Watch the trailer's inside wheel, then the car's nose.",
		2,
		aim,
		wheel,
	);
}

function straightening(place: Place, wheel: string) {
	const { aim } = place;
	const next = aim < 0 ? nextTurn(place) : 0;
	const detail =
		next < 0
			? "Steer a little further left as you reverse, until the car is in line. Watch the bend shrink."
			: next > 0
				? "Ease the wheel back towards centre as you reverse. Compare the trailer edges in both mirrors."
				: "Watch the bend shrink until the trailer stands parallel to the kerb.";
	return cue("Straighten the rig", detail, 3, aim, wheel);
}
