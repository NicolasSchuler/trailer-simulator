import * as T from "three";
import { cabin } from "./cabin.ts";
import { ChallengeScene } from "./challenge-scene.ts";
import { type Course, type Route, straightCones } from "./course.ts";
import { roadFurniture } from "./drive.ts";
import { Guides } from "./guides.ts";
import {
	DriverHead,
	type EyePose,
	eyePose,
	forwardFieldOfView,
	projectGrip,
	restoreEyePose,
	suspend,
} from "./head.ts";
import { dark, illuminate } from "./lights.ts";
import { parkedCars, type Traffic } from "./parking.ts";
import type { Setup } from "./preferences.ts";
import type { Dimensions } from "./rig.ts";
import {
	axle,
	ball,
	carTyreRadius,
	offset,
	steeringRatio,
	trailerTyreRadius,
} from "./rig.ts";
import { cone, environment } from "./scenery.ts";
import type { Session } from "./session.ts";
import { group, retireModel, vec } from "./shapes.ts";
import { observer } from "./spotter.ts";
import type { Actor } from "./traffic.ts";
import { roadUserModels } from "./traffic-models.ts";
import { parkingModel, vehicles } from "./vehicles.ts";
import { aimMirror, defaultViewSetup, towingMirrors } from "./view-setup.ts";
import { Conditions, dropShader, type Weather } from "./weather.ts";
import { yard } from "./yard.ts";

