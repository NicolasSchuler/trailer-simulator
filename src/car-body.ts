import type * as T from "three";
import { type Bodywork, both, faces, rounded, single } from "./bodywork.ts";
import { carFittings } from "./car-fittings.ts";
import { type CarForm, carForm } from "./car-form.ts";
import { finishes, glass } from "./finishes.ts";
import type { Lamps } from "./lights.ts";
import {
	type Curve,
	type Detail,
	domed,
	flat,
	grid,
	hug,
	inside,
	lifted,
	mix,
	type Outline,
	outline,
	type Patch,
	pick,
	reveal,
	rim,
	type Skin,
	type Spot,
	sheet,
	smooth,
	spread,
	sweep,
	within,
} from "./panels.ts";
import type { Dimensions } from "./rig.ts";
import { box, group, type Paint, vec } from "./shapes.ts";

export function carBody(
	shell: T.Group,
	bonnet: T.Group,
	d: Dimensions,
	paint: T.MeshStandardMaterial,
	lights: Partial<Lamps>,
	detail: Detail,
) {
	const share = pick(detail, 1, 0.45, 0.3);
	const steps = (full: number) => Math.max(3, Math.round(full * share));
	const form = carForm(d);
	const work: Bodywork = {
		form,
		paint,
		lights,
		detail,
		fine: detail === "full",
		steps,
		columns: stations(form, detail, steps),
		rows: bands(form, detail),
		shell: group(shell),
		bonnet: group(bonnet),
	};
	sides(work);
	wheelArches(work);
	lid(work);
	greenhouse(work);
	roof(work);
	underbody(work);
	if (work.fine) seams(work);
	if (work.form.shape.bed) loadBed(work, work.form.shape.bed);
	carFittings(work);
	return work;
}

// Stations along the body. Curves and wheel arches need most of them.
function stations(
	{ outer, arch, spec }: CarForm,
	detail: Detail,
	steps: Bodywork["steps"],
) {
	// The flared metal around a wheel opening.
	const flare = pick(detail, [0.04, 0.09, 0.16, 0.25], [0.12], []);
	const flanks = [0, spec.wheelbase].flatMap((axle) => [
		axle - arch,
		axle + arch,
		...spread(0, Math.PI, steps(22)).map(
			(a) => axle - (arch - 2e-4) * Math.cos(a),
		),
		...flare.flatMap((x) => [axle - arch - x, axle + arch + x]),
	]);
	const doors = spread(arch + 0.06, spec.wheelbase - arch - 0.06, steps(9));
	return [
		...outer.nose(steps(24)).filter((s) => s < -arch),
		...flanks,
		...doors,
		...outer.tail(steps(22)).filter((s) => s > spec.wheelbase + arch),
		outer.rear,
	].filter((s) => s >= outer.from && s <= outer.to);
}

// Lines along the body: sill, crease, the roll into the shoulder and the upper
// edge of the rear bumper.
function bands({ shape, crease, shoulder }: CarForm, detail: Detail): Curve[] {
	const { roll, sill, tail } = shape;
	const bumper = tail.profile.slice(3, 5).map(([y]) => y);
	const from = (line: Curve, offsets: number[]) =>
		offsets.map(
			(offset): Curve =>
				(s) =>
					line(s) + offset,
		);
	return [
		...from(() => sill.top, pick(detail, [-0.08, 0], [-0.08, 0], [0])),
		...from(
			crease,
			pick(detail, [-0.2, -0.07, -0.004, 0.004], [-0.1, -0.004, 0.004], [0]),
		),
		...from(
			shoulder,
			pick(detail, [1, 0.62, 0.29, 0.08], [1, 0.29], [0.35]).map(
				(k) => -k * roll,
			),
		),
		...from(() => 0, pick(detail, bumper, [], [])),
	];
}

function sides(work: Bodywork) {
	const { form, paint, fine, columns, rows, shell } = work;
	const { hull, shoulder, floor, skirt, shape, outer } = form;
	const holes = fine ? Object.values(faces(work)) : [];
	const dark: Curve = (s) =>
		mix(
			skirt(s) + 0.05,
			shape.side.dark,
			smooth(s, outer.front - 0.2, outer.front + 0.3) *
				(1 - smooth(s, outer.rear - 0.3, outer.rear + 0.1)),
		);
	const low: Curve = (s) => Math.max(floor(s), dark(s));
	// The paint ends a little behind the upper edge of the plastic.
	const under: Curve = (s) => Math.max(floor(s), dark(s) - 0.012);
	both(
		shell,
		paint,
		sheet(hull, { columns, low: under, high: shoulder, rows, holes }),
	);
	both(
		shell,
		finishes.coarse,
		sheet(lifted(hull, 0.004), { columns, low: floor, high: low, holes }),
	);
}

