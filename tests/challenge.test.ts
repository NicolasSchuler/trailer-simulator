import assert from "node:assert/strict";
import test from "node:test";
import {
	Challenge,
	type ChallengePlan,
	sites,
	streetX,
} from "../src/challenge.ts";
import { clearance } from "../src/clearance.ts";
import { coaching } from "../src/coaching.ts";
import { trailerProfiles } from "../src/profile.ts";
import {
	advance,
	axle,
	body,
	dt,
	handwheelDegrees,
	lock,
	rad,
} from "../src/rig.ts";
import { Session } from "../src/session.ts";

const first: ChallengePlan = {
	site: "driveway",
	width: 8.5,
	radius: 8.5,
	seed: 0,
	crossing: "none",
};
const venues = Object.keys(sites) as ChallengePlan["site"][];
const standard = trailerProfiles.box.d;
const idle = { turn: 0, brake: false, pedal: 0, slow: false };
function attempt(plan: ChallengePlan) {
	return new Session("corner", standard, "tight", false, "off", plan);
}

test("all reversing sites remain reachable across three layouts and five rigs with extended mirrors", () => {
	for (const site of venues)
		for (const { d } of Object.values(trailerProfiles))
			for (const [width, radius, seed] of [
				[7.7, 7.6, 1175],
				[8.5, 8.5, 0],
				[9.6, 9.6, 3278128],
			]) {
				const plan = { site, width, radius, seed, crossing: "none" } as const;
				const ch = new Challenge(plan, { ...d, extendedMirrors: true });
				const { path, turnIn, follow, align } = ch.route;
				assert.ok(turnIn < follow && follow < align);
				for (let i = 0; i < path.length; i += 7) {
					const p = path[i];
					assert.ok(Math.abs(p.steer) < lock);
					assert.equal(ch.contact(p), "", ch.id);
					if (i + 1 < path.length) {
						const next = advance(p, p.steer, -0.02, d);
						const compare = path[i + 1];
						assert.ok(
							Math.hypot(next.x - compare.x, next.z - compare.z) < 1e-8,
						);
						assert.ok(Math.abs(next.trailer - compare.trailer) < 1e-8);
					}
				}
				const end = path[path.length - 1];
				assert.ok(ch.result(end).done, ch.id);
				assert.ok(!ch.result({ ...end, z: end.z + 0.41 }).done);
				assert.ok(!ch.result({ ...end, x: end.x + ch.side * 0.81 }).done);
				assert.ok(!ch.result({ ...end, yaw: end.yaw + 7 * rad }).done);
			}
});

test("restarting preserves the shuffled geometry and the blind-side approach mirrors the left turn", () => {
	const plan = { ...first, seed: 2026 };
	const a = attempt(plan),
		b = attempt(plan),
		other = attempt({ ...plan, seed: 873 });
	assert.deepEqual(a.pose, b.pose);
	assert.notEqual(a.pose.yaw, other.pose.yaw);
	assert.notEqual(a.pose.x, other.pose.x);
	assert.notEqual(a.bend, other.bend);
	const blind = attempt({ ...plan, site: "blind" });
	for (let i = 0; i < a.route.path.length; i += 11) {
		const p = a.route.path[i],
			q = blind.route.path[i];
		assert.ok(Math.abs(p.x + q.x - streetX * 2) < 1e-8);
		assert.equal(p.trailer, -q.trailer);
		assert.equal(p.steer, -q.steer);
	}
	assert.equal(blind.canDemo, false);
	assert.equal(blind.parkedVehicles.length, 0);
	assert.equal(attempt({ ...plan, site: "parking" }).parkedVehicles.length, 2);
});

