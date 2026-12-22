import * as T from "three";
import { carBody } from "./car-body.ts";
import { cars } from "./cars.ts";
import { finish, finishes, glass } from "./finishes.ts";
import {
	curve,
	domed,
	grid,
	inside,
	lifted,
	mix,
	moulded,
	type Skin,
	type Spot,
	sheet,
	spread,
	sweep,
} from "./panels.ts";
import { box, cylinder, group, mesh, rod, vec } from "./shapes.ts";
import { pair, slab, type Trailer } from "./trailer-chassis.ts";
import { carWheels, fixedWheels } from "./wheels.ts";

// What the new trailers carry. Everything here is still and joins the
// trailer's own mesh.

// A flat strap from point to point.
export function strap(g: T.Object3D, points: T.Vector3[]) {
	points.slice(1).forEach((b, i) => {
		const a = points[i];
		const band = mesh(
			g,
			new T.BoxGeometry(0.004, 0.034, a.distanceTo(b)),
			finishes.strap,
			0,
			0,
			0,
		);
		band.position.copy(a).lerp(b, 0.5);
		band.quaternion.setFromUnitVectors(
			vec(0, 0, 1),
			b.clone().sub(a).normalize(),
		);
	});
}

// ---------------------------------------------------------------- Boat ----

const beam = curve([
	[0, 0.03],
	[0.07, 0.33],
	[0.2, 0.65],
	[0.4, 0.87],
	[0.68, 0.95],
	[1, 0.9],
]);
const chine = curve([
	[0, 0.012],
	[0.1, 0.18],
	[0.3, 0.5],
	[0.5, 0.66],
	[1, 0.7],
]);
const keelLine = curve([
	[0, 1.02],
	[0.05, 0.89],
	[0.14, 0.76],
	[0.32, 0.665],
	[0.6, 0.63],
	[1, 0.62],
]);
const gunwale = curve([
	[0, 1.37],
	[0.3, 1.29],
	[0.7, 1.22],
	[1, 1.19],
]);

