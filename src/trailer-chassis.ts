import * as T from "three";
import { finishes } from "./finishes.ts";
import { towBallHeight } from "./head.ts";
import type { Lamps } from "./lights.ts";
import {
	block,
	grid,
	inside,
	mirrored,
	type Spot,
	spread,
	turned,
} from "./panels.ts";
import { plateMaterial } from "./plates.ts";
import { trailerProfiles } from "./profile.ts";
import {
	axleOffset,
	body,
	type Dimensions,
	trailerHalfTrack,
	trailerTyreRadius,
} from "./rig.ts";
import { box, cylinder, group, mesh, type Paint, rod, vec } from "./shapes.ts";

// Everything below the body: frame, guards, lighting board and drawbar. Local
// Z increases towards the back, measured from the axle or the tandem's middle.
export interface Frame {
	deck: number; // top of the frame
	open: boolean; // it shows between the wheels
	wall: number; // from the rear end to the wall that carries the reflectors
}
export interface Trailer extends Frame {
	g: T.Group;
	d: Dimensions;
	lamps: Lamps;
	front: number;
	back: number;
	length: number;
	middle: number;
	width: number; // bodywork
	height: number;
}
export function trailerPlan(
	g: T.Group,
	d: Dimensions,
	lamps: Lamps,
	frame: Frame,
): Trailer {
	const { boxFront, boxBack } = body(d);
	return {
		...frame,
		g,
		d,
		lamps,
		front: -boxFront,
		back: boxBack,
		length: boxFront + boxBack,
		middle: (boxBack - boxFront) / 2,
		width: d.width - 0.096,
		height: d.height ?? trailerProfiles[d.trailerType ?? "box"].d.height,
	};
}

// A beam or cover with softened edges.
export function slab(
	g: T.Object3D,
	material: Paint,
	x: number,
	y: number,
	z: number,
	w: number,
	h: number,
	l: number,
	bevel = Math.min(w, h, l) * 0.2,
) {
	return mesh(g, block(w, h, l, bevel), material, x, y, z);
}
export function pair(g: T.Object3D, material: Paint, geo: T.BufferGeometry) {
	mesh(g, geo, material, 0, 0, 0);
	mesh(g, mirrored(geo), material, 0, 0, 0);
}

// The light of a lamp on top of its dull lens.
export function shine(
	g: T.Object3D,
	lamp: T.Material,
	x: number,
	y: number,
	z: number,
	w: number,
	h: number,
	forward = false,
) {
	const lit = mesh(g, new T.PlaneGeometry(w, h), lamp, x, y, z);
	if (forward) lit.rotation.y = Math.PI;
}

export function chassis(t: Trailer) {
	const { g, d, front, back, middle, length, width, deck } = t;
	const beam = width / 2 - 0.254;
	// Two steel sections carry the floor.
	for (const s of [-1, 1])
		box(
			g,
			finishes.zinc,
			s * beam,
			deck - 0.05,
			middle - 0.02,
			0.044,
			0.1,
			length - 0.14,
		);
	for (const z of spread(front + 0.09, back - 0.14, 4))
		slab(g, finishes.zinc, 0, deck - 0.05, z, width - 0.4, 0.075, 0.045);
	// Rubber torsion axles hang below the frame on short arms.
	const span = axleOffset(d);
	for (const axle of span ? [-span, span] : [0])
		for (const s of [-1, 1]) {
			const x = s * (trailerHalfTrack(d) - 0.15);
			rod(
				g,
				finishes.iron,
				vec(x, deck - 0.12, axle - 0.13),
				vec(x, trailerTyreRadius, axle),
				0.034,
				8,
			);
		}
	guards(t, span);
	for (const s of [-1, 1])
		for (const z of [front + 0.104, back - 0.123]) {
			const x = (s * width) / 2;
			box(g, finishes.plastic, x + s * 0.02, 0.592, z, 0.024, 0.07, 0.126);
			box(g, finishes.amberLens, x + s * 0.034, 0.592, z, 0.008, 0.05, 0.1);
			box(g, t.lamps.side, x + s * 0.0355, 0.592, z, 0.008, 0.05, 0.1);
		}
	// A closed floor also keeps sunlight out of the body's shadow.
	if (!t.open)
		box(g, finishes.dark, 0, deck, middle, width - 0.05, 0.02, length - 0.16);
}

