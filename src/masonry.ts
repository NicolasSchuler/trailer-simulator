import * as T from "three";
import { type Sheet, sheetOf } from "./picture-stack.ts";
import type { Site } from "./road-land.ts";

// Builds scenery out of faces and joins everything of one material in one
// square of the map into a single mesh. Each square has its own origin, which
// keeps the positions exact on a map of several kilometres.

// Parts are given in metres relative to a site: to the right, up and back.
export type Corner = readonly [right: number, up: number, back: number];
// Points of a cross-section, seen from behind: to the right and up.
export type Section = readonly (readonly [right: number, up: number])[];
// A colour, with the name of a painted surface in front of it if it has one:
// "#e8e8e4" or "brick #a9705a".
export type Look = string;

const looks = new Map<Look, number[]>();
const plain = [1, 1, 1, 1];
function read(look: Look) {
	let tint = looks.get(look);
	if (!tint) {
		const [colour, sheet] = look.split(" ").reverse();
		const number = sheet ? sheetOf(sheet as Sheet) + 1 : 0;
		tint = [...new T.Color(colour).toArray(), number / 15];
		looks.set(look, tint);
	}
	return tint;
}

// One mesh in the making. Its arrays grow as needed.
export class Pile {
	size = 0;
	readonly index: number[] = [];
	private position = new Float32Array(3 * 256);
	private normal = new Int8Array(4 * 256);
	private tint = new Uint16Array(4 * 256);
	private uv = new Float32Array(2 * 256);
	private pictured = false;
	private x: number;
	private z: number;
	constructor(x: number, z: number) {
		this.x = x;
		this.z = z;
	}
	private grow() {
		const larger = <A extends Float32Array | Int8Array | Uint16Array>(
			old: A,
		) => {
			const next = new (old.constructor as new (n: number) => A)(
				2 * old.length,
			);
			next.set(old);
			return next;
		};
		this.position = larger(this.position);
		this.normal = larger(this.normal);
		this.tint = larger(this.tint);
		this.uv = larger(this.uv);
	}
	add(
		x: number,
		y: number,
		z: number,
		nx: number,
		ny: number,
		nz: number,
		tint = plain,
	) {
		const i = this.size++;
		if (3 * i === this.position.length) this.grow();
		this.position[3 * i] = x - this.x;
		this.position[3 * i + 1] = y;
		this.position[3 * i + 2] = z - this.z;
		this.normal[4 * i] = Math.round(127 * nx);
		this.normal[4 * i + 1] = Math.round(127 * ny);
		this.normal[4 * i + 2] = Math.round(127 * nz);
		for (let k = 0; k < 4; k++)
			this.tint[4 * i + k] = Math.round(65535 * tint[k]);
		return i;
	}
	// Where the corner added last lies in a picture.
	map(u: number, v: number, i = this.size - 1) {
		this.pictured = true;
		this.uv[2 * i] = u;
		this.uv[2 * i + 1] = v;
	}
	mesh(material: T.Material) {
		const { size } = this;
		const geometry = new T.BufferGeometry();
		const set = (
			name: string,
			array: T.TypedArray,
			width: number,
			unit = false,
		) =>
			geometry.setAttribute(
				name,
				new T.BufferAttribute(array.slice(0, width * size), width, unit),
			);
		set("position", this.position, 3);
		set("normal", this.normal, 4, true);
		if (this.pictured) set("uv", this.uv, 2);
		if ("vertexColors" in material && material.vertexColors)
			set("color", this.tint, 4, true);
		geometry.setIndex(this.index);
		const mesh = new T.Mesh(geometry, material);
		mesh.name = material.name;
		mesh.position.set(this.x, 0, this.z);
		mesh.updateMatrix();
		mesh.matrixAutoUpdate = false;
		mesh.receiveShadow = true;
		geometry.computeBoundingSphere();
		return mesh;
	}
}

export class Masonry {
	private piles = new Map<number, Pile>();
	private material: T.Material;
	private cell: number;
	constructor(material: T.Material, cell: number) {
		this.material = material;
		this.cell = cell;
	}
	pile(x: number, z: number) {
		const i = Math.floor(x / this.cell),
			j = Math.floor(z / this.cell);
		const key = 4096 * i + j;
		let pile = this.piles.get(key);
		if (!pile) {
			pile = new Pile((i + 0.5) * this.cell, (j + 0.5) * this.cell);
			this.piles.set(key, pile);
		}
		return pile;
	}

	// A flat face through points of the map: x, y and z of every corner in
	// counterclockwise order, seen from the side that the light falls on.
	private polygon(pile: Pile, look: Look, p: number[], uv?: readonly number[]) {
		const n = p.length / 3;
		let nx = 0,
			ny = 0,
			nz = 0;
		for (let i = 0; i < n; i++) {
			const a = 3 * i,
				b = 3 * ((i + 1) % n);
			nx += (p[a + 1] - p[b + 1]) * (p[a + 2] + p[b + 2]);
			ny += (p[a + 2] - p[b + 2]) * (p[a] + p[b]);
			nz += (p[a] - p[b]) * (p[a + 1] + p[b + 1]);
		}
		const length = Math.hypot(nx, ny, nz);
		if (length < 1e-7) return;
		const tint = read(look);
		const first = pile.size;
		for (let i = 0; i < n; i++) {
			pile.add(
				p[3 * i],
				p[3 * i + 1],
				p[3 * i + 2],
				nx / length,
				ny / length,
				nz / length,
				tint,
			);
			if (uv) pile.map(uv[2 * i], uv[2 * i + 1]);
		}
		for (let i = 2; i < n; i++)
			pile.index.push(first, first + i - 1, first + i);
	}

