import * as T from "three";
import { carShapes, type WheelDesign } from "./car-shapes.ts";
import { finishes, vehicleMaterials, weld } from "./finishes.ts";
import {
	type Detail,
	grid,
	mix,
	pick,
	type Spot,
	spread,
	turned,
} from "./panels.ts";
import { carOf, type Dimensions } from "./rig.ts";
import { keepShared, mesh, type Paint } from "./shapes.ts";

// Wheels are turned from a cross-section around the X axis. The outside of the
// wheel faces +X. All wheels of a kind share one geometry.
type WheelKind = WheelDesign | "trailer" | "lorry";
interface Spoke {
	count: number;
	twin: number; // spread of a pair, radians
	hub: number; // half the width at the hub and at the rim, metres
	tip: number;
	sweep: number; // how far the tip trails behind the hub, radians
	dish: number; // how deep the hub sits behind the rim
	finish: T.Material;
	side: T.Material;
}
const { alloy, satin, gloss, iron, plastic, chrome, dark } = finishes;
const spokes: Record<WheelKind, Spoke> = {
	twin: {
		count: 5,
		twin: 0.17,
		hub: 0.017,
		tip: 0.013,
		sweep: 0,
		dish: 0.026,
		finish: alloy,
		side: iron,
	},
	star: {
		count: 5,
		twin: 0,
		hub: 0.03,
		tip: 0.046,
		sweep: 0,
		dish: 0.02,
		finish: satin,
		side: gloss,
	},
	blade: {
		count: 10,
		twin: 0,
		hub: 0.012,
		tip: 0.02,
		sweep: 0.24,
		dish: 0.03,
		finish: alloy,
		side: gloss,
	},
	dish: {
		count: 8,
		twin: 0,
		hub: 0.036,
		tip: 0.05,
		sweep: 0,
		dish: 0.01,
		finish: satin,
		side: iron,
	},
	block: {
		count: 6,
		twin: 0,
		hub: 0.03,
		tip: 0.032,
		sweep: 0,
		dish: 0.036,
		finish: gloss,
		side: plastic,
	},
	trailer: {
		count: 0,
		twin: 0,
		hub: 0,
		tip: 0,
		sweep: 0,
		dish: 0.03,
		finish: satin,
		side: iron,
	},
	lorry: {
		count: 0,
		twin: 0,
		hub: 0,
		tip: 0,
		sweep: 0,
		dish: 0.05,
		finish: satin,
		side: iron,
	},
};

function tyre(
	g: T.Group,
	r: number,
	rim: number,
	w: number,
	sides: number,
	detail: Detail,
) {
	const half = w / 2;
	const wall = r - rim;
	// Sidewalls bulge over the rim. The shoulder rounds into the tread.
	const side = (s: number): Spot[] => [
		[s * (half - 0.012), rim - 0.004],
		[s * (half + 0.002), rim + 0.18 * wall],
		[s * (half + 0.004), rim + 0.45 * wall],
		[s * (half - 0.004), rim + 0.78 * wall],
		[s * (half - 0.014), r - 0.006],
	];
	const kept = pick(detail, [0, 1, 2, 3, 4], [0, 2, 4], [0, 4]);
	const flank = (s: number) => side(s).filter((_, i) => kept.includes(i));
	// From afar a plain disc closes the inner side.
	const inner: Spot[] =
		detail === "far" ? [[-half, 0.02], side(-1)[4]] : flank(-1);
	mesh(g, turned(inner, sides), finishes.rubber, 0, 0, 0);
	mesh(g, turned(flank(1).reverse(), sides), finishes.rubber, 0, 0, 0);
	mesh(
		g,
		turned(
			(
				[
					[-half + 0.014, r - 0.006],
					[-half + 0.034, r],
					[half - 0.034, r],
					[half - 0.014, r - 0.006],
				] as Spot[]
			).filter((_, i) => detail !== "far" || i % 3 === 0),
			sides,
		),
		finishes.tread,
		0,
		0,
		0,
	);
}

