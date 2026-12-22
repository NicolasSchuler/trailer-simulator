import * as T from "three";
import { canvasTexture, keepShared, randomSource } from "./shapes.ts";
import {
	blades,
	blocks,
	blotches,
	type Context,
	clods,
	damage,
	damageReach,
	damageTile,
	grainy,
	pantiles,
	pebbles,
	type Random,
	render,
	repeating,
	ribs,
	stones,
} from "./textures.ts";

// Procedural surfaces for roads, land and buildings.
//
// A surface takes its pattern from its place in the world, so the geometry
// needs no texture coordinates and unrelated meshes can be merged. Large soft
// blotches vary the tone, which hides the repeat of the painted detail. Every
// function returns a shared material: do not change or dispose of it.
//
// Asphalt is the exception. Its texture coordinates are metres, measured
// across the road from the centre line and along it. ShapeGeometry already
// keeps metres. The wheel tracks and repairs then follow the lanes.

type Projection = "ground" | "wall" | "roof";

// 0 is dry and 1 is soaked. Every surface darkens, and asphalt starts to
// reflect. The weather sets this value for the whole world.
export const wetness = { value: 0 };

// ------------------------------------------------------------- Surfaces ---

interface Recipe {
	projection: Projection;
	// Metres covered by one repeat of the painted detail.
	size: number;
	paint: (c: Context, random: Random) => void;
	// Strength of the large blotches.
	vary: number;
	// A second, turned layer of detail. Only for patterns without a grid.
	loose?: boolean;
	// Colour that the blotches lean towards.
	drift?: [number, number, number];
	// Brightness when soaked.
	soaked?: number;
}
const lawn = ["#55662f", "#627339", "#6e7e44", "#4a5a2c", "#788550", "#838a55"];
const recipes = {
	lawn: {
		projection: "ground",
		size: 1.7,
		paint: blades(lawn, "#48542f", 11000, 26),
		vary: 0.42,
		loose: true,
		drift: [1.13, 1.03, 0.84],
	},
	meadow: {
		projection: "ground",
		size: 2.3,
		paint: blades(
			[...lawn, "#918f5c", "#a3986a", "#8a8f58"],
			"#4f5a35",
			9500,
			38,
		),
		vary: 0.6,
		loose: true,
		drift: [1.24, 1.06, 0.78],
	},
	stubble: {
		projection: "ground",
		size: 2.3,
		paint: blades(
			["#b79c5d", "#c6ab6b", "#a88e52", "#d2ba7e", "#94804c"],
			"#8b744a",
			9000,
			34,
		),
		vary: 0.36,
		loose: true,
		drift: [1.08, 1.0, 0.86],
	},
	rape: {
		projection: "ground",
		size: 2.6,
		paint: blades(
			["#c9b431", "#d7c13b", "#b7a42e", "#8f9437", "#6f8033"],
			"#667433",
			9000,
			16,
		),
		vary: 0.34,
		loose: true,
		drift: [0.92, 1.0, 0.8],
	},
	soil: {
		projection: "ground",
		size: 2.2,
		paint: clods,
		vary: 0.5,
		loose: true,
		drift: [1.14, 1.04, 0.9],
		soaked: 0.58,
	},
	gravel: {
		projection: "ground",
		size: 0.95,
		paint: pebbles,
		vary: 0.36,
		loose: true,
		drift: [1.06, 1.0, 0.9],
		soaked: 0.62,
	},
	slabs: {
		projection: "ground",
		size: 1.5,
		paint: blocks(5, 5, 4, 0, 0.17, 168),
		vary: 0.34,
		drift: [1.05, 1.02, 0.93],
		soaked: 0.6,
	},
	pavers: {
		projection: "ground",
		size: 1.6,
		paint: blocks(8, 16, 3, 0.5, 0.34, 150),
		vary: 0.36,
		drift: [1.06, 0.98, 0.9],
		soaked: 0.6,
	},
	concrete: {
		projection: "wall",
		size: 2.1,
		paint: render,
		vary: 0.44,
		loose: true,
		drift: [1.04, 1.01, 0.94],
		soaked: 0.66,
	},
	plaster: {
		projection: "wall",
		size: 1.5,
		paint: render,
		vary: 0.15,
		soaked: 0.86,
	},
	brick: {
		projection: "wall",
		size: 1.5,
		paint: blocks(6, 20, 4, 0.5, 0.36, 222),
		vary: 0.3,
		soaked: 0.74,
	},
	timber: {
		projection: "wall",
		size: 1.3,
		paint: grainy,
		vary: 0.34,
		drift: [0.94, 0.97, 1.02],
		soaked: 0.66,
	},
	siding: {
		projection: "wall",
		size: 1,
		paint: ribs,
		vary: 0.16,
		soaked: 0.8,
	},
	roof: {
		projection: "roof",
		size: 2.4,
		paint: pantiles,
		vary: 0.4,
		drift: [0.9, 0.96, 0.92],
		soaked: 0.66,
	},
} satisfies Record<string, Recipe>;
type SurfaceName = keyof typeof recipes;

