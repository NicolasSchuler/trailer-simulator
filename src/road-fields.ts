import * as T from "three";
import { softNoise, wetness } from "./materials.ts";
import { type Sheet, sheetOf } from "./picture-stack.ts";
import {
	crops,
	lake,
	parcels,
	parcelTable,
	remoteness,
	shore,
} from "./road-land.ts";
import type { Terrain } from "./road-terrain.ts";

// Draws the land: verges, ditches, fields, woods and hills. One material does
// it all. It looks up the crop of a parcel in a table and takes the painted
// detail from a stack of pictures, so a square of the map is one draw call.

function table() {
	const texture = new T.DataTexture(
		parcelTable().crops,
		parcels.size,
		parcels.size,
		T.RedIntegerFormat,
		T.UnsignedByteType,
	);
	texture.internalFormat = "R8UI";
	texture.unpackAlignment = 1;
	texture.needsUpdate = true;
	return texture;
}

const layer = (name: Sheet) => sheetOf(name).toFixed(1);
const crop = (name: (typeof crops)[number]) => crops.indexOf(name);
const f = (n: number) => n.toFixed(5);

const paint = `
vec2 spot = vPlace.xz;
vec4 broad = texture2D( blotch, spot * .0131 );
vec4 middle = texture2D( blotch, spot.yx * .0973 + .41 );
vec4 close = texture2D( blotch, spot * .71 );
float pixel = max( length( dFdx( spot ) ), length( dFdy( spot ) ) );

// The parcel, as in parcelSpot().
float down = ( dot( spot, vec2( ${f(-Math.sin(parcels.turn))}, ${f(Math.cos(parcels.turn))} ) )
	+ 26. * sin( spot.x / 290. ) + 14. * sin( spot.y / 170. + 1. ) ) / ${f(parcels.depth)};
float row = floor( down );
float across = ( dot( spot, vec2( ${f(Math.cos(parcels.turn))}, ${f(Math.sin(parcels.turn))} ) )
	+ 30. * sin( spot.y / 330. + 2. ) ) / ${f(parcels.width)} + row * ${f(parcels.shift)};
vec2 parcel = vec2( floor( across ), row );
vec2 inside = vec2( across, down ) - parcel;
uint crop = texelFetch( crops, clamp( ivec2( parcel ) - firstParcel, 0, ${parcels.size - 1} ), 0 ).r;
float luck = fract( sin( dot( parcel, vec2( 12.99, 78.23 ) ) ) * 4375.5 );
vec2 metre = inside * vec2( ${f(parcels.width)}, ${f(parcels.depth)} );
vec2 margin = min( metre, vec2( ${f(parcels.width)}, ${f(parcels.depth)} ) - metre );

float sheet = ${layer("meadow")};
vec3 tint = mix( vec3( .92, 1., .78 ), vec3( 1.14, 1.06, .84 ), luck );
// Lines that tractors leave, seen as long as they are wider than a pixel.
float lane = abs( fract( metre.y / 21. ) - .5 ) * 21.;
float track = ( 1. - smoothstep( .16, .3 + pixel, abs( lane - .95 ) ) ) * min( 1., .5 / pixel );
float drill = .5 + .5 * sin( metre.y * 8.4 );
float drills = 1. - smoothstep( .12, .4, pixel );
if ( crop == ${crop("wheat")}u ) {
	sheet = ${layer("stubble")};
	tint = mix( vec3( 1.08, .98, .76 ), vec3( 1.2, 1.12, .92 ), luck ) * ( 1. - .3 * track ) * ( 1. - .2 * drill * drills );
} else if ( crop == ${crop("maize")}u ) {
	sheet = ${layer("lawn")};
	tint = mix( vec3( .62, .86, .5 ), vec3( .8, 1., .6 ), luck ) * ( 1. - .34 * drill * drills ) * ( 1. - .24 * track );
} else if ( crop == ${crop("soil")}u ) {
	sheet = ${layer("soil")};
	tint = mix( vec3( .92, .86, .8 ), vec3( 1.2, 1.1, 1. ), luck ) * ( 1. - .28 * drill * drills );
} else if ( crop == ${crop("wood")}u ) {
	sheet = ${layer("soil")};
	tint = mix( vec3( 1.3, 1.04, .68 ), vec3( .78, .98, .46 ), smoothstep( .38, .62, middle.g ) );
}
vec3 tone = rough( sheet, spot, middle.g ) * tint;

// Grass on the verges and between the parcels, then lawns and gravel.
float ragged = ( middle.a - .5 ) * .5 + ( close.g - .5 ) * .5;
float balk = crop == ${crop("wood")}u ? 0. : 1. - smoothstep( .5, .9 + pixel, min( margin.x, margin.y ) + ragged );
float wild = max( smoothstep( .47, .53 + .1 * pixel, vCover.x + ragged * .26 ), balk );
if ( wild > .002 ) {
	vec3 grass = mix( vec3( 1.02, 1., .74 ), vec3( 1.1, 1.13, .82 ), broad.b );
	vec3 lawn = vec3( .98, 1.05, .8 );
	vec3 over = rough( vCover.w > .5 ? ${layer("lawn")} : ${layer("meadow")}, spot, middle.r ) * mix( grass, lawn, vCover.w );
	tone = mix( tone, over, wild );
}
float bare = smoothstep( .42, .6 + .2 * pixel, vCover.y + ragged * .8 );
if ( bare > .002 ) tone = mix( tone, rough( ${layer("gravel")}, spot * 2.6, middle.b ) * vec3( .86, .78, .66 ), bare );

tone *= 1. + .9 * ( broad.r * .6 + middle.r * .4 - .5 );
tone *= mix( vec3( 1. ), vec3( 1.16, 1.04, .84 ), smoothstep( .4, .8, broad.g * .55 + middle.b * .45 ) );
diffuseColor.rgb *= tone * ( 1. - .3 * vCover.z ) * mix( 1., .7, wetness );`;

