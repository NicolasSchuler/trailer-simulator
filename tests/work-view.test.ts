import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { type CarType, cars } from "../src/cars.ts";
import { checks } from "../src/checks.ts";
import { lampTest } from "../src/lights.ts";
import { names, placeNames } from "../src/part-names.ts";
import { Procedure, partOf } from "../src/procedure.ts";
import { carDimensions, trailerProfiles } from "../src/profile.ts";
import {
	axle,
	body,
	carOf,
	carOutline,
	type Dimensions,
	outline,
	type Point,
	standard,
	trailerHalfTrack,
	trailerTyreRadius,
} from "../src/rig.ts";
import { type HitchState, readyForTheRoad } from "../src/trailer-chassis.ts";
import { aroundCoupling, leastDistance, roofOf } from "../src/viewpoints.ts";
import {
	type Area,
	blockOf,
	freeAreas,
	lensFor,
	type Mark,
	mountLens,
	ringAround,
	type Stand,
	type Subject,
	spotOf,
	standBy,
	stands,
	subjectOf,
} from "../src/work-view.ts";
import { vehicles } from "./vehicle-models.ts";

// The view and the tallest panel in it, as measured in the browser: first
// during the checks, then at the hitch.
const screens = [
	{ width: 390, height: 792, margin: 8, panel: 374, checks: 237, hitch: 321 },
	{ width: 360, height: 588, margin: 8, panel: 344, checks: 237, hitch: 321 },
	{ width: 320, height: 516, margin: 8, panel: 304, checks: 259, hitch: 321 },
	{ width: 844, height: 346, margin: 8, panel: 384, checks: 237, hitch: 321 },
	{ width: 1024, height: 716, margin: 16, panel: 384, checks: 253, hitch: 619 },
	{ width: 1440, height: 848, margin: 16, panel: 384, checks: 253, hitch: 619 },
];
type Screen = (typeof screens)[number];
const panelOn = (screen: Screen, tall: number) => ({
	x: screen.margin,
	y: screen.height - screen.margin - tall,
	width: screen.panel,
	height: tall,
});

// Everything that the equipment exercises can stand in front of.
const rigs: [name: string, d: Dimensions][] = [
	...Object.entries(trailerProfiles)
		.filter(([, { d }]) => d.braked)
		.map(([name, { d }]) => [name, d] as [string, Dimensions]),
	...(Object.keys(cars) as CarType[]).map(
		(car) =>
			[car, { ...standard, ...carDimensions(car) }] as [string, Dimensions],
	),
];
const car = { x: 0, z: 0, yaw: 0, trailer: 0 };

function look(
	d: Dimensions,
	subject: Subject,
	screen: Screen,
	tall: number,
	stand: Stand = stands[subject],
) {
	const block = blockOf(subject, d, car, { ...axle(car, d), yaw: 0 });
	const camera = new T.PerspectiveCamera(52, screen.width / screen.height);
	standBy(camera, block, 0, stand);
	const areas = freeAreas(screen, panelOn(screen, tall));
	const lens = lensFor(block, areas, stand);
	camera.zoom = mountLens(camera, screen, lens);
	camera.updateProjectionMatrix();
	const pixel = (i: number, up: number, k: number) => {
		const { pose, middle, half } = block;
		const p = new T.Vector3(
			pose.x + middle[0] + i * half[0],
			up,
			pose.z + middle[2] + k * half[2],
		).project(camera);
		return {
			x: ((p.x + 1) / 2) * screen.width,
			y: ((1 - p.y) / 2) * screen.height,
		};
	};
	return { block, camera, areas, pixel, scale: lens.scale };
}

