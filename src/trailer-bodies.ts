import * as T from "three";
import { finishes } from "./finishes.ts";
import { extruded, grid, mix, moulded, type Spot, spread } from "./panels.ts";
import type { TrailerType } from "./rig.ts";
import {
	box,
	canvasTexture,
	cylinder,
	group,
	keepShared,
	mesh,
	panel,
	rod,
	vec,
} from "./shapes.ts";
import { boat, excavator, loadedCar, strap } from "./trailer-cargo.ts";
import {
	type Frame,
	lashing,
	pair,
	shine,
	slab,
	type Trailer,
} from "./trailer-chassis.ts";

const floor = 0.6;
const frames: Partial<Record<TrailerType, Partial<Frame>>> = {
	box: { wall: 0.018 },
	// Low loaders carry their deck between the wheels.
	boat: { deck: 0.5, open: true },
	flatbed: { deck: 0.5, open: true },
	transporter: { deck: 0.52, open: true },
};
export const frameOf = (type: TrailerType): Frame => ({
	deck: floor,
	open: false,
	wall: 0.048,
	...frames[type],
});

const bodies: Record<TrailerType, (t: Trailer) => void> = {
	box: closedBox,
	utility: (t) => dropSides(t, t.height),
	covered: (t) => {
		dropSides(t, 0.99);
		tarpaulin(t, 0.99);
	},
	caravan,
	horse,
	boat: boatCradle,
	flatbed,
	transporter,
};
export const trailerBodywork = (t: Trailer) =>
	bodies[t.d.trailerType ?? "box"](t);

// Position lamps at the front corners, and clearance lamps on tall bodies.
function marker(t: Trailer, x: number, y: number, z: number, back = false) {
	const out = back ? 1 : -1;
	slab(t.g, finishes.plastic, x, y, z, 0.092, 0.07, 0.04, 0.01);
	const lens = back ? finishes.redLens : finishes.clearLens;
	box(t.g, lens, x, y, z + out * 0.02, 0.074, 0.05, 0.01);
	const lamp = back ? t.lamps.tail : t.lamps.position;
	shine(t.g, lamp, x, y, z + out * 0.0275, 0.066, 0.042, !back);
}
const corners = [-1, 1];

// The stripes and the name lie on a sheet in the colour of the wall. On a clear
// one, the thin letters would fray from a few metres away.
let livery: T.MeshStandardMaterial | undefined;
function schoolLivery() {
	if (livery) return livery;
	const { color, roughness } = finishes.gelcoat;
	const map = canvasTexture(1536, 704, (c) => {
		c.fillStyle = `#${color.getHexString()}`;
		c.fillRect(0, 0, 1536, 704);
		const stripe = (color: string, y: number, h: number) => {
			c.fillStyle = color;
			c.beginPath();
			c.moveTo(0, y);
			c.lineTo(946, y);
			c.lineTo(1030, y - 57);
			c.lineTo(1536, y - 57);
			c.lineTo(1536, y + h - 57);
			c.lineTo(1040, y + h - 57);
			c.lineTo(956, y + h);
			c.lineTo(0, y + h);
			c.fill();
		};
		stripe("#22374a", 524, 69);
		stripe("#eda634", 603, 13);
		c.fillStyle = "#31465a";
		c.font = "italic 800 59px Arial";
		c.fillText("RANGIERPLATZ", 94, 179);
		c.fillStyle = "#cc8321";
		c.fillRect(96, 198, 103, 7);
		c.fillStyle = "#687883";
		c.font = "600 28px Arial";
		c.fillText("FAHRSCHULE", 95, 248);
	});
	livery = keepShared(new T.MeshStandardMaterial({ map, roughness }), map);
	return livery;
}

