import * as T from "three";
import type { Course, Route, Sample } from "./course.ts";
import { hitchContact } from "./parking.ts";
import type { Dimensions, Point, Pose, Rig } from "./rig.ts";
import {
	advance,
	angle,
	axle,
	body,
	carWidth,
	offset,
	outline,
	rad,
} from "./rig.ts";
import {
	batch,
	box,
	canvasTexture,
	cylinder,
	grain,
	group,
	mesh,
	panel,
	randomSource,
	rod,
	vec,
} from "./shapes.ts";

const centre = 80;
const conePairs = [-4, 4];
const coneOffset = 3.6;
export const yardCones = conePairs.flatMap((z) =>
	[-1, 1].map((side) => ({ x: centre + side * coneOffset, z })),
);
export const yardGate = { halfWidth: 1.15, halfLength: 1.1 };

// Stop at the same pair of cones with every trailer. Only the starting
// distance changes. The example uses a steady handwheel for each exercise.
export function yardRoute(course: Course, d: Dimensions): Route {
	const point = course === "point";
	const direction = point ? -1 : 1;
	const steer = point ? 8 * rad : 0;
	let p: Rig = { x: centre, z: 0, yaw: 0, trailer: point ? 0 : 25 * rad };
	const path: Sample[] = [];
	const step = 0.02;
	for (let i = 0; i < 800; i++) {
		path.push({ ...p, steer, distance: i * step });
		const bend = p.trailer - p.yaw;
		if (point ? bend >= 12 * rad : bend <= 2 * rad) break;
		p = advance(p, steer, direction * step, d);
	}
	const last = path[path.length - 1];
	const shift = (point ? 4 : -4) - axle(last, d).z;
	for (const sample of path) sample.z += shift;
	return {
		path,
		start: path[0],
		target: axle(last, d),
		direction,
		turnIn: 0,
		follow: 0,
		align: last.distance,
	};
}

export function yardAdvice(course: Course, p: Rig, d: Dimensions, r: Route) {
	const tip = (title: string, detail: string, part: number, done = false) => ({
		title,
		detail,
		part,
		done,
	});
	const point = course === "point";
	const a = axle(p, d);
	const bend = angle(p.trailer - p.yaw) / rad;
	const remaining = (a.z - r.target.z) * r.direction;
	const moved = (r.start.z - p.z) * r.direction > 0.5;
	const inGate =
		moved &&
		Math.abs(remaining) <= yardGate.halfLength &&
		Math.abs(a.x - r.target.x) < yardGate.halfWidth;
	const tail = offset(a, 0, body(d).boxBack);
	const aligned = Math.abs(bend) < 3 && Math.abs(angle(p.yaw)) < 6 * rad;
	if (point && bend >= 9 && bend <= 17 && tail.x < centre - 0.07 && inGate)
		return tip(
			"Stop at the cones",
			"The rear has moved left. Compare both mirrors before straightening.",
			3,
			true,
		);
	if (!point && aligned && inGate)
		return tip(
			"Stop at the cones",
			"The hitch angle is below 3°. Both vehicles are nearly straight.",
			3,
			true,
		);
	if (remaining < -yardGate.halfLength)
		return tip(
			"Past the cones",
			"Stop and rewind. Try the final metre at a crawl.",
			-1,
		);
	if (
		Math.abs(a.x - r.target.x) >= yardGate.halfWidth &&
		remaining <= yardGate.halfLength
	)
		return tip(
			"Outside the target",
			"Rewind and aim for the middle of the cones.",
			-1,
		);
	if (point) {
		if (bend > 17 || bend < -2)
			return tip(
				"Stop and reset",
				bend < 0
					? "The trailer went right. Start with the top of the wheel to the right."
					: "The bend has grown past 17°. Pull forward or rewind.",
				-1,
			);
		if (bend < 4)
			return tip(
				"Start a left bend",
				"Turn the top of the wheel a little right. Its bottom moves left. Reverse at a crawl.",
				0,
			);
		if (bend < 9)
			return tip(
				"Watch the left mirror",
				"Keep a small right steering angle. Watch the trailer edge move left as the bend grows.",
				1,
			);
		return tip(
			"Keep the bend small",
			"Stop with the axle between the rear cones at a 9–17° angle. Straight wheels alone won’t stop the bend growing.",
			2,
		);
	}
	if (Math.abs(bend) > 15)
		return tip(
			"Pull forward",
			"Check ahead. Hold the wheel centred and drive forward. Watch the bend shrink in the mirrors.",
			0,
		);
	if (Math.abs(angle(p.yaw)) >= 6 * rad)
		return tip(
			"Face down the lane",
			"Check all around. Rewind and pull forward parallel to the painted lines.",
			-1,
		);
	return tip(
		"Compare both mirrors",
		`Keep rolling straight. Aim below 3° at the front cones. ${Math.max(0, remaining).toFixed(1)} m to the marker.`,
		2,
	);
}