// The usual place, and the far ends of the way round.
function around(subject: Subject): Stand[] {
	const { reach, ...stand } = stands[subject];
	const round = Number.isFinite(reach.azimuth[0])
		? reach.azimuth
		: [-2.6, -1.6, 0, 0.7, 1.6, 2.6, 3.1];
	return [
		stand,
		...round.flatMap((azimuth) =>
			reach.elevation.map((elevation) => ({ ...stand, azimuth, elevation })),
		),
	];
}
test("the subject stays in the part of the picture that the panel leaves free, wherever the learner stands", () => {
	for (const [name, d] of rigs)
		for (const screen of screens)
			for (const subject of Object.keys(stands) as Subject[])
				for (const stand of around(subject))
					for (const tall of [screen.checks, screen.hitch]) {
						const { block, areas, pixel } = look(
							d,
							subject,
							screen,
							tall,
							stand,
						);
						const floor = block.middle[1] - block.half[1];
						const top = block.middle[1] + block.half[1];
						const spots = [-1, 1].flatMap((i) =>
							[-1, 1].flatMap((k) => [
								pixel(i, floor, k),
								pixel(i, Math.min(top, block.core ?? top), k),
							]),
						);
						const inside = areas.some((area) =>
							spots.every(
								({ x, y }) =>
									x >= area.x &&
									x <= area.x + area.width &&
									y >= area.y &&
									y <= area.y + area.height,
							),
						);
						assert.ok(
							inside,
							`${subject} of ${name} at ${screen.width}, ${tall}, from ${stand.azimuth}, ${stand.elevation}`,
						);
					}
});

test("without a panel the subject stands in the middle", () => {
	const screen = { ...screens[5], margin: 0, panel: 0 };
	const { pixel, block } = look(standard, "hitch", screen, screen.height);
	const floor = block.middle[1] - block.half[1];
	const spots = [-1, 1].flatMap((i) =>
		[-1, 1].flatMap((k) => [
			pixel(i, floor, k),
			pixel(i, floor + 2 * block.half[1], k),
		]),
	);
	for (const [axis, size] of [
		["x", screen.width],
		["y", screen.height],
	] as const) {
		const places = spots.map((spot) => spot[axis]);
		const middle = (Math.min(...places) + Math.max(...places)) / 2;
		assert.ok(Math.abs(middle - size / 2) < 1, `${axis} ${middle}`);
	}
});

test("coming closer enlarges the subject, and walking round it does not", () => {
	for (const subject of Object.keys(stands) as Subject[]) {
		const usual = look(standard, subject, screens[0], 237);
		for (const stand of around(subject)) {
			const { scale } = look(standard, subject, screens[0], 237, stand);
			assert.ok(scale <= usual.scale, subject);
			const near = { ...stand, distance: stands[subject].reach.zoom[0] };
			const closer = look(standard, subject, screens[0], 237, near);
			assert.equal(closer.scale, scale, subject);
		}
	}
	// Nobody looks up from below the road.
	const { block, camera } = look(standard, "rear", screens[0], 237);
	standBy(camera, block, 0, { ...stands.rear, elevation: -0.4 });
	assert.ok(camera.position.y >= 0.2);
});

test("coming closer to the whole rig leads to the wheels of the trailer", () => {
	const d = standard;
	const wheels = { ...axle(car, d), yaw: 0 };
	const block = blockOf("rig", d, car, wheels);
	const camera = new T.PerspectiveCamera(52, 0.5);
	const lookedAt = (azimuth: number, distance: number) => {
		const stand = { azimuth, elevation: 0.2, distance };
		const away = standBy(camera, block, 0, stand);
		const ahead = camera.getWorldDirection(new T.Vector3());
		return camera.position.clone().addScaledVector(ahead, away);
	};
	const { azimuth, distance, reach } = stands.rig;
	const [closest] = reach.zoom;
	const [, up, back] = block.middle;
	const middle = new T.Vector3(0, up, back);
	assert.ok(lookedAt(azimuth, distance).distanceTo(middle) < 1e-6);
	assert.ok(lookedAt(azimuth, distance + 5).distanceTo(middle) < 1e-6);
	for (const side of [-1, 1]) {
		const wheel = new T.Vector3(
			side * trailerHalfTrack(d),
			trailerTyreRadius,
			wheels.z,
		);
		const near = lookedAt(side * Math.abs(azimuth), closest);
		assert.ok(near.distanceTo(wheel) < 1e-6, `side ${side}`);
	}
	// Nothing jumps while somebody walks round.
	const step = lookedAt(0.01, closest).distanceTo(lookedAt(-0.01, closest));
	assert.ok(step < 0.1, `${step} m`);
});

// ---------------------------------------------------------------- The ring ---

