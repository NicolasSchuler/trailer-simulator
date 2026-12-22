import * as T from "three";
import { type FaultName, faults } from "./faults.ts";
import type { Reach } from "./gestures.ts";
import {
	axleOffset,
	body,
	carOf,
	clamp,
	type Dimensions,
	offset,
	type Pose,
	trailerHalfTrack,
	trailerTyreRadius,
} from "./rig.ts";
import { type HitchPart, lampSpot } from "./trailer-chassis.ts";
import type { vehicles } from "./vehicles.ts";
import { roofOf, type Solid, type Spot, wayPast } from "./viewpoints.ts";

// How the rig is shown while the learner checks it or works on it. A panel lies
// over the picture then. So the thing it talks about moves into the part that
// is left, as large as it fits there.

export interface Area {
	x: number;
	y: number;
	width: number;
	height: number;
}
export type Size = Pick<Area, "width" | "height">;

// ---------------------------------------------------------------- Subjects ---

export type Subject = "rig" | "hitch" | "front" | "rear" | "wheel" | "car";
// Where the learner stands. The angle starts behind the vehicle, and its left
// side is below zero.
export interface Stand {
	azimuth: number;
	elevation: number;
	distance: number;
}
// The usual place, and how far one can walk from there. It shows every part, and
// nobody gets into a wall from it. tests/work-view.test.ts looks at both.
interface Place extends Stand {
	reach: Reach;
}
export const stands: Record<Subject, Place> = {
	// From the side the rig is so long that its wheels get tiny on a phone. The
	// nearest house is a little more than 8 m away.
	rig: {
		azimuth: -0.7,
		elevation: 0.2,
		distance: 8,
		reach: {
			azimuth: [-Infinity, Infinity],
			elevation: [0.05, 0.9],
			zoom: [3, 8],
		},
	},
	hitch: {
		azimuth: -1.3,
		elevation: 0.4,
		distance: 2.6,
		reach: { azimuth: [-1.85, -1], elevation: [0.1, 0.6], zoom: [1.4, 5] },
	},
	front: {
		azimuth: 2.96,
		elevation: 0.2,
		distance: 5.4,
		reach: { azimuth: [2.46, 3.76], elevation: [0.05, 0.6], zoom: [2.2, 7] },
	},
	rear: {
		azimuth: -0.12,
		elevation: 0.17,
		distance: 5.4,
		// Further to the right a lamp post stands in the way.
		reach: { azimuth: [-1, 0.6], elevation: [0.05, 0.6], zoom: [2.2, 7] },
	},
	wheel: {
		azimuth: -1.15,
		elevation: 0.36,
		distance: 3,
		reach: { azimuth: [-1.95, -0.5], elevation: [0.1, 0.8], zoom: [1.4, 5] },
	},
	car: {
		azimuth: -1.05,
		elevation: 0.2,
		distance: 8,
		reach: { azimuth: [-1.8, -0.5], elevation: [0.05, 0.7], zoom: [4, 9] },
	},
};

// The space that a subject fills.
interface Block extends Solid {
	place: Place;
	// Lamps have to stay legible. Where the whole block would get too small for
	// that, its lower part up to this height is enough.
	core?: number;
	// What to see from close by, on both sides, where the middle shows nothing.
	detail?: Spot;
	// Metres to keep between the eye and the outline.
	room?: number;
}
export function blockOf(
	subject: Subject,
	d: Dimensions,
	car: Pose,
	trailer: Pose,
): Block {
	const { carFront, carBack, boxBack } = body(d);
	const { width, height } = carOf(d);
	const roof = roofOf(d);
	const wheel = trailerHalfTrack(d);
	const block = (
		pose: Pose,
		from: number,
		to: number,
		across: number,
		tall: number,
	): Block => ({
		place: stands[subject],
		pose,
		middle: [0, tall / 2, (from + to) / 2],
		half: [across / 2, tall / 2, (to - from) / 2],
	});
	switch (subject) {
		case "rig": {
			const axle = d.overhang + d.drawbar;
			const across = Math.max(width, d.width);
			const tall = Math.max(roof, height);
			return {
				...block(car, -carFront, axle + boxBack, across, tall),
				detail: [wheel, trailerTyreRadius, axle],
				room: 2,
			};
		}
		case "hitch":
			return block(car, d.overhang - 0.5, d.overhang + 1.05, 0.9, 1.05);
		case "front":
			return {
				...block(car, -carFront, 0.5 - carFront, width, height),
				core: 1,
				detail: [0.36 * width, 0.66, 0.2 - carFront],
			};
		case "rear":
			return {
				...block(trailer, boxBack - 0.3, boxBack, d.width, roof),
				core: 0.95,
				detail: lampSpot(d, "brake", 1),
			};
		case "wheel":
			// With some ground around the chocks
			return {
				...block(trailer, 0, 0, 0, 0),
				middle: [-wheel, 0.3, 0],
				half: [0.15, 0.47, axleOffset(d) + 0.5],
			};
		case "car":
			return block(car, -carFront, carBack, width, height);
	}
}