// Pressed guards run around one or two wheels on each side.
function guards({ g, d }: Trailer, span: number) {
	const radius = trailerTyreRadius + 0.034;
	const arc = (axle: number, from: number, to: number) =>
		spread(from, to, 7).map((a) => ({ axle, a }));
	const path = [...arc(-span, -1.28, 0), ...arc(span, 0, 1.28)];
	const inner = trailerHalfTrack(d) - 0.115,
		outer = d.width / 2 - 0.003;
	const section: Spot[] = [
		[inner, 0],
		[outer - 0.016, 0],
		[outer - 0.004, -0.004],
		[outer, -0.016],
		[outer, -0.052],
	];
	const cover = grid(
		path.map(({ axle, a }) =>
			section.map(([x, drop]) =>
				vec(
					x,
					trailerTyreRadius + (radius + drop) * Math.cos(a),
					axle + (radius + drop) * Math.sin(a),
				),
			),
		),
	);
	pair(g, finishes.coarse, inside(cover));
	pair(g, finishes.dark, cover);
	const flap = halfFlap(outer - inner);
	for (const s of [-1, 1])
		mesh(
			g,
			flap,
			finishes.rubber,
			(s * (inner + outer)) / 2,
			0.25,
			span + radius * 0.96 + 0.02,
		);
}
const halfFlap = (width: number) => block(width - 0.02, 0.27, 0.012, 0.003);

// How far the lamps are from the middle of the board: a unit at each end, and
// one rear fog lamp left of the plate.
function lampPlaces(d: Dimensions) {
	const unit = (d.width - 0.06) / 2 - 0.22;
	return {
		unit,
		indicator: unit + 0.129,
		brake: unit + 0.008,
		reverse: unit - 0.121,
		fog: Math.min(0.443, unit - 0.285),
	};
}
// The middle of a lamp at the back, seen from the axle.
export function lampSpot(
	d: Dimensions,
	lamp: keyof Lamps,
	side: number,
): [x: number, y: number, z: number] {
	const at = lampPlaces(d);
	const z = body(d).boxBack;
	switch (lamp) {
		case "tail":
			return [side * at.unit, 0.539, z];
		case "brake":
			return [side * at.brake, 0.468, z];
		case "reverse":
			return [side * at.reverse, 0.468, z];
		case "fog":
			return [-at.fog, 0.472, z];
		case "left":
			return [-at.indicator, 0.468, z];
		case "right":
			return [at.indicator, 0.468, z];
		default:
			return [0, 0.491, z];
	}
}

// Multi-function lamps, reflectors and the number plate.
export function lightBoard({ g, d, lamps, back, open, wall }: Trailer) {
	const w = d.width - 0.06;
	const places = lampPlaces(d);
	const { unit } = places;
	const board = group(g, 0, 0, back - 0.11);
	slab(board, finishes.zinc, 0, 0.484, 0.028, w, 0.19, 0.06, 0.01);
	for (const s of [-1, 1]) {
		const x = unit * s;
		triangle(board, x, 0.77, 0.11 - wall);
		if (open) slab(board, finishes.zinc, x, 0.68, 0.05, 0.06, 0.28, 0.02);
		slab(board, finishes.plastic, x, 0.489, 0.068, 0.397, 0.169, 0.05, 0.012);
		const indicator = s < 0 ? lamps.left : lamps.right;
		const lens = (
			dull: T.Material,
			lit: T.Material,
			at: number,
			y: number,
			wide: number,
			high: number,
		) => {
			slab(board, dull, s * at, y, 0.096, wide, high, 0.02, 0.006);
			shine(board, lit, s * at, y, 0.108, wide - 0.012, high - 0.012);
		};
		lens(finishes.redLens, lamps.tail, unit, 0.539, 0.37, 0.042);
		lens(finishes.amberLens, indicator, places.indicator, 0.468, 0.11, 0.086);
		lens(finishes.redLens, lamps.brake, places.brake, 0.468, 0.124, 0.086);
		lens(
			finishes.clearLens,
			lamps.reverse,
			places.reverse,
			0.468,
			0.106,
			0.086,
		);
		// Lamps at both ends of the number plate.
		box(board, finishes.plastic, s * 0.291, 0.496, 0.078, 0.028, 0.08, 0.05);
		box(board, finishes.frosted, s * 0.281, 0.496, 0.1, 0.016, 0.06, 0.012);
		shine(board, lamps.plate, s * 0.281, 0.496, 0.108, 0.014, 0.056);
		sideIndicator(board, s, d.width / 2 - 0.008, indicator, open);
	}
	// One rear fog lamp, left of the plate.
	const fog = group(board, -places.fog, 0.472, 0);
	slab(fog, finishes.plastic, 0, 0, 0.07, 0.162, 0.102, 0.046, 0.01);
	slab(fog, finishes.redLens, 0, 0, 0.094, 0.143, 0.082, 0.02, 0.006);
	shine(fog, lamps.fog, 0, 0, 0.106, 0.132, 0.072);
	box(board, finishes.plastic, 0, 0.491, 0.066, 0.545, 0.132, 0.024);
	mesh(
		board,
		new T.PlaneGeometry(0.52, 0.11),
		plateMaterial("KA", "TR 820"),
		0,
		0.491,
		0.0835,
	);
}

