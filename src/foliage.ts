import * as T from "three";
import {
	atlasSize,
	type Bark,
	between,
	choose,
	cutout,
	drawing,
	paintAtlas,
	spray,
	spriteAt,
	tau,
	texture,
} from "./leaf-atlas.ts";
import { kinds, type Plant, recipes, type Sketch } from "./plant-shapes.ts";
import { keepShared, layers, randomSource } from "./shapes.ts";
import { sunDirection } from "./sun.ts";

// Trees, bushes and hedges. Every kind has a few seeded shapes made from a
// branch skeleton and alpha-tested sprays of leaves. All of them share one
// painted atlas, so a cell of the map needs one draw call for each shape.
// Beyond a certain distance a cell draws one card for each plant instead.
export interface Planting {
	kind: Plant;
	x: number;
	z: number;
	y?: number;
	height: number;
	seed?: number;
	// Direction of a clipped hedge. A row aligns itself when this is left out.
	yaw?: number;
}
interface PlantOptions {
	// Edge length of the square groups used for culling, in metres.
	cell?: number;
	shadows?: boolean;
	// Draw only the cheap cards. For woods and hills nobody drives up to.
	distant?: boolean;
	// Join the full plants of a cell into one mesh. That saves draw calls and
	// costs memory, so it suits a street or a yard and not a whole map.
	merge?: boolean;
}

// --------------------------------------------------------------- Shading ---

// Leaves scatter light. Wrap it around the crown and let some of it through
// when the sun stands behind the tree. Bark keeps its ordinary shading.
const scatter = T.ShaderChunk.lights_lambert_pars_fragment
	// A crown is open to the sky on all sides, so its shaded half is not black.
	.replace(
		"reflectedLight.indirectDiffuse += irradiance",
		"reflectedLight.indirectDiffuse += ( 1. + .4 * vLeaf.y ) * irradiance",
	)
	.replace(
		/void RE_Direct_Lambert\([\s\S]*?\n}\n/,
		`void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float facing = dot( geometryNormal, directLight.direction );
	float wrapped = mix( saturate( facing ), saturate( facing * .66 + .34 ), vLeaf.y );
	float behind = saturate( - dot( geometryViewDir, directLight.direction ) );
	float glow = vLeaf.y * behind * behind * behind * .5 * vLeaf.x;
	vec3 irradiance = directLight.color * ( wrapped + glow * vec3( 1.05, 1.2, .5 ) );
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
`,
	);
// Alpha loses coverage in small mip levels, which would make trees thinner
// with distance. Raise it again by the level in use.
const coverage = `#include <map_fragment>
	vec2 texel = vMapUv * float( textureSize( map, 0 ).x );
	vec2 dx = dFdx( texel ), dy = dFdy( texel );
	float level = max( 0., .5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) ) );
	diffuseColor.a *= 1. + level * .22;`;
// Plants closer to the camera than this many metres make way, for a view from
// outside that would otherwise end in a hedge or in the crown of a tree.
export const clearing = { value: 0 };
const opening = `
	diffuseColor.a *= smoothstep( .8, 1., length( vViewPosition ) / max( clearing, .001 ) );`;
// A card seen edge-on turns into a streak. Fade it before that happens.
const grazing = `
	vec3 side = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
	float open = abs( dot( side, normalize( vViewPosition ) ) );
	diffuseColor.a *= mix( 1., smoothstep( .06, .34, open ), vLeaf.y );`;

