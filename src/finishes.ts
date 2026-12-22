import * as T from "three";
import { keepShared } from "./shapes.ts";

// Everything on a vehicle that is neither painted, transparent nor lit shares
// one material. Colour, roughness, metalness and a surface pattern are stored
// per vertex, so chrome, rubber, plywood and zinc cost a single draw call.
const patterns = {
	plain: 0,
	zinc: 1,
	ply: 2,
	cloth: 3,
	plate: 4,
	tread: 5,
	mesh: 6,
	optic: 7,
	paint: 8,
};
type Pattern = keyof typeof patterns;

export function finish(
	color: string,
	roughness: number,
	metalness = 0,
	pattern: Pattern = "plain",
) {
	const material = new T.MeshStandardMaterial({ color, roughness, metalness });
	material.userData.pattern = patterns[pattern];
	return keepShared(material);
}
// Glass takes a tint and the share of light that the tint absorbs.
function tint(color: string, opacity: number) {
	const material = finish(color, 0.03);
	material.opacity = opacity;
	material.userData.glass = true;
	return material;
}

export const finishes = {
	chrome: finish("#d5dadd", 0.12, 1),
	satin: finish("#a9b1b6", 0.34, 0.95),
	alloy: finish("#9aa2a7", 0.3, 0.9),
	iron: finish("#4d5052", 0.42, 0.85),
	gloss: finish("#0b0d0f", 0.09, 0),
	plastic: finish("#1b1e20", 0.62),
	coarse: finish("#24272a", 0.82),
	rubber: finish("#141516", 0.86),
	dark: finish("#060708", 0.95),
	zinc: finish("#a7aeb1", 0.46, 0.72, "zinc"),
	ply: finish("#4a3626", 0.6, 0, "ply"),
	aluminium: finish("#c3c9cc", 0.36, 0.88),
	plate: finish("#aab1b5", 0.34, 0.86, "plate"),
	white: finish("#e9e9e4", 0.24),
	gelcoat: finish("#eceae1", 0.3),
	navy: finish("#1d3346", 0.32),
	silver: finish("#b4babd", 0.36, 0.55),
	charcoal: finish("#2c3338", 0.38),
	acrylic: finish("#15252c", 0.05),
	canvas: finish("#235066", 0.58, 0, "cloth"),
	seam: finish("#173a4b", 0.62, 0, "cloth"),
	yellow: finish("#d99a14", 0.34),
	strap: finish("#c2571a", 0.7),
	red: finish("#7c0a12", 0.12),
	wine: finish("#3a060a", 0.3),
	amber: finish("#6a4526", 0.14),
	green: finish("#3f8a2c", 0.4),
	reflector: finish("#a90d18", 0.2),
	tread: finish("#1c1d1f", 0.9, 0, "tread"),
	mesh: finish("#15181a", 0.5, 0, "mesh"),
	lens: finish("#39434a", 0.04, 0.55),
	frosted: finish("#c9d2d6", 0.2),
	redLens: finish("#8c0c14", 0.1, 0, "optic"),
	amberLens: finish("#8f4a0c", 0.1, 0, "optic"),
	clearLens: finish("#b9c3c7", 0.1, 0, "optic"),
};
export const glass = {
	tinted: tint("#0a1013", 0.66),
	screen: tint("#0c1417", 0.42),
	clear: tint("#dbe6ea", 0.07),
	ruby: tint("#5e0309", 0.6),
};

const common = `
varying vec3 vPart;
varying vec3 vPartNormal;
float partHash(vec3 p){
	p=fract(p*vec3(.1031,.11369,.13787));
	p+=dot(p,p.yzx+19.19);
	return fract((p.x+p.y)*p.z);
}
float partNoise(vec3 p){
	vec3 i=floor(p),f=fract(p);
	f=f*f*(3.-2.*f);
	vec2 e=vec2(0.,1.);
	return mix(
		mix(mix(partHash(i),partHash(i+e.yxx),f.x),mix(partHash(i+e.xyx),partHash(i+e.yyx),f.x),f.y),
		mix(mix(partHash(i+e.xxy),partHash(i+e.yxy),f.x),mix(partHash(i+e.xyy),partHash(i+e.yyy),f.x),f.y),
		f.z);
}
// Fade a pattern of this frequency before it is too fine for the pixels.
float partDetail(float frequency){
	return 1.-smoothstep(.2,.7,length(fwidth(vPart))*frequency);
}
// White lacquer carries no metal flakes.
float flakes(vec3 paint){
	return 1.-smoothstep(.4,.7,dot(paint,vec3(.2126,.7152,.0722)));
}
// Downward faces near the road see little sky.
float roadShade(){
	float height=smoothstep(.02,.75,vPart.y);
	float facing=clamp(.5-.5*vPartNormal.y,0.,1.);
	return mix(1.,mix(.24,1.,height),facing);
}`;

