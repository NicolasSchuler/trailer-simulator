import assert from "node:assert/strict";
import test from "node:test";
import type { ChallengePlan } from "../src/challenge.ts";
import { coaching } from "../src/coaching.ts";
import { type Course, route } from "../src/course.ts";
import { Pace } from "../src/pace.ts";
import { jackknifed } from "../src/parking.ts";
import { trailerProfiles } from "../src/profile.ts";
import { advance, clamp, dt, type Rig, rad } from "../src/rig.ts";
import { type Command, Session } from "../src/session.ts";

type Cue = ReturnType<typeof coaching>;
const idle: Command = { pedal: 0, turn: 0, brake: false, slow: false };

// Somebody who does only what the card says, and half a second late: drives in
// its direction, stops when it says so and turns the wheel to the mark. Whoever
// reads first keeps the hands still after every new title.
function obey(s: Session, seconds: number, done: () => boolean, reading = 0) {
	const pace = new Pace();
	const seen: Cue[] = [];
	const said: string[] = [];
	let title = "";
	let free = 0;
	for (let i = 0; i < seconds / dt && !done(); i++) {
		const live = coaching(s);
		seen.push(live);
		if (live.title !== said.at(-1)) said.push(live.title);
		const cue = seen[Math.max(0, i - Math.round(0.5 / dt))];
		if (cue.title !== title) free = i * dt + reading;
		title = cue.title;
		const way = cue.way ?? s.route.direction;
		const brake = !!cue.stop || s.speed * way < 0;
		const gap = (cue.aim ?? s.steer) - s.steer;
		const still = Math.abs(gap) < 1.4 * rad || i * dt < free;
		const command = {
			...idle,
			pedal: brake ? 0 : way,
			brake,
			turn: still ? 0 : Math.sign(gap),
		};
		s.tick(pace.follow(s, command, live.aim));
	}
	return said;
}

// Roll back from a point of the example with the wheel held at an angle.
function slip(s: Session, from: number, metres: number, degrees: number) {
	let p: Rig = s.route.path[0];
	for (const sample of s.route.path) {
		if (sample.distance > from) break;
		p = sample;
	}
	for (let way = 0; way < metres; way += 0.02)
		p = advance(p, degrees * rad, -0.02, s.d);
	s.pose = p;
	s.counter.tick(-0.01);
	s.reversed = metres;
}
// Hold a pedal and the wheel, whatever the card says.
function hold(s: Session, seconds: number, pedal: number, turn = 0) {
	const pace = new Pace();
	for (let i = 0; i < seconds / dt; i++)
		s.tick(pace.follow(s, { ...idle, pedal, turn }));
}

const place = (site: ChallengePlan["site"]): ChallengePlan => ({
	site,
	width: 8.5,
	radius: 8.5,
	seed: 0,
	crossing: "none",
});
type Mistake = [string, Course, (s: Session) => void, RegExp, ChallengePlan?];
const mistakes: Mistake[] = [
	[
		"past the opening",
		"corner",
		(s) => slip(s, s.route.turnIn, 2, 0),
		/Missed the opening/,
	],
	[
		"steered the wrong way",
		"corner",
		(s) => slip(s, s.route.turnIn - 1, 1.4, -12),
		/Trailer turning right/,
	],
	[
		"followed far too late",
		"corner",
		(s) => slip(s, s.route.follow, 1, 12),
		/Too much bend|Check the angle/,
	],
	["drove on until it folded", "corner", (s) => hold(s, 30, -1, 0.3), /./],
	[
		"forward at the start",
		"corner",
		(s) => hold(s, 2.6, 1),
		/Stop and reverse$/,
	],
	[
		"too late in a garage",
		"corner",
		(s) => slip(s, s.route.follow, 1.6, 8),
		/Reset the approach/,
		place("garage"),
	],
	[
		"forward in front of the farm",
		"corner",
		(s) => hold(s, 4, 1),
		/Stop and reverse$/,
		place("farm"),
	],
	[
		"let the trailer run away",
		"straight",
		(s) => slip(s, 2, 3, 8),
		/Reverse straight/,
	],
	[
		"rolled past the markers",
		"straight",
		(s) => slip(s, 11, 2.2, 0),
		/Past the markers/,
	],
	[
		"steered left in the first lesson",
		"point",
		(s) => slip(s, 0, 2.4, -8),
		/Trailer turning right/,
	],
	[
		"did not brake in the first lesson",
		"point",
		(s) => slip(s, 0, 4.4, 8),
		/Too much bend|Past the cones/,
	],
];

