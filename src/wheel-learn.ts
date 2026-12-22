import { clamp } from "./rig.ts";
import {
	type Binding,
	buttonAxis,
	hatStep,
	learn,
	type Press,
	pressed,
	type Role,
} from "./wheel.ts";

// Readings of every connected device by its key. Port in hardware.ts explains
// the numbers.
export type Frame = ReadonlyMap<string, readonly number[]>;
export interface Found extends Binding {
	device: string;
}

const quiet = 600; // ms without movement that count as let go
const calm = 0.04; // widest movement in that time
const noisy = 0.12; // an axis that jumps further than this is not connected
const patience = 4; // times to wait for calm before ignoring noisy axes

// The nearest of both ends and the middle, never a negative zero.
export const nearest = (value: number) => clamp(Math.round(value), -1, 1) || 0;

// Knows how every control rests, and so notices which one the driver uses.
export class Listener {
	// By device and axis. Undefined until the browser has heard from an axis,
	// not a number for one that never rests.
	private rest = new Map<string, number[]>();
	private hats = new Set<string>();
	private analogue = new Set<string>(); // buttons with values in between
	private last: Frame = new Map();
	private since = 0;
	private round = 0;
	private range = new Map<string, { min: number; max: number }[]>();

	hear(frame: Frame) {
		for (const [device, axes] of frame) {
			const rest = this.rest.get(device);
			axes.forEach((value, i) => {
				if (Number.isNaN(value)) return;
				const id = `${device}/${i}`;
				if (value > 1.05) this.hats.add(id);
				if (i >= buttonAxis && value > 0.05 && value < 0.95)
					this.analogue.add(id);
				// An axis heard for the first time has just left its resting place,
				// which is one of the ends or the middle.
				if (rest && rest[i] === undefined) rest[i] = nearest(value);
			});
		}
	}
	heard(frame: Frame) {
		this.last = frame;
	}

	// Some browsers show separate pedals only once they are used.
	isNew(frame: Frame) {
		return [...frame.keys()].some((device) => !this.rest.has(device));
	}
	// Go on without knowing how the new devices rest.
	acceptNew() {
		for (const device of this.last.keys())
			if (!this.rest.has(device)) this.rest.set(device, []);
	}

	restart() {
		this.since = this.round = 0;
		this.range.clear();
	}
	// Remember where everything is while nobody touches it. Returns whether that
	// is done.
	settle(frame: Frame, now: number) {
		if (!this.since || !frame.size) this.since = now;
		for (const [device, axes] of frame) {
			const range = this.range.get(device) ?? [];
			this.range.set(device, range);
			axes.forEach((value, i) => {
				if (Number.isNaN(value)) return;
				const { min, max } = range[i] ?? { min: value, max: value };
				range[i] = { min: Math.min(min, value), max: Math.max(max, value) };
			});
		}
		if (now - this.since < quiet) return false;
		this.round++;
		const ranges = [...this.range.values()].flat();
		const moving = ranges.some(({ min, max }) => max - min > calm);
		if (moving && this.round < patience) {
			this.range.clear();
			this.since = now;
			return false;
		}
		for (const [device, range] of this.range) {
			const rest: number[] = [];
			range.forEach(({ min, max }, i) => {
				rest[i] = max - min > noisy ? Number.NaN : (min + max) / 2;
			});
			this.rest.set(device, rest);
		}
		return true;
	}

	// How the controls that suit a role rest, the others left out. A steering
	// axis rests in the middle, and it is never a pedal as well.
	private suited(device: string, role: Role, steer?: Binding) {
		const rest = [...(this.rest.get(device) ?? [])];
		for (let i = 0; i < rest.length; i++) {
			const id = `${device}/${i}`;
			const suits =
				role === "steer"
					? i < buttonAxis && Math.abs(rest[i]) < 0.75
					: (i < buttonAxis || this.analogue.has(id)) &&
						!(steer?.device === device && steer.axis === i);
			if (!suits || this.hats.has(id)) rest[i] = Number.NaN;
		}
		return rest;
	}
	// The widest movement on any device, or the prior one while nothing beats it.
	widest(frame: Frame, role: Role, steer?: Binding, prior?: Found) {
		let best = prior;
		for (const [device, axes] of frame) {
			const own = best?.device === device ? best : undefined;
			const found = learn(this.suited(device, role, steer), axes, own);
			if (!found || found === own) continue;
			const range = Math.abs(found.end - found.rest);
			if (!best || range > Math.abs(best.end - best.rest))
				best = { ...found, device };
		}
		return best;
	}
	// How far the most used control is from its rest right now, from -1 to 1.
	travel(frame: Frame, role: Role, steer?: Binding) {
		let widest = 0;
		for (const [device, axes] of frame)
			this.suited(device, role, steer).forEach((rest, i) => {
				const travel = (axes[i] - rest) / (Math.abs(rest) > 0.5 ? 2 : 1);
				if (Math.abs(travel) > Math.abs(widest)) widest = travel;
			});
		return clamp(widest, -1, 1);
	}

	// A button, D-pad direction or lever that was not pressed a moment ago.
	newPress(frame: Frame, isPedal: (device: string, axis: number) => boolean) {
		for (const [device, axes] of frame) {
			const before = this.last.get(device);
			if (!before) continue;
			const rest = this.rest.get(device) ?? before;
			const switches: Press[] = [];
			axes.forEach((value, i) => {
				if (isPedal(device, i)) return;
				if (i >= buttonAxis) switches.push({ button: i - buttonAxis });
				else if (this.hats.has(`${device}/${i}`)) {
					// Leave out the diagonals, which press two directions at once.
					const step = hatStep(value) ?? 1;
					if (step % 2 === 0) switches.push({ hat: i, step });
				} else
					for (const end of [-1, 1])
						if (end !== nearest(rest[i]))
							switches.push({ axis: i, rest: nearest(rest[i]), end });
			});
			const press = switches.find(
				(one) => pressed(axes, one) && !pressed(before, one),
			);
			if (press) return { ...press, device };
		}
		return undefined;
	}
}
