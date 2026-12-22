import * as T from "three";
import { type Bodywork, both, faces, single } from "./bodywork.ts";
import { finishes, glass } from "./finishes.ts";
import {
	block,
	domed,
	flat,
	grid,
	hug,
	lifted,
	mirrored,
	mix,
	type Outline,
	outline,
	pick,
	reveal,
	rim,
	type Skin,
	type Spot,
	sheet,
	smooth,
	spread,
	sweep,
	turned,
} from "./panels.ts";
import { plateMaterial } from "./plates.ts";
import { box, group, mesh, type Paint, vec } from "./shapes.ts";

// Everything bolted onto the painted shell: lamps, grille, mirrors and trim.
export function carFittings(work: Bodywork) {
	headlamps(work);
	tailLamps(work);
	frontOpenings(work);
	numberPlates(work);
	doorMirrors(work);
	roofRails(work);
	roofSpoiler(work);
	if (!work.fine) return;
	antenna(work);
	handles(work);
	wipers(work);
	interior(work);
}

const raised = (profile: Spot[], out: number) =>
	profile.map(([across, up]): Spot => [across, up + out]);
// A strip along a line on the body. `out` is its distance from the surface.
// On simpler cars lamps are not cut into the panel: flat strips lie on a lens
// that stands slightly proud.
const proud = 0.005;
function guide(
	{ form, fine }: Bodywork,
	path: Spot[],
	width: number,
	out: number,
) {
	const { hull } = form;
	return fine
		? sweep(hull, hug(hull, path), raised(domed(width, 0.005, 3), out))
		: sweep(hull, hug(hull, path, false, 3e-3), flat(1.5 * width, 2 * proud));
}
// The bottom of an opening, or a cover on top of the panel.
function lens(work: Bodywork, shape: Outline, out: number) {
	const { form, fine, columns, rows } = work;
	return sheet(lifted(form.hull, out), {
		low: shape.low,
		high: shape.high,
		columns: [
			...columns.filter((s) => s > shape.from && s < shape.to),
			...shape.points.map(([s]) => s),
		],
		rows: fine ? [] : rows,
	});
}

const projector = turned(
	[
		[0, 0.031],
		[0.01, 0.027],
		[0.018, 0.017],
		[0.021, 0],
	],
	18,
).rotateY(Math.PI / 2);
const bezel = turned(
	[
		[-0.03, 0.046],
		[0.006, 0.041],
		[0.004, 0.036],
		[-0.02, 0.031],
	],
	20,
).rotateY(Math.PI / 2);

function headlamps(work: Bodywork) {
	const { form, shell, lights, fine, columns } = work;
	const { hull, onNose, shape } = form;
	const { lamp } = faces(work);
	const { day, amber, beams } = shape.front;
	const nose = (path: Spot[]) => path.map(([c, y]): Spot => [onNose(c), y]);
	const depth = 0.055;
	if (fine) both(shell, finishes.gloss, reveal(hull, lamp, depth, columns));
	both(
		shell,
		fine ? finishes.gloss : finishes.lens,
		lens(work, lamp, fine ? -depth : proud),
	);
	if (fine)
		both(shell, finishes.frosted, guide(work, nose(day), 0.014, -0.014));
	both(shell, lights.position, guide(work, nose(day), 0.014, 0.0015));
	for (const [c, y] of beams) {
		const s = onNose(c);
		if (!fine) {
			const disc = spread(0, 2 * Math.PI, 7)
				.slice(1)
				.map((a): Spot => [s + 0.03 * Math.cos(a), y + 0.03 * Math.sin(a)]);
			both(shell, lights.front, lens(work, outline(disc), 2 * proud));
			continue;
		}
		const { x, z } = hull(s, y);
		for (const side of [-x, x]) {
			mesh(shell, bezel, finishes.satin, side, y, z + 0.034);
			mesh(shell, projector, finishes.lens, side, y, z + 0.024);
			if (lights.front)
				mesh(shell, projector, lights.front, side, y, z + 0.021);
		}
	}
	turnSignals(work, nose(amber), 0.018);
	if (fine) both(shell, glass.clear, lens(work, lamp, -0.001));
}

