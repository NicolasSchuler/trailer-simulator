import { exitLaneStart, maxKerbGap } from "./assessment.ts";
import {
	boundary,
	endRoad,
	halfRoad,
	straightCones,
	straightMarkerHalfLength,
} from "./course.ts";
import { bay, stopLine } from "./drive.ts";
import type { Point, Pose } from "./rig.ts";
import { advance, axle, axleOffset, ball, body, carWidth } from "./rig.ts";
import type { Session } from "./session.ts";
import { yardCones, yardGate } from "./yard.ts";

const road = boundary();
const yellow = "#ffc248";

// Turn and town zones apply to both bodies. The shorter drills use the
// trailer axle as a reference. Heading, articulation and obstacles still apply.
function finishZone(s: Session) {
	if (s.challenge) return s.challenge.zone;
	const target = s.route.target;
	switch (s.course) {
		case "corner":
		case "forward":
			return {
				x: -endRoad,
				z: s.course === "forward" ? -halfRoad : 0,
				width: exitLaneStart + endRoad,
				length: halfRoad,
			};
		case "drive":
			return {
				x: bay.left,
				z: bay.front,
				width: bay.right - bay.left,
				length: bay.back - bay.front,
			};
		case "straight":
			return {
				x: halfRoad - Math.max(carWidth, s.d.width) / 2 - maxKerbGap,
				z: target.z - straightMarkerHalfLength,
				width: maxKerbGap,
				length: straightMarkerHalfLength * 2,
			};
		case "point":
		case "recover":
			return {
				x: target.x - yardGate.halfWidth,
				z: target.z - yardGate.halfLength,
				width: 2 * yardGate.halfWidth,
				length: 2 * yardGate.halfLength,
			};
	}
}