function wheelArches({ form, fine, steps, shell }: Bodywork) {
	const { hull, arch, skirt, spec, shape, place } = form;
	const { tyreRadius, wheelbase } = spec;
	const n = steps(24);
	for (const axle of [0, wheelbase]) {
		// Around the opening, from the front of the sill to the back.
		const path: Spot[] = [
			[axle - arch, skirt(axle - arch)],
			...spread(0, Math.PI, n).map(
				(a): Spot => [
					axle - arch * Math.cos(a),
					tyreRadius + arch * Math.sin(a),
				],
			),
			[axle + arch, skirt(axle + arch)],
		];
		const edge = path.map(([s, y]) => hull(s, y));
		// The liner ends at a wall behind the wheel.
		const inner = path.map(([s, y]) => vec(0.5, y + 0.02, place(s)));
		const wall = path.map(() => vec(0.5, 0.2, place(axle)));
		both(shell, finishes.dark, grid([edge, inner, wall]));
		if (fine)
			both(
				shell,
				finishes.plastic,
				grid([
					edge.map((p) => p.clone().add(vec(0.001, 0, 0))),
					edge.map((p) => p.clone().add(vec(-0.03, -0.004, 0))),
				]),
			);
		const wide = shape.side.cladding;
		if (!wide) continue;
		// Plastic arches stand proud of the painted sides.
		const around =
			(out: number): Skin =>
			(a, r) =>
				lifted(hull, out)(axle - r * Math.cos(a), tyreRadius + r * Math.sin(a));
		const band = around(0.01);
		const columns = spread(0, Math.PI, n);
		both(
			shell,
			finishes.coarse,
			sheet(band, {
				columns,
				low: () => arch - 0.004,
				high: () => arch + wide,
			}),
		);
		both(
			shell,
			finishes.coarse,
			sweep(
				band,
				columns.map((a): Spot => [a, arch + wide]),
				[
					[0, 0],
					[0, -0.012],
				],
			),
		);
	}
}

// Where a line ahead of the windscreen crosses the bonnet, as a share of its
// width. The line follows the curved foot of the glass.
function cowlLine(
	{ shape, upper, glasshouse, bonnet }: CarForm,
	ahead: number,
) {
	const { cowl, bow } = shape.cabin;
	const line: Curve = (s) => {
		const deep = (cowl - ahead - s) / bow[0];
		if (deep >= 1) return 1;
		let a = upper.from,
			b = upper.front;
		for (let i = 0; i < 18; i++) {
			const c = (a + b) / 2;
			if (upper.at(c).front > deep) a = c;
			else b = c;
		}
		return Math.max(0, 1 - glasshouse(a, 0).x / bonnet(s, 0).x);
	};
	return line;
}

function lid(work: Bodywork) {
	const { form, paint, fine, detail, steps, bonnet: g } = work;
	const { bonnet, outer, shape } = form;
	const { cowl } = shape.cabin;
	const columns = [
		...spread(0, 1, steps(16)).map((t) =>
			mix(outer.from + 0.002, outer.front - 0.3, t ** 1.3),
		),
		...spread(outer.front - 0.3, cowl, steps(16)),
	];
	const { at } = shape.bonnet.ridge;
	const rows = pick(
		detail,
		[0.04, 0.1, 0.17, 1 - at - 0.05, 1 - at, 1 - at + 0.05, 0.5, 0.7, 0.85],
		[0.1, 1 - at, 0.65],
		[1 - at],
	).map(
		(u): Curve =>
			() =>
				u,
	);
	const high = cowlLine(form, 0.035);
	both(g, paint, sheet(bonnet, { columns, low: () => 0, high, rows }));
	scuttle(work);
	if (!fine) return;
	// The shut line follows the edge of the wings and the nose.
	const line = spread(outer.from + 0.01, cowl - 0.05, 30).map(
		(s): Spot => [s, 0.05],
	);
	both(g, finishes.dark, sweep(bonnet, line, flat(0.006, 0.0018)));
}