// The centres of the dipped beams, the left one first. Where a car has two
// lamps on each side, these are the outer ones.
export function dippedBeams({ form }: Bodywork): [T.Vector3, T.Vector3] {
	const { hull, onNose, shape } = form;
	const [c, y] = shape.front.beams.reduce((a, b) => (b[0] > a[0] ? b : a));
	const { x, z } = hull(onNose(c), y);
	return [vec(-x, y, z), vec(x, y, z)];
}

function turnSignals(work: Bodywork, path: Spot[], width: number) {
	const { shell, lights, fine } = work;
	if (fine) both(shell, finishes.amber, guide(work, path, width, -0.006));
	const lit = guide(work, path, width, 0.0025);
	single(shell, lights.right, lit);
	single(shell, lights.left, mirrored(lit));
}

function tailLamps(work: Bodywork) {
	const { form, shell, lights, fine, columns } = work;
	const { hull, onTail, shape } = form;
	const { cluster } = faces(work);
	const { back } = shape;
	const tail = (path: Spot[]) =>
		path.map(([c, y]): Spot => [onTail(c), y]).toReversed();
	const depth = 0.04;
	if (fine) both(shell, finishes.gloss, reveal(hull, cluster, depth, columns));
	both(
		shell,
		fine ? finishes.wine : finishes.red,
		lens(work, cluster, fine ? -depth : proud),
	);
	const strips: [Paint, T.Material | undefined, Spot[], number][] = [
		[finishes.red, lights.tail, back.tail, 0.013],
		[finishes.reflector, lights.brake, back.brake, 0.024],
		[finishes.frosted, lights.reverse, back.reverse, 0.02],
	];
	for (const [dull, lit, path, width] of strips) {
		if (fine) both(shell, dull, guide(work, tail(path), width, -0.016));
		both(shell, lit, guide(work, tail(path), width, 0.0015));
	}
	turnSignals(work, tail(back.amber), 0.02);
	const [c, y] = back.reflector;
	const strip = (from: number, to: number, up: number) =>
		tail([
			[from, up],
			[to, up],
		]);
	both(
		shell,
		finishes.reflector,
		guide(work, strip(c - 0.09, c + 0.09, y), 0.026, 0.001),
	);
	if (fine) {
		both(shell, glass.ruby, lens(work, cluster, -0.001));
		// A dark seal sets the lens off from red paint.
		const line = rim(cluster, columns);
		const seal = sweep(hull, line, flat(0.009, 0.0025), true);
		both(shell, finishes.dark, seal);
	}
	// One rear fog lamp, on the driver's side and clear of the number plate.
	const from = Math.abs(back.plate - y) < 0.12 ? 0.32 : 0.2;
	const fog = (out: number, grow: number) =>
		mirrored(
			guide(
				work,
				strip(from - grow, from + 0.14 + grow, y - 0.03),
				0.03 + grow,
				out,
			),
		);
	single(shell, finishes.red, fog(0, 0.005));
	single(shell, lights.fog, fog(0.002, 0));
}

