import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Bodywork } from "./bodywork.ts";
import { carBody } from "./car-body.ts";
import { dippedBeams } from "./car-fittings.ts";
import type { CarType } from "./cars.ts";
import { finishes, lacquer, weld } from "./finishes.ts";
import { glow, glowGeometry, lampBank, separateSides } from "./glow.ts";
import { towBallHeight } from "./head.ts";
import type { Lamps } from "./lights.ts";
import { carDimensions, trailerProfiles } from "./profile.ts";
import {
	axleOffset,
	body,
	carOf,
	type Dimensions,
	standard,
	type TrailerType,
	trailerHalfTrack,
	trailerTyreRadius,
} from "./rig.ts";
import { shade } from "./shade.ts";
import { box, group, mesh, vec } from "./shapes.ts";
import { frameOf, trailerBodywork } from "./trailer-bodies.ts";
import {
	chassis,
	drawbar,
	type HitchState,
	lightBoard,
	readyForTheRoad,
	slab,
	trailerPlan,
	wheelChocks,
} from "./trailer-chassis.ts";
import {
	carWheels,
	fixedWheels,
	type WheelPlan,
	WheelSet,
	wheelGeometry,
	wheelWidth,
} from "./wheels.ts";

// Darkness below a vehicle and under each axle, joined into one mesh.
export function grounded(
	root: T.Object3D,
	{ width, front, back }: { width: number; front: number; back: number },
	{ radius, places }: WheelPlan,
) {
	const parts = new T.Group();
	const middle = (back - front) / 2;
	shade(parts, 0, middle, 0.82 * width, 0.9 * (front + back), {
		y: 0.012,
		spread: 0.55,
	});
	for (const [x, z] of places)
		if (x > 0)
			shade(parts, 0, z, 2 * x + 0.16, 0.7 * radius, {
				y: 0.016,
				spread: 0.13,
			});
	const [first, ...rest] = parts.children as T.Mesh[];
	first.geometry = mergeGeometries(
		[first, ...rest].map((part) => {
			part.updateMatrix();
			return part.geometry.clone().applyMatrix4(part.matrix);
		}),
	);
	first.position.set(0, 0, 0);
	root.add(first);
	return first;
}
function carShade(root: T.Object3D, d: Dimensions, wheels: WheelPlan) {
	const { carFront: front, carBack: back } = body(d);
	grounded(root, { width: carOf(d).width, front, back }, wheels);
}

// Ball, swan neck and the socket for the trailer's plug.
function towBar({ shell }: Bodywork, d: Dimensions) {
	const g = group(shell, 0, 0, d.overhang);
	const neck = new T.CatmullRomCurve3([
		vec(0, 0.3, -0.3),
		vec(0, 0.29, -0.14),
		vec(0, 0.3, -0.04),
		vec(0, 0.35, 0),
		vec(0, towBallHeight, 0),
	]);
	mesh(g, new T.TubeGeometry(neck, 12, 0.017, 8), finishes.iron, 0, 0, 0);
	mesh(
		g,
		new T.SphereGeometry(0.025, 16, 10),
		finishes.chrome,
		0,
		0,
		0,
	).position.y = towBallHeight;
	slab(g, finishes.iron, 0, 0.3, -0.26, 0.9, 0.06, 0.06, 0.01);
	slab(g, finishes.plastic, 0.16, 0.32, -0.2, 0.07, 0.075, 0.08, 0.014);
	box(g, finishes.iron, 0.09, 0.31, -0.2, 0.09, 0.012, 0.03);
}

// A complete car for the streets around the learner. It shares its lamps'
// materials with the caller and returns the hubs of its wheels.
export function towCar(
	root: T.Group,
	d: Dimensions,
	paint: T.MeshStandardMaterial,
	lights: Lamps,
) {
	const whole = group(root);
	carBody(whole, whole, d, paint, lights, "light");
	weld(whole, { live: [paint, ...Object.values(lights)] });
	const plan = carWheels(d, "light");
	carShade(root, d, plan);
	const wheels = new WheelSet(plan);
	root.add(wheels);
	return wheels.hubs;
}

