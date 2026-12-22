import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Paint = string | T.Material;
// Camera layers. Every lens sees layer 0. The windscreen and its rain belong
// to the driver, small scenery skips the mirrors, and casters only ever reach
// the shadow map. Seen from above, crowns of trees would hide the kerbs.
export const layers = { glass: 1, detail: 2, caster: 3, crowns: 4 } as const;
type SharedResource = T.BufferGeometry | T.Material | T.Texture;
const shared = new WeakSet<SharedResource>();
export function keepShared<Item extends SharedResource>(
	first: Item,
	...rest: SharedResource[]
) {
	shared.add(first);
	for (const item of rest) shared.add(item);
	return first;
}
// Models share primitives, lamp materials and canvas textures. Only retire GPU
// resources that are no longer in the scene after replacing a vehicle.
export function retireModel(scene: T.Scene, removed: T.Object3D[]) {
	const unused = new Set<
		T.BufferGeometry | T.Material | T.Texture | T.InstancedMesh
	>();
	function visit(o: T.Object3D, keep: boolean) {
		if (!(o instanceof T.Mesh || o instanceof T.Sprite)) return;
		const mark = (
			item: T.BufferGeometry | T.Material | T.Texture | T.InstancedMesh,
		) => {
			if (!keep && !(item instanceof T.InstancedMesh) && shared.has(item))
				return;
			if (keep) unused.delete(item);
			else unused.add(item);
		};
		if (o instanceof T.InstancedMesh) mark(o);
		mark(o.geometry);
		for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
			mark(m);
			if (m.map) mark(m.map);
		}
	}
	for (const root of removed) root.traverse((o) => visit(o, false));
	scene.traverse((o) => visit(o, true));
	for (const item of unused) item.dispose();
}
const materials = new Map<string, T.Material>();
const cube = keepShared(new T.BoxGeometry());
export const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z);

function paint(p: Paint) {
	if (typeof p !== "string") return p;
	let m = materials.get(p);
	if (!m) {
		m = keepShared(new T.MeshStandardMaterial({ color: p, roughness: 0.83 }));
		m.userData.plain = true;
		materials.set(p, m);
	}
	return m;
}
export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
	const g = new T.Group();
	g.position.set(x, y, z);
	parent.add(g);
	return g;
}
export function mesh(
	parent: T.Object3D,
	geo: T.BufferGeometry,
	col: Paint,
	x: number,
	y: number,
	z: number,
) {
	const m = new T.Mesh(geo, paint(col));
	m.position.set(x, y, z);
	m.receiveShadow = true;
	m.castShadow = true;
	parent.add(m);
	return m;
}
export function box(
	parent: T.Object3D,
	col: Paint,
	x: number,
	y: number,
	z: number,
	w: number,
	h: number,
	l: number,
	r = 0,
) {
	const m = mesh(
		parent,
		r ? new RoundedBoxGeometry(w, h, l, 3, r) : cube,
		col,
		x,
		y,
		z,
	);
	if (!r) m.scale.set(w, h, l);
	return m;
}
const tubes = new Map<number, T.BufferGeometry>();
export function cylinder(
	parent: T.Object3D,
	col: Paint,
	x: number,
	y: number,
	z: number,
	r: number,
	h: number,
	n = 16,
) {
	let geo = tubes.get(n);
	if (!geo) {
		geo = keepShared(new T.CylinderGeometry(1, 1, 1, n));
		tubes.set(n, geo);
	}
	const m = mesh(parent, geo, col, x, y, z);
	m.scale.set(r, h, r);
	return m;
}
export function rod(
	parent: T.Object3D,
	col: Paint,
	a: T.Vector3,
	b: T.Vector3,
	r: number,
	n = 10,
) {
	const c = a.clone().lerp(b, 0.5);
	const m = cylinder(parent, col, c.x, c.y, c.z, r, a.distanceTo(b), n);
	m.quaternion.setFromUnitVectors(vec(0, 1, 0), b.clone().sub(a).normalize());
	return m;
}
export function panel(
	parent: T.Object3D,
	col: Paint,
	x: number,
	y: number,
	z: number,
	w: number,
	h: number,
) {
	const m = mesh(parent, new T.PlaneGeometry(w, h), col, x, y, z);
	m.castShadow = false;
	return m;
}
// A level rectangle. Its texture coordinates are metres.
export function slab(
	parent: T.Object3D,
	col: Paint,
	x: number,
	y: number,
	z: number,
	w: number,
	l: number,
) {
	const geometry = new T.PlaneGeometry(w, l);
	const uv = geometry.getAttribute("uv");
	for (let i = 0; i < uv.count; i++)
		uv.setXY(i, (uv.getX(i) - 0.5) * w, (uv.getY(i) - 0.5) * l);
	const m = mesh(parent, geometry, col, x, y, z);
	m.rotation.x = -Math.PI / 2;
	m.castShadow = false;
	return m;
}
export function canvasTexture(
	w: number,
	h: number,
	draw: (ctx: CanvasRenderingContext2D) => void,
	readable = false,
) {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d", { willReadFrequently: readable });
	if (!ctx) throw new Error("Canvas 2D context unavailable");
	draw(ctx);
	const tex = new T.CanvasTexture(canvas);
	tex.colorSpace = T.SRGBColorSpace;
	tex.anisotropy = 4;
	return tex;
}

export function randomSource(seed: number) {
	let n = seed;
	return () => {
		n = (Math.imul(n, 1664525) + 1013904223) | 0;
		return (n >>> 0) / 4294967296;
	};
}

export function grain(color: string, spread: number, n = 512) {
	const rand = randomSource(n);
	const tex = canvasTexture(n, n, (c) => {
		c.fillStyle = color;
		c.fillRect(0, 0, n, n);
		const img = c.getImageData(0, 0, n, n);
		for (let i = 0; i < img.data.length; i += 4) {
			const noise = (rand() + rand() - 1) * spread;
			for (let j = 0; j < 3; j++) img.data[i + j] += noise;
		}
		c.putImageData(img, 0, 0);
	});
	tex.wrapS = tex.wrapT = T.RepeatWrapping;
	return tex;
}