function frontOpenings(work: Bodywork) {
	const { form, shell, fine, columns } = work;
	const { hull, shape } = form;
	const { grille, intake, vent } = faces(work);
	const recessed = (opening: Outline, depth: number) => {
		if (fine)
			both(shell, finishes.gloss, reveal(hull, opening, depth, columns));
		both(
			shell,
			fine ? finishes.mesh : finishes.dark,
			lens(work, opening, fine ? -depth : proud),
		);
	};
	recessed(grille, 0.05);
	recessed(intake, 0.05);
	if (!fine) return;
	recessed(vent, 0.04);
	const { bars } = shape.front;
	const bottom = grille.low(grille.from),
		top = grille.high(grille.from);
	for (let i = 1; i <= bars; i++) {
		const y = mix(bottom, top, i / (bars + 1));
		const path = spread(grille.from, grille.to, 14)
			.filter((s) => grille.low(s) < y - 0.004 && grille.high(s) > y + 0.004)
			.map((s): Spot => [s, y]);
		both(
			shell,
			finishes.gloss,
			sweep(hull, path, raised(domed(0.015, 0.009, 3), -0.02)),
		);
	}
	both(
		shell,
		finishes.satin,
		sweep(hull, rim(grille, columns), domed(0.014, 0.007)),
	);
}

const plateShape = new T.PlaneGeometry(0.52, 0.11);
const plateLens = new T.PlaneGeometry(0.056, 0.011);
function numberPlates(work: Bodywork) {
	const { form, paint, shell, lights, fine, detail, columns } = work;
	const { hull, outer, shape } = form;
	const { recess } = faces(work);
	const depth = fine ? 0.022 : 0;
	const plate =
		detail === "far"
			? finishes.white
			: plateMaterial("KA", fine ? "KR 431" : "LN 2604");
	const sunk =
		shape.back.plate > recess.low(outer.to) &&
		shape.back.plate < recess.high(outer.to);
	if (fine) {
		both(shell, paint, reveal(hull, recess, depth, columns));
		both(shell, paint, lens(work, recess, -depth));
	}
	for (const [end, s, y, inset] of [
		[-1, outer.from, shape.front.plate, fine ? 0.004 : 0],
		[1, outer.to, shape.back.plate, sunk ? depth + 0.004 : 0],
	]) {
		// A flat plate stands clear of the curved bumper behind it.
		const slope = (hull(s, y + 0.05).z - hull(s, y - 0.05).z) / 0.1;
		const reach = [0, 0.29].flatMap((aside) =>
			(fine ? [0] : [-0.06, 0, 0.06]).map(
				(up) => end * (hull(s - end * aside, y + up).z - slope * up),
			),
		);
		const holder = group(shell, 0, y, end * (Math.max(...reach) - inset));
		holder.rotation.set(Math.atan(slope), end < 0 ? Math.PI : 0, 0);
		box(holder, finishes.plastic, 0, 0, -0.004, 0.54, 0.128, 0.022);
		mesh(holder, plateShape, plate, 0, 0, 0.0085);
		if (end < 0) continue;
		// Two lamps above the rear plate
		for (const side of [-0.13, 0.13]) {
			box(holder, finishes.plastic, side, 0.074, 0, 0.066, 0.02, 0.03);
			mesh(holder, plateLens, finishes.frosted, side, 0.071, 0.0155);
			if (lights.plate)
				mesh(holder, plateLens, lights.plate, side, 0.071, 0.0165);
		}
	}
}

// Housing of a door mirror: `a` runs around it, `t` from the glass forwards.
const mirrorSize = { width: 0.118, height: 0.076, depth: 0.15, bulge: 2.3 };
// Where the repeater lies below the middle of the housing.
const repeaterDrop = 0.034;
const squared = (v: number) => Math.sign(v) * Math.abs(v) ** 0.62;
const mirrorTaper = (t: number) =>
	Math.max(0, 1 - Math.max(0, t) ** mirrorSize.bulge) ** (1 / mirrorSize.bulge);