export function boat(
	g: T.Object3D,
	bow: number,
	stern: number,
	end: number,
	top: number,
) {
	const share = (z: number) => (z - bow) / (stern - bow);
	const at = (t: number) => mix(bow, stern, t);
	const turnOfBilge = 0.4;
	// From the keel over the chine to the gunwale.
	const hull: Skin = (z, v) => {
		const t = share(z);
		const low = keelLine(t),
			knee = low + 0.34 * chine(t);
		if (v < turnOfBilge) {
			const k = v / turnOfBilge;
			return vec(chine(t) * k, mix(low, knee, k), z);
		}
		const k = (v - turnOfBilge) / (1 - turnOfBilge);
		return vec(mix(chine(t), beam(t), k ** 0.75), mix(knee, gunwale(t), k), z);
	};
	const deck: Skin = (z, u) => {
		const t = share(z);
		const x = beam(t) * (1 - u);
		return vec(x, gunwale(t) + 0.07 * (beam(t) ** 2 - x * x), z);
	};
	const level = (v: number) => () => v;
	const rows = [0.2, turnOfBilge - 0.004, turnOfBilge + 0.004, 0.55, 0.75];
	const columns = [
		0, 0.02, 0.05, 0.1, 0.16, 0.24, 0.34, 0.46, 0.6, 0.76, 0.9, 1,
	].map(at);
	const { gelcoat, navy, plastic, satin } = finishes;
	pair(
		g,
		gelcoat,
		sheet(hull, {
			columns,
			low: level(0),
			high: level(1),
			rows: rows.map(level),
		}),
	);
	pair(
		g,
		navy,
		sheet(lifted(hull, 0.004), {
			columns,
			low: level(0.74),
			high: level(0.9),
		}),
	);
	pair(
		g,
		plastic,
		sweep(
			hull,
			columns.map((z): Spot => [z, 0.94]),
			domed(0.05, 0.022),
		),
	);
	const levels = [0, ...rows, 1];
	const aft = [-1, 1].flatMap((s) =>
		(s < 0 ? levels.toReversed() : levels).map((v) => {
			const p = hull(stern, v);
			return new T.Vector2(s * p.x, p.y);
		}),
	);
	// The transom reaches up to the cambered deck.
	for (const k of spread(1, -1, 8).slice(1, -1))
		aft.push(new T.Vector2(k * beam(1), deck(stern, 1 - Math.abs(k)).y));
	mesh(g, new T.ShapeGeometry(new T.Shape(aft)), gelcoat, 0, 0, stern);
	// A steel band protects the stem.
	const stem = levels.map((v) => {
		const p = hull(bow, v);
		return [p, vec(-p.x, p.y, p.z)];
	});
	mesh(g, grid(stem), satin, 0, 0, 0);

	// Foredeck and side decks around an open cockpit
	const from = at(0.4),
		to = at(0.93),
		side = 0.2,
		floor = 0.9;
	pair(
		g,
		gelcoat,
		sheet(deck, {
			columns: [...columns, from - 1e-3, from, to, to + 1e-3],
			low: level(0),
			high: (z) => (z >= from && z <= to ? side : 1),
			rows: [level(0.5)],
		}),
	);
	const rim: Spot[] = [
		[from, 1],
		[from, side],
		...spread(from, to, 5)
			.slice(1, -1)
			.map((z): Spot => [z, side]),
		[to, side],
		[to, 1],
	];
	const edge = rim.map(([z, u]) => deck(z, u));
	// The walls lean inwards, because the hull narrows towards the keel.
	pair(g, gelcoat, grid([edge.map((p) => vec(0.8 * p.x, floor, p.z)), edge]));
	const middle = (from + to) / 2;
	box(g, finishes.ply, 0, floor, middle, 1.18, 0.02, to - from);
	for (const s of [-1, 1]) {
		const z = from + 0.75;
		slab(g, gelcoat, s * 0.34, floor + 0.13, z, 0.4, 0.24, 0.42, 0.03);
		slab(g, navy, s * 0.34, floor + 0.28, z, 0.42, 0.08, 0.44, 0.03);
		slab(
			g,
			navy,
			s * 0.34,
			floor + 0.48,
			z + 0.2,
			0.42,
			0.36,
			0.09,
			0.035,
		).rotation.x = 0.16;
	}
	slab(g, navy, 0, floor + 0.2, to - 0.2, 1.24, 0.12, 0.38, 0.03);
	slab(g, gelcoat, 0, floor + 0.23, from + 0.14, 1.16, 0.42, 0.26, 0.03);
	const wheel = mesh(
		g,
		new T.TorusGeometry(0.15, 0.013, 5, 16),
		plastic,
		0.34,
		floor + 0.4,
		from + 0.33,
	);
	wheel.rotation.x = -0.6;

	// Wrap-around windscreen in an aluminium frame
	const foot = (
		[
			[0, -0.2],
			[0.42, -0.12],
			[0.66, 0.1],
			[0.72, 0.5],
		] as const
	).map(([x, dz]) => {
		const z = from + dz;
		return vec(x, deck(z, 1 - x / beam(share(z))).y - 0.005, z);
	});
	const head = foot.map((p, i) =>
		vec(p.x * 0.94, gunwale(0.4) + 0.42 - 0.05 * i, p.z + 0.2 - 0.05 * i),
	);
	const screen = grid([[...foot].reverse(), [...head].reverse()]);
	pair(g, glass.screen, screen);
	pair(g, glass.clear, inside(screen));
	for (const s of [-1, 1]) {
		const mirror = (p: T.Vector3) => vec(s * p.x, p.y, p.z);
		foot.forEach((p, i) => {
			if (i) rod(g, satin, mirror(head[i - 1]), mirror(head[i]), 0.011, 6);
			rod(g, satin, mirror(p), mirror(head[i]), 0.009, 5);
		});
		// Bow rail
		const rail = [0.06, 0.16, 0.27, 0.37].map((t, i) =>
			vec(s * (beam(t) - 0.09), gunwale(t) + (i < 3 ? 0.2 : 0.03), at(t)),
		);
		rail.slice(1).forEach((p, i) => {
			rod(g, satin, rail[i], p, 0.012, 6);
		});
		for (const p of rail.slice(0, 3))
			rod(g, satin, vec(p.x, p.y - 0.17, p.z + 0.02), p, 0.009, 5);
		// Ski arch
		const base = vec(s * (beam(0.72) - 0.08), gunwale(0.72), at(0.72));
		const knee = vec(s * 0.72, top - 0.13, at(0.78));
		const shoulder = vec(s * 0.6, top - 0.022, at(0.79));
		rod(g, satin, base, knee, 0.022, 8);
		rod(g, satin, knee, shoulder, 0.022, 8);
		rod(g, satin, shoulder, vec(0, top - 0.022, at(0.79)), 0.022, 8);
	}
	rod(
		g,
		satin,
		vec(-0.1, gunwale(0.06) + 0.2, at(0.06)),
		vec(0.1, gunwale(0.06) + 0.2, at(0.06)),
		0.012,
		6,
	);
	outboard(g, stern, end);
	return {
		keel: (z: number) => keelLine(share(z)),
		edge: (z: number) => hull(z, 0.97),
	};
}

