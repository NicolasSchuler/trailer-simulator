import * as T from "three";
import { softNoise } from "./materials.ts";
import { layers } from "./shapes.ts";
import { sunDirection } from "./sun.ts";

// Sky, sun, haze and the film that records them. One dome serves every
// weather. It has no size, so it never needs to follow the driver.

// ---------------------------------------------------------------- Shaders ---

// three mixes fog last, in screen colours. A mirror image would then receive
// a different haze from the road it reflects. Mix it into the light instead,
// before the film curve, and measure along the line of sight. The length has
// to be taken for each pixel, because the triangles of the ground are large.
T.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
	varying vec3 vFogRay;
#endif`;
T.ShaderChunk.fog_vertex = `#ifdef USE_FOG
	vFogRay = mvPosition.xyz;
#endif`;
T.ShaderChunk.fog_pars_fragment = T.ShaderChunk.fog_pars_fragment.replace(
	"varying float vFogDepth;",
	"varying vec3 vFogRay;",
);
T.ShaderChunk.fog_fragment = "";
T.ShaderChunk.tonemapping_fragment = `#if defined( USE_FOG ) && defined( FOG_EXP2 )
	float air = fogDensity * length( vFogRay );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1. - exp( - air * sqrt( air ) ) );
#endif
${T.ShaderChunk.tonemapping_fragment}`;
// The hemisphere light already brings the diffuse light of the sky to every
// material. The environment adds reflections only.
T.ShaderChunk.envmap_physical_pars_fragment =
	T.ShaderChunk.envmap_physical_pars_fragment.replace(
		"return PI * envMapColor.rgb * envMapIntensity;",
		"return vec3( 0. );",
	);
// Everyday brightness passes almost unchanged, so signs and cones keep their
// colours. Shadows deepen a little, highlights roll off and lose saturation.
T.ShaderChunk.tonemapping_pars_fragment =
	T.ShaderChunk.tonemapping_pars_fragment.replace(
		"vec3 CustomToneMapping( vec3 color ) { return color; }",
		`vec3 CustomToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	float grey = dot( color, vec3( .2126, .7152, .0722 ) );
	vec3 c = max( mix( vec3( grey ), color, .9 ), 0. );
	c *= c / ( c + .014 );
	const float knee = .52;
	vec3 shoulder = knee + ( 1. - knee ) * ( 1. - exp( ( knee - c ) / ( 1. - knee ) ) );
	return mix( c, shoulder, step( knee, c ) );
}`,
	);

// three would convert this colour for the screen. Keep it as light.
class Haze extends T.FogExp2 {
	constructor(colour: T.ColorRepresentation, density: number) {
		super(colour, density);
		const { color } = this;
		color.getRGB = (target) => T.Color.prototype.getRGB.call(color, target);
	}
}

// ------------------------------------------------------------------- Look ---

export interface Look {
	// Colour overhead and at the horizon. Distant land fades into the latter.
	zenith: T.ColorRepresentation;
	horizon: T.ColorRepresentation;
	// Share of the sky behind clouds, their sunlit side and their base.
	cover: number;
	lit: T.ColorRepresentation;
	base: T.ColorRepresentation;
	// Direct light, and the width of its shadow edges in texels.
	sun: T.ColorRepresentation;
	power: number;
	softness: number;
	// Light from the sky above and from the ground below.
	above: T.ColorRepresentation;
	below: T.ColorRepresentation;
	ambient: number;
	// Land disappears in the haze at a distance of about 2 / density metres.
	density: number;
	exposure: number;
	// The car interior has lamps of its own that ignore the weather.
	interior: number;
	stars?: boolean;
}