// One spoke: its face and both flanks, from the hub out to the rim.
function spoke(
	{ hub, tip, sweep, dish }: Spoke,
	turn: number,
	from: number,
	to: number,
	face: number,
	steps: number,
) {
	const front: T.Vector3[][] = [],
		flanks: T.Vector3[][] = [];
	for (const t of spread(0, 1, steps)) {
		const r = mix(from, to, t),
			half = mix(hub, tip, t),
			angle = turn + sweep * t * t;
		const x = face - dish * (1 - t) ** 2 - 0.004 * t;
		const at = (side: number, depth: number, wide = 1) => {
			const y = r,
				z = side * half * wide;
			return new T.Vector3(
				depth,
				y * Math.cos(angle) - z * Math.sin(angle),
				y * Math.sin(angle) + z * Math.cos(angle),
			);
		};
		front.push([at(1, x - 0.002), at(0, x), at(-1, x - 0.002)]);
		flanks.push([at(-1, x - 0.002), at(-1, x - 0.032, 1.15)]);
		flanks.push([at(1, x - 0.032, 1.15), at(1, x - 0.002)]);
	}
	return {
		face: grid(front),
		flanks: [
			grid(flanks.filter((_, i) => i % 2 === 0)),
			grid(flanks.filter((_, i) => i % 2 === 1)),
		],
	};
}
function rimAndDisc(
	g: T.Group,
	kind: WheelKind,
	rim: number,
	w: number,
	sides: number,
	detail: Detail,
) {
	const design = spokes[kind];
	const fine = detail === "full";
	const half = w / 2;
	// Profiles run outwards from the axle, as seen from the outside.
	const add = (material: Paint, profile: Spot[], n = sides) =>
		mesh(g, turned(profile.toReversed(), n), material, 0, 0, 0);
	// Polished lip, then the barrel behind it.
	const lip: Spot[] = [
		[half - 0.03, rim - 0.016],
		[half - 0.004, rim - 0.012],
		[half + 0.001, rim - 0.004],
		[half - 0.004, rim + 0.004],
	];
	const simple = detail === "far";
	if (!simple) add(design.finish, lip);
	else if (design.count) add(design.finish, [lip[1], lip[3]]);
	if (!simple)
		add(design.side, [
			[-half + 0.03, rim - 0.022],
			[half - 0.03, rim - 0.016],
		]);
	// Seen from under the vehicle a dark plate closes the wheel.
	const plate: Spot[] = [
		[0.034 - half, 0.01],
		[0.034 - half, rim - 0.014],
		[0.012 - half, rim - 0.004],
	];
	if (!simple) mesh(g, turned(plate, sides), dark, 0, 0, 0);
	const back = half - pick(detail, 0.085, 0.085, 0.045);
	if (!simple || design.count)
		add(dark, [
			[back - 0.004, 0.02],
			simple ? [half - 0.012, rim - 0.008] : [back - 0.004, rim - 0.02],
		]);
	if (fine && design.count) {
		// Ventilated brake disc behind the spokes.
		const r = Math.min(0.165, rim - 0.04);
		add(iron, [
			[back + 0.012, 0.075],
			[back + 0.012, r],
			[back + 0.002, r],
		]);
		add(plastic, [
			[back + 0.03, 0.04],
			[back + 0.03, 0.07],
			[back + 0.012, 0.076],
		]);
	}
	const face = half - 0.006;
	if (design.count) {
		const pairs = design.twin ? [-design.twin, design.twin] : [0];
		for (let i = 0; i < design.count; i++)
			for (const offset of pairs) {
				const turn = (2 * Math.PI * i) / design.count + offset;
				const part = spoke(
					design,
					turn,
					0.045,
					rim - 0.012,
					face,
					fine ? 4 : 1,
				);
				mesh(g, part.face, design.finish, 0, 0, 0);
				if (fine)
					for (const flank of part.flanks) mesh(g, flank, design.side, 0, 0, 0);
			}
	} else steelDisc(g, design, rim, face, sides, detail);
	hub(g, design, face, detail);
}

// Pressed steel: a domed disc with a ring of holes.
function steelDisc(
	g: T.Group,
	{ dish, finish }: Spoke,
	rim: number,
	face: number,
	sides: number,
	detail: Detail,
) {
	const profile: Spot[] = [
		[face - 0.034, rim - 0.014],
		[face - 0.012, 0.8 * rim],
		[face - 0.004, 0.62 * rim],
		[face - dish, 0.5 * rim],
		[face - dish, 0.03],
	];
	const far: Spot[] = [[face + 0.004, rim + 0.004], ...profile.slice(2)];
	mesh(g, turned(pick(detail, profile, profile, far), sides), finish, 0, 0, 0);
	const holes = pick(detail, 10, 6, 0);
	for (let i = 0; i < holes; i++) {
		const a = (2 * Math.PI * i) / holes;
		const hole = mesh(
			g,
			new T.CircleGeometry((0.84 * rim) / holes, holes),
			dark,
			face - 0.0015,
			0.72 * rim * Math.cos(a),
			0.72 * rim * Math.sin(a),
		);
		hole.rotation.y = Math.PI / 2;
	}
}

