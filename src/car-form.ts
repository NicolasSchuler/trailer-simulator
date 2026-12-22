import * as T from "three";
import { type CarShape, carShapes } from "./car-shapes.ts";
import {
	type Curve,
	curve,
	lifted,
	mix,
	type Skin,
	type Spot,
	smooth,
} from "./panels.ts";
import { body, carOf, clamp, type Dimensions } from "./rig.ts";

// A horizontal section through a body, seen from above and measured along the
// outline from the middle of the nose to the middle of the tail. Its corners
// are superellipses, which run into the straight flanks without a kink.
interface Corner {
	depth: number; // front to back
	width: number; // half the body width
	power: number; // 2 is an ellipse, higher is squarer
}
interface Station {
	at: number; // position on the flank
	x: number; // share of the half-width
	front: number; // share of the corner's depth ahead of the flank
	back: number;
}
const bend = (ratio: number, power: number) =>
	Math.sign(ratio) * Math.abs(ratio) ** (2 / power);

function quarter({ depth, width, power }: Corner) {
	const count = 240;
	const angles = Array.from({ length: count + 1 }, (_, i) => {
		const u = i / count;
		return (Math.PI / 2) * u * u * (3 - 2 * u);
	});
	const lengths = [0];
	for (let i = 1; i <= count; i++) {
		const [a, b] = [angles[i - 1], angles[i]];
		lengths.push(
			lengths[i - 1] +
				Math.hypot(
					width * (bend(Math.sin(b), power) - bend(Math.sin(a), power)),
					depth * (bend(Math.cos(b), power) - bend(Math.cos(a), power)),
				),
		);
	}
	// Distance along the outline from the centre line.
	const angle = (distance: number) => {
		const c = Math.min(Math.abs(distance), lengths[count]);
		const i = Math.max(
			1,
			lengths.findIndex((l) => l >= c),
		);
		const t = (c - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
		return Math.sign(distance) * mix(angles[i - 1], angles[i], t);
	};
	// Positions that divide the corner evenly by direction, not by length.
	const marks = (n: number) =>
		Array.from({ length: n + 1 }, (_, i) => {
			const a = (Math.PI * i) / (2 * n);
			const k = Math.max(
				1,
				angles.findIndex((x) => x >= a - 1e-9),
			);
			const t = (a - angles[k - 1]) / (angles[k] - angles[k - 1]);
			return mix(lengths[k - 1], lengths[k], t);
		});
	return { length: lengths[count], angle, marks };
}

function ring(front: number, rear: number, nose: Corner, tail: Corner) {
	const head = quarter(nose),
		end = quarter(tail);
	const from = front - head.length,
		to = rear + end.length;
	function at(s: number): Station {
		if (s < front) {
			const a = head.angle(s - from);
			return {
				at: front,
				x: bend(Math.sin(a), nose.power),
				front: bend(Math.cos(a), nose.power),
				back: 0,
			};
		}
		if (s > rear) {
			const a = end.angle(to - s);
			return {
				at: rear,
				x: bend(Math.sin(a), tail.power),
				front: 0,
				back: bend(Math.cos(a), tail.power),
			};
		}
		return { at: s, x: 1, front: 0, back: 0 };
	}
	return {
		from,
		to,
		front,
		rear,
		at,
		nose: (n: number) => head.marks(n).map((c) => from + c),
		tail: (n: number) => end.marks(n).map((c) => to - c),
	};
}

// Positions in the shape tables are metres behind the front axle of the stock
// car. A longer wheelbase stretches the body behind the driver, and a longer
// overhang the part behind the rear wheels.
function stretch(d: Dimensions, shape: CarShape): Curve {
	const { wheelbase, overhang, tail } = carOf(d);
	const seat = shape.cabin.fixed,
		rear = wheelbase + overhang - tail;
	const stock = [-2, seat, wheelbase - 0.5, wheelbase + 0.45, rear];
	const actual = [
		-2 - d.wheelbase,
		seat - d.wheelbase,
		-0.5,
		0.45,
		body(d).carBack,
	];
	return (at) => {
		const i = clamp(
			stock.findIndex((x) => x >= at),
			1,
			stock.length - 1,
		);
		const slope = (actual[i] - actual[i - 1]) / (stock[i] - stock[i - 1]);
		return actual[i - 1] + (at - stock[i - 1]) * slope;
	};
}

export type CarForm = ReturnType<typeof carForm>;
export function carForm(d: Dimensions) {
	const spec = carOf(d),
		shape = carShapes[d.car ?? "estate"];
	const { wheelbase, tyreRadius } = spec;
	const margin = 0.008;
	const half = spec.width / 2 - shape.trim;
	const bumper = -spec.nose + margin,
		rear = wheelbase + spec.overhang - spec.tail - margin;
	const place = stretch(d, shape);

	const { nose, tail, cabin } = shape;
	const outer = ring(
		bumper + nose.corner,
		rear - tail.corner,
		{ depth: nose.corner, width: half, power: nose.power },
		{ depth: tail.corner, width: half, power: tail.power },
	);
	// Tables give the nose and tail as distances from the centre line.
	const onNose = (c: number) => outer.from + c,
		onTail = (c: number) => outer.to - c;
	const edge = ({ nose, side, tail }: CarShape["shoulder"]) =>
		curve([
			...nose.map(([c, y]): Spot => [onNose(c), y]),
			...side,
			...tail.map(([c, y]): Spot => [onTail(c), y]),
		]);
	const shoulder = edge(shape.shoulder),
		skirt = edge(shape.skirt),
		crease = curve(shape.crease.line);
	const setback = curve(nose.profile),
		slope = curve(tail.profile);

	const arch = tyreRadius + shape.arch.gap;
	const axles = [0, wheelbase];
	function flare(s: number, y: number) {
		const gap = Math.min(
			...axles.map((axle) => Math.hypot(s - axle, y - tyreRadius)),
		);
		const spread = Math.max(0, gap - arch) / shape.arch.flare;
		return Math.exp(-spread * spread) * smooth(y, tyreRadius - 0.1, tyreRadius);
	}
	// How far the flank sits inside the widest line, at each height.
	function inset(s: number, y: number) {
		const { depth, lean, line } = shape.crease;
		const h = y - crease(s);
		const fade =
			smooth(s, line[0][0], line[0][0] + 0.5) *
			(1 - smooth(s, line[line.length - 1][0] - 0.4, line[line.length - 1][0]));
		const section = h < 0 ? depth * (1 - Math.exp(h / 0.085)) : h * lean;
		const tuck = clamp((shape.sill.top - y) / 0.24, 0, 1) ** 2;
		const waist = clamp((s - 0.4) / (wheelbase - 0.8), 0, 1);
		return (
			(section * fade +
				shape.sill.depth * tuck +
				shape.waist * Math.sin(Math.PI * waist)) *
			(1 - flare(s, y))
		);
	}
	const { roll } = shape;
	function rounding(s: number, y: number) {
		const rise = Math.min(roll, y - shoulder(s) + roll);
		return rise > 0 ? roll - Math.sqrt(roll * roll - rise * rise) : 0;
	}
	// The painted lower body, from the skirts up to the shoulder.
	const hull: Skin = (s, y) => {
		const p = outer.at(s);
		const x = p.x * (half - inset(s, y) - rounding(s, y));
		const at =
			p.at -
			p.front * (nose.corner - setback(y) - rounding(s, y)) +
			p.back * (tail.corner - slope(y) - rounding(s, y));
		return new T.Vector3(x, Math.min(y, shoulder(s)), place(at));
	};
	// Lower edge with two round wheel openings.
	const floor: Curve = (s) => {
		const x = Math.min(...axles.map((axle) => Math.abs(s - axle)));
		return x < arch ? tyreRadius + Math.sqrt(arch * arch - x * x) : skirt(s);
	};

	// Domes close the body between both shoulders. Their sections across the
	// car are parabolas, so the leading edge rounds off by itself.
	const bonnet: Skin = (s, u) => {
		const edgePoint = hull(s, shoulder(s));
		const x = edgePoint.x * (1 - u);
		const ridge = shape.bonnet.ridge;
		const across = (Math.abs(1 - u) - ridge.at) / 0.075;
		return new T.Vector3(
			x,
			edgePoint.y +
				shape.bonnet.crown * (edgePoint.x ** 2 - x * x) +
				ridge.height *
					Math.exp(-across * across) *
					smooth(s, outer.from + 0.5, outer.from + 1.4) *
					(1 - smooth(s, cabin.cowl - 0.6, cabin.cowl - 0.2)),
			edgePoint.z,
		);
	};

	const ledge = 0.014;
	const base = (s: number) => hull(s, shoulder(s)).x - ledge;
	const roofLine = curve(cabin.roof);
	const roofHeight = (x: number, at: number) =>
		roofLine(at) - cabin.crown * x * x;
	const upper = ring(
		cabin.cowl,
		cabin.rear,
		{ depth: cabin.bow[0], width: base(cabin.cowl), power: cabin.power[0] },
		{ depth: cabin.bow[1], width: base(cabin.rear), power: cabin.power[1] },
	);
	// Windows, pillars and roof edge. `v` runs from the waistline to the roof.
	const glasshouse: Skin = (s, v) => {
		const p = upper.at(s);
		const along = (p.at - cabin.cowl) / (cabin.rear - cabin.cowl);
		const foot =
			p.at - p.front * cabin.bow[0] + p.back * (cabin.bow[1] - ledge);
		const head =
			mix(cabin.header, cabin.tailTop, along) -
			p.front * cabin.bowTop[0] +
			p.back * cabin.bowTop[1];
		const baseX = p.x * base(p.at),
			topX = p.x * curve(cabin.rail)(p.at);
		const baseY = p.front
			? shoulder(cabin.cowl) +
				shape.bonnet.crown * (base(cabin.cowl) ** 2 - baseX ** 2)
			: p.back
				? shoulder(cabin.rear) +
					cabin.sag * (base(cabin.rear) ** 2 - baseX ** 2)
				: shoulder(p.at);
		// The last few centimetres curl over into the roof.
		const lean = mix(v, v ** 7, cabin.curl);
		const fall = mix(v, v ** 5, 0.12);
		const swell = cabin.swell * Math.sin(Math.PI * clamp(v, 0, 1));
		return new T.Vector3(
			mix(baseX, topX, lean) + swell * p.x * (1 - p.front) * (1 - p.back),
			mix(baseY, roofHeight(topX, head), v),
			place(mix(foot, head, fall) - swell * p.front + 0.6 * swell * p.back),
		);
	};
	const roof: Skin = (s, u) => {
		const edgePoint = glasshouse(s, 1);
		const x = edgePoint.x * (1 - u);
		return new T.Vector3(
			x,
			edgePoint.y + cabin.crown * (edgePoint.x ** 2 - x * x),
			edgePoint.z,
		);
	};
	// Find the panel coordinates of a point traced from the side view.
	function onGlass([at, y]: Spot): Spot {
		let v = 0.5,
			s = at;
		for (let i = 0; i < 12; i++) {
			const fall = mix(v, v ** 5, 0.12);
			const start = mix(cabin.cowl, cabin.header, fall),
				end = mix(cabin.rear, cabin.tailTop, fall);
			s = mix(cabin.cowl, cabin.rear, (at - start) / (end - start));
			const low = shoulder(s),
				high = glasshouse(s, 1).y;
			v = clamp((y - low) / (high - low), 0, 1);
		}
		return [s, v];
	}

	return {
		type: d.car ?? "estate",
		spec,
		shape,
		half,
		bumper,
		rear,
		place,
		outer,
		upper,
		onNose,
		onTail,
		onGlass,
		shoulder,
		skirt,
		crease,
		floor,
		arch,
		hull,
		bonnet,
		glasshouse,
		roof,
		roofHeight,
		lifted,
	};
}
