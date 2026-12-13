import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { standard } from "../src/rig.ts";

test("the correct amber lens is visible from each inspection angle and both mirrors", async () => {
	// Only the shape and material identities matter here. Skip rasterising
	// cosmetic textures while constructing the real vehicle meshes in Node.
	const noop = () => {};
	const context = {
		createRadialGradient: () => ({ addColorStop: noop }),
		fillRect: noop,
		fillText: noop,
		fill: noop,
		stroke: noop,
		arc: noop,
		beginPath: noop,
		moveTo: noop,
		lineTo: noop,
	};
	const scene = new T.Scene();
	async function build() {
		const mockCanvas = !("document" in globalThis);
		if (mockCanvas)
			Object.assign(globalThis, {
				document: { createElement: () => ({ getContext: () => context }) },
			});
		try {
			const { vehicles } = await import("../src/vehicles.ts");
			return vehicles(scene, standard);
		} finally {
			if (mockCanvas) Reflect.deleteProperty(globalThis, "document");
		}
	}
	const rig = await build();
	rig.boxTrailer.position.z = standard.overhang + standard.drawbar;
	scene.updateMatrixWorld(true);
	const meshes: T.Mesh[] = [];
	scene.traverse((part) => {
		if (part instanceof T.Mesh) meshes.push(part);
	});

	for (const side of [-1, 1]) {
		const key = side < 0 ? "left" : "right";
		const point = (x: number, y: number, z: number) =>
			new T.Vector3(side * x, y, z);
		const check = (
			view: string,
			from: T.Vector3,
			to: T.Vector3,
			lamps = rig.carLamps,
		) => {
			const ray = new T.Raycaster(from, to.sub(from).normalize());
			const first = ray.intersectObjects(meshes, false)[0]?.object;
			assert.ok(
				first instanceof T.Mesh && first.material === lamps[key],
				`${key} ${view}`,
			);
		};
		check("front", point(0.73, 0.62, -6), point(0.73, 0.62, -3.55));
		check("rear", point(0.71, 0.88, 2), point(0.71, 0.88, 0.86));
		check("repeater", point(3, 1.05, -2.14), point(1.164, 1.041, -2.14));
		check("mirror", point(1.14, 1.077, -2.02), point(0.914, 0.933, 0.6));
		if (side < 0)
			check("lean", point(1.194, 1.41, -1.074), point(0.914, 0.933, 0.6));
		check(
			"trailer",
			point(0.85, 0.471, 8),
			point(0.85, 0.471, 5.55),
			rig.trailerLamps,
		);
	}
});
