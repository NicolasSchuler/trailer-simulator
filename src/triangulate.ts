// Joins points to triangles that are as plump as possible (Delaunay). Points
// go in one by one, and an edge flips when the triangles beside it would fit
// better the other way round.
interface Net {
	triangles: Uint32Array; // three point numbers for each
	// The points of the triangle around a spot.
	around(x: number, z: number): [number, number, number];
}
export function triangulate(xs: ArrayLike<number>, zs: ArrayLike<number>): Net {
	const n = xs.length;
	// Three points far outside form the triangle that all others fall into. The
	// fourth is a spot that somebody asks about.
	const x = new Float64Array(n + 4),
		z = new Float64Array(n + 4);
	x.set(xs);
	z.set(zs);
	const far = 1e6;
	x.set([-3 * far, 3 * far, 0], n);
	z.set([-far, -far, 3 * far], n);
	// Each triangle owns three edges. An edge starts at its corner, and its twin
	// runs the other way in the neighbouring triangle.
	const corner = new Int32Array(6 * n + 3),
		twin = new Int32Array(6 * n + 3).fill(-1);
	corner.set([n, n + 1, n + 2]);
	let edges = 3;
	const next = (e: number) => (e % 3 === 2 ? e - 2 : e + 1);
	const link = (a: number, b: number) => {
		twin[a] = b;
		if (b >= 0) twin[b] = a;
	};
	const left = (a: number, b: number, p: number) =>
		(x[b] - x[a]) * (z[p] - z[a]) - (z[b] - z[a]) * (x[p] - x[a]);
	const encloses = (a: number, b: number, c: number, p: number) => {
		const ax = x[a] - x[p],
			az = z[a] - z[p],
			bx = x[b] - x[p],
			bz = z[b] - z[p],
			cx = x[c] - x[p],
			cz = z[c] - z[p];
		return (
			(ax * ax + az * az) * (bx * cz - cx * bz) -
				(bx * bx + bz * bz) * (ax * cz - cx * az) +
				(cx * cx + cz * cz) * (ax * bz - bx * az) >
			0
		);
	};
	const open: number[] = [];
	const settle = (p: number) => {
		for (let e = open.pop(); e !== undefined; e = open.pop()) {
			const o = twin[e];
			if (o < 0) continue;
			const e2 = next(next(e)),
				o1 = next(o),
				o2 = next(o1);
			const q = corner[o2];
			if (!encloses(corner[e], corner[o], p, q)) continue;
			const start = corner[e];
			corner[e] = q;
			corner[o] = q;
			corner[o1] = p;
			corner[o2] = start;
			const beyond = twin[o1],
				before = twin[e2];
			link(e, twin[o2]);
			link(o2, beyond);
			link(o1, before);
			link(o, e2);
			open.push(e, o2);
		}
	};
	let at = 0;
	// Walk through the triangles towards a point.
	const walk = (p: number) => {
		for (let e = at, tried = 0; tried < 3; tried++) {
			if (left(corner[e], corner[next(e)], p) < 0) {
				e = twin[e];
				tried = -1;
			}
			e = next(e);
			at = e;
		}
	};
	for (const p of order(xs, zs)) {
		walk(p);
		const e0 = at,
			e1 = next(e0),
			e2 = next(e1);
		const [a, b, c] = [corner[e0], corner[e1], corner[e2]];
		const f = edges,
			g = edges + 3;
		edges += 6;
		corner[e2] = p;
		corner.set([b, c, p, c, a, p], f);
		link(f, twin[e1]);
		link(g, twin[e2]);
		link(e1, f + 2);
		link(f + 1, g + 2);
		link(g + 1, e2);
		open.push(e0, f, g);
		settle(p);
	}
	const triangles: number[] = [];
	for (let e = 0; e < edges; e += 3)
		if (corner[e] < n && corner[e + 1] < n && corner[e + 2] < n)
			triangles.push(corner[e], corner[e + 1], corner[e + 2]);
	return {
		triangles: Uint32Array.from(triangles),
		around(px, pz) {
			x[n + 3] = px;
			z[n + 3] = pz;
			walk(n + 3);
			const e = at - (at % 3);
			return [corner[e], corner[e + 1], corner[e + 2]];
		},
	};
}

// Neighbours follow each other, so the walk to the next point stays short. A
// few points from everywhere go first, which keeps the triangles in shape.
function order(xs: ArrayLike<number>, zs: ArrayLike<number>) {
	const n = xs.length;
	let west = Infinity,
		north = Infinity,
		size = 0;
	for (let i = 0; i < n; i++) {
		west = Math.min(west, xs[i]);
		north = Math.min(north, zs[i]);
	}
	for (let i = 0; i < n; i++)
		size = Math.max(size, xs[i] - west, zs[i] - north);
	const cells = Math.max(1, Math.ceil(Math.sqrt(n / 3)));
	const key = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		const early = (i * 7919) % 16 === 0 ? 0 : 1;
		const column = Math.floor(((xs[i] - west) / size) * (cells - 1)),
			row = Math.floor(((zs[i] - north) / size) * (cells - 1));
		key[i] =
			(early * cells + column) * cells + (column % 2 ? cells - 1 - row : row);
	}
	return Uint32Array.from(key.keys()).sort((a, b) => key[a] - key[b]);
}