function mirrorSkin(centre: T.Vector3, tall: number): Skin {
	const { width, depth } = mirrorSize;
	const height = mirrorSize.height * tall;
	return (a, t) =>
		vec(
			centre.x + width * mirrorTaper(t) * squared(Math.cos(a)),
			centre.y +
				height *
					mirrorTaper(t) *
					(1 - 0.12 * Math.cos(a)) *
					squared(Math.sin(a)),
			centre.z - depth * t,
		);
}
function doorMirrors(work: Bodywork) {
	const { form, paint, shell, fine, detail, steps } = work;
	const { spec, place, hull, shoulder, shape } = form;
	const { reach, y, z } = spec.mirror;
	const centre = vec(
		reach - mirrorSize.width - 0.004,
		y - 0.004,
		place(z - 0.028),
	);
	const { mirror } = shape.side;
	const skin = mirrorSkin(centre, mirror);
	const level = (t: number) => () => t;
	const housing = (from: number, to: number, material: Paint) =>
		both(
			shell,
			material,
			sheet(skin, {
				columns: spread(from, to, steps(14)),
				low: level(0),
				high: level(0.99999),
				rows: pick(
					detail,
					[0.25, 0.5, 0.7, 0.85, 0.95],
					[0.6, 0.9],
					[0.75],
				).map(level),
			}),
		);
	housing(-0.35, Math.PI + 0.35, paint);
	housing(-Math.PI + 0.35, -0.35, finishes.gloss);
	// Glass, set back behind the rim of the housing.
	const outline = spread(0, 2 * Math.PI, steps(24)).map((a) => {
		const p = skin(a, 0).lerp(centre, 0.1);
		return new T.Vector2(p.x, p.y);
	});
	const face = new T.ShapeGeometry(new T.Shape(outline));
	both(shell, finishes.chrome, face.translate(0, 0, centre.z - 0.004));
	if (fine) both(shell, finishes.dark, mirrorFrame(outline, centre));
	// The arm grows out of the door.
	const at = z - 0.075;
	const root = hull(at, shoulder(at) - 0.02);
	const oval = (centre: T.Vector3, long: number, high: number) =>
		spread(2 * Math.PI, 0, steps(10)).map((a) =>
			centre.clone().add(vec(0, high * Math.sin(a), long * Math.cos(a))),
		);
	both(
		shell,
		finishes.gloss,
		grid([
			oval(vec(root.x - 0.02, root.y, place(at)), 0.062, 0.028),
			oval(vec(reach - 0.17, y - 0.05 * mirror, place(at)), 0.045, 0.018),
		]),
	);
	repeaters(work, skin, mirror);
}

// Closes the gap between the glass and the housing.
function mirrorFrame(glass: T.Vector2[], { x, y, z }: T.Vector3) {
	const edge = (scale: number) =>
		glass.map((p) => vec(mix(x, p.x, scale), mix(y, p.y, scale), z - 0.005));
	return grid([edge(1 / 0.9), edge(0.98)]);
}

// Indicators along the mirrors, just below their widest point.
function repeaters(
	{ shell, lights, fine }: Bodywork,
	skin: Skin,
	tall: number,
) {
	const path = spread(0, 0.8, fine ? 9 : 2).map((t): Spot => {
		const reach =
			0.88 * tall * mirrorSize.height * Math.max(0.02, mirrorTaper(t));
		return [
			-Math.asin(Math.min(0.98, (repeaterDrop / reach) ** (1 / 0.62))),
			t,
		];
	});
	const profile = fine ? domed(0.013, 0.004, 3) : flat(0.02, 0.008);
	const strip = (out: number) => sweep(skin, path, raised(profile, out));
	if (fine) both(shell, finishes.amber, strip(0));
	const lit = strip(0.0015);
	single(shell, lights.right, lit);
	single(shell, lights.left, mirrored(lit));
}

function handles({ form, paint, shell }: Bodywork) {
	const { hull, shape } = form;
	for (const [b, y] of shape.side.handles) {
		const along = (from: number, to: number, up: number) =>
			spread(b + from, b + to, 5).map((s): Spot => [s, y + up]);
		both(
			shell,
			finishes.dark,
			sweep(hull, along(-0.085, 0.045, 0), flat(0.034, 0.0014)),
		);
		both(
			shell,
			paint,
			sweep(hull, along(-0.105, 0.1, 0.004), [
				[-0.011, 0.012],
				[-0.009, 0.026],
				[0.009, 0.026],
				[0.013, 0.012],
			]),
		);
	}
}