const textures = new Map<string, T.Texture>();
function texture(name: string, make: () => T.Texture) {
	let map = textures.get(name);
	if (!map) {
		map = make();
		textures.set(name, map);
	}
	return map;
}
// Tileable noise with an independent field in every channel.
export const softNoise = () => texture("noise", blotches);
const painted = (name: string, paint: Recipe["paint"], anisotropy = 4) =>
	texture(name, () =>
		repeating(
			canvasTexture(
				512,
				512,
				(c) => paint(c, randomSource(name.length * 733)),
				true,
			),
			anisotropy,
		),
	);

// The world position and face of a fragment, for patterns without UVs.
const place = {
	declare: "varying vec3 vPlace;varying vec3 vFace;",
	vertex: `
	vec4 placed = vec4( transformed, 1. );
	vec3 faced = objectNormal;
	#ifdef USE_INSTANCING
	placed = instanceMatrix * placed;
	faced = mat3( instanceMatrix ) * faced;
	#endif
	vPlace = ( modelMatrix * placed ).xyz;
	vFace = normalize( mat3( modelMatrix ) * faced );`,
};
const project = {
	ground: "vec2 spot = vPlace.xz;",
	wall: `vec2 along = normalize( vFace.xz + vec2( 1e-5, 0. ) );
	vec2 spot = abs( vFace.y ) > .7 ? vPlace.xz : vec2( dot( vPlace.xz, vec2( - along.y, along.x ) ), vPlace.y );`,
	roof: `vec2 along = normalize( vFace.xz + vec2( 1e-5, 0. ) );
	vec2 spot = vec2( dot( vPlace.xz, vec2( - along.y, along.x ) ), - vPlace.y / max( .2, length( vFace.xz ) ) );`,
} satisfies Record<Projection, string>;

// The painted detail of a surface on its own, for a scene that packs several
// of them into one material.
export const picture = (name: SurfaceName) =>
	painted(name, recipes[name].paint);

