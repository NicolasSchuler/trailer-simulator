import * as T from "three";

// Geometry kit for bodywork. Panels are drawn flat, in metres along and up a
// body, and then wrapped onto its curved surface. Polygons go into outlines and
// openings, while the shading follows the exact curvature of the surface.
export type Spot = [along: number, up: number];
export type Curve = (along: number) => number;
export type Skin = (along: number, up: number) => T.Vector3;

// Every vehicle can be built for the learner's own rig, for the kerb beside it
// and for traffic, which needs far fewer polygons.
const levels = { full: 0, light: 1, far: 2 };
export type Detail = keyof typeof levels;
export const pick = <V>(detail: Detail, ...options: [V, V, V]) =>
	options[levels[detail]];

const probe = 2e-4;
function normalAt(skin: Skin, s: number, t: number) {
	const along = skin(s + probe, t).sub(skin(s - probe, t));
	return skin(s, t + probe)
		.sub(skin(s, t - probe))
		.cross(along)
		.normalize();
}

// The same surface moved outwards, or inwards with a negative distance.
export const lifted =
	(skin: Skin, out: number): Skin =>
	(s, t) =>
		skin(s, t).addScaledVector(normalAt(skin, s, t), out);

export const mix = T.MathUtils.lerp;
export const smooth = T.MathUtils.smoothstep;
export const spread = (from: number, to: number, count: number) =>
	Array.from({ length: count + 1 }, (_, i) => mix(from, to, i / count));

// Monotone cubic through a few points. It never overshoots them.
export function curve(points: Spot[]): Curve {
	const slopes = points
		.slice(1)
		.map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
	const tangents = points.map((_, i) => {
		const before = slopes[i - 1] ?? slopes[i],
			after = slopes[i] ?? before;
		return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
	});
	return (x) => {
		if (x <= points[0][0]) return points[0][1];
		const next = points.findIndex((p) => p[0] >= x);
		if (next < 0) return points[points.length - 1][1];
		const [x0, y0] = points[next - 1],
			[x1, y1] = points[next];
		const h = x1 - x0,
			u = (x - x0) / h,
			v = 1 - u;
		return (
			y0 * v * v * (1 + 2 * u) +
			y1 * u * u * (1 + 2 * v) +
			h * u * v * (tangents[next - 1] * v - tangents[next] * u)
		);
	};
}

// A closed shape in panel coordinates, crossed at most twice by any upright.
// A shape that touches the centre line of the car continues on the other half.
export interface Outline {
	points: Spot[];
	from: number;
	to: number;
	low: Curve;
	high: Curve;
	centre?: number;
}
export function outline(
	corners: Spot[],
	radius = 0,
	centre?: number,
	steps = 3,
): Outline {
	const points = corners.flatMap((corner, i) =>
		radius && corner[0] !== centre
			? rounded(corners, i, radius, steps)
			: [corner],
	);
	const along = points.map((p) => p[0]);
	const from = Math.min(...along),
		to = Math.max(...along);
	const crossings = (at: number) => {
		const s = Math.min(Math.max(at, from), to);
		return points.flatMap((a, i) => {
			const b = points[(i + 1) % points.length];
			if (s < Math.min(a[0], b[0]) || s > Math.max(a[0], b[0])) return [];
			return a[0] === b[0]
				? [a[1], b[1]]
				: [mix(a[1], b[1], (s - a[0]) / (b[0] - a[0]))];
		});
	};
	return {
		points,
		from,
		to,
		low: (s) => Math.min(...crossings(s)),
		high: (s) => Math.max(...crossings(s)),
		centre: points.some((p) => p[0] === centre) ? centre : undefined,
	};
}
function rounded(corners: Spot[], i: number, radius: number, steps: number) {
	const corner = corners[i];
	const cut = (other: Spot): Spot => {
		const length = Math.hypot(other[0] - corner[0], other[1] - corner[1]);
		const t = Math.min(0.48, radius / length);
		return [mix(corner[0], other[0], t), mix(corner[1], other[1], t)];
	};
	const a = cut(corners[(i + corners.length - 1) % corners.length]),
		b = cut(corners[(i + 1) % corners.length]);
	return spread(0, 1, steps).map((t): Spot => {
		const bend = (k: 0 | 1) =>
			mix(mix(a[k], corner[k], t), mix(corner[k], b[k], t), t);
		return [bend(0), bend(1)];
	});
}

