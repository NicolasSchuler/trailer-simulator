import { clamp } from "./rig.ts";
import type { Area, Mark, Ring, Size } from "./work-view.ts";

// What the parts of the rig are called. Guided writes the names into the
// picture, because nobody can judge a part that they cannot tell from the
// others. Both parts of a pair have the same name, so it never tells which one
// is broken.
export const names: Partial<Record<Mark, string>> = {
	car: "Tow car",
	chocks: "Wheel chock",
	lever: "Parking brake",
	coupling: "Coupling",
	lock: "Lock",
	cable: "Breakaway cable",
	plug: "Plug",
	jockey: "Jockey wheel",
	brakes: "Overrun brake",
	tyre: "Tyre",
	leftBeam: "Headlamp",
	rightBeam: "Headlamp",
	leftTail: "Tail lamp",
	rightTail: "Tail lamp",
	plate: "Number plate",
	left: "Indicator",
	right: "Indicator",
	leftContact: "Indicator",
	rightContact: "Indicator",
	leftBrake: "Brake lamp",
	rightBrake: "Brake lamp",
	leftReversing: "Reversing lamp",
	rightReversing: "Reversing lamp",
	fog: "Rear fog lamp",
};

// A name and the line that leads from it to its part, in pixels.
interface Label {
	mark: Mark;
	spot: number; // the place around the part that it has taken
	x: number; // its middle
	y: number;
	line: { x: number; y: number; length: number; angle: number };
}
interface Named extends Ring, Size {
	ringed: boolean;
}

// The places around a part: straight beside it first, then further out.
const directions = 16;
const steps = [6, 16, 28, 42, 60, 82, 108, 138, 172, 210];
const margin = 6; // to the edge of the picture and to a panel
const gap = 5; // between two names
const core = 20; // of a part stays free, so that no name hides it
// What a place costs, in pixels of line.
const settled = 24; // to give up the place of the last picture
const inwards = 26; // to stand on the side of the other parts
const above = 8; // instead of below, so that pairs look alike
const passing = 40; // to draw the line across another part
const pushing = 60; // to send another name away, and more each time

interface Point {
	x: number;
	y: number;
}
type Line = readonly [from: Point, to: Point];
const overlap = (a: Area, b: Area, room: number) =>
	a.x < b.x + b.width + room &&
	b.x < a.x + a.width + room &&
	a.y < b.y + b.height + room &&
	b.y < a.y + a.height + room;
const nearestIn = ({ x, y, width, height }: Area, p: Point): Point => ({
	x: clamp(p.x, x, x + width),
	y: clamp(p.y, y, y + height),
});
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const beside = (a: Point, b: Point, p: Point) =>
	(b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const crosses = ([a, b]: Line, [c, d]: Line) =>
	beside(a, b, c) * beside(a, b, d) < 0 &&
	beside(c, d, a) * beside(c, d, b) < 0;
function offLine([a, b]: Line, p: Point) {
	const { x, y } = { x: b.x - a.x, y: b.y - a.y };
	const along = ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1);
	const t = clamp(along, 0, 1);
	return far(p, { x: a.x + t * x, y: a.y + t * y });
}
function through(line: Line, box: Area) {
	const { x, y, width, height } = box;
	const right = x + width,
		bottom = y + height;
	const corners = [
		{ x, y },
		{ x: right, y },
		{ x: right, y: bottom },
		{ x, y: bottom },
	];
	return (
		overlap({ ...line[0], width: 0, height: 0 }, box, 0) ||
		corners.some((corner, i) => crosses(line, [corner, corners[(i + 1) % 4]]))
	);
}

interface Taken {
	part: Named;
	spot: number;
	box: Area;
	line: Line;
}
const clash = (a: Taken, b: Taken) =>
	overlap(a.box, b.box, gap) ||
	crosses(a.line, b.line) ||
	through(a.line, b.box) ||
	through(b.line, a.box);
const freeAround = ({ ringed, radius }: Named) =>
	ringed ? radius + 3 : Math.min(core, radius);

