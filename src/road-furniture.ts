import * as T from "three";
import type { Masonry } from "./masonry.ts";
import type { Site } from "./road-land.ts";
import type { Layout, Rail } from "./road-layout.ts";

// Delineators, guard rails, the noise barrier and the windsocks.

export function drawPosts(enamel: Masonry, layout: Layout) {
	const white = "#e6e8e4",
		black = "#17191b",
		glass = "#f6f9f4";
	for (const post of layout.posts) {
		// Slim boxes: white, a slanted black band, and white again on top.
		const w = 0.06,
			l = 0.05;
		const low = 0.7,
			high = 0.94,
			lean = 0.05 * post.side;
		const layer = (
			tint: string,
			from: number,
			to: number,
			a: number,
			b: number,
		) => {
			for (const [x0, z0, x1, z1] of [
				[-w, l, w, l],
				[w, l, w, -l],
				[w, -l, -w, -l],
				[-w, -l, -w, l],
			])
				enamel.face(post, tint, [
					[x0, from + (a * x0) / w, z0],
					[x1, from + (a * x1) / w, z1],
					[x1, to + (b * x1) / w, z1],
					[x0, to + (b * x0) / w, z0],
				]);
		};
		layer(white, -0.3, low, 0, lean);
		layer(black, low, high, lean, lean);
		layer(white, high, 1.04, lean, lean);
		enamel.face(post, white, [
			[-w, 1.04 - lean, l],
			[w, 1.04 + lean, l],
			[w, 1.04 + lean, -l],
			[-w, 1.04 - lean, -l],
		]);
		// One tall reflector on the right of the road, two round ones on the left.
		for (const [z, side] of [
			[l + 0.004, post.side],
			[-l - 0.004, -post.side],
		])
			for (const [y, h] of side > 0
				? [[0.82, 0.085]]
				: [
						[0.86, 0.028],
						[0.77, 0.028],
					]) {
				const x = Math.sign(z) * 0.026;
				enamel.face(post, glass, [
					[-x, y - h, z],
					[x, y - h, z],
					[x, y + h, z],
					[-x, y + h, z],
				]);
			}
	}
}

// Cross-section of the steel beam: away from the road and up.
const beam = [
	[0.055, 0.44],
	[0, 0.48],
	[0, 0.54],
	[0.075, 0.58],
	[0.075, 0.62],
	[0, 0.66],
	[0, 0.72],
	[0.055, 0.755],
];

export function drawRails(zinc: Masonry, layout: Layout) {
	for (const rail of layout.rails) drawRail(zinc, rail);
}
function drawRail(zinc: Masonry, { line, face }: Rail) {
	const tint = "#ffffff";
	// Beams span two posts on straight stretches.
	const beamTo = (i: number) => {
		const next = Math.min(line.length - 1, i + 2);
		const steady =
			Math.abs(line[next].yaw - line[i].yaw) < 0.012 &&
			i > 3 &&
			i < line.length - 5;
		return steady ? next : Math.min(line.length - 1, i + 1);
	};
	for (let i = 0; i < line.length - 1; ) {
		const k = beamTo(i);
		const a = line[i],
			b = line[k];
		const at = { x: a.x, y: a.y, z: a.z, yaw: 0 };
		const corner = (p: Site, [out, up]: number[]) =>
			[
				p.x - a.x - face * out * Math.cos(p.yaw),
				p.y - a.y + up,
				p.z - a.z - face * out * Math.sin(p.yaw),
			] as const;
		for (let j = 1; j < beam.length; j++) {
			const corners = [
				corner(a, beam[j - 1]),
				corner(b, beam[j - 1]),
				corner(b, beam[j]),
				corner(a, beam[j]),
			];
			zinc.face(at, tint, face > 0 ? corners.reverse() : corners);
		}
		i = k;
	}
	for (const at of line)
		zinc.box(at, "#8f979a", -face * 0.12, 0.13, 0, 0.055, 1.06, 0.1);
}

