import * as T from "three";
import { bake, castAsOne } from "./bake.ts";
import { cabin } from "./cabin.ts";
import { type PaintName, paints } from "./cars.ts";
import { ChallengeScene } from "./challenge-scene.ts";
import type { Course, Route } from "./course.ts";
import { roadFurniture } from "./drive.ts";
import { deadLamps, type FaultName } from "./faults.ts";
import { clearing } from "./foliage.ts";
import { groundUnder, level } from "./ground.ts";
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
import { switchLamps } from "./illumination.ts";
import { landscape } from "./landscape.ts";
import { dark } from "./lights.ts";
import { Mirrors, setLens } from "./mirrors.ts";
import { parkedCars, straightCones, type Traffic } from "./parking.ts";
import type { Setup } from "./preferences.ts";
import { Governor, ladder, levels, type Quality } from "./quality.ts";
import type { Dimensions, Pose } from "./rig.ts";
import { carOf, steeringRatio, trailerTyreRadius } from "./rig.ts";
import { cone, town } from "./scenery.ts";
import type { Session } from "./session.ts";
import { group, layers, retireModel } from "./shapes.ts";
import { observer } from "./spotter.ts";
import type { Actor } from "./traffic.ts";
import { roadUserModels } from "./traffic-models.ts";
import { parkingModel, vehicles } from "./vehicles.ts";
import { defaultViewSetup, eyePoint, towingMirrors } from "./view-setup.ts";
import {
	aroundCoupling,
	fromAbove,
	fromSeat,
	fromWindow,
	leastDistance,
} from "./viewpoints.ts";
import { Conditions, type Weather } from "./weather.ts";
import {
	type Area,
	blockOf,
	freeAreas,
	lensFor,
	type Mark,
	mountLens,
	type Ring,
	ringAround,
	type Subject,
	spotOf,
	standBy,
} from "./work-view.ts";
import { yard } from "./yard-scene.ts";

export interface View {
	setup?: Setup;
	eyePose?: EyePose;
	yaw: number;
	pitch: number;
	focus: number;
	walk: boolean; // the learner stands outside
	lean: boolean;
	zoom: number;
	overhead?: boolean;
	weather?: Weather;
	wiperPhase?: number;
	wiperElapsed?: number;
	previousStroke?: number;
	rainTime?: number;
	actors?: readonly Actor[];
	// Work outside the car: what is wrong with the rig, what the learner looks
	// at, the parts that rings point at, and those with their names beside them.
	faults?: readonly FaultName[];
	subject?: Subject;
	marks?: readonly Mark[];
	names?: readonly Mark[];
}

// A scene that is only built when the first drive on the open road begins.
interface RoadScene {
	group: T.Object3D;
	// Called for every frame after the camera has found its place.
	update(session: Session, camera: T.PerspectiveCamera, seconds: number): void;
	dispose(): void;
}

// Each place is drawn on its own. The others stay hidden and cost nothing.
type PlaceName = "town" | "yard" | "challenge" | "road";
interface Place {
	// How far the driver and the mirrors see, in metres.
	far: number;
	mirrors: number;
	// Air clearer than in town, as a factor.
	clearness: number;
}
const places: Record<PlaceName, Place> = {
	town: { far: 1800, mirrors: 260, clearness: 1 },
	yard: { far: 1800, mirrors: 260, clearness: 1 },
	challenge: { far: 1800, mirrors: 260, clearness: 1 },
	road: { far: 4800, mirrors: 900, clearness: 1 },
};
// The cabin is drawn first and claims the front of the depth buffer. Whatever
// it hides of the world is then rejected before it costs anything.
const cabinDepth = 0.05;

// How a rig with a fault looks: how far the wheel sinks on a flat tyre and how
// much the trailer leans on it, and how far a mirror points up.
const flat = { sunk: 0.08, lean: 0.045 };
const skyward = 27; // degrees

