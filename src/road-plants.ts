import * as T from "three";
import { plant, tufts } from "./foliage.ts";
import type { Layout } from "./road-layout.ts";
import type { Fence } from "./road-village-plan.ts";

// Trees, hedges and tall grass. Close to the eye the plants come in small
// squares, which turn into full models one by one. Further away one large
// square of flat pictures takes over, so a whole valley needs a few draw calls.
const small = 80,
	large = 480;
const close = 430; // metres from the eye to the middle of a large square

const squareOf = (at: { x: number; z: number }) =>
	`${Math.floor(at.x / large)}/${Math.floor(at.z / large)}`;

interface Square {
	x: number;
	z: number;
	near: T.Object3D[];
	far: T.Object3D[];
}

export class Plants {
	// The flat pictures of whole squares.
	readonly distant: T.Mesh[] = [];
	private squares: Square[] = [];
	constructor(parent: T.Object3D, layout: Layout) {
		const all = [
			...layout.plants,
			...layout.village.fences.flatMap(clippedHedge),
		];
		const near = plant(parent, all, { cell: small }),
			far = plant(parent, all, { cell: large, distant: true });
		const squares = new Map<string, Square>();
		for (const cell of far.children) {
			const { x, z } = cell.position;
			squares.set(squareOf(cell.position), { x, z, near: [], far: [cell] });
		}
		for (const cell of near.children)
			squares.get(squareOf(cell.position))?.near.push(cell);
		this.squares.push(...squares.values());
		const woods = plant(parent, layout.woods, { cell: 960, distant: true });
		for (const pictures of [far, woods])
			pictures.traverse((o) => {
				if (o instanceof T.Mesh) this.distant.push(o);
			});
		tufts(parent, layout.tufts, 48);
	}
	update(eye: T.Vector3) {
		for (const { x, z, near, far } of this.squares) {
			const here = Math.hypot(eye.x - x, eye.z - z) < close;
			if (near[0]?.visible === here && far[0].visible !== here) continue;
			for (const cell of near) cell.visible = here;
			for (const cell of far) cell.visible = !here;
		}
	}
}

function clippedHedge({ from, to, kind }: Fence) {
	if (kind !== "hedge") return [];
	const length = Math.hypot(to.x - from.x, to.z - from.z);
	const n = Math.max(1, Math.round(length));
	return Array.from({ length: n }, (_, i) => {
		const t = (i + 0.5) / n;
		return {
			kind,
			x: from.x + t * (to.x - from.x),
			y: from.y + t * (to.y - from.y) - 0.03,
			z: from.z + t * (to.z - from.z),
			height: 1.25 + 0.06 * (i % 3),
			yaw: Math.atan2(from.z - to.z, to.x - from.x),
		};
	});
}
