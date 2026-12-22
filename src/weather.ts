import * as T from "three";
import { Illumination } from "./illumination.ts";
import { wetness } from "./materials.ts";
import { lightWindows } from "./panes.ts";
import { layers, randomSource } from "./shapes.ts";
import { type Look, Sky } from "./sky.ts";

export type Weather = "clear" | "overcast" | "rain" | "fog" | "night";
type WiperMode = "off" | "intermittent" | "continuous";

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

const looks: Record<Weather, Look> = {
	clear: {
		zenith: "#3f70ad",
		horizon: "#c1d4e4",
		cover: 0.3,
		lit: "#fbf8f1",
		base: "#a3b3c6",
		sun: "#fff0d9",
		power: 4.3,
		softness: 2,
		above: "#bcd3f2",
		below: "#a59d8a",
		ambient: 1.5,
		density: 0.0008,
		exposure: 1,
		interior: 1.12,
	},
	overcast: {
		zenith: "#8f9ba8",
		horizon: "#c6ced3",
		cover: 0.95,
		lit: "#cfd5da",
		base: "#8d99a5",
		sun: "#eef2f6",
		power: 0.55,
		softness: 5,
		above: "#dfe8f1",
		below: "#9b9b94",
		ambient: 2.75,
		density: 0.0018,
		exposure: 1.3,
		interior: 1,
	},
	rain: {
		zenith: "#66737f",
		horizon: "#9fabb3",
		cover: 1,
		lit: "#98a3ac",
		base: "#5f6c78",
		sun: "#dfe7ee",
		power: 0.25,
		softness: 5,
		above: "#cfdbe6",
		below: "#83878a",
		ambient: 2.2,
		density: 0.0046,
		exposure: 1.45,
		interior: 0.95,
	},
	fog: {
		zenith: "#c3ccd0",
		horizon: "#cdd4d6",
		cover: 1,
		lit: "#ccd3d6",
		base: "#bcc6ca",
		sun: "#f2f4f4",
		power: 0.2,
		softness: 5,
		above: "#e3eaee",
		below: "#a5a9a9",
		ambient: 2.6,
		density: 0.028,
		exposure: 1.12,
		interior: 0.95,
	},
	night: {
		zenith: "#070d1d",
		horizon: "#1f2b41",
		cover: 0.25,
		lit: "#36425a",
		base: "#0d1424",
		sun: "#9dbfff",
		power: 0.19,
		softness: 3,
		above: "#a8c1f0",
		below: "#6a7283",
		ambient: 0.32,
		density: 0.0022,
		exposure: 2.3,
		interior: 1.05,
		stars: true,
	},
};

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
	screen.layers.set(layers.glass);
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
		pane.layers.set(layers.glass);
		pane.renderOrder = 19;
		sides.add(pane);
	}
	return sides;
}

export class Conditions {
	readonly sky: Sky;
	readonly lighting: Illumination;
	get raining() {
		return this.weather === "rain";
	}
	wipers: WiperMode = "intermittent";
	wiperPhase = 1;
	wiperElapsed = saturated;
	previousStroke = saturated;
	rainTime = 0;
	private drive = new WiperDrive();
	private glass = windshield();
	private sides = sideWindows();
	private drops = shower();
	private weather: Weather = "clear";
	private clearness = 1;
	private windshieldCamera?: T.PerspectiveCamera;

	constructor(scene: T.Scene) {
		this.sky = new Sky(scene);
		this.lighting = new Illumination(scene);
		scene.add(this.drops);
		this.set("clear");
	}

	// Lamps and the horizon belong to the place the driver is in. The result
	// tells whether shadows have to be drawn again.
	enter(area: T.Object3D | undefined, grade: number, clearness = 1) {
		if (this.clearness !== clearness) {
			this.clearness = clearness;
			this.sky.show(looks[this.weather], clearness);
		}
		if (!this.lighting.survey(area, grade)) return false;
		this.sky.tilt(grade);
		return true;
	}

	// The driver can move independently of the windscreen. Attach the
	// wipers to the sprung shell, including when a new car is configured. Like
	// the cabin, the windows have their place around the usual eye point.
	mountWindshield(bonnet: T.Group, eye: T.Vector3Like, wheelbase: number) {
		bonnet.add(this.glass, this.sides);
		const { x, y, z } = eye;
		this.sides.position.set(x + 0.39, y - 1.255, z + 0.07 - wheelbase);
		this.glass.position.set(x + 0.39, y - 0.015, z - 0.74 - wheelbase);
		this.glass.rotation.x = 0.842;
	}

	set(weather: Weather) {
		if (weather !== this.weather) {
			this.drive.reset();
			this.wiperPhase = 1;
			this.wiperElapsed = saturated;
		}
		this.weather = weather;
		const night = weather === "night";
		this.sky.show(looks[weather], this.clearness);
		this.lighting.active = night;
		lightWindows(night);
		wetness.value = this.raining ? 1 : 0;
		this.clearLayer();
		this.glass.visible = false;
		this.sides.visible = false;
		this.drops.visible = this.raining;
	}

	private clearLayer() {
		this.windshieldCamera?.layers.disable(layers.glass);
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
		if (!this.raining) return;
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
		if (!camera.layers.isEnabled(layers.glass)) {
			camera.layers.enable(layers.glass);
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