// Sandwich panels held by aluminium edges, with two doors at the back.
function closedBox(t: Trailer) {
	const { g, front, back, length, middle, width, height } = t;
	const tall = height - floor;
	const { aluminium } = finishes;
	slab(
		g,
		finishes.gelcoat,
		0,
		floor + tall / 2,
		middle - 0.03,
		width - 0.012,
		tall - 0.03,
		length - 0.12,
		0.01,
	);
	const half = width / 2;
	for (const z of [front + 0.045, back - 0.075]) {
		for (const y of [floor + 0.03, height - 0.042])
			slab(g, aluminium, 0, y, z, width - 0.03, 0.07, 0.066, 0.014);
		for (const s of corners) {
			slab(
				g,
				aluminium,
				s * (half - 0.026),
				floor + tall / 2,
				z,
				0.06,
				tall - 0.05,
				0.07,
				0.016,
			);
			for (const y of [floor + 0.03, height - 0.04])
				slab(
					g,
					finishes.plastic,
					s * (half - 0.032),
					y,
					z,
					0.076,
					0.08,
					0.084,
					0.018,
				);
		}
	}
	for (const s of corners) {
		for (const y of [floor + 0.035, height - 0.045])
			slab(
				g,
				aluminium,
				s * (half - 0.014),
				y,
				middle - 0.015,
				0.036,
				0.085,
				length - 0.16,
				0.008,
			);
		const side = panel(
			g,
			schoolLivery(),
			s * (half - 0.0045),
			floor + tall * 0.51,
			middle - 0.02,
			length - 0.22,
			tall - 0.18,
		);
		side.rotation.y = (s * Math.PI) / 2;
		marker(t, s * (half - 0.07), 0.7, front + 0.01);
		marker(t, s * (half - 0.09), height - 0.14, front + 0.012);
		marker(t, s * (half - 0.09), height - 0.13, back - 0.05, true);
	}
	// A steel sheet takes the stones thrown up by the car.
	slab(
		g,
		finishes.plate,
		0,
		floor + 0.24,
		front + 0.028,
		width - 0.1,
		0.36,
		0.014,
		0.004,
	);
	boxDoors(t, floor + 0.09, height - 0.09);
}

function boxDoors({ g, back, width }: Trailer, low: number, high: number) {
	const door = group(g, 0, 0, back - 0.046);
	const middle = (low + high) / 2,
		tall = high - low,
		leaf = width / 2 - 0.075;
	box(door, finishes.rubber, 0, middle, -0.014, width - 0.12, tall, 0.016);
	for (const s of corners) {
		slab(
			door,
			finishes.gelcoat,
			s * (leaf / 2 + 0.008),
			middle,
			0,
			leaf - 0.012,
			tall - 0.02,
			0.024,
			0.006,
		);
		// Lock rod with its cams, brackets and handle.
		const rail = s * 0.15;
		cylinder(door, finishes.satin, rail, middle, 0.034, 0.012, tall + 0.03, 8);
		for (const y of [low + 0.02, high - 0.02])
			slab(door, finishes.zinc, rail, y, 0.03, 0.085, 0.05, 0.036, 0.008);
		for (const y of [mix(low, high, 0.3), mix(low, high, 0.68)])
			slab(door, finishes.zinc, rail, y, 0.024, 0.07, 0.045, 0.028, 0.006);
		slab(
			door,
			finishes.satin,
			s * 0.23,
			mix(low, high, 0.37),
			0.036,
			0.2,
			0.026,
			0.014,
			0.004,
		);
		slab(
			door,
			finishes.plastic,
			s * 0.31,
			mix(low, high, 0.37),
			0.026,
			0.05,
			0.075,
			0.03,
			0.008,
		);
		for (const share of [0.1, 0.5, 0.9]) {
			const y = mix(low, high, share);
			slab(
				door,
				finishes.aluminium,
				s * (leaf - 0.07),
				y,
				0.018,
				0.17,
				0.045,
				0.01,
				0.003,
			);
			cylinder(
				door,
				finishes.satin,
				s * (leaf + 0.016),
				y,
				0.02,
				0.014,
				0.09,
				8,
			);
		}
	}
}