function land(pictures: T.Texture) {
	const material = new T.MeshLambertMaterial();
	material.name = "Land";
	const uniforms = {
		pictures: { value: pictures },
		crops: { value: table() },
		blotch: { value: softNoise() },
		wetness,
	};
	const { column, row } = parcelTable();
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader = `attribute vec4 cover;
		varying vec4 vCover;
		varying vec3 vPlace;
		${shader.vertexShader.replace(
			"#include <begin_vertex>",
			`#include <begin_vertex>
			vCover = cover;
			vPlace = ( modelMatrix * vec4( transformed, 1. ) ).xyz;`,
		)}`;
		shader.fragmentShader = `varying vec4 vCover;
		varying vec3 vPlace;
		uniform highp sampler2DArray pictures;
		uniform highp usampler2D crops;
		const ivec2 firstParcel = ivec2( ${column}, ${row} );
		uniform sampler2D blotch;
		uniform float wetness;
		// Two turned copies hide the repeat.
		vec3 rough( float sheet, vec2 spot, float choice ) {
			vec2 at = spot / 2.3;
			return mix( texture( pictures, vec3( at, sheet ) ).rgb,
				texture( pictures, vec3( mat2( .8, .6, -.6, .8 ) * at * .713 + .37, sheet ) ).rgb,
				smoothstep( .4, .6, choice ) );
		}
		${shader.fragmentShader.replace("#include <map_fragment>", paint)}`;
	};
	material.addEventListener("dispose", () => uniforms.crops.value.dispose());
	return material;
}

// Average the slopes of the triangles around every point.
function slopes({ x, y, z, triangles }: Terrain) {
	const normal = new Float32Array(3 * x.length);
	for (let e = 0; e < triangles.length; e += 3) {
		const a = triangles[e],
			b = triangles[e + 1],
			c = triangles[e + 2];
		const ux = x[b] - x[a],
			uy = y[b] - y[a],
			uz = z[b] - z[a],
			vx = x[c] - x[a],
			vy = y[c] - y[a],
			vz = z[c] - z[a];
		const nx = vy * uz - vz * uy,
			ny = vz * ux - vx * uz,
			nz = vx * uy - vy * ux;
		// Large triangles far away must not flatten the ditch they touch.
		const weight = 1 / Math.sqrt(Math.hypot(nx, ny, nz) + 1e-9);
		for (const i of [a, b, c]) {
			normal[3 * i] += nx * weight;
			normal[3 * i + 1] += ny * weight;
			normal[3 * i + 2] += nz * weight;
		}
	}
	return normal;
}