export function yardContact(p: Rig, d: Dimensions): string {
	const b = body(d);
	if (hitchContact(p, d)) return "Hitch angle limit";
	function hits(pose: Pose, width: number, front: number, back: number) {
		const outside = (q: Point) =>
			Math.abs(q.x - centre) > 20 || Math.abs(q.z) > 23;
		if (outside(pose) || outline(pose, width, front, back).some(outside))
			return "yard edge";
		// The local axes of each vehicle let us test each cone against an
		// oriented vehicle footprint, including contact along the middle of a side.
		const cos = Math.cos(pose.yaw),
			sin = Math.sin(pose.yaw);
		for (const cone of yardCones) {
			const x0 = cone.x - pose.x,
				z0 = cone.z - pose.z;
			const x = x0 * cos + z0 * sin,
				localZ = z0 * cos - x0 * sin;
			if (
				Math.abs(x) < width / 2 + 0.18 &&
				localZ >= -front - 0.18 &&
				localZ <= back + 0.18
			)
				return "cone";
		}
		return "";
	}
	const car = hits(p, carWidth, b.carFront, b.carBack);
	if (car) return `Car at the ${car}`;
	const trailer = hits(axle(p, d), d.width, b.boxFront, b.boxBack);
	return trailer ? `Trailer at the ${trailer}` : "";
}

const steel = "#66747b",
	charcoal = "#27353d",
	ivory = "#ebe8dc",
	orange = "#dc5f2d";
