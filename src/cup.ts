import { clamp } from "./rig.ts";

// A nearly full cup of coffee on the dashboard. Its surface tilts with every
// push and sloshes when the push changes suddenly. Smooth inputs keep it in the
// cup, and what keeps coffee in a cup also keeps a load in its place.
const swing = 8.5; // natural frequency, rad/s
const damping = 0.16;

export class Cup {
	level = 1; // share of the coffee that is left
	tiltAhead = 0; // slope of the surface along and across the car
	tiltSide = 0;
	private rateAhead = 0;
	private rateSide = 0;
	copy() {
		return Object.assign(new Cup(), this);
	}
	step(longitudinal: number, lateral: number, seconds: number) {
		const move = (tilt: number, rate: number, push: number) => {
			const pull = push / 9.81 - tilt;
			return (
				rate + seconds * (swing * swing * pull - 2 * damping * swing * rate)
			);
		};
		this.rateAhead = move(this.tiltAhead, this.rateAhead, longitudinal);
		this.rateSide = move(this.tiltSide, this.rateSide, lateral);
		this.tiltAhead += this.rateAhead * seconds;
		this.tiltSide += this.rateSide * seconds;
		// A fuller cup spills sooner.
		const slope = Math.hypot(this.tiltAhead, this.tiltSide);
		const rim = 0.37 + 0.9 * (1 - this.level);
		if (slope > rim)
			this.level = clamp(this.level - (slope - rim) * 2.2 * seconds, 0, 1);
	}
}
