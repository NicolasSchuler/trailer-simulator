import * as T from "three";
import { batch, box, cylinder, group, mesh, rod, vec } from "./shapes.ts";

// An observer stands on the footpath at the inside of the junction.
// No gaze or real-world traffic assessment is inferred from this model.
export function observer(parent: T.Scene) {
	const g = group(parent, -5.89, 0.12, -5.99);
	const navy = "#233046",
		boots = "#202328",
		shirt = "#35445a",
		vest = "#f19427",
		tape = "#e3edcc",
		skin = "#c98f68";
	for (const s of [-1, 1]) {
		const x = s * 0.112;
		const foot = group(g, s * 0.154, 0, s * 0.044);
		foot.rotation.y = s * 0.184;
		box(foot, boots, 0, 0.056, 0.031, 0.133, 0.107, 0.253, 0.036);
		box(foot, "#101317", 0, 0.022, 0.032, 0.136, 0.04, 0.256, 0.013);
		rod(g, navy, vec(x, 0.896, 0), vec(x * 1.25, 0.486, s * 0.041), 0.099, 12);
		rod(
			g,
			navy,
			vec(x * 1.25, 0.503, s * 0.041),
			vec(s * 0.151, 0.105, s * 0.044),
			0.078,
			12,
		);
		rod(
			g,
			shirt,
			vec(s * 0.193, 1.395, 0),
			vec(s * 0.287, 1.107, -0.015),
			0.084,
			14,
		);
		rod(
			g,
			shirt,
			vec(s * 0.286, 1.131, -0.016),
			vec(s * 0.258, 0.902, 0.086),
			0.069,
		);
		box(g, skin, s * 0.257, 0.869, 0.094, 0.086, 0.164, 0.1, 0.041);
	}
	box(g, navy, 0, 0.933, 0, 0.404, 0.265, 0.255, 0.094);
	box(g, shirt, 0, 1.245, 0, 0.478, 0.54, 0.289, 0.115);
	box(g, vest, 0, 1.23, 0, 0.446, 0.559, 0.311, 0.07);
	for (const y of [1.046, 1.143])
		box(g, tape, 0, y, 0, 0.451, 0.05, 0.315, 0.019);
	for (const side of [-1, 1]) {
		box(g, tape, side * 0.13, 1.328, 0, 0.047, 0.353, 0.317, 0.011).rotation.z =
			-side * 0.064;
	}
	box(g, navy, 0, 1.221, 0.154, 0.034, 0.537, 0.015);
	cylinder(g, skin, 0, 1.528, 0, 0.07, 0.131);
	const head = group(g, 0, 1.657, 0);
	mesh(head, new T.SphereGeometry(0.119, 20, 16), skin, 0, 0, 0).scale.set(
		0.93,
		1.2,
		0.98,
	);
	box(head, navy, 0, 0.085, 0, 0.236, 0.13, 0.243, 0.059);
	box(head, navy, 0, 0.052, 0.11, 0.238, 0.024, 0.168, 0.011);
	box(head, boots, 0, 0.008, 0.087, 0.197, 0.044, 0.052, 0.018);
	box(head, skin, 0, -0.015, 0.113, 0.029, 0.048, 0.03, 0.012);
	batch(g);
	return g;
}