const parked: HitchState = {
	joined: false,
	locked: false,
	raised: false,
	secured: false,
	plugged: false,
	braked: true,
	chocked: true,
};
// Every part that Guided can point at, where it does so, and beside which panel.
interface Sight {
	marks: readonly Mark[]; // seen together
	subject: Subject;
	kind: "checks" | "hitch";
}
const sights: Sight[] = [
	...[true, false].map((join): Sight => {
		const parts = new Procedure(join).stages.flat().map((task) => partOf[task]);
		const marks = [...new Set(parts)].flatMap((part) =>
			part !== "lamps" && subjectOf(part) === "hitch" ? [part] : [],
		);
		return { marks, subject: "hitch", kind: "hitch" };
	}),
	{ marks: ["car"], subject: "car", kind: "hitch" },
	{ marks: ["chocks"], subject: "wheel", kind: "hitch" },
	...lampTest.map(({ marks }): Sight => {
		return { marks, subject: "rear", kind: "hitch" };
	}),
	...checks.flatMap(({ from, near = from, wrong, parts = wrong }): Sight[] =>
		near ? [{ marks: parts, subject: near, kind: "checks" }] : [],
	),
];
const marks = sights.flatMap(({ marks, subject, kind }) =>
	marks.map((mark) => [mark, subject, kind] as const),
);
function standing(d: Dimensions) {
	const scene = new T.Scene();
	const model = vehicles(scene, d);
	const trailer = { ...axle(car, d), yaw: 0 };
	model.boxTrailer.position.z = trailer.z;
	scene.updateMatrixWorld(true);
	return { scene, model, trailer };
}

test("the ring lies in the free part of the picture, around every part and lamp", () => {
	for (const [name, d] of rigs) {
		const { model } = standing(d);
		for (const state of [readyForTheRoad, parked]) {
			model.hitch(state);
			for (const screen of screens)
				for (const [mark, subject, kind] of marks) {
					const label = `${mark} of ${name} at ${screen.width}`;
					const tall = screen[kind];
					const { camera } = look(d, subject, screen, tall);
					const spot = spotOf(mark, model, d);
					assert.ok(spot, label);
					const ring = ringAround(mark, spot, camera, screen);
					assert.ok(ring, label);
					const { x, y, radius } = ring;
					assert.equal(ring.mark, mark);
					assert.ok(radius >= 24, `${label}: ${radius}`);
					// Its middle is what counts. The edge may touch the frame.
					const panel = panelOn(screen, tall);
					const covered =
						x > panel.x && x < panel.x + panel.width && y > panel.y;
					assert.ok(!covered, `${label} is behind the panel`);
					assert.ok(x > 8 && x < screen.width - 8, label);
					assert.ok(y > 8 && y < screen.height - 8, label);
				}
		}
	}
});

// The first thing on the way from the eye.
const ray = new T.Raycaster();
function inTheWay(
	scene: T.Object3D,
	eye: T.Vector3,
	way: T.Vector3,
	far: number,
) {
	ray.far = far;
	ray.set(eye, way.normalize());
	const seen = (o: T.Object3D | null): boolean =>
		!o || (o.visible && seen(o.parent));
	return ray
		.intersectObject(scene)
		.some(
			({ object }) =>
				object instanceof T.Mesh &&
				!object.material.transparent &&
				seen(object),
		);
}
test("from its usual place every part is in sight", () => {
	const camera = new T.PerspectiveCamera(52, 1.5);
	for (const [name, d] of rigs) {
		const { scene, model, trailer } = standing(d);
		for (const state of [readyForTheRoad, parked]) {
			model.hitch(state);
			scene.updateMatrixWorld(true);
			for (const [mark, subject] of marks) {
				standBy(camera, blockOf(subject, d, car, trailer), 0);
				const spot = spotOf(mark, model, d);
				assert.ok(spot, mark);
				const way = spot.at.clone().sub(camera.position);
				// Up to the few centimetres around the part itself
				const far = way.length() - spot.room - 0.25;
				const hidden = inTheWay(scene, camera.position, way, far);
				assert.ok(!hidden, `${mark} of ${name}`);
			}
		}
	}
});
test("nobody walks into the rig, however far they go", () => {
	const camera = new T.PerspectiveCamera(52, 1.5);
	const sides = [-1, 0, 1];
	const ways = sides
		.flatMap((x) =>
			sides.flatMap((y) => sides.map((z) => new T.Vector3(x, y, z))),
		)
		.filter((way) => way.lengthSq());
	for (const [name, d] of rigs) {
		const { scene, trailer } = standing(d);
		for (const subject of Object.keys(stands) as Subject[]) {
			const block = blockOf(subject, d, car, trailer);
			const [distance] = stands[subject].reach.zoom;
			for (const stand of around(subject)) {
				standBy(camera, block, 0, { ...stand, distance });
				for (const way of ways)
					assert.ok(
						!inTheWay(scene, camera.position, way.clone(), 0.25),
						`${subject} of ${name} from ${stand.azimuth}, ${stand.elevation}`,
					);
			}
		}
	}
});

