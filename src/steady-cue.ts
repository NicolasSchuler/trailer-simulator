import type { Cue } from "./coaching.ts";

// Nobody can read a sentence that changes three times a second, least of all
// with the eyes in the mirrors. So the words stay long enough to be read. The
// steering gauge beside them still moves at once.
const sentence = 3000; // ms
const step = 900;
const order = 1500;
const glance = 400; // for a new number, and before the next centimetres

const urgent = ({ part, stop }: Cue) => part < 0 || !!stop;
// What a sentence says, whatever its numbers and distances are.
export const gist = (text: string) =>
	text.replace(/(½|\d+([.,]\d+)?)([\s\u00a0]c?m\b)?/g, "");
const says = ({ title, detail }: Cue) => `${title}. ${gist(detail)}`;

export class SteadyCue {
	private shown?: Cue;
	private since = 0; // when this sentence appeared
	private counted = 0; // when its number last changed
	private before = ""; // the title of the sentence before it

	next(cue: Cue, now: number): Cue {
		const { shown } = this;
		if (!shown || says(cue) !== says(shown)) {
			const wait = shown && patience(cue, shown, this.before);
			if (wait && (now - this.since < wait || now - this.counted < glance))
				return shown;
			this.since = this.counted = now;
			if (shown && shown.title !== cue.title) this.before = shown.title;
		} else if (cue.detail !== shown.detail) {
			// The last half metre goes by quickly, and then an old number is wrong.
			const wait = /\d cm\b/.test(cue.detail) ? glance : sentence;
			if (now - this.counted < wait) return shown;
			this.counted = now;
		}
		this.shown = cue;
		return cue;
	}
	// After a restart, a rewind or a stop there is time to read.
	reset() {
		this.shown = undefined;
		this.before = "";
	}
}

// How long a sentence may stay when another one wants its place. A warning
// comes at once. What was urgent stays for a moment, even if the danger has
// just passed. A new step may cut the last one short, but going back to the step
// before it may not: whoever wavers between two steps would read neither.
function patience(cue: Cue, shown: Cue, before: string) {
	const sameTitle = cue.title === shown.title;
	if (urgent(cue) && !(sameTitle && urgent(shown))) return 0;
	if (urgent(shown)) return order;
	return sameTitle || cue.title === before ? sentence : step;
}