test("clearance and contacts use the real gate, parked-car and extended mirror outlines", () => {
	for (const site of venues) {
		const s = attempt({ ...first, site });
		const end = s.route.path[s.end];
		s.pose = end;
		assert.ok(!s.contactAt(s.pose));
		const measured = clearance(s).distance;
		assert.ok(measured !== null && measured > 0.2 && measured < 1.6);
		const toward = { ...end, z: end.z + 1.09 };
		assert.ok(s.contactAt(toward));
		s.pose = toward;
		assert.equal(clearance(s).distance, 0);
	}
	const site = { ...first, site: "farm" } as const;
	const narrow = new Challenge(site, standard);
	const wide = new Challenge(site, { ...standard, extendedMirrors: true });
	const last = narrow.route.path.at(-1);
	assert.ok(last);
	const shifted = { ...last, z: last.z + 0.26 };
	assert.equal(narrow.contact(shifted), "");
	assert.equal(wide.contact(shifted), "Mirror at farm fence");
});

test("keyboard turns and stop prompts work through the sighted and blind entrances, including crossing traffic", () => {
	for (const [index, site] of venues.entries())
		for (const slow of [true, false]) {
			const plan: ChallengePlan = {
				...first,
				site,
				width: 7.7,
				radius: 7.6,
				crossing: index % 2 ? "pedestrian" : "cyclist",
				seed: 17392,
			};
			const s = new Session(
				"corner",
				{ ...trailerProfiles.caravan.d, extendedMirrors: true },
				"clear",
				false,
				"off",
				plan,
			);
			let crossed = false,
				stopped = false;
			for (let i = 0; i < 115 / dt && !s.outcome && !s.contact; i += 24) {
				const cue = coaching(s);
				assert.ok(cue.part !== -1, cue.title);
				const brake = cue.aim === null;
				const error =
					handwheelDegrees(cue.aim ?? s.steer) - handwheelDegrees(s.steer);
				const turn = Math.abs(error) < 25 ? 0 : Math.sign(error);
				if (s.encounter.moving) {
					assert.ok(brake);
					crossed = true;
					if (s.speed === 0) stopped = true;
				}
				for (let j = 0; j < 24; j++)
					s.tick({ pedal: brake ? 0 : -1, brake, slow, turn });
			}
			assert.ok(crossed && stopped, site);
			assert.equal(s.outcome, "Target reached", s.contact || site);
			assert.equal(s.strikes, 0);
			assert.equal(s.speed, 0);
		}
});

test("moving into a crossing person ends the attempt even in Guided, once per impact", () => {
	const s = attempt({ ...first, crossing: "pedestrian" });
	const actor = s.encounter.actors[0];
	s.encounter.actors = [{ ...actor, travel: (first.width + 1.46) / 2, z: 0 }];
	s.pose = {
		x:
			actor.x +
			0.3002 +
			body(standard).boxBack +
			standard.drawbar +
			standard.overhang,
		z: 0,
		yaw: Math.PI / 2,
		trailer: Math.PI / 2,
	};
	assert.ok(axle(s.pose, standard).x > actor.x);
	assert.equal(s.contactAt(s.pose), "");
	s.speed = -0.55;
	s.dynamics.reset(s.speed);
	s.tick({ ...idle, pedal: -1 });
	assert.equal(s.outcome, "Contact with pedestrian");
	assert.ok(s.failed);
	assert.equal(s.speed, 0);
	for (let i = 0; i < 60; i++) s.tick(idle);
	assert.equal(s.strikes, 1);
});

test("a crossing road user can also contact a stationary trailer", () => {
	const s = attempt({ ...first, crossing: "cyclist" });
	const actor = s.encounter.actors[0];
	s.pose = {
		x: actor.x + standard.drawbar + standard.overhang,
		z: 0,
		yaw: Math.PI / 2,
		trailer: Math.PI / 2,
	};
	assert.equal(s.contactAt(s.pose), "");
	for (let i = 0; i < 6 / dt && !s.outcome; i++) s.tick(idle);
	assert.equal(s.outcome, "Contact with cyclist");
	assert.equal(s.strikes, 1);
});