// The instruments are painted anew while driving.
function paintedScreens(scene: T.Object3D) {
	const screens = new Set<T.Texture>();
	scene.traverse((o) => {
		if (!(o instanceof T.Mesh)) return;
		for (const { map } of [o.material].flat())
			if (map instanceof T.CanvasTexture) screens.add(map);
	});
	return screens;
}

export class Renderer {
	canvas: T.WebGLRenderer;
	world = new T.Scene();
	camera = new T.PerspectiveCamera(61, 1, 0.1, 1800);
	conditions: Conditions;
	lights = dark();
	requested = true;
	leastDistance = 0; // where the car or the trailer keeps the eye away
	showLines = false;
	handsVisible = true;
	motionEnabled = true;
	viewSetup = { ...defaultViewSetup };
	// Builds the open road when it is needed for the first time.
	openRoad?: () => RoadScene;
	// The panel over the picture while the learner works outside the car, and
	// what draws the ring around a part. Both belong to the page.
	panel: () => Area | undefined = () => undefined;
	showMarks: (rings: Ring[], names: Ring[]) => void = () => {};
	onRestored?: () => void;

	private d: Dimensions;
	private route: Route;
	private course: Course;
	private sport = false;
	private seated = true;
	private paint: PaintName = "graphite";

	private landscape: T.Object3D;
	private town: T.Group;
	private training = group(this.world);
	private challengeScene: ChallengeScene;
	private road?: RoadScene;
	private roadSigns = group(this.world);
	private markers = group(this.world);
	private guides = new Guides();
	private spotter = observer(this.world);
	private parking = group(this.world);
	private parkingBase?: ReturnType<typeof parkingModel>;
	private roadUsers = roadUserModels(this.world);
	private hadActors = false;
	private placeName?: PlaceName;

	private cars: ReturnType<typeof vehicles>;
	private extensions = towingMirrors();
	private driver = new DriverHead();
	private head = new T.PerspectiveCamera(61, 1, 0.021, 8);
	private touring = cabin(false);
	private sports?: ReturnType<typeof cabin>;
	private screens = new Map<T.Object3D, Set<T.Texture>>();

	private mirrors = new Mirrors();

	private casters: number[] = [];
	private warmed = new Set<string>();
	private contextLost = false;
	width = 1; // of the canvas in CSS pixels
	height = 1;
	private sized = false;
	private lastDraw = 0;

	private wanted: Quality = "auto";
	private dpr = window.devicePixelRatio;
	private steps = ladder(this.dpr);
	private governor = new Governor(this.steps.length);
	private tuned = "";
	private timing = false;
	private rhythm = 1000 / 60;

	constructor(canvas: HTMLCanvasElement, d: Dimensions, r: Route, c: Course) {
		this.canvas = new T.WebGLRenderer({
			canvas,
			antialias: true,
			powerPreference: "high-performance",
		});
		this.canvas.autoClear = false;
		this.canvas.info.autoReset = false;
		this.canvas.toneMapping = T.CustomToneMapping;
		this.canvas.shadowMap.enabled = true;
		this.canvas.shadowMap.type = T.PCFShadowMap;
		this.canvas.shadowMap.autoUpdate = false;
		this.canvas.shadowMap.needsUpdate = true;
		this.landscape = landscape(this.world);
		this.town = town(this.world);
		this.challengeScene = new ChallengeScene(this.world);
		canvas.addEventListener("webglcontextlost", this.onContextLost);
		canvas.addEventListener("webglcontextrestored", this.onContextRestored);
		this.conditions = new Conditions(this.world);
		this.world.add(this.guides.group);
		bake(this.spotter);
		roadFurniture(this.roadSigns);
		bake(this.roadSigns);
		this.camera.layers.enable(layers.crowns);
		this.d = d;
		this.route = r;
		this.course = c;
		this.cars = vehicles(this.world, d);
		this.mountAccessories(d);
		this.style(this.sport, this.paint);
		this.placeMarkers();
		this.resize();
		this.applySize();
	}

	// ------------------------------------------------------------- Settings ---