// The plastic cover between the bonnet and the windscreen.
function scuttle({ form, steps, bonnet: g }: Bodywork) {
	const { bonnet, glasshouse, shape, upper } = form;
	const { cowl, bow } = shape.cabin;
	const line = spread(upper.from, upper.front, steps(16)).toReversed();
	const row = (ahead: number, up: number) =>
		line.map((s) => {
			const { x } = glasshouse(s, 0);
			// The cover narrows towards the wings.
			const { front } = upper.at(s);
			const at = cowl - ahead * (0.2 + 0.8 * front) - front * bow[0];
			const cover = lifted(bonnet, up);
			return cover(at, Math.max(0, 1 - x / bonnet(at, 0).x));
		});
	both(
		g,
		finishes.plastic,
		grid([
			row(0.085, 0.001),
			row(0.08, 0.007),
			row(0, 0.007),
			line.map((s) => glasshouse(s, 0.03)),
		]),
	);
}

function greenhouse(work: Bodywork) {
	const { form, paint, fine, detail, steps, shell } = work;
	const { glasshouse, upper, shape, onGlass } = form;
	const columns = [
		...spread(upper.from, upper.front, steps(14)),
		...spread(upper.front, upper.rear, steps(12)),
		...spread(upper.rear, upper.to, steps(12)),
	];
	const width = upper.front - upper.from;
	const screen = rounded(
		detail,
		[
			[upper.from, -0.03],
			[upper.from, 0.95],
			[upper.from + 0.9 * width, 0.95],
			[upper.from + 0.945 * width, 0.5],
			[upper.from + 0.95 * width, -0.03],
		],
		0.05,
		upper.from,
	);
	const window = rounded(detail, shape.side.windows.map(onGlass), 0.045);
	const tailgate = rounded(
		detail,
		shape.back.window.map(([c, v]): Spot => [upper.to - c, v]),
		0.06,
		upper.to,
	);
	const holes = [screen, window, tailgate];
	const level =
		(v: number): Curve =>
		() =>
			v;
	const rows = pick(
		detail,
		[0.2, 0.45, 0.7, 0.86, 0.94],
		[0.5, 0.9],
		[0.6],
	).map(level);
	both(
		shell,
		paint,
		sheet(glasshouse, { columns, low: () => 0, high: () => 1, rows, holes }),
	);
	const pane = (shape: Outline, material: Paint, out: number) =>
		both(
			shell,
			material,
			sheet(lifted(glasshouse, out), {
				...within(shape, steps(8)),
				rows: pick(detail, [0.35, 0.7], [0.35, 0.7], [0.5]).map(level),
			}),
		);
	if (fine) lining(work, holes);
	pane(screen, fine ? glass.screen : finishes.gloss, -0.004);
	pane(tailgate, fine ? glass.tinted : finishes.gloss, -0.004);
	pane(window, fine ? glass.tinted : finishes.gloss, -0.006);
	waistline(work);
	if (!fine) return;
	both(
		shell,
		finishes.gloss,
		sweep(
			glasshouse,
			rim(window),
			[
				[-0.012, 0.001],
				[-0.012, 0.005],
				[0.004, 0.005],
				[0.004, -0.006],
			],
			true,
		),
	);
	const line = window.points
		.filter(([, v]) => v < 0.12)
		.sort((a, b) => a[0] - b[0]);
	const ends: Spot[] = [line[0], line[line.length - 1]];
	both(
		shell,
		finishes.satin,
		sweep(
			glasshouse,
			hug(glasshouse, ends).map(([s, v]): Spot => [s, v - 0.03]),
			domed(0.014, 0.008),
		),
	);
	for (const [foot, head, wide] of shape.side.pillars) {
		const a = onGlass(foot),
			b = onGlass(head);
		const line = spread(0, 1, 6)
			.map((t): Spot => [mix(a[0], b[0], t), mix(0.01, 0.95, t)])
			.filter(
				([s, v]) => v > window.low(s) - 0.02 && v < window.high(s) + 0.02,
			);
		const pillar = (out: number) => sweep(glasshouse, line, flat(wide, out));
		both(shell, finishes.gloss, pillar(-0.003));
		both(shell, finishes.coarse, inside(pillar(-0.009)));
	}
	both(shell, finishes.gloss, reveal(glasshouse, screen, 0.006, columns));
	both(shell, finishes.gloss, reveal(glasshouse, tailgate, 0.006, columns));
}