// Whoever comes closer gets to the detail, on the side where they stand.
function targetOf(
	{ middle, detail, place }: Block,
	{ azimuth, distance }: Stand,
): Spot {
	if (!detail) return middle;
	const [nearest] = place.reach.zoom;
	const way = place.distance - nearest;
	const near = clamp((place.distance - distance) / way, 0, 1);
	const side = clamp(2 * Math.sin(azimuth), -1, 1);
	const towards = (i: 0 | 1 | 2, to: number) =>
		middle[i] + near * (to - middle[i]);
	return [
		towards(0, side * detail[0]),
		towards(1, detail[1]),
		towards(2, detail[2]),
	];
}
// Stand beside a block and look at its middle, never from below the road.
// Returns how far away that is.
export function standBy(
	camera: T.Camera,
	block: Block,
	floor: number,
	stand: Stand = block.place,
) {
	const { pose, room } = block;
	const { elevation } = stand;
	const [right, up, back] = targetOf(block, stand);
	const target = offset(pose, right, back);
	const heading = stand.azimuth - pose.yaw;
	const away = Math.max(
		stand.distance * Math.cos(elevation),
		room ? wayPast(block, room, { ...target, up }, heading) : 0,
	);
	camera.position.set(
		target.x + away * Math.sin(heading),
		floor + Math.max(0.2, up + away * Math.tan(elevation)),
		target.z + away * Math.cos(heading),
	);
	camera.lookAt(target.x, floor + up, target.z);
	camera.updateMatrixWorld();
	return away / Math.cos(elevation);
}

// -------------------------------------------------------------------- Lens ---

// What a panel in the lower left corner leaves free: beside it, or above it.
export function freeAreas({ width, height }: Size, panel?: Area): Area[] {
	if (!panel) return [{ x: 0, y: 0, width, height }];
	const right = panel.x + panel.width;
	return [
		{ x: right, y: 0, width: Math.max(1, width - right), height },
		{ x: 0, y: 0, width, height: Math.max(1, panel.y) },
	];
}

interface Lens {
	scale: number; // pixels for one metre that is one metre away
	x: number; // where the middle of the view lands in the picture
	y: number;
}
const filled = 0.9; // share of the free area
const legible = 150; // pixels for a metre make a lamp 16 pixels wide

// The outline of a block, as slopes from the eye. `enough` is the top of its
// lower part.
function outlineOf(block: Block, stand: Stand) {
	const eye = new T.PerspectiveCamera();
	const distance = standBy(eye, block, 0, stand);
	const { pose, middle, half, core = Infinity } = block;
	const lowest = middle[1] - half[1],
		highest = middle[1] + half[1];
	const slopes = (height: number) =>
		[-1, 1].flatMap((i) =>
			[-1, 1].map((k) => {
				const right = middle[0] + i * half[0],
					back = middle[2] + k * half[2];
				const { x, z } = offset(pose, right, back);
				const corner = new T.Vector3(x, height, z);
				corner.applyMatrix4(eye.matrixWorldInverse);
				return { across: corner.x / -corner.z, up: corner.y / -corner.z };
			}),
		);
	const lower = [...slopes(lowest), ...slopes(Math.min(core, highest))];
	const all = [...lower, ...slopes(highest)];
	return {
		distance,
		left: Math.min(...all.map(({ across }) => across)),
		right: Math.max(...all.map(({ across }) => across)),
		bottom: Math.min(...all.map(({ up }) => up)),
		top: Math.max(...all.map(({ up }) => up)),
		enough: Math.max(...lower.map(({ up }) => up)),
	};
}
// Fit a block into the area where it gets largest. It stays in the middle
// there while somebody walks round it, but only coming closer enlarges it.
export function lensFor(
	block: Block,
	areas: readonly Area[],
	{ azimuth, elevation }: Omit<Stand, "distance"> = block.place,
): Lens {
	const fitted = (
		{ x, y, width, height }: Area,
		stand: Stand,
		most = Infinity,
	): Lens => {
		const outline = outlineOf(block, stand);
		const { left, right, bottom, top } = outline;
		const room = height * filled;
		const scale = Math.min(
			most,
			(width * filled) / (right - left),
			Math.max(
				room / (top - bottom),
				Math.min(legible * outline.distance, room / (outline.enough - bottom)),
			),
		);
		const highest = Math.min(top, bottom + room / scale);
		return {
			scale,
			x: x + width / 2 - (scale * (left + right)) / 2,
			y: y + height / 2 + (scale * (bottom + highest)) / 2,
		};
	};
	const { place } = block;
	const lenses = areas.map((area) => fitted(area, place));
	const usual = lenses.reduce((a, b) => (b.scale > a.scale ? b : a));
	const area = areas[lenses.indexOf(usual)];
	return fitted(area, { ...place, azimuth, elevation }, usual.scale);
}

