import * as T from "three";
import type { Lamps } from "./lights.ts";
import { body, type Dimensions } from "./rig.ts";
import { box, cylinder, group, keepShared, mesh, rod, vec } from "./shapes.ts";

const black = "#18232c";
const silver = new T.MeshStandardMaterial({
	color: "#c1cbd2",
	metalness: 0.61,
	roughness: 0.36,
});
const enamel = new T.MeshStandardMaterial({
	color: "#eee9de",
	roughness: 0.29,
});
const glazing = new T.MeshStandardMaterial({
	color: "#243747",
	roughness: 0.17,
	metalness: 0.32,
});
const canvas = new T.MeshStandardMaterial({
	color: "#275168",
	roughness: 0.63,
});
keepShared(silver, enamel, glazing, canvas);

// All variants share the chassis, rear lighting board, reflectors and guards.
// Local Z increases towards the back, measured from the virtual axle.
export function trailerBodywork(
	g: T.Group,
	d: Dimensions,
	lamps: Lamps,
	height: number,
) {
	const { boxFront, boxBack } = body(d);
	const f = -boxFront,
		e = boxBack,
		w = d.width - 0.096;
	const open = d.trailerType === "utility";
	const covered = d.trailerType === "covered";
	const horse = d.trailerType === "horse";
	if (open || covered) {
		const railHeight = covered ? 0.99 : height;
		dropSides(g, f, e, w, railHeight);
		if (covered) tarpaulin(g, f, e, w, height, railHeight);
	} else {
		shell(g, f, e, w, height, horse);
	}
	for (const side of [-1, 1]) {
		const x = side * (w / 2 - 0.068);
		box(g, black, x, 0.698, f + 0.02, 0.115, 0.089, 0.056, 0.011);
		box(g, lamps.position, x, 0.698, f - 0.011, 0.093, 0.063, 0.01);
		if (open) continue;
		for (const back of [false, true]) {
			const y = back || covered ? height - 0.21 : 0.61 + 0.69 * (height - 0.61);
			const z = back
				? e - 0.073
				: covered
					? f + 0.04
					: noseDepth(f, height, horse, y);
			box(g, black, x, y, z, 0.097, 0.083, 0.086, 0.009);
			box(
				g,
				back ? lamps.tail : lamps.position,
				x,
				y,
				z + (back ? 0.047 : -0.047),
				0.076,
				0.05,
				0.015,
			);
		}
	}
}

// On the straight, sloping portion of the front panel.
function noseDepth(f: number, h: number, horse: boolean, y: number) {
	const crown = h - 0.61;
	const lower = 0.61 + 0.26 * crown,
		upper = h - (horse ? 0.024 : 0.085) - 0.174 * crown;
	const rake = horse ? 0.23 : 0.44;
	return f + 0.035 + ((0.68 * rake - 0.035) * (y - lower)) / (upper - lower);
}

// Galvanised drop sides, plywood bed, hinges and over-centre catches.
function dropSides(g: T.Group, f: number, e: number, w: number, h: number) {
	const span = e - f,
		mid = (f + e) / 2;
	const boards = ["#866847", "#8e6e52", "#816343"];
	box(g, black, 0, 0.627, mid, w, 0.054, span - 0.09);
	for (let i = 0; i < 12; i++)
		box(
			g,
			boards[i % 3],
			((i - 5.5) * w) / 12,
			0.657,
			mid,
			w / 12 - 0.003,
			0.01,
			span - 0.12,
		);
	for (const side of [-1, 1]) {
		const x = (side * w) / 2;
		for (const z of [f + 0.054, e - 0.068]) {
			box(g, silver, x, h / 2 + 0.299, z, 0.066, h - 0.598, 0.076, 0.008);
			box(g, black, x, h - 0.013, z, 0.069, 0.026, 0.079);
			box(g, black, x + side * 0.029, h - 0.123, z, 0.018, 0.112, 0.054);
			box(g, silver, x + side * 0.036, h - 0.12, z, 0.011, 0.078, 0.029);
		}
		for (const end of [false, true]) {
			const at = end ? (side === 1 ? e - 0.046 : f + 0.036) : mid;
			const panel = group(g, end ? 0 : x, 0.627, at);
			panel.rotation.y = end ? (-side * Math.PI) / 2 : side === 1 ? 0 : Math.PI;
			const length = end ? w - 0.02 : span - 0.144,
				rise = h - 0.627;
			box(panel, silver, -0.012, rise / 2, 0, 0.033, rise, length);
			for (let j = 1; j <= 4; j++) {
				box(
					panel,
					"#859096",
					0.005,
					(j * rise) / 5,
					0,
					0.009,
					0.012,
					length - 0.013,
				);
				box(
					panel,
					silver,
					0.007,
					(j * rise) / 5 + 0.01,
					0,
					0.014,
					0.013,
					length - 0.013,
				);
			}
			box(panel, silver, 0, rise - 0.019, 0, 0.056, 0.038, length, 0.007);
			for (const z of [-0.31 * length, 0.31 * length]) {
				box(panel, black, 0.009, 0.029, z, 0.013, 0.124, 0.087);
				box(panel, silver, 0.016, 0.03, z, 0.014, 0.116, 0.072);
				cylinder(panel, silver, 0.024, 0.002, z, 0.017, 0.127).rotation.x =
					Math.PI / 2;
			}
		}
	}
}

