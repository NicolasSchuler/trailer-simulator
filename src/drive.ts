import * as T from "three";
import type { Route, Sample } from "./course.ts";
import { halfRoad, nearest } from "./course.ts";
import { t } from "./language.ts";
import type { Dimensions, Rig } from "./rig.ts";
import { advance, angle, axle, body, carOutline, outline, rad } from "./rig.ts";
import { box, canvasTexture, cylinder, group, mesh } from "./shapes.ts";
import { about } from "./words.ts";

// The approach runs east on the side street. Positive Z is the driver's right.
// Line, observation window and parking bay are training targets in this scene.
export const stopLine = {
	x: -5.4,
	z: 0.05,
	width: 0.4,
	length: halfRoad - 0.1,
};
const parkAt = -30;
export const bay = {
	left: halfRoad - 2.7,
	right: halfRoad,
	front: parkAt - 7,
	back: parkAt + 7,
	stripe: 0.125,
};
const step = 0.02;
const approach = 22;
const corner = 12.8;
const settle = 3;
const pullIn = 12;

function gapToLine(p: Rig, d: Dimensions) {
	const [left, right] = carOutline(p, d);
	return stopLine.x - Math.max(left.x, right.x);
}

export function drivingRoute(d: Dimensions): Route {
	const path: Sample[] = [];
	const follow = approach + corner;
	const align = follow + settle + pullIn;
	// Symmetric steering ramps integrate to a quarter turn. The later
	// sinusoidal S moves both vehicles towards the kerb without a heading change.
	const ramp = 1.8;
	const curvature = (distance: number) => {
		const q = distance - approach;
		if (q > 0 && q < corner) {
			return (
				(-Math.PI / (2 * (corner - ramp))) *
				Math.min(1, q / ramp, (corner - q) / ramp)
			);
		}
		const u = (distance - follow - settle) / pullIn;
		return u > 0 && u < 1 ? 0.04 * Math.sin(2 * Math.PI * u) : 0;
	};
	let p: Rig = { x: -27.8, z: 1.75, yaw: Math.PI / 2, trailer: Math.PI / 2 };
	for (let i = 0; i < 3200; i++) {
		const distance = i * step;
		const steer = Math.atan(d.wheelbase * curvature(distance + step / 2));
		path.push({ ...p, steer, distance });
		if (p.z <= parkAt) break;
		p = advance(p, steer, step, d);
	}
	return {
		start: path[0],
		target: axle(p, d),
		direction: 1,
		path,
		turnIn: approach,
		follow,
		align,
	};
}

export class DriveLog {
	stopped = false;
	signalLeft = false;
	left = false;
	right = false;
	signalRight = false;
	private exitX?: number;
	private pullingIn = false;
	entered = false;
	missed = "";
	still = 0;

	tick(
		p: Rig,
		d: Dimensions,
		speed: number,
		signal: number,
		seconds: number,
		look: number,
	) {
		if (this.missed) return;
		if (this.entered) {
			if (this.pullingIn || p.z >= -5) return;
			// Establish the travel line as the left turn straightens. Allow
			// small steering corrections, then check the *previous* signal at
			// the first rightward shift, or at the bay if approaching directly.
			if (Math.abs(angle(p.yaw)) <= 3 * rad) this.exitX ??= p.x;
			const movedRight = this.exitX !== undefined && p.x - this.exitX > 0.1;
			if (movedRight || p.z - body(d).carFront <= bay.back) {
				this.pullingIn = true;
				if (!this.signalRight || signal !== 1)
					this.missed = "Signal right before pulling in towards the bay.";
			} else {
				this.signalRight = signal === 1;
			}
			return;
		}
		const gap = gapToLine(p, d);
		if (gap < 0) {
			this.entered = true;
			if (!this.stopped)
				this.missed = "The car crossed the line without stopping.";
			else if (!this.left || !this.right)
				this.missed = "Check both directions before leaving the line.";
			else if (!this.signalLeft || signal !== -1)
				this.missed = "Keep the left indicator on when leaving the line.";
			return;
		}
		this.signalLeft = signal === -1;
		if (gap > 1.3 || p.z <= 0) {
			this.stopped = false;
			this.left = false;
			this.right = false;
			this.still = 0;
		} else if (speed === 0) {
			this.still += seconds;
			if (this.still >= 0.12) this.stopped = true;
			// The driver needs to turn towards the cross street. A rearward
			// glance down the trailer does not show the traffic approaching it.
			if (Math.abs(look + Math.PI / 2) < 0.61) this.left = true;
			if (Math.abs(look - Math.PI / 2) < 0.61) this.right = true;
		}
	}
}

