import * as T from "three";
import { carOf, type Dimensions } from "./rig.ts";
import { layers } from "./shapes.ts";
import { aimMirror, type ViewSetup } from "./view-setup.ts";
import { type Conditions, dropShader } from "./weather.ts";

// Both exterior mirrors: the cameras that look back, their images, and the
// lenses that show these images in front of the driver's view.

const lens = `varying vec2 v;
uniform sampler2D lens;
uniform float side, curvature, time;
uniform bool raining, night;
${dropShader}
void main() {
	vec2 p = ( v - .5 ) * vec2( 1.95, 1. );
	float u = p.x * side;
	p.y -= .028 * u;
	p.y *= 1. + .054 * u * u + .035 * u;
	float r = .185 + .095 * u + .04 * p.y;
	vec2 q = abs( p ) - vec2( .938, .467 ) + r;
	float d = min( max( q.x, q.y ), 0. ) + length( max( q, 0. ) ) - r;
	if ( d > 0. ) discard;
	// The wider rear camera supplies extra rays. Convex glass
	// compresses off-axis rays more than those near the centre.
	vec2 ray = ( v - .5 ) * vec2( -1., 1. );
	vec2 aspect = ray * vec2( 1.95, 1. );
	float radius2 = dot( aspect, aspect ) / 1.200625;
	float spread = 1. + curvature * ( .10 + .28 * radius2 );
	vec2 t = .5 + ray * ( spread / ( 1. + .38 * curvature ) );
	vec4 drops = vec4( 0. );
	if ( raining ) {
		vec2 pane = ( v + vec2( side * .2, .2 ) ) * vec2( 1.95, 1. );
		drops = droplets( pane * 12., time ) + .62 * droplets( pane * 31., time );
		t += drops.xy * vec2( -.008, .016 );
	}
	// The image already has the colours of the screen.
	vec3 col = texture2D( lens, t ).rgb * vec3( .974, .995, 1. );
	col += vec3( .035, .045, .055 ) * smoothstep( .59, 1., v.y ) * ( night ? .2 : 1. );
	col = col * ( 1. - .16 * drops.w ) + vec3( .5, .55, .6 ) * drops.z;
	col *= .995 - .06 * dot( p, p );
	vec3 rim = vec3( .023, .045, .073 );
	if ( d > -.038 ) rim = vec3( .106, .13, .158 ) * ( .45 + v.y );
	if ( d > -.016 ) rim = mix( vec3( .023, .045, .073 ), vec3( .386, .421, .458 ), v.y * v.y );
	if ( d > -.007 ) rim = vec3( .012, .023, .037 );
	if ( d > -.052 ) col = rim * ( night ? .6 : 1. );
	gl_FragColor = vec4( col, 1. - smoothstep( -.006, 0., d ) );
}`;
const mirrorAspect = 768 / 392;
class Mirror {
	readonly side: number;
	readonly camera = new T.PerspectiveCamera(29, mirrorAspect, 0.08, 260);
	readonly surface: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
	private image?: T.WebGLRenderTarget;
	constructor(side: number) {
		this.side = side;
		// Mirror the rear camera horizontally once. Each lens has its own projection.
		this.surface = new T.Mesh(
			new T.PlaneGeometry(1, 1),
			new T.ShaderMaterial({
				uniforms: {
					lens: { value: null },
					side: { value: side },
					curvature: { value: 0 },
					raining: { value: false },
					time: { value: 0 },
					night: { value: false },
				},
				transparent: true,
				toneMapped: false,
				depthTest: false,
				depthWrite: false,
				vertexShader: `varying vec2 v;
				void main() {
					v = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. );
				}`,
				fragmentShader: lens,
			}),
		);
	}
	// three compiles every material twice when a picture is stored as light and
	// another one as screen colours. This mark, meant for headsets, stores the
	// mirror image exactly like the picture on the screen.
	prepare(width: number, samples: number) {
		if (this.image?.width === width && this.image.samples === samples) return;
		this.image?.dispose();
		this.image = new T.WebGLRenderTarget(
			width,
			Math.round(width / mirrorAspect),
			{
				samples,
				colorSpace: T.SRGBColorSpace,
				internalFormat: "RGBA8",
				resolveDepthBuffer: false,
			},
		);
		Object.assign(this.image, { isXRRenderTarget: true });
		this.surface.material.uniforms.lens.value = this.image.texture;
	}
	render(renderer: T.WebGLRenderer, world: T.Scene) {
		if (!this.image) return;
		renderer.setRenderTarget(this.image);
		renderer.clear();
		renderer.render(world, this.camera);
		renderer.setRenderTarget(null);
	}
	dispose() {
		this.image?.dispose();
		this.surface.geometry.dispose();
		this.surface.material.dispose();
	}
}