const vertex = `varying vec3 ray;
void main() {
	ray = mat3( modelMatrix ) * position;
	// Without a translation the dome stays infinitely far away.
	gl_Position = ( projectionMatrix * vec4( mat3( viewMatrix ) * ray, 1. ) ).xyww;
}`;
const fragment = `varying vec3 ray;
uniform sampler2D noise;
uniform vec3 zenith, horizon, lit, base, sun, sunward;
uniform float cover, stars;
float thickness( vec2 p ) {
	return texture2D( noise, p * .037 + .21 ).r * .57
		+ texture2D( noise, p * .113 ).g * .27
		+ texture2D( noise, p * .39 ).b * .11
		+ texture2D( noise, p * 1.21 ).a * .05;
}
float dice( vec3 p ) {
	vec3 q = fract( p * vec3( .1031, .1030, .0973 ) );
	q += dot( q, q.yzx + 33.33 );
	return fract( ( q.x + q.y ) * q.z );
}
void main() {
	vec3 dir = normalize( ray );
	float height = max( dir.y, 0. );
	float near = max( dot( dir, sunward ), 0. );
	vec3 colour = mix( zenith, horizon, pow( 1. - height, 4.2 ) );
	float glare = 1. - .8 * cover;
	colour += sun * glare * ( .055 * pow( near, 6. ) + .16 * pow( near, 90. ) );
	if ( stars > 0. ) {
		// The dome cuts through a grid of cells, and a few of them hold a star.
		vec3 field = dir * 170. + .37;
		float star = 1. - smoothstep( .035, .3, length( fract( field ) - .5 ) );
		colour += vec3( .62, .75, 1. ) * step( .988, dice( floor( field ) ) ) * star * smoothstep( .15, .55, height );
		// The moon stands where the light of the night comes from.
		vec3 aside = dir - sunward;
		float moon = length( aside );
		// Dark plains break up the bright disc.
		float plains = smoothstep( .42, .6, texture2D( noise, aside.xy * 24. + .3 ).r );
		colour = mix( colour, vec3( .9, .93, .96 ) * ( 1. - .42 * plains ), 1. - smoothstep( .0078, .0088, moon ) );
	}
	// Clouds lie on a plane, so they shrink and close up towards the horizon.
	vec2 p = dir.xz / ( height + .11 ) * 3.1;
	float cloud = thickness( p );
	float from = mix( .66, .2, cover );
	float body = smoothstep( from, from + .15, cloud );
	float shaded = clamp( .5 + ( cloud - thickness( p + sunward.xz * .9 ) ) * 4.2 - ( cloud - from ) * .9, 0., 1. );
	vec3 white = mix( base, lit, shaded ) + sun * glare * .22 * pow( near, 10. ) * ( 1. - body * .6 );
	colour = mix( colour, white, body * smoothstep( .015, .15, height ) * .96 );
	// The disc itself shows through thin cloud only.
	colour += sun * 9. * smoothstep( .99955, .99985, near ) * glare * ( 1. - body ) * ( 1. - stars );
	colour = mix( colour, horizon, exp( - height * 16. ) * .85 );
	gl_FragColor = vec4( colour, 1. );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

// What polished surfaces reflect: this sky, sunlit ground and a dark line of
// trees and roofs on the horizon. It does not depend on the place, so nothing
// has to be rendered again on the move.
function reflected(dome: T.Mesh) {
	const scene = new T.Scene();
	const ground = new T.Mesh(
		new T.CircleGeometry(60, 32).rotateX(-Math.PI / 2).translate(0, -1.4, 0),
		new T.MeshBasicMaterial(),
	);
	const position: number[] = [],
		index: number[] = [];
	const steps = 96;
	for (let i = 0; i <= steps; i++) {
		const a = (i / steps) * Math.PI * 2;
		const top = 3.4 + 1.5 * Math.sin(a * 5) + 1.1 * Math.sin(a * 13 + 1);
		const x = 58 * Math.sin(a),
			z = 58 * Math.cos(a);
		position.push(x, -2, z, x, top, z);
		if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
	}
	const skyline = new T.BufferGeometry();
	skyline.setAttribute("position", new T.Float32BufferAttribute(position, 3));
	skyline.setIndex(index);
	const trees = new T.Mesh(
		skyline,
		new T.MeshBasicMaterial({ side: T.DoubleSide }),
	);
	const globe = new T.Mesh(dome.geometry, dome.material);
	globe.renderOrder = 5;
	scene.add(globe, ground, trees);
	for (const mesh of scene.children) mesh.frustumCulled = false;
	return { scene, ground: ground.material, trees: trees.material };
}

// -------------------------------------------------------------------- Sky ---

// Half the width of the square around the driver that receives shadows, and
// the distance of the sun from its centre, in metres.
const reach = 44;
const distance = 80;
// Directions across the shadow map.
const across = new T.Vector3(0, 1, 0).cross(sunDirection).normalize();
const upwards = new T.Vector3().crossVectors(sunDirection, across);

export class Sky {
	readonly sun = new T.DirectionalLight();
	readonly ambient = new T.HemisphereLight();
	readonly dome: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
	look!: Look;
	private scene: T.Scene;
	private mirrored: ReturnType<typeof reflected>;
	private probe?: { target: T.WebGLCubeRenderTarget; camera: T.CubeCamera };
	private stale = true;

	constructor(scene: T.Scene) {
		this.scene = scene;
		const colours = ["zenith", "horizon", "lit", "base", "sun"];
		this.dome = new T.Mesh(
			new T.SphereGeometry(1, 32, 16),
			new T.ShaderMaterial({
				name: "Sky",
				side: T.BackSide,
				depthWrite: false,
				vertexShader: vertex,
				fragmentShader: fragment,
				uniforms: {
					noise: { value: softNoise() },
					sunward: { value: sunDirection },
					cover: { value: 0 },
					stars: { value: 0 },
					...Object.fromEntries(
						colours.map((name) => [name, { value: new T.Color() }]),
					),
				},
			}),
		);
		this.dome.name = "Sky";
		this.dome.frustumCulled = false;
		// Drawn after the land, only where nothing else covers the sky.
		this.dome.renderOrder = 5;
		this.mirrored = reflected(this.dome);
		const { sun } = this;
		sun.castShadow = true;
		sun.shadow.mapSize.set(2048, 2048);
		sun.shadow.normalBias = 0.03;
		sun.shadow.bias = -0.0003;
		Object.assign(sun.shadow.camera, {
			left: -reach,
			right: reach,
			top: reach,
			bottom: -reach,
			near: 1,
			far: 2 * distance,
		});
		sun.shadow.camera.layers.enable(layers.caster);
		scene.add(this.dome, this.ambient, sun, sun.target);
		this.follow(new T.Vector3());
	}

	// A place in the open can ask for clearer air than a street.
	show(look: Look, clearness = 1) {
		this.look = look;
		const { uniforms } = this.dome.material;
		for (const name of ["zenith", "horizon", "lit", "base", "sun"] as const)
			uniforms[name].value.set(look[name]);
		uniforms.cover.value = look.cover;
		uniforms.stars.value = look.stars ? 1 : 0;
		this.sun.color.set(look.sun);
		this.sun.intensity = look.power;
		this.sun.shadow.radius = look.softness;
		this.ambient.color.set(look.above);
		this.ambient.groundColor.set(look.below);
		this.ambient.intensity = look.ambient;
		this.scene.fog = new Haze(look.horizon, look.density / clearness);
		// Light that the ground and the trees send back to a polished surface.
		const light = this.sun.color
			.clone()
			.multiplyScalar(look.power * sunDirection.y)
			.add(this.ambient.color.clone().multiplyScalar(look.ambient))
			.multiplyScalar(1 / Math.PI);
		this.mirrored.ground.color.set("#74777a").multiply(light);
		this.mirrored.trees.color
			.set("#4a5140")
			.multiply(light)
			.lerp(new T.Color(look.horizon), 0.25);
		this.stale = true;
	}

	// Keep the shadows around the driver. The box moves in whole texels, so
	// that their edges do not crawl.
	follow(focus: T.Vector3) {
		const texel = (2 * reach) / this.sun.shadow.mapSize.x;
		const centre = this.sun.target.position;
		centre.copy(sunDirection).multiplyScalar(focus.dot(sunDirection));
		for (const direction of [across, upwards])
			centre.addScaledVector(
				direction,
				Math.round(focus.dot(direction) / texel) * texel,
			);
		this.sun.position.copy(centre).addScaledVector(sunDirection, distance);
	}

	resizeShadows(size: number) {
		const { shadow } = this.sun;
		if (shadow.mapSize.x === size) return;
		shadow.mapSize.set(size, size);
		shadow.map?.dispose();
		shadow.map = null;
	}

	// Climbing streets are drawn level, so the horizon tilts instead.
	tilt(grade: number) {
		this.dome.rotation.x = -Math.atan(grade / 100);
	}

	// Render the reflections again when the weather has changed.
	reflect(renderer: T.WebGLRenderer) {
		if (!this.stale) return;
		this.stale = false;
		if (!this.probe) {
			const target = new T.WebGLCubeRenderTarget(128, {
				type: T.HalfFloatType,
			});
			this.probe = { target, camera: new T.CubeCamera(0.1, 100, target) };
			this.scene.environment = target.texture;
		}
		this.probe.camera.update(renderer, this.mirrored.scene);
	}
	// The reflections exist on the graphics card only.
	forget() {
		this.stale = true;
	}
	dispose() {
		this.probe?.target.dispose();
		this.sun.shadow.dispose();
	}
}
