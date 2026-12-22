import * as T from "three";
import { keepShared, layers } from "./shapes.ts";

// Soft darkness where something meets the ground. The shadow map only knows
// the sun, so without this, walls and vehicles seem to float in dull weather.
const material = keepShared(
	new T.MeshBasicMaterial({
		vertexColors: true,
		transparent: true,
		depthWrite: false,
		polygonOffset: true,
		polygonOffsetFactor: -1,
		polygonOffsetUnits: -1,
	}),
);
material.name = "Contact shade";

const cache = new Map<string, T.BufferGeometry>();
// Rings around a rounded rectangle, black in the middle and clear outside.
function skirt(
	width: number,
	length: number,
	spread: number,
	strength: number,
) {
	const key = [width, length, spread, strength]
		.map((v) => v.toFixed(2))
		.join("/");
	let geometry = cache.get(key);
	if (geometry) return geometry;
	const position: number[] = [],
		colour: number[] = [],
		index: number[] = [];
	const corners = 2,
		around = 4 * (corners + 1);
	const rings = [
		[-0.35, 1],
		[0.05, 0.72],
		[0.42, 0.28],
		[1, 0],
	];
	for (const [out, alpha] of rings)
		for (let i = 0; i < around; i++) {
			const quarter = Math.floor(i / (corners + 1)),
				a = ((quarter + (i % (corners + 1)) / corners) * Math.PI) / 2;
			const r = Math.max(0, out) * spread,
				inner = Math.min(0, out) * spread;
			const sx = quarter === 0 || quarter === 3 ? 1 : -1,
				sz = quarter < 2 ? 1 : -1;
			const x = Math.max(0, width / 2 + inner),
				z = Math.max(0, length / 2 + inner);
			position.push(sx * x + r * Math.cos(a), 0, sz * z + r * Math.sin(a));
			colour.push(0, 0, 0, alpha * strength);
		}
	for (let ring = 1; ring < rings.length; ring++)
		for (let i = 0; i < around; i++) {
			const a = (ring - 1) * around + i,
				b = (ring - 1) * around + ((i + 1) % around);
			index.push(a, b, a + around, b, b + around, a + around);
		}
	for (let i = 2; i < around; i++) index.push(0, i, i - 1);
	geometry = keepShared(new T.BufferGeometry());
	geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
	geometry.setAttribute("color", new T.Float32BufferAttribute(colour, 4));
	geometry.setIndex(index);
	cache.set(key, geometry);
	return geometry;
}

export function shade(
	parent: T.Object3D,
	x: number,
	z: number,
	width: number,
	length: number,
	options: {
		y?: number;
		yaw?: number;
		// Width of the soft edge in metres, and how dark the middle is.
		spread?: number;
		strength?: number;
	} = {},
) {
	const { y = 0.004, yaw = 0, spread = 0.6, strength = 0.75 } = options;
	const mesh = new T.Mesh(skirt(width, length, spread, strength), material);
	mesh.position.set(x, y, z);
	mesh.rotation.y = yaw;
	mesh.renderOrder = 1;
	// The mirrors do without it.
	mesh.layers.set(layers.detail);
	parent.add(mesh);
	return mesh;
}