// The inner side of doors, pillars and roof. Without it one could look through
// the far side of the car.
function lining(work: Bodywork, holes: Outline[]) {
	const { form, steps, shell } = work;
	const { hull, glasshouse, roof, shoulder, floor, upper, shape } = form;
	const level =
		(v: number): Curve =>
		() =>
			v;
	const frame: Patch = {
		columns: [
			...spread(upper.from, upper.front, 6),
			...spread(upper.rear, upper.to, 6),
		],
		low: level(0),
		high: level(1),
		rows: [level(0.5), level(0.86)],
		holes,
	};
	const headliner: Patch = {
		columns: spread(upper.from + 0.05, upper.to - 0.05, steps(10)),
		low: level(0),
		high: level(1),
		rows: [level(0.4)],
	};
	const add = (geo: T.BufferGeometry) => both(shell, finishes.coarse, geo);
	add(inside(sheet(lifted(glasshouse, -0.007), frame)));
	add(inside(sheet(lifted(roof, -0.007), headliner)));
	const { flank, corner, edge } = belt(work);
	// The cab of a pickup has a wall of its own behind the seats.
	const body = shape.bed ? flank : [...flank, ...edge],
		glass = shape.bed ? flank : [...flank, ...corner];
	const wall = lifted(hull, -0.06);
	add(
		grid([
			body.map((s) => wall(s, Math.max(shoulder(s) - 0.36, floor(s) + 0.03))),
			body.map((s) => wall(s, shoulder(s) - 0.03)),
			glass.map((s) => glasshouse(s, 0)),
		]),
	);
}

// Stations along the sides, and around the tail of the glass and of the body.
const belt = ({ form: { upper, outer }, steps }: Bodywork) => ({
	flank: spread(upper.front, upper.rear, steps(14)),
	corner: upper.tail(steps(12)).toReversed(),
	edge: outer.tail(steps(12)).toReversed(),
});
// Close the body between its shoulders and the foot of the glass.
function waistline(work: Bodywork) {
	const { form, paint, shell } = work;
	const { glasshouse, hull, shoulder, shape, place } = form;
	const { bed } = shape;
	const { flank, corner, edge } = belt(work);
	// A millimetre lower than the painted sides, so that no light gets through
	// where the two meet.
	const tucked = (s: number) => hull(s, shoulder(s)).add(vec(0, -0.001, 0));
	const body = flank.map(tucked);
	const behind = bed
		? // The cab of a pickup ends in front of its load bed.
			corner.map((s) => {
				const { x } = glasshouse(s, 0);
				return vec(x * 1.045, shoulder(bed.from), place(bed.from));
			})
		: edge.map(tucked);
	both(
		shell,
		paint,
		grid([
			[...body, ...behind].reverse(),
			[...flank, ...corner].map((s) => glasshouse(s, 0.012)).reverse(),
		]),
	);
}

function roof({ form, paint, fine, detail, steps, shell }: Bodywork) {
	const { roof, upper, shape } = form;
	const columns = [
		...spread(upper.from + 0.001, upper.front, steps(12)),
		...spread(upper.front, upper.rear, steps(12)),
		...spread(upper.rear, upper.to - 0.001, steps(8)),
	];
	const rows = pick(
		detail,
		[0.03, 0.09, 0.2, 0.45, 0.72],
		[0.1, 0.5],
		[0.3],
	).map(
		(u): Curve =>
			() =>
				u,
	);
	both(
		shell,
		paint,
		sheet(roof, { columns, low: () => 0, high: () => 1, rows }),
	);
	if (fine && !shape.roof.rails)
		both(
			shell,
			finishes.dark,
			sweep(
				roof,
				spread(upper.front + 0.02, upper.rear - 0.04, 14).map(
					(s): Spot => [s, 0.07],
				),
				flat(0.011, 0.0012),
			),
		);
}

function underbody({ form, shell }: Bodywork) {
	const { bumper, rear, place, skirt, shoulder } = form;
	const z0 = place(bumper + 0.16),
		z1 = place(rear - 0.14);
	const base = Math.max(skirt(1.2), 0.2) + 0.03,
		top = shoulder(1.2) - 0.32;
	box(
		shell,
		finishes.dark,
		0,
		(base + top) / 2,
		(z0 + z1) / 2,
		1.08,
		top - base,
		z1 - z0,
	);
}

