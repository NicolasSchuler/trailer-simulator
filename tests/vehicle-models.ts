import * as T from "three";
import type { Lamps } from "../src/lights.ts";

// Shared by the tests that build real vehicle meshes in Node. Only shapes and
// materials matter there, so nothing is painted onto the canvas textures.
const noop = () => {};
const context = new Proxy(
	{},
	{
		get: (_, name) =>
			name === "createRadialGradient" ? () => ({ addColorStop: noop }) : noop,
		set: () => true,
	},
);
Object.assign(globalThis, {
	document: { createElement: () => ({ getContext: () => context }) },
});
export const { vehicles, parkingModel, parkedTrailer } = await import(
	"../src/vehicles.ts"
);
export const { trafficVehicle } = await import("../src/traffic-vehicles.ts");

export type Lamp = keyof Lamps;
export interface Face {
	id: number;
	shape: T.Triangle;
	centre: T.Vector3;
	normal: T.Vector3;
}

// All triangles below some objects in one flat list, which keeps thousands of
// rays quick: a corner and the two edges that start there. Rays only meet the
// front of a triangle, as on the screen. Glass, halos and the soft shade on the
// ground are transparent and do not count.
export function solid(...roots: T.Object3D[]) {
	const list: number[] = [],
		materials: T.Material[] = [];
	const corners = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
	const [a, b, c] = corners;
	function add(part: T.Mesh, matrix: T.Matrix4) {
		const { index, attributes }: T.BufferGeometry = part.geometry;
		const count = index?.count ?? attributes.position.count;
		for (let i = 0; i < count; i += 3) {
			for (const [k, p] of corners.entries())
				p.fromBufferAttribute(
					attributes.position,
					index?.getX(i + k) ?? i + k,
				).applyMatrix4(matrix);
			b.sub(a);
			c.sub(a);
			list.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
			materials.push(part.material as T.Material);
		}
	}
	for (const root of roots) {
		root.updateWorldMatrix(true, true);
		root.traverse((part) => {
			if (!(part instanceof T.Mesh) || part.material.transparent) return;
			if (!(part instanceof T.InstancedMesh)) {
				add(part, part.matrixWorld);
				return;
			}
			for (let i = 0; i < part.count; i++) {
				const place = new T.Matrix4();
				part.getMatrixAt(i, place);
				add(part, place.premultiply(part.matrixWorld));
			}
		});
	}
	const flat = new Float64Array(list);
	function face(id: number): Face {
		const [a, b, c] = [0, 3, 6].map((k) =>
			new T.Vector3().fromArray(flat, 9 * id + k),
		);
		const shape = new T.Triangle(a, b.add(a), c.add(a));
		return {
			id,
			shape,
			centre: shape.getMidpoint(new T.Vector3()),
			normal: shape.getNormal(new T.Vector3()),
		};
	}
	// The first thing someone sees from one point in the direction of another.
	function look(eye: T.Vector3, at: T.Vector3) {
		const [dx, dy, dz] = at.clone().sub(eye).normalize();
		let nearest = Number.POSITIVE_INFINITY,
			hit = -1;
		for (let i = 0; i < flat.length; i += 9) {
			const ux = flat[i + 3],
				uy = flat[i + 4],
				uz = flat[i + 5],
				vx = flat[i + 6],
				vy = flat[i + 7],
				vz = flat[i + 8];
			const px = dy * vz - dz * vy,
				py = dz * vx - dx * vz,
				pz = dx * vy - dy * vx;
			const facing = ux * px + uy * py + uz * pz;
			if (facing < 1e-14) continue;
			const x = eye.x - flat[i],
				y = eye.y - flat[i + 1],
				z = eye.z - flat[i + 2];
			const u = x * px + y * py + z * pz;
			if (u < 0 || u > facing) continue;
			const qx = y * uz - z * uy,
				qy = z * ux - x * uz,
				qz = x * uy - y * ux;
			const v = dx * qx + dy * qy + dz * qz;
			if (v < 0 || u + v > facing) continue;
			const distance = (vx * qx + vy * qy + vz * qz) / facing;
			if (distance > 1e-6 && distance < nearest) {
				nearest = distance;
				hit = i / 9;
			}
		}
		return hit;
	}
	const pick = (wanted: (id: number) => boolean) =>
		materials.flatMap((_, id) => (wanted(id) ? [face(id)] : []));
	// The space taken up by all corners that meet a condition.
	function room(wanted: (corner: T.Vector3) => boolean = () => true) {
		const box = new T.Box3();
		for (let id = 0; id < materials.length; id++) {
			const { a, b, c } = face(id).shape;
			for (const corner of [a, b, c])
				if (wanted(corner)) box.expandByPoint(corner);
		}
		return box;
	}
	return {
		look,
		room,
		normal: (id: number) => face(id).normal,
		material: (id: number) => materials[id],
		made: (material: T.Material) => pick((id) => materials[id] === material),
		// Upright triangles with three equal sides of 17 cm that face back.
		triangles: () =>
			pick((id) =>
				[
					[3, 4, 5],
					[6, 7, 8],
				].every((side) => {
					const [x, y, z] = side.map((k) => flat[9 * id + k]);
					return (
						Math.abs(z) < 1e-6 && Math.abs(Math.hypot(x, y) - 0.173) < 0.003
					);
				}),
			).filter(({ normal }) => normal.z > 0),
	};
}