function squares(terrain: Terrain) {
	const { x, z, triangles } = terrain;
	const cells = new Map<string, number[]>();
	for (let e = 0; e < triangles.length; e += 3) {
		const [a, b, c] = triangles.subarray(e, e + 3);
		const mx = (x[a] + x[b] + x[c]) / 3,
			mz = (z[a] + z[b] + z[c]) / 3;
		const size = remoteness(mx, mz) > 600 ? 3200 : 1200;
		const key = `${size} ${Math.floor(mx / size)} ${Math.floor(mz / size)}`;
		const list = cells.get(key);
		if (list) list.push(a, c, b);
		else cells.set(key, [a, c, b]);
	}
	return cells.values();
}

export function drawLand(
	parent: T.Object3D,
	terrain: Terrain,
	pictures: T.Texture,
) {
	const normals = slopes(terrain);
	const material = land(pictures);
	const place = new Int32Array(terrain.x.length);
	const meshes: T.Mesh[] = [];
	for (const corners of squares(terrain)) {
		place.fill(-1);
		const used: number[] = [];
		const index = corners.map((i) => {
			if (place[i] < 0) place[i] = used.push(i) - 1;
			return place[i];
		});
		const origin = new T.Vector3(
			Math.round(terrain.x[used[0]]),
			0,
			Math.round(terrain.z[used[0]]),
		);
		const position = new Float32Array(3 * used.length),
			normal = new Int8Array(4 * used.length),
			cover = new Uint8Array(4 * used.length);
		for (const [k, i] of used.entries()) {
			position[3 * k] = terrain.x[i] - origin.x;
			position[3 * k + 1] = terrain.y[i];
			position[3 * k + 2] = terrain.z[i] - origin.z;
			const n = normals.subarray(3 * i, 3 * i + 3);
			const scale = 127 / Math.hypot(n[0], n[1], n[2]);
			for (let j = 0; j < 3; j++) normal[4 * k + j] = Math.round(n[j] * scale);
			cover.set(terrain.cover.subarray(4 * i, 4 * i + 4), 4 * k);
		}
		const geometry = new T.BufferGeometry();
		geometry.setAttribute("position", new T.BufferAttribute(position, 3));
		geometry.setAttribute("normal", new T.BufferAttribute(normal, 4, true));
		geometry.setAttribute("cover", new T.BufferAttribute(cover, 4, true));
		geometry.setIndex(index);
		const mesh = new T.Mesh(geometry, material);
		mesh.name = "Land";
		mesh.position.copy(origin);
		mesh.receiveShadow = true;
		// Drawn after the roads, which hide much of it.
		mesh.renderOrder = 2;
		parent.add(mesh);
		meshes.push(mesh);
	}
	drawLake(parent);
	return meshes;
}

function drawLake(parent: T.Object3D) {
	const outline = Array.from({ length: 48 }, (_, i) => {
		const a = (2 * Math.PI * i) / 48;
		const c = Math.cos(a),
			s = Math.sin(a),
			r = lake.radius;
		const edge = r - shore(lake.x + r * c, lake.z + r * s) + 4;
		return new T.Vector2(edge * c, -edge * s);
	});
	const water = new T.Mesh(
		new T.ShapeGeometry(new T.Shape(outline)).rotateX(-Math.PI / 2),
		new T.MeshStandardMaterial({ color: "#2c4343", roughness: 0.07 }),
	);
	water.name = "Lake";
	water.position.set(lake.x, lake.level, lake.z);
	water.renderOrder = 2;
	parent.add(water);
}
