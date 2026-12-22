import * as T from "three";
import { group, mesh } from "./shapes.ts";

// An observer stands on the footpath at the inside of the junction.
// No gaze or real-world traffic assessment is inferred from this model.

// Height, half width, half depth, and the centre of one slice through a body.
type Slice = [y: number, rx: number, rz: number, x?: number, z?: number];

// A smooth skin over slices from the bottom to the top. `from` and `to` limit
// it to a part of the circumference in radians, with 0 at the front.
function skin(slices: Slice[], out = 0, from = 0, to = 2 * Math.PI) {
	const around = 18,
		position: number[] = [],
		index: number[] = [];
	for (const [row, [y, rx, rz, x = 0, z = 0]] of slices.entries())
		for (let i = 0; i <= around; i++) {
			const a = from + ((to - from) * i) / around;
			position.push(
				x + (rx + out) * Math.sin(a),
				y,
				z + (rz + out) * Math.cos(a),
			);
			if (!row || !i) continue;
			const b = row * (around + 1) + i,
				c = b - around - 1;
			index.push(c - 1, c, b, c - 1, b, b - 1);
		}
	const geometry = new T.BufferGeometry();
	geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
	geometry.setIndex(index);
	geometry.computeVertexNormals();
	// The first and the last column share an edge of a closed skin.
	const { normal } = geometry.attributes;
	if (to - from > 6.28)
		for (let row = 0; row < slices.length; row++) {
			const a = row * (around + 1),
				b = a + around;
			const n = new T.Vector3()
				.fromBufferAttribute(normal, a)
				.add(new T.Vector3().fromBufferAttribute(normal, b))
				.normalize();
			for (const i of [a, b]) normal.setXYZ(i, n.x, n.y, n.z);
		}
	return geometry;
}

const chest: Slice[] = [
	[0.87, 0.176, 0.128],
	[0.98, 0.168, 0.124],
	[1.1, 0.173, 0.128],
	[1.22, 0.187, 0.135],
	[1.33, 0.196, 0.132],
	[1.41, 0.176, 0.112],
	[1.46, 0.124, 0.085],
	[1.5, 0.066, 0.062],
];
const between = (low: number, high: number) =>
	chest.filter(([y]) => y >= low && y <= high);

function legs(g: T.Group) {
	for (const s of [-1, 1]) {
		const foot = group(g, s * 0.115, 0, 0);
		foot.rotation.y = s * 0.2;
		const shoe: Slice[] = [
			[0, 0.046, 0.135, 0, 0.05],
			[0.028, 0.05, 0.14, 0, 0.05],
			[0.06, 0.047, 0.122, 0, 0.038],
			[0.092, 0.044, 0.08, 0, 0.006],
			[0.13, 0.046, 0.056, 0, -0.006],
		];
		mesh(foot, skin(shoe), "#23211f", 0, 0, 0);
		const leg: Slice[] = [
			[0.075, 0.064, 0.074, 0.115, -0.004],
			[0.2, 0.062, 0.07, 0.113, -0.01],
			[0.36, 0.07, 0.08, 0.108, -0.014],
			[0.5, 0.068, 0.076, 0.103, 0.002],
			[0.66, 0.082, 0.09, 0.097, 0.004],
			[0.82, 0.092, 0.106, 0.086, 0],
			[0.9, 0.076, 0.094, 0.076, 0],
		];
		mesh(
			g,
			skin(leg.map(([y, rx, rz, x = 0, z]) => [y, rx, rz, s * x, z])),
			"#2b3340",
			0,
			0,
			0,
		);
	}
}