// Returns the zoom that goes with it.
export function mountLens(
	camera: T.PerspectiveCamera,
	{ width, height }: Size,
	{ scale, x, y }: Lens,
) {
	camera.setViewOffset(
		width,
		height,
		width / 2 - x,
		height / 2 - y,
		width,
		height,
	);
	return (scale * Math.tan((camera.fov * Math.PI) / 360) * 2) / height;
}

// ------------------------------------------------------------------- Marks ---

// What a task is about, and what a ring can point at.
export type Part = "car" | "chocks" | "lamps" | HitchPart;
export type Mark = Exclude<Part, "lamps"> | FaultName;
export const subjectOf = (part: Part): Subject =>
	part === "car"
		? "car"
		: part === "chocks"
			? "wheel"
			: part === "lamps"
				? "rear"
				: "hitch";

type Cars = ReturnType<typeof vehicles>;
// Where it is in the world, and the room around it in metres.
export function spotOf(
	mark: Mark,
	{ bonnet, carBody, boxTrailer, trailerBody, beams, hitchSpots }: Cars,
	d: Dimensions,
): { at: T.Vector3; room: number } | undefined {
	const on = (
		carrier: T.Object3D,
		[x, y, z]: readonly [number, number, number],
		room: number,
	) => ({ at: carrier.localToWorld(new T.Vector3(x, y, z)), room });
	const wheel = -trailerHalfTrack(d),
		span = axleOffset(d);
	const spots = hitchSpots();
	if (mark in spots) {
		const spot = spots[mark as HitchPart];
		return on(spot.on, spot.at, spot.room);
	}
	if (mark === "car") {
		const { width, eye } = carOf(d);
		return on(carBody, [-width / 2, eye.y - 0.08, eye.z - d.wheelbase], 0.42);
	}
	if (mark === "chocks")
		return on(boxTrailer, [wheel, 0.07, 0.24 + span], 0.21);
	if (mark === "tyre")
		return on(boxTrailer, [wheel, trailerTyreRadius, -span], 0.38);
	const { dead } = faults[mark as FaultName];
	if (!dead) return;
	if (dead.on === "trailer")
		return on(trailerBody, lampSpot(d, dead.lamp, dead.side ?? 0), 0.13);
	const { x, y, z } = beams[dead.side === 1 ? 1 : 0];
	return on(bonnet, [x, y, z], 0.17);
}

export interface Ring {
	mark: Mark;
	x: number;
	y: number;
	radius: number;
}
const smallest = 24; // pixels, so that the ring never hides the part itself
// The ring around a spot, as long as the spot is in the picture.
export function ringAround(
	mark: Mark,
	{ at, room }: { at: T.Vector3; room: number },
	camera: T.PerspectiveCamera,
	{ width, height }: Size,
): Ring | undefined {
	const away = -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
	if (away <= 0) return;
	const { x, y } = at.clone().project(camera);
	if (Math.max(Math.abs(x), Math.abs(y)) > 1) return;
	const metre = (camera.projectionMatrix.elements[5] * height) / 2 / away;
	return {
		mark,
		x: ((x + 1) / 2) * width,
		y: ((1 - y) / 2) * height,
		radius: Math.max(smallest, room * metre),
	};
}