	// A flat face at a site. Pictures need a place for every corner.
	face(
		at: Site,
		look: Look,
		corners: readonly Corner[],
		uv?: readonly number[],
	) {
		const c = Math.cos(at.yaw),
			s = Math.sin(at.yaw);
		const p: number[] = [];
		for (const [right, up, back] of corners)
			p.push(
				at.x + right * c - back * s,
				at.y + up,
				at.z + right * s + back * c,
			);
		this.polygon(this.pile(at.x, at.z), look, p, uv);
	}

	// A box around a middle point. Its underside is left out.
	box(
		at: Site,
		look: Look,
		x: number,
		y: number,
		z: number,
		w: number,
		h: number,
		l: number,
	) {
		const x0 = x - w / 2,
			x1 = x + w / 2,
			y0 = y - h / 2,
			y1 = y + h / 2;
		this.prism(
			at,
			look,
			[
				[x0, y0],
				[x1, y0],
				[x1, y1],
				[x0, y1],
			],
			z - l / 2,
			z + l / 2,
			1,
		);
	}

	// A cross-section, counterclockwise as seen from behind, drawn from front to
	// back. The first sides can be left out.
	prism(
		at: Site,
		look: Look,
		section: Section,
		front: number,
		back: number,
		skip = 0,
	) {
		const n = section.length;
		for (let i = skip; i < n; i++) {
			const [ax, ay] = section[i],
				[bx, by] = section[(i + 1) % n];
			this.face(at, look, [
				[ax, ay, back],
				[ax, ay, front],
				[bx, by, front],
				[bx, by, back],
			]);
		}
		this.face(
			at,
			look,
			section.map(([x, y]) => [x, y, back] as const),
		);
		this.face(
			at,
			look,
			section.toReversed().map(([x, y]) => [x, y, front] as const),
		);
	}

	// An upright pole with a few sides.
	pole(
		at: Site,
		look: Look,
		x: number,
		z: number,
		from: number,
		to: number,
		radius: number,
		sides = 6,
		top = radius,
	) {
		const ring = (r: number, y: number) =>
			Array.from({ length: sides }, (_, i): Corner => {
				const a = (2 * Math.PI * (i + 0.5)) / sides;
				return [x + r * Math.cos(a), y, z - r * Math.sin(a)];
			});
		const low = ring(radius, from),
			high = ring(top, to);
		for (let i = 0; i < sides; i++) {
			const j = (i + 1) % sides;
			this.face(at, look, [low[i], low[j], high[j], high[i]]);
		}
		if (top) this.face(at, look, high);
	}

	// Rows of points, each a list of x, y and z, joined into a skin. Seen along
	// the rows, the points of a floor run from right to left, and those of a
	// wall that faces right run upwards. Every strip between them may have a look
	// of its own, and an empty one leaves it open.
	skin(rows: readonly number[][], look: Look | readonly Look[]) {
		for (let i = 1; i < rows.length; i++) {
			const a = rows[i - 1],
				b = rows[i];
			const pile = this.pile(a[0], a[2]);
			for (let k = 0; k < a.length - 3; k += 3) {
				const own = typeof look === "string" ? look : look[k / 3];
				if (!own) continue;
				this.polygon(pile, own, [
					a[k],
					a[k + 1],
					a[k + 2],
					b[k],
					b[k + 1],
					b[k + 2],
					b[k + 3],
					b[k + 4],
					b[k + 5],
					a[k + 3],
					a[k + 4],
					a[k + 5],
				]);
			}
		}
	}
	// A cross-section drawn along a line of sites.
	sweep(line: readonly Site[], look: Look | readonly Look[], section: Section) {
		this.skin(
			line.map((at) => across(at, section)),
			look,
		);
	}

	// Small things need not be drawn beyond a certain reach.
	draw(parent: T.Object3D, { shadows = false, reach = Infinity } = {}) {
		return Array.from(this.piles.values(), (pile) => {
			const mesh = pile.mesh(this.material);
			mesh.castShadow = shadows;
			mesh.userData.reach = reach;
			parent.add(mesh);
			return mesh;
		});
	}
}

// Hides whatever is too far away to be made out: small things after a few
// hundred metres, and everything behind the haze.
export class Reach {
	private places: { mesh: T.Mesh; reach: number; around: T.Sphere }[];
	constructor(meshes: T.Mesh[]) {
		this.places = meshes.map((mesh) => {
			const holder = mesh instanceof T.InstancedMesh ? mesh : mesh.geometry;
			if (!holder.boundingSphere) holder.computeBoundingSphere();
			mesh.updateWorldMatrix(true, false);
			const around = new T.Sphere()
				.copy(holder.boundingSphere as T.Sphere)
				.applyMatrix4(mesh.matrixWorld);
			return { mesh, reach: mesh.userData.reach ?? Infinity, around };
		});
	}
	update(eye: T.Vector3, sight: number) {
		for (const { mesh, reach, around } of this.places) {
			const { center, radius } = around;
			mesh.visible =
				Math.hypot(center.x - eye.x, center.z - eye.z) - radius <
				Math.min(reach, sight);
		}
	}
}

// The points of a cross-section at a site.
const across = (at: Site, section: Section) =>
	section.flatMap(([right, up]) => [
		at.x + right * Math.cos(at.yaw),
		at.y + up,
		at.z + right * Math.sin(at.yaw),
	]);
