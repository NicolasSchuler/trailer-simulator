import * as T from "three";
import { carBody } from "./car-body.ts";
import type { CarType } from "./cars.ts";
import { coachwork, weld } from "./finishes.ts";
import { glow, glowGeometry } from "./glow.ts";
import { bus, truck, type Workshop } from "./heavy-vehicles.ts";
import { type Lamps, lamps } from "./lights.ts";
import { carDimensions } from "./profile.ts";
import { standard } from "./rig.ts";
import { trafficSizes } from "./road-traffic.ts";
import { group, keepShared } from "./shapes.ts";
import { grounded } from "./vehicles.ts";
import { carWheels, type WheelPlan, WheelSet } from "./wheels.ts";

// Other vehicles on the open road. All of a kind share their geometry, and
// each has its own paint and lamps. The origin is on the ground at the rear
// axle, on a truck at that of the tractor. The semi-trailer does not bend.
export type TrafficKind = CarType | "truck" | "bus";
export interface TrafficVehicle {
	// The caller may tilt this for hills and bends.
	group: T.Group;
	paint: T.MeshStandardMaterial;
	// Turn these about X to roll. The front wheels have a negative Z.
	wheels: T.Object3D[];
	// Switch them with illuminate(lights, state, true, true).
	lights: Lamps;
	tyreRadius: number;
	length: number;
	width: number;
	height: number;
	front: number; // from the origin to the front bumper
}

function build(kind: TrafficKind, work: Workshop): WheelPlan {
	if (kind === "truck") return truck(work, trafficSizes.truck);
	if (kind === "bus") return bus(work, trafficSizes.bus);
	const d = { ...standard, ...carDimensions(kind) };
	carBody(work.g, work.g, d, work.paint, work.lights, "far");
	return carWheels(d, "far");
}

interface Pattern {
	body: T.BufferGeometry;
	light: T.BufferGeometry;
	shade: T.Mesh;
	wheels: WheelPlan;
}
const patterns = new Map<TrafficKind, Pattern>();
function pattern(kind: TrafficKind) {
	const known = patterns.get(kind);
	if (known) return known;
	const g = new T.Group(),
		paint = coachwork(),
		lights = lamps();
	const wheels = build(kind, { g, paint, lights });
	const light = keepShared(glowGeometry(g, lights, true));
	weld(g, { paint, live: Object.values(lights) });
	const body = g.children.find(
		(o) => o instanceof T.Mesh && o.material === paint,
	) as T.Mesh;
	const shade = grounded(new T.Group(), trafficSizes[kind], wheels);
	keepShared(body.geometry, shade.geometry);
	const made = { body: body.geometry, light, shade, wheels };
	patterns.set(kind, made);
	return made;
}

export function trafficVehicle(kind: TrafficKind): TrafficVehicle {
	const { body, light, shade, wheels: plan } = pattern(kind);
	const root = new T.Group();
	const paint = coachwork(),
		lights = lamps();
	const shell = new T.Mesh(body, paint);
	shell.castShadow = shell.receiveShadow = true;
	const wheels = new WheelSet(plan);
	group(root).add(shell, glow(light, lights));
	root.add(wheels, shade.clone());
	const { front, back, width, height } = trafficSizes[kind];
	return {
		group: root,
		paint,
		wheels: wheels.hubs,
		lights,
		tyreRadius: plan.radius,
		length: front + back,
		width,
		height,
		front,
	};
}