function leafy(map: T.Texture, billboard: boolean) {
	const material = new T.MeshLambertMaterial({
		map,
		alphaTest: 0.42,
		side: T.DoubleSide,
	});
	material.name = billboard ? "Distant foliage" : "Foliage";
	// Leaves already wrap the light around the crown.
	material.defines = { GRAIN: "0." };
	material.onBeforeCompile = (shader) => {
		shader.uniforms.clearing = clearing;
		shader.vertexShader = `varying vec2 vLeaf;
		${billboard ? "attribute vec4 sprite;" : "attribute vec2 leaf;"}
		${shader.vertexShader
			.replace(
				"#include <uv_vertex>",
				billboard
					? `vMapUv = sprite.xy + uv * sprite.zw;
				vLeaf = vec2( mix( .8, 1., uv.y ), 1. );`
					: `#include <uv_vertex>
				vLeaf = leaf;`,
			)
			.replace(
				"#include <color_vertex>",
				`#include <color_vertex>
				#if defined( USE_INSTANCING_COLOR ) || defined( USE_COLOR )
				#ifdef USE_COLOR
				vColor.rgb *= 2.;
				#endif
				vColor.rgb = mix( vec3( 1. ), vColor.rgb, vLeaf.y )${billboard ? "" : " * vLeaf.x"};
				#endif`,
			)
			.replace(
				"#include <beginnormal_vertex>",
				billboard
					? `vec3 stem = ( modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. ) ).xyz;
				vec2 toEye = normalize( cameraPosition.xz - stem.xz + vec2( 1e-4 ) );
				vec3 across = vec3( toEye.y, 0., - toEye.x );
				vec3 objectNormal = across * normal.x + vec3( 0., normal.y, 0. ) + vec3( toEye.x, 0., toEye.y ) * normal.z;`
					: "#include <beginnormal_vertex>",
			)
			.replace(
				"#include <begin_vertex>",
				billboard
					? "vec3 transformed = across * position.x + vec3( 0., position.y, 0. );"
					: "#include <begin_vertex>",
			)}`;
		shader.fragmentShader = `varying vec2 vLeaf;
		uniform float clearing;
		${shader.fragmentShader
			.replace(
				"#include <map_fragment>",
				coverage + opening + (billboard ? "" : grazing),
			)
			.replace("#include <lights_lambert_pars_fragment>", scatter)
			// Both sides of a card belong to the same crown.
			.replace(
				"#include <normal_fragment_begin>",
				`vec3 normal = normalize( vNormal );
				vec3 nonPerturbedNormal = normal;`,
			)}`;
	};
	material.customProgramCacheKey = () => material.name;
	return material;
}

// The shadow pass draws one card for each plant, square to the sun.
function shadowMaterial(map: T.Texture) {
	const material = new T.MeshDepthMaterial({ map, alphaTest: 0.42 });
	material.onBeforeCompile = (shader) => {
		shader.vertexShader = `attribute vec4 sprite;
		${shader.vertexShader.replace(
			"#include <uv_vertex>",
			"vMapUv = sprite.xy + uv * sprite.zw;",
		)}`;
	};
	return material;
}

// --------------------------------------------------------------- Library ---

interface Shape {
	geometry: T.BufferGeometry;
	// Position of the flat picture in the second atlas, and its width.
	sprite: T.Vector4;
	width: number;
}
interface Library {
	shapes: Record<Plant, Shape[]>;
	near: T.Material;
	merged: T.Material;
	far: T.Material;
	depth: T.Material;
	card: T.BufferGeometry;
	caster: T.BufferGeometry;
	tuft: T.BufferGeometry;
}
let library: Library | undefined;
const shared = () => {
	library ??= build();
	return library;
};
const pictureSize = 1024;
const picture = 256;

// Paint each plant once from the side with the same sprays, so that a tree
// keeps its outline when a card replaces it.
function paintPictures(leaves: HTMLCanvasElement, sketches: Sketch[]) {
	const c = drawing(pictureSize, true);
	const half = atlasSize / 2;
	const shades = Array.from({ length: 6 }, (_, i) => {
		const copy = drawing(half);
		copy.drawImage(leaves, 0, 0, half, half);
		copy.globalCompositeOperation = "source-atop";
		copy.fillStyle = `rgba(6,10,3,${0.7 * (1 - i / 5)})`;
		copy.fillRect(0, 0, half, half);
		return copy.canvas;
	});
	const barkTone: Record<Bark, string> = {
		oak: "#4a4034",
		birch: "#bdb9ae",
		pine: "#7d5a42",
	};
	return {
		context: c,
		widths: sketches.map((s, i) => {
			const ox = (i % 4) * picture + picture / 2,
				oy = Math.floor(i / 4) * picture + picture - 3;
			let wide = 0;
			for (let k = 0; k < s.position.length; k += 3)
				wide = Math.max(wide, Math.abs(s.position[k]));
			wide = Math.min(1.4, 2 * wide * 1.02);
			// Fit wide bushes into the square as well as slim trees.
			const sx = (picture - 8) / wide,
				sy = picture - 8;
			c.save();
			c.beginPath();
			c.rect(ox - picture / 2 + 2, oy - picture + 5, picture - 4, picture - 4);
			c.clip();
			const parts: { z: number; draw: () => void }[] = [];
			for (const l of s.limbs)
				parts.push({
					z: (l.a.z + l.b.z) / 2,
					draw: () => {
						c.setTransform(1, 0, 0, 1, 0, 0);
						c.strokeStyle = barkTone[l.bark];
						c.lineWidth = Math.max(1.2, (l.ra + l.rb) * sy);
						c.beginPath();
						c.moveTo(ox + l.a.x * sx, oy - l.a.y * sy);
						c.lineTo(ox + l.b.x * sx, oy - l.b.y * sy);
						c.stroke();
					},
				});
			for (const card of s.cards) {
				const [a, b, , d] = card.corners;
				const at = spriteAt(card.sprite);
				parts.push({
					z: (a.z + b.z + card.corners[2].z + d.z) / 4,
					draw: () => {
						c.setTransform(
							(b.x - a.x) * sx,
							-(b.y - a.y) * sy,
							(a.x - d.x) * sx,
							-(a.y - d.y) * sy,
							ox + d.x * sx,
							oy - d.y * sy,
						);
						c.drawImage(
							shades[Math.round(T.MathUtils.clamp(card.shade, 0, 1) * 5)],
							(at.x + card.from * spray) / 2,
							at.y / 2,
							((card.to - card.from) * spray) / 2,
							spray / 2,
							0,
							0,
							1,
							1,
						);
					},
				});
			}
			parts.sort((a, b) => a.z - b.z);
			for (const part of parts) part.draw();
			c.restore();
			return wide;
		}),
	};
}

function build(): Library {
	const sketches = kinds.flatMap((kind, k) =>
		Array.from({ length: recipes[kind].shapes }, (_, i) =>
			recipes[kind].draw(randomSource(97 + 131 * k + 17 * i)),
		),
	);
	// Tests plant a scene in Node, where nothing can paint the leaves.
	const blank = () => texture(new Uint8Array(4), 1);
	let leaves: T.Texture, pictures: T.Texture, widths: number[];
	if (typeof document === "undefined") {
		leaves = blank();
		pictures = blank();
		widths = sketches.map(() => 1);
	} else {
		const c = drawing(atlasSize);
		paintAtlas(c);
		const flat = paintPictures(c.canvas, sketches);
		leaves = cutout(c, 64);
		pictures = cutout(flat.context, 64);
		widths = flat.widths;
	}
	let n = 0;
	const shapes = {} as Record<Plant, Shape[]>;
	for (const kind of kinds) {
		shapes[kind] = Array.from({ length: recipes[kind].shapes }, () => {
			const i = n++;
			return {
				geometry: keepShared(sketches[i].geometry()),
				sprite: new T.Vector4(
					((i % 4) * picture + 4) / pictureSize,
					(Math.floor(i / 4) * picture + picture - 3) / pictureSize,
					(picture - 8) / pictureSize,
					-(picture - 8) / pictureSize,
				),
				width: widths[i],
			};
		});
	}
	// The card bulges towards the viewer in its normals only.
	const card = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
	card.setAttribute(
		"normal",
		new T.Float32BufferAttribute(
			[-0.72, 0.62, 0.5, 0.72, 0.62, 0.5, -0.72, -0.12, 0.6, 0.72, -0.12, 0.6],
			3,
		),
	);
	const merged = leafy(leaves, false);
	merged.vertexColors = true;
	const near = leafy(leaves, false),
		far = leafy(pictures, true),
		depth = shadowMaterial(pictures);
	const caster = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
	const tuft = grassCards();
	keepShared(near, merged, far, depth, leaves, pictures, card, caster, tuft);
	return { shapes, near, merged, far, depth, card, caster, tuft };
}
// Two crossed cards, lit like the ground they grow from.
function grassCards() {
	const at = spriteAt("tuft");
	const position: number[] = [],
		uv: number[] = [],
		leaf: number[] = [],
		index: number[] = [];
	for (const [i, angle] of [0.3, 1.9].entries()) {
		for (const [u, v] of [
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1],
		]) {
			const x = (u - 0.5) * 0.92;
			position.push(x * Math.cos(angle), v, x * Math.sin(angle));
			uv.push(
				(at.x + (0.08 + 0.84 * u) * spray) / atlasSize,
				(at.y + (0.985 - 0.97 * v) * spray) / atlasSize,
			);
			leaf.push(0.72 + 0.34 * v, 1);
		}
		for (const k of [0, 1, 2, 0, 2, 3]) index.push(4 * i + k);
	}
	const geometry = new T.BufferGeometry();
	const add = (name: string, values: number[], size: number) =>
		geometry.setAttribute(name, new T.Float32BufferAttribute(values, size));
	add("position", position, 3);
	add("uv", uv, 2);
	add("leaf", leaf, 2);
	add("normal", Array.from({ length: 8 }, () => [0, 1, 0]).flat(), 3);
	geometry.setIndex(index);
	return geometry;
}

// --------------------------------------------------------------- Planting ---

const hash = (x: number, z: number) =>
	(Math.imul(Math.round(x * 97) ^ 0x5bd1, 73856093) ^
		Math.imul(Math.round(z * 89) ^ 0x35a7, 19349663)) |
	0;

// A cell shows full plants to a camera nearby and cards to one far away. The
// choice depends on the distance only, because the mirrors and the main view
// draw the same cell one after the other.
class Cell extends T.LOD {
	near = new T.Group();
	far = new T.Group();
	private reach: number;
	private static eye = new T.Vector3();
	private static middle = new T.Vector3();
	constructor(reach: number) {
		super();
		this.reach = reach;
		this.add(this.near, this.far);
	}
	override update(camera: T.Camera) {
		const eye = Cell.eye.setFromMatrixPosition(camera.matrixWorld);
		const middle = Cell.middle.setFromMatrixPosition(this.matrixWorld);
		const detail = (camera.userData.detail as number | undefined) ?? 1;
		const close =
			this.near.children.length > 0 &&
			eye.distanceTo(middle) < this.reach * detail;
		this.near.visible = close;
		this.far.visible = !close;
	}
}

// Rows of hedge turn towards their closest neighbour, so that the clipped
// sides line up without a direction in the data.
function hedgeRows(plants: Planting[]) {
	const row = plants.filter((p) => p.kind === "hedge" && p.yaw === undefined);
	const yaws = new Map<Planting, number>();
	const grid = new Map<string, Planting[]>();
	const key = (x: number, z: number) =>
		`${Math.floor(x / 3)}/${Math.floor(z / 3)}`;
	for (const p of row) {
		const k = key(p.x, p.z);
		const list = grid.get(k);
		if (list) list.push(p);
		else grid.set(k, [p]);
	}
	for (const p of row) {
		let best = 9,
			yaw = 0;
		for (let i = -1; i <= 1; i++)
			for (let j = -1; j <= 1; j++)
				for (const q of grid.get(key(p.x + 3 * i, p.z + 3 * j)) ?? []) {
					const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
					if (q === p || d >= best) continue;
					best = d;
					yaw = Math.atan2(-(q.z - p.z), q.x - p.x);
				}
		yaws.set(p, yaw);
	}
	return yaws;
}

// One plant with its own shape, size, direction and tint.
interface Specimen {
	shape: Shape;
	hedge: boolean;
	tall: boolean;
	at: T.Vector3;
	yaw: number;
	size: T.Vector3;
	tint: T.Color;
}
const up = new T.Vector3(0, 1, 0);
const matrix = new T.Matrix4();
const turn = new T.Quaternion();
const extent = new T.Vector3();
function specimen(p: Planting, middle: T.Vector3, yaw: number | undefined) {
	const random = randomSource(p.seed ?? hash(p.x, p.z));
	random();
	const shapes = shared().shapes[p.kind];
	const hedge = p.kind === "hedge";
	const shape = choose(random, shapes);
	const girth = p.height * between(random, 0.9, 1.14);
	// Neighbours in a row of hedge are of the same sort.
	const varied = hedge ? 0.5 : 1;
	const light = between(random, 1 - 0.18 * varied, 1 + 0.1 * varied),
		warm = between(random, -0.13, 0.13) * varied;
	const turned = hedge && random() < 0.5 ? Math.PI : 0;
	return {
		shape,
		hedge,
		tall: !hedge && p.kind !== "bush",
		at: new T.Vector3(p.x, p.y ?? 0, p.z).sub(middle),
		yaw: yaw === undefined ? random() * tau : yaw + turned,
		size: hedge
			? new T.Vector3(1.08, p.height, 1.15)
			: new T.Vector3(girth, p.height, girth),
		tint: new T.Color(
			light * (1 + warm),
			light * (1 + warm * 0.2),
			light * (1 - warm * 0.8),
		),
	};
}

// Solid things come first. They hide leaves before those cost anything.
const last = 2;

// Full plants: one draw call for each shape in the cell.
function models(items: Specimen[]) {
	const byShape = new Map<Shape, Specimen[]>();
	for (const item of items) {
		const list = byShape.get(item.shape);
		if (list) list.push(item);
		else byShape.set(item.shape, [item]);
	}
	return [...byShape].map(([shape, list]) => {
		const mesh = new T.InstancedMesh(
			shape.geometry,
			shared().near,
			list.length,
		);
		for (const [i, item] of list.entries()) {
			turn.setFromAxisAngle(up, item.yaw);
			mesh.setMatrixAt(i, matrix.compose(item.at, turn, item.size));
			mesh.setColorAt(i, item.tint);
		}
		mesh.receiveShadow = true;
		mesh.renderOrder = last;
		if (list[0].tall) mesh.layers.set(layers.crowns);
		return mesh;
	});
}

// The same plants as one mesh, or two where tall trees have to be hidden from
// a camera above them.
function joined(items: Specimen[]) {
	return [true, false].flatMap((tall) => {
		const list = items.filter((item) => item.tall === tall);
		if (!list.length) return [];
		let vertices = 0,
			corners = 0;
		for (const { shape } of list) {
			vertices += shape.geometry.attributes.position.count;
			corners += shape.geometry.index?.count ?? 0;
		}
		const position = new Float32Array(3 * vertices),
			normal = new Int8Array(4 * vertices),
			uv = new Float32Array(2 * vertices),
			leaf = new Float32Array(2 * vertices),
			colour = new Uint8Array(4 * vertices),
			index = new Uint32Array(corners);
		const point = new T.Vector3(),
			normals = new T.Matrix3();
		let v = 0,
			c = 0;
		for (const { shape, at, yaw, size, tint } of list) {
			const from = shape.geometry.attributes;
			turn.setFromAxisAngle(up, yaw);
			matrix.compose(at, turn, size);
			normals.getNormalMatrix(matrix);
			for (let i = 0; i < from.position.count; i++, v++) {
				point.fromBufferAttribute(from.position, i).applyMatrix4(matrix);
				point.toArray(position, 3 * v);
				point.fromBufferAttribute(from.normal, i).applyNormalMatrix(normals);
				normal.set(
					point.toArray().map((n) => Math.round(127 * n)),
					4 * v,
				);
				uv[2 * v] = from.uv.getX(i);
				uv[2 * v + 1] = from.uv.getY(i);
				leaf[2 * v] = from.leaf.getX(i);
				leaf[2 * v + 1] = from.leaf.getY(i);
				// Tints reach a little above 1. The shader doubles them again.
				colour[4 * v] = Math.min(255, 127.5 * tint.r);
				colour[4 * v + 1] = Math.min(255, 127.5 * tint.g);
				colour[4 * v + 2] = Math.min(255, 127.5 * tint.b);
				colour[4 * v + 3] = 255;
			}
			const first = v - from.position.count;
			const order = shape.geometry.index;
			for (let i = 0; order && i < order.count; i++)
				index[c++] = first + order.getX(i);
		}
		const geometry = new T.BufferGeometry();
		const add = (
			name: string,
			values: T.TypedArray,
			size: number,
			normalized = false,
		) =>
			geometry.setAttribute(
				name,
				new T.BufferAttribute(values, size, normalized),
			);
		add("position", position, 3);
		add("normal", normal, 4, true);
		add("uv", uv, 2);
		add("leaf", leaf, 2);
		add("color", colour, 4, true);
		geometry.setIndex(new T.BufferAttribute(index, 1));
		const mesh = new T.Mesh(geometry, shared().merged);
		mesh.receiveShadow = true;
		mesh.renderOrder = last;
		if (tall) mesh.layers.set(layers.crowns);
		return [mesh];
	});
}

// Upright pictures of the plants, all in one draw call.
function pictures(
	items: { of: Specimen; yaw: number }[],
	geometry: T.BufferGeometry,
) {
	const sprite = new Float32Array(4 * items.length);
	const mesh = new T.InstancedMesh(
		geometry.clone(),
		shared().far,
		items.length,
	);
	for (const [i, { of, yaw }] of items.entries()) {
		const width = of.hedge ? 1.5 : of.size.x * of.shape.width;
		turn.setFromAxisAngle(up, yaw);
		extent.set(width, of.size.y, width);
		mesh.setMatrixAt(i, matrix.compose(of.at, turn, extent));
		mesh.setColorAt(i, of.tint);
		of.shape.sprite.toArray(sprite, 4 * i);
	}
	mesh.renderOrder = last;
	mesh.geometry.setAttribute(
		"sprite",
		new T.InstancedBufferAttribute(sprite, 4),
	);
	return mesh;
}

// A tree casts the shadow of one card that stands square to the sun. The
// cards of a hedge follow the row, so its shadow has no gaps.
function shadowCards(items: Specimen[]) {
	const sunward = Math.atan2(sunDirection.x, sunDirection.z);
	const mesh = pictures(
		items.map((of) => ({ of, yaw: of.hedge ? of.yaw : sunward })),
		shared().caster,
	);
	mesh.customDepthMaterial = shared().depth;
	mesh.castShadow = true;
	mesh.layers.set(layers.caster);
	return mesh;
}

function cellsOf<Item extends { x: number; z: number }>(
	items: Item[],
	cell: number,
) {
	const cells = new Map<string, Item[]>();
	for (const item of items) {
		const key = `${Math.floor(item.x / cell)}/${Math.floor(item.z / cell)}`;
		const list = cells.get(key);
		if (list) list.push(item);
		else cells.set(key, [item]);
	}
	return cells.values();
}
const root = (parent: T.Object3D, name: string) => {
	const group = new T.Group();
	group.name = name;
	group.userData.batched = true;
	parent.add(group);
	return group;
};

export interface Tuft {
	x: number;
	z: number;
	y?: number;
	height?: number;
}
// Blades of grass along kerbs, walls and fences. They vanish a street away,
// and the mirrors leave them out.
export function tufts(parent: T.Object3D, spots: Tuft[], cell = 24): T.Group {
	const group = root(parent, "Grass tufts");
	for (const members of cellsOf(spots, cell)) {
		const place = new Cell(cell * 0.5 + 34);
		const [{ x, y = 0, z }] = members;
		place.position.set(x, y, z);
		const mesh = new T.InstancedMesh(
			shared().tuft,
			shared().near,
			members.length,
		);
		const tint = new T.Color();
		for (const [i, spot] of members.entries()) {
			const random = randomSource(hash(spot.x, spot.z));
			random();
			const height = (spot.height ?? 0.16) * between(random, 0.6, 1.3);
			const width = height * between(random, 0.9, 1.6);
			turn.setFromAxisAngle(up, random() * tau);
			mesh.setMatrixAt(
				i,
				matrix.compose(
					new T.Vector3(spot.x - x, (spot.y ?? 0) - y, spot.z - z),
					turn,
					extent.set(width, height, width),
				),
			);
			const light = between(random, 0.7, 1.05),
				dry = random() ** 3 * 0.5;
			mesh.setColorAt(
				i,
				tint.setRGB(light * (1 + dry), light, light * (1 - dry * 0.6)),
			);
		}
		mesh.receiveShadow = true;
		mesh.layers.set(layers.detail);
		place.near.add(mesh);
		group.add(place);
	}
	return group;
}

export function plant(
	parent: T.Object3D,
	plants: Planting[],
	options: PlantOptions = {},
): T.Group {
	const {
		cell = 60,
		distant = false,
		shadows = !distant,
		merge = false,
	} = options;
	const group = root(parent, distant ? "Distant plants" : "Plants");
	const rows = hedgeRows(plants);
	for (const members of cellsOf(plants, cell)) {
		const middle = new T.Vector3();
		for (const p of members) middle.add(extent.set(p.x, p.y ?? 0, p.z));
		middle.divideScalar(members.length);
		const items = members.map((p) => specimen(p, middle, p.yaw ?? rows.get(p)));
		const place = new Cell(cell * 0.5 + 62);
		place.position.copy(middle);
		if (!distant) place.near.add(...(merge ? joined(items) : models(items)));
		place.far.add(
			pictures(
				items.map((of) => ({ of, yaw: 0 })),
				shared().card,
			),
		);
		if (shadows) place.add(shadowCards(items));
		group.add(place);
	}
	return group;
}