function wipers({ form, shell }: Bodywork) {
	const { glasshouse, upper, shape } = form;
	const width = upper.front - upper.from;
	const blade = (a: Spot, b: Spot) =>
		sweep(
			glasshouse,
			spread(0, 1, 7).map(
				(t): Spot => [mix(a[0], b[0], t), mix(a[1], b[1], t)],
			),
			raised(domed(0.016, 0.014, 3), 0.006),
		);
	// Two arms rest at the foot of the windscreen, inclined to the same side.
	// They belong to the shell, which is hidden from the driver. The driver's
	// own wipers are part of the weather, and those move.
	for (const from of [-0.78, 0.02])
		single(
			shell,
			finishes.plastic,
			blade(
				[upper.from + from * width, 0.035],
				[upper.from + (from + 0.72) * width, 0.075],
			),
		);
	if (!shape.bed)
		single(
			shell,
			finishes.plastic,
			blade([upper.to - 0.02, 0.1], [upper.to + 0.36, 0.17]),
		);
}

function roofRails({ form, shell, steps }: Bodywork) {
	const { roof, shape, spec } = form;
	const { rails } = shape.roof;
	if (!rails) return;
	const { tailTop, header, cowl, rear } = shape.cabin;
	const [from, to] = rails.map((b) =>
		mix(cowl, rear, (b - header) / (tailTop - header)),
	);
	const side = 0.085;
	const path = spread(from, to, steps(12)).map((s): Spot => [s, side]);
	const peak = Math.max(...path.map(([s, u]) => roof(s, u).y));
	const top = spec.height - peak;
	both(
		shell,
		finishes.satin,
		sweep(roof, path, [
			[-0.014, top - 0.03],
			[-0.014, top - 0.008],
			[0, top],
			[0.014, top - 0.008],
			[0.014, top - 0.03],
			[-0.014, top - 0.03],
		]),
	);
	for (const s of [from, to]) {
		const { x, y, z } = roof(s, side);
		for (const sign of [-1, 1])
			box(
				shell,
				finishes.satin,
				sign * x,
				y + top / 2 - 0.004,
				z,
				0.034,
				top,
				0.1,
			);
	}
}

// The third brake lamp is a strip across the middle, seen from behind.
function highBrakeLamp(
	{ form, shell, lights, fine }: Bodywork,
	at: (along: number, up: number, out: number) => T.Vector3,
) {
	const { to } = form.upper;
	const strip = (out: number) =>
		grid(
			[0.004, 0.018].map((up) =>
				spread(to, to - 0.17, fine ? 4 : 2).map((s) => at(s, up, out)),
			),
		);
	both(shell, finishes.red, strip(0.001));
	both(shell, lights.brake, strip(0.0025));
}

// The roof runs on over the rear window. A pickup has no such spoiler.
function roofSpoiler(work: Bodywork) {
	const { form, paint, shell, steps } = work;
	const { roof, glasshouse, upper, shape } = form;
	const length = shape.roof.spoiler;
	if (!length) {
		highBrakeLamp(work, (s, up, out) =>
			lifted(glasshouse, 0.003 + out)(s, 0.94 + up),
		);
		return;
	}
	// It runs out before the roof bends into the pillars.
	const columns = upper.tail(steps(24)).filter((s) => upper.at(s).x < 0.87);
	const share = (s: number) => 1 - smooth(upper.at(s).x, 0.66, 0.88);
	type Line = (along: number, out?: number) => T.Vector3;
	const edge: Line = (s) => roof(s, 0.02);
	const lip: Line = (s) =>
		edge(s).add(
			vec(0, -0.02 - 0.1 * length, 0.82 * length).multiplyScalar(share(s)),
		);
	const under: Line = (s) =>
		lip(s).add(vec(0, -0.022, -0.012).multiplyScalar(share(s)));
	const between = (a: Line, b: Line) =>
		sheet((s, t) => a(s).lerp(b(s), t), {
			columns,
			low: () => 0,
			high: () => 1,
		});
	both(shell, paint, between(under, lip));
	both(shell, paint, between(lip, edge));
	both(
		shell,
		finishes.gloss,
		between((s) => glasshouse(s, 1 - 0.07 * share(s)), under),
	);
	highBrakeLamp(work, (s, up, out) =>
		under(s).add(vec(0, up, 0.55 * up + out)),
	);
}