// Folded steel sides around a plywood floor, with catches at the corners.
function dropSides(t: Trailer, height: number) {
	const { g, front, back, length, middle, width } = t;
	const { zinc } = finishes;
	const low = 0.625,
		tall = height - low;
	box(g, finishes.ply, 0, 0.64, middle, width - 0.04, 0.026, length - 0.11);
	// One folded sheet with two pressed grooves, seen along its length.
	const fold = (out: number): Spot[] => [
		[out, height],
		...[0.3, 0.62].flatMap((share): Spot[] => {
			const y = height - share * tall;
			return [
				[out, y + 0.035],
				[out - 0.012, y + 0.02],
				[out - 0.012, y - 0.02],
				[out, y - 0.035],
			];
		}),
		[out, low],
		[out - 0.026, low],
		[out - 0.026, height],
	];
	const half = width / 2;
	pair(g, zinc, extruded(fold(half), front + 0.075, back - 0.09, true));
	const across = extruded(fold(0), -half + 0.05, half - 0.05, true);
	mesh(g, across, zinc, 0, 0, front + 0.03).rotation.y = Math.PI / 2;
	mesh(g, across, zinc, 0, 0, back - 0.05).rotation.y = -Math.PI / 2;
	for (const s of corners) {
		for (const z of [front + 0.05, back - 0.07]) {
			slab(
				g,
				zinc,
				s * (half - 0.022),
				low + tall / 2 - 0.01,
				z,
				0.052,
				tall + 0.02,
				0.056,
				0.008,
			);
			slab(
				g,
				finishes.plastic,
				s * (half - 0.022),
				height - 0.008,
				z,
				0.058,
				0.016,
				0.062,
				0.005,
			);
			// Over-centre catch
			slab(
				g,
				finishes.satin,
				s * (half + 0.012),
				height - 0.12,
				z,
				0.014,
				0.1,
				0.03,
				0.004,
			);
			box(
				g,
				finishes.plastic,
				s * (half + 0.008),
				height - 0.07,
				z,
				0.018,
				0.03,
				0.044,
			);
		}
		for (const share of [0.2, 0.5, 0.8]) {
			const z = mix(front, back, share);
			slab(g, zinc, s * (half + 0.006), low + 0.01, z, 0.014, 0.1, 0.07, 0.003);
			lashing(g, s * (half - 0.004), 0.545, z);
		}
		marker(t, s * (half - 0.1), 0.69, front - 0.004);
	}
}

// A tarpaulin on bows. The vinyl sags between them and is laced to the sides.
function tarpaulin(t: Trailer, rail: number) {
	const { g, front, back, width, height } = t;
	const from = front + 0.03,
		to = back - 0.055,
		length = to - from;
	const half = width / 2 + 0.008,
		low = rail - 0.11,
		eaves = height - 0.13;
	const bows = 4;
	const slice = (share: number) => {
		const sag = Math.sin(share * bows * Math.PI) ** 2;
		const z = from + share * length;
		const ripple = 0.004 * Math.sin(share * 71);
		return [
			vec(half, low, z),
			vec(half - 0.012 * sag - ripple, mix(low, eaves, 0.33), z),
			vec(half - 0.016 * sag + ripple, mix(low, eaves, 0.7), z),
			vec(half - 0.006 * sag, eaves - 0.03, z),
			vec(half - 0.05, eaves + 0.022 - 0.01 * sag, z),
			vec(half * 0.5, mix(eaves, height, 0.62) - 0.022 * sag, z),
			vec(0, height - 0.018 * sag, z),
		];
	};
	pair(g, finishes.canvas, grid(spread(0, 1, 26).map(slice)));
	const gable = new T.Shape(
		[
			[-half, low],
			[half, low],
			[half, eaves - 0.03],
			[half - 0.05, eaves + 0.022],
			[0, height],
			[-half + 0.05, eaves + 0.022],
			[-half, eaves - 0.03],
		].map(([x, y]) => new T.Vector2(x, y)),
	);
	const end = new T.ShapeGeometry(gable);
	mesh(g, end, finishes.canvas, 0, 0, to);
	mesh(g, end, finishes.canvas, 0, 0, from).rotation.y = Math.PI;
	const middle = (from + to) / 2;
	for (const s of corners) {
		// Welded hem, window seam and buckled rear corner.
		box(g, finishes.seam, s * half, low + 0.03, middle, 0.012, 0.06, length);
		for (const i of spread(0, 1, bows))
			box(
				g,
				finishes.seam,
				s * half,
				(low + eaves) / 2,
				from + i * length,
				0.012,
				eaves - low,
				0.04,
			);
		box(
			g,
			finishes.seam,
			s * (half - 0.12),
			(low + eaves) / 2,
			to + 0.003,
			0.05,
			eaves - low,
			0.008,
		);
		const n = 9;
		for (let i = 0; i < n; i++) {
			const z = from + ((i + 0.5) * length) / n;
			const eyelet = vec(s * (half + 0.008), low + 0.03, z);
			mesh(
				g,
				new T.CircleGeometry(0.016, 8),
				finishes.satin,
				eyelet.x,
				eyelet.y,
				z,
			).rotation.y = (s * Math.PI) / 2;
			for (const lean of [-1, 1])
				rod(
					g,
					finishes.rubber,
					eyelet,
					vec(eyelet.x, 0.735, z + (lean * length) / n / 2),
					0.005,
					4,
				);
			box(g, finishes.zinc, s * (half + 0.002), 0.733, z, 0.016, 0.016, 0.05);
		}
		marker(t, s * (half - 0.1), height - 0.24, from - 0.012);
		marker(t, s * (half - 0.05), height - 0.24, to + 0.012, true);
	}
}

