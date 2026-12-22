import * as T from "three";
import { surface } from "./materials.ts";
import { keepShared, layers } from "./shapes.ts";

// Scenes are written as thousands of simple parts and drawn as a few large
// meshes. Baking moves the colour of each part into its vertices, so that all
// painted things share one material and one draw call.

interface Part {
	mesh: T.Mesh;
	geometry: T.BufferGeometry;
	material: T.Material;
	matrix: T.Matrix4;
}
// Visit every mesh below a root, and every instance on its own, with its
// position relative to the root. Plants bring their own batches.
function parts(root: T.Object3D, visit: (part: Part) => void) {
	root.updateWorldMatrix(true, true);
	const inverse = root.matrixWorld.clone().invert();
	const walk = (o: T.Object3D) => {
		if (o instanceof T.LOD) return;
		if (o instanceof T.Mesh && !Array.isArray(o.material)) {
			const { geometry, material } = o;
			const base = new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld);
			if (o instanceof T.InstancedMesh)
				for (let i = 0; i < o.count; i++) {
					const matrix = new T.Matrix4();
					o.getMatrixAt(i, matrix);
					visit({
						mesh: o,
						geometry,
						material,
						matrix: matrix.premultiply(base),
					});
				}
			else visit({ mesh: o, geometry, material, matrix: base });
		}
		for (const child of [...o.children]) walk(child);
	};
	walk(root);
}

// ---------------------------------------------------------------- Merging ---

const point = new T.Vector3();
const normal = new T.Vector3();
const normalMatrix = new T.Matrix3();

// Join parts into one geometry around an origin close to all of them, which
// keeps full precision on a map of several kilometres.
function join(
	items: Part[],
	origin: T.Vector3,
	with_: { normals?: boolean; colours?: boolean; uvs?: boolean },
) {
	let vertices = 0,
		corners = 0;
	for (const { geometry } of items) {
		vertices += geometry.attributes.position.count;
		corners += geometry.index?.count ?? geometry.attributes.position.count;
	}
	const position = new Float32Array(3 * vertices);
	const normals = with_.normals ? new Int8Array(4 * vertices) : undefined;
	const colours = with_.colours ? new Uint16Array(4 * vertices) : undefined;
	const uvs = with_.uvs ? new Float32Array(2 * vertices) : undefined;
	const index = new Uint32Array(corners);
	let v = 0,
		c = 0;
	for (const { geometry, matrix, material } of items) {
		const from = geometry.attributes.position;
		const { count } = from;
		normalMatrix.getNormalMatrix(matrix);
		const tint = colours && tintOf(material);
		const own = colours && geometry.getAttribute("color");
		for (let i = 0; i < count; i++) {
			const at = v + i;
			point.fromBufferAttribute(from, i).applyMatrix4(matrix).sub(origin);
			point.toArray(position, 3 * at);
			if (normals) {
				normal
					.fromBufferAttribute(geometry.attributes.normal, i)
					.applyNormalMatrix(normalMatrix)
					.multiplyScalar(127);
				normals[4 * at] = Math.round(normal.x);
				normals[4 * at + 1] = Math.round(normal.y);
				normals[4 * at + 2] = Math.round(normal.z);
			}
			if (colours && tint) {
				colours[4 * at] = 65535 * tint.r * (own ? own.getX(i) : 1);
				colours[4 * at + 1] = 65535 * tint.g * (own ? own.getY(i) : 1);
				colours[4 * at + 2] = 65535 * tint.b * (own ? own.getZ(i) : 1);
				colours[4 * at + 3] = 65535 * (own?.itemSize === 4 ? own.getW(i) : 1);
			}
			if (uvs && geometry.attributes.uv) {
				uvs[2 * at] = geometry.attributes.uv.getX(i);
				uvs[2 * at + 1] = geometry.attributes.uv.getY(i);
			}
		}
		// A mirrored part turns inside out. Restore the order of its corners.
		const flip = matrix.determinant() < 0;
		const total = geometry.index?.count ?? count;
		for (let i = 0; i < total; i++) {
			const k = flip ? i + [0, 1, -1][i % 3] : i;
			index[c + i] = v + (geometry.index?.getX(k) ?? k);
		}
		v += count;
		c += total;
	}
	const joined = new T.BufferGeometry();
	const add = (
		name: string,
		array: T.TypedArray | undefined,
		size: number,
		normalized = false,
	) => {
		if (array)
			joined.setAttribute(name, new T.BufferAttribute(array, size, normalized));
	};
	add("position", position, 3);
	add("normal", normals, 4, true);
	add("color", colours, 4, true);
	add("uv", uvs, 2);
	joined.setIndex(new T.BufferAttribute(index, 1));
	return joined;
}

// --------------------------------------------------------------- Scenery ---

const painted = keepShared(new T.MeshLambertMaterial({ vertexColors: true }));
painted.name = "Painted scenery";
const white = new T.Color("#ffffff");
const tintOf = (material: T.Material) =>
	material instanceof T.MeshStandardMaterial ||
	material instanceof T.MeshLambertMaterial
		? material.color
		: white;
// The material that draws a part after baking. Plain colours and the surfaces
// from materials.ts differ in their tint alone.
function common(material: T.Material) {
	if (material.userData.plain) return painted;
	if (material.userData.surface) return surface(material.userData.surface);
	return material;
}
const caster = keepShared(new T.MeshBasicMaterial());

function group<Item>(items: Item[], key: (item: Item) => string) {
	const groups = new Map<string, Item[]>();
	for (const item of items) {
		const name = key(item);
		const list = groups.get(name);
		if (list) list.push(item);
		else groups.set(name, [item]);
	}
	return groups;
}