export interface Patch {
	columns: number[];
	low: Curve;
	high: Curve;
	// Extra rows for creases and rolled edges, in any order. They stop at the
	// panel's edges.
	rows?: Curve[];
	holes?: Outline[];
}
export const within = (shape: Outline, count = 6): Patch => ({
	columns: spread(shape.from, shape.to, count).concat(
		shape.points.map((p) => p[0]),
	),
	low: shape.low,
	high: shape.high,
});

function sorted(values: number[]) {
	const list = values.toSorted((a, b) => a - b);
	return list.filter((x, i) => i === 0 || x - list[i - 1] > 5e-5);
}

// Mesh a patch of a skin. Each strip between two columns is divided into the
// bands above and below its openings, and each band into rows.
export function sheet(skin: Skin, patch: Patch) {
	const { low, high, rows = [], holes = [] } = patch;
	const position: number[] = [],
		normal: number[] = [],
		index: number[] = [];
	const known = new Map<string, number>();
	function vertex(s: number, t: number) {
		const key = `${s.toFixed(5)}/${t.toFixed(5)}`;
		const old = known.get(key);
		if (old !== undefined) return old;
		position.push(...skin(s, t).toArray());
		normal.push(...normalAt(skin, s, t).toArray());
		known.set(key, known.size);
		return known.size - 1;
	}
	const columns = sorted(
		patch.columns.concat(holes.flatMap((h) => h.points.map((p) => p[0]))),
	).filter(
		(s) =>
			s >= Math.min(...patch.columns) - 1e-9 &&
			s <= Math.max(...patch.columns) + 1e-9,
	);
	for (let i = 1; i < columns.length; i++) {
		const s0 = columns[i - 1],
			s1 = columns[i],
			middle = (s0 + s1) / 2;
		const open = holes
			.filter((h) => h.from < middle && h.to > middle)
			.sort((a, b) => a.low(middle) - b.low(middle));
		const inside = (level: Curve) => (s: number) =>
			Math.max(low(s), Math.min(level(s), high(s)));
		const starts = [low, ...open.map((h) => inside(h.high))],
			ends = [...open.map((h) => inside(h.low)), high];
		for (const [k, start] of starts.entries()) {
			const [before, after] = [s0, s1].map((s) => {
				const bottom = start(s),
					top = Math.max(ends[k](s), bottom);
				return [bottom, ...rows.map((row) => row(s)), top]
					.map((t) => Math.min(Math.max(t, bottom), top))
					.sort((a, b) => a - b);
			});
			for (let j = 1; j < before.length; j++) {
				const a = vertex(s0, before[j - 1]),
					b = vertex(s1, after[j - 1]),
					c = vertex(s1, after[j]),
					d = vertex(s0, before[j]);
				if (a !== b && b !== c && c !== a) index.push(a, c, b);
				if (a !== c && c !== d && d !== a) index.push(a, d, c);
			}
		}
	}
	return geometry(position, normal, index);
}

function geometry(position: number[], normal: number[], index: number[]) {
	const geo = new T.BufferGeometry();
	geo.setAttribute("position", new T.Float32BufferAttribute(position, 3));
	geo.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
	geo.setIndex(index);
	return geo;
}

// A smooth surface through rows of points. Seen from its outside, the points
// of a row run to the right and the rows upwards.
export function grid(rows: T.Vector3[][]) {
	const wide = rows[0].length;
	const index: number[] = [];
	for (let i = 1; i < rows.length; i++)
		for (let j = 1; j < wide; j++) {
			const a = (i - 1) * wide + j - 1;
			index.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide);
		}
	const geo = new T.BufferGeometry().setFromPoints(rows.flat());
	geo.setIndex(index);
	geo.computeVertexNormals();
	// On the centre line of a vehicle the surface continues as its own mirror
	// image, so it must not be creased there.
	const { position, normal } = geo.attributes;
	const n = new T.Vector3();
	for (let i = 0; i < position.count; i++)
		if (Math.abs(position.getX(i)) < 1e-6) {
			n.fromBufferAttribute(normal, i).setX(0).normalize();
			normal.setXYZ(i, n.x, n.y, n.z);
		}
	return geo;
}