function school(lot: T.Group) {
	const building = group(lot, -1, 0.1, -26.4);
	box(building, "#c7c9be", 0, 2.1, -3, 27, 4.2, 6);
	box(building, charcoal, 0, 4.34, -3, 27.6, 0.39, 6.6);
	box(building, steel, 0, 4.57, -3, 27.74, 0.075, 6.72);
	box(building, "#8e928e", 0, 0.32, 0.035, 27, 0.64, 0.078);
	for (const x of [-10.2, -4.7]) {
		box(building, charcoal, x, 1.89, 0.063, 5, 3.8, 0.12);
		box(building, "#7c909a", x, 1.83, 0.11, 4.74, 3.6, 0.09);
		for (let i = 1; i < 10; i++)
			box(building, steel, x, i * 0.36, 0.167, 4.74, 0.026, 0.03);
		for (const col of [-1.62, -0.54, 0.54, 1.62])
			box(building, "#2d434f", x + col, 2.35, 0.174, 0.973, 0.278, 0.049);
		for (const dx of [-2.57, 2.57]) {
			const post = group(building, x + dx, 0, 0.68);
			cylinder(post, "#f8ae36", 0, 0.5, 0, 0.082, 1);
			for (const y of [0.42, 0.81])
				cylinder(post, charcoal, 0, y, 0, 0.085, 0.168);
		}
	}
	box(building, "#443f39", 5.88, 2.09, 0.056, 14.4, 4.16, 0.16);
	for (let i = 0; i < 91; i++)
		box(
			building,
			i % 2 ? "#8f603c" : "#a47448",
			i * 0.158 - 1.23,
			2.09,
			0.157,
			0.129,
			4.15,
			0.095,
		);
	for (let i = 0; i < 8; i++) {
		const x = i * 1.63 - 0.23,
			door = i === 3;
		box(
			building,
			charcoal,
			x,
			door ? 1.31 : 1.75,
			0.213,
			1.62,
			door ? 2.54 : 1.65,
			0.161,
		);
		box(
			building,
			i % 2 ? "#4a6879" : "#567080",
			x,
			door ? 1.38 : 1.76,
			0.273,
			1.47,
			door ? 2.14 : 1.49,
			0.07,
		);
		box(building, steel, x, 2.24, 0.317, 1.5, 0.044, 0.03);
		if (door) box(building, ivory, x - 0.54, 1.21, 0.38, 0.034, 0.65, 0.089);
	}
	box(building, charcoal, 5.87, 2.77, 0.57, 14.8, 0.126, 1.56);
	box(building, orange, 5.87, 2.757, 1.366, 14.8, 0.102, 0.056);
	for (const x of [-1.24, 2.6, 7.44, 12.88])
		box(building, charcoal, x, 1.38, 1.1, 0.092, 2.73, 0.095);
	const logo = canvasTexture(1536, 192, (c) => {
		c.fillStyle = "#21313d";
		c.fillRect(0, 0, 1536, 192);
		c.fillStyle = "#f6a440";
		c.fillRect(0, 0, 28, 192);
		c.font = "bold 119px Arial";
		c.fillStyle = "#fcfcf8";
		c.textAlign = "center";
		c.fillText("FAHRSCHULE   AM   BERG", 778, 139, 1430);
	});
	panel(
		building,
		new T.MeshBasicMaterial({ map: logo }),
		5.87,
		3.52,
		0.244,
		9.12,
		1.14,
	);
	for (const x of [-11.6, -7.8, 10.6]) {
		const unit = group(building, x, 4.65, -2.8);
		box(unit, steel, 0, 0.385, 0, 1.9, 0.78, 1.4);
		for (let i = 0; i < 6; i++)
			box(unit, charcoal, 0, 0.16 + 0.093 * i, 0.71, 1.68, 0.042, 0.035);
	}
}

function verge(lot: T.Group) {
	const rand = randomSource(55);
	const crown = new T.ConeGeometry(1, 1, 11);
	const hill = new T.IcosahedronGeometry(1, 2);
	for (let i = -3; i <= 3; i++) {
		const m = mesh(
			lot,
			hill,
			i % 2 ? "#578069" : "#749172",
			58 - 3 * i * i,
			-7,
			22 * i,
		);
		m.scale.set(26, 16 + rand() * 12, 27);
	}
	for (const side of [-1, 1]) {
		for (let i = 0; i < 23; i++) {
			const x = i * 2.7 - 28 + rand(),
				z = side * (32 + rand() * 4);
			const height = 6 + rand() * 8;
			cylinder(lot, "#625241", x, height * 0.31, z, 0.155, height * 0.62, 7);
			for (let j = 0; j < 4; j++) {
				const m = mesh(
					lot,
					crown,
					j % 2 ? "#426a46" : "#456245",
					x,
					height * (0.35 + 0.14 * j),
					z,
				);
				const r = height * (0.236 - j * 0.029);
				m.scale.set(r, height * 0.515, r);
			}
		}
		const edge = group(lot, side * 20.55, 0, 0);
		for (let i = 0; i <= 23; i++)
			box(edge, steel, 0, 0.54, i * 2 - 23, 0.18, 1.06, 0.14);
		for (const y of [0.48, 0.75])
			box(edge, "#9ba6ab", 0, y, 0, 0.257, 0.131, 46.6);
		for (const z of [-19, 0, 19]) {
			const lamp = group(edge, side * 0.54, 0, z);
			cylinder(lamp, steel, 0, 3.8, 0, 0.101, 7.6);
			cylinder(lamp, charcoal, 0, 0.61, 0, 0.162, 1.22);
			rod(lamp, steel, vec(0, 7.15, 0), vec(-side * 0.91, 7.78, 0), 0.058);
			for (const k of [-1, 1]) {
				const lampHead = group(lamp, -side * 0.91, 7.78, k * 0.31);
				lampHead.rotation.z = -side * 0.44;
				box(lampHead, charcoal, 0, 0, 0, 0.84, 0.164, 0.59);
				box(lampHead, ivory, 0, -0.091, 0, 0.79, 0.056, 0.55);
			}
		}
		if (side > 0)
			for (let i = 0; i <= 20; i++) {
				const x = i * 2 - 20;
				box(lot, steel, x, 0.65, 23.53, 0.1, 1.3, 0.092);
				for (const y of [0.44, 1.21])
					box(lot, steel, x, y, 23.53, 2, 0.079, 0.063);
			}
		for (let i = 0; i < 40; i++) {
			const bush = mesh(
				lot,
				hill,
				rand() < 0.5 ? "#5e853e" : "#799341",
				side * (21.9 + rand()),
				0.49,
				i * 1.3 - 25,
			);
			bush.scale.set(1.43, 1 + rand() * 0.82, 1.62);
		}
	}
}