const smoothLine = (points: Spot[], n: number): Spot[] =>
	new T.SplineCurve(points.map(([z, y]) => new T.Vector2(z, y)))
		.getSpacedPoints(n)
		.map((p) => [p.x, p.y]);

// An acrylic window standing proud of the wall, on the side given by `s`.
function sideWindow(
	g: T.Object3D,
	s: number,
	x: number,
	y: number,
	z: number,
	long: number,
	high: number,
) {
	slab(g, finishes.plastic, s * x, y, z, 0.02, high, long, 0.008);
	slab(
		g,
		finishes.acrylic,
		s * (x + 0.009),
		y,
		z,
		0.022,
		high - 0.045,
		long - 0.045,
		0.01,
	);
}

function caravan(t: Trailer) {
	const { g, front, back, length, middle, width, height } = t;
	const top = height - 0.075,
		tall = top - floor;
	const at = (share: number) => floor + share * tall;
	const half = width / 2;
	const profile = smoothLine(
		[
			[front + 0.06, floor],
			[front + 0.035, at(0.2)],
			[front + 0.06, at(0.37)],
			[front + 0.25, at(0.7)],
			[front + 0.44, at(0.9)],
			[front + 0.74, at(0.985)],
			[front + 1.15, top],
			[middle + 0.3, top],
			[back - 0.6, at(0.995)],
			[back - 0.27, at(0.965)],
			[back - 0.13, at(0.87)],
			[back - 0.09, at(0.7)],
			[back - 0.075, floor],
		],
		44,
	);
	mesh(g, moulded(profile, width, 0.055), finishes.gelcoat, 0, 0, 0);
	slab(
		g,
		finishes.aluminium,
		0,
		floor + 0.02,
		middle,
		width + 0.006,
		0.05,
		length - 0.2,
		0.01,
	);
	for (const s of corners) {
		const x = half;
		// Two-tone graphics, then windows on both sides of the kitchen.
		box(g, finishes.navy, s * x, at(0.26), middle, 0.006, 0.1, length - 0.24);
		box(
			g,
			finishes.yellow,
			s * x,
			at(0.225),
			middle,
			0.006,
			0.014,
			length - 0.24,
		);
		slab(
			g,
			finishes.aluminium,
			s * x,
			top - 0.09,
			middle + 0.25,
			0.02,
			0.022,
			length - 1.3,
			0.005,
		);
		sideWindow(
			g,
			s,
			x,
			at(0.6),
			middle + 0.86 * (length / 3.9),
			length * 0.25,
			tall * 0.27,
		);
		if (s > 0) {
			const z = middle - 0.55,
				wide = 0.62,
				door = tall * 0.8;
			slab(
				g,
				finishes.plastic,
				x,
				floor + 0.05 + door / 2,
				z,
				0.012,
				door,
				wide,
				0.005,
			);
			slab(
				g,
				finishes.gelcoat,
				x + 0.004,
				floor + 0.05 + door / 2,
				z,
				0.018,
				door - 0.02,
				wide - 0.02,
				0.006,
			);
			sideWindow(g, s, x + 0.008, at(0.6), z, wide * 0.6, tall * 0.25);
			slab(
				g,
				finishes.plastic,
				x + 0.018,
				at(0.36),
				z + wide * 0.36,
				0.014,
				0.1,
				0.05,
				0.004,
			);
		} else {
			sideWindow(g, s, x, at(0.6), middle - 0.5, length * 0.23, tall * 0.27);
			for (let i = 0; i < 5; i++)
				box(
					g,
					finishes.plastic,
					s * (x + 0.004),
					at(0.37) + i * 0.024,
					middle - 0.55,
					0.01,
					0.012,
					0.34,
				);
		}
		slab(
			g,
			finishes.plastic,
			s * x,
			at(0.115),
			back - 0.62,
			0.01,
			tall * 0.13 + 0.012,
			0.512,
			0.004,
		);
		slab(
			g,
			finishes.gelcoat,
			s * (x + 0.002),
			at(0.115),
			back - 0.62,
			0.012,
			tall * 0.13,
			0.5,
			0.004,
		);
		marker(t, s * (half - 0.09), 0.7, front + 0.03);
		marker(t, s * (half - 0.12), at(0.955), front + 0.56);
		marker(t, s * (half - 0.1), at(0.8), back - 0.09, true);
		cylinder(
			g,
			finishes.zinc,
			s * (half - 0.13),
			0.42,
			back - 0.2,
			0.014,
			0.3,
			6,
		);
	}
	frontWindow(g, profile, at(0.45), at(0.72), width * 0.72);
	// Gas locker below it
	slab(
		g,
		finishes.plastic,
		0,
		at(0.2),
		front + 0.034,
		width * 0.62,
		tall * 0.2,
		0.012,
		0.004,
	);
	slab(
		g,
		finishes.gelcoat,
		0,
		at(0.2),
		front + 0.029,
		width * 0.62 - 0.02,
		tall * 0.2 - 0.02,
		0.014,
		0.004,
	);
	const rear = back - 0.08;
	slab(
		g,
		finishes.plastic,
		0,
		at(0.6),
		rear - 0.008,
		width * 0.6,
		tall * 0.27,
		0.02,
		0.008,
	);
	slab(
		g,
		finishes.acrylic,
		0,
		at(0.6),
		rear + 0.001,
		width * 0.6 - 0.05,
		tall * 0.27 - 0.05,
		0.022,
		0.009,
	);
	box(g, finishes.navy, 0, at(0.26), rear + 0.002, width - 0.13, 0.1, 0.006);
	slab(
		g,
		finishes.satin,
		0,
		at(0.335),
		rear + 0.02,
		width * 0.34,
		0.022,
		0.024,
		0.006,
	);
	// Skylight
	slab(
		g,
		finishes.plastic,
		0,
		top + 0.012,
		middle + 0.12,
		0.6,
		0.04,
		0.6,
		0.012,
	);
	slab(
		g,
		finishes.gelcoat,
		0,
		height - 0.0225,
		middle + 0.12,
		0.56,
		0.045,
		0.56,
		0.018,
	);
}
// A window that follows the slope of the nose.
function frontWindow(
	g: T.Object3D,
	profile: Spot[],
	from: number,
	to: number,
	wide: number,
) {
	const [low, high] = [profileAt(profile, from), profileAt(profile, to)];
	const tall = Math.hypot(to - from, high - low);
	const nose = group(g, 0, (from + to) / 2, (low + high) / 2 - 0.004);
	nose.rotation.x = Math.atan2(high - low, to - from);
	slab(nose, finishes.plastic, 0, 0, 0, wide, tall + 0.04, 0.02, 0.008);
	slab(
		nose,
		finishes.acrylic,
		0,
		0,
		-0.01,
		wide - 0.05,
		tall - 0.01,
		0.022,
		0.009,
	);
}
// Where a front wall passes a height.
function profileAt(profile: Spot[], y: number) {
	const i = Math.max(
		1,
		profile.findIndex((p) => p[1] >= y),
	);
	const [a, b] = [profile[i - 1], profile[i]];
	return mix(a[0], b[0], (y - a[1]) / (b[1] - a[1] || 1));
}