// The motor is tilted for the road, with a cover over its propeller.
function outboard(g: T.Object3D, stern: number, end: number) {
	const motor = group(g, 0, 1.2, stern + 0.06);
	const { charcoal, silver, plastic, strap: orange } = finishes;
	slab(motor, plastic, 0, -0.06, 0, 0.2, 0.32, 0.16, 0.02);
	const long = end - stern - 0.09;
	const cowl: Spot[] = [
		[0.02, 0.06],
		[0, 0.24],
		[0.06, 0.36],
		[0.2, 0.42],
		[0.36, 0.4],
		[long * 0.92, 0.28],
		[long * 0.94, 0.12],
		[long * 0.8, 0.05],
		[0.02, 0.06],
	];
	mesh(motor, moulded(cowl, 0.3, 0.06, 3), charcoal, 0, 0, 0);
	slab(motor, silver, 0, 0.13, long * 0.45, 0.306, 0.02, long * 0.6, 0.003);
	const leg = group(motor, 0, 0.05, 0.17);
	leg.rotation.x = -0.26;
	slab(leg, charcoal, 0, -0.3, 0, 0.09, 0.56, 0.17, 0.03);
	slab(leg, charcoal, 0, -0.42, 0.05, 0.16, 0.014, 0.3, 0.004);
	slab(leg, charcoal, 0, -0.56, 0.01, 0.08, 0.09, 0.28, 0.035);
	cylinder(leg, orange, 0, -0.56, 0.14, 0.12, 0.07, 14).rotation.x =
		Math.PI / 2;
}

// ----------------------------------------------------------- Excavator ----

