import * as T from "three";
import { type Lamps, lamps } from "./lights.ts";
import { keepShared } from "./shapes.ts";

// The dull lens of a lamp belongs to the trim of a vehicle. Its lamp material
// only draws the light on top, so a lamp that is off costs nothing.
export function lampBank() {
	const bank = lamps();
	for (const lamp of Object.values(bank)) {
		lamp.polygonOffset = true;
		lamp.polygonOffsetUnits = -12;
		Object.defineProperty(lamp, "visible", {
			get: () => lamp.emissiveIntensity > 0,
		});
	}
	return bank;
}

// The lenses of a pair are one mesh, and one of them can fail. So sort their
// triangles from left to right, and leave out the half that stays dark.
const failedSide = (lamp: T.Material): number => lamp.userData.failed ?? 0;
export function separateSides(root: T.Object3D, bank: Lamps) {
	const lit = new Set<T.Material>(Object.values(bank));
	root.traverse((o) => {
		if (!(o instanceof T.Mesh) || !lit.has(o.material)) return;
		const { geometry, material }: T.Mesh<T.BufferGeometry, T.Material> = o;
		const { position } = geometry.attributes;
		const corners = Array.from(
			geometry.index?.array ?? Array(position.count).keys(),
		);
		const halves: [left: number[], right: number[]] = [[], []];
		for (let i = 0; i < corners.length; i += 3) {
			const face = corners.slice(i, i + 3);
			const x = face.reduce((sum, corner) => sum + position.getX(corner), 0);
			halves[x < 0 ? 0 : 1].push(...face);
		}
		geometry.setIndex(halves.flat());
		const left = halves[0].length;
		o.onBeforeRender = () => {
			const side = failedSide(material);
			geometry.setDrawRange(
				side < 0 ? left : 0,
				side > 0 ? left : Number.POSITIVE_INFINITY,
			);
		};
	});
}

// How much light a lamp scatters around itself. Side markers are too weak.
const scatter: Record<keyof Lamps, number> = {
	front: 0.3,
	position: 0.16,
	tail: 0.45,
	brake: 0.3,
	fog: 0.3,
	left: 0.36,
	right: 0.36,
	reverse: 0.2,
	side: 0,
	plate: 0.045,
};
const names = Object.keys(scatter) as (keyof Lamps)[];
const whites = 2; // the first two of them: headlamps and running lights
// The lamps of the number plate light up the plate.
const halo = (name: keyof Lamps, area: number) =>
	name === "plate" ? 0.2 : 0.03 + 0.75 * Math.sqrt(area);

// Scattered light keeps a brake lamp visible from 200 m away, where the lens
// itself is thinner than a pixel. All halos of a vehicle are one draw call. In
// traffic it includes the lenses, which hide what is behind them.
const material = keepShared(
	new T.ShaderMaterial({
		name: "Lamp glow",
		uniforms: {
			...T.UniformsUtils.clone(T.UniformsLib.fog),
			power: { value: names.map(() => 0) },
			failed: { value: names.map(() => 0) },
		},
		fog: true,
		transparent: true,
		premultipliedAlpha: true,
		depthWrite: false,
		polygonOffset: true,
		polygonOffsetUnits: -12,
		vertexShader: `#include <fog_pars_vertex>
// Corner of the halo, its radius (none for a lens) and the number of the lamp
attribute vec4 place;
attribute vec3 facing, tone;
uniform float power[${names.length}], failed[${names.length}];
varying vec3 light;
varying vec4 spot;
void main() {
	vec4 mvPosition = modelViewMatrix * vec4( position, 1. );
	#include <fog_vertex>
	float away = length( mvPosition.xyz );
	float shine = power[ int( place.w ) ];
	if ( failed[ int( place.w ) ] * position.x > 0. ) shine = 0.;
	if ( place.z > 0. ) {
		vec3 view = - mvPosition.xyz / away;
		shine *= smoothstep( .0, .7, dot( normalize( normalMatrix * facing ), view ) );
		// The white lamps step back beside a flashing indicator, as on real cars.
		// Otherwise nobody could see its colour by day.
		if ( place.w < ${whites}. )
			shine *= 1. - .8 * min( 1., power[ position.x < 0. ? ${names.indexOf("left")} : ${names.indexOf("right")} ] );
		// Never smaller than a few pixels
		float radius = place.z + .0032 * away;
		mvPosition.xyz += view * min( .4 * away, radius );
		mvPosition.xy += place.xy * radius;
	}
	light = tone * shine;
	spot = vec4( place.xyz, away );
	gl_Position = shine > 0. ? projectionMatrix * mvPosition : vec4( 2., 2., 2., 1. );
}`,
		fragmentShader: `#include <common>
#include <fog_pars_fragment>
varying vec3 light;
varying vec4 spot;
void main() {
	gl_FragColor = vec4( light, 1. );
	#include <tonemapping_fragment>
	if ( spot.z > 0. ) {
		float r = dot( spot.xy, spot.xy );
		float soft = .7 * exp( - 9. * r ) + .3 * exp( - 2.6 * r ) - .024;
		gl_FragColor = vec4( light * max( 0., soft ), 0. );
		#ifdef FOG_EXP2
			float mist = fogDensity * spot.w;
			gl_FragColor.rgb *= exp( - mist * sqrt( mist ) );
		#endif
	}
	#include <colorspace_fragment>
}`,
	}),
);