// Two horses travel behind a rounded nose. The ramp folds up at the back.
function horse(t: Trailer) {
	const { g, front, back, length, middle, width, height } = t;
	const tall = height - floor;
	const at = (share: number) => floor + share * tall;
	const half = width / 2,
		eaves = at(0.8);
	const nose: Spot[] = [
		[front + 0.05, floor],
		[front + 0.035, at(0.25)],
		[front + 0.06, at(0.5)],
		[front + 0.17, eaves],
	];
	const wall = smoothLine(nose, 12);
	mesh(
		g,
		moulded([...wall, [back - 0.08, eaves], [back - 0.08, floor]], width, 0.05),
		finishes.silver,
		0,
		0,
		0,
	);
	const roof = smoothLine(
		[
			[front + 0.165, eaves],
			[front + 0.26, at(0.91)],
			[front + 0.52, at(0.985)],
			[front + 0.95, height - 0.004],
			[middle + 0.5, height - 0.004],
			[back - 0.4, at(0.992)],
			[back - 0.12, at(0.95)],
			[back - 0.075, eaves],
		],
		30,
	);
	mesh(g, moulded(roof, width + 0.012, 0.11), finishes.charcoal, 0, 0, 0);
	// The nose is a dark moulding too, up to the first post.
	const shield = wall.map(([z, y]): Spot => [z - 0.006, y]);
	mesh(
		g,
		moulded(
			[...shield, [front + 0.42, eaves], [front + 0.42, floor]],
			width + 0.01,
			0.055,
		),
		finishes.charcoal,
		0,
		0,
		0,
	);
	frontWindow(g, shield, at(0.5), at(0.68), width * 0.62);
	slab(
		g,
		finishes.satin,
		0,
		at(0.3),
		front + 0.024,
		width * 0.5,
		0.03,
		0.016,
		0.005,
	);
	for (const s of corners) {
		// Planked aluminium between two posts
		for (let i = 1; i < 8; i++)
			box(
				g,
				finishes.iron,
				s * half,
				at(0.09 * i),
				middle + 0.2,
				0.004,
				0.006,
				length - 0.74,
			);
		for (const z of [middle - 0.32, back - 0.1])
			slab(
				g,
				finishes.aluminium,
				s * (half - 0.004),
				at(0.4),
				z,
				0.022,
				0.8 * tall,
				0.05,
				0.005,
			);
		slab(
			g,
			finishes.aluminium,
			s * (half + 0.002),
			eaves,
			middle + 0.2,
			0.022,
			0.05,
			length - 0.62,
			0.006,
		);
		sideWindow(g, s, half, at(0.655), middle + 0.32, 0.72, tall * 0.17);
		for (const z of [-0.18, 0, 0.18])
			box(
				g,
				finishes.satin,
				s * (half + 0.022),
				at(0.655),
				middle + 0.32 + z,
				0.006,
				tall * 0.16,
				0.012,
			);
		// Groom's door
		const z = front + 0.86;
		slab(
			g,
			finishes.rubber,
			s * half,
			at(0.36),
			z,
			0.012,
			tall * 0.68,
			0.6,
			0.004,
		);
		slab(
			g,
			finishes.silver,
			s * (half + 0.003),
			at(0.36),
			z,
			0.018,
			tall * 0.68 - 0.02,
			0.58,
			0.005,
		);
		slab(
			g,
			finishes.plastic,
			s * (half + 0.014),
			at(0.34),
			z + 0.23,
			0.016,
			0.1,
			0.06,
			0.004,
		);
		for (const y of [0.12, 0.6])
			slab(
				g,
				finishes.satin,
				s * (half + 0.01),
				at(y),
				z - 0.28,
				0.016,
				0.08,
				0.05,
				0.004,
			);
		marker(t, s * (half - 0.09), 0.7, front + 0.028);
		marker(t, s * (half - 0.14), at(0.83), front + 0.17);
		marker(t, s * (half - 0.08), at(0.86), back - 0.085, true);
	}
	const ramp = tall * 0.58;
	const rear = group(g, 0, 0, back - 0.075);
	slab(
		rear,
		finishes.silver,
		0,
		floor + ramp / 2 + 0.02,
		0.006,
		width - 0.09,
		ramp,
		0.03,
		0.006,
	);
	for (const s of corners) {
		slab(
			rear,
			finishes.aluminium,
			s * (half - 0.07),
			floor + ramp / 2 + 0.02,
			0.018,
			0.05,
			ramp,
			0.024,
			0.005,
		);
		slab(
			rear,
			finishes.plastic,
			s * (half - 0.05),
			floor + ramp - 0.05,
			0.026,
			0.07,
			0.13,
			0.024,
			0.008,
		);
		cylinder(
			rear,
			finishes.satin,
			s * 0.46,
			floor + 0.03,
			0.026,
			0.018,
			0.2,
			8,
		).rotation.z = Math.PI / 2;
	}
	slab(
		rear,
		finishes.aluminium,
		0,
		floor + ramp,
		0.018,
		width - 0.1,
		0.05,
		0.026,
		0.006,
	);
	// Rolled weather curtain over the open top half
	box(
		rear,
		finishes.dark,
		0,
		(floor + ramp + eaves) / 2 + 0.03,
		0,
		width - 0.13,
		eaves - floor - ramp - 0.03,
		0.012,
	);
	cylinder(
		rear,
		finishes.seam,
		0,
		eaves - 0.03,
		0.02,
		0.045,
		width - 0.16,
		10,
	).rotation.z = Math.PI / 2;
}