// A mini excavator, folded for transport. `base` is the deck and `top` the
// height of its canopy.
export function excavator(
	parent: T.Object3D,
	base: number,
	top: number,
	z: number,
) {
	const g = group(parent, 0, base, z);
	const { yellow, charcoal, iron, plastic, satin } = finishes;
	const tall = top - base;
	for (const s of [-1, 1]) crawler(g, s * 0.39);
	slab(g, iron, 0, 0.24, 0, 0.62, 0.14, 0.62, 0.03);
	cylinder(g, iron, 0, 0.36, 0, 0.26, 0.12, 18);
	// Dozer blade
	slab(g, yellow, 0, 0.17, 0.9, 0.98, 0.28, 0.035, 0.01);
	for (const s of [-1, 1])
		slab(g, iron, s * 0.2, 0.2, 0.72, 0.06, 0.08, 0.4, 0.012);

	// Turntable with counterweight, engine cover and driver's seat
	const house: Spot[] = [
		[-0.42, 0.42],
		[-0.44, 0.56],
		[-0.36, 0.64],
		[0.02, 0.66],
		[0.06, 0.84],
		[0.14, 0.92],
		[0.42, 0.9],
		[0.54, 0.76],
		[0.57, 0.42],
	];
	mesh(g, moulded(house, 0.94, 0.06, 3), yellow, 0, 0, 0);
	slab(g, charcoal, 0, 0.45, 0.07, 0.955, 0.07, 1.0, 0.014);
	for (let i = 0; i < 4; i++)
		box(g, plastic, 0, 0.6 + i * 0.045, 0.572 - i * 0.004, 0.5, 0.016, 0.01);
	slab(g, plastic, 0, 0.75, -0.13, 0.42, 0.1, 0.4, 0.035);
	slab(g, plastic, 0, 1, 0.07, 0.4, 0.44, 0.1, 0.04).rotation.x = 0.12;
	for (const s of [-1, 1]) {
		slab(g, charcoal, s * 0.32, 0.8, -0.2, 0.09, 0.14, 0.34, 0.02);
		rod(
			g,
			plastic,
			vec(s * 0.32, 0.86, -0.3),
			vec(s * 0.31, 1.03, -0.33),
			0.012,
			6,
		);
		// Four posts and a roof protect the driver.
		rod(
			g,
			charcoal,
			vec(s * 0.41, 0.88, 0.33),
			vec(s * 0.4, tall - 0.04, 0.26),
			0.026,
			8,
		);
		rod(
			g,
			charcoal,
			vec(s * 0.42, 0.6, -0.36),
			vec(s * 0.4, tall - 0.04, -0.42),
			0.022,
			8,
		);
	}
	slab(g, yellow, 0, tall - 0.03, -0.09, 0.96, 0.06, 0.94, 0.024);

	// Boom, arm and bucket curl over the front.
	const reach = tall * 0.68;
	const link = (a: Spot, b: Spot, wide: number, high: number) => {
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const beam = slab(
			g,
			yellow,
			0,
			(a[1] + b[1]) / 2,
			(a[0] + b[0]) / 2,
			wide,
			high,
			length + high * 0.5,
			0.018,
		);
		beam.rotation.x = -Math.atan2(b[1] - a[1], b[0] - a[0]);
	};
	const pivot: Spot = [-0.52, 0.55],
		elbow: Spot = [-0.86, reach],
		tip: Spot = [-1.42, reach + 0.04],
		wrist: Spot = [-1.3, 0.38];
	slab(g, iron, 0, 0.53, -0.5, 0.2, 0.26, 0.18, 0.03);
	link(pivot, elbow, 0.12, 0.17);
	link(elbow, tip, 0.12, 0.15);
	link(tip, wrist, 0.1, 0.12);
	const ram = (a: Spot, b: Spot) => {
		const from = vec(0, a[1], a[0]),
			to = vec(0, b[1], b[0]);
		const half = from.clone().lerp(to, 0.55);
		rod(g, iron, from, half, 0.032, 8);
		rod(g, satin, half, to, 0.018, 8);
	};
	ram([-0.62, 0.45], [-1, reach - 0.12]);
	ram([-0.78, reach * 0.94], [-1.38, reach + 0.13]);
	slab(g, iron, 0, reach * 0.93, -0.75, 0.05, 0.12, 0.1, 0.012);
	slab(g, iron, 0, reach + 0.09, -1.39, 0.05, 0.13, 0.1, 0.012);
	ram([-1.5, reach - 0.1], [-1.42, 0.5]);
	const bucket: Spot[] = [
		[-1.36, 0.4],
		[-1.5, 0.3],
		[-1.5, 0.12],
		[-1.36, 0.02],
		[-1.14, 0.03],
	];
	const shell = [-0.19, 0.19].map((x) =>
		bucket.map(([dz, y]) => vec(x, y, dz)),
	);
	const plate = grid([shell[1], shell[0]]);
	mesh(g, plate, iron, 0, 0, 0);
	mesh(g, inside(plate), iron, 0, 0, 0);
	const cheek = new T.ShapeGeometry(
		new T.Shape(bucket.map(([dz, y]) => new T.Vector2(dz, y))),
	).rotateY(-Math.PI / 2);
	for (const x of [-0.19, 0.19]) {
		mesh(g, cheek, iron, x, 0, 0);
		mesh(g, inside(cheek), iron, x, 0, 0);
	}
	for (let i = -1; i <= 1; i++)
		slab(g, satin, i * 0.14, 0.03, -1.1, 0.04, 0.02, 0.09, 0.005);

	for (const s of [-1, 1])
		for (const end of [-1, 1])
			strap(g, [vec(s * 0.47, 0.3, end * 0.4), vec(s * 0.8, 0.0, end * 0.86)]);
}