function seams({ form, shell }: Bodywork) {
	const { hull, shape, spec, outer, onTail, skirt, arch } = form;
	// A low ridge rather than a flat strip. In the door mirror, which looks
	// along the panels, a strip would be thinner than a pixel.
	const ridge: Spot[] = [
		[-0.0033, 0.0018],
		[0, 0.0042],
		[0.0033, 0.0018],
	];
	const gap = (path: Spot[], closed = false) =>
		sweep(hull, hug(hull, path, closed), ridge, closed);
	for (const path of shape.side.seams) both(shell, finishes.dark, gap(path));
	both(
		shell,
		finishes.dark,
		gap(shape.back.gate.map(([c, y]): Spot => [onTail(c), y])),
	);
	// The front bumper meets the wing between headlamp and wheel arch.
	const forward = (a: Spot, b: Spot) => (b[0] > a[0] ? b : a);
	const front = shape.front.lamp.reduce(forward);
	both(
		shell,
		finishes.dark,
		gap([
			[form.onNose(front[0]), front[1]],
			[-0.8 * arch, spec.tyreRadius + 0.62 * arch],
		]),
	);
	// The rear bumper starts at the lower corner of the tailgate. On a van and
	// a pickup the tail lamps reach down to it.
	const cluster = shape.back.lamp;
	const lowest = cluster[cluster.length - 1][1];
	const hatch = shape.back.gate[shape.back.gate.length - 3];
	const bumper: Spot[] =
		!shape.bed && lowest - hatch[1] > 0.085
			? [
					[onTail(hatch[0]), hatch[1]],
					[outer.rear - 0.02, hatch[1] + 0.012],
					[spec.wheelbase + 0.93 * arch, spec.tyreRadius + 0.4 * arch],
				]
			: [
					[onTail(cluster.reduce(forward)[0]), lowest],
					[spec.wheelbase + 0.78 * arch, spec.tyreRadius + 0.65 * arch],
				];
	both(shell, finishes.dark, gap(bumper));
	const flap = shape.side.handles[1][1] - 0.02,
		at = spec.wheelbase + 0.24;
	if (skirt(at) < flap)
		single(
			shell,
			finishes.dark,
			gap(
				outline(
					[
						[at - 0.08, flap - 0.09],
						[at + 0.09, flap - 0.085],
						[at + 0.095, flap + 0.07],
						[at - 0.075, flap + 0.065],
					],
					0.04,
				).points,
				true,
			),
		);
}

// An open load bed behind the cab, with a liner and capped rails.
function loadBed(
	{ form, shell, paint, fine, steps }: Bodywork,
	{ from, floor }: { from: number; floor: number },
) {
	const { hull, place, half, rear, shoulder, spec, outer } = form;
	const front = place(from),
		back = place(rear - 0.115),
		inner = half - 0.085;
	const length = back - front,
		middle = (front + back) / 2;
	const wall = (
		x: number,
		y: number,
		z: number,
		w: number,
		h: number,
		l: number,
	) => box(shell, finishes.coarse, x, y, z, w, h, l);
	wall(0, floor, middle, 2 * inner, 0.03, length);
	if (fine)
		for (let i = -4; i <= 4; i++)
			wall(i * 0.155, floor + 0.02, middle, 0.05, 0.014, length - 0.04);
	const top = shoulder(from) - 0.004;
	wall(0, (floor + top) / 2, front + 0.012, 2 * inner, top - floor, 0.03);
	for (const s of [-1, 1])
		wall(
			s * (inner - 0.13),
			floor + 0.1,
			place(spec.wheelbase),
			0.27,
			0.21,
			0.86,
		);
	// Around the bed: over the rail or tailgate, then down to the floor.
	const line = [
		...spread(from, outer.rear, steps(8)),
		...outer.tail(steps(12)).toReversed(),
	];
	const edge = line.map((s) => hull(s, shoulder(s)));
	const lining = line.map((s, i) => {
		const { x, y } = edge[i];
		const across = Math.min(inner, x * (inner / half) * 1.03);
		return vec(across, y, Math.min(back, place(Math.min(s, rear - 0.115))));
	});
	const at = (points: T.Vector3[], y: (p: T.Vector3) => number) =>
		points.map((p) => vec(p.x, y(p), p.z)).reverse();
	both(
		shell,
		paint,
		grid([[...edge].reverse(), at(lining, (p) => p.y + 0.004)]),
	);
	both(
		shell,
		finishes.coarse,
		grid([at(lining, (p) => p.y + 0.004), at(lining, () => floor)]),
	);
}