// A car that stands at the kerb. Copies can share everything but the paint.
export function parkingModel(type: CarType = "estate") {
	const parked = new T.Group();
	const paint = new T.MeshStandardMaterial({
		color: "#b2c2d0",
		metalness: 0.42,
		roughness: 0.22,
	});
	const d = { ...standard, ...carDimensions(type) };
	const wheels = carWheels(d, "light");
	carBody(parked, parked, d, paint, {}, "light");
	fixedWheels(parked, wheels);
	weld(parked, { live: [paint] });
	carShade(parked, d, wheels);
	return { parked, paint };
}

function trailerBuild(root: T.Group, d: Dimensions, lights: Lamps) {
	const plan = trailerPlan(root, d, lights, frameOf(d.trailerType ?? "box"));
	chassis(plan);
	trailerBodywork(plan);
	lightBoard(plan);
	return plan;
}
function trailerWheels(d: Dimensions): WheelPlan {
	const span = axleOffset(d),
		track = trailerHalfTrack(d),
		radius = trailerTyreRadius;
	return {
		geometry: wheelGeometry("trailer", radius, wheelWidth("trailer")),
		radius,
		places: (span ? [-span, span] : [0]).flatMap((z): [number, number][] => [
			[-track, z],
			[track, z],
		]),
	};
}
function trailerShade(root: T.Object3D, d: Dimensions, wheels: WheelPlan) {
	const { boxFront: front, boxBack: back } = body(d);
	grounded(root, { width: d.width, front, back }, wheels);
}

// A trailer on its jockey wheel, waiting for a car.
export function parkedTrailer(type: TrailerType) {
	const { d } = trailerProfiles[type];
	const parked = new T.Group();
	const { lamps } = trailerBuild(parked, d, lampBank());
	const bar = drawbar(parked, d);
	bar.pose({
		joined: false,
		locked: false,
		raised: false,
		secured: false,
		plugged: false,
		braked: true,
		chocked: false,
	});
	// Welding would bring back what is hidden.
	for (const part of bar.parts) if (!part.visible) part.removeFromParent();
	const wheels = trailerWheels(d);
	fixedWheels(parked, wheels);
	weld(parked, { live: Object.values(lamps) });
	trailerShade(parked, d, wheels);
	return parked;
}

export function vehicles(scene: T.Scene, d: Dimensions) {
	// Axles, wheel contact patches and ground shadows stay on the road. The
	// bodies move on their springs in the inner groups.
	const tractor = group(scene),
		boxTrailer = group(scene);
	const carGroup = group(tractor),
		trailerBody = group(boxTrailer);
	// The bonnet stays visible through the windscreen, while the rest of the
	// car is hidden from the driver's eyes.
	const bonnet = group(scene);
	const carLamps = lampBank(),
		trailerLamps = lampBank();
	const paint = lacquer();

	const work = carBody(carGroup, bonnet, d, paint, carLamps, "full");
	towBar(work, d);
	const live = [paint, ...Object.values(carLamps)];
	weld(work.shell, { live });
	weld(work.bonnet, { live });
	separateSides(carGroup, carLamps);
	carGroup.add(glow(glowGeometry(carGroup, carLamps), carLamps));
	const carPlan = carWheels(d, "full");
	const wheelsCar = new WheelSet(carPlan);
	tractor.add(wheelsCar);
	carShade(tractor, d, carPlan);

	const { g } = trailerBuild(group(trailerBody), d, trailerLamps);
	weld(g, { live: Object.values(trailerLamps) });
	separateSides(g, trailerLamps);
	trailerBody.add(glow(glowGeometry(g, trailerLamps), trailerLamps));
	const bar = drawbar(trailerBody, d);
	const chocks = group(boxTrailer);
	wheelChocks(chocks, d);
	for (const part of [...bar.parts, chocks]) weld(part);
	const hitch = (state: HitchState) => {
		bar.pose(state);
		for (const part of [chocks, ...chocks.children])
			part.visible = state.chocked;
	};
	hitch(readyForTheRoad);
	const trailerPlaces = trailerWheels(d);
	const wheels = new WheelSet(trailerPlaces);
	boxTrailer.add(wheels);
	trailerShade(boxTrailer, d, trailerPlaces);

	return {
		tractor,
		boxTrailer,
		carBody: carGroup,
		bonnet,
		trailerBody,
		wheels: wheels.hubs,
		wheelsCar: wheelsCar.hubs,
		hitch,
		hitchSpots: bar.spots,
		paint,
		carLamps,
		trailerLamps,
		// Where the light of the left and right headlamp starts, seen from the
		// bonnet group.
		beams: dippedBeams(work),
	};
}
