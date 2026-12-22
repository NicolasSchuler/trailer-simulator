// How much work a frame may cost. "auto" watches the frame times and climbs or
// descends a ladder of settings. The decisions depend on the times alone, so
// the same sequence always leads to the same result.
export type Quality = "auto" | "low" | "medium" | "high";
type Level = Exclude<Quality, "auto">;

interface Settings {
	// Pixels drawn for each CSS pixel, at most those of the screen.
	scale: number;
	shadows: number; // edge of the shadow map
	mirror: number; // width of a mirror image
	samples: number; // antialiasing in the mirrors
	// Grass, litter and other small things near the road.
	detail: boolean;
	// Full plants are drawn up to this share of the usual distance.
	plants: number;
}
export const levels: Record<Level, Settings> = {
	low: {
		scale: 1,
		shadows: 1024,
		mirror: 512,
		samples: 0,
		detail: false,
		plants: 0.5,
	},
	medium: {
		scale: 1.25,
		shadows: 2048,
		mirror: 640,
		samples: 2,
		detail: true,
		plants: 0.8,
	},
	high: {
		scale: 1.7,
		shadows: 2048,
		mirror: 768,
		samples: 4,
		detail: true,
		plants: 1,
	},
};

interface Step {
	level: Level;
	scale: number;
}
// From the fastest to the finest picture. A screen with ordinary pixels gains
// nothing from the upper scales, so equal steps are left out.
export function ladder(pixelRatio: number): Step[] {
	const steps: Step[] = [];
	for (const [level, wanted] of [
		["low", 0.7],
		["low", 0.85],
		["low", 1],
		["medium", 1],
		["medium", 1.25],
		["high", 1.4],
		["high", 1.7],
	] as const) {
		const scale = Math.min(wanted, pixelRatio);
		const last = steps.at(-1);
		if (last?.level !== level || last.scale !== scale)
			steps.push({ level, scale });
	}
	return steps;
}

const gap = 250; // ms. Longer pauses are a hidden tab or a blocked page.
const settling = 24; // frames after a change that say nothing about it
const batchSize = 45; // frames judged together, so a single slow one is lost
const slow = 22; // ms, about 45 pictures a second
const smooth = 19;
const eager = 5; // batches, about four seconds

export class Governor {
	step: number;
	private top: number;
	private times: number[] = [];
	private skip = settling;
	private slowBatches = 0;
	private smoothBatches = 0;
	// Smooth batches needed before the next attempt at a finer picture. Every
	// attempt that fails triples it, so the picture does not keep changing.
	private patience = eager;
	private climbed = false;
	// A step down that brings nothing means that something else sets the pace,
	// for example a browser that saves power. The picture may then stay fine.
	private before?: { step: number; median: number };
	private pace = 0;

	constructor(steps: number, step = Math.floor(steps / 2)) {
		this.top = steps - 1;
		this.step = Math.min(step, this.top);
	}

	// Another place may be cheaper to draw. Earlier failures say little about it.
	forget() {
		this.patience = eager;
		this.pace = 0;
		this.before = undefined;
	}

	// Takes the time between two consecutive frames in milliseconds. Returns
	// true when the step has changed.
	frame(ms: number): boolean {
		if (!(ms > 0) || ms > gap) {
			this.times.length = 0;
			return false;
		}
		if (this.skip > 0) {
			this.skip--;
			return false;
		}
		this.times.push(ms);
		if (this.times.length < batchSize) return false;
		const sorted = this.times.sort((a, b) => a - b);
		const median = sorted[batchSize >> 1],
			late = sorted[Math.floor(batchSize * 0.75)],
			worst = sorted[Math.floor(batchSize * 0.93)];
		this.times = [];
		return this.judge(median, late, worst);
	}

	private judge(median: number, late: number, worst: number) {
		if (this.pace > 0 && median < this.pace * 0.85)
			this.pace = median <= smooth ? 0 : median;
		const limit = Math.max(slow, this.pace * 1.25);
		if (late > limit) {
			this.smoothBatches = 0;
			// Two batches in a row, unless the picture has almost stopped.
			if (++this.slowBatches < 2 && median < 2 * limit) return false;
			return this.descend(median);
		}
		this.slowBatches = 0;
		if (worst > Math.max(smooth, this.pace * 1.1)) {
			this.smoothBatches = 0;
			return false;
		}
		this.before = undefined;
		if (++this.smoothBatches < this.patience || this.step === this.top)
			return false;
		this.climbed = true;
		return this.go(this.step + 1);
	}

	private descend(median: number) {
		if (this.climbed) this.patience = Math.min(2000, this.patience * 3);
		this.climbed = false;
		const { before } = this;
		if (
			before &&
			before.step - this.step >= 2 &&
			median > before.median * 0.9
		) {
			this.pace = median;
			this.before = undefined;
			return this.go(before.step);
		}
		if (this.step === 0) return false;
		this.before ??= { step: this.step, median };
		return this.go(this.step - 1);
	}

	private go(step: number) {
		this.step = step;
		this.skip = settling;
		this.slowBatches = this.smoothBatches = 0;
		return true;
	}
}
