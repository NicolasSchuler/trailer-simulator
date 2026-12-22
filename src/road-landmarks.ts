import * as T from "three";
import type { Corner, Masonry } from "./masonry.ts";
import type { Site } from "./road-land.ts";
import type { Layout } from "./road-layout.ts";

// Wind turbines, a power line and bales of straw: things that show from afar
// how far one has come.

const hub = 104,
	blade = 52;

export class Turbines {
	private rotors: T.Mesh[] = [];
	constructor(parent: T.Object3D, stone: Masonry, sites: Site[]) {
		const white = "#e9ebea";
		const material = new T.MeshLambertMaterial({ color: white });
		const geometry = rotor();
		for (const at of sites) {
			stone.pole(at, white, 0, 0, -3, hub, 2.3, 12, 1.3);
			stone.box(at, white, 0, hub + 0.8, -1, 3.4, 3.4, 9);
			const mesh = new T.Mesh(geometry, material);
			mesh.name = "Rotor";
			mesh.position.set(
				at.x - 4.6 * Math.sin(at.yaw),
				at.y + hub + 0.8,
				at.z + 4.6 * Math.cos(at.yaw),
			);
			mesh.rotation.y = -at.yaw;
			parent.add(mesh);
			this.rotors.push(mesh);
		}
	}
	turn(time: number) {
		for (const [i, mesh] of this.rotors.entries())
			mesh.rotation.z = -(1.25 + 0.05 * i) * time - i;
	}
}
// Three slender blades and a nose, looking to +z.
function rotor() {
	const position: number[] = [];
	const add = (...points: Corner[]) => {
		for (let i = 2; i < points.length; i++)
			position.push(...points[0], ...points[i - 1], ...points[i]);
	};
	for (let k = 0; k < 3; k++) {
		const a = (2 * Math.PI * k) / 3;
		const c = Math.cos(a),
			s = Math.sin(a);
		const at = (x: number, y: number, z: number): Corner => [
			x * c - y * s,
			x * s + y * c,
			z,
		];
		const outline = [
			at(-0.7, 1, 0),
			at(1.9, 11, 0.7),
			at(0.35, blade, 0),
			at(-0.2, blade, 0),
			at(-0.8, 9, -0.5),
		];
		add(...outline);
		add(...outline.toReversed());
	}
	for (let i = 0; i < 10; i++) {
		const a = (Math.PI * i) / 5,
			b = (Math.PI * (i + 1)) / 5;
		add(
			[1.7 * Math.cos(a), 1.7 * Math.sin(a), -1],
			[1.7 * Math.cos(b), 1.7 * Math.sin(b), -1],
			[0, 0, 2.4],
		);
	}
	const geometry = new T.BufferGeometry();
	geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
	geometry.computeVertexNormals();
	return geometry;
}

// ------------------------------------------------------------ Power line ---

const arms = [
	{ y: 24, reach: 7.6 },
	{ y: 29.5, reach: 5.4 },
];
export function drawPowerLine(
	parent: T.Object3D,
	stone: Masonry,
	pylons: Site[],
) {
	const steel = "#87908f";
	const beam = (at: Site, a: Corner, b: Corner, w: number) => {
		// Two crossed strips look like an angled profile from everywhere.
		for (const [x, z] of [
			[w, 0],
			[0, w],
		])
			for (const s of [1, -1])
				stone.face(at, steel, [
					[a[0] - s * x, a[1], a[2] - s * z],
					[a[0] + s * x, a[1], a[2] + s * z],
					[b[0] + s * x, b[1], b[2] + s * z],
					[b[0] - s * x, b[1], b[2] - s * z],
				]);
	};
	for (const at of pylons) {
		const half = (y: number) => 2.3 - (1.95 * Math.min(y, 27)) / 27;
		const levels = [-0.6, 5.5, 11, 16, 20.5, 24, 29.5, 33];
		for (const sx of [-1, 1])
			for (const sz of [-1, 1])
				for (let i = 1; i < levels.length; i++) {
					const [y0, y1] = [levels[i - 1], levels[i]];
					const h0 = half(y0),
						h1 = i === levels.length - 1 ? 0.05 : half(y1);
					beam(at, [sx * h0, y0, sz * h0], [sx * h1, y1, sz * h1], 0.1);
					// Braces run across one side of the tower each.
					const end: Corner =
						sx === sz ? [-sx * h1, y1, sz * h1] : [sx * h1, y1, -sz * h1];
					beam(at, [sx * h0, y0, sz * h0], end, 0.055);
				}
		for (const { y, reach } of arms)
			for (const s of [-1, 1]) {
				beam(at, [0, y + 1.5, 0], [s * reach, y, 0], 0.08);
				beam(at, [0, y, 0], [s * reach, y, 0], 0.09);
				stone.pole(at, "#5b4a40", s * reach, 0, y - 1.9, y, 0.11, 5);
			}
	}
	return wires(parent, pylons);
}
function wires(parent: T.Object3D, pylons: Site[]) {
	const first = pylons[0];
	const position: number[] = [];
	const hang = (at: Site, right: number, up: number) =>
		new T.Vector3(
			at.x + right * Math.cos(at.yaw) - first.x,
			at.y + up,
			at.z + right * Math.sin(at.yaw) - first.z,
		);
	const ends = [
		...arms.flatMap(({ y, reach }) => [
			[-reach, y - 1.9],
			[reach, y - 1.9],
		]),
		[0, 33],
	];
	for (let i = 1; i < pylons.length; i++)
		for (const [right, up] of ends) {
			const a = hang(pylons[i - 1], right, up),
				b = hang(pylons[i], right, up);
			const n = 12,
				sag = 0.026 * a.distanceTo(b);
			const at = (t: number) => {
				const p = a.clone().lerp(b, t);
				p.y -= 4 * sag * t * (1 - t);
				return p;
			};
			for (let k = 0; k < n; k++)
				position.push(...at(k / n), ...at((k + 1) / n));
		}
	const geometry = new T.BufferGeometry();
	geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
	const lines = new T.LineSegments(
		geometry,
		new T.LineBasicMaterial({
			color: "#3d4346",
			transparent: true,
			opacity: 0.55,
		}),
	);
	lines.name = "Wires";
	lines.position.set(first.x, 0, first.z);
	parent.add(lines);
	return lines;
}

export function drawBales(stone: Masonry, { bales }: Pick<Layout, "bales">) {
	const straw = "timber #d9bd80",
		end = "timber #c2a468";
	const radius = 0.72,
		sides = 12;
	for (const at of bales) {
		const ring = (x: number) =>
			Array.from({ length: sides }, (_, i): Corner => {
				const a = (2 * Math.PI * i) / sides;
				return [x, radius * (0.94 + Math.sin(a)), radius * Math.cos(a)];
			});
		const left = ring(-0.6),
			right = ring(0.6);
		for (let i = 0; i < sides; i++) {
			const j = (i + 1) % sides;
			stone.face(at, straw, [left[i], right[i], right[j], left[j]]);
		}
		stone.face(at, end, right.toReversed());
		stone.face(at, end, left);
	}
}
