import assert from "node:assert/strict";
import test from "node:test";
import { type CarType, cars } from "../src/cars.ts";
import { referenceRun } from "../src/preferences.ts";
import { carDimensions, trailerProfiles } from "../src/profile.ts";
import type { TrailerType } from "../src/rig.ts";
import {
	fromAbove,
	kilograms,
	licence,
	manner,
	testRig,
	weightCheck,
} from "../src/towing.ts";

const carTypes = Object.keys(cars) as CarType[];
const trailerTypes = Object.keys(trailerProfiles) as TrailerType[];
const pair = (car: CarType, type: TrailerType) => ({
	...trailerProfiles[type].d,
	...carDimensions(car),
});
const driven = (car: CarType, type: TrailerType) => {
	const d = pair(car, type);
	return { d, ...referenceRun(d, 1) };
};

test("a braked trailer may weigh what the car's papers allow", () => {
	for (const car of carTypes)
		for (const type of trailerTypes.filter(
			(t) => trailerProfiles[t].d.braked,
		)) {
			const d = pair(car, type);
			const { allowed, share, title, text } = weightCheck(d);
			const over = d.mass - cars[car].towLimit;
			assert.equal(allowed, over <= 0, `${car} with ${type}`);
			assert.ok(text.includes(kilograms(d.mass)));
			if (allowed) {
				assert.equal(share, d.mass / cars[car].towLimit);
				assert.ok(text.includes(kilograms(cars[car].towLimit)));
			} else {
				assert.match(title, /Too heavy/);
				assert.match(text, /field O\.1/);
				assert.ok(text.includes(`${kilograms(over)} more`));
			}
		}
	// The table offers both answers, so the check is worth a look.
	assert.equal(weightCheck(pair("estate", "transporter")).allowed, false);
	assert.equal(weightCheck(pair("pickup", "transporter")).allowed, true);
});

test("without a brake a trailer may weigh half the car, and never over 750 kg", () => {
	for (const car of carTypes) {
		const d = { ...pair(car, "box"), braked: false };
		const most = car === "hatch" ? 710 : 750;
		assert.equal(weightCheck({ ...d, mass: most }).allowed, true);
		const { allowed, text } = weightCheck({ ...d, mass: most + 1 });
		assert.equal(allowed, false);
		assert.match(text, /1 kg more than it may weigh without a brake/);
		assert.match(text, /field O\.2/);
	}
});

test("the garage names the licence a pair needs and what the BE test asks for", () => {
	const school = pair("estate", "box");
	assert.match(licence(school), /^Class B is enough while .* 3,500 kg/);
	assert.match(licence({ ...school, mass: 2000 }), /^You need B96 at least/);
	assert.match(licence({ ...school, mass: 2700 }), /^You need class BE/);
	assert.match(
		licence({ ...school, carMass: 2800, mass: 1500 }),
		/^You need class BE/,
	);
	const small = { ...school, mass: 600, braked: false };
	assert.match(licence(small), /no more than 750 kg/);
	// The school's own pair has to be one that the test accepts.
	assert.match(testRig(school), /^Right for the BE test if .* 1,300 kg/);
	assert.match(
		testRig(small),
		/no brake of its own, it weighs less than 800 kg/,
	);
	assert.match(testRig(pair("estate", "boat")), /no closed body/);
	assert.match(testRig(pair("hatch", "horse")), /too heavy for this car/);
});

test("the comparison names what a learner notices first", () => {
	const school = driven("estate", "box");
	const compared = (car: CarType, type: TrailerType) =>
		manner(driven(car, type), school, "the box");
	assert.equal(compared("estate", "box"), "Bends much like the box.");
	assert.match(compared("estate", "utility"), /^Bends faster than the box/);
	assert.match(compared("estate", "boat"), /^Bends more slowly than the box/);
	assert.match(compared("pickup", "box"), /The car needs more room to turn/);
	for (const car of carTypes)
		for (const type of trailerTypes) {
			const sentences = compared(car, type).match(/[^.]+\./g) ?? [];
			assert.ok(sentences.length <= 3, `${car} with ${type}`);
		}
});

test("the drawing turns each trailer by its own bend", () => {
	const [now, known] = [driven("van", "caravan"), driven("estate", "box")];
	const turns = [...fromAbove(now, known).matchAll(/rotate\(([\d.]+)\)/g)];
	assert.deepEqual(
		turns.map(([, angle]) => angle),
		[known, now].map(({ bend }) => bend.toFixed(1)),
	);
});