function patch<M extends T.MeshStandardMaterial>(
	name: string,
	material: M,
	fragment: Record<string, string>,
	vertex: Record<string, string> = {},
	declare = "",
) {
	const insert = (code: string, additions: Record<string, string>) =>
		Object.entries(additions).reduce(
			(text, [chunk, addition]) =>
				text.replace(`#include <${chunk}>`, `#include <${chunk}>\n${addition}`),
			code,
		);
	material.name = name;
	material.customProgramCacheKey = () => name;
	material.onBeforeCompile = (shader) => {
		shader.vertexShader = `varying vec3 vPart;varying vec3 vPartNormal;${declare}
${insert(insert(shader.vertexShader, vertex), { begin_vertex: "vPart=position;vPartNormal=normal;" })}`;
		shader.fragmentShader = `${common}${declare.replace(/attribute[^;]+;/g, "")}
${insert(shader.fragmentShader, fragment)}`;
	};
	return material;
}

// Trim lies directly on the paint. A small offset keeps it in front of the
// panels at any distance. Painted parts wear the colour of the material.
export const coachwork = () =>
	patch(
		"Vehicle trim",
		new T.MeshStandardMaterial({
			vertexColors: true,
			roughness: 1,
			metalness: 1,
		}),
		{
			color_fragment: `
bool painted=vSurface.z>7.5;
diffuseColor.rgb=painted?diffuse:vColor.rgb;
float relief=0.;
if(painted){
}else if(vSurface.z>6.5){
	// Moulded prisms inside a lens.
	vec2 q=abs(fract(vPart.xy*vec2(74.,46.))-.5);
	relief=smoothstep(.3,.5,max(q.x,q.y))*partDetail(74.);
	diffuseColor.rgb*=1.12-.5*relief;
}else if(vSurface.z>5.5){
	// Honeycomb behind the grille.
	vec2 q=vPart.xy*vec2(46.,80.);
	vec2 a=abs(mod(q,vec2(1.,1.732))-vec2(.5,.866)),b=abs(mod(q+vec2(.5,.866),vec2(1.,1.732))-vec2(.5,.866));
	float cell=min(max(a.x,dot(a,vec2(.5,.866))),max(b.x,dot(b,vec2(.5,.866))));
	diffuseColor.rgb*=mix(.45,.1+1.6*smoothstep(.33,.42,cell),partDetail(60.));
}else if(vSurface.z>4.5){
	// Grooves run around the tyre and sipes across its shoulders.
	float around=atan(vPart.z,vPart.y)*10.5;
	float across=abs(vPart.x);
	float groove=1.-smoothstep(.0025,.0045,abs(abs(across-.032)-.018));
	float sipe=1.-smoothstep(.05,.11,abs(fract(around+across*14.*sign(vPart.x))-.5));
	relief=max(groove,sipe*smoothstep(.045,.06,across));
	diffuseColor.rgb*=1.-.72*relief*partDetail(45.);
}else if(vSurface.z>3.5){
	// Rolled chequer plate.
	vec2 q=(abs(vPartNormal.y)>.5?vPart.xz:vec2(vPart.x+vPart.z,vPart.y))*24.;
	vec2 cell=fract(q)-.5;
	float turn=mod(floor(q.x)+floor(q.y),2.)*2.-1.;
	vec2 bar=vec2(cell.x+turn*cell.y,cell.x-turn*cell.y)*.707;
	relief=(1.-smoothstep(.05,.11,length(vec2(max(0.,abs(bar.x)-.27),bar.y))))*partDetail(40.);
	diffuseColor.rgb*=.86+.3*relief;
}else if(vSurface.z>2.5){
	// Tarpaulin sags between its fixings.
	relief=partNoise(vPart*vec3(3.1,2.3,3.7));
	diffuseColor.rgb*=.9+.18*relief;
}else if(vSurface.z>1.5){
	float streak=partNoise(vPart*vec3(95.,95.,3.2))*partDetail(60.);
	diffuseColor.rgb*=.84+.3*streak;
}else if(vSurface.z>.5){
	vec3 warped=vPart*46.+2.4*partNoise(vPart*31.);
	float spangle=mix(.5,partHash(floor(warped)),partDetail(46.));
	diffuseColor.rgb*=.9+.2*spangle;
	relief=spangle;
}`,
			roughnessmap_fragment: `
roughnessFactor*=vSurface.x;
if(vSurface.z>.5&&vSurface.z<1.5)roughnessFactor*=.8+.4*relief;`,
			metalnessmap_fragment: `
metalnessFactor*=vSurface.y;
if(painted)metalnessFactor*=flakes(diffuse);`,
			aomap_fragment: `
float shade=mix(1.,roadShade(),vSurface.w);
reflectedLight.indirectDiffuse*=shade;
reflectedLight.indirectSpecular*=shade;`,
		},
		{
			begin_vertex: "vSurface=surface;",
			project_vertex: "if(surface.z<7.5)gl_Position.z-=7e-7*gl_Position.w;",
		},
		"attribute vec4 surface;varying vec4 vSurface;",
	);