export function drawBarrier(enamel: Masonry, { barrier }: Layout) {
	const greens = ["#7d9079", "#879a80", "#73876f", "#90a088"];
	for (const [i, at] of barrier.entries()) {
		const end = Math.min(i, barrier.length - 1 - i);
		const tall = Math.min(3.9, 1.9 + end * 0.5);
		enamel.box(at, "#6f7578", 0, tall / 2 - 0.2, 0, 0.2, tall + 0.6, 0.18);
		const to = barrier[i + 1];
		if (!to) continue;
		const base = { ...at, yaw: 0 };
		const next = [to.x - at.x, to.y - at.y, to.z - at.z];
		const side = (tint: string, low: number, high: number, out: number) => {
			const dx = out * Math.cos(at.yaw),
				dz = out * Math.sin(at.yaw);
			const corners = [
				[dx, low, dz],
				[next[0] + dx, next[1] + low, next[2] + dz],
				[next[0] + dx, next[1] + high, next[2] + dz],
				[dx, high, dz],
			] as const;
			enamel.face(base, tint, out > 0 ? corners : corners.toReversed());
		};
		const height = Math.min(
			tall,
			1.9 + Math.min(i + 1, barrier.length - 2 - i) * 0.5,
			3.9,
		);
		for (const out of [-0.06, 0.06]) {
			side("#a5a69f", -0.6, 0.55, out * 1.5);
			// Narrow bands of slightly different green look like cassettes.
			for (let y = 0.55, n = 0; y < height - 0.1; y += 0.5, n++) {
				side("#5d6d5a", y, y + 0.05, out);
				side(
					greens[(i * 3 + n) % greens.length],
					y + 0.05,
					Math.min(height, y + 0.5),
					out,
				);
			}
		}
		enamel.face(base, "#a3ab9f", [
			[-0.1, height, 0],
			[next[0] - 0.1, next[1] + height, next[2]],
			[next[0] + 0.1, next[1] + height, next[2]],
			[0.1, height, 0],
		]);
	}
}

// Cloth cones that swing round with the gusts.
export class Windsocks {
	private socks: T.Mesh[] = [];
	constructor(parent: T.Object3D, enamel: Masonry, { windsocks }: Layout) {
		const position: number[] = [],
			color: number[] = [],
			index: number[] = [];
		const sides = 8,
			rings = 5;
		for (let j = 0; j <= rings; j++)
			for (const band of j && j < rings
				? [j - 1, j]
				: [Math.min(j, rings - 1)]) {
				const tint = new T.Color(band % 2 ? "#efefe9" : "#d8481f");
				for (let i = 0; i <= sides; i++) {
					const a = (2 * Math.PI * i) / sides,
						r = 0.36 - 0.045 * j;
					position.push(0.55 * j, r * Math.cos(a), r * Math.sin(a));
					color.push(tint.r, tint.g, tint.b);
				}
			}
		for (let j = 0; j < rings; j++)
			for (let i = 0; i < sides; i++) {
				const a = 2 * j * (sides + 1) + i,
					b = a + sides + 1;
				index.push(a, b, a + 1, a + 1, b, b + 1);
			}
		const geometry = new T.BufferGeometry();
		geometry.setAttribute(
			"position",
			new T.Float32BufferAttribute(position, 3),
		);
		geometry.setAttribute("color", new T.Float32BufferAttribute(color, 3));
		geometry.setIndex(index);
		geometry.computeVertexNormals();
		const cloth = new T.MeshLambertMaterial({
			vertexColors: true,
			side: T.DoubleSide,
		});
		for (const at of windsocks) {
			enamel.pole(at, "#d9dcd9", 0, 0, -0.5, 6.4, 0.055, 7, 0.04);
			const sock = new T.Mesh(geometry, cloth);
			sock.position.set(at.x, at.y + 6.25, at.z);
			sock.name = "Windsock";
			parent.add(sock);
			this.socks.push(sock);
		}
	}
	// The wind comes from the left of the motorway, which runs to the north.
	blow(time: number) {
		for (const [i, sock] of this.socks.entries()) {
			const gust =
				Math.sin(0.93 * time + i) + 0.6 * Math.sin(2.3 * time + 2 * i);
			sock.rotation.set(
				0,
				0.16 * Math.sin(1.7 * time + i) + 0.1 * gust,
				-0.2 + 0.1 * gust,
				"YZX",
			);
		}
	}
}
