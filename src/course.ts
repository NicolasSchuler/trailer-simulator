import { texts } from "./language.ts";
import { hitchContact, jackknifed } from "./parking.ts";
import type { Dimensions, Point, Pose, Rig } from "./rig.ts";
import {
	advance,
	axle,
	ball,
	body,
	carOutline,
	clamp,
	offset,
	outline,
} from "./rig.ts";

export const halfRoad = 4.65;
export const cornerRadius = 3.4;
export const endRoad = 47;
const goalGap = 0.57;

export const courses = texts({
	point: {
		title: "Turn the trailer",
		description:
			"In the open yard, steer right while reversing to point the trailer left. Stop at a small bend.",
		kind: "First steps",
	},
	recover: {
		title: "Pull forward",
		description:
			"Gently pull forward in the open yard and let the trailer straighten.",
		kind: "First steps",
	},
	drive: {
		title: "Drive through town",
		description:
			"Stop, check the crossing, turn left and pull in on the right. Use J and K to signal.",
		kind: "Road practice",
	},
	prepare: {
		title: "Pre-drive checks",
		description:
			"Walk around, check the trailer and test the lights before setting off.",
		kind: "BE preparation",
	},
	corner: {
		title: "Reverse left",
		description:
			"Back into the side street. Finish parallel, within 1 m of the right kerb.",
		kind: "BE manoeuvre",
	},
	straight: {
		title: "Reverse straight",
		description:
			"Keep the rig in line and stop the trailer axle between the markers.",
		kind: "Warm-up",
	},
	forward: {
		title: "Right turn",
		description:
			"Turn right and leave space for the trailer to cut in. Stop clear of the junction.",
		kind: "Road practice",
	},
	country: {
		title: "Country road",
		description:
			"Bends, hills and a village. Read the road early and lead the trailer through.",
		kind: "Open road",
	},
	motorway: {
		title: "Motorway",
		description:
			"Join, keep your distance, let lorries pass and leave at the next exit.",
		kind: "Open road",
	},
	tour: {
		title: "Free drive",
		description:
			"The whole loop at your own pace: country road, village and motorway.",
		kind: "Open road",
	},
	couple: {
		title: "Couple the trailer",
		description:
			"Reverse to the stationary drawbar, connect it, then practise a brake check.",
		kind: "BE procedure",
	},
	uncouple: {
		title: "Uncouple the trailer",
		description:
			"Secure both vehicles and disconnect the trailer at the hitch.",
		kind: "BE procedure",
	},
});
export type Course = keyof typeof courses;
export interface Sample extends Rig {
	steer: number;
	distance: number;
}
export interface Route {
	path: Sample[];
	start: Rig;
	target: Pose;
	direction: number;
	turnIn: number;
	follow: number;
	align: number;
}
export const sampleStep = 0.02; // m between two points of a path
const smooth = (t: number) => t * t * (3 - 2 * t);

