import * as T from "three";
import type { Cup } from "./cup.ts";
import { finishes, glass, weld } from "./finishes.ts";
import { clamp } from "./rig.ts";
import { cylinder, group, mesh } from "./shapes.ts";

// A glass of milk coffee in a holder on the dashboard. Through the glass the
// driver sees the surface lean with every push. A puddle shows what went over
// the rim. All sizes are in metres, measured from the dashboard.
const radius = 0.031,
	bottom = 0.009,
	full = 0.06, // height of the coffee in a full glass
	rim = 0.082;
const around = 40; // corners of every circle

const circle = Array.from({ length: around }, (_, i) => {
	const t = (2 * Math.PI * i) / around;
	return { x: Math.cos(t), z: Math.sin(t) };
});

// One wall around the coffee and its surface, which has corners of its own.
function drink() {
	const wall = new T.Color("#80502c"),
		foam = new T.Color("#dcbc95");
	const foot = circle.map(({ x, z }) => [x * radius, bottom, z * radius]);
	const sides = circle.map(({ x, z }) => [x, 0, z]);
	const index = circle.flatMap((_, i) => {
		const next = (i + 1) % around,
			top = around + i,
			edge = 2 * around;
		return [
			...[next, i, top, next, top, around + next],
			...[edge + i, 3 * around, edge + next],
		];
	});
	const geo = new T.BufferGeometry();
	const set = (name: string, rows: number[][]) =>
		geo.setAttribute(name, new T.Float32BufferAttribute(rows.flat(), 3));
	set("position", [...foot, ...foot, ...foot, [0, bottom, 0]]);
	set("normal", [...sides, ...sides, ...sides, [0, 1, 0]]);
	set("color", [
		...Array(2 * around).fill(wall.toArray()),
		...Array(around + 1).fill(foam.toArray()),
	]);
	geo.setIndex(index);
	return geo;
}

// Pushing the car forward raises the coffee at the back, a bend to the right
// raises it on the left.
function pour(geo: T.BufferGeometry, { level, tiltAhead, tiltSide }: Cup) {
	const position = geo.getAttribute("position"),
		normal = geo.getAttribute("normal");
	const heightAt = (x: number, z: number) =>
		bottom +
		clamp(full * level - tiltSide * x + tiltAhead * z, 0.002, rim - bottom);
	const up = new T.Vector3(tiltSide, 1, -tiltAhead).normalize();
	for (let i = around; i <= 3 * around; i++)
		position.setY(i, heightAt(position.getX(i), position.getZ(i)));
	for (let i = 2 * around; i <= 3 * around; i++)
		normal.setXYZ(i, up.x, up.y, up.z);
	position.needsUpdate = normal.needsUpdate = true;
}

export function coffeeGlass(parent: T.Object3D) {
	const root = group(parent, 0.335, -0.302, -0.815);
	const still = group(root);
	cylinder(still, finishes.coarse, 0, 0.008, 0, 0.041, 0.016, around);
	cylinder(still, finishes.satin, 0, 0.0165, 0, 0.0385, 0.001, around);
	const profile = [
		[0.001, 0.004],
		[0.0335, 0.004],
		[0.0345, rim],
		[0.0325, rim + 0.001],
		[0.0315, bottom],
		[0.001, bottom - 0.0005],
	].map(([r, y]) => new T.Vector2(r, y));
	mesh(still, new T.LatheGeometry(profile, around), glass.clear, 0, 0, 0);
	const handle = new T.TorusGeometry(0.0175, 0.0035, 8, 20, Math.PI);
	mesh(still, handle, glass.clear, 0.0335, 0.046, 0).rotation.z = -Math.PI / 2;
	weld(still, { spinning: true });

	const coffee = drink();
	const milky = new T.MeshStandardMaterial({
		vertexColors: true,
		roughness: 0.32,
	});
	const content = mesh(root, coffee, milky, 0, 0, 0);
	content.name = "Coffee";
	// The bounds would have to follow the surface. The glass is always in view.
	content.frustumCulled = false;
	// Spilt coffee never stays round.
	const outline = circle.map(({ x, z }, i) => {
		const t = (2 * Math.PI * i) / around;
		const far = 1 + 0.13 * Math.sin(3 * t + 0.8) + 0.08 * Math.sin(5 * t);
		return new T.Vector2(x * far, z * far);
	});
	const puddle = mesh(
		root,
		new T.ShapeGeometry(new T.Shape(outline)),
		new T.MeshStandardMaterial({
			color: "#2c190d",
			roughness: 0.34,
			polygonOffset: true,
			polygonOffsetFactor: -2,
		}),
		0.004,
		0.0015,
		0.006,
	);
	puddle.rotation.x = -Math.PI / 2;
	return (cup: Cup | undefined) => {
		root.visible = !!cup;
		if (!cup) return;
		pour(coffee, cup);
		const spilt = 1 - cup.level;
		puddle.visible = spilt > 0.004;
		puddle.scale.setScalar(0.043 + 0.05 * Math.sqrt(spilt));
	};
}