const solid = coachwork();
const pane = patch(
	"Vehicle glass",
	new T.MeshStandardMaterial({
		vertexColors: true,
		roughness: 0.03,
		transparent: true,
		depthWrite: false,
	}),
	{},
);
// Reflections stay bright on clear glass. Only the tint is transparent.
const paneShader = pane.onBeforeCompile;
pane.onBeforeCompile = (shader, renderer) => {
	paneShader.call(pane, shader, renderer);
	shader.fragmentShader = shader.fragmentShader.replace(
		"#include <opaque_fragment>",
		`float shine=min(1.,max(totalSpecular.r,max(totalSpecular.g,totalSpecular.b)));
float cover=max(.001,diffuseColor.a+(1.-diffuseColor.a)*shine);
gl_FragColor=vec4((totalDiffuse*diffuseColor.a+totalSpecular)/cover,cover);`,
	);
};
keepShared(solid, pane);
export const vehicleMaterials = { solid, pane };

// Metallic lacquer under a clear coat. Road film settles on the sills. The
// reflected picture has a sky but no houses or hedges. On the flanks it would
// only bleach the colour at a flat angle, as seen in the door mirrors.
export const lacquer = () =>
	patch(
		"Car paint",
		new T.MeshPhysicalMaterial({
			color: "#354c60",
			metalness: 0.5,
			roughness: 0.36,
			clearcoat: 1,
			clearcoatRoughness: 0.07,
		}),
		{
			color_fragment: `
float film=(1.-smoothstep(.16,.6,vPart.y))*(.5+.5*partNoise(vPart*vec3(5.,23.,5.)));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.135,.105),.3*film);`,
			roughnessmap_fragment:
				"roughnessFactor=mix(roughnessFactor,.85,.5*film);",
			metalnessmap_fragment: "metalnessFactor*=flakes(diffuse);",
			lights_physical_fragment:
				"material.clearcoatF90=material.specularF90=mix(.4,1.,vPartNormal.y*vPartNormal.y);",
			aomap_fragment: `
float shade=roadShade();
reflectedLight.indirectDiffuse*=shade;
reflectedLight.indirectSpecular*=shade;
clearcoatSpecularIndirect*=shade;`,
		},
	);

interface Coat {
	target: T.Material;
	color: number[];
	surface?: number[];
}
interface Weld {
	// These keep their own mesh, because the app repaints or lights them later.
	live?: T.Material[];
	// Join the paint with the trim. It has to come from coachwork().
	paint?: T.Material;
	// Parts that spin are not shaded by their height above the road.
	spinning?: boolean;
}
// Which shared material a piece ends up in, and what to store per vertex.
function coat(
	material: T.Material,
	{ live = [], paint, spinning }: Weld,
): Coat {
	const still = spinning ? 0 : 1;
	const target = paint ?? solid;
	if (material === paint)
		return {
			target,
			color: [1, 1, 1],
			surface: [0.27, 0.35, patterns.paint, still],
		};
	if (material === solid)
		return { target, color: [1, 1, 1], surface: [1, 1, 0, 0] };
	if (
		live.includes(material) ||
		!(material instanceof T.MeshStandardMaterial) ||
		material.map
	)
		return { target: material, color: [] };
	const { color, opacity, roughness, metalness, userData } = material;
	if (userData.glass)
		return { target: pane, color: [...color.toArray(), opacity] };
	return {
		target,
		color: color.toArray(),
		surface: [roughness, metalness, userData.pattern ?? 0, still],
	};
}