// A cradle for a motor boat: keel rollers, side supports and a winch post.
function boatCradle(t: Trailer) {
	const { g, front, back, deck } = t;
	const { zinc, rubber } = finishes;
	slab(
		g,
		zinc,
		0,
		deck - 0.05,
		(front - 0.5 + back) / 2,
		0.1,
		0.1,
		back - front + 0.4,
		0.012,
	);
	const bow = front - 0.12,
		stern = back - 0.62;
	const { keel, edge } = boat(g, bow, stern, back - 0.04, t.height);
	for (const z of spread(bow + 1.05, stern - 0.12, 3)) {
		cylinder(g, rubber, 0, keel(z) - 0.045, z, 0.045, 0.16, 12).rotation.z =
			Math.PI / 2;
		slab(
			g,
			zinc,
			0,
			(deck + keel(z)) / 2 - 0.045,
			z,
			0.2,
			keel(z) - deck - 0.02,
			0.05,
			0.004,
		);
	}
	for (const s of corners) {
		for (const z of [-0.45, stern - 0.35]) {
			const [x, y] = [s * 0.46, keel(z) + 0.15];
			rod(g, zinc, vec(x, deck - 0.04, z), vec(x, y - 0.06, z), 0.02, 8);
			slab(g, rubber, x, y - 0.035, z, 0.1, 0.05, 0.42, 0.018).rotation.z =
				s * 0.36;
		}
		marker(t, s * (t.width / 2 - 0.1), 0.66, front + 0.06);
		slab(
			g,
			zinc,
			s * (t.width / 2 - 0.2),
			0.62,
			front + 0.09,
			0.4,
			0.04,
			0.04,
			0.006,
		);
		// Straps hold the stern down on the frame.
		strap(g, [
			vec(
				s * (edge(stern - 0.25).x + 0.012),
				edge(stern - 0.25).y,
				stern - 0.25,
			),
			vec(s * (t.width / 2 - 0.23), deck - 0.02, stern - 0.25),
		]);
	}
	// Winch post with its bow stop
	const post = bow + 0.02;
	rod(
		g,
		zinc,
		vec(0, deck - 0.02, post - 0.16),
		vec(0, 1.02, post - 0.05),
		0.035,
		8,
	);
	cylinder(g, rubber, 0, 1.0, post + 0.0, 0.04, 0.14, 10).rotation.z =
		Math.PI / 2;
	slab(g, finishes.satin, 0, 0.86, post - 0.13, 0.11, 0.1, 0.12, 0.014);
	rod(
		g,
		finishes.satin,
		vec(0.06, 0.86, post - 0.13),
		vec(0.13, 0.94, post - 0.16),
		0.009,
		6,
	);
}