export function driveAdvice(p: Rig, d: Dimensions, r: Route, log: DriveLog) {
	const tip = (title: string, detail: string, part: number, done = false) => ({
		title,
		detail,
		part,
		done,
	});
	if (log.missed)
		return tip(
			"Retry the junction",
			t`${t(log.missed)} Restart the exercise.`,
			-1,
		);
	if (!log.entered) {
		const gap = gapToLine(p, d);
		if (!log.stopped) {
			const distance = t`Stop before the white line, ${about(gap)} ahead.`;
			return tip(
				"Approach the stop sign",
				log.signalLeft
					? distance
					: t`Check mirrors and signal left. ${distance}`,
				0,
			);
		}
		if (!log.signalLeft)
			return tip(
				"Signal left",
				"Check mirrors and switch on the left indicator {with signalLeft} before proceeding.",
				1,
			);
		if (!log.left || !log.right) {
			const side =
				!log.left && !log.right
					? "left {with lookLeft} and right {with lookRight}"
					: !log.left
						? "left {with lookLeft}"
						: "right {with lookRight}";
			return tip(
				"Check the main road",
				t`Stay stopped. Look ${t(side)} or drag the view. Check for cyclists and pedestrians.`,
				1,
			);
		}
	}
	if (Math.abs(angle(p.yaw)) > 8 * rad && p.z > -7) {
		const remaining = r.turnIn - nearest(p, r).distance;
		if (remaining > 0.25)
			return tip(
				"Give way",
				t`When clear, move ahead ${about(remaining)} before turning left. Keep checking both ways.`,
				1,
			);
		return tip(
			"Turn left",
			"Enter the right lane. Watch how the trailer cuts inside and allow room for the car’s nose.",
			2,
		);
	}
	// The driver may still be unwinding or countersteering out of the
	// junction. An early right signal can cancel during that correction.
	if (!log.signalRight && nearest(p, r).distance < r.follow + settle - 0.5)
		return tip(
			"Straighten up",
			"Finish the left turn. Check the mirrors and your right blind spot before signalling.",
			2,
		);
	if (!log.signalRight)
		return tip(
			"Pull in ahead",
			"Signal right {with signalRight} before moving towards the marked area.",
			2,
		);
	const a = axle(p, d);
	const parallel =
		Math.abs(angle(p.yaw)) < 6 * rad &&
		Math.abs(angle(a.yaw)) < 6 * rad &&
		Math.abs(angle(p.yaw - a.yaw)) < 5 * rad;
	const b = body(d);
	const corners = [
		...carOutline(p, d),
		...outline(a, d.width, b.boxFront, b.boxBack),
	];
	// Painted lines count as part of this practice bay. The kerb is a
	// physical boundary and gets no extra tolerance.
	const margin = bay.stripe / 2;
	if (corners.some((pt) => pt.z < bay.front - margin))
		return tip(
			"Past the target",
			"The car passed the marked area. Restart to try again.",
			-1,
		);
	const remaining = Math.max(...corners.map((pt) => pt.z)) - bay.back;
	if (remaining > margin)
		return tip(
			"Pull in on the right",
			t`The trailer is ${about(remaining)} short of the near stripe. Pull in parallel to the kerb.`,
			3,
		);
	if (
		!parallel ||
		corners.some((pt) => pt.x < bay.left - margin || pt.x > bay.right)
	)
		return tip(
			"Check your position",
			"Finish parallel to the kerb with the whole car and trailer inside the marked bay.",
			3,
		);
	return tip(
		"Stop here",
		"Brake to a standstill with both vehicles in line.",
		3,
		true,
	);
}

export function roadFurniture(parent: T.Group) {
	const root = group(parent);
	box(
		root,
		"#f9f7ec",
		stopLine.x + stopLine.width / 2,
		0.014,
		stopLine.z + stopLine.length / 2,
		stopLine.width,
		0.008,
		stopLine.length,
	).castShadow = false;
	const pole = group(root, -5.62, 0, 6.52);
	pole.rotation.y = -Math.PI / 2;
	cylinder(pole, "#939a9d", 0, 1.22, 0, 0.048, 2.44);
	cylinder(pole, "#646b6b", 0, 2.45, 0.055, 0.464, 0.047, 8).rotation.set(
		Math.PI / 2,
		Math.PI / 8,
		0,
	);
	const face = canvasTexture(512, 512, (c) => {
		c.fillStyle = "#fffcf0";
		c.fillRect(0, 0, 512, 512);
		c.beginPath();
		for (let i = 0; i < 8; i++) {
			const a = (i * Math.PI) / 4 + Math.PI / 8;
			c.lineTo(256 + 234 * Math.cos(a), 256 + 234 * Math.sin(a));
		}
		c.fillStyle = "#c41223";
		c.fill();
		c.font = "bold 145px Arial";
		c.textAlign = "center";
		c.fillStyle = "#fffcf0";
		c.fillText("STOP", 256, 306, 380);
	});
	mesh(
		pole,
		new T.CircleGeometry(0.46, 8, Math.PI / 8),
		new T.MeshBasicMaterial({ map: face }),
		0,
		2.45,
		0.081,
	).castShadow = false;
	// White parking bay just beyond the existing speed sign.
	for (const z of [bay.back, bay.front]) {
		box(
			root,
			"#f2f0e2",
			(bay.left + bay.right) / 2,
			0.014,
			z,
			bay.right - bay.left,
			0.008,
			bay.stripe,
		).castShadow = false;
	}
	box(
		root,
		"#f2f0e2",
		bay.left,
		0.014,
		(bay.front + bay.back) / 2,
		bay.stripe,
		0.008,
		bay.back - bay.front,
	).castShadow = false;
	for (const z of [parkAt + 3, parkAt - 3]) {
		box(
			root,
			"#f2f0e2",
			halfRoad - 0.35,
			0.014,
			z,
			0.56,
			0.008,
			0.125,
		).castShadow = false;
		box(root, "#222b32", halfRoad + 0.42, 0.56, z, 0.14, 0.95, 0.14);
		box(root, "#ffb239", halfRoad + 0.42, 0.88, z, 0.146, 0.16, 0.146);
	}
}