type Visit = (name: keyof Lamps, triangle: T.Triangle) => void;
// Visit every triangle of a vehicle's lamps, placed relative to its root.
function lenses(root: T.Object3D, bank: Lamps, visit: Visit) {
	root.updateWorldMatrix(true, true);
	const inverse = root.matrixWorld.clone().invert();
	const triangle = new T.Triangle();
	root.traverse((o) => {
		if (!(o instanceof T.Mesh)) return;
		const name = names.find((key) => bank[key] === o.material);
		if (!name) return;
		const { index, attributes }: T.BufferGeometry = o.geometry;
		const position = attributes.position;
		const matrix = inverse.clone().multiply(o.matrixWorld);
		const corner = (i: number) => index?.getX(i) ?? i;
		for (let i = 0; i < (index?.count ?? position.count); i += 3) {
			triangle.setFromAttributeAndIndices(
				position,
				corner(i),
				corner(i + 1),
				corner(i + 2),
			);
			for (const p of [triangle.a, triangle.b, triangle.c])
				p.applyMatrix4(matrix);
			visit(name, triangle);
		}
	});
}

// Triangles of a lamp that touch each other belong to the same lens. Two lamps
// of the same kind stay apart, even if they are only a few centimetres away.
interface Lens {
	name: keyof Lamps;
	room: T.Box3; // with a small margin
	faces: T.Triangle[];
}
function separate(root: T.Object3D, bank: Lamps) {
	let found: Lens[] = [];
	lenses(root, bank, (name, triangle) => {
		const { a, b, c } = triangle;
		const room = new T.Box3().setFromPoints([a, b, c]).expandByScalar(0.01);
		const lens = { name, room, faces: [triangle.clone()] };
		found = found.filter((other) => {
			if (other.name !== name || !other.room.intersectsBox(room)) return true;
			room.union(other.room);
			lens.faces.push(...other.faces);
			return false;
		});
		found.push(lens);
	});
	return found;
}
// Each lens is one source of light, or two if it wraps around a corner of the
// vehicle. Nobody looks at its upper and lower edges.
function sources({ name, faces }: Lens) {
	const sides = new Map<string, T.Triangle[]>();
	for (const face of faces) {
		const { x, y, z } = face.getNormal(new T.Vector3());
		if (Math.abs(y) > 0.65) continue;
		const side =
			Math.abs(x) > Math.abs(z) ? `x${Math.sign(x)}` : `z${Math.sign(z)}`;
		sides.set(side, [...(sides.get(side) ?? []), face]);
	}
	const found = [...sides.values()].map(middle);
	const whole = found.reduce((sum, { area }) => sum + area, 0);
	return found
		.filter(({ area }) => area > 4e-4 && area > whole / 5)
		.map((source) => ({ name, ...source }));
}
// The middle of some triangles and the direction they face. A curved lens bends
// around its own centre of gravity, so take the nearest point on the lens.
function middle(faces: T.Triangle[]) {
	const heart = new T.Vector3(),
		facing = new T.Vector3(),
		p = new T.Vector3();
	let area = 0;
	for (const face of faces) {
		const size = face.getArea();
		area += size;
		heart.addScaledVector(face.getMidpoint(p), size);
		facing.addScaledVector(face.getNormal(p), size);
	}
	heart.divideScalar(area);
	const centre = faces
		.map((face) => face.closestPointToPoint(heart, new T.Vector3()))
		.reduce((a, b) => (b.distanceTo(heart) < a.distanceTo(heart) ? b : a));
	return { area, centre, facing: facing.normalize() };
}

// The halos of all lamps below a root, and the lenses as well if nothing else
// draws them.
export function glowGeometry(
	root: T.Object3D,
	bank: Lamps,
	withLenses = false,
) {
	const position: number[] = [],
		facing: number[] = [],
		tone: number[] = [],
		place: number[] = [],
		index: number[] = [];
	function corner(
		name: keyof Lamps,
		at: T.Vector3,
		out: T.Vector3,
		[x, y, radius]: number[],
	) {
		position.push(...at);
		facing.push(...out);
		tone.push(
			...bank[name].emissive.clone().multiplyScalar(radius ? scatter[name] : 1),
		);
		place.push(x, y, radius, names.indexOf(name));
		return position.length / 3 - 1;
	}
	if (withLenses)
		lenses(root, bank, (name, triangle) => {
			for (const p of [triangle.a, triangle.b, triangle.c])
				index.push(corner(name, p, p, [0, 0, 0]));
		});
	const lights = separate(root, bank)
		.filter(({ name }) => scatter[name])
		.flatMap(sources);
	for (const { name, area, centre, facing } of lights) {
		const radius = halo(name, area);
		const [a, b, c, d] = [
			[-1, -1, radius],
			[1, -1, radius],
			[1, 1, radius],
			[-1, 1, radius],
		].map((spot) => corner(name, centre, facing, spot));
		index.push(a, b, c, a, c, d);
	}
	const geometry = new T.BufferGeometry();
	const set = (name: string, values: number[], size: number) =>
		geometry.setAttribute(name, new T.Float32BufferAttribute(values, size));
	set("position", position, 3);
	set("facing", facing, 3);
	set("tone", tone, 3);
	set("place", place, 4);
	geometry.setIndex(index);
	return geometry;
}

// The glow follows the brightness of its lamps by itself.
export function glow(geometry: T.BufferGeometry, bank: Lamps) {
	const mesh = new T.Mesh(geometry, material);
	const levels = Object.values(names).map((name) => bank[name]);
	Object.defineProperty(mesh, "visible", {
		get: () => levels.some((lamp) => lamp.emissiveIntensity > 0),
	});
	mesh.raycast = () => {};
	mesh.renderOrder = 3;
	mesh.onBeforeRender = () => {
		material.uniforms.power.value = levels.map(
			(lamp) => lamp.emissiveIntensity,
		);
		material.uniforms.failed.value = levels.map(failedSide);
		material.uniformsNeedUpdate = true;
	};
	return mesh;
}
