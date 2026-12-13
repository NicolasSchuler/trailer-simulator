import * as T from "three";
import { Illumination } from "./illumination.ts";
import { randomSource } from "./shapes.ts";

export type Weather = "clear" | "overcast" | "rain" | "fog" | "night";
export type WiperMode = "off" | "intermittent" | "continuous";

const wiperCycle = 2.86;
const wiperSwing = 1.35;
const continuousCycle = wiperSwing + 0.11;
const saturated = 9;

// 0 to 0.5 sweeps out, 0.5 to 1 returns. Stay at 1 while parked.
const strokePhase = (elapsed: number) => Math.min(1, elapsed / wiperSwing);
export function wiperProgress(seconds: number) {
	return strokePhase(seconds % wiperCycle);
}

// Finish the current stroke before parking, even when switched off. Retain
// the interval between consecutive starts so a fresh sweep wipes accumulated
// rain progressively instead of clearing the entire screen in one frame.
class WiperDrive {
	private last?: number;
	private mode: WiperMode = "off";
	elapsed = saturated;
	previous = saturated;
	reset() {
		this.last = undefined;
		this.mode = "off";
		// Start at the parked position when the weather changes. Give rain
		// time to accumulate if the driver leaves the switch off.
		this.elapsed = wiperSwing;
		this.previous = wiperCycle;
	}
	step(now: number, mode: WiperMode) {
		const period = mode === "continuous" ? continuousCycle : wiperCycle;
		this.elapsed += Math.max(0, now - (this.last ?? now));
		this.last = now;
		if (mode !== "off") {
			if (this.mode !== mode && this.elapsed >= wiperSwing) {
				this.previous = this.elapsed;
				this.elapsed = 0;
			} else if (this.elapsed >= period) {
				this.previous = period;
				this.elapsed %= period;
			}
		}
		this.mode = mode;
		this.elapsed = Math.min(saturated, this.elapsed);
	}
}

const skies = {
	night: {
		haze: 0x293853,
		density: 0.016,
		cloud: 0x050a1d,
		sun: 0.17,
		diffuse: 0.28,
		reflections: 0.077,
	},
	overcast: {
		haze: 0xc2cbd0,
		density: 0.014,
		cloud: 0x8292a1,
		sun: 0.49,
		diffuse: 2.08,
		reflections: 0.45,
	},
	rain: {
		haze: 0x9caeb9,
		density: 0.023,
		cloud: 0x536573,
		sun: 0.24,
		diffuse: 1.75,
		reflections: 0.38,
	},
	fog: {
		haze: 0xd3dadb,
		density: 0.047,
		cloud: 0xbfcacf,
		sun: 0.15,
		diffuse: 2.13,
		reflections: 0.42,
	},
};

// A mottled roughness map breaks up reflected highlights on wet asphalt.
function wetPatches() {
	const size = 192;
	const pixels = new Uint8Array(size * size * 4);
	const rand = randomSource(359);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const u = (x * 2 * Math.PI) / size,
				v = (y * 2 * Math.PI) / size;
			const t =
				Math.sin(u + 2 * v) +
				Math.cos(v - u) +
				0.6 * Math.cos(4 * u + Math.sin(7 * v)) +
				0.4 * Math.sin(5 * v - 7 * u);
			const rough =
				0.15 + 0.46 * T.MathUtils.smoothstep(t, -1.7, 0.45) + rand() * 0.12;
			const i = (y * size + x) * 4;
			pixels[i + 1] = Math.round(rough * 255);
			pixels[i + 3] = 255;
		}
	}
	const map = new T.DataTexture(pixels, size, size);
	map.wrapS = map.wrapT = T.RepeatWrapping;
	map.repeat.set(0.11, 0.11);
	map.magFilter = T.LinearFilter;
	map.minFilter = T.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.needsUpdate = true;
	return map;
}