// A small lamp at the outer edge repeats the indicator. The driver can see it
// in the mirror, where the lamps at the back are out of sight.
const outside = new T.BoxGeometry(0.03, 0.05, 0.072);
{
	// Its light leaves sideways and to the front.
	const faces = Array.from(outside.getIndex()?.array ?? []);
	outside.setIndex([...faces.slice(0, 6), ...faces.slice(30)]);
}
const repeaters = { left: mirrored(outside), right: outside };
function sideIndicator(
	board: T.Object3D,
	side: number,
	edge: number,
	lamp: T.Material,
	open: boolean,
) {
	const y = 0.7,
		z = -0.05;
	const x = side * (edge - 0.015);
	slab(board, finishes.plastic, side * (edge - 0.03), y, z, 0.03, 0.07, 0.092);
	slab(board, finishes.amberLens, x, y, z, 0.028, 0.048, 0.07, 0.006);
	mesh(board, side < 0 ? repeaters.left : repeaters.right, lamp, x, y, z);
	if (open)
		slab(
			board,
			finishes.zinc,
			side * (edge - 0.045),
			0.62,
			z,
			0.03,
			0.24,
			0.02,
		);
}

// The red reflector that only trailers have.
export function triangle(g: T.Object3D, x: number, y: number, z: number) {
	const layer = (radius: number, material: T.Material, out: number) => {
		const corners = [90, 210, 330].map((angle) => {
			const a = (angle / 180) * Math.PI;
			return new T.Vector2(radius * Math.cos(a), radius * Math.sin(a));
		});
		const shape = new T.ShapeGeometry(new T.Shape(corners));
		return mesh(g, shape, material, x, y, z + out);
	};
	layer(0.112, finishes.white, 0);
	layer(0.1, finishes.reflector, 0.004);
	layer(0.112, finishes.dark, -0.002).rotation.y = Math.PI;
}

// A folding ring for straps.
export function lashing(g: T.Object3D, x: number, y: number, z: number) {
	const ring = mesh(
		g,
		new T.TorusGeometry(0.036, 0.006, 4, 9),
		finishes.satin,
		x,
		y,
		z,
	);
	ring.rotation.y = Math.PI / 2;
	box(g, finishes.zinc, x, y + 0.032, z, 0.014, 0.022, 0.05);
}

const bellows = turned(
	[
		[-0.085, 0.03],
		...spread(0, 10, 20).map(
			(i): Spot => [
				-0.085 + 0.017 * i,
				0.054 + 0.0016 * i + (Math.round(2 * i) % 2 ? 0.009 : 0),
			],
		),
		[0.085, 0.03],
	],
	14,
).rotateY(-Math.PI / 2);
const tyre = turned(
	[
		[-0.034, 0.03],
		[-0.034, 0.076],
		[-0.022, 0.09],
		[0.022, 0.09],
		[0.034, 0.076],
		[0.034, 0.03],
	],
	18,
);

// Everything at the hitch that a learner changes or looks at.
export interface HitchState {
	joined: boolean; // the coupling sits on the ball
	locked: boolean;
	raised: boolean; // the jockey wheel
	secured: boolean; // the breakaway cable is hooked onto the car
	plugged: boolean;
	braked: boolean; // the parking brake holds the trailer
	chocked: boolean;
}
export const readyForTheRoad: HitchState = {
	joined: true,
	locked: true,
	raised: true,
	secured: true,
	plugged: true,
	braked: false,
	chocked: false,
};
export type HitchPart =
	"lever" | "coupling" | "lock" | "cable" | "plug" | "jockey" | "brakes";