// The back of a panel, for linings and the far side of an open bed.
export function inside(geo: T.BufferGeometry) {
	const copy = geo.clone();
	const normal = copy.getAttribute("normal");
	for (let i = 0; i < normal.count; i++)
		normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
	copy.setIndex(Array.from(copy.getIndex()?.array ?? []).reverse());
	return copy;
}
// The left-hand twin of a right-hand part.
export function mirrored(geo: T.BufferGeometry) {
	const copy = geo.clone();
	for (const name of ["position", "normal"]) {
		const values = copy.getAttribute(name);
		for (let i = 0; i < values.count; i++) values.setX(i, -values.getX(i));
	}
	copy.setIndex(Array.from(copy.getIndex()?.array ?? []).reverse());
	return copy;
}

// Corners sharper than this stay sharp when a profile is swept or turned.
const crease = Math.cos(0.7);
interface Step {
	at: Spot;
	normal: Spot;
}
// Split a cross-section into flat or smoothly shaded edges. The outside lies
// to the left of its direction of travel.
function facets(profile: Spot[], closed = false): [Step, Step][] {
	const count = closed ? profile.length : profile.length - 1;
	const edges = Array.from({ length: count }, (_, i) => {
		const a = profile[i],
			b = profile[(i + 1) % profile.length];
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
		const normal: Spot = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
		return { a, b, normal };
	});
	const blend = (own: Spot, other?: Spot): Spot => {
		if (!other || own[0] * other[0] + own[1] * other[1] < crease) return own;
		const x = own[0] + other[0],
			y = own[1] + other[1],
			length = Math.hypot(x, y);
		return [x / length, y / length];
	};
	const neighbour = (i: number) =>
		(closed ? edges[(i + count) % count] : edges[i])?.normal;
	return edges.map(({ a, b, normal }, i) => [
		{ at: a, normal: blend(normal, neighbour(i - 1)) },
		{ at: b, normal: blend(normal, neighbour(i + 1)) },
	]);
}

// Draw a cross-section along a line on a skin. The profile is given across
// the line and out from the surface: gaps, seals, mouldings and rails.
export function sweep(
	skin: Skin,
	path: Spot[],
	profile: Spot[],
	closed = false,
) {
	const points = path.map(([s, t]) => skin(s, t));
	const frames = path.map(([s, t], i) => {
		const last = path.length - 1;
		const before = points[i ? i - 1 : closed ? last - 1 : 0],
			after = points[i < last ? i + 1 : closed ? 1 : last];
		const out = normalAt(skin, s, t);
		const across = after.clone().sub(before).cross(out).normalize();
		return { point: points[i], out, across };
	});
	const position: number[] = [],
		normal: number[] = [],
		index: number[] = [];
	for (const edge of facets(profile)) {
		const first = position.length / 3;
		for (const { point, out, across } of frames)
			for (const { at, normal: n } of edge) {
				position.push(
					...point
						.clone()
						.addScaledVector(across, at[0])
						.addScaledVector(out, at[1])
						.toArray(),
				);
				normal.push(
					...across.clone().multiplyScalar(n[0]).addScaledVector(out, n[1]),
				);
			}
		for (let i = 1; i < frames.length; i++) {
			const a = first + 2 * i - 2;
			index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
		}
	}
	return geometry(position, normal, index);
}
export const flat = (width: number, out: number): Spot[] => [
	[-width / 2, out],
	[width / 2, out],
];
export const domed = (width: number, height: number, sides = 4): Spot[] =>
	spread(0, Math.PI, sides).map((a) => [
		(-width / 2) * Math.cos(a),
		height * Math.sin(a),
	]);