// A ridged roof with draped vinyl sides. Bows sit behind the tie cords.
function tarpaulin(
	g: T.Group,
	f: number,
	e: number,
	w: number,
	h: number,
	rail: number,
) {
	const edge = w / 2 + 0.007,
		lip = rail - 0.129,
		top = h - 0.119,
		length = e - f - 0.101;
	const path = new T.Shape();
	path.moveTo(-edge, lip);
	path.lineTo(edge, lip);
	path.lineTo(edge, top);
	path.lineTo(0, h);
	path.lineTo(-edge, top);
	path.closePath();
	const geo = new T.ExtrudeGeometry(path, {
		depth: length,
		steps: 80,
		bevelEnabled: false,
	});
	const xyz = geo.getAttribute("position");
	for (let i = 0; i < xyz.count; i++) {
		const t = xyz.getZ(i) / length;
		const folds =
			Math.sin(t * Math.PI * 8) ** 2 * (0.009 + 0.004 * Math.cos(t * 115));
		xyz.setX(i, xyz.getX(i) - Math.sign(xyz.getX(i)) * folds);
	}
	geo.computeVertexNormals();
	mesh(g, geo, canvas, 0, 0, f + 0.04);
	for (const side of [-1, 1]) {
		const x = side * edge;
		box(g, "#2f647d", x, top - 0.041, (e + f) / 2, 0.021, 0.083, length);
		box(g, "#163449", x, lip + 0.031, (e + f) / 2, 0.018, 0.062, length);
		for (let i = 0; i <= 4; i++)
			box(
				g,
				"#33627a",
				x,
				(top + lip) / 2,
				f + 0.04 + (i * length) / 4,
				0.013,
				top - lip,
				0.032,
			);
		const n = 8;
		for (let i = 0; i < n; i++) {
			const z = f + 0.04 + ((i + 0.5) * length) / n;
			const point = vec(x + side * 0.013, lip + 0.038, z);
			cylinder(g, silver, point.x, point.y, z, 0.018, 0.015).rotation.z =
				Math.PI / 2;
			rod(g, black, point, vec(point.x, 0.733, z + 0.049), 0.007);
			rod(g, black, point, vec(point.x, 0.733, z - 0.049), 0.007);
			box(g, silver, x + side * 0.01, 0.733, z, 0.018, 0.02, 0.114);
		}
		box(
			g,
			"#173647",
			side * (edge - 0.105),
			(top + lip) / 2,
			e - 0.051,
			0.066,
			top - lip,
			0.025,
		);
		box(
			g,
			silver,
			side * (edge - 0.105),
			1.079,
			e - 0.033,
			0.075,
			0.097,
			0.019,
		);
	}
}

