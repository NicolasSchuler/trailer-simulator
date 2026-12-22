import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import type { Transmission } from "../src/drivetrain.ts";
import { trailerProfiles } from "../src/profile.ts";
import { dt, rad, type TrailerType } from "../src/rig.ts";
import { type Command, Session } from "../src/session.ts";

// Reference drives recorded from the simulation. The same commands must give
// the same motion on every machine and after every refactoring. When a change
// to the physics is intended, run `npm run test:golden` and review the diff.
const file = new URL("./golden/manoeuvres.json", import.meta.url);
const updating = process.env.UPDATE_GOLDEN === "1";
const digits = 6;
const tolerance = 2 * 10 ** -digits;

interface Drive {
	trailer: TrailerType;
	seconds: number;
	grip?: number;
	grade?: number;
	transmission?: Transmission;
	prepare?: (s: Session) => void;
	command: (t: number) => Partial<Command>;
}

const idle: Command = { pedal: 0, brake: false, slow: false, turn: 0 };
// Steer into a bend, hold it, follow the trailer and straighten up again.
const weave = (t: number) =>
	t < 2 ? 0 : t < 2.6 ? 1 : t < 5 ? 0 : t < 6 ? -1 : 0;

const drives: Record<string, Drive> = {
	"assisted reverse, box": {
		trailer: "box",
		seconds: 12,
		command: (t) => ({ pedal: t < 10 ? -1 : 0, turn: weave(t) }),
	},
	"assisted reverse, caravan in rain": {
		trailer: "caravan",
		seconds: 12,
		grip: 0.68,
		command: (t) => ({ pedal: -0.8, turn: weave(t), brake: t > 9 }),
	},
	"assisted forward, horse trailer uphill": {
		trailer: "horse",
		seconds: 10,
		grade: 6,
		command: (t) => ({ pedal: t < 8 ? 1 : 0, turn: weave(t) * 0.5 }),
	},
	"creep with an unbraked trailer": {
		trailer: "utility",
		seconds: 10,
		command: (t) => ({ pedal: -1, slow: true, turn: -weave(t) }),
	},
	"automatic, drive then brake": {
		trailer: "covered",
		seconds: 10,
		transmission: "automatic",
		prepare: (s) => {
			s.dynamics.select(4, 0, true, false);
		},
		command: (t) => ({ pedal: t < 5 ? 0.7 : 0, brake: t > 7 }),
	},
	"manual, first gear pull-away": {
		trailer: "box",
		seconds: 8,
		transmission: "manual",
		prepare: (s) => {
			s.dynamics.select(3, 0, false, true);
			s.dynamics.select(5, 0, false, true);
		},
		command: (t) => ({ pedal: 0.45, slow: t < 0.6 }),
	},
	"manual, reverse in rain": {
		trailer: "caravan",
		seconds: 8,
		grip: 0.68,
		transmission: "manual",
		prepare: (s) => {
			s.dynamics.select(2, 0, false, true);
			s.dynamics.select(5, 0, false, true);
		},
		command: (t) => ({ pedal: t < 6 ? -1 : 0, slow: t < 0.6 || t > 6 }),
	},
};

function drive({
	trailer,
	seconds,
	grip,
	grade,
	transmission,
	prepare,
	command,
}: Drive) {
	const s = new Session("straight", trailerProfiles[trailer].d);
	// Follow the motion alone. Finish marks and cones have their own tests.
	s.contactAt = () => "";
	s.pose = { x: 0, z: 0, yaw: 4 * rad, trailer: 4 * rad };
	s.dynamics.setupTransmission(transmission ?? "assisted");
	if (grip) s.dynamics.grip = grip;
	if (grade) s.dynamics.grade = grade;
	prepare?.(s);
	const rows: number[][] = [];
	const every = Math.round(0.5 / dt);
	for (let i = 0; i <= seconds / dt; i++) {
		s.tick({ ...idle, ...command(i * dt) });
		s.outcome = "";
		if (i % every) continue;
		const { x, z, yaw } = s.pose;
		const d = s.dynamics;
		rows.push(
			[
				x,
				z,
				yaw,
				s.bend,
				s.speed,
				s.steer,
				d.hitchForce / 1000,
				d.pitch,
				d.roll,
				d.rpm / 1000,
			].map((v) => Number(v.toFixed(digits))),
		);
	}
	return rows;
}

test("golden drives reproduce the recorded motion", () => {
	const actual = Object.fromEntries(
		Object.entries(drives).map(([name, d]) => [name, drive(d)]),
	);
	if (updating) {
		const text = Object.entries(actual).map(
			([name, rows]) =>
				`\t${JSON.stringify(name)}: [\n${rows.map((r) => `\t\t${JSON.stringify(r).replaceAll(",", ", ")}`).join(",\n")}\n\t]`,
		);
		writeFileSync(file, `{\n${text.join(",\n")}\n}\n`);
		return;
	}
	const expected: Record<string, number[][]> = JSON.parse(
		readFileSync(file, "utf8"),
	);
	assert.deepEqual(Object.keys(actual), Object.keys(expected));
	for (const [name, rows] of Object.entries(expected)) {
		assert.equal(actual[name].length, rows.length, name);
		rows.forEach((row, i) => {
			row.forEach((value, j) => {
				const got = actual[name][i][j];
				assert.ok(
					Math.abs(got - value) <= tolerance,
					`${name}, ${(i / 2).toFixed(1)} s, column ${j}: ${got} instead of ${value}`,
				);
			});
		});
	}
});

test("a golden drive repeats exactly within one process", () => {
	const example = drives["assisted reverse, box"];
	assert.deepEqual(drive(example), drive(example));
});
