import type { Cue } from "./coaching.ts";
import { rad } from "./rig.ts";
import type { RoadDrive } from "./road-drive.ts";
import { along, limits, roadBends } from "./road-map.ts";
import type { Session } from "./session.ts";
import type { SignName } from "./signs.ts";

// The road sign that goes with what the coach says. A learner sees what to do
// before reading a word. A number stands for a speed limit.
export type CueSign = SignName | number;

export const onTheRoad: Record<string, SignName> = {
	"Ready?": "go",
	"The trailer is swaying": "skid",
	"Keep your distance": "distance",
	"Village ahead": "village",
	"Hold your lane": "caution",
	"Check your mirrors": "mirrors",
	"Pull out gently": "go",
	"Pull in and stop": "parking",
	"Hill ahead": "hill",
	"Follow the road": "ahead",
	"Build up speed": "go",
	"Join the motorway": "merge",
	"Leave the motorway": "motorway",
	"Lorry passing": "lorry",
	"Stay right": "mirrors",
};

function nextLimit(road: RoadDrive) {
	const next = limits.find(({ from }) => {
		const far = along(road.s, from);
		return far > 0 && far < 260;
	});
	return next && next.speed < road.limit ? next.speed : road.limit;
}
function roadSign(title: string, road: RoadDrive): CueSign {
	if (title === "Check your speed") return nextLimit(road);
	if (title === "Slow down for the bend") {
		const bend = roadBends.find(({ to }) => {
			const far = along(road.s, to);
			return far > 0 && far < 500;
		});
		return bend?.side === -1 ? "bendLeft" : "bendRight";
	}
	return onTheRoad[title] ?? "caution";
}

// Turn the wheel, until it is close enough. The second limit keeps the sign
// from flickering while the driver follows a moving suggestion.
const start = 2.6 * rad,
	enough = 1.3 * rad;

// The instructor's wheel in a demonstration is always right. So its sign shows
// where the hands go next.
const soon = ({ route: { path }, playhead }: Session) =>
	path[Math.min(Math.round(playhead) + 17, path.length - 1)].steer;

// The octagon is for the moment when the brake is due, and for nothing else.
export function cueSign(cue: Cue, s: Session, last?: CueSign): CueSign {
	const { title, part, aim, way } = cue;
	if (s.outcome) return s.failed ? "stop" : "done";
	if (s.road) return s.contact ? "stop" : roadSign(title, s.road);
	if (cue.stop) return "stop";
	if (s.halted) return "mirrors"; // the end of a drill, one last look
	if (s.nearHitch) return "couple";
	if (/[Cc]rossing|main road|Risk/.test(title)) return "caution";
	if (/spotter|Look round/.test(title)) return "look";
	if (part < 0 && !way) return "caution";
	if (aim !== null) {
		const goal = s.watching ? soon(s) : aim;
		const off = goal - s.steer;
		const steering =
			last === "steerLeft" || last === "steerRight" || last === "centre";
		if (Math.abs(off) > (steering ? enough : start)) {
			if (Math.abs(goal) < enough) return "centre";
			return off > 0 ? "steerRight" : "steerLeft";
		}
	}
	// Where the rig has to go, whatever gear happens to be in.
	return (way ?? s.route.direction) < 0 ? "back" : "ahead";
}