// Tread plate deck, low sides and two ramps that stand up for the drive.
function lowDeck(t: Trailer, half: number) {
	const { g, front, back, middle, length, deck } = t;
	slab(
		g,
		finishes.plate,
		0,
		deck + 0.004,
		middle - 0.02,
		2 * half,
		0.03,
		length - 0.1,
		0.006,
	);
	for (const s of corners) {
		slab(
			g,
			finishes.zinc,
			s * (half + 0.012),
			deck,
			middle - 0.02,
			0.05,
			0.11,
			length - 0.08,
			0.01,
		);
		for (const z of [front + 0.3, middle - 0.72, middle + 0.75, back - 0.3])
			lashing(g, s * (half + 0.042), deck + 0.01, z);
	}
}
function rampFrame(t: Trailer, x: number, wide: number, high: number) {
	const { g, back, deck } = t;
	const ramp = group(g, x, deck + 0.03, back - 0.1);
	ramp.rotation.x = -0.04;
	const { zinc } = finishes;
	for (const s of corners)
		slab(ramp, zinc, (s * wide) / 2, high / 2, 0, 0.032, high, 0.05, 0.006);
	const rungs = Math.round(high / 0.15);
	for (let i = 0; i <= rungs; i++)
		slab(
			ramp,
			zinc,
			0,
			0.03 + (i * (high - 0.06)) / rungs,
			0,
			wide,
			0.026,
			0.034,
			0.005,
		);
	rod(
		ramp,
		finishes.red,
		vec(-wide / 2, high * 0.55, 0.035),
		vec(wide / 2, high * 0.55, 0.035),
		0.01,
		6,
	);
}