const surfaces = new Map<string, T.MeshLambertMaterial>();
// Without a colour, the surface takes its tint from the vertex colours.
export function surface(name: SurfaceName, colour?: T.ColorRepresentation) {
	const tint = colour === undefined ? "" : new T.Color(colour).getHexString();
	const key = `${name}/${tint}`;
	let material = surfaces.get(key);
	if (material) return material;
	const recipe: Recipe = recipes[name];
	material = keepShared(
		new T.MeshLambertMaterial(tint ? { color: `#${tint}` } : {}),
	);
	material.vertexColors = !tint;
	material.name = `Surface ${name}`;
	material.userData.surface = name;
	const { projection, size, vary, loose, drift = [1, 1, 1] } = recipe;
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, {
			detail: { value: picture(name) },
			blotch: { value: softNoise() },
			drift: { value: new T.Vector3(...drift) },
			scale: {
				value: new T.Vector3(1 / size, vary, recipe.soaked ?? 0.72),
			},
			wetness,
		});
		shader.vertexShader = `${place.declare}
		${shader.vertexShader.replace(
			"#include <begin_vertex>",
			`#include <begin_vertex>${place.vertex}`,
		)}`;
		shader.fragmentShader = `${place.declare}
		uniform sampler2D detail, blotch;
		uniform vec3 drift, scale;
		uniform float wetness;
		${shader.fragmentShader.replace(
			"#include <map_fragment>",
			`${project[projection]}
			vec4 broad = texture2D( blotch, spot * .0131 );
			vec4 middle = texture2D( blotch, spot.yx * .0973 + .41 );
			vec3 tone = texture2D( detail, spot * scale.x ).rgb;
			${
				loose
					? `tone = mix( tone, texture2D( detail, mat2( .8, .6, -.6, .8 ) * spot * scale.x * .713 + .37 ).rgb, smoothstep( .4, .6, middle.g ) );`
					: ""
			}
			tone *= 1. + scale.y * ( broad.r * .6 + middle.r * .4 - .5 ) * 1.6;
			tone *= mix( vec3( 1. ), drift, smoothstep( .38, .78, broad.g * .55 + middle.b * .45 ) );
			${
				projection === "wall"
					? `float foot = step( -.3, vPlace.y ) * ( 1. - abs( vFace.y ) );
			tone *= 1. - foot * ( .3 * exp( - max( vPlace.y, 0. ) * 2.6 ) + .1 * middle.b * smoothstep( 1.4, 0., vPlace.y ) );`
					: ""
			}
			diffuseColor.rgb *= tone * mix( 1., scale.z, wetness );`,
		)}`;
	};
	material.customProgramCacheKey = () => `surface ${projection} ${!!loose}`;
	surfaces.set(key, material);
	return material;
}

export const grass = (
	kind: "lawn" | "meadow" | "stubble" | "rape" = "lawn",
	tint: T.ColorRepresentation = "#ffffff",
) => surface(kind, tint);
export const soil = (tint: T.ColorRepresentation = "#ffffff") =>
	surface("soil", tint);
export const gravel = (tint: T.ColorRepresentation = "#ffffff") =>
	surface("gravel", tint);
export const paving = (
	kind: "slabs" | "pavers" = "slabs",
	tint: T.ColorRepresentation = "#e9e6de",
) => surface(kind, tint);
export const concrete = (tint: T.ColorRepresentation = "#aaa89f") =>
	surface("concrete", tint);
export const plaster = (tint: T.ColorRepresentation = "#e9e2d2") =>
	surface("plaster", tint);
export const brick = (tint: T.ColorRepresentation = "#b07a65") =>
	surface("brick", tint);
export const roofTiles = (tint: T.ColorRepresentation = "#a86c55") =>
	surface("roof", tint);
export const timber = (tint: T.ColorRepresentation = "#8d6b4c") =>
	surface("timber", tint);
export const siding = (tint: T.ColorRepresentation = "#b4bec3") =>
	surface("siding", tint);

// --------------------------------------------------------------- Asphalt ---

interface AsphaltOptions {
	// Lane width in metres. Polished wheel tracks follow every lane on either
	// side of the centre line. Leave it out for yards and parking areas.
	lane?: number;
	// The town junction, where a second road joins from the left.
	junction?: boolean;
	// 0 is a new surface, 1 is cracked and patched.
	worn?: number;
	tint?: T.ColorRepresentation;
}
const roads = new Map<string, T.MeshStandardMaterial>();
export function asphalt(options: AsphaltOptions = {}) {
	const { lane = 0, junction = false, worn = 0.6, tint = "#ffffff" } = options;
	const key = [lane, junction, worn, new T.Color(tint).getHexString()].join();
	let material = roads.get(key);
	if (material) return material;
	material = keepShared(
		new T.MeshStandardMaterial({ color: tint, roughness: 0.9 }),
	);
	material.name = "Asphalt";
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, {
			stones: { value: painted("stones", stones, 8) },
			blotch: { value: softNoise() },
			damage: { value: texture("damage", damage) },
			road: { value: new T.Vector2(lane, worn) },
			wetness,
		});
		shader.vertexShader = `varying vec2 vRoad;
		${shader.vertexShader.replace(
			"#include <begin_vertex>",
			"#include <begin_vertex>\nvRoad = uv;",
		)}`;
		shader.fragmentShader = `varying vec2 vRoad;
		uniform sampler2D stones, blotch, damage;
		uniform vec2 road;
		uniform float wetness;
		// Two bands per lane, 78 cm on either side of its middle.
		vec2 tracks( float across ) {
			float x = ( fract( abs( across ) / road.x ) - .5 ) * road.x;
			float rut = ( abs( x ) - .78 ) / .27;
			return vec2( exp( - rut * rut ), exp( - x * x * 9. ) );
		}
		${shader.fragmentShader
			.replace(
				"#include <map_fragment>",
				`vec2 spot = vRoad;
				float footprint = max( length( dFdx( spot ) ), length( dFdy( spot ) ) );
				vec4 broad = texture2D( blotch, spot * .0217 + .13 );
				vec4 middle = texture2D( blotch, mat2( .87, .5, -.5, .87 ) * spot * .103 );
				vec4 close = texture2D( blotch, spot.yx * .67 );
				vec3 tone = mix(
					texture2D( stones, spot * 1.21 ).rgb,
					texture2D( stones, mat2( .62, .785, -.785, .62 ) * spot * .87 ).rgb,
					smoothstep( .35, .65, middle.g ) );
				tone *= 1. + ( broad.r - .5 ) * .42 + ( middle.r - .5 ) * .3 + ( close.a - .5 ) * .22;
				float polish = 0.;
				if ( road.x > 0. ) {
					vec2 lane = tracks( spot.x );
					${junction ? "lane = mix( lane, tracks( spot.y ), smoothstep( -3.4, -6.4, spot.x ) );" : ""}
					polish = lane.x * ( .5 + .5 * broad.b );
					tone *= 1. - .13 * polish - .2 * lane.y * smoothstep( .45, .8, middle.b );
				}
				// Old repairs and cracks. Each tile picks one of four drawings.
				vec2 cell = floor( spot / ${damageTile.toFixed(1)} );
				vec4 dice = fract( sin( vec4( dot( cell, vec2( 127.1, 311.7 ) ), dot( cell, vec2( 269.5, 183.3 ) ), dot( cell, vec2( 419.2, 371.9 ) ), dot( cell, vec2( 71.7, 97.3 ) ) ) ) * 43758.5453 );
				if ( dice.x < road.y && footprint < .3 ) {
					vec2 inside = spot / ${damageTile.toFixed(1)} - cell;
					if ( dice.y > .5 ) inside.x = 1. - inside.x;
					if ( dice.z > .5 ) inside.y = 1. - inside.y;
					vec2 drawing = floor( vec2( dice.w * 2., fract( dice.w * 2. ) * 2. ) );
					vec2 dx = dFdx( spot ) * ${(0.5 / damageTile).toFixed(3)}, dy = dFdy( spot ) * ${(0.5 / damageTile).toFixed(3)};
					vec2 far = textureGrad( damage, ( drawing + inside ) * .5, dx, dy ).rg;
					float crack = far.r * ${damageReach.toFixed(2)};
					float edge = ( far.g * 2. - 1. ) * ${damageReach.toFixed(2)};
					float ragged = ( close.b - .5 ) * .012;
					// Some cracks were sealed with a band of bitumen.
					float sealed = smoothstep( .56, .6, broad.b );
					float width = mix( .0035, .038, sealed ) + ragged * mix( .4, 1., sealed );
					float soft = max( footprint * .7, .003 );
					float line = ( 1. - smoothstep( width - soft * .5, width + soft, crack ) ) * min( 1., width * 2.4 / soft );
					float repair = 1. - smoothstep( - soft, soft, edge );
					float seam = ( 1. - smoothstep( .012, .012 + soft, abs( edge + ragged ) ) ) * min( 1., .03 / soft );
					tone *= mix( 1., .72 + dice.w * .4, repair );
					tone *= 1. - max( line * mix( .74, .62, sealed ), seam * .5 );
					polish = max( polish, line * sealed );
				}
				// Water darkens the surface and gathers in its low places.
				float puddle = smoothstep( .54, .7, middle.b * .6 + broad.g * .4 + polish * .08 ) * wetness;
				diffuseColor.rgb *= tone * mix( 1., .5, wetness ) * ( 1. - .35 * puddle );`,
			)
			.replace(
				"#include <roughnessmap_fragment>",
				`float roughnessFactor = roughness - .16 * polish;
				roughnessFactor = mix( roughnessFactor, .34 + .2 * close.r, wetness );
				roughnessFactor = mix( roughnessFactor, .06, puddle );`,
			)}`;
	};
	material.customProgramCacheKey = () => `asphalt ${junction}`;
	roads.set(key, material);
	return material;
}

// ----------------------------------------------------------- Road markings ---

const paints = new Map<string, T.MeshLambertMaterial>();
// Road paint, worn by traffic. It wins against the asphalt it lies on, so a
// few millimetres of height are enough at any distance.
export function marking(tint: T.ColorRepresentation = "#e6e3da") {
	const key = new T.Color(tint).getHexString();
	let material = paints.get(key);
	if (material) return material;
	material = keepShared(
		new T.MeshLambertMaterial({
			color: tint,
			polygonOffset: true,
			polygonOffsetFactor: -2,
			polygonOffsetUnits: -2,
		}),
	);
	material.name = "Road marking";
	// Glass beads send the light of a headlamp back.
	material.defines = { GRAIN: ".7" };
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, {
			stones: { value: painted("stones", stones, 8) },
			blotch: { value: softNoise() },
			wetness,
		});
		shader.vertexShader = `${place.declare}
		${shader.vertexShader.replace(
			"#include <begin_vertex>",
			`#include <begin_vertex>${place.vertex}`,
		)}`;
		shader.fragmentShader = `${place.declare}
		uniform sampler2D stones, blotch;
		uniform float wetness;
		${shader.fragmentShader.replace(
			"#include <map_fragment>",
			`vec4 wear = texture2D( blotch, vPlace.xz * .43 );
			vec3 chips = texture2D( stones, vPlace.xz * 1.21 ).rgb;
			float worn = smoothstep( .62, .8, wear.a * .5 + wear.r * .3 + ( 1. - chips.g ) * .3 );
			diffuseColor.rgb = mix( diffuseColor.rgb * ( .9 + .1 * wear.g ), chips, worn * .55 ) * mix( 1., .8, wetness );`,
		)}`;
	};
	material.customProgramCacheKey = () => "marking";
	paints.set(key, material);
	return material;
}