export function drawMap(canvas: HTMLCanvasElement, s: Session) {
	const c = canvas.getContext("2d");
	if (!c) return;
	const w = canvas.width,
		h = canvas.height;
	const forward = s.course === "forward";
	const docking = s.course === "couple" || s.course === "uncouple";
	const simple = s.course === "straight" || docking;
	const town = s.course === "drive";
	const trailer = s.parked;
	const d = s.d;
	const b = body(d);
	const centre = s.challenge
		? s.challenge.centre
		: s.inYard
			? { x: 80, z: 0 }
			: town
				? { x: -15, z: -14 }
				: simple
					? { x: 1.04, z: docking ? -7.7 : -6.55 }
					: { x: forward ? -8.1 : -6.55, z: forward ? -11 : -6.5 };
	const scale = s.challenge
		? Math.min(w / 36, h / 35)
		: town
			? Math.min(w / 46, h / 49)
			: s.inYard
				? Math.min(w / 23, h / 25)
				: Math.min(
						w / (simple ? 20 : forward ? 33 : 30),
						h / (docking ? 20 : forward ? 34 : 27.5),
					);
	// Keep the full rig in frame if the learner continues along the side
	// street beyond the example stop, without moving the map during turn-in.
	if (!s.challenge && (forward || s.course === "corner")) {
		const leftmost = Math.min(s.pose.x - b.carFront, trailer.x - b.boxBack);
		centre.x = Math.min(centre.x, leftmost + w / (2 * scale) - 1);
	}
	c.fillStyle = "#192728";
	c.fillRect(0, 0, w, h);
	c.save();
	c.translate(w * 0.5, h * 0.5);
	c.scale(scale, scale);
	if (forward) c.rotate(Math.PI);
	c.translate(-centre.x, -centre.z);
	const trace = (pts: Point[]) => {
		c.beginPath();
		for (const pt of pts) c.lineTo(pt.x, pt.z);
	};
	if (s.challenge) {
		trace(s.challenge.edges);
		c.closePath();
		c.fillStyle = "#39454d";
		c.fill();
		c.strokeStyle = "#829093";
		c.lineWidth = 0.21;
		c.stroke();
		for (const obstacle of s.challenge.obstacles) {
			if (obstacle.low) continue;
			trace(obstacle.points);
			c.closePath();
			c.fillStyle = "#bdafa2";
			c.fill();
		}
	} else {
		trace(road);
		c.closePath();
		c.fillStyle = "#39454d";
		c.fill();
		c.strokeStyle = "#829093";
		c.lineWidth = 0.21;
		c.stroke();
		c.strokeStyle = "#899399";
		c.lineWidth = 0.095;
		c.setLineDash([1.3, 1.2]);
		for (const z of [-1, 1]) {
			trace([
				{ x: 0, z: 6 * z },
				{ x: 0, z: 46 * z },
			]);
			c.stroke();
		}
		trace([
			{ x: -6, z: 0 },
			{ x: -44, z: 0 },
		]);
		c.stroke();
		c.setLineDash([]);
	}
	const at = (p: Pose, paint: () => void) => {
		c.save();
		c.translate(p.x, p.z);
		c.rotate(p.yaw);
		paint();
		c.restore();
	};
	if (s.inYard) {
		c.fillStyle = "#344349";
		c.fillRect(60, -23, 40, 46);
		c.fillStyle = "#97a3a6";
		for (const x of [77, 83]) c.fillRect(x, -23, 0.1, 46);
	}
	const zone = finishZone(s);
	if (zone) {
		c.fillStyle = "#71e0ab33";
		c.fillRect(zone.x, zone.z, zone.width, zone.length);
		if (!s.challenge && s.course === "corner") {
			// Only the wider body's kerb-facing edge belongs in this strip.
			c.fillStyle = "#8ff9ca66";
			c.fillRect(zone.x, halfRoad - maxKerbGap, zone.width, maxKerbGap);
		}
		c.strokeStyle = "#78e5b3";
		c.lineWidth = town ? bay.stripe : 0.18;
		c.strokeRect(zone.x, zone.z, zone.width, zone.length);
	}
	if (town) {
		c.fillStyle = "#fff";
		c.fillRect(stopLine.x, stopLine.z, stopLine.width, stopLine.length);
	}
	if (s.course === "straight" || s.inYard) {
		c.fillStyle = "#ff9460";
		for (const marker of s.inYard ? yardCones : straightCones(s.route.target)) {
			c.beginPath();
			c.arc(marker.x, marker.z, 0.22, 0, Math.PI * 2);
			c.fill();
		}
	}
	for (const car of s.parkedVehicles)
		at(car, () => {
			c.fillStyle = "#768591";
			c.beginPath();
			c.roundRect(-0.92, -3.6, 1.84, 4.49, 0.38);
			c.fill();
			c.fillStyle = "#22303b";
			c.fillRect(-0.77, -2.62, 1.54, 0.72);
			c.fillRect(-0.73, -0.081, 1.46, 0.56);
		});
	for (const actor of s.encounter.actors)
		at(actor, () => {
			c.fillStyle = "#ff9661";
			if (actor.kind === "car") {
				c.fillRect(-0.92, -3.6, 1.84, 4.49);
				c.fillStyle = "#22303b";
				c.fillRect(-0.7, -2.62, 1.4, 0.72);
			} else {
				c.beginPath();
				c.arc(0, 0, 0.5, 0, Math.PI * 2);
				c.fill();
				if (actor.kind === "cyclist") c.fillRect(-0.15, -1, 0.3, 2);
			}
		});
	// The dashed line is the sample trailer-axle path, or tow-ball path while docking.
	const path = s.route.path
		.filter((_, i) => !(i % 14) || i === s.end)
		.map((p) => (docking ? ball(p, d) : axle(p, d)));
	trace(path);
	c.lineWidth = 0.195;
	c.strokeStyle = yellow;
	c.setLineDash([0.52, 0.48]);
	c.stroke();
	c.setLineDash([]);
	// The ring marks only the example's final axle position.
	if (zone) {
		const goal = s.route.target;
		c.beginPath();
		c.arc(goal.x, goal.z, 0.37, 0, Math.PI * 2);
		c.fillStyle = "#10191f";
		c.fill();
		c.stroke();
	}
	// Link the visible mouth of the junction to the example's axle position.
	// The two may be slightly offset when the learner changes the drawbar.
	if (
		!s.challenge &&
		s.course === "corner" &&
		s.sample.distance < s.route.follow
	) {
		const turn = s.route.path.find((p) => p.distance >= s.route.turnIn);
		if (turn) {
			const goal = axle(turn, d);
			const near = exitLaneStart;
			trace([{ x: near, z: -halfRoad }, goal]);
			c.lineWidth = 0.13;
			c.stroke();
			c.beginPath();
			c.arc(goal.x, goal.z, 0.38, 0, 2 * Math.PI);
			c.fillStyle = yellow;
			c.fill();
			c.beginPath();
			c.roundRect(near + 0.4, -halfRoad - 2.45, 5.8, 2.04, 0.44);
			c.fillStyle = "#10191f";
			c.fill();
			c.font = '650 1.38px "Inter Variable", sans-serif';
			c.textBaseline = "middle";
			c.textAlign = "center";
			c.fillStyle = yellow;
			c.fillText("Turn in", near + 3.3, -halfRoad - 1.38);
		}
	}
	if (!s.watching && !s.rigWork) {
		let p = s.pose;
		const pts: Point[] = [];
		for (let i = 0; i < 48; i++) {
			if (s.contactAt(p)) break;
			pts.push(s.attached ? axle(p, d) : ball(p, d));
			p = advance(p, s.steer, s.travelDirection * 0.085, d);
		}
		trace(pts);
		c.strokeStyle = "#f7f8fa";
		c.lineWidth = 0.13;
		c.stroke();
	}
	at(trailer, () => {
		c.beginPath();
		c.moveTo(-d.width * 0.35, -b.boxFront);
		c.lineTo(0, -d.drawbar);
		c.lineTo(d.width * 0.35, -b.boxFront);
		c.strokeStyle = "#d3dadd";
		c.lineWidth = 0.19;
		c.stroke();
		c.fillStyle = "#e7e9e9";
		c.fillRect(-d.width / 2, -b.boxFront, d.width, b.boxFront + b.boxBack);
		c.strokeStyle = "#152028";
		c.lineWidth = 0.115;
		c.strokeRect(-d.width / 2, -b.boxFront, d.width, b.boxFront + b.boxBack);
		c.fillStyle = "#6b7b82";
		c.fillRect(-d.width / 2, 0, d.width, 0.133);
		for (const k of [-1, 1]) {
			c.fillStyle = "#141d22";
			const span = axleOffset(d);
			for (const z of span ? [-span, span] : [0])
				c.fillRect((k * d.width) / 2 - 0.13, z - 0.31, 0.26, 0.62);
			c.fillStyle = "#ff7853";
			c.fillRect(
				k * (d.width / 2 - 0.307) - 0.166,
				b.boxBack - 0.185,
				0.34,
				0.15,
			);
		}
		if (!s.attached) {
			c.fillStyle = "#74deb1";
			c.beginPath();
			c.arc(0, -d.drawbar, 0.32, 0, Math.PI * 2);
			c.fill();
		}
	});
	at(s.pose, () => {
		c.fillStyle = yellow;
		c.beginPath();
		c.roundRect(
			-carWidth / 2,
			-b.carFront,
			carWidth,
			b.carFront + b.carBack,
			0.41,
		);
		c.fill();
		c.strokeStyle = "#19232b";
		c.lineWidth = 0.09;
		c.stroke();
		c.fillStyle = "#354047";
		c.fillRect(-0.728, -d.wheelbase + 0.16, 1.456, 0.76);
		c.fillRect(-0.685, -0.118, 1.37, 0.54);
		c.fillStyle = "#fff9d1";
		for (const k of [-1, 1])
			c.fillRect(k * 0.55 - 0.2, -b.carFront + 0.12, 0.38, 0.16);
		c.fillStyle = yellow;
		c.beginPath();
		c.arc(0, d.overhang, 0.194, 0, Math.PI * 2);
		c.fill();
	});
	c.restore();
}