// A small fin above the rear window.
function antenna({ form, paint, shell }: Bodywork) {
	const at = form.shape.roof.fin;
	if (!at) return;
	const y = form.roofHeight(0, at) - 0.004,
		z = form.place(at);
	const ridge: Spot[] = [
		[0.105, 0.012],
		[0.075, 0.05],
		[0, 0.034],
		[-0.09, 0],
	];
	const side = (wide: number[], high: number) =>
		ridge.map(([back, up], i) => vec(wide[i], y + high * up, z + back));
	both(
		shell,
		paint,
		grid([
			side([0, 0.03, 0.03, 0], 0),
			side([0, 0.008, 0.012, 0], 0.8),
			side([0, 0, 0, 0], 1),
		]),
	);
}

// Seats, dashboard and steering wheel, seen as silhouettes through the glass.
function interior({ form, shell, bonnet }: Bodywork) {
	const { spec, place, shoulder, shape, half, upper, glasshouse } = form;
	const { eye } = spec;
	const belt = shoulder(1.2);
	const cushion = (
		g: T.Object3D,
		y: number,
		z: number,
		lean: number,
		...size: [number, number, number, number]
	) =>
		mesh(g, block(...size), finishes.coarse, 0, y, z).rotation.set(lean, 0, 0);
	const seat = (x: number, z: number, y: number) => {
		const s = group(shell, x, y, z);
		cushion(s, 0, 0, -0.08, 0.5, 0.17, 0.5, 0.05);
		cushion(s, 0.35, 0.27, 0.27, 0.47, 0.62, 0.15, 0.06);
		cushion(s, 0.75, 0.39, 0.2, 0.25, 0.17, 0.1, 0.045);
	};
	const { cowl, tailTop } = shape.cabin;
	const bench = Math.min(eye.z + 0.82, tailTop - 0.42);
	for (const s of [-1, 1])
		for (const at of [eye.z - 0.12, bench])
			seat(s * Math.abs(eye.x), place(at), eye.y - 0.78);
	const coarse = finishes.coarse;
	const front = place(cowl + 0.41);
	box(shell, coarse, 0, belt - 0.07, front - 0.1, 2 * half - 0.14, 0.2, 0.2);
	// The top of the dashboard reaches the foot of the windscreen. It belongs
	// to the bonnet, because the driver sees both beyond the cockpit.
	const foot = spread(upper.from, upper.front, 8).map((s) => glasshouse(s, 0));
	both(
		bonnet,
		coarse,
		grid([foot.map((p) => vec(p.x, belt + 0.03, front)), foot]),
	);
	const level = (from: number, to: number, y: number) =>
		box(shell, coarse, 0, y, (from + to) / 2, 2 * half - 0.16, 0.02, to - from);
	level(front - 0.1, place(bench + 0.5), belt - 0.35);
	// A blind or shelf hides the luggage.
	if (!shape.bed) level(place(bench + 0.4), place(upper.rear), belt - 0.05);
	const column = group(shell, eye.x, belt + 0.02, place(eye.z - 0.46));
	column.rotation.x = -0.4;
	mesh(
		column,
		new T.TorusGeometry(0.18, 0.014, 6, 20),
		finishes.plastic,
		0,
		0,
		0,
	);
	box(column, finishes.plastic, 0, 0, 0, 0.33, 0.05, 0.03);
}
