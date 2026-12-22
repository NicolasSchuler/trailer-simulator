import * as T from "three";
import { mix, smooth } from "./panels.ts";

// Small pictures of the real models for the garage. They are drawn right here,
// because a second graphics context would have to compile everything again.
// Vehicles stand on the lower edge, all to the same scale, and point right.
const up = new T.Vector3(0, 1, 0);
const viewer = new T.Vector3(0.8, 0.2, -0.56).normalize();
const across = new T.Vector3().crossVectors(up, viewer).normalize();
const above = new T.Vector3().crossVectors(viewer, across);
const sun = new T.Vector3(0.45, 0.8, -0.25).normalize();
const distance = 15;

// The light that leaves one corner of a surface: a bright sky above, a dull
// road below, both mirrored by gloss and metal.
function light(
	n: T.Vector3,
	height: number,
	[rough, metal]: number[],
	color: number[],
) {
	const facing = Math.max(0, n.dot(viewer));
	const blur = 0.06 + rough;
	const mirror = mix(0.09, 1, smooth(2 * facing * n.y - viewer.y, -blur, blur));
	const gloss = 0.04 + (1 - rough) * (1 - facing) ** 5;
	const day = 0.45 + 0.3 * n.y + 0.8 * Math.max(0, n.dot(sun));
	const shade = mix(1, mix(0.24, 1, smooth(height, 0, 0.75)), (1 - n.y) / 2);
	return color.map(
		(c) =>
			(shade * (c * (1 - metal) * day + mirror * mix(gloss, c, metal))) **
			(1 / 2.2),
	);
}

// Place on the picture, size as seen from here, and colour of every corner,
// 7 numbers each. The nearer something is, the larger it looks.
function corners(root: T.Object3D) {
	const list: number[] = [],
		index: number[] = [];
	const p = new T.Vector3(),
		n = new T.Vector3(),
		turn = new T.Matrix3();
	root.updateWorldMatrix(true, true);
	root.traverse((part) => {
		if (!(part instanceof T.Mesh) || !part.material.visible) return;
		const { geometry, material, matrixWorld } = part;
		const lit = material instanceof T.MeshStandardMaterial;
		if (!lit && !(material instanceof T.MeshBasicMaterial)) return;
		const { position, normal, color, surface }: T.BufferGeometry["attributes"] =
			geometry.attributes;
		const paint = material.color.toArray();
		turn.getNormalMatrix(matrixWorld);
		const first = list.length / 7;
		for (let i = 0; i < position.count; i++) {
			p.fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
			const size = distance / (distance - p.dot(viewer));
			list.push(size * p.dot(across), -size * p.dot(above), size);
			if (lit) {
				n.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
				const tone = color
					? [0, 1, 2].map((k) => color.getComponent(i, k))
					: paint;
				const finish = surface
					? [surface.getX(i), surface.getY(i)]
					: [0.1, 0.3];
				list.push(...light(n, p.y, finish, tone), 1);
			} else list.push(0, 0, 0, color.getW(i));
		}
		const { index: order } = geometry;
		for (let i = 0; i < (order?.count ?? position.count); i++)
			index.push(first + (order?.getX(i) ?? i));
	});
	return { list, index };
}

// Fills the pixels of a picture that is so many metres wide.
export function portrait(
	root: T.Object3D,
	width: number,
	height: number,
	metres: number,
) {
	const { list, index } = corners(root);
	const pixels = new Uint8ClampedArray(4 * width * height);
	const nearest = new Float32Array(width * height);
	let [left, right, low] = [distance, -distance, -distance];
	for (let i = 0; i < list.length; i += 7) {
		if (list[i + 6] < 1) continue;
		left = Math.min(left, list[i]);
		right = Math.max(right, list[i]);
		low = Math.max(low, list[i + 1]);
	}
	const scale = width / metres;
	const x = (i: number) => width / 2 + scale * (list[i] - (left + right) / 2),
		y = (i: number) => height + scale * (list[i + 1] - low - 0.2);
	for (let t = 0; t < index.length; t += 3) {
		const [a, b, c] = [7 * index[t], 7 * index[t + 1], 7 * index[t + 2]];
		const [ax, ay, bx, by, cx, cy] = [x(a), y(a), x(b), y(b), x(c), y(c)];
		const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
		if (area >= 0) continue; // it faces away
		const soft = list[a + 6] < 1;
		const bottom = Math.min(height, Math.ceil(Math.max(ay, by, cy))),
			end = Math.min(width, Math.ceil(Math.max(ax, bx, cx)));
		for (let v = Math.max(0, Math.floor(Math.min(ay, by, cy))); v < bottom; v++)
			for (
				let u = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
				u < end;
				u++
			) {
				const [dx, dy] = [u + 0.5 - ax, v + 0.5 - ay];
				const toB = (dx * (cy - ay) - dy * (cx - ax)) / area,
					toC = (dy * (bx - ax) - dx * (by - ay)) / area;
				if (toB < 0 || toC < 0 || toB + toC > 1) continue;
				const blend = (k: number) =>
					list[a + k] * (1 - toB - toC) + list[b + k] * toB + list[c + k] * toC;
				const near = blend(2),
					at = v * width + u;
				if (near < nearest[at]) continue;
				// Of two soft shadows on the ground the darker one counts.
				if (soft && 255 * blend(6) < pixels[4 * at + 3]) continue;
				nearest[at] = near;
				for (let k = 0; k < 4; k++) pixels[4 * at + k] = 255 * blend(3 + k);
			}
	}
	return pixels;
}
