import { type FaultName, faults } from "./faults.ts";
import { dark, type Lights } from "./lights.ts";
import type { Subject } from "./work-view.ts";

// The walk round the rig before a drive. Something is wrong with it, and only
// whoever looks will find out where.
interface Check {
	title: string;
	detail: string; // what to look at
	good: string; // what it looks like when all is well
	fine: string; // in the result, if somebody saw a fault that was not there
	from?: Subject; // where the learner stands, or else in the seat
	near?: Subject; // where a fault is shown, if that is somewhere else
	wrong: readonly FaultName[]; // what can be wrong here
	parts?: readonly FaultName[]; // what to name in the picture, if not the same
	glimpse?: readonly FaultName[]; // seen from here, but asked for later
	lamp?: Partial<Lights>;
}
const atTheHitch = ["lock", "cable", "plug", "jockey"] as const;
export const checks: readonly Check[] = [
	{
		title: "Tow car and trailer",
		detail:
			"Look at the whole rig first: tyres, wheel bolts, load and closed doors.",
		good: "The tyres are full, and the trailer stands level.",
		fine: "Nothing was wrong with the tyres and doors",
		from: "rig",
		near: "wheel",
		wrong: ["tyre"],
		glimpse: atTheHitch,
	},
	{
		title: "Hitch and cables",
		detail:
			"Is the lock closed, the cable on, the plug in and the jockey wheel up?",
		good: "The lock is closed, the cable is on, the plug is in and the jockey wheel is up.",
		fine: "Nothing was wrong with the hitch",
		from: "hitch",
		wrong: atTheHitch,
	},
	{
		title: "Front lights",
		detail: "Both headlamps have to burn, and the white position lights too.",
		good: "Both headlamps burn.",
		fine: "Nothing was wrong with the front lights",
		from: "front",
		wrong: ["leftBeam", "rightBeam"],
		lamp: { beam: true },
	},
	{
		title: "Rear position lights",
		detail:
			"Look at both red tail lamps, the light on the number plate and the two red triangles.",
		good: "Both tail lamps burn, and the number plate has light.",
		fine: "Nothing was wrong with the tail lamps",
		from: "rear",
		wrong: ["leftTail", "rightTail", "plate"],
		lamp: { beam: true },
	},
	{
		title: "Left indicator",
		detail: "The left side has to flash amber. The right side stays off.",
		good: "The left side flashes, and the right side stays off.",
		fine: "Nothing was wrong with the left indicator",
		from: "rear",
		wrong: ["left"],
		parts: ["left", "right"],
		lamp: { signal: -1 },
	},
	{
		title: "Right indicator",
		detail: "The right side has to flash amber. The left side stays off.",
		good: "The right side flashes, and the left side stays off.",
		fine: "Nothing was wrong with the right indicator",
		from: "rear",
		wrong: ["right"],
		parts: ["left", "right"],
		lamp: { signal: 1 },
	},
	{
		title: "Hazard lights",
		detail: "Both sides have to flash together.",
		good: "Both sides flash together.",
		fine: "Nothing was wrong with the hazard lights",
		from: "rear",
		wrong: ["leftContact", "rightContact"],
		lamp: { signal: 2 },
	},
	{
		title: "Brake lights",
		detail: "Both brake lamps have to burn, much brighter than the tail lamps.",
		good: "Both brake lamps burn brightly.",
		fine: "Nothing was wrong with the brake lights",
		from: "rear",
		wrong: ["leftBrake", "rightBrake"],
		lamp: { beam: true, brake: true },
	},
	{
		title: "Reversing lights",
		detail: "There is one white lamp on each side.",
		good: "Both white lamps burn.",
		fine: "Nothing was wrong with the reversing lights",
		from: "rear",
		wrong: ["leftReversing", "rightReversing"],
		lamp: { reverse: true },
	},
	{
		title: "Rear fog light",
		detail: "Find the bright red lamp to the left of the number plate.",
		good: "One rear fog lamp is enough. It belongs on the left.",
		fine: "Nothing was wrong with the rear fog light",
		from: "rear",
		wrong: ["fog"],
		lamp: { beam: true, fog: true },
	},
	{
		title: "Driving position",
		detail: "Set your seat first, look into both mirrors, then belt up.",
		good: "Both mirrors show the trailer and the road.",
		fine: "Nothing was wrong with the mirrors",
		wrong: ["leftMirror", "rightMirror"],
	},
];

export const stopFor = (fault: FaultName) =>
	checks.find(({ wrong }) => wrong.includes(fault));

const second = 0.4; // how often two things are wrong
// One thing is always wrong, sometimes two, but never two at the same stop. So
// nobody can click through, not even after the first find. What was wrong the
// last time does not come up again at once.
export function drawFaults(
	last: readonly FaultName[] = [],
	random: () => number = Math.random,
): FaultName[] {
	const draw = (not: readonly FaultName[]) => {
		const left = (Object.keys(faults) as FaultName[]).filter(
			(name) => !last.includes(name) && !not.includes(name),
		);
		return left[Math.floor(random() * left.length)];
	};
	const first = draw([]);
	if (random() >= second) return [first];
	return [first, draw(stopFor(first)?.wrong ?? [])];
}

export class Inspection {
	step = 0;
	active = false; // the lamps of this stop are on
	// What the learner has made of this stop, and which fault it was about.
	verdict: "none" | "missed" | "alarm" | "found" | "mended" = "none";
	about?: FaultName;
	readonly round: readonly FaultName[];
	// Still wrong. Every repair makes a new list, because a recording keeps the
	// one from before.
	open: readonly FaultName[];
	// Every wrong answer and what to learn from it, for the result.
	readonly slips: { title: string; text: string }[] = [];

	constructor(round: readonly FaultName[] = []) {
		this.round = this.open = round;
	}
	get current(): Check | undefined {
		return checks[this.step];
	}
	get complete() {
		return this.step >= checks.length;
	}
	// A lamp can only be judged while it is on, and a find comes first.
	get waiting() {
		const { current, verdict } = this;
		return (
			!!current &&
			(!current.lamp || this.active) &&
			verdict !== "found" &&
			verdict !== "mended"
		);
	}
	lamps(): Lights {
		return { ...dark(), ...(this.active ? this.current?.lamp : {}) };
	}
	// The learner says "Looks good" or "Something is wrong". Returns whether that
	// is right, or nothing while there is nothing to judge.
	judge(good: boolean): boolean | undefined {
		const { current, open } = this;
		if (!current || !this.waiting) return;
		const here = open.find((name) => current.wrong.includes(name));
		if (good) {
			if (!here) this.next();
			else {
				const { missed, why } = faults[here];
				this.slips.push({ title: missed, text: why });
				this.decide("missed", here);
			}
			return !here;
		}
		const seen = here ?? open.find((name) => current.glimpse?.includes(name));
		if (!seen) this.slips.push({ title: current.fine, text: current.good });
		this.decide(seen ? "found" : "alarm", seen);
		return !!seen;
	}
	repair() {
		if (this.verdict !== "found") return;
		this.open = this.open.filter((name) => name !== this.about);
		this.verdict = "mended";
	}
	goOn() {
		if (this.verdict === "mended") this.next();
	}
	private decide(verdict: Inspection["verdict"], about?: FaultName) {
		this.verdict = verdict;
		this.about = about;
	}
	private next() {
		this.step++;
		this.active = false;
		this.decide("none");
	}
}