function arms(g: T.Group) {
	for (const s of [-1, 1]) {
		const side = (slices: Slice[]) =>
			skin(slices.map(([y, rx, rz, x = 0, z]) => [y, rx, rz, s * x, z]));
		const sleeve: Slice[] = [
			[0.885, 0.038, 0.042, 0.262, 0.062],
			[0.9, 0.043, 0.047, 0.262, 0.057],
			[1.02, 0.045, 0.05, 0.262, 0.026],
			[1.14, 0.049, 0.054, 0.254, 0],
			[1.27, 0.055, 0.062, 0.233, -0.004],
			[1.38, 0.057, 0.066, 0.205, 0],
			[1.43, 0.044, 0.056, 0.182, 0],
			[1.455, 0.016, 0.026, 0.165, 0],
		];
		mesh(g, side(sleeve), "#46566b", 0, 0, 0);
		const hand: Slice[] = [
			[0.705, 0.01, 0.018, 0.25, 0.098],
			[0.74, 0.018, 0.034, 0.253, 0.092],
			[0.8, 0.022, 0.043, 0.258, 0.082],
			[0.85, 0.022, 0.038, 0.262, 0.07],
			[0.9, 0.024, 0.028, 0.262, 0.058],
		];
		mesh(g, side(hand), "#c39474", 0, 0, 0);
	}
}

function head(g: T.Group) {
	const flesh = "#c39474",
		hair = "#3a2c22",
		cap = "#26364b";
	const face: Slice[] = [
		[1.45, 0.056, 0.06],
		[1.53, 0.052, 0.056],
		[1.546, 0.04, 0.052, 0, 0.022],
		[1.566, 0.054, 0.076, 0, 0.018],
		[1.61, 0.068, 0.089, 0, 0.01],
		[1.66, 0.074, 0.095, 0, 0.004],
		[1.72, 0.072, 0.094],
	];
	mesh(g, skin(face), flesh, 0, 0, 0);
	const back: Slice[] = [
		[1.585, 0.054, 0.06, 0, -0.012],
		[1.62, 0.073, 0.086, 0, -0.01],
		[1.72, 0.077, 0.097, 0, -0.004],
	];
	mesh(g, skin(back, 0, 1.45, 2 * Math.PI - 1.45), hair, 0, 0, 0);
	const crown: Slice[] = [
		[1.69, 0.079, 0.101],
		[1.73, 0.08, 0.102],
		[1.768, 0.069, 0.088],
		[1.792, 0.042, 0.054],
		[1.8, 0.002, 0.002],
	];
	mesh(g, skin(crown), cap, 0, 0, 0);
	const ball = new T.SphereGeometry(1, 12, 8);
	const lump = (
		colour: string,
		[x, y, z]: [number, number, number],
		size: [number, number, number],
	) => mesh(g, ball, colour, x, y, z).scale.set(...size);
	lump(cap, [0, 1.694, 0.112], [0.071, 0.008, 0.07]);
	lump(flesh, [0, 1.627, 0.1], [0.011, 0.019, 0.017]);
	for (const s of [-1, 1]) {
		lump(flesh, [s * 0.074, 1.635, -0.002], [0.01, 0.027, 0.017]);
		lump("#2a2320", [s * 0.029, 1.653, 0.092], [0.011, 0.006, 0.006]);
		lump(hair, [s * 0.03, 1.669, 0.092], [0.017, 0.004, 0.007]);
	}
}

// High-visibility vest with two rings and a strip over each shoulder.
function vest(g: T.Group) {
	const orange = "#e98327",
		tape = "#dfe4da";
	mesh(g, skin(between(0.87, 1.42), 0.012), orange, 0, 0, 0);
	const ring = (low: number, high: number) => {
		const at = (y: number): Slice => {
			const i = chest.findIndex(([top]) => top >= y);
			const [y0, x0, z0] = chest[i - 1],
				[y1, x1, z1] = chest[i];
			const t = (y - y0) / (y1 - y0);
			return [y, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
		};
		return [at(low), at(high)];
	};
	for (const y of [0.97, 1.1])
		mesh(g, skin(ring(y, y + 0.05), 0.0145), tape, 0, 0, 0);
	const upper = [...ring(1.15, 1.16).slice(0, 1), ...between(1.2, 1.42)];
	for (const middle of [0.62, -0.62, Math.PI - 0.62, Math.PI + 0.62])
		mesh(g, skin(upper, 0.0145, middle - 0.17, middle + 0.17), tape, 0, 0, 0);
}

export function observer(parent: T.Scene) {
	const g = group(parent, -5.89, 0.12, -5.99);
	legs(g);
	mesh(g, skin(chest), "#46566b", 0, 0, 0);
	arms(g);
	vest(g);
	head(g);
	return g;
}
