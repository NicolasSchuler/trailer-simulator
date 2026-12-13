import { dark, type Lights } from "./lights.ts";

// The simulation can show light operation. Mechanical checks are deliberately
// acknowledged by the learner, since visual feedback cannot certify actual hardware.
interface Check {
	title: string;
	detail: string;
	angle: number;
	lamp?: Partial<Lights>;
}
export const checks: Check[] = [
	{
		title: "Tow car and trailer",
		detail:
			"Walk around. Check the tyres, wheel fixings, load security and closed doors.",
		angle: -1.22,
	},
	{
		title: "Hitch and cables",
		detail:
			"Locate the coupling lock, breakaway cable, electrical plug and raised jockey wheel.",
		angle: -1.53,
	},
	{
		title: "Front lights",
		detail: "Look for two dipped beams and white position lights.",
		angle: 2.96,
		lamp: { beam: true },
	},
	{
		title: "Rear position lights",
		detail:
			"Check both red tail lamps, number plate lighting and two red triangular reflectors.",
		angle: 0,
		lamp: { beam: true },
	},
	{
		title: "Left indicator",
		detail: "Check the left amber indicator. The right should stay off.",
		angle: 0,
		lamp: { signal: -1 },
	},
	{
		title: "Right indicator",
		detail: "Check the right amber indicator. The left should stay off.",
		angle: 0,
		lamp: { signal: 1 },
	},
	{
		title: "Hazard lights",
		detail: "Check that both amber indicators flash together.",
		angle: 0,
		lamp: { signal: 2 },
	},
	{
		title: "Brake lights",
		detail: "Look for the brighter pair of red stop lights.",
		angle: 0,
		lamp: { beam: true, brake: true },
	},
	{
		title: "Reversing lights",
		detail: "Verify the white reversing lights.",
		angle: 0,
		lamp: { reverse: true },
	},
	{
		title: "Rear fog light",
		detail: "Find the bright red fog lamp to the left of the plate.",
		angle: 0,
		lamp: { beam: true, fog: true },
	},
	{
		title: "Driving position",
		detail:
			"Check your seating position, both mirrors and the surroundings. Remember your belt.",
		angle: 0,
	},
];
export class Inspection {
	step = 0;
	active = false;
	get current() {
		return checks[this.step];
	}
	get complete() {
		return this.step >= checks.length;
	}
	lamps(): Lights {
		return { ...dark(), ...(this.active ? this.current?.lamp : {}) };
	}
	confirm() {
		if (!this.current || (this.current.lamp && !this.active)) return false;
		this.step++;
		this.active = false;
		return true;
	}
}