test("nor does anybody who walks round while driving, however bent the rig is", () => {
	const camera = new T.PerspectiveCamera(52, 1.5);
	const { d } = trailerProfiles.box;
	const { boxFront, boxBack } = body(d);
	// How far outside a shape with four corners a place lies
	const beyond = (corners: Point[], { x, z }: Point) =>
		Math.max(
			...corners.map((a, i) => {
				const b = corners[(i + 1) % 4];
				const long = Math.hypot(b.x - a.x, b.z - a.z);
				return ((b.z - a.z) * (x - a.x) - (b.x - a.x) * (z - a.z)) / long;
			}),
		);
	for (const bend of [0, 0.5, -1.3]) {
		const pose = { x: 3, z: -2, yaw: 0.7, trailer: 0.7 + bend };
		const trailer = axle(pose, d);
		const bodies = [
			{ shape: carOutline(pose, d), roof: carOf(d).height },
			{ shape: outline(trailer, d.width, boxFront, boxBack), roof: roofOf(d) },
		];
		const walk = (yaw: number, pitch: number, wanted: number) => {
			const least = leastDistance(d, pose, trailer, { yaw, pitch });
			const zoom = Math.max(wanted, least);
			aroundCoupling(camera, d, pose, 0, { yaw, pitch, zoom });
			return zoom;
		};
		for (const pitch of [-0.05, 0.29, 0.8, 1.4]) {
			walk(-Math.PI, pitch, 2.4);
			const last = camera.position.clone();
			for (let yaw = -Math.PI; yaw < Math.PI; yaw += 0.01) {
				walk(yaw, pitch, 2.4);
				const { x, y, z } = camera.position;
				const label = `bend ${bend}, from ${yaw.toFixed(2)}, ${pitch}`;
				for (const { shape, roof } of bodies)
					assert.ok(beyond(shape, { x, z }) > 0.45 || y > roof + 0.45, label);
				// Fast along the side of a car, but never a jump of a metre
				assert.ok(last.distanceTo(camera.position) < 0.4, `${label} jumps`);
				last.copy(camera.position);
			}
		}
		// From straight behind or in front, the whole back or front is in sight.
		for (const [{ shape }, yaw] of [
			[bodies[0], Math.PI],
			[bodies[1], -bend],
		] as const) {
			walk(yaw, 0.1, 2.4);
			assert.ok(beyond(shape, camera.position) > 1.8, `bend ${bend}, ${yaw}`);
		}
		// Whoever stands further back is left alone.
		assert.equal(walk(-1.05, 0.29, 9.6), 9.6);
	}
});

test("a spot outside the picture has no ring, and a mirror needs none", () => {
	const camera = new T.PerspectiveCamera(52, 1.6);
	camera.position.set(0, 1, 0);
	camera.lookAt(0, 1, -5);
	camera.updateMatrixWorld();
	const size = { width: 800, height: 500 };
	const behind = { at: new T.Vector3(0, 1, 3), room: 0.2 };
	assert.equal(ringAround("lock", behind, camera, size), undefined);
	const beside = { at: new T.Vector3(4, 1, -3), room: 0.2 };
	assert.equal(ringAround("lock", beside, camera, size), undefined);
	const ahead = { at: new T.Vector3(0, 1, -3), room: 0.2 };
	const ring = ringAround("lock", ahead, camera, size);
	assert.ok(ring && Math.abs(ring.x - 400) < 1e-6);
	const model = vehicles(new T.Scene(), standard);
	assert.equal(spotOf("leftMirror", model, standard), undefined);
});

// --------------------------------------------------------------- The names ---

// No name is wider than this in the browser.
const nameOf = (mark: Mark) => names[mark] ?? "";
const sizeOf = (mark: Mark) => ({
	width: 20 + 7 * nameOf(mark).length,
	height: 20,
});
const apart = (a: Area, b: Area) =>
	a.x >= b.x + b.width ||
	b.x >= a.x + a.width ||
	a.y >= b.y + b.height ||
	b.y >= a.y + a.height;