// A formed fibreglass shell with a raked front wall and rolled roof ends.
// Scale the upper structure about deck level while keeping the chassis,
// reflectors, tyres and towing gear fixed in physical units.
function shell(
	g: T.Group,
	f: number,
	e: number,
	w: number,
	height: number,
	horse: boolean,
) {
	const base = 0.61,
		crown = height - base;
	const top = height - (horse ? 0.024 : 0.085);
	const rake = horse ? 0.23 : 0.44;
	const path = new T.Shape();
	path.moveTo(f + 0.035, base);
	path.lineTo(f + 0.035, base + crown * 0.26);
	path.lineTo(f + rake * 0.68, top - crown * 0.174);
	const split = top - crown * 0.174;
	// Mould the horse trailer roof as a separate cap above the vents.
	const roof = horse ? new T.Shape() : path;
	if (horse) {
		path.lineTo(e - 0.07, split);
		roof.moveTo(f + rake * 0.68, split);
	}
	roof.quadraticCurveTo(f + rake, top, f + rake + 0.45, top);
	roof.lineTo(e - 0.35, top);
	roof.quadraticCurveTo(e - 0.07, top, e - 0.07, horse ? split : top - 0.24);
	path.lineTo(e - 0.07, base);
	function mould(section: T.Shape, finish: T.Material | string, depth: number) {
		section.closePath();
		const geo = new T.ExtrudeGeometry(section, {
			depth,
			bevelEnabled: true,
			bevelSize: 0.024,
			bevelThickness: 0.024,
			bevelSegments: 4,
		});
		geo.rotateY(-Math.PI / 2);
		mesh(g, geo, finish, depth / 2, 0, 0);
	}
	mould(path, horse ? "#d3d5d7" : enamel, w - 0.048);
	if (horse) mould(roof, "#374c60", w - 0.032);
	const length = e - f,
		mid = (f + e) / 2;
	const tint = horse ? "#304353" : "#2b5362";
	const glassY = base + (horse ? 0.68 : 0.59) * crown;
	const glassH = crown * (horse ? 0.17 : 0.263);
	for (const side of [-1, 1]) {
		const x = (w * side) / 2;
		const face = group(g, x, 0, mid);
		if (side < 0) face.rotation.y = Math.PI;
		const at = (ratio: number) => side * length * ratio;
		const lower = base + 0.23 * crown;
		box(face, tint, 0.004, lower, 0, 0.012, 0.105, length - 0.21);
		box(
			face,
			horse ? "#beac8f" : "#d78945",
			0.004,
			lower - 0.078,
			0,
			0.013,
			0.018,
			length - 0.21,
		);
		const front = at(-0.285),
			doorWidth = length * 0.167;
		if (horse || side > 0) {
			const doorHeight = crown * 0.75;
			box(
				face,
				black,
				0.007,
				base + doorHeight / 2 + 0.042,
				front,
				0.024,
				doorHeight,
				doorWidth,
				0.012,
			);
			box(
				face,
				enamel,
				0.017,
				base + doorHeight / 2 + 0.042,
				front,
				0.022,
				doorHeight - 0.029,
				doorWidth - 0.033,
				0.011,
			);
			box(
				face,
				black,
				0.033,
				base + 0.34 * crown,
				front + doorWidth * 0.29,
				0.011,
				0.116,
				0.077,
				0.005,
			);
			for (const y of [0.13, 0.43, 0.69])
				box(
					face,
					silver,
					0.03,
					base + y * crown,
					front - doorWidth * 0.5,
					0.014,
					0.09,
					0.04,
				);
			if (!horse)
				windowPanel(face, front, glassY, 0.62 * doorWidth, glassH, 0.013);
		} else {
			windowPanel(face, at(-0.2), glassY, length * 0.245, glassH);
			for (let i = 0; i < 6; i++)
				box(
					face,
					black,
					0.006,
					lower + 0.136 + i * 0.021,
					at(-0.25),
					0.018,
					0.012,
					0.351,
				);
		}
		const span = length * (horse ? 0.425 : 0.259);
		const back = at(horse ? 0.107 : 0.194);
		windowPanel(face, back, glassY, span, glassH);
		if (horse) {
			for (let i = -3; i <= 3; i++)
				box(
					face,
					silver,
					0.037,
					glassY,
					back + span * i * 0.127,
					0.018,
					glassH,
					0.016,
				);
			box(
				face,
				black,
				0.013,
				base + 0.795 * crown,
				at(0.027),
				0.021,
				0.067,
				length * 0.806,
			);
			// Aluminium uprights stop clear of the horizontal reflective tape.
			for (const station of [-0.146, 0.356]) {
				const bottom = lower + 0.062;
				box(
					face,
					silver,
					0.007,
					(bottom + split) / 2,
					at(station),
					0.02,
					split - bottom,
					0.037,
				);
			}
		} else {
			box(face, silver, 0.026, glassY, back, 0.018, glassH, 0.027);
			box(
				face,
				"#9ea0a0",
				0.008,
				lower - 0.153,
				at(0.311),
				0.022,
				0.228,
				0.445,
				0.012,
			);
			box(
				face,
				enamel,
				0.021,
				lower - 0.153,
				at(0.311),
				0.013,
				0.203,
				0.432,
				0.006,
			);
			box(face, black, 0.03, lower - 0.094, at(0.311), 0.014, 0.027, 0.063);
		}
	}
	const rear = group(g, 0, base, e - 0.047);
	if (horse) {
		const high = crown * 0.611;
		box(
			rear,
			black,
			0,
			high + 0.155 * crown,
			0,
			w - 0.21,
			crown * 0.303,
			0.039,
		);
		for (let i = 1; i <= 5; i++)
			box(
				rear,
				"#455863",
				0,
				high + i * 0.048 * crown,
				0.023,
				w - 0.19,
				0.041,
				0.018,
			);
		box(rear, tint, 0, high / 2, 0, w - 0.154, high, 0.031);
		for (let j = 1; j <= 8; j++)
			box(rear, silver, 0, (high * j) / 9, 0.017, w - 0.26, 0.016, 0.012);
		for (const side of [-1, 1]) {
			const x = side * (w / 2 - 0.117);
			box(rear, silver, x, high / 2, 0.016, 0.07, high, 0.023);
			box(rear, black, x, high - 0.12, 0.03, 0.095, 0.154, 0.019);
			cylinder(
				rear,
				silver,
				side * 0.457,
				0.017,
				0.023,
				0.023,
				0.254,
			).rotation.z = Math.PI / 2;
			box(rear, silver, side * 0.46, high / 2, 0.017, 0.042, high, 0.012);
		}
	} else {
		const rearWindow = group(rear, 0, 0, -0.002);
		rearWindow.rotation.y = -Math.PI / 2;
		windowPanel(rearWindow, 0, glassY - base, w * 0.599, glassH);
		box(rear, tint, 0, 0.283 * crown, 0, w - 0.088, 0.104, 0.018);
		box(rear, silver, 0, 0.292 * crown, 0.014, w * 0.243, 0.029, 0.012);
		box(g, black, 0, top + 0.033, mid + 0.12, 0.544, 0.041, 0.533, 0.014);
		box(g, enamel, 0, height - 0.02, mid + 0.12, 0.568, 0.04, 0.554, 0.018);
		// Panoramic window follows the slope of the caravan nose.
		const forward = group(
			g,
			0,
			glassY,
			noseDepth(f, height, false, glassY) - 0.024,
		);
		forward.rotation.x = Math.atan2(0.68 * rake - 0.035, 0.566 * crown - 0.085);
		box(forward, black, 0, 0, 0, w * 0.71, glassH, 0.041, 0.02);
		box(
			forward,
			glazing,
			0,
			0,
			-0.019,
			w * 0.71 - 0.043,
			glassH - 0.041,
			0.029,
			0.013,
		);
	}
}

function windowPanel(
	face: T.Group,
	z: number,
	y: number,
	width: number,
	h: number,
	x = 0,
) {
	box(face, black, x + 0.011, y, z, 0.027, h, width, 0.013);
	box(face, glazing, x + 0.024, y, z, 0.016, h - 0.038, width - 0.042, 0.008);
	box(face, "#577483", x + 0.032, y + 0.29 * h, z, 0.003, 0.026, width - 0.058);
	box(face, silver, x + 0.019, y + h * 0.5, z, 0.026, 0.016, width + 0.015);
}