	get quality() {
		return this.wanted;
	}
	set quality(value: Quality) {
		this.wanted = value;
	}
	// The setting in use, and what the last picture cost.
	get stats() {
		const { calls, triangles } = this.canvas.info.render;
		return {
			fps: Math.round(1000 / this.rhythm),
			scale: this.canvas.getPixelRatio(),
			quality: this.step().level,
			calls,
			triangles,
		};
	}
	private step() {
		if (this.wanted === "auto") return this.steps[this.governor.step];
		const { scale } = levels[this.wanted];
		return {
			level: this.wanted,
			scale: Math.min(scale, window.devicePixelRatio),
		};
	}
	// Changing the size of the canvas clears it, so only do this right before
	// the next picture.
	private tune() {
		const dpr = window.devicePixelRatio;
		if (dpr !== this.dpr) {
			this.dpr = dpr;
			this.steps = ladder(dpr);
			this.governor = new Governor(
				this.steps.length,
				Math.min(this.governor.step, this.steps.length - 1),
			);
			this.tuned = "";
		}
		const { level: name, scale } = this.step();
		const key = `${name} ${scale}`;
		if (key === this.tuned) return;
		this.tuned = key;
		const settings = levels[name];
		if (this.canvas.getPixelRatio() !== scale) this.canvas.setPixelRatio(scale);
		this.conditions.sky.resizeShadows(settings.shadows);
		this.canvas.shadowMap.needsUpdate = true;
		if (settings.detail) this.camera.layers.enable(layers.detail);
		else this.camera.layers.disable(layers.detail);
		this.camera.userData.detail = settings.plants;
		const { mirror, samples, plants } = settings;
		this.mirrors.prepare(mirror, samples, plants * 0.4);
	}
	// The time until the browser is ready for the next picture shows how long
	// this one took. That also works when nothing moves in between.
	private measure() {
		if (this.timing) return;
		const start = Number(document.timeline.currentTime);
		this.timing = true;
		requestAnimationFrame((now) => {
			this.timing = false;
			const ms = now - start;
			if (document.hidden || !(ms > 0) || ms > 250) return;
			this.rhythm += (ms - this.rhythm) * 0.08;
			if (this.wanted === "auto") this.governor.frame(ms);
		});
	}