function flatbed(t: Trailer) {
	const { g, front, deck, height, d } = t;
	const half = d.width / 2 - 0.235;
	lowDeck(t, half);
	// Mesh headboard with a tray for the bucket
	const { zinc } = finishes;
	for (const y of [deck + 0.04, deck + 0.3, deck + 0.56])
		slab(g, zinc, 0, y, front + 0.04, 2 * half, 0.035, 0.035, 0.006);
	for (const x of spread(-half + 0.02, half - 0.02, 8))
		box(g, zinc, x, deck + 0.3, front + 0.04, 0.014, 0.5, 0.014);
	for (const s of corners) {
		slab(
			g,
			zinc,
			s * (half - 0.02),
			deck + 0.3,
			front + 0.04,
			0.05,
			0.6,
			0.05,
			0.008,
		);
		rampFrame(t, s * 0.43, 0.34, 0.86);
		marker(t, s * (half + 0.03), 0.66, front + 0.02);
	}
	excavator(g, deck + 0.02, height, 0.32);
}

function transporter(t: Trailer) {
	const { g, front, back, deck, d, middle, length } = t;
	const { zinc, plate } = finishes;
	const inner = d.width / 2 - 0.205;
	const wide = 0.42;
	for (const s of corners) {
		const x = s * (inner - wide / 2);
		slab(
			g,
			plate,
			x,
			deck - 0.004,
			middle - 0.02,
			wide,
			0.03,
			length - 0.1,
			0.006,
		);
		for (const edge of [-1, 1])
			slab(
				g,
				zinc,
				x + (edge * wide) / 2,
				deck - 0.01,
				middle - 0.02,
				0.026,
				0.07,
				length - 0.08,
				0.006,
			);
		for (const z of [front + 0.3, back - 0.45])
			lashing(g, s * (inner + 0.018), deck - 0.01, z);
		// Ramps slide into the frame below the deck.
		slab(g, zinc, s * 0.42, deck - 0.085, back - 0.18, 0.3, 0.035, 0.22, 0.006);
		marker(t, s * (inner - 0.05), 0.64, front + 0.01);
	}
	for (const z of spread(front + 0.2, back - 0.3, 5))
		slab(g, zinc, 0, deck - 0.035, z, 2 * inner, 0.05, 0.06, 0.006);
	// Winch at the front
	slab(g, zinc, 0, deck + 0.13, front + 0.08, 0.1, 0.3, 0.08, 0.008);
	cylinder(
		g,
		finishes.satin,
		0,
		deck + 0.24,
		front + 0.12,
		0.05,
		0.16,
		10,
	).rotation.z = Math.PI / 2;
	loadedCar(t);
}