function crawler(g: T.Object3D, x: number) {
	const { iron, rubber, plastic } = finishes;
	const half = 0.5,
		radius = 0.18,
		wide = 0.23;
	const loop = [
		...spread(-Math.PI / 2, Math.PI / 2, 7).map(
			(a): Spot => [half + radius * Math.cos(a), radius + radius * Math.sin(a)],
		),
		...spread(Math.PI / 2, 1.5 * Math.PI, 7).map(
			(a): Spot => [
				-half + radius * Math.cos(a),
				radius + radius * Math.sin(a),
			],
		),
	];
	const closed = [...loop, loop[0]];
	const edge = (dx: number) => closed.map(([z, y]) => vec(x + dx, y, z));
	mesh(g, grid([edge(wide / 2), edge(-wide / 2)]), rubber, 0, 0, 0);
	const sideFace = new T.ShapeGeometry(
		new T.Shape(loop.map(([z, y]) => new T.Vector2(-z, y))),
	).rotateY(Math.PI / 2);
	for (const s of [-1, 1]) {
		const face = mesh(g, sideFace, rubber, x + (s * wide) / 2, 0, 0);
		if (s < 0) face.rotation.y = Math.PI;
		slab(
			g,
			iron,
			x + s * (wide / 2 + 0.002),
			radius,
			0,
			0.02,
			0.16,
			2 * half,
			0.006,
		);
		for (const z of [-half, half])
			cylinder(
				g,
				iron,
				x + s * (wide / 2 + 0.004),
				radius,
				z,
				0.125,
				0.02,
				14,
			).rotation.z = Math.PI / 2;
	}
	// Lugs around the belt
	const total = 22;
	const length = 4 * half + 2 * Math.PI * radius;
	for (let i = 0; i < total; i++) {
		let s = (i / total) * length;
		let p: [z: number, y: number, turn: number];
		if (s < 2 * half) p = [-half + s, 0, 0];
		else if (s < 2 * half + Math.PI * radius) {
			const a = (s - 2 * half) / radius;
			p = [half + radius * Math.sin(a), radius - radius * Math.cos(a), -a];
		} else if (s < 4 * half + Math.PI * radius) {
			s -= 2 * half + Math.PI * radius;
			p = [half - s, 2 * radius, 0];
		} else {
			const a = (s - 4 * half - Math.PI * radius) / radius;
			p = [-half - radius * Math.sin(a), radius + radius * Math.cos(a), -a];
		}
		box(g, plastic, x, p[1], p[0], wide - 0.01, 0.026, 0.05).rotation.x = p[2];
	}
}

// ----------------------------------------------------------------- Car ----

const cargoPaint = finish("#1f5a68", 0.24, 0.4);

// A compact car stands on the deck. It is made to fit the trailer's own
// length and height, which the learner can change.
export function loadedCar({ g, back, length, width, deck, height }: Trailer) {
	const spec = cars.hatch;
	const { wheelbase, overhang, nose, tail, tyreRadius } = spec;
	const long = nose + wheelbase + overhang - tail;
	const fit = Math.min(1, (length - 0.18) / long);
	const base = deck + 0.011;
	const car = group(g, 0, base, back - 0.13 - fit * (overhang - tail));
	car.scale.set(
		Math.min(1, (width / 2 + 0.04) / spec.mirror.reach),
		(height - base) / spec.height,
		fit,
	);
	const d = {
		car: "hatch",
		wheelbase,
		overhang,
		drawbar: 0,
		width: 0,
	} as const;
	carBody(car, car, d, cargoPaint, {}, "light");
	const wheels = carWheels(d, "light");
	fixedWheels(car, wheels);
	for (const [x, z] of wheels.places) {
		// Lashed over the tyre, front and back
		const over = x + Math.sign(x) * 0.05;
		strap(car, [
			vec(over, 0.02, z - 0.42),
			vec(over, tyreRadius + 0.18, z - 0.27),
			vec(over, 2 * tyreRadius + 0.004, z),
			vec(over, tyreRadius + 0.18, z + 0.27),
			vec(over, 0.02, z + 0.42),
		]);
		slab(car, finishes.yellow, x, 0.05, z + 0.3, 0.2, 0.1, 0.13, 0.02);
	}
}