// Design one possible smooth reverse, never applied to the user's steering.
// For reverse distance q and articulation b, invert db/dq for curvature.
// Solving for a constant-bend section gives exactly a quarter turn.
function cornerPath(d: Dimensions) {
	const peak = Math.asin(d.drawbar / 8.35) + Math.atan(d.overhang / 8.35);
	const turnIn = 5.2;
	const approach = 0.106;
	const rise = 3.5,
		fall = 6.9;
	const curvature = (t: number, length: number, up: boolean) => {
		const u = up ? t : 1 - t;
		const a = peak * smooth(u);
		const rate = (peak * 6 * u * (1 - u) * (up ? 1 : -1)) / length;
		return (
			(d.drawbar * rate - Math.sin(a)) / (d.drawbar + d.overhang * Math.cos(a))
		);
	};
	let remaining = Math.PI / 2 - approach;
	for (let i = 0; i < 500; i++) {
		const t = (i + 0.5) / 500;
		remaining +=
			(rise * curvature(t, rise, true) + fall * curvature(t, fall, false)) /
			500;
	}
	const steady = curvature(1, rise, true);
	const align = turnIn + rise - remaining / steady;
	const path: Sample[] = [];
	let p: Rig = {
		x: halfRoad - d.width / 2 - 0.94,
		z: 0,
		yaw: approach,
		trailer: approach,
	};
	let follow = 0;
	for (let i = 0; ; i++) {
		const distance = i * sampleStep;
		const q = distance + sampleStep / 2;
		let k = 0;
		if (q > turnIn && q < turnIn + rise)
			k = curvature((q - turnIn) / rise, rise, true);
		else if (q >= turnIn + rise && q < align) k = steady;
		else if (q >= align && q < align + fall)
			k = curvature((q - align) / fall, fall, false);
		if (k < 0 && !follow) follow = distance;
		// Cancel integration error locally. Even tiny errors grow in reverse.
		const u = clamp(
			Math.min((distance - turnIn) / rise, (align + fall - distance) / fall),
			0,
			1,
		);
		k += 0.75 * (peak * smooth(u) - (p.trailer - p.yaw));
		const steer = Math.atan(d.wheelbase * k);
		path.push({ ...p, distance, steer });
		if ((p.x < -12.4 && distance > align + fall) || i > 1800) break;
		p = advance(p, steer, -sampleStep, d);
	}
	const shift = halfRoad - d.width / 2 - goalGap - axle(p, d).z;
	for (const node of path) node.z += shift;
	return { path, turnIn, follow, align };
}

// Straight back along the road. The trailer stands in line, but the car may
// not: nobody ever starts perfectly straight, and then there is something to
// put right. The wheel follows the trailer, so that the ball stays on the line
// while the car comes round behind it.
function straightPath(d: Dimensions, x: number, lean: number) {
	const length = 12;
	const path: Sample[] = [];
	const yaw = -lean;
	const ballZ = -13 + d.overhang;
	let p: Rig = {
		x: x + d.overhang * Math.sin(yaw),
		z: ballZ - d.overhang * Math.cos(yaw),
		yaw,
		trailer: 0,
	};
	for (let i = 0; i <= length / sampleStep; i++) {
		const steer = Math.atan((d.wheelbase * Math.tan(p.yaw)) / d.overhang);
		path.push({ ...p, distance: i * sampleStep, steer });
		p = advance(p, steer, -sampleStep, d);
		// Even tiny errors grow in reverse, so take them out at once.
		p.trailer = 0;
		p.x = x + d.overhang * Math.sin(p.yaw);
	}
	return path;
}

export function route(course: Course, d: Dimensions, lean = 0): Route {
	const edge = halfRoad - d.width / 2 - goalGap;
	const x = course === "forward" ? -1.68 : edge;
	let path: Sample[] = [];
	let turnIn = 0,
		follow = 0,
		align = 0;
	const direction = course === "forward" ? 1 : -1;
	if (course === "corner") {
		const curve = cornerPath(d);
		({ path, turnIn, follow, align } = curve);
	} else if (course === "straight") {
		path = straightPath(d, x, lean);
	} else {
		const forward = course === "forward";
		const yaw = forward ? Math.PI : 0;
		const docking = course === "couple";
		let p: Rig = {
			x: docking ? x - 0.76 : x,
			z: forward ? -20 : -13,
			yaw,
			trailer: yaw,
		};
		// The parking approach starts offset. A shallow S brings the ball to the socket.
		const approach = 6.4;
		const arc = 6.5;
		// Ramp curvature in and out at a rate reachable with keyboard steering.
		// The two half-area ramps together replace one ramp length of full lock.
		const ramp = 2.5;
		turnIn = 20 + x - arc - ramp / 2;
		align = turnIn + (arc * Math.PI) / 2 + ramp;
		// Preserve the original stop mark on the exit straight. Half the last
		// ramp is already in that straight, just before the parked car.
		const length = forward
			? align + 12 - ramp / 2
			: docking
				? approach + 1.5
				: 0;
		for (let i = 0; i <= length / sampleStep; i++) {
			const distance = i * sampleStep;
			let k = 0;
			if (forward) {
				const q = distance + sampleStep / 2;
				k = clamp(Math.min(q - turnIn, align - q) / ramp, 0, 1) / arc;
			}
			if (docking && distance < approach)
				k =
					0.118 *
					Math.sin((2 * Math.PI * (distance + sampleStep / 2)) / approach);
			const steer = Math.atan(d.wheelbase * k);
			path.push({ ...p, distance, steer });
			p = advance(p, steer, direction * sampleStep, d);
			if (docking) p.trailer = 0;
		}
	}
	const last = path[path.length - 1];
	return {
		start: path[0],
		target: axle(last, d),
		path,
		direction,
		turnIn,
		follow,
		align,
	};
}