// Replace everything below a group by merged meshes, one for each material in
// each square of the map. Named markers stay. Nothing in here can move later.
export function bake(root: T.Object3D, cell = 60) {
	const all: Part[] = [];
	parts(root, (part) => all.push(part));
	// Plants bring their own batches, and markers have to be found again.
	const kept: T.Object3D[] = [];
	const collect = (o: T.Object3D) => {
		if (o.userData.batched) kept.push(o);
		else {
			if (o !== root && o.name && !(o instanceof T.Mesh)) {
				const marker = new T.Object3D();
				marker.name = o.name;
				marker.matrixWorld.copy(o.matrixWorld);
				kept.push(marker);
			}
			for (const child of o.children) collect(child);
		}
	};
	collect(root);
	const square = ({ geometry, matrix }: Part) => {
		if (!geometry.boundingSphere) geometry.computeBoundingSphere();
		point.copy(geometry.boundingSphere?.center ?? point).applyMatrix4(matrix);
		return `${Math.round(point.x / cell)}/${Math.round(point.z / cell)}`;
	};
	const middle = (items: Part[]) => {
		const box = new T.Box3();
		for (const { matrix } of items)
			box.expandByPoint(point.setFromMatrixPosition(matrix));
		return box.getCenter(new T.Vector3()).round();
	};
	const result: T.Mesh[] = [];
	const visible = all.filter(
		({ mesh }) => !mesh.layers.isEnabled(layers.caster),
	);
	for (const items of group(
		visible,
		(part) =>
			`${common(part.material).uuid} ${part.mesh.layers.mask} ${part.mesh.renderOrder} ${square(part)}`,
	).values()) {
		const [{ mesh, material }] = items;
		const shared = common(material);
		const origin = middle(items);
		const merged = new T.Mesh(
			join(items, origin, {
				normals: !(shared instanceof T.MeshBasicMaterial),
				colours: shared !== material || shared.vertexColors,
				uvs: !shared.userData.surface && shared !== painted,
			}),
			shared,
		);
		merged.name = shared.name;
		merged.position.copy(origin);
		merged.receiveShadow = true;
		merged.layers.mask = mesh.layers.mask;
		merged.renderOrder = mesh.renderOrder;
		result.push(merged);
	}
	for (const items of group(
		all.filter((part) => part.mesh.castShadow && extent(part) > 0.12),
		square,
	).values())
		result.push(shadow(items, middle(items)));
	const inverse = root.matrixWorld.clone().invert();
	const place = new T.Matrix4();
	for (const o of kept)
		place
			.multiplyMatrices(inverse, o.matrixWorld)
			.decompose(o.position, o.quaternion, o.scale);
	root.clear();
	for (const o of [...result, ...kept]) root.add(o);
	for (const mesh of result) {
		mesh.updateMatrix();
		mesh.matrixAutoUpdate = false;
	}
}

// --------------------------------------------------------------- Shadows ---

// Pull all corners onto a grid about as fine as the shadow map. Triangles that
// collapse or repeat are dropped, and small parts vanish on the way.
const mask = 0.05;
function coarse({ attributes: { position }, index }: T.BufferGeometry) {
	const corners = new Map<number, number>();
	const place = new Uint32Array(position.count);
	const points: number[] = [];
	const near = (v: number) => Math.round(v / mask);
	for (let i = 0; i < position.count; i++) {
		const x = near(position.getX(i)),
			y = near(position.getY(i)),
			z = near(position.getZ(i));
		// 16 bits for each direction reach 1.6 km from the origin of the mesh.
		const key = (x + 32768) * 4294967296 + (y + 32768) * 65536 + (z + 32768);
		let at = corners.get(key);
		if (at === undefined) {
			at = points.length / 3;
			corners.set(key, at);
			points.push(position.getX(i), position.getY(i), position.getZ(i));
		}
		place[i] = at;
	}
	const kept: number[] = [];
	const seen = new Set<string>();
	const total = index?.count ?? position.count;
	for (let i = 0; i < total; i += 3) {
		const [a, b, c] = [0, 1, 2].map(
			(k) => place[index ? index.getX(i + k) : i + k],
		);
		if (a === b || b === c || a === c) continue;
		const key = [a, b, c].sort((p, q) => p - q).join();
		if (seen.has(key)) continue;
		seen.add(key);
		kept.push(a, b, c);
	}
	const geometry = new T.BufferGeometry();
	geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
	geometry.setIndex(kept);
	return geometry;
}
function shadow(items: Part[], origin: T.Vector3) {
	const mesh = new T.Mesh(coarse(join(items, origin, {})), caster);
	mesh.name = "Shadow caster";
	mesh.position.copy(origin);
	mesh.castShadow = true;
	mesh.layers.set(layers.caster);
	return mesh;
}

const size = new T.Vector3();
// The longest edge of a part in metres.
function extent({ geometry, matrix }: Part) {
	if (!geometry.boundingBox) geometry.computeBoundingBox();
	geometry.boundingBox
		?.getSize(size)
		.multiply(point.setFromMatrixScale(matrix));
	return Math.max(size.x, size.y, size.z);
}

// A shadow needs the outline of a vehicle and not its screws. One mesh that
// only the sun sees takes over for all the parts.
export function castAsOne(root: T.Object3D) {
	const items: Part[] = [];
	const hidden = (o: T.Object3D | null): boolean =>
		!!o && o !== root && (!o.visible || hidden(o.parent));
	parts(root, (part) => {
		if (part.mesh.castShadow && !hidden(part.mesh)) items.push(part);
	});
	root.traverse((o) => {
		o.castShadow = false;
	});
	if (items.length) root.add(shadow(items, new T.Vector3()));
}