function placeAt(part: Named, spot: number): Taken {
	const { x, y, width, height } = part;
	const angle = (2 * Math.PI * (spot % directions)) / directions;
	const right = Math.cos(angle),
		down = Math.sin(angle);
	const away =
		freeAround(part) +
		steps[Math.floor(spot / directions)] +
		(Math.abs(right) * width + Math.abs(down) * height) / 2;
	const box = {
		x: x + right * away - width / 2,
		y: y + down * away - height / 2,
		width,
		height,
	};
	return { part, spot, box, line: [part, nearestIn(box, part)] };
}

// Find a place for each name, so that none lies on another one, on a part or
// behind a panel. A name without a place is left out, but never the one with
// the ring. `last` keeps names from jumping while the view turns.
export function placeNames(
	parts: readonly Named[],
	picture: Size,
	covered: readonly Area[],
	last: ReadonlyMap<Mark, number> = new Map(),
): Label[] {
	const middle = {
		x: parts.reduce((sum, { x }) => sum + x, 0) / parts.length,
		y: parts.reduce((sum, { y }) => sum + y, 0) / parts.length,
	};
	const costOf = (part: Named, spot: number) => {
		const angle = (2 * Math.PI * (spot % directions)) / directions;
		const right = Math.cos(angle),
			down = Math.sin(angle);
		const { x, y, mark } = part;
		const out =
			((x - middle.x) * right + (y - middle.y) * down) /
			(far(part, middle) || 1);
		return (
			steps[Math.floor(spot / directions)] -
			inwards * out -
			above * down -
			(last.get(mark) === spot ? settled : 0)
		);
	};
	const fits = ({ box }: Taken) =>
		box.x > margin &&
		box.y > margin &&
		box.x + box.width < picture.width - margin &&
		box.y + box.height < picture.height - margin &&
		!covered.some((area) => overlap(box, area, margin)) &&
		!parts.some((part) => far(nearestIn(box, part), part) < freeAround(part));

	const taken = new Map<Mark, Taken>();
	const against = (name: Taken) =>
		[...taken.values()].filter(
			(other) => other.part !== name.part && clash(name, other),
		);
	// Take the cheapest place, whatever `price` it has to send others away.
	const find = (part: Named, price: (other: Named) => number) => {
		let best: Taken | undefined;
		let least = Infinity;
		for (let spot = 0; spot < steps.length * directions; spot++) {
			let cost = costOf(part, spot);
			if (cost >= least) continue;
			const name = placeAt(part, spot);
			if (!fits(name)) continue;
			for (const other of parts)
				if (other !== part && offLine(name.line, other) < freeAround(other) / 2)
					cost += passing;
			for (const other of against(name)) cost += price(other.part);
			if (cost >= least) continue;
			least = cost;
			best = name;
		}
		const sent = best ? against(best) : [];
		for (const { part } of sent) taken.delete(part.mark);
		if (best) taken.set(part.mark, best);
		return sent.map(({ part }) => part);
	};

	// Begin with the last picture, as far as it still fits.
	for (const part of parts) {
		const spot = last.get(part.mark);
		const name = spot === undefined ? undefined : placeAt(part, spot);
		if (name && fits(name) && !against(name).length) taken.set(part.mark, name);
	}
	const waiting = parts
		.filter(({ mark }) => !taken.has(mark))
		.sort((a, b) => Number(b.ringed) - Number(a.ringed));
	const sentAway = new Map<Named, number>();
	for (let tries = 6 * parts.length; tries && waiting.length; tries--) {
		const [part] = waiting.splice(0, 1);
		const sent = find(part, (other) =>
			other.ringed ? Infinity : pushing * (1 + (sentAway.get(other) ?? 0)),
		);
		for (const other of sent)
			sentAway.set(other, 1 + (sentAway.get(other) ?? 0));
		waiting.push(...sent);
	}
	// Now that everybody has a place, some may find a better one.
	for (let round = 0; round < 2; round++)
		for (const part of parts) find(part, () => Infinity);

	return [...taken.values()].map(({ part, spot, box, line: [from, to] }) => {
		const angle = Math.atan2(to.y - from.y, to.x - from.x);
		// A ring has its own edge. Without one a dot marks the part.
		const start = part.ringed ? part.radius : 0;
		return {
			mark: part.mark,
			spot,
			x: box.x + box.width / 2,
			y: box.y + box.height / 2,
			line: {
				x: from.x + start * Math.cos(angle),
				y: from.y + start * Math.sin(angle),
				length: Math.max(0, far(from, to) - start),
				angle,
			},
		};
	});
}
