import type * as T from "three";
import {
	ball,
	body,
	carOf,
	type Dimensions,
	offset,
	type Point,
	type Pose,
} from "./rig.ts";
import { eyePoint, type ViewSetup } from "./view-setup.ts";

// Where the camera stands and what it looks at while driving. work-view.ts does
// the same for work outside the car, and the mirrors have their own cameras.
// `bonnet` carries the movement of the car body on its springs.

// North stays up through a turn. Frame both axles and their overhangs,
// leaving room around the wheels for clearance checks.
export function fromAbove(
	camera: T.PerspectiveCamera,
	d: Dimensions,
	car: T.Vector3,
	trailer: T.Vector3,
) {
	const extent = Math.max(
		9,
		Math.hypot(car.x - trailer.x, car.z - trailer.z) * 0.5 + d.wheelbase + 2.2,
	);
	const distance =
		extent /
		(Math.tan((camera.fov * Math.PI) / 360) * Math.min(camera.aspect, 1));
	camera.position.addVectors(car, trailer).divideScalar(2);
	camera.position.y += 3.2 + distance;
	camera.rotation.set(-Math.PI / 2, 0, 0);
}

// In the axes of a vehicle, up from the road.
export type Spot = readonly [right: number, up: number, back: number];
export interface Solid {
	pose: Pose;
	middle: Spot;
	half: Spot; // of its size
}
// How far a way leads over the ground until it has left a box behind, and the
// `room` around it. A way that never meets the box needs nothing.
export function wayPast(
	{ pose, middle, half }: Solid,
	room: number,
	from: Point & { up: number },
	heading: number,
	slope = 0,
) {
	const turned = { x: 0, z: 0, yaw: -pose.yaw };
	const { x, z } = offset(turned, from.x - pose.x, from.z - pose.z);
	const start = [x, from.up, z];
	const turn = heading + pose.yaw;
	let into = 0,
		out = Infinity;
	for (const [i, step] of [Math.sin(turn), slope, Math.cos(turn)].entries()) {
		const ends = [-1, 1].map(
			(side) => (middle[i] + side * (half[i] + room) - start[i]) / step,
		);
		into = Math.max(into, Math.min(...ends));
		out = Math.min(out, Math.max(...ends));
	}
	return out > into ? out : 0;
}
export const roofOf = ({ height = 0 }: Dimensions) => Math.max(1.1, height);

const elbow = 0.5; // metres between the eye and a wall
// So close to the doors or the bonnet there is nothing to see but metal.
const stepBack = 1.5;
const eyeLine = 1; // m above the road, from where the eye rises with the pitch
// How far from the coupling the eye has to stay on this side, so that it ends
// up neither in the car nor in the trailer.
export function leastDistance(
	d: Dimensions,
	car: Pose,
	trailer: Pose,
	{ yaw, pitch }: { yaw: number; pitch: number },
) {
	const pin = { ...ball(car, d), up: eyeLine };
	const heading = yaw - car.yaw,
		slope = Math.tan(pitch);
	const { width, height } = carOf(d);
	const { carFront, carBack, boxFront, boxBack } = body(d);
	const past = (
		pose: Pose,
		wide: number,
		tall: number,
		front: number,
		back: number,
	) => {
		const middle: Spot = [0, tall / 2, (back - front) / 2];
		const half: Spot = [wide / 2, tall / 2, (back + front) / 2];
		return wayPast({ pose, middle, half }, elbow, pin, heading, slope);
	};
	const away = Math.max(
		past(car, width, height, carFront + stepBack, carBack),
		past(trailer, d.width, roofOf(d), boxFront, boxBack + stepBack),
	);
	return away / Math.cos(pitch);
}
export function aroundCoupling(
	camera: T.PerspectiveCamera,
	d: Dimensions,
	car: Pose,
	floor: number,
	{ zoom, yaw, pitch }: { zoom: number; yaw: number; pitch: number },
) {
	const { x, z } = ball(car, d);
	const heading = yaw - car.yaw,
		away = zoom * Math.cos(pitch);
	camera.position.set(
		x + away * Math.sin(heading),
		floor + eyeLine + zoom * Math.sin(pitch),
		z + away * Math.cos(heading),
	);
	camera.lookAt(x, floor + 0.9, z);
}

// Head and shoulders out of the window, just behind the seat.
export function fromWindow(
	camera: T.PerspectiveCamera,
	d: Dimensions,
	bonnet: T.Object3D,
	setup: ViewSetup,
	{ yaw, pitch }: { yaw: number; pitch: number },
) {
	const { width, eye } = carOf(d);
	camera.position.set(
		-width / 2 - 0.274,
		eye.y + 0.155 + setup.seatHeight,
		eye.z + 0.266 - d.wheelbase - setup.seatForward,
	);
	const target = offset({ x: 0, z: 0, yaw }, -2.55, 4.72);
	camera.lookAt(target.x, 0.36 + pitch * 5, target.z + 2.73 - d.wheelbase);
	camera.position.applyQuaternion(bonnet.quaternion).add(bonnet.position);
	camera.quaternion.premultiply(bonnet.quaternion);
}

// The head moves relative to the seat, and the seat with the car.
export function fromSeat(
	camera: T.PerspectiveCamera,
	d: Dimensions,
	bonnet: T.Object3D,
	head: T.PerspectiveCamera,
	sport: boolean,
) {
	const eye = eyePoint(carOf(d), sport);
	camera.position
		.set(eye.x, eye.y, eye.z - d.wheelbase)
		.add(head.position)
		.applyQuaternion(bonnet.quaternion)
		.add(bonnet.position);
	camera.quaternion.multiplyQuaternions(bonnet.quaternion, head.quaternion);
}