function cloudCover() {
	return new T.ShaderMaterial({
		side: T.BackSide,
		depthWrite: false,
		uniforms: {
			haze: { value: new T.Color() },
			cloud: { value: new T.Color() },
			night: { value: false },
		},
		vertexShader: `
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
		fragmentShader: `
      varying vec3 direction;
      uniform vec3 haze, cloud;
      uniform bool night;
      float hash(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 ray=normalize(direction);
        float h=max(0.,ray.y);
        vec2 p=ray.xz/(h+.1)*.84;
        float n=noise(p)*.52+noise(p*2.7)*.28+noise(p*5.7)*.14+noise(p*12.)*.06;
        vec3 colour=mix(haze, cloud*(.5+n),smoothstep(.0,.68,h));
        if(night) {
          vec2 field=ray.xy*185.+ray.z*.2;
          float star=1.-smoothstep(.035,.22,length(fract(field)-.5));
          colour+=vec3(.62,.75,1.)*step(.986,hash(floor(field)))*star*smoothstep(.15,.55,h);
          float d=distance(ray,normalize(vec3(.32,.23,-1.)));
          colour+=vec3(.85,.91,1.)*(.92*(1.-smoothstep(.016,.017,d))+.14*exp(-19.*d));
        }
        gl_FragColor=vec4(colour,1.);
        #include <colorspace_fragment>
      }
    `,
	});
}

// A single, depth-tested world-space shower shared by all three cameras.
function shower() {
	const rand = randomSource(212);
	const positions = [],
		lengths = [];
	for (let i = 0; i < 3200; i++) {
		const x = rand() * 36,
			y = rand() * 9,
			z = rand() * 36;
		positions.push(x, y, z, x, y, z);
		lengths.push(0, 0.095 + rand() * 0.1);
	}
	const geometry = new T.BufferGeometry();
	geometry.setAttribute(
		"lengthOffset",
		new T.Float32BufferAttribute(lengths, 1),
	);
	geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
	const rain = new T.LineSegments(
		geometry,
		new T.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			uniforms: { time: { value: 0 }, centre: { value: new T.Vector2() } },
			vertexShader: `
      attribute float lengthOffset;
      uniform float time;
      uniform vec2 centre;
      varying float intensity;
      void main(){
        vec3 p=position+time*vec3(.72,-8.4,.15);
        p.xz=mod(p.xz-centre+18.,36.)+centre-18.;
        p.y=mod(p.y,9.);
        p+=lengthOffset*vec3(-.085,1.,-.018);
        float d=distance(p,cameraPosition);
        intensity=(1.-smoothstep(6.,17.,d))*smoothstep(1.05,2.4,d)*.33;
        gl_Position=projectionMatrix * viewMatrix * vec4(p,1.);
      }
    `,
			fragmentShader: `
      varying float intensity;
      void main(){
        gl_FragColor=vec4(.71,.81,.89,intensity);
        #include <colorspace_fragment>
      }
    `,
		}),
	);
	rain.frustumCulled = false;
	rain.renderOrder = 10;
	rain.visible = false;
	return rain;
}

// The glass stays fixed to the car as the driver turns their head. The arc
// swept by each blade determines how recently each patch of glass was wiped.
function windshield() {
	const screen = new T.Mesh(
		new T.PlaneGeometry(1.8, 1.04),
		new T.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			depthTest: false,
			uniforms: {
				time: { value: 0 },
				elapsed: { value: saturated },
				previous: { value: saturated },
			},
			vertexShader: `
      varying vec2 glass;
      void main(){
        glass=uv*vec2(1.8,1.04);
        gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
			fragmentShader: `
      varying vec2 glass;
      uniform float time,elapsed,previous;
      const float swing=${wiperSwing};
      const float sweepStart=.083;
      const float travel=1.82;
      vec2 bead(vec2 p,float available) {
        vec2 i=floor(p);
        vec3 q=fract(i.xyx*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.19);
        vec3 seed=fract((q.xxy+q.yzz)*q.zyx);
        float age=fract(time*.37+seed.z);
        vec2 f=fract(p)-.5-(seed.xy-.5)*.51;
        f.y+=.14*age*age;
        f.y*=.86;
        float radius=.07+seed.y*seed.y*.14;
        vec2 b=f/radius;
        float d=length(b);
        float alpha=(1.-smoothstep(.70,1.08,d))*smoothstep(0.,.04,age)*(1.-smoothstep(.72,1.,age));
        alpha*=smoothstep(seed.x*.87,seed.x*.87+.08,available);
        float light=1.-smoothstep(.07,.47,length(b-vec2(-.25,.33)));
        light+=.42*smoothstep(.35,.8,d)*max(0.,-b.y);
        return vec2(alpha,light);
      }
      vec2 wiper(vec2 p,float t,float angle){
        float r=length(p);
        float theta=(atan(p.y,p.x)-sweepStart)/travel;
        float age=9.;
        if(theta>=0. && theta<=1. && r<.9 && r>.083){
          float first=acos(1.-2.*theta)*swing/6.2831853;
          float last=swing-first;
          age=t>=last?t-last:(t>=first?t-first:t+previous-last);
        }
        vec2 axis=vec2(cos(angle),sin(angle));
        vec2 local=vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)));
        float blade=length(local-vec2(clamp(local.x,.08,.90),0.))-.005;
        float arm=length(local-vec2(clamp(local.x,0.,.49),-.012))-.006;
        return vec2(age,min(blade,arm));
      }
      void main(){
        float t=elapsed;
        float angle=sweepStart+travel*(.5-.5*cos(6.2831853*min(1.,t/swing)));
        vec2 a=wiper(glass-vec2(.285,-.002),t,angle);
        vec2 b=wiper(glass-vec2(.94,-.002),t,angle);
        float blade=min(a.y,b.y);
        float age=min(a.x,b.x);
        float water=min(1.,age*.68);
        vec2 drops=bead(glass*66.,water)+bead(glass*119.,water)*.68;
        vec3 tint=mix(vec3(.015,.021,.027),vec3(.97,.99,1.),clamp(drops.y,0.,1.));
        // A film and a second population of large beads build up between
        // sweeps. Glass outside the blade arcs remains wet.
        float film=smoothstep(2.2,8.,age);
        vec2 large=bead(glass*vec2(23.,17.),film);
        tint=mix(tint,vec3(.39,.46,.54),.7*film);
        tint+=large.y*large.x*film*.43;
        float w=1.-smoothstep(-.001,.001,blade);
        vec3 colour=mix(tint,vec3(.009,.013,.018)+smoothstep(-.003,0.,blade)*.045,w);
        float opacity=min(.78,drops.x*.53+film*(.29+large.x*.28));
        gl_FragColor=vec4(colour,mix(opacity,1.,w));
        #include <colorspace_fragment>
      }
    `,
		}),
	);
	screen.renderOrder = 20;
	screen.visible = false;
	// Only the main view sees the windscreen. Mirror cameras retain layer zero.
	screen.layers.set(1);
	return screen;
}