test("after one mistake, whoever does what the card says still reaches the target", () => {
	for (const [name, course, slipUp, title, plan] of mistakes)
		for (const kind of ["utility", "box", "boat"] as const) {
			const { d } = trailerProfiles[kind];
			const s = new Session(course, d, "clear", false, "off", plan);
			slipUp(s);
			const cue = coaching(s);
			assert.match(cue.title, title, `${name}, ${kind}`);
			const said = obey(s, 120, () => !!s.outcome).join(", ");
			assert.match(s.outcome, /reached/i, `${name}, ${kind}: ${said}`);
			assert.ok(s.corrections < 3, `${name}, ${kind}: ${s.corrections} times`);
		}
});

test("whoever reads for more than a second first still gets there", () => {
	for (const kind of ["utility", "box", "boat"] as const) {
		const { d } = trailerProfiles[kind];
		for (const course of ["point", "corner", "forward"] as const) {
			const s = new Session(course, d);
			const said = obey(s, 120, () => !!s.outcome, 1.2).join(", ");
			assert.equal(s.outcome, "Target reached", `${course}, ${kind}: ${said}`);
			assert.equal(s.corrections, 0, `${course}, ${kind}: ${said}`);
		}
	}
});

test("a bend at the start of Reverse straight has to be taken back", () => {
	for (const kind of ["utility", "box", "boat"] as const)
		for (const lean of [-3.5 * rad, 3.5 * rad]) {
			const { d } = trailerProfiles[kind];
			const start = () => {
				const s = new Session("straight", d);
				s.startOn(route("straight", d, lean));
				return s;
			};
			const s = start();
			const plain = new Session("straight", d).route.target;
			assert.ok(Math.abs(s.route.target.x - plain.x) < 0.01, "same markers");
			assert.ok(Math.abs(s.route.target.z - plain.z) < 0.01, "same markers");
			const mirror = lean > 0 ? /left mirror/ : /right mirror/;
			assert.match(coaching(s).detail, mirror);
			obey(s, 60, () => !!s.outcome);
			assert.equal(s.outcome, "Target reached", kind);
			// Without a hand on the wheel the bend feeds itself.
			const careless = start();
			hold(careless, 20, -1);
			assert.equal(careless.outcome, "", kind);
			assert.ok(careless.contact || Math.abs(careless.bend) > 15 * rad, kind);
		}
});