	resize() {
		const w = this.canvas.domElement.clientWidth,
			h = this.canvas.domElement.clientHeight;
		if (w <= 0 || h <= 0) return;
		if (w === this.width && h === this.height) return;
		this.width = w;
		this.height = h;
		this.sized = false;
	}
	private applySize() {
		if (this.sized) return;
		this.canvas.setSize(this.width, this.height, false);
		this.sized = true;
		this.updateProjection();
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
	private onContextLost = (e: Event) => {
		e.preventDefault();
		this.contextLost = true;
	};
	private onContextRestored = () => {
		this.contextLost = false;
		this.warmed.clear();
		this.conditions.sky.forget();
		this.mirrors.forget();
		this.canvas.shadowMap.needsUpdate = true;
		this.onRestored?.();
	};
	dispose() {
		const dom = this.canvas.domElement;
		dom.removeEventListener("webglcontextlost", this.onContextLost);
		dom.removeEventListener("webglcontextrestored", this.onContextRestored);
		this.road?.dispose();
		this.conditions.sky.dispose();
		this.mirrors.dispose();
		this.canvas.dispose();
	}

	// --------------------------------------------------------------- Driver ---

	// Another picture is due while the head or the hands settle, and until both
	// mirrors show where the car has stopped.
	get settling() {
		return (
			this.driver.settling ||
			(this.seated && (this.mirrors.lagging || this.interior.hands.settling))
		);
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
	private get interior() {
		if (!this.sport) return this.touring;
		this.sports ??= cabin(true);
		return this.sports;
	}

	// ------------------------------------------------------------- Vehicles ---

	style(sport: boolean, paint: PaintName) {
		this.sport = sport;
		this.paint = paint;
		this.cars.paint.color.set(paints[paint].color);
		this.conditions.mountWindshield(
			this.cars.bonnet,
			eyePoint(carOf(this.d), sport),
			this.d.wheelbase,
		);
	}
	vehicle(d: Dimensions) {
		const old = this.d;
		this.d = d;
		if (
			old === d ||
			(
				[
					"car",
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
		this.style(this.sport, this.paint);
		retireModel(this.world, removed);
	}
	private mountAccessories(d: Dimensions) {
		const { tractor, bonnet, boxTrailer } = this.cars;
		for (const root of [tractor, bonnet, boxTrailer]) castAsOne(root);
		this.cars.carBody.add(this.extensions.root);
		this.extensions.root.position.z = -d.wheelbase;
		this.extensions.fit(carOf(d));
		this.canvas.shadowMap.needsUpdate = true;
	}
	configure(d: Dimensions, r: Route, c: Course) {
		this.driver.reset();
		this.vehicle(d);
		this.route = r;
		this.course = c;
		this.placeMarkers();
	}

	// ----------------------------------------------------- Things in the way ---

	park(traffic: Traffic) {
		const obstacles = parkedCars(this.course, traffic);
		for (const child of this.parking.children) child.visible = false;
		obstacles.forEach((p, i) => {
			if (!this.parking.children[i]) {
				if (!this.parkingBase) {
					this.parkingBase = parkingModel();
					castAsOne(this.parkingBase.parked);
				}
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
			this.stand(c, p);
			c.visible = true;
		});
		this.canvas.shadowMap.needsUpdate = true;
	}
	private placeMarkers() {
		retireModel(this.world, this.markers.removeFromParent().children.splice(0));
		this.world.add(this.markers);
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
		bake(this.markers);
		this.canvas.shadowMap.needsUpdate = true;
	}

	// ---------------------------------------------------------------- Frame ---

	// A picture that may stay on the screen for a while needs both mirrors.
	draw(state: Session, view: View, still = false) {
		if (this.contextLost) return;
		const now = performance.now() / 1000;
		const elapsed = Math.min(0.1, now - this.lastDraw);
		this.lastDraw = now;
		const outside = view.walk || view.lean || !!view.overhead;
		this.seated = !outside;
		if (still) this.mirrors.forget();
		this.applySize();
		this.tune();
		this.measure();
		this.canvas.info.reset();
		this.updateProjection();
		const place = this.enter(state, !!view.overhead);
		this.arrange(state, view, now, outside);
		this.aim(state, view, place, outside);
		if (place === "road") this.road?.update(state, this.camera, elapsed);
		this.conditions.tick(
			this.camera,
			view.rainTime ?? now,
			!outside,
			view.wiperPhase,
			view.wiperElapsed,
			view.previousStroke,
		);
		this.refreshShadows(state);
		this.conditions.sky.reflect(this.canvas);
		const { exposure, interior } = this.conditions.sky.look;
		this.canvas.toneMappingExposure = exposure;
		this.warm(place, outside);
		if (outside) this.render(this.world, this.camera, true);
		else {
			this.furnish(state, elapsed);
			this.reflect(view, places[place]);
			this.renderFromSeat(exposure, interior);
		}
	}
	// Shaders compile side by side when the browser knows them in advance. The
	// first picture, or the first one at night, would otherwise wait for one
	// after the other.
	private warm(place: PlaceName, outside: boolean) {
		const key = `${place} ${outside} ${this.conditions.lighting.active}`;
		if (this.warmed.has(key)) return;
		this.warmed.add(key);
		this.canvas.compile(this.world, this.camera);
		if (outside) return;
		this.canvas.compile(this.interior.scene, this.head);
		this.canvas.compile(this.mirrors.lenses, this.mirrors.screen);
	}
	private render(scene: T.Scene, camera: T.Camera, clear = false) {
		if (clear) this.canvas.clear();
		this.canvas.render(scene, camera);
	}
	private renderFromSeat(exposure: number, interior: number) {
		const { canvas } = this;
		const gl = canvas.getContext();
		gl.depthRange(0, cabinDepth);
		canvas.toneMappingExposure = interior;
		this.render(this.interior.scene, this.head, true);
		gl.depthRange(cabinDepth, 1);
		canvas.toneMappingExposure = exposure;
		this.cars.tractor.visible = false;
		this.render(this.world, this.camera);
		this.cars.tractor.visible = true;
		gl.depthRange(0, 1);
		this.render(this.mirrors.lenses, this.mirrors.screen);
	}

	// Show the place this drive belongs to, and nothing else.
	private enter(state: Session, overhead: boolean): PlaceName {
		const name: PlaceName = state.road
			? "road"
			: state.challenge
				? "challenge"
				: state.inYard
					? "yard"
					: "town";
		const { shadowMap } = this.canvas;
		if (name === "road" && !this.road && this.openRoad) {
			this.road = this.openRoad();
			this.world.add(this.road.group);
		}
		if (name === "yard" && !this.training.children.length) yard(this.training);
		if (this.challengeScene.update(state.challenge, overhead))
			shadowMap.needsUpdate = true;
		if (name !== this.placeName) {
			this.placeName = name;
			this.governor.forget();
			shadowMap.needsUpdate = true;
		}
		this.landscape.visible = name !== "road";
		this.landscape.position.x = { town: 0, yard: 80, challenge: 170, road: 0 }[
			name
		];
		this.town.visible = name === "town";
		this.training.visible = name === "yard";
		this.markers.visible = this.parking.visible = name === "town";
		this.roadSigns.visible = name === "town" && this.course === "drive";
		if (this.road) this.road.group.visible = name === "road";
		const area = {
			town: this.town,
			yard: this.training,
			challenge: this.challengeScene.buildings,
			road: this.road?.group,
		}[name];
		// The hills of the open road are real. Elsewhere the street stays level
		// and upright things lean instead.
		const grade = state.road ? 0 : state.dynamics.grade;
		if (this.conditions.enter(area, grade, places[name].clearness))
			shadowMap.needsUpdate = true;
		return name;
	}

	// Everything that stands on the ground gets its position here.
	private stand(object: T.Object3D, pose: Pose, ground = level) {
		object.position.set(pose.x, ground.y, pose.z);
		object.rotation.set(ground.pitch, -pose.yaw, ground.roll, "YXZ");
	}
	private arrange(state: Session, view: View, now: number, outside: boolean) {
		this.arrangeRig(
			state,
			this.motionEnabled || (outside && !view.lean),
			view.faults ?? [],
		);
		const { dynamics } = state;
		if (view.eyePose) restoreEyePose(this.head, view.eyePose);
		else
			this.driver.place(
				this.head,
				now,
				view.yaw,
				view.pitch,
				state.speed,
				(state.speed * Math.tan(state.steer)) / this.d.wheelbase,
				dynamics.longitudinal,
				dynamics.lateral,
				this.motionEnabled,
				this.viewSetup.seatHeight,
				this.viewSetup.seatForward,
			);
		this.arrangeOthers(state, view);
		this.guides.group.visible = this.showLines;
		if (this.showLines) this.guides.update(state);
	}
	private arrangeRig(
		state: Session,
		move: boolean,
		faults: readonly FaultName[],
	) {
		const { tractor, boxTrailer, carBody, trailerBody, bonnet } = this.cars;
		const { dynamics } = state;
		const { road, pose, trailerPose } = state;
		const ground = road
			? groundUnder(pose, trailerPose, this.d, road.s)
			: { car: level, trailer: level };
		this.stand(tractor, pose, ground.car);
		this.stand(boxTrailer, trailerPose, ground.trailer);
		if (this.extensions.root.visible !== this.viewSetup.extended) {
			this.extensions.root.visible = this.viewSetup.extended;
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
			(move ? dynamics.trailerRoll : 0) +
				(faults.includes("tyre") ? flat.lean : 0),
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
		this.turnWheels(state);
		const [first] = this.cars.wheels;
		const soft = faults.includes("tyre");
		first.position.y = trailerTyreRadius - (soft ? flat.sunk : 0);
		first.scale.x = soft ? 1.2 : 1;
		this.couple(state, faults);
	}
	private turnWheels(state: Session) {
		this.cars.wheels.forEach((wheel, i) => {
			// A tandem axle shares each side's effective rolling distance.
			wheel.rotation.x = -state.wheels.trailer[i % 2] / trailerTyreRadius;
		});
		const k = Math.tan(state.steer) / this.d.wheelbase;
		this.cars.wheelsCar.forEach((wheel, i) => {
			wheel.rotation.order = "YXZ";
			wheel.rotation.x = -state.wheels.car[i] / carOf(this.d).tyreRadius;
			wheel.rotation.y =
				i % 2
					? -Math.atan((this.d.wheelbase * k) / (1 - wheel.position.x * k))
					: 0;
		});
	}
	private couple(state: Session, faults: readonly FaultName[]) {
		const { cars, lights, d } = this;
		const { done } = state.procedure;
		const coupling = this.course === "couple";
		// A part is ready for the road as soon as one task has made it so, or as
		// long as the other task has not undone it.
		const ready = (make: string, undo: string, fault?: FaultName) =>
			(coupling ? done.has(make) : !done.has(undo)) &&
			!(fault && faults.includes(fault));
		const secure = "Apply trailer brake and chocks";
		const plugged = ready("Connect electrics", "Disconnect electrics", "plug");
		cars.hitch({
			joined: state.attached && !done.has("Raise drawbar"),
			locked:
				state.attached &&
				!done.has("Open coupling") &&
				!faults.includes("lock"),
			raised: ready(
				"Raise and secure jockey wheel",
				"Lower jockey wheel",
				"jockey",
			),
			secured: ready(
				"Attach breakaway cable",
				"Detach breakaway cable",
				"cable",
			),
			plugged,
			braked: !ready("Release trailer parking brake", secure),
			chocked: !ready("Stow wheel chocks", secure),
		});
		const connected = state.attached && plugged;
		const dead = deadLamps(faults, lights);
		switchLamps(cars, lights, connected, dead);
		this.conditions.lighting.update(lights, cars, d, connected, dead);
	}
	private arrangeOthers(state: Session, view: View) {
		// All lenses share one actor state. A seek or restart can remove
		// every actor at once, so clear the previous shadow map once too.
		const actors = view.actors ?? [];
		if (actors.length || this.hadActors) {
			this.roadUsers(actors);
			this.canvas.shadowMap.needsUpdate = true;
			this.hadActors = actors.length > 0;
		}
		const spotterVisible =
			this.course === "corner" && this.requested && !state.challenge;
		if (this.spotter.visible !== spotterVisible) {
			this.spotter.visible = spotterVisible;
			this.canvas.shadowMap.needsUpdate = true;
		}
		this.spotter.rotation.y = Math.atan2(
			state.pose.x - this.spotter.position.x,
			state.pose.z - this.spotter.position.z,
		);
	}

	private aim(state: Session, view: View, place: PlaceName, outside: boolean) {
		const { camera, d } = this;
		const { tractor, boxTrailer, bonnet } = this.cars;
		const floor = tractor.position.y;
		camera.layers.enable(layers.crowns);
		clearing.value = this.leastDistance = 0;
		if (camera.view?.enabled) camera.clearViewOffset();
		let zoom = 1;
		if (view.overhead) {
			// The kerbs lie below the trees.
			camera.layers.disable(layers.crowns);
			fromAbove(camera, d, tractor.position, boxTrailer.position);
		} else if (view.walk && !view.subject) {
			const { pose, trailerPose } = state;
			this.leastDistance = leastDistance(d, pose, trailerPose, view);
			const distance = Math.max(view.zoom, this.leastDistance);
			aroundCoupling(camera, d, pose, floor, { ...view, zoom: distance });
			// Nothing green between the camera and the car or trailer.
			clearing.value = 0.8 * distance;
		} else if (view.walk) zoom = this.aimAtWork(state, view);
		else if (view.lean) fromWindow(camera, d, bonnet, this.viewSetup, view);
		else fromSeat(camera, d, bonnet, this.head, this.sport);
		const near = view.lean ? 0.05 : outside ? 0.2 : 0.3;
		setLens(camera, near, places[place].far, zoom);
		camera.updateMatrixWorld();
		const around = (marks: readonly Mark[] = []) =>
			(view.overhead ? [] : marks).flatMap((mark) => {
				const spot = spotOf(mark, this.cars, d);
				return (spot && ringAround(mark, spot, camera, this)) ?? [];
			});
		this.showMarks(around(view.marks), around(view.names));
	}
	// Stand in front of whatever the panel talks about, and keep it in the part
	// of the picture that the panel leaves free.
	private aimAtWork(state: Session, { subject = "hitch", ...view }: View) {
		const { camera, d } = this;
		const { pose, trailerPose } = state;
		const block = blockOf(subject, d, pose, trailerPose);
		const stand = view.walk
			? { azimuth: view.yaw, elevation: view.pitch, distance: view.zoom }
			: undefined;
		const floor = this.cars.tractor.position.y;
		clearing.value = 0.8 * standBy(camera, block, floor, stand);
		const areas = freeAreas(this, this.panel());
		return mountLens(camera, this, lensFor(block, areas, stand));
	}

	// -------------------------------------------------------------- Cockpit ---

	private furnish(state: Session, elapsed: number) {
		const cab = this.interior;
		const { lights } = this;
		const { dynamics } = state;
		cab.lighting(this.conditions.lighting.active, lights.beam);
		cab.wheel.rotation.z = -state.steer * steeringRatio;
		cab.hands.update(this.handsVisible, elapsed);
		cab.coffee(state.road?.cup);
		cab.footwell(
			dynamics.transmission === "manual",
			dynamics.clutch,
			lights.brake,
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
			lights.signal,
			lights.beam,
			lights.fog,
			dynamics.parkingBrake,
		);
		this.sendScreens(cab.scene);
	}
	// A texture that arrives in the middle of a picture makes the graphics card
	// put the unfinished picture aside. That takes longer than drawing it, so
	// send the instruments before the first pass.
	private sendScreens(scene: T.Scene) {
		let screens = this.screens.get(scene);
		if (!screens) {
			screens = paintedScreens(scene);
			this.screens.set(scene, screens);
		}
		for (const screen of screens) this.canvas.initTexture(screen);
	}
	private reflect({ focus, faults = [] }: View, place: Place) {
		const { mirrors, viewSetup, width, height } = this;
		const { bonnet } = this.cars;
		const up = (fault: FaultName) => (faults.includes(fault) ? skyward : 0);
		const aim = {
			...viewSetup,
			leftPitch: viewSetup.leftPitch + up("leftMirror"),
			rightPitch: viewSetup.rightPitch + up("rightMirror"),
		};
		mirrors.aim(aim, bonnet, this.d, this.sport, place.mirrors);
		mirrors.mount(width, height, focus, viewSetup.curvature, this.conditions);
		mirrors.draw(this.canvas, this.world, focus);
	}

	// -------------------------------------------------------------- Shadows ---

	// Shadows change when something that casts them has moved, not when the
	// driver only looks around. Waiting beside the road, others drive by.
	private refreshShadows(state: Session) {
		const { tractor, boxTrailer, carBody, trailerBody } = this.cars;
		const { road, pose } = state;
		const now = [tractor, boxTrailer, carBody, trailerBody].flatMap((o) => [
			...o.position.toArray(),
			...o.quaternion.toArray(),
		]);
		const moved = now.some(
			(v, i) => Math.abs(v - (this.casters[i] ?? Infinity)) > 2e-4,
		);
		if (
			moved ||
			state.couplingProgress < 1 ||
			road?.traffic.passing(pose, 80)
		) {
			this.casters = now;
			this.canvas.shadowMap.needsUpdate = true;
		}
		if (this.canvas.shadowMap.needsUpdate)
			this.conditions.sky.follow(
				tractor.position.clone().lerp(boxTrailer.position, 0.5),
			);
	}
}