export interface View {
	setup?: Setup;
	eyePose?: EyePose;
	yaw: number;
	pitch: number;
	focus: number;
	outside: boolean;
	walk: boolean;
	lean: boolean;
	zoom: number;
	overhead?: boolean;
	weather?: Weather;
	wiperPhase?: number;
	wiperElapsed?: number;
	previousStroke?: number;
	rainTime?: number;
	actors?: readonly Actor[];
}
function mirror(side: number) {
	const tex = new T.WebGLRenderTarget(768, 392, { samples: 2 });
	const camera = new T.PerspectiveCamera(29, 768 / 392, 0.05, 340);
	// Mirror the rear camera horizontally once. Each lens has its own projection.
	const surface = new T.Mesh(
		new T.PlaneGeometry(1, 1),
		new T.ShaderMaterial({
			uniforms: {
				lens: { value: tex.texture },
				side: { value: side },
				curvature: { value: 0 },
				raining: { value: false },
				time: { value: 0 },
				night: { value: false },
			},
			transparent: true,
			depthTest: false,
			depthWrite: false,
			vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
			fragmentShader: `varying vec2 v;
      uniform sampler2D lens;uniform float side,curvature;
      uniform float time;
      uniform bool raining,night;
      ${dropShader}
      void main(){
        vec2 p=(v-.5)*vec2(1.95,1.);
        float u=p.x*side;
        p.y-=.028*u;
        p.y*=1.+.054*u*u+.035*u;
        float r=.185+.095*u+.04*p.y;
        vec2 q=abs(p)-vec2(.938,.467)+r;
        float d=min(max(q.x,q.y),0.)+length(max(q,0.))-r;
        if(d>0.)discard;
        // The wider rear camera supplies extra rays. Convex glass
        // compresses off-axis rays more than those near the centre.
        vec2 ray=(v-.5)*vec2(-1.,1.);
        vec2 aspect=ray*vec2(1.95,1.);
        float radius2=dot(aspect,aspect)/1.200625;
        float spread=1.+curvature*(.10+.28*radius2);
        vec2 t=.5+ray*(spread/(1.+.38*curvature));
        vec4 drops=vec4(0.);
        if(raining) {
            vec2 pane=(v+vec2(side*.2,.2))*vec2(1.95,1.);
            drops=droplets(pane*12.,time)+.62*droplets(pane*31.,time);
            t+=drops.xy*vec2(-.008,.016);
        }
        vec3 col=texture2D(lens,t).rgb*vec3(.943,.99,1.);
        col+=vec3(.036,.054,.072)*smoothstep(.59,1.,v.y)*(night?.12:1.);
        col=col*(1.-.31*drops.w)+vec3(.56,.64,.71)*drops.z;
        col*=.99-.13*dot(p,p);
        if(d>-.052)col=vec3(.006,.009,.013);
        if(d>-.038)col=vec3(.019,.024,.031)*(.45+v.y);
        if(d>-.016)col=mix(vec3(.006,.009,.013),vec3(.135,.16,.19),v.y*v.y);
        if(d>-.007)col=vec3(.004,.006,.008);
        gl_FragColor=vec4(col,1.-smoothstep(-.006,0.,d));
        #include <colorspace_fragment>
      }`,
		}),
	);
	return { tex, camera, surface, side };
}
export class Renderer {
	canvas: T.WebGLRenderer;
	world = new T.Scene();
	camera = new T.PerspectiveCamera(61, 1, 0.038, 340);
	lights = dark();
	spotter = observer(this.world);
	requested = true;
	conditions: Conditions;
	parking = group(this.world);
	parkingBase?: ReturnType<typeof parkingModel>;
	obstacles = parkedCars("corner", "clear");
	guides = new Guides();
	showLines = false;
	roadSigns = group(this.world);
	training = group(this.world);
	sport = false;
	handsVisible = true;
	motionEnabled = true;
	viewSetup = { ...defaultViewSetup };
	private extensions = towingMirrors();
	private roadUsers = roadUserModels(this.world);
	private hadActors = false;
	private driver = new DriverHead();
	private challengeScene: ChallengeScene;
	private town: T.Group;
	get settling() {
		return this.driver.settling;
	}
	eyePose() {
		return eyePose(this.head);
	}
	wheelPoint(clientX: number, clientY: number) {
		const shaft = this.interior.wheel.parent;
		const rect = this.canvas.domElement.getBoundingClientRect();
		if (!shaft || !rect.width || !rect.height) return null;
		return projectGrip(
			this.head,
			shaft,
			this.sport,
			new T.Vector2(
				(2 * (clientX - rect.left)) / rect.width - 1,
				1 - (2 * (clientY - rect.top)) / rect.height,
			),
		);
	}
	touring = cabin(false);
	sports?: ReturnType<typeof cabin>;
	get interior() {
		if (!this.sport) return this.touring;
		this.sports ??= cabin(true);
		return this.sports;
	}
	style(on: boolean) {
		this.sport = on;
		this.cars.paint.color.set(on ? "#96221e" : "#354c60");
	}
	head = new T.PerspectiveCamera(61, 1, 0.021, 8);
	optics = new T.Scene();
	screen = new T.OrthographicCamera(0, 1, 1, 0, 0, 2);
	mirrors = [mirror(-1), mirror(1)];
	cars: ReturnType<typeof vehicles>;
	d: Dimensions;
	route: Route;
	course: Course;
	markers = group(this.world);
	private probe: T.WebGLCubeRenderTarget;
	private reflection: T.CubeCamera;
	private contextLost = false;
	private onContextLost: (e: Event) => void;
	private onContextRestored: () => void;
	width = 1;
	height = 1;
	constructor(canvas: HTMLCanvasElement, d: Dimensions, r: Route, c: Course) {
		this.canvas = new T.WebGLRenderer({
			canvas,
			antialias: true,
			powerPreference: "high-performance",
		});
		this.canvas.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
		this.canvas.autoClear = false;
		this.canvas.shadowMap.enabled = true;
		this.canvas.shadowMap.type = T.PCFShadowMap;
		this.canvas.shadowMap.autoUpdate = false;
		this.canvas.shadowMap.needsUpdate = true;
		this.screen.position.z = 1;
		this.town = environment(this.world);
		this.challengeScene = new ChallengeScene(this.world);
		// Environment probe for clear-coat, glass and brushed metal highlights.
		this.probe = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType });
		this.reflection = new T.CubeCamera(0.1, 340, this.probe);
		this.reflection.position.set(2, 1.36, -12);
		this.spotter.visible = false;
		this.reflection.update(this.canvas, this.world);
		this.world.environment = this.probe.texture;
		this.world.environmentIntensity = 0.53;
		this.onContextLost = (e: Event) => {
			e.preventDefault();
			this.contextLost = true;
		};
		this.onContextRestored = () => {
			this.contextLost = false;
			const spotterVisible = this.spotter.visible;
			this.spotter.visible = false;
			this.reflection.update(this.canvas, this.world);
			this.spotter.visible = spotterVisible;
			this.canvas.shadowMap.needsUpdate = true;
		};
		canvas.addEventListener("webglcontextlost", this.onContextLost);
		canvas.addEventListener("webglcontextrestored", this.onContextRestored);
		this.conditions = new Conditions(this.world, canvas);
		this.world.add(this.guides.group);
		roadFurniture(this.roadSigns);
		for (const m of this.mirrors) this.optics.add(m.surface);
		this.d = d;
		this.route = r;
		this.course = c;
		this.cars = vehicles(this.world, d);
		this.mountAccessories(d);
		this.placeMarkers();
		this.resize();
	}
	private mountAccessories(d: Dimensions) {
		this.conditions.mountWindshield(this.cars.bonnet, d.wheelbase);
		this.cars.carBody.add(this.extensions);
		this.extensions.position.z = -d.wheelbase;
		this.canvas.shadowMap.needsUpdate = true;
	}
	resize() {
		const w = this.canvas.domElement.clientWidth,
			h = this.canvas.domElement.clientHeight;
		if (w <= 0 || h <= 0) return;
		this.width = w;
		this.height = h;
		this.canvas.setSize(w, h, false);
		this.updateProjection();
	}
	dispose() {
		const dom = this.canvas.domElement;
		dom.removeEventListener("webglcontextlost", this.onContextLost);
		dom.removeEventListener("webglcontextrestored", this.onContextRestored);
		this.probe.dispose();
		for (const m of this.mirrors) {
			m.tex.dispose();
			m.surface.geometry.dispose();
			(m.surface.material as T.Material).dispose();
		}
		this.canvas.dispose();
	}
	private updateProjection() {
		const aspect = this.width / Math.max(1, this.height);
		const fov = forwardFieldOfView(aspect, this.viewSetup.fov);
		for (const camera of [this.camera, this.head]) {
			if (camera.aspect === aspect && camera.fov === fov) continue;
			camera.aspect = aspect;
			camera.fov = fov;
			camera.updateProjectionMatrix();
		}
	}
	park(traffic: Traffic) {
		this.obstacles = parkedCars(this.course, traffic);
		for (const child of this.parking.children) child.visible = false;
		this.obstacles.forEach((p, i) => {
			if (!this.parking.children[i]) {
				this.parkingBase ??= parkingModel();
				const base = this.parkingBase;
				const car = base.parked.clone();
				const paint = base.paint.clone();
				paint.color.set(["#b2bcc0", "#942e29", "#283640", "#f2f1e7"][i % 4]);
				car.traverse((o) => {
					if (o instanceof T.Mesh && o.material === base.paint)
						o.material = paint;
				});
				this.parking.add(car);
			}
			const c = this.parking.children[i];
			c.position.set(p.x, 0, p.z);
			c.rotation.y = -p.yaw;
			c.visible = true;
		});
		this.canvas.shadowMap.needsUpdate = true;
	}
	placeMarkers() {
		this.training.visible =
			this.course === "point" || this.course === "recover";
		if (this.training.visible && this.training.children.length === 0)
			yard(this.training);
		this.roadSigns.visible = this.course === "drive";
		this.markers.clear();
		const end = this.route.target;
		if (this.course === "straight") {
			for (const { x, z } of straightCones(end)) cone(this.markers, x, z);
		}
		if (this.course === "corner" || this.course === "forward") {
			for (const x of [-10.4, -13.1, -15.8, -18.5]) {
				cone(
					this.markers,
					x,
					this.course === "corner" ? 4.98 : -4.98,
				).position.y = 0.119;
			}
		}
		this.markers.traverse((o) => {
			o.castShadow = false;
		});
	}
	vehicle(d: Dimensions) {
		const old = this.d;
		this.d = d;
		if (
			old === d ||
			(
				[
					"wheelbase",
					"overhang",
					"drawbar",
					"width",
					"height",
					"trailerType",
					"braked",
				] as const
			).every((k) => old[k] === d[k])
		)
			return;
		const removed = [this.cars.tractor, this.cars.boxTrailer, this.cars.bonnet];
		for (const root of removed) root.removeFromParent();
		this.cars = vehicles(this.world, d);
		this.mountAccessories(d);
		retireModel(this.world, removed);
		this.style(this.sport);
	}
	configure(d: Dimensions, r: Route, c: Course) {
		this.driver.reset();
		this.vehicle(d);
		this.route = r;
		this.course = c;
		this.placeMarkers();
	}
	draw(state: Session, view: View) {
		if (this.contextLost) return;
		const p = state.pose,
			renderer = this.canvas;
		this.updateProjection();
		if (this.challengeScene.update(state.challenge, !!view.overhead))
			renderer.shadowMap.needsUpdate = true;
		this.markers.visible = !state.challenge;
		this.town.visible = !state.challenge;
		this.training.visible =
			!state.challenge &&
			(this.course === "point" || this.course === "recover");
		this.roadSigns.visible = !state.challenge && this.course === "drive";
		if (
			this.conditions.location(
				state.challenge ? 170 : state.inYard ? 80 : 0,
				state.dynamics.grade,
				state.challenge
					? this.challengeScene.buildings
					: state.inYard
						? this.training
						: this.town,
			)
		)
			renderer.shadowMap.needsUpdate = true;
		// All lenses share one actor state. A seek or restart can remove
		// every actor at once, so clear the previous shadow map once too.
		const actors = view.actors ?? [];
		if (actors.length || this.hadActors) {
			this.roadUsers(actors);
			this.canvas.shadowMap.needsUpdate = true;
			this.hadActors = actors.length > 0;
		}
		const a = state.attached ? axle(p, this.d) : this.route.target;
		const { tractor, boxTrailer, carBody, trailerBody, bonnet } = this.cars;
		tractor.position.set(p.x, 0, p.z);
		tractor.rotation.y = -p.yaw;
		boxTrailer.position.set(a.x, 0, a.z);
		boxTrailer.rotation.y = -a.yaw;
		tractor.visible = true;
		const dynamics = state.dynamics;
		const external = view.outside || view.walk || view.lean || view.overhead;
		const move =
			this.motionEnabled || view.walk || view.outside || view.overhead;
		if (this.extensions.visible !== this.viewSetup.extended) {
			this.extensions.visible = this.viewSetup.extended;
			this.canvas.shadowMap.needsUpdate = true;
		}
		suspend(
			carBody,
			this.d.overhang,
			move ? dynamics.heave : 0,
			move ? dynamics.pitch : 0,
			move ? dynamics.roll : 0,
		);
		suspend(
			trailerBody,
			-this.d.drawbar,
			move ? dynamics.trailerHeave : 0,
			move ? dynamics.trailerPitch : 0,
			move ? dynamics.trailerRoll : 0,
		);
		// Share this transform across the bonnet, driver's eyes and side lenses.
		bonnet.position
			.copy(carBody.position)
			.applyQuaternion(tractor.quaternion)
			.add(tractor.position);
		bonnet.quaternion.multiplyQuaternions(
			tractor.quaternion,
			carBody.quaternion,
		);
		const camera = this.camera;
		const now = performance.now() / 1000;
		const turnRate = (state.speed * Math.tan(state.steer)) / this.d.wheelbase;
		if (view.eyePose) restoreEyePose(this.head, view.eyePose);
		else
			this.driver.place(
				this.head,
				now,
				view.yaw,
				view.pitch,
				state.speed,
				turnRate,
				dynamics.longitudinal,
				dynamics.lateral,
				this.motionEnabled,
				this.viewSetup.seatHeight,
				this.viewSetup.seatForward,
			);
		this.cars.wheels.forEach((wheel, i) => {
			// A tandem axle shares each side's effective rolling distance.
			wheel.rotation.x = -state.wheels.trailer[i % 2] / trailerTyreRadius;
		});
		this.cars.wheelsCar.forEach((wheel, i) => {
			wheel.rotation.order = "YXZ";
			wheel.rotation.x = -state.wheels.car[i] / carTyreRadius;
			const k = Math.tan(state.steer) / this.d.wheelbase;
			wheel.rotation.y =
				i % 2
					? -Math.atan((this.d.wheelbase * k) / (1 - wheel.position.x * k))
					: 0;
		});
		this.spotter.visible =
			this.course === "corner" && this.requested && !state.challenge;
		this.spotter.rotation.y = Math.atan2(
			p.x - this.spotter.position.x,
			p.z - this.spotter.position.z,
		);
		const done = state.procedure.done;
		const coupling = this.course === "couple";
		const plugged = coupling
			? done.has("Connect electrics")
			: !done.has("Disconnect electrics");
		const cable = coupling
			? done.has("Attach breakaway cable")
			: !done.has("Detach breakaway cable");
		const raised = coupling
			? done.has("Raise and secure jockey wheel")
			: !done.has("Lower jockey wheel");
		const joined = state.attached && !done.has("Raise drawbar");
		this.cars.hitch(
			raised,
			joined,
			plugged,
			cable,
			!state.attached || done.has("Open coupling"),
		);
		const l = this.lights;
		illuminate(this.cars.carLamps, l, true, true);
		illuminate(this.cars.trailerLamps, l, plugged, false);
		this.conditions.lighting.update(l, bonnet, boxTrailer, this.d, plugged);
		this.guides.group.visible = this.showLines;
		if (this.showLines) this.guides.update(state);
		this.canvas.shadowMap.needsUpdate =
			this.canvas.shadowMap.needsUpdate ||
			external ||
			state.speed !== 0 ||
			dynamics.active ||
			this.settling;
		if (view.overhead) {
			// North stays up through a turn. Frame both axles and their
			// overhangs, leaving room around the wheels for clearance checks.
			const extent = Math.max(
				9,
				Math.hypot(p.x - a.x, p.z - a.z) * 0.5 + this.d.wheelbase + 2.2,
			);
			const distance =
				extent /
				(Math.tan((camera.fov * Math.PI) / 360) * Math.min(camera.aspect, 1));
			camera.position.set((p.x + a.x) / 2, 3.2 + distance, (p.z + a.z) / 2);
			camera.rotation.set(-Math.PI / 2, 0, 0);
		} else if (view.walk) {
			const pin = ball(p, this.d);
			const r = view.zoom * Math.cos(view.pitch);
			const eye = offset(
				{ ...pin, yaw: p.yaw },
				r * Math.sin(view.yaw),
				r * Math.cos(view.yaw),
			);
			camera.position.set(eye.x, 1 + view.zoom * Math.sin(view.pitch), eye.z);
			camera.lookAt(pin.x, 0.9, pin.z);
		} else if (view.lean) {
			camera.position.set(
				-1.194,
				1.41 + this.viewSetup.seatHeight,
				1.656 - this.d.wheelbase - this.viewSetup.seatForward,
			);
			const aim = offset({ x: 0, z: 0, yaw: view.yaw }, -2.55, 4.72);
			camera.lookAt(
				aim.x,
				0.36 + view.pitch * 5,
				aim.z + 2.73 - this.d.wheelbase,
			);
			camera.position.applyQuaternion(bonnet.quaternion).add(bonnet.position);
			camera.quaternion.premultiply(bonnet.quaternion);
		} else if (view.outside) {
			const pin = ball(p, this.d);
			const eye = offset(p, -2.14, this.d.overhang + 1.12);
			camera.position.set(eye.x, 1.55, eye.z);
			camera.lookAt(vec(pin.x, 0.42, pin.z));
		} else {
			const cab = this.interior;
			cab.lighting(this.conditions.lighting.active, l.beam);
			camera.position
				.set(-0.39, this.sport ? 1.19 : 1.255, 1.39 - this.d.wheelbase)
				.add(this.head.position)
				.applyQuaternion(bonnet.quaternion)
				.add(bonnet.position);
			camera.quaternion.multiplyQuaternions(
				bonnet.quaternion,
				this.head.quaternion,
			);
			cab.wheel.rotation.z = -state.steer * steeringRatio;
			cab.hands.update(this.handsVisible, this.viewSetup.handOverHand);
			cab.footwell(
				dynamics.transmission === "manual",
				dynamics.clutch,
				l.brake,
				dynamics.gear ? dynamics.throttle : dynamics.load,
			);
			cab.display(
				state.speed,
				state.gear,
				state.assessed || !state.attached ? null : state.bend,
			);
			cab.gauges(
				state.speed,
				state.gear,
				dynamics.rpm,
				l.signal,
				l.beam,
				l.fog,
				dynamics.parkingBrake,
			);
			this.conditions.tick(
				camera,
				view.rainTime ?? now,
				true,
				view.wiperPhase,
				view.wiperElapsed,
				view.previousStroke,
			);
			for (const { camera: rear, tex, side, surface } of this.mirrors) {
				aimMirror(
					rear,
					side,
					this.viewSetup,
					bonnet,
					this.d.wheelbase,
					this.sport,
				);
				surface.material.uniforms.curvature.value = this.viewSetup.curvature;
				surface.material.uniforms.time.value = this.conditions.rainTime;
				surface.material.uniforms.raining.value = this.conditions.raining;
				surface.material.uniforms.night.value = this.conditions.lighting.active;
				renderer.setRenderTarget(tex);
				renderer.clear();
				renderer.render(this.world, rear);
				const focused = view.focus === side;
				const base = Math.min(
					this.width * (this.width <= 700 ? 0.36 : 0.252),
					this.height * 0.515,
				);
				const w = focused
					? Math.min(
							this.width * (this.width < 700 ? 0.84 : 0.52),
							this.height * 1.07,
						)
					: base;
				const h = w / 1.95;
				const x = focused
					? this.width * 0.5
					: this.width * 0.5 + side * (this.width * 0.5 - w * 0.53);
				const y = this.height * (focused ? 0.557 : 0.575);
				surface.scale.set(w / this.width, h / this.height, 1);
				surface.position.set(x / this.width, y / this.height, 0);
				surface.renderOrder = focused ? 2 : 1;
			}
			tractor.visible = false;
		}
		if (external)
			this.conditions.tick(
				camera,
				view.rainTime ?? now,
				false,
				view.wiperPhase,
				view.wiperElapsed,
				view.previousStroke,
			);
		renderer.setRenderTarget(null);
		renderer.clear();
		renderer.render(this.world, camera);
		if (external) return;
		renderer.clearDepth();
		renderer.render(this.interior.scene, this.head);
		renderer.render(this.optics, this.screen);
	}
}
