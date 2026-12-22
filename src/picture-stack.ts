import * as T from "three";
import { picture, softNoise, wetness } from "./materials.ts";

// The painted surfaces of materials.ts as one stack of pictures. A material
// that can reach all of them draws grass and gravel, or walls and roofs, in a
// single call.
const metres = {
	lawn: 2.3,
	meadow: 2.3,
	stubble: 2.3,
	soil: 2.2,
	gravel: 0.95,
	plaster: 1.5,
	brick: 1.5,
	roof: 2.4,
	timber: 1.3,
	siding: 1,
	pavers: 1.6,
	slabs: 1.5,
	concrete: 2.1,
}; // that one repeat covers
export type Sheet = keyof typeof metres;
const sheets = Object.keys(metres) as Sheet[];
export const sheetOf = (name: Sheet) => sheets.indexOf(name);

export function pictureStack() {
	const size = 512;
	const data = new Uint8Array(4 * size * size * sheets.length);
	for (const [i, name] of sheets.entries()) {
		const canvas = picture(name).image as HTMLCanvasElement;
		const pixels = canvas.getContext("2d")?.getImageData(0, 0, size, size);
		if (pixels) data.set(pixels.data, 4 * size * size * i);
	}
	const texture = new T.DataArrayTexture(data, size, size, sheets.length);
	texture.colorSpace = T.SRGBColorSpace;
	texture.wrapS = texture.wrapT = T.RepeatWrapping;
	texture.magFilter = T.LinearFilter;
	texture.minFilter = T.LinearMipmapLinearFilter;
	texture.generateMipmaps = true;
	texture.anisotropy = 4;
	texture.needsUpdate = true;
	return texture;
}

// Everything built out of faces: the colour of a corner carries the number of
// its picture, and 0 stands for plain paint.
export function stonework(pictures: T.Texture) {
	const material = new T.MeshLambertMaterial({ vertexColors: true });
	material.name = "Masonry";
	material.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, {
			pictures: { value: pictures },
			blotch: { value: softNoise() },
			wetness,
		});
		shader.vertexShader = `varying vec3 vPlace;
		varying vec3 vFace;
		${shader.vertexShader.replace(
			"#include <begin_vertex>",
			`#include <begin_vertex>
			vPlace = ( modelMatrix * vec4( transformed, 1. ) ).xyz;
			vFace = objectNormal;`,
		)}`;
		// Patterns run along walls and up the slope of a roof.
		shader.fragmentShader = `varying vec3 vPlace;
		varying vec3 vFace;
		uniform highp sampler2DArray pictures;
		uniform sampler2D blotch;
		uniform float wetness;
		const float metres[ ${sheets.length + 1} ] = float[ ${sheets.length + 1} ]( 1., ${sheets.map((name) => metres[name].toFixed(2)).join(", ")} );
		${shader.fragmentShader.replace(
			"#include <color_fragment>",
			`#include <color_fragment>
			int sheet = int( vColor.a * 15. + .5 );
			float lean = length( vFace.xz );
			vec2 spot = lean < .2 ? vPlace.xz : vec2( dot( vPlace.xz, vec2( - vFace.z, vFace.x ) ), - vPlace.y ) / lean;
			vec3 tone = texture( pictures, vec3( spot / metres[ sheet ], float( max( 0, sheet - 1 ) ) ) ).rgb;
			float worn = texture2D( blotch, spot * .0831 ).r * .55 + texture2D( blotch, spot.yx * .37 + .4 ).g * .45;
			diffuseColor.rgb *= sheet > 0 ? tone * ( .8 + .4 * worn ) * mix( 1., .74, wetness ) : vec3( .94 + .12 * worn );`,
		)}`;
	};
	material.customProgramCacheKey = () => "masonry";
	return material;
}