// A field of beads in glass coordinates. Larger beads move slowly, leaving
// a wet streak. The normal refracts the mirror image at the same instant.
export const dropShader = `
vec4 droplets(vec2 point, float clock) {
 vec2 i=floor(point);
 vec3 q=fract(i.xyx*vec3(.132,.157,.148));
 q+=dot(q,q.yzx+17.89);
 vec3 seed=fract((q.xxy+q.yzz)*q.zyx);
 float age=fract(clock*(.095+seed.z*.14)+seed.x);
 vec2 p=fract(point)-.5-(seed.xy-.5)*.51;
 float extent=seed.y*seed.y;
 p.y+=extent*(age*age-.25)*.247;
 p.y*=1.-.33*extent;
 vec2 n=p/(.055+extent*.105);
 float d=length(n);
 float a=smoothstep(.03,.16,age)*(1.-smoothstep(.82,.99,age));
 float body=1.-smoothstep(.68,1.04,d);
 float glint=(1.-smoothstep(.055,.49,length(n-vec2(.26,.32))))+.54*max(0.,-n.y)*smoothstep(.42,.87,d);
 float trail=(1.-smoothstep(.015,.028,abs(p.x)))*step(.0,p.y)*(1.-smoothstep(.0,.32,p.y))*.27*extent;
 return vec4(n*body*a,body*glint*a,a*(body+trail));
}`;