interface Piece {
	geometry: T.BufferGeometry;
	matrix: T.Matrix4;
	coat: Coat;
}
function merge(pieces: Piece[], textured: boolean) {
	const count = (read: (piece: Piece) => number) =>
		pieces.reduce((sum, piece) => sum + read(piece), 0);
	const vertices = count((p) => p.geometry.getAttribute("position").count);
	const indices = count(
		({ geometry: g }) =>
			g.getIndex()?.count ?? g.getAttribute("position").count,
	);
	const position = new Float32Array(3 * vertices),
		normal = new Float32Array(3 * vertices),
		uv = new Float32Array(textured ? 2 * vertices : 0),
		index = new Uint32Array(indices);
	const channels = pieces[0].coat.color.length;
	const color = new Float32Array(channels * vertices),
		surface = new Float32Array(pieces[0].coat.surface ? 4 * vertices : 0);
	const v = new T.Vector3(),
		turn = new T.Matrix3();
	let first = 0,
		next = 0;
	for (const { geometry, matrix, coat } of pieces) {
		const p = geometry.getAttribute("position"),
			n = geometry.getAttribute("normal"),
			map = geometry.getAttribute("uv"),
			order = geometry.getIndex();
		// Parts that were merged before bring their finish with them.
		const ownColor = geometry.getAttribute("color"),
			ownSurface = geometry.getAttribute("surface");
		turn.getNormalMatrix(matrix);
		for (let i = 0; i < p.count; i++) {
			const at = first + i;
			v.fromBufferAttribute(p, i)
				.applyMatrix4(matrix)
				.toArray(position, 3 * at);
			v.fromBufferAttribute(n, i)
				.applyMatrix3(turn)
				.normalize()
				.toArray(normal, 3 * at);
			color.set(coat.color, channels * at);
			if (coat.surface) surface.set(coat.surface, 4 * at);
			if (ownColor) v.fromBufferAttribute(ownColor, i).toArray(color, 3 * at);
			if (ownSurface)
				for (let k = 0; k < 4; k++)
					surface[4 * at + k] = ownSurface.getComponent(i, k);
			if (textured && map) uv.set([map.getX(i), map.getY(i)], 2 * at);
		}
		const length = order?.count ?? p.count;
		for (let i = 0; i < length; i++)
			index[next++] = first + (order ? order.getX(i) : i);
		first += p.count;
	}
	const geo = new T.BufferGeometry();
	const set = (name: string, values: Float32Array, size: number) => {
		if (values.length)
			geo.setAttribute(name, new T.BufferAttribute(values, size));
	};
	set("position", position, 3);
	set("normal", normal, 3);
	set("uv", uv, 2);
	set("color", color, channels);
	set("surface", surface, 4);
	geo.setIndex(new T.BufferAttribute(index, 1));
	return geo;
}

// Replace everything in a group by one mesh per material.
export function weld(root: T.Group, options: Weld = {}) {
	root.updateWorldMatrix(true, true);
	const inverse = root.matrixWorld.clone().invert();
	const buckets = new Map<T.Material, Piece[]>();
	const parts: T.Mesh[] = [];
	root.traverse((o) => {
		if (o instanceof T.Mesh) parts.push(o);
	});
	for (const part of parts) {
		const piece = {
			geometry: part.geometry,
			matrix: inverse.clone().multiply(part.matrixWorld),
			coat: coat(part.material as T.Material, options),
		};
		const bucket = buckets.get(piece.coat.target) ?? [];
		bucket.push(piece);
		buckets.set(piece.coat.target, bucket);
	}
	root.clear();
	for (const [material, pieces] of buckets) {
		const textured = "map" in material && !!material.map;
		const baked = new T.Mesh(merge(pieces, textured), material);
		baked.castShadow = !material.transparent;
		baked.receiveShadow = true;
		// Nobody can point at glass. They see what is behind it.
		if (material === pane) baked.raycast = () => {};
		root.add(baked);
	}
	return root;
}