// Street union with rounded kerb returns, shared with the mesh and map.
export function inside(p: Point) {
	if (Math.abs(p.z) > endRoad - 1.16 || p.x < -endRoad || p.x > halfRoad)
		return false;
	if (p.x >= -halfRoad || Math.abs(p.z) <= halfRoad) return true;
	const dx = p.x + halfRoad + cornerRadius,
		dz = halfRoad + cornerRadius - Math.abs(p.z);
	return dx > 0 && dz > 0 && dx * dx + dz * dz > cornerRadius ** 2;
}

export function boundary() {
	const h = halfRoad,
		r = cornerRadius;
	const points: Point[] = [
		{ x: h, z: -endRoad },
		{ x: h, z: endRoad },
		{ x: -h, z: endRoad },
	];
	for (let i = 0; i <= 36; i++) {
		const a = (i * Math.PI) / 72;
		points.push({ x: -h - r + r * Math.cos(a), z: h + r - r * Math.sin(a) });
	}
	points.push({ x: -endRoad, z: h }, { x: -endRoad, z: -h });
	for (let i = 36; i >= 0; i--) {
		const a = (i * Math.PI) / 72;
		points.push({ x: -h - r + r * Math.cos(a), z: -h - r + r * Math.sin(a) });
	}
	points.push({ x: -h, z: -endRoad });
	return points;
}

function outside(points: Point[]) {
	for (let i = 0; i < points.length; i++) {
		const a = points[i],
			b = points[(i + 1) % points.length];
		for (let n = 0; n < 24; n++) {
			if (
				!inside({
					x: a.x + ((b.x - a.x) * n) / 24,
					z: a.z + ((b.z - a.z) * n) / 24,
				})
			)
				return true;
		}
	}
	return false;
}
export function collision(p: Rig, d: Dimensions, attached = true) {
	const b = body(d);
	if (outside(carOutline(p, d))) return "Car at the kerb";
	if (attached && outside(outline(axle(p, d), d.width, b.boxFront, b.boxBack)))
		return "Trailer at the kerb";
	if (attached && hitchContact(p, d)) return jackknifed;
	return "";
}

// How far a vehicle stands beside a line, positive to its right.
export const lateralDistance = (p: Point, line: Pose) =>
	(p.x - line.x) * Math.cos(line.yaw) + (p.z - line.z) * Math.sin(line.yaw);
export function dockError(p: Pose, parked: Pose, d: Dimensions) {
	const socket = offset(parked, 0, -d.drawbar);
	const hitch = ball(p, d);
	return { lateral: socket.x - hitch.x, back: socket.z - hitch.z };
}
export function nearest(p: Rig, r: Route) {
	let best = 0,
		cost = Infinity;
	for (let i = 0; i < r.path.length; i += 4) {
		const t = r.path[i];
		const error = (p.x - t.x) ** 2 + (p.z - t.z) ** 2;
		if (error < cost) {
			best = i;
			cost = error;
		}
	}
	return r.path[clamp(best, 0, r.path.length - 1)];
}