// The lenses of one vehicle, and whether a point of them can be seen.
export type Lit = ReturnType<typeof litModel>;
export function litModel(bank: Lamps, ...roots: T.Object3D[]) {
	const { look, material, made, triangles } = solid(...roots);
	const lenses = new Map<Lamp, Face[]>();
	return {
		look,
		triangles,
		lens(name: Lamp) {
			const known = lenses.get(name) ?? made(bank[name]);
			lenses.set(name, known);
			return known;
		},
		// How much of the part of a lens that faces the eye is not hidden. A few
		// points spread over the lens are enough.
		visible(lens: Face[], eye: T.Vector3) {
			const facing = lens
				.map((face) => {
					const view = eye.clone().sub(face.centre).normalize();
					const size = face.shape.getArea() * face.normal.dot(view);
					return { face, size };
				})
				.filter(({ size }) => size > 0)
				.filter((_, i, all) => i % Math.ceil(all.length / 6) === 0);
			let total = 0,
				seen = 0;
			for (const { face, size } of facing) {
				total += size;
				const first = look(eye, face.centre);
				if (first >= 0 && material(first) === material(face.id)) seen += size;
			}
			return total ? seen / total : 0;
		},
	};
}

// The halos below an object, and its lenses if the glow draws them. The glow
// follows the brightness of the lamps, which shows what belongs to which.
export function glowOf(bank: Lamps, root: T.Object3D) {
	const halos: { name: Lamp; centre: T.Vector3 }[] = [];
	const lenses = new T.Group();
	for (const part of root.getObjectsByProperty("renderOrder", 3)) {
		const { geometry, material, onBeforeRender } = part as T.Mesh;
		const { power } = (material as T.ShaderMaterial).uniforms;
		const position = geometry.getAttribute("position"),
			place = geometry.getAttribute("place"),
			index = Array.from(geometry.getIndex()?.array ?? []);
		for (const [name, lamp] of Object.entries(bank)) {
			for (const other of Object.values(bank))
				other.emissiveIntensity = other === lamp ? 1 : 0;
			(onBeforeRender as () => void)();
			const own = index.filter((i) => power.value[place.getW(i)]);
			// Halos have a radius and four corners, lenses have none.
			const lens = new T.BufferGeometry().setAttribute("position", position);
			lens.setIndex(own.filter((i) => !place.getZ(i)));
			lenses.add(new T.Mesh(lens, lamp));
			for (const i of new Set(own.filter((i) => place.getZ(i))))
				halos.push({
					name: name as Lamp,
					centre: new T.Vector3().fromBufferAttribute(position, i),
				});
		}
	}
	for (const lamp of Object.values(bank)) lamp.emissiveIntensity = 0;
	return { halos, lenses };
}
