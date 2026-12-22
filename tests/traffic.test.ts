import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { inside } from "../src/course.ts";
import { DriveLog, stopLine } from "../src/drive.ts";
import { blocked, mirrors, overlaps, parkedCars } from "../src/parking.ts";
import { trailerProfiles } from "../src/profile.ts";
import { body, carOf, dt, outline, type Rig, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";
import { actorFootprint, Encounter, type RoadUsers } from "../src/traffic.ts";

const east = Math.PI / 2;
const stop: Rig = { x: -9.35, z: 1.75, yaw: east, trailer: east };
const modes = ["traffic", "crossing", "mixed"] as const;

function town(mode: RoadUsers) {
	const session = new Session("drive", standard, "parked", false, mode);
	session.pose = stop;
	session.toggleIndicator(-1);
	return session;
}

function simulate(s: Session, seconds: number, look = 0, pedal = 0) {
	s.look = look;
	for (let i = 0; i < Math.round(seconds / dt); i++)
		s.tick({ pedal, turn: 0, brake: !pedal, slow: false });
}

test("town traffic must be allowed to pass even if the driver looked both ways early", () => {
	for (const mode of modes) {
		const s = town(mode);
		simulate(s, 0.5, -east);
		simulate(s, 0.5, east);
		assert.equal(s.log.stopped, true);
		assert.equal(s.log.left || s.log.right, false);
		assert.ok(s.encounter.advice);
		assert.ok(s.encounter.moving);
		simulate(s, 1.8, 0, 1);
		assert.ok(s.failed);
		assert.match(s.outcome, /wait for the (cyclist|pedestrian|car)/i);
	}
	const early = town("mixed");
	simulate(early, 1.6, 0, 1);
	assert.match(early.outcome, /without stopping/i);
});

test("clearing the crossing requires two new stationary checks, then the driver can move", () => {
	for (const mode of modes) {
		const blind = town(mode);
		simulate(blind, 0.5, -east);
		simulate(blind, 9.5);
		assert.match(blind.encounter.advice, /again/);
		simulate(blind, 0.3, east);
		simulate(blind, 1.8, 0, 1);
		assert.match(blind.outcome, /both directions/i);
		const s = town(mode);
		simulate(s, 10);
		simulate(s, 0.3, -east);
		simulate(s, 0.3, east);
		assert.equal(s.encounter.advice, "");
		simulate(s, 1.8, 0, 1);
		assert.ok(s.log.entered && !s.outcome);
	}
});

test("every trailer profile can wait and proceed, with users starting only once", () => {
	for (const { d } of Object.values(trailerProfiles)) {
		const s = new Session("drive", d, "tight", true, "mixed");
		s.toggleIndicator(-1);
		const initial = s.encounter.actors;
		for (
			let i = 0;
			i < 20 / dt &&
			s.pose.x + body(d).carFront < stopLine.x - 1.1 &&
			!s.outcome;
			i++
		)
			simulate(s, dt, 0, 1);
		assert.equal(s.encounter.actors, initial);
		simulate(s, 11);
		assert.ok(s.log.stopped && !s.outcome);
		simulate(s, 0.25, -east);
		simulate(s, 0.25, east);
		simulate(s, 1.8, 0, 1);
		assert.ok(s.log.entered && !s.outcome, d.trailerType);
	}
});

test("a snapshot is independent, a restart restores the approach and non-town routes remain clear", () => {
	const s = town("mixed");
	const initial = s.encounter.actors;
	simulate(s, 2.4);
	const prior = s.encounter.copy();
	const frames = structuredClone(prior.actors);
	simulate(s, 1.2);
	assert.deepEqual(prior.actors, frames);
	const log = Object.assign(new DriveLog(), { stopped: true });
	for (let i = 0; i < 144; i++) prior.step(stop, standard, 0, log, dt);
	assert.deepEqual(prior.actors, s.encounter.actors);
	// Continue the actual attempt, then return to the first recorded
	// position. The moving actors and side checks must seek with it.
	simulate(s, 6.4);
	simulate(s, 0.2, -east);
	simulate(s, 0.2, east);
	simulate(s, 1.1, 0, 1);
	const oldest = s.history[0];
	assert.ok(oldest && s.log.entered);
	s.rewind();
	assert.deepEqual(s.encounter.actors, oldest.encounter.actors);
	assert.equal(s.log.entered, false);
	assert.deepEqual(town("mixed").encounter.actors, initial);
	assert.equal(town("off").encounter.actors.length, 0);
	assert.equal(
		new Session("corner", standard, "tight", true, "mixed").encounter.actors
			.length,
		0,
	);
});

test("actors clear one another, parked vehicles and kerbs, and stop before the barriers", () => {
	const b = body(standard);
	for (const layout of ["clear", "parked", "tight"] as const) {
		const cars = parkedCars("drive", layout);
		const others = new Encounter("mixed", layout);
		const log = Object.assign(new DriveLog(), { stopped: true });
		let previous = others.actors;
		for (let i = 0; i < 1200; i++) {
			assert.equal(others.step(stop, standard, 0, log, 2 * dt), "");
			const [car, rider, person] = others.actors;
			for (const [j, actor] of others.actors.entries()) {
				assert.ok(
					Math.hypot(actor.x - previous[j].x, actor.z - previous[j].z) < 0.11,
				);
				assert.ok(actor.travel >= previous[j].travel);
			}
			previous = others.actors;
			assert.equal(
				blocked({ ...car, trailer: car.yaw }, standard, cars, false),
				"",
			);
			const bike = actorFootprint(rider);
			assert.ok(bike.every(inside) && actorFootprint(car).every(inside));
			for (const obstacle of cars) {
				assert.ok(
					!overlaps(
						bike,
						outline(obstacle, carOf(standard).width, b.carFront, b.carBack),
					),
				);
				assert.ok(!overlaps(bike, mirrors(obstacle, standard)));
			}
			const walker = actorFootprint(person);
			assert.ok(
				!overlaps(walker, bike) &&
					!overlaps(walker, actorFootprint(car)) &&
					!overlaps(bike, actorFootprint(car)),
			);
		}
		assert.equal(others.moving, false);
		assert.ok(others.actors.every((a) => a.speed === 0));
	}
});

test("after a gap opens the road users still have collision footprints", () => {
	const others = new Encounter("mixed");
	const log = Object.assign(new DriveLog(), { stopped: true });
	others.step(stop, standard, 0, log, 9.3);
	log.entered = true;
	for (const actor of others.actors) {
		const contact = others.step(
			{ ...actor, trailer: actor.yaw },
			standard,
			0,
			log,
			dt,
		);
		assert.equal(contact, `Contact with the ${actor.kind}.`);
	}
});

test("the three moving meshes follow recorded poses and seek without a second animation clock", async () => {
	// Construct the real meshes in Node. Only the car paint textures require a canvas.
	const noop = () => {};
	const context = {
		createRadialGradient: () => ({ addColorStop: noop }),
		beginPath: noop,
		fill: noop,
		stroke: noop,
		fillRect: noop,
		fillText: noop,
		arc: noop,
	};
	const mock = !("document" in globalThis);
	if (mock)
		Object.assign(globalThis, {
			document: { createElement: () => ({ getContext: () => context }) },
		});
	try {
		const { roadUserModels } = await import("../src/traffic-models.ts");
		const scene = new T.Scene();
		const draw = roadUserModels(scene);
		const s = town("mixed");
		simulate(s, 3.8);
		const frame = s.encounter.actors;
		draw(frame);
		assert.equal(scene.children.length, 3);
		for (const actor of frame) {
			const model = scene.getObjectByName(actor.kind);
			assert.ok(model?.visible);
			assert.equal(model.position.x, actor.x);
			assert.equal(model.position.z, actor.z);
		}
		const pose = () => {
			scene.updateMatrixWorld(true);
			const transforms: number[] = [];
			scene.traverseVisible((node) => {
				if (node instanceof T.Mesh)
					transforms.push(...node.matrixWorld.elements);
			});
			assert.ok(transforms.every(Number.isFinite));
			return transforms;
		};
		const recorded = pose();
		simulate(s, 0.5);
		draw(s.encounter.actors);
		assert.notDeepEqual(pose(), recorded);
		draw([]);
		assert.equal(pose().length, 0);
		draw(frame);
		assert.deepEqual(pose(), recorded);
		assert.equal(scene.children.length, 3);
	} finally {
		if (mock) Reflect.deleteProperty(globalThis, "document");
	}
});