export function yard(parent: T.Group): void {
	const lot = group(parent, centre, 0, 0);
	const surface = grain("#666a6a", 38, 1024);
	surface.repeat.set(4, 4.6);
	const pavement = panel(
		lot,
		new T.MeshStandardMaterial({ map: surface, roughness: 0.92 }),
		0,
		0.012,
		0,
		40,
		46,
	);
	pavement.rotation.x = -Math.PI / 2;
	pavement.name = "yard asphalt";
	const stripe = (x: number, z: number, w: number, l: number, c = ivory) => {
		box(lot, c, x, 0.014, z, w, 0.003, l).castShadow = false;
	};
	const coneBody = new T.CylinderGeometry(0.032, 0.16, 0.61, 20);
	const reflectiveBand = new T.CylinderGeometry(0.082, 0.116, 0.15, 20);
	for (const side of [-1, 1]) {
		box(lot, "#b3b0a7", side * 20.094, 0.06, 0, 0.189, 0.12, 46);
		box(lot, "#b3b0a7", 0, 0.061, side * 23.11, 40, 0.12, 0.22);
		stripe(side * 19.56, 0, 0.1, 45.13);
		stripe(0, side * 22.52, 39.17, 0.1);
		// Parking bays along the sides and a dashed centre exercise corridor.
		stripe(side * 14.1, 0, 0.084, 36.1);
		for (let j = -6; j <= 6; j++) stripe(side * 16.8, 3 * j, 5.413, 0.094);
		for (let i = -7; i <= 7; i++) stripe(side * 3, i * 2.65, 0.108, 1.42);
		for (const z of conePairs) {
			stripe(side * 2.185, z, 2.76, 0.132, "#f4b443");
			const marker = group(lot, side * coneOffset, 0.012, z);
			box(marker, "#242931", 0, 0.034, 0, 0.36, 0.068, 0.36);
			mesh(marker, coneBody, "#fa5a16", 0, 0.371, 0);
			mesh(marker, reflectiveBand, ivory, 0, 0.371, 0);
		}
		for (let i = 0; i < 5; i++) {
			const z = 8 * i - 16;
			box(lot, charcoal, side * 19.17, 0.017, z, 0.4, 0.009, 0.73);
			for (let n = -5; n <= 5; n++)
				box(lot, steel, side * 19.17, 0.026, z + 0.064 * n, 0.37, 0.014, 0.028);
		}
	}
	box(lot, "#b4b1a8", 0, 0.045, -24.94, 28, 0.12, 3.8);
	school(lot);
	verge(lot);
	batch(lot);
}