test("the coach never sends the rig forward from where it has just said reverse", () => {
	const plans = [undefined, place("driveway"), place("garage")];
	let said = 0;
	for (const [course, plan] of [
		...plans.map((plan) => ["corner", plan] as const),
		["straight", undefined] as const,
		["point", undefined] as const,
		["couple", undefined] as const,
	])
		for (const kind of ["utility", "caravan"] as const)
			for (let i = 0; i < 20; i++) {
				const { d } = trailerProfiles[kind];
				const s = new Session(course, d, "clear", false, "off", plan);
				const { path } = s.route;
				// Somewhere along the example, more or less beside it.
				const p = { ...path[Math.floor(((i * 7) % 20) * (path.length / 20))] };
				const off = (step: number) => ((i * step) % 7) / 3 - 1;
				p.x += 0.35 * off(3);
				p.yaw += 8 * rad * off(5);
				p.trailer += s.attached ? 8 * rad * off(4) : 0;
				if (i % 5 === 0) p.z -= 1 + i / 20; // in front of the start
				s.pose = p;
				s.reversed = 1;
				if (s.contactAt(p)) continue;
				for (let t = 0; t < 8 && !s.farEnough; t += dt) {
					const steerTo = s.steeringFor(s.sample, 1);
					s.tick({ ...idle, pedal: 0.6, steerTo, source: "stick" });
				}
				if (!/^Stop and reverse/.test(coaching(s).title)) continue;
				said++;
				while (s.speed) s.tick({ ...idle, brake: true });
				const { title, way } = coaching(s);
				const where = `${course}, ${plan?.site}, ${kind}, ${i}`;
				assert.notEqual(way, 1, `${where}: ${title}`);
			}
	assert.ok(said > 100, `only ${said} of the rigs came back into line`);
});

test("the mark for driving forward waits until the rig stands", () => {
	const s = new Session("corner", trailerProfiles.box.d);
	slip(s, s.route.turnIn, 1.6, 0);
	s.speed = -0.5;
	assert.equal(coaching(s).aim, null);
	assert.equal(coaching(s).stop, true);
	assert.match(coaching(s).detail, /^Stop\. Then pull forward/);
	s.speed = 0;
	assert.notEqual(coaching(s).aim, null);
	assert.equal(coaching(s).way, 1);
	assert.match(coaching(s).detail, /^Pull forward {with forward}/);
	s.speed = 0.5;
	assert.equal(coaching(s).title, "Pull forward");
	s.farEnough = true;
	assert.equal(coaching(s).title, "Stop and reverse again");
	assert.equal(coaching(s).stop, true);
});

test("the order to reverse stays until the rig has rolled back", () => {
	const s = new Session("corner", trailerProfiles.box.d);
	slip(s, s.route.turnIn, 1.6, 0);
	obey(s, 30, () => coaching(s).title === "Reverse again" && !s.speed);
	const standing = coaching(s);
	assert.equal(standing.way, -1);
	assert.match(standing.detail, /everse.*{with reverse}/);
	for (let i = 0; i < 4 / dt; i++) s.tick({ ...idle, brake: true });
	assert.deepEqual(coaching(s), standing);
	hold(s, 0.6, -1);
	assert.equal(coaching(s).title, "Reverse again");
	hold(s, 1.5, -1);
	assert.notEqual(coaching(s).title, "Reverse again");
	// It names the bend as it is: nobody learns what "in line" looks like from
	// a trailer at an angle.
	s.farEnough = true;
	s.speed = 0.5;
	s.pose = { ...s.route.path[600] };
	assert.ok(s.bend > 15 * rad);
	assert.doesNotMatch(coaching(s).detail, /in line/);
});

test("a contact says which way leads out of it", () => {
	const s = new Session("corner", trailerProfiles.box.d);
	s.contact = jackknifed;
	s.blockedDirection = -1;
	assert.match(coaching(s).detail, /^Pull forward {with forward}/);
	assert.notEqual(coaching(s).aim, null);
	s.contact = "Car at the kerb";
	s.blockedDirection = 1;
	assert.match(coaching(s).detail, /reverse {with reverse}/);
	assert.equal(coaching(s).way, -1);
});

test("the mark brings a crooked car to the coupling", () => {
	for (const [yaw, side] of [
		[-1.5, 0],
		[6, 0.3],
		[0, -0.5],
	]) {
		const s = new Session("couple", trailerProfiles.box.d);
		s.pose = {
			...s.pose,
			x: s.pose.x + side,
			yaw: clamp(s.pose.yaw + yaw * rad, -1, 1),
		};
		obey(s, 60, () => s.nearHitch && !s.speed);
		assert.ok(s.nearHitch, `${yaw}°, ${side} m: ${s.contact}`);
	}
});