// The points of an outline, anticlockwise. The part on the centre line of the
// car is left out, because the other half continues there. More points at the
// given stations let the line follow a curved panel.
export function rim({ points, centre }: Outline, stations: number[] = []) {
	const line = trail(points, centre);
	return line.flatMap((b, i) => {
		const a = line[i - 1];
		if (!a) return [b];
		const between = stations
			.map((s) => (s - a[0]) / (b[0] - a[0]))
			.filter((t) => t > 1e-3 && t < 1 - 1e-3)
			.sort((p, q) => p - q);
		return [
			...between.map((t): Spot => [mix(a[0], b[0], t), mix(a[1], b[1], t)]),
			b,
		];
	});
}
function trail(points: Spot[], centre?: number) {
	const area = points.reduce((sum, a, i) => {
		const b = points[(i + 1) % points.length];
		return sum + a[0] * b[1] - b[0] * a[1];
	}, 0);
	const path = area > 0 ? points : points.toReversed();
	if (centre === undefined) return [...path, path[0]];
	const start = path.findIndex(
		(p, i) =>
			p[0] === centre &&
			path[(i + path.length - 1) % path.length][0] === centre,
	);
	return [...path.slice(start), ...path.slice(0, start)];
}
// The cut edge of an opening, folded inwards.
export const reveal = (
	skin: Skin,
	shape: Outline,
	depth: number,
	stations?: number[],
) =>
	sweep(
		skin,
		rim(shape, stations),
		[
			[0, 0],
			[0, -depth],
		],
		shape.centre === undefined,
	);

// Draw a cross-section [right, up] straight along Z.
export function extruded(
	profile: Spot[],
	from: number,
	to: number,
	closed = false,
) {
	const position: number[] = [],
		normal: number[] = [],
		index: number[] = [];
	for (const edge of facets(profile, closed)) {
		const a = position.length / 3;
		for (const z of [from, to])
			for (const { at, normal: n } of edge) {
				position.push(at[0], at[1], z);
				normal.push(n[0], n[1], 0);
			}
		index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
	}
	return geometry(position, normal, index);
}

// A moulded shell: a side view [back, up], drawn from the front over the roof
// to the back, with its edges rolled over to both sides.
export function moulded(
	profile: Spot[],
	width: number,
	radius: number,
	steps = 4,
) {
	const position: number[] = [],
		normal: number[] = [],
		index: number[] = [];
	const rows = [-1, 1].flatMap((side) =>
		spread(0, Math.PI / 2, steps).map((a) => {
			const angle = side < 0 ? Math.PI / 2 - a : a;
			return {
				x: side * (width / 2 - radius + radius * Math.sin(angle)),
				inset: radius * (1 - Math.cos(angle)),
				across: side * Math.sin(angle),
				along: Math.cos(angle),
			};
		}),
	);
	const edges = facets(profile);
	for (const edge of edges) {
		const first = position.length / 3;
		for (const { x, inset, across, along } of rows)
			for (const { at, normal: n } of edge) {
				position.push(x, at[1] - inset * n[1], at[0] - inset * n[0]);
				normal.push(across, along * n[1], along * n[0]);
			}
		for (let i = 1; i < rows.length; i++) {
			const a = first + 2 * i - 2;
			index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
		}
	}
	// Flat side walls inside the rolled edge.
	const wall = edges.flatMap(([a, b], i) =>
		(i ? [b] : [a, b]).map(
			({ at, normal: n }) =>
				new T.Vector2(at[0] - radius * n[0], at[1] - radius * n[1]),
		),
	);
	const faces = T.ShapeUtils.triangulateShape(wall, []);
	for (const side of [-1, 1]) {
		const first = position.length / 3;
		for (const p of wall) {
			position.push((side * width) / 2, p.y, p.x);
			normal.push(side, 0, 0);
		}
		for (const [a, b, c] of faces)
			index.push(...(side < 0 ? [a, b, c] : [a, c, b]).map((i) => first + i));
	}
	return geometry(position, normal, index);
}

// Turn a cross-section [along the axle, radius] about the X axis.
export function turned(profile: Spot[], sides = 32, closed = false) {
	const position: number[] = [],
		normal: number[] = [],
		index: number[] = [];
	for (const edge of facets(profile, closed)) {
		const first = position.length / 3;
		for (let i = 0; i <= sides; i++) {
			const a = (2 * Math.PI * i) / sides,
				y = Math.cos(a),
				z = Math.sin(a);
			for (const { at, normal: n } of edge) {
				position.push(at[0], at[1] * y, at[1] * z);
				normal.push(n[0], n[1] * y, n[1] * z);
			}
			if (i) {
				const b = first + 2 * i - 2;
				index.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
			}
		}
	}
	return geometry(position, normal, index);
}