function sideWindows() {
	const sides = new T.Group();
	sides.name = "Side window rain";
	sides.visible = false;
	for (const side of [-1, 1]) {
		const pane = new T.Mesh(
			new T.PlaneGeometry(1.46, 0.65),
			new T.ShaderMaterial({
				uniforms: { time: { value: 0 } },
				transparent: true,
				depthWrite: false,
				depthTest: false,
				vertexShader: `varying vec2 pane;void main(){pane=uv*vec2(1.46,.65);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
				fragmentShader: `varying vec2 pane; uniform float time;
			${dropShader}
			void main(){
			 vec4 p=droplets(pane*55.,time)+.7*droplets(pane*119.+5.,time);
			 vec3 tint=mix(vec3(.055,.072,.089),vec3(.85,.91,.96),min(1.,p.z*1.52));
			 gl_FragColor=vec4(tint,min(.79,.07+p.w*.64));
			 #include <colorspace_fragment>
			}`,
			}),
		);
		pane.rotation.y = (-side * Math.PI) / 2;
		pane.position.set(side * 0.845, 1.21, 0.074);
		pane.layers.set(1);
		pane.renderOrder = 19;
		sides.add(pane);
	}
	return sides;
}

export class Conditions {
	lighting: Illumination;
	get raining() {
		return this.weather === "rain";
	}
	wipers: WiperMode = "intermittent";
	wiperPhase = 1;
	wiperElapsed = saturated;
	previousStroke = saturated;
	rainTime = 0;
	private drive = new WiperDrive();
	private scene: T.Scene;
	private sun: T.DirectionalLight;
	private ambient: T.HemisphereLight;
	private globe: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
	private road: T.Mesh<T.ShapeGeometry, T.MeshStandardMaterial>;
	private initial;
	private wet: T.MeshStandardMaterial;
	private clouds = cloudCover();
	private glass = windshield();
	private sides = sideWindows();
	private drops = shower();
	private weather: Weather = "clear";
	private windshieldCamera?: T.PerspectiveCamera;

	constructor(scene: T.Scene, _canvas?: HTMLCanvasElement) {
		this.scene = scene;
		this.lighting = new Illumination(scene);
		this.sun = scene.children.find(
			(o) => o instanceof T.DirectionalLight,
		) as T.DirectionalLight;
		this.ambient = scene.children.find(
			(o) => o instanceof T.HemisphereLight,
		) as T.HemisphereLight;
		this.globe = scene.children.find(
			(o) =>
				o instanceof T.Mesh &&
				o.geometry instanceof T.SphereGeometry &&
				o.material instanceof T.ShaderMaterial,
		) as typeof this.globe;
		this.road = scene.getObjectByName("asphalt") as typeof this.road;
		if (!this.road || !this.sun || !this.ambient || !this.globe)
			throw new Error(
				"Build the street, sky and daylight before initialising weather",
			);
		this.initial = {
			origin: this.sun.position.clone(),
			asphalt: this.road.material,
			sky: this.globe.material,
			fog: scene.fog,
			reflections: scene.environmentIntensity,
			sun: this.sun.intensity,
			light: this.sun.color.clone(),
			diffuse: this.ambient.intensity,
			skyColor: this.ambient.color.clone(),
			ground: this.ambient.groundColor.clone(),
		};
		this.wet = this.road.material.clone();
		this.wet.color.set(0xa6b1bb);
		this.wet.roughnessMap = wetPatches();
		this.wet.roughness = 0.91;
		this.wet.envMapIntensity = 1.35;
		scene.add(this.drops);
		scene.add(this.sun.target);
	}

	// Follow the centre of each practice area with sky and shadow camera.
	location(centre: number, grade: number, buildings?: T.Object3D) {
		if (!this.lighting.location(centre, grade, buildings)) return false;
		this.globe.position.x = centre;
		this.globe.rotation.x = -Math.atan(grade / 100);
		this.sun.position.copy(this.initial.origin);
		this.sun.position.x += centre;
		this.sun.target.position.x = centre;
		this.sun.target.updateMatrixWorld();
		buildings?.traverse((o) => {
			if (
				!(o instanceof T.Mesh) ||
				!(o.material instanceof T.MeshStandardMaterial)
			)
				return;
			if (o.material.name === "Lamp diffuser")
				o.material.emissiveIntensity = this.lighting.active ? 2 : 0;
			if (o.material.name === "Occupied windows")
				o.material.emissiveIntensity = this.lighting.active ? 0.61 : 0;
		});
		return true;
	}

	// The driver can move independently of the windscreen. Attach the
	// wipers to the sprung shell, including when a new car is configured.
	mountWindshield(bonnet: T.Group, wheelbase: number) {
		bonnet.add(this.glass, this.sides);
		this.sides.position.z = 1.46 - wheelbase;
		this.glass.position.set(0, 1.24, 0.65 - wheelbase);
		this.glass.rotation.x = 0.842;
	}

	set(weather: Weather) {
		const original = this.initial;
		if (weather !== this.weather) {
			this.drive.reset();
			this.wiperPhase = 1;
			this.wiperElapsed = saturated;
		}
		this.weather = weather;
		this.lighting.active = weather === "night";
		this.clearLayer();
		this.glass.visible = false;
		this.sides.visible = false;
		this.drops.visible = weather === "rain";
		this.road.material = weather === "rain" ? this.wet : original.asphalt;
		if (weather === "clear") {
			this.globe.material = original.sky;
			this.scene.fog = original.fog;
			this.scene.environmentIntensity = original.reflections;
			this.sun.color.copy(original.light);
			this.sun.intensity = original.sun;
			this.ambient.color.copy(original.skyColor);
			this.ambient.groundColor.copy(original.ground);
			this.ambient.intensity = original.diffuse;
			return;
		}
		const settings = skies[weather];
		this.globe.material = this.clouds;
		this.clouds.uniforms.haze.value.set(settings.haze);
		this.clouds.uniforms.cloud.value.set(settings.cloud);
		this.clouds.uniforms.night.value = weather === "night";
		this.scene.fog = new T.FogExp2(settings.haze, settings.density);
		this.scene.environmentIntensity = settings.reflections;
		this.sun.color.set(weather === "night" ? 0x9dbfff : 0xe4eeff);
		this.sun.intensity = settings.sun;
		this.ambient.color.set(weather === "night" ? 0xa8c1f0 : 0xe2edff);
		this.ambient.groundColor.set(weather === "night" ? 0x6a7283 : 0xa1a8ad);
		this.ambient.intensity = settings.diffuse;
	}

	private clearLayer() {
		this.windshieldCamera?.layers.disable(1);
		this.windshieldCamera = undefined;
	}
	tick(
		camera: T.PerspectiveCamera,
		timeSeconds: number,
		inCabin: boolean,
		replayPhase?: number,
		replayElapsed?: number,
		previousStroke?: number,
	) {
		if (this.weather !== "rain") return;
		// Scrubbing through a recording must not advance the live wiper motor.
		if (replayPhase === undefined) this.drive.step(timeSeconds, this.wipers);
		this.rainTime = timeSeconds;
		this.previousStroke = previousStroke ?? this.drive.previous;
		this.wiperElapsed =
			replayElapsed ??
			(replayPhase === undefined
				? this.drive.elapsed
				: replayPhase * wiperSwing);
		this.wiperPhase = replayPhase ?? strokePhase(this.wiperElapsed);
		const rain = this.drops.material.uniforms;
		rain.time.value = timeSeconds;
		rain.centre.value.set(camera.position.x, camera.position.z);
		this.glass.visible = inCabin;
		this.sides.visible = inCabin;
		if (!inCabin || this.windshieldCamera !== camera) this.clearLayer();
		if (!inCabin) return;
		if (!camera.layers.isEnabled(1)) {
			camera.layers.enable(1);
			this.windshieldCamera = camera;
		}
		const glass = this.glass.material.uniforms;
		for (const pane of this.sides.children)
			if (pane instanceof T.Mesh)
				pane.material.uniforms.time.value = timeSeconds;
		glass.time.value = timeSeconds;
		glass.elapsed.value = this.wiperElapsed;
		glass.previous.value = this.previousStroke;
	}
}