// The middle of a part and the room around it in metres. It is given in the axes
// of the group that carries the part, so it moves along.
interface PartSpot {
	on: T.Object3D;
	at: readonly [x: number, y: number, z: number];
	room: number;
}

// The drawbar and everything a learner operates when coupling, with a function
// that shows the state of its moving parts and one that finds them.
export function drawbar(g: T.Group, d: Dimensions) {
	const hitch = group(g, 0, 0, -d.drawbar);
	const fixed = group(hitch);
	for (const s of [-1, 1]) {
		const beam = slab(
			fixed,
			finishes.zinc,
			s * 0.394,
			0.435,
			1.14,
			0.07,
			0.11,
			1.61,
			0.012,
		);
		beam.rotation.y = s * 0.52;
	}
	cylinder(fixed, finishes.zinc, 0, 0.443, 0.37, 0.042, 0.52, 14).rotation.x =
		Math.PI / 2;
	slab(fixed, finishes.zinc, 0, 0.443, 0.5, 0.15, 0.13, 0.2, 0.014);
	const lever = group(hitch, -0.074, 0.46, 0.56);
	if (d.braked ?? trailerProfiles[d.trailerType ?? "box"].d.braked) {
		mesh(fixed, bellows, finishes.rubber, 0, 0.444, 0.265);
		// Handbrake lever with its gas strut.
		const steel = vec(-0.046, 0.26, -0.298);
		rod(lever, finishes.zinc, vec(0, 0, 0), steel, 0.014, 8);
		const grip = [vec(-0.038, 0.21, -0.244), vec(-0.072, 0.296, -0.378)];
		rod(lever, finishes.plastic, grip[0], grip[1], 0.02, 8);
		const strut = [vec(0.014, -0.03, -0.14), vec(-0.016, 0.1, -0.12)];
		rod(lever, finishes.plastic, strut[0], strut[1], 0.012, 6);
	}
	// Pressed steel coupling head over the ball.
	slab(
		fixed,
		finishes.satin,
		0,
		towBallHeight + 0.022,
		0.06,
		0.092,
		0.08,
		0.2,
		0.022,
	);
	slab(
		fixed,
		finishes.satin,
		0,
		towBallHeight + 0.012,
		-0.012,
		0.082,
		0.062,
		0.084,
		0.026,
	);
	box(fixed, finishes.green, 0.047, 0.482, 0.052, 0.006, 0.016, 0.034);
	// The locking lever lies on the coupling and lifts at its front end. A plate
	// on its axle then covers the green mark.
	const latch = group(hitch, 0, 0.516, 0.1);
	slab(latch, finishes.red, 0, 0, -0.1, 0.046, 0.022, 0.2, 0.008);
	slab(latch, finishes.red, 0, -0.012, -0.2, 0.062, 0.03, 0.03, 0.009);
	const cover = box(
		latch,
		finishes.satin,
		0.049,
		-0.058,
		-0.009,
		0.007,
		0.022,
		0.04,
	);
	cover.rotation.x = -0.8;
	const jockey = group(hitch, 0.154, 0, 0.592);
	cylinder(jockey, finishes.zinc, 0, 0.53, 0, 0.03, 0.57, 14);
	cylinder(jockey, finishes.satin, 0, 0.45, 0, 0.037, 0.12, 14);
	slab(jockey, finishes.zinc, 0, 0.24, 0.02, 0.1, 0.05, 0.09, 0.012);
	for (const s of [-1, 1])
		box(jockey, finishes.zinc, s * 0.044, 0.2, 0.03, 0.006, 0.1, 0.05);
	mesh(jockey, tyre, finishes.rubber, 0, 0.178, 0.043);
	cylinder(
		jockey,
		finishes.satin,
		0,
		0.178,
		0.043,
		0.036,
		0.072,
		12,
	).rotation.z = Math.PI / 2;
	box(jockey, finishes.satin, 0.05, 0.822, 0, 0.12, 0.012, 0.02);
	cylinder(jockey, finishes.plastic, 0.102, 0.852, 0, 0.014, 0.075, 8);
	const cable = (radius: number, material: Paint, ...points: T.Vector3[]) => {
		const own = group(hitch);
		const curve = new T.CatmullRomCurve3(points);
		mesh(own, new T.TubeGeometry(curve, 18, radius, 6), material, 0, 0, 0);
		return own;
	};
	const leash = [0.006, finishes.red, vec(-0.05, 0.43, 0.47)] as const;
	const lead = [0.011, finishes.plastic, vec(0.06, 0.46, 0.487)] as const;
	const hooked = cable(
		...leash,
		vec(-0.1, 0.29, 0.224),
		vec(-0.11, 0.3, -0.02),
		vec(-0.05, 0.36, -0.13),
	);
	const plugged = cable(
		...lead,
		vec(0.13, 0.3, 0.26),
		vec(0.15, 0.24, -0.02),
		vec(0.12, 0.33, -0.17),
	);
	const plug = [finishes.frosted, 0, 0, 0, 0.026, 0.08, 10] as const;
	const inSocket = cylinder(plugged, ...plug);
	inSocket.position.set(0.127, 0.31, -0.14);
	inSocket.rotation.x = -0.95;
	// Without the car both hang from the drawbar, with hook and plug at the end.
	const loose = cable(
		...leash,
		vec(-0.11, 0.38, 0.42),
		vec(-0.13, 0.24, 0.39),
		vec(-0.125, 0.12, 0.38),
	);
	mesh(
		loose,
		new T.TorusGeometry(0.02, 0.005, 5, 10),
		finishes.chrome,
		-0.125,
		0.096,
		0.38,
	).rotation.y = Math.PI / 2;
	const unplugged = cable(
		...lead,
		vec(0.12, 0.42, 0.4),
		vec(0.15, 0.27, 0.3),
		vec(0.14, 0.16, 0.27),
	);
	cylinder(unplugged, ...plug).position.set(0.14, 0.12, 0.267);
	const show = (part: T.Object3D, visible: boolean) =>
		part.traverse((o) => {
			o.visible = visible;
		});
	return {
		hitch,
		// These move or disappear on their own.
		parts: [fixed, lever, latch, jockey, hooked, plugged, loose, unplugged],
		pose(is: HitchState) {
			hitch.position.y = is.joined ? 0 : 0.076;
			// Wound up all the way, the wheel clears every kerb.
			jockey.position.y = is.raised ? 0.1 : -0.087 - hitch.position.y;
			latch.rotation.x = is.locked ? 0.06 : 0.8;
			lever.rotation.x = is.braked ? 0 : -0.58;
			show(hooked, is.secured);
			show(loose, !is.secured);
			show(plugged, is.plugged);
			show(unplugged, !is.plugged);
		},
		spots: (): Record<HitchPart, PartSpot> => ({
			lever: { on: lever, at: [-0.05, 0.24, -0.3], room: 0.15 },
			coupling: { on: hitch, at: [0, 0.46, 0.02], room: 0.14 },
			lock: { on: latch, at: [0, 0, -0.12], room: 0.14 },
			cable: hooked.visible
				? { on: hooked, at: [-0.1, 0.3, 0.19], room: 0.15 }
				: { on: loose, at: [-0.125, 0.2, 0.4], room: 0.15 },
			plug: plugged.visible
				? { on: plugged, at: [0.127, 0.3, -0.12], room: 0.12 }
				: { on: unplugged, at: [0.14, 0.18, 0.28], room: 0.14 },
			jockey: { on: jockey, at: [0, 0.18, 0.043], room: 0.15 },
			brakes: { on: hitch, at: [0, 0.444, 0.29], room: 0.15 },
		}),
	};
}

// Two wedges hold the left wheel, one from each side.
export function wheelChocks(g: T.Group, d: Dimensions) {
	const wedge: Spot[] = [
		[0.09, 0],
		[0.147, 0.032],
		[0.2, 0.075],
		[0.246, 0.125],
		[0.262, 0.128],
		[0.37, 0],
	];
	const shape = new T.Shape(wedge.map(([z, y]) => new T.Vector2(z, y)));
	const solid = new T.ExtrudeGeometry(shape, {
		depth: 0.15,
		bevelEnabled: false,
	}).translate(0, 0, -0.075);
	const span = axleOffset(d);
	for (const side of [-1, 1])
		mesh(
			g,
			solid,
			finishes.yellow,
			-trailerHalfTrack(d),
			0.004,
			side * span,
		).rotation.y = (-side * Math.PI) / 2;
}