// A box with chamfered edges for 44 triangles. The faces keep flat normals,
// so shading across the chamfer reads as a rounded edge.
export function block(w: number, h: number, l: number, bevel: number) {
	const half = [w / 2, h / 2, l / 2];
	const signs = [-1, 1];
	const position: number[] = [],
		normal: number[] = [],
		index: number[] = [];
	const ids = new Map<string, number>();
	for (const x of signs)
		for (const y of signs)
			for (const z of signs)
				for (const axis of [0, 1, 2]) {
					const corner = [x, y, z];
					ids.set(`${corner}/${axis}`, ids.size);
					position.push(
						...corner.map((s, k) => s * (half[k] - (k === axis ? 0 : bevel))),
					);
					normal.push(...corner.map((s, k) => (k === axis ? s : 0)));
				}
	const at = (corner: number[], axis: number) =>
		ids.get(`${corner}/${axis}`) ?? 0;
	const a = new T.Vector3(),
		b = new T.Vector3(),
		c = new T.Vector3();
	function triangle(...face: [number, number, number]) {
		a.fromArray(position, 3 * face[0]);
		b.fromArray(position, 3 * face[1]);
		c.fromArray(position, 3 * face[2]);
		const outward = b
			.clone()
			.sub(a)
			.cross(c.clone().sub(a))
			.dot(a.add(b).add(c));
		index.push(...(outward > 0 ? face : face.toReversed()));
	}
	function quad(p: number, q: number, r: number, s: number) {
		triangle(p, q, r);
		triangle(p, r, s);
	}
	const corner = (axis: number, own: number, u: number, v: number) => {
		const sides = [0, 0, 0];
		sides[axis] = own;
		sides[(axis + 1) % 3] = u;
		sides[(axis + 2) % 3] = v;
		return sides;
	};
	for (const axis of [0, 1, 2]) {
		const next = (axis + 1) % 3;
		for (const u of signs) {
			quad(
				at(corner(axis, u, -1, -1), axis),
				at(corner(axis, u, 1, -1), axis),
				at(corner(axis, u, 1, 1), axis),
				at(corner(axis, u, -1, 1), axis),
			);
			for (const v of signs)
				quad(
					at(corner(axis, u, v, -1), axis),
					at(corner(axis, u, v, 1), axis),
					at(corner(axis, u, v, 1), next),
					at(corner(axis, u, v, -1), next),
				);
		}
	}
	for (const x of signs)
		for (const y of signs)
			for (const z of signs)
				triangle(at([x, y, z], 0), at([x, y, z], 1), at([x, y, z], 2));
	return geometry(position, normal, index);
}

// Cut the corners of a line twice, which leaves a smooth curve. Long straight
// parts keep their direction.
function softened(points: Spot[], reach = 0.06, rounds = 2): Spot[] {
	if (!rounds || points.length < 3) return points;
	const cut = points.slice(1).flatMap((b, i) => {
		const a = points[i];
		const t = Math.min(0.25, reach / Math.hypot(b[0] - a[0], b[1] - a[1]));
		const at = (u: number): Spot => [mix(a[0], b[0], u), mix(a[1], b[1], u)];
		return [at(t), at(1 - t)];
	});
	return softened(
		[points[0], ...cut.slice(1, -1), points[points.length - 1]],
		reach / 3,
		rounds - 1,
	);
}
// Divide a line wherever the surface bends, so that it hugs every panel.
export function hug(
	skin: Skin,
	corners: Spot[],
	closed = false,
	tolerance = 5e-4,
): Spot[] {
	const longest = 280 * tolerance;
	const middle = new T.Vector3();
	function between(a: Spot, b: Spot, depth: number): Spot[] {
		const from = skin(...a),
			to = skin(...b);
		const half: Spot = [mix(a[0], b[0], 0.5), mix(a[1], b[1], 0.5)];
		const straight =
			from.distanceTo(to) < longest &&
			middle
				.copy(from)
				.lerp(to, 0.5)
				.distanceTo(skin(...half)) < tolerance;
		if (straight || !depth) return [b];
		return [...between(a, half, depth - 1), ...between(half, b, depth - 1)];
	}
	const smoothed = tolerance > 1e-3 ? corners : softened(corners);
	const line = closed ? [...corners, corners[0]] : smoothed;
	return line.flatMap((b, i) => (i ? between(line[i - 1], b, 7) : [b]));
}