export function setLens(
	camera: T.PerspectiveCamera,
	near: number,
	far: number,
	zoom = camera.zoom,
) {
	if (camera.near === near && camera.far === far && camera.zoom === zoom)
		return;
	Object.assign(camera, { near, far, zoom });
	camera.updateProjectionMatrix();
}

export class Mirrors {
	readonly lenses = new T.Scene();
	readonly screen = new T.OrthographicCamera(0, 1, 1, 0, 0, 2);
	// Another picture is due until both mirrors show where the car stands.
	lagging = false;
	private pair = [new Mirror(-1), new Mirror(1)];
	// Pose of the car when each image was drawn, and whose turn it is.
	private drawn: (T.Matrix4 | undefined)[] = [undefined, undefined];
	private turn = 0;

	constructor() {
		this.screen.position.z = 1;
		for (const { surface, camera } of this.pair) {
			this.lenses.add(surface);
			camera.layers.enable(layers.crowns);
		}
	}
	// The width and the antialiasing of the images, and the share of the usual
	// distance up to which they show full plants.
	prepare(width: number, samples: number, plants: number) {
		for (const m of this.pair) {
			m.prepare(width, samples);
			m.camera.userData.detail = plants;
		}
		this.forget();
	}
	// The images are gone, so both have to be drawn again.
	forget() {
		this.drawn = [undefined, undefined];
	}
	aim(
		setup: ViewSetup,
		bonnet: T.Object3D,
		d: Dimensions,
		sport: boolean,
		far: number,
	) {
		for (const { camera, side } of this.pair) {
			aimMirror(camera, side, setup, bonnet, carOf(d), d.wheelbase, sport);
			setLens(camera, 0.08, far);
			camera.updateMatrixWorld();
		}
	}
	// Arrange the lenses on a screen of this size. The one the driver looks
	// into moves to the middle and grows.
	mount(
		width: number,
		height: number,
		focus: number,
		curvature: number,
		{ rainTime, raining, lighting }: Conditions,
	) {
		for (const { surface, side } of this.pair) {
			const focused = focus === side;
			const { uniforms } = surface.material;
			uniforms.curvature.value = curvature;
			uniforms.time.value = rainTime;
			uniforms.raining.value = raining;
			uniforms.night.value = lighting.active;
			const w = focused
				? Math.min(width * (width < 700 ? 0.84 : 0.52), height * 1.07)
				: Math.min(width * (width <= 700 ? 0.36 : 0.252), height * 0.515);
			const x = focused
				? width * 0.5
				: width * 0.5 + side * (width * 0.5 - w * 0.53);
			surface.scale.set(w / width, w / 1.95 / height, 1);
			surface.position.set(x / width, focused ? 0.557 : 0.575, 0);
			surface.renderOrder = focused ? 2 : 1;
		}
	}
	draw(renderer: T.WebGLRenderer, world: T.Scene, focus: number) {
		for (const i of this.due(focus)) {
			this.pair[i].render(renderer, world);
			this.drawn[i] = this.pair[i].camera.matrixWorld.clone();
		}
		this.lagging = this.outdated(0) > 1e-4 || this.outdated(1) > 1e-4;
	}
	// How far a mirror has moved since its image was drawn.
	private outdated(i: number) {
		const last = this.drawn[i]?.elements;
		if (!last) return Infinity;
		const now = this.pair[i].camera.matrixWorld.elements;
		return Math.max(...last.map((v, k) => Math.abs(v - now[k])));
	}
	// The mirrors take turns, because each of them shows the whole street
	// again. Both are drawn after a jump. Even at 130 km/h and 25 pictures per
	// second the car moves less than 3 m between two turns.
	private due(focus: number) {
		if (this.outdated(0) > 3 || this.outdated(1) > 3) return [0, 1];
		// A mirror the driver looks into gets three turns out of four.
		this.turn = (this.turn + 1) % 4;
		if (!focus) return [this.turn % 2];
		const near = focus < 0 ? 0 : 1;
		return [this.turn ? near : 1 - near];
	}
	dispose() {
		for (const m of this.pair) m.dispose();
	}
}
