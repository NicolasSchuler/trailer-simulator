import assert from "node:assert/strict";
import test from "node:test";
import { clickWithEveryFinger } from "../src/touch.ts";

test("the second thumb can press a button while the first one is busy", (t) => {
	let presses = 0;
	const button = { click: () => presses++, closest: () => button };
	const road = { closest: () => null };
	// The button is on the left and the road on the right.
	const page = Object.assign(new EventTarget(), {
		elementFromPoint: (x: number) => (x < 100 ? button : road),
	});
	const { document } = globalThis;
	Object.assign(globalThis, { document: page });
	t.after(() => Object.assign(globalThis, { document }));
	clickWithEveryFinger();
	const finger = (
		type: string,
		clientX: number,
		{ pointerId = 2, isPrimary = false } = {},
	) => {
		const event = new Event(type);
		Object.defineProperty(event, "target", {
			value: page.elementFromPoint(clientX),
		});
		const at = { pointerId, isPrimary, clientX, clientY: 0 };
		page.dispatchEvent(Object.assign(event, at));
	};

	finger("pointerdown", 50);
	assert.equal(presses, 0);
	finger("pointerup", 50);
	assert.equal(presses, 1);
	// The browser itself clicks for the first finger.
	finger("pointerdown", 50, { pointerId: 1, isPrimary: true });
	finger("pointerup", 50, { pointerId: 1, isPrimary: true });
	assert.equal(presses, 1);
	// Slid off, came from elsewhere, or was taken over by a scroll.
	finger("pointerdown", 50);
	finger("pointerup", 150);
	finger("pointerdown", 150);
	finger("pointerup", 50);
	finger("pointerdown", 50);
	finger("pointercancel", 50);
	finger("pointerup", 50);
	assert.equal(presses, 1);
	// Two of them at the same time count for themselves.
	finger("pointerdown", 50, { pointerId: 3 });
	finger("pointerdown", 50, { pointerId: 4 });
	finger("pointerup", 50, { pointerId: 4 });
	finger("pointerup", 50, { pointerId: 3 });
	assert.equal(presses, 3);
});