function hub(
	g: T.Group,
	{ dish, count, finish }: Spoke,
	face: number,
	detail: Detail,
) {
	const x = face - dish;
	const n = pick(detail, 20, 8, 5);
	const cap: Spot[] = [
		[x - 0.02, 0.064],
		[x, 0.058],
		[x + 0.002, 0.03],
		[x + 0.01, 0.026],
		[x + 0.012, 0],
	];
	mesh(
		g,
		turned(pick(detail, cap, cap, [cap[1], cap[4]]), n),
		count ? finish : satin,
		0,
		0,
		0,
	);
	if (detail === "far") return;
	mesh(
		g,
		turned(
			[
				[x + 0.0135, 0.021],
				[x + 0.0145, 0],
			] as Spot[],
			n,
		),
		gloss,
		0,
		0,
		0,
	);
	if (detail !== "full") return;
	for (let i = 0; i < 5; i++) {
		const a = (2 * Math.PI * (i + 0.5)) / 5;
		mesh(
			g,
			turned(
				[
					[0.008, 0],
					[0.008, 0.007],
					[-0.004, 0.008],
				].reverse() as Spot[],
				6,
			),
			chrome,
			x,
			0.044 * Math.cos(a),
			0.044 * Math.sin(a),
		);
	}
}

const wide = new Set<WheelKind>(["blade", "block"]);
export const wheelWidth = (kind: WheelKind) =>
	kind === "trailer" ? 0.169 : wide.has(kind) ? 0.235 : 0.21;
const cache = new Map<string, T.BufferGeometry>();
export function wheelGeometry(
	kind: WheelKind,
	radius: number,
	width: number,
	detail: Detail = "full",
) {
	const key = [kind, radius, width, detail].join("/");
	let geo = cache.get(key);
	if (!geo) {
		const g = new T.Group();
		const sides = pick(detail, 40, 14, kind === "lorry" ? 14 : 11);
		const rim =
			kind === "block"
				? radius * 0.62
				: kind === "trailer" || kind === "lorry"
					? radius * 0.6
					: radius * 0.69;
		tyre(g, radius, rim, width, sides, detail);
		rimAndDisc(g, kind, rim, width, sides, detail);
		weld(g, { spinning: true });
		geo = keepShared((g.children[0] as T.Mesh).geometry);
		cache.set(key, geo);
	}
	return geo;
}

export interface WheelPlan {
	geometry: T.BufferGeometry;
	radius: number;
	places: [x: number, z: number][];
}
// In the order of the simulation: left before right, rear before front.
export function carWheels(d: Dimensions, detail: Detail): WheelPlan {
	const { halfTrack, tyreRadius } = carOf(d);
	const { wheel } = carShapes[d.car ?? "estate"];
	return {
		geometry: wheelGeometry(wheel, tyreRadius, wheelWidth(wheel), detail),
		radius: tyreRadius,
		places: [-1, 1].flatMap((s): [number, number][] => [
			[s * halfTrack, 0],
			[s * halfTrack, -d.wheelbase],
		]),
	};
}
// Wheels of a car that never moves.
export function fixedWheels(
	parent: T.Object3D,
	{ geometry, radius, places }: WheelPlan,
) {
	for (const [x, z] of places)
		mesh(parent, geometry, vehicleMaterials.solid, x, radius, z).rotation.y =
			x < 0 ? Math.PI : 0;
}

// All wheels of a vehicle are drawn together. Each one rolls and steers through
// its own hub, whose position is the middle of the wheel.
const flipped = new T.Matrix4().makeRotationY(Math.PI);
export class WheelSet extends T.InstancedMesh {
	readonly hubs: T.Object3D[];
	private place = new T.Matrix4();
	constructor({ geometry, radius, places }: WheelPlan) {
		super(geometry, vehicleMaterials.solid, places.length);
		this.castShadow = this.receiveShadow = true;
		this.hubs = places.map(([x, z]) => {
			const hub = new T.Object3D();
			hub.position.set(x, radius, z);
			return hub;
		});
		this.turn();
	}
	private turn() {
		const { array } = this.instanceMatrix;
		this.hubs.forEach((hub, i) => {
			hub.updateMatrix();
			this.place.copy(hub.matrix);
			// The outside of a wheel on the left faces the other way.
			if (hub.position.x < 0) this.place.multiply(flipped);
			const same = this.place.elements.every(
				(v, k) => array[16 * i + k] === Math.fround(v),
			);
			if (same) return;
			this.setMatrixAt(i, this.place);
			this.instanceMatrix.needsUpdate = true;
		});
	}
	override updateMatrixWorld(force?: boolean) {
		this.turn();
		super.updateMatrixWorld(force);
	}
}
