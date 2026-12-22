import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { coffeeGlass } from "../src/coffee.ts";
import { Cup } from "../src/cup.ts";

function dashboard() {
	const car = new T.Group();
	const show = coffeeGlass(car);
	const coffee = car.getObjectByName("Coffee");
	assert.ok(coffee instanceof T.Mesh);
	const corners: T.BufferAttribute = coffee.geometry.getAttribute("position");
	// Height of the surface at the rim, some way to the right and to the back
	const surface = (right: number, back: number) => {
		let best = 0,
			height = 0;
		for (let i = 0; i < corners.count; i++) {
			const far = corners.getX(i) * right + corners.getZ(i) * back;
			if (far < best - 1e-9 || corners.getY(i) < height) continue;
			best = far;
			height = corners.getY(i);
		}
		return height;
	};
	return { car, show, surface };
}
function pushed(longitudinal: number, lateral: number) {
	const cup = new Cup();
	for (let i = 0; i < 240; i++) cup.step(longitudinal, lateral, 1 / 120);
	return cup;
}

test("the coffee on the dashboard leans away from every push", () => {
	const { show, surface } = dashboard();
	show(pushed(2, 0));
	assert.ok(surface(0, 1) > surface(0, -1) + 0.008, "back when speeding up");
	show(pushed(-2, 0));
	assert.ok(surface(0, -1) > surface(0, 1) + 0.008, "forward when braking");
	show(pushed(0, 2));
	assert.ok(surface(-1, 0) > surface(1, 0) + 0.008, "left in a right bend");
	show(new Cup());
	assert.ok(Math.abs(surface(1, 0) - surface(-1, 0)) < 1e-9);
});

test("the glass holds what is left and only stands there on the open road", () => {
	const { car, show, surface } = dashboard();
	const [glass] = car.children;
	const cup = new Cup();
	show(cup);
	const full = surface(1, 0);
	cup.level = 0.4;
	show(cup);
	assert.ok(surface(1, 0) < full - 0.03);
	// Coffee that sloshes stays inside the glass, even far beyond spilling.
	Object.assign(cup, { level: 1, tiltAhead: 3, tiltSide: -3 });
	show(cup);
	assert.ok(surface(1, 1) <= 0.0821);
	assert.equal(glass.visible, true);
	show(undefined);
	assert.equal(glass.visible, false);
});