test("the names lie beside their parts, never on each other and never behind the panel", () => {
	// The car makes no difference here.
	for (const [rig, d] of rigs.filter(([name]) => name in trailerProfiles)) {
		const { model } = standing(d);
		for (const state of [readyForTheRoad, parked]) {
			model.hitch(state);
			for (const screen of screens)
				for (const { marks, subject, kind } of sights) {
					const { camera } = look(d, subject, screen, screen[kind]);
					const panel = panelOn(screen, screen[kind]);
					const rings = marks.map((mark) => {
						const spot = spotOf(mark, model, d);
						const ring = spot && ringAround(mark, spot, camera, screen);
						assert.ok(ring, mark);
						return { ...ring, ...sizeOf(mark) };
					});
					for (const ringed of [undefined, ...marks]) {
						const label = `${subject} of ${rig} at ${screen.width}, ${ringed}`;
						const parts = rings.map((ring) => ({
							...ring,
							ringed: ring.mark === ringed,
						}));
						const placed = placeNames(parts, screen, [panel]);
						assert.equal(placed.length, marks.length, label);
						const boxes = placed.map(({ mark, x, y }): Area => {
							const { width, height } = sizeOf(mark);
							return { x: x - width / 2, y: y - height / 2, width, height };
						});
						for (const [i, box] of boxes.entries()) {
							const { x, y, width, height } = box;
							assert.ok(x > 0 && x + width < screen.width, label);
							assert.ok(y > 0 && y + height < screen.height, label);
							assert.ok(apart(box, panel), label);
							for (const other of boxes.slice(i + 1))
								assert.ok(apart(box, other), label);
							for (const part of rings)
								assert.ok(
									apart(box, {
										x: part.x - 8,
										y: part.y - 8,
										width: 16,
										height: 16,
									}),
									`${label}: ${placed[i].mark} hides ${part.mark}`,
								);
						}
						// The next picture leaves them where they are.
						const last = new Map(placed.map(({ mark, spot }) => [mark, spot]));
						const again = placeNames(parts, screen, [panel], last);
						assert.deepEqual(
							again.map(({ mark, spot }) => [mark, spot]).toSorted(),
							[...last].toSorted(),
							label,
						);
					}
				}
		}
	}
});

test("a name never tells which part of a pair is broken", () => {
	for (const [left, right] of [
		["leftBeam", "rightBeam"],
		["leftTail", "rightTail"],
		["left", "right"],
		["leftContact", "rightContact"],
		["leftBrake", "rightBrake"],
		["leftReversing", "rightReversing"],
	] as const)
		assert.equal(names[left], names[right]);
	// And everything that is named has a name.
	for (const [mark] of marks) assert.ok(names[mark], mark);
});

// ------------------------------------------------ What the learner can see ---

test("whatever is wrong at the hitch can be seen on the model", () => {
	const scene = new T.Scene();
	const model = vehicles(scene, standard);
	const at = (part: "lock" | "cable" | "plug" | "jockey" | "lever") => {
		scene.updateMatrixWorld(true);
		const spot = model.hitchSpots()[part];
		const p = spot.on.localToWorld(new T.Vector3(...spot.at));
		return p;
	};
	const moved = (
		part: Parameters<typeof at>[0],
		change: Partial<HitchState>,
	) => {
		model.hitch(readyForTheRoad);
		const before = at(part);
		model.hitch({ ...readyForTheRoad, ...change });
		return at(part).sub(before);
	};
	assert.ok(moved("lock", { locked: false }).y > 0.07, "the red lever rises");
	assert.ok(moved("jockey", { raised: false }).y < -0.15);
	assert.ok(moved("cable", { secured: false }).length() > 0.15);
	assert.ok(moved("plug", { plugged: false }).length() > 0.3);
	assert.ok(moved("lever", { braked: true }).y > 0.1);
	// The jockey wheel stands on the road, and well above it when it is up.
	const under = () => at("jockey").y - 0.09;
	model.hitch({ ...readyForTheRoad, raised: false });
	assert.ok(Math.abs(under()) < 0.02, `${under()} m`);
	model.hitch(readyForTheRoad);
	assert.ok(under() > 0.15, `${under()} m`);
});
