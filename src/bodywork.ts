import type * as T from "three";
import type { CarForm } from "./car-form.ts";
import type { Lamps } from "./lights.ts";
import {
	type Curve,
	type Detail,
	mirrored,
	outline,
	pick,
	type Spot,
} from "./panels.ts";
import { mesh, type Paint } from "./shapes.ts";

// What the body of a car and its fittings share while a car is being built.
export interface Bodywork {
	form: CarForm;
	paint: T.MeshStandardMaterial;
	lights: Partial<Lamps>;
	detail: Detail;
	fine: boolean; // for the learner's own car
	// Divide a curve into this many steps, or fewer on a simpler car.
	steps: (full: number) => number;
	// How the painted sides are divided. Lenses on top follow the same lines.
	columns: number[];
	rows: Curve[];
	shell: T.Group;
	bonnet: T.Group;
}

// Add a part of the right-hand side together with its twin. A car that is only
// cargo has no lamps, so their lenses are left out.
export function both(
	g: T.Object3D,
	material: Paint | undefined,
	geo: T.BufferGeometry,
) {
	single(g, material, geo);
	single(g, material, mirrored(geo));
}
export function single(
	g: T.Object3D,
	material: Paint | undefined,
	geo: T.BufferGeometry,
) {
	if (material) mesh(g, geo, material, 0, 0, 0);
}

// Corners are round, cut or sharp.
export const rounded = (
	detail: Detail,
	corners: Spot[],
	radius: number,
	at?: number,
) =>
	outline(corners, pick(detail, radius, radius, 0), at, pick(detail, 3, 1, 1));

export function faces({ form, detail }: Bodywork) {
	const { outer, shape, onNose, onTail } = form;
	const nose = (corners: Spot[], radius: number) =>
		rounded(
			detail,
			corners.map(([c, y]): Spot => [onNose(c), y]),
			radius,
			outer.from,
		);
	const tail = (corners: Spot[], radius: number) =>
		rounded(
			detail,
			corners.map(([c, y]): Spot => [onTail(c), y]),
			radius,
			outer.to,
		);
	const { front, back } = shape;
	return {
		lamp: nose(front.lamp, 0.03),
		grille: nose(front.grille, 0.03),
		intake: nose(front.intake, 0.03),
		vent: nose(front.vent, 0.03),
		cluster: tail(back.lamp, 0.03),
		recess: tail(back.recess, 0.02),
	};
}
