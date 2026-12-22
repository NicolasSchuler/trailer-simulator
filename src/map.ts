import { exitLaneStart, maxKerbGap } from "./assessment.ts";
import { bayEnd, type Challenge, entrance } from "./challenge.ts";
import { boundary, endRoad, halfRoad } from "./course.ts";
import { bay, stopLine } from "./drive.ts";
import { t } from "./language.ts";
import { straightCones, straightMarkerHalfLength } from "./parking.ts";
import type { Point, Pose } from "./rig.ts";
import { advance, axle, axleOffset, ball, body, carOf } from "./rig.ts";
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
				x: halfRoad - Math.max(carOf(s.d).width, s.d.width) / 2 - maxKerbGap,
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

// The yard is empty, so its map only shows the rig and the way it goes. The
// frame stands still during the drive: only the rig moves in it.
const frames = new WeakMap<Session["route"], { z: number; length: number }>();
function yardFrame({ route, d }: Session) {
	const known = frames.get(route);
	if (known) return known;
	const { carFront, boxBack } = body(d);
	const ends = [route.path[0], route.path[route.path.length - 1]];
	const top = Math.min(...ends.map((p) => p.z)) - carFront - 2.5;
	const bottom = Math.max(...ends.map((p) => axle(p, d).z)) + boxBack + 2.5;
	const frame = { z: (top + bottom) / 2, length: bottom - top };
	frames.set(route, frame);
	return frame;
}

const docking = (s: Session) =>
	s.course === "couple" || s.course === "uncouple";

// The part of the world that the map shows, in metres.
interface Frame extends Point {
	width: number;
	length: number;
}
function frameOf(s: Session): Frame {
	if (s.challenge) return { ...s.challenge.centre, width: 36, length: 35 };
	if (s.inYard) {
		const { z, length } = yardFrame(s);
		return { x: 80, z, width: 12, length };
	}
	if (docking(s)) return { x: 1.04, z: -7.7, width: 20, length: 20 };
	switch (s.course) {
		case "drive":
			return { x: -15, z: -14, width: 46, length: 49 };
		case "straight":
			return { x: 1.04, z: -6.55, width: 20, length: 27.5 };
		case "forward":
			return { x: -8.1, z: -11, width: 33, length: 34 };
		default:
			return { x: -6.55, z: -6.5, width: 30, length: 27.5 };
	}
}

type Pen = CanvasRenderingContext2D;
function trace(c: Pen, points: Point[]) {
	c.beginPath();
	for (const { x, z } of points) c.lineTo(x, z);
}
function area(c: Pen, points: Point[], colour: string) {
	trace(c, points);
	c.closePath();
	c.fillStyle = colour;
	c.fill();
}
function dot(c: Pen, { x, z }: Point, radius: number) {
	c.beginPath();
	c.arc(x, z, radius, 0, Math.PI * 2);
}
function at(c: Pen, p: Pose, paint: () => void) {
	c.save();
	c.translate(p.x, p.z);
	c.rotate(p.yaw);
	paint();
	c.restore();
}

export function drawMap(
	canvas: HTMLCanvasElement,
	s: Session,
	centre = frameOf(s),
) {
	const c = canvas.getContext("2d");
	if (!c) return;
	const { width: w, height: h } = canvas;
	const scale = Math.min(w / centre.width, h / centre.length);
	// Keep the full rig in frame if the learner continues along the side
	// street beyond the example stop, without moving the map during turn-in.
	if (!s.challenge && (s.course === "forward" || s.course === "corner")) {
		const { carFront, boxBack } = body(s.d);
		const leftmost = Math.min(s.pose.x - carFront, s.parked.x - boxBack);
		centre.x = Math.min(centre.x, leftmost + w / (2 * scale) - 1);
	}
	c.fillStyle = "#192728";
	c.fillRect(0, 0, w, h);
	c.save();
	c.translate(w * 0.5, h * 0.5);
	c.scale(scale, scale);
	if (s.course === "forward") c.rotate(Math.PI);
	c.translate(-centre.x, -centre.z);
	drawGround(c, s);
	const zone = finishZone(s);
	if (zone) drawZone(c, s, zone);
	drawOthers(c, s);
	drawExample(c, s, !!zone);
	drawTurnIn(c, s);
	if (!s.watching && !s.rigWork) drawPrediction(c, s);
	at(c, s.parked, () => drawTrailer(c, s));
	at(c, s.pose, () => drawCar(c, s));
	c.restore();
}

// What tells the harder places apart from above: a hedge and brick pillars, a
// field and timber posts, or a roof.
const walls = {
	driveway: "#a98563",
	farm: "#c08d56",
	garage: "#d5cdbe",
	parking: "#bdafa2",
	blind: "#a98563",
};
function drawField(c: Pen, place: Challenge) {
	c.strokeStyle = "#36452a";
	c.lineWidth = 0.6;
	for (let z = place.plan.width / 2 + 1.6; z < 24; z += 1.5)
		for (const side of [-1, 1]) {
			const ends = [entrance + 0.6, bayEnd - 12];
			trace(
				c,
				ends.map((u) => ({ x: place.worldX(u), z: side * z })),
			);
			c.stroke();
		}
}
function drawPlace(c: Pen, place: Challenge) {
	const { site, width } = place.plan;
	const half = width / 2;
	const left = Math.min(place.worldX(entrance), place.worldX(bayEnd));
	const length = entrance - bayEnd;
	if (site === "garage") {
		c.fillStyle = "#d5cdbe24";
		c.fillRect(left, -half, length, width);
		c.strokeStyle = "#d5cdbe55";
		c.lineWidth = 0.16;
		for (let x = left + 1.25; x < left + length; x += 1.25) {
			trace(c, [
				{ x, z: -half },
				{ x, z: half },
			]);
			c.stroke();
		}
	}
	for (const side of [-1, 1]) {
		if (site === "driveway" || site === "blind")
			for (let u = entrance - 0.6; u > bayEnd; u -= 1.9) {
				dot(c, { x: place.worldX(u), z: side * (half + 1.7) }, 1.2);
				c.fillStyle = "#3f7a52";
				c.fill();
			}
		if (site === "parking") continue;
		const post = {
			x: place.worldX(entrance - 0.16),
			z: side * (place.mouth + 0.36),
		};
		c.fillStyle = site === "farm" ? "#ffd27a" : "#d0694b";
		if (site === "farm") {
			dot(c, post, 0.55);
			c.fill();
		} else if (site !== "garage") c.fillRect(post.x - 0.5, post.z - 0.5, 1, 1);
	}
}

function drawGround(c: Pen, s: Session) {
	const place = s.challenge;
	if (place?.plan.site === "farm") drawField(c, place);
	area(c, place ? place.edges : road, "#39454d");
	c.strokeStyle = "#829093";
	c.lineWidth = 0.21;
	c.stroke();
	if (place) {
		for (const obstacle of place.obstacles)
			if (!obstacle.low) area(c, obstacle.points, walls[place.plan.site]);
		drawPlace(c, place);
		return;
	}
	c.strokeStyle = "#899399";
	c.lineWidth = 0.095;
	c.setLineDash([1.3, 1.2]);
	for (const [from, to] of [
		[
			{ x: 0, z: -6 },
			{ x: 0, z: -46 },
		],
		[
			{ x: 0, z: 6 },
			{ x: 0, z: 46 },
		],
		[
			{ x: -6, z: 0 },
			{ x: -44, z: 0 },
		],
	]) {
		trace(c, [from, to]);
		c.stroke();
	}
	c.setLineDash([]);
	if (s.inYard) {
		c.fillStyle = "#344349";
		c.fillRect(60, -23, 40, 46);
		c.fillStyle = "#97a3a6";
		for (const x of [77, 83]) c.fillRect(x, -23, 0.1, 46);
	}
}

type Zone = NonNullable<ReturnType<typeof finishZone>>;
function drawZone(c: Pen, s: Session, zone: Zone) {
	const town = s.course === "drive";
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
	if (town) {
		c.fillStyle = "#fff";
		c.fillRect(stopLine.x, stopLine.z, stopLine.width, stopLine.length);
	}
}

// Cones, parked cars and everybody else on the road.
function drawOthers(c: Pen, s: Session) {
	if (s.course === "straight" || s.inYard) {
		c.fillStyle = "#ff9460";
		for (const cone of s.inYard ? yardCones : straightCones(s.route.target)) {
			dot(c, cone, 0.22);
			c.fill();
		}
	}
	for (const car of s.parkedVehicles)
		at(c, car, () => {
			c.fillStyle = "#768591";
			c.beginPath();
			c.roundRect(-0.92, -3.6, 1.84, 4.49, 0.38);
			c.fill();
			c.fillStyle = "#22303b";
			c.fillRect(-0.77, -2.62, 1.54, 0.72);
			c.fillRect(-0.73, -0.081, 1.46, 0.56);
		});
	for (const actor of s.encounter.actors)
		at(c, actor, () => {
			c.fillStyle = "#ff9661";
			if (actor.kind === "car") {
				c.fillRect(-0.92, -3.6, 1.84, 4.49);
				c.fillStyle = "#22303b";
				c.fillRect(-0.7, -2.62, 1.4, 0.72);
				return;
			}
			dot(c, { x: 0, z: 0 }, 0.5);
			c.fill();
			if (actor.kind === "cyclist") c.fillRect(-0.15, -1, 0.3, 2);
		});
}

// The dashed line is the path of the example's trailer axle, or of its tow
// ball while docking. The ring marks the axle's final position.
function drawExample(c: Pen, s: Session, ring: boolean) {
	const { path, target } = s.route;
	trace(
		c,
		path
			.filter((_, i) => !(i % 14) || i === s.end)
			.map((p) => (docking(s) ? ball(p, s.d) : axle(p, s.d))),
	);
	c.lineWidth = 0.195;
	c.strokeStyle = yellow;
	c.setLineDash([0.52, 0.48]);
	c.stroke();
	c.setLineDash([]);
	if (!ring) return;
	dot(c, target, 0.37);
	c.fillStyle = "#10191f";
	c.fill();
	c.stroke();
}

// Link the visible mouth of the junction to the example's axle position.
// The two may be slightly offset when the learner changes the drawbar.
function drawTurnIn(c: Pen, s: Session) {
	const { route, sample } = s;
	if (s.challenge || s.course !== "corner" || sample.distance >= route.follow)
		return;
	const turn = route.path.find((p) => p.distance >= route.turnIn);
	if (!turn) return;
	const goal = axle(turn, s.d);
	const near = exitLaneStart;
	trace(c, [{ x: near, z: -halfRoad }, goal]);
	c.lineWidth = 0.13;
	c.stroke();
	dot(c, goal, 0.38);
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
	c.fillText(t("Turn in [map]"), near + 3.3, -halfRoad - 1.38);
}

// Where the trailer goes if the wheel stays as it is.
function drawPrediction(c: Pen, s: Session) {
	const points: Point[] = [];
	let p = s.pose;
	for (let i = 0; i < 48; i++) {
		if (s.contactAt(p)) break;
		points.push(s.attached ? axle(p, s.d) : ball(p, s.d));
		p = advance(p, s.steer, s.travelDirection * 0.085, s.d);
	}
	trace(c, points);
	c.strokeStyle = "#f7f8fa";
	c.lineWidth = 0.13;
	c.stroke();
}

function drawTrailer(c: Pen, { d, attached }: Session) {
	const { boxFront, boxBack } = body(d);
	c.beginPath();
	c.moveTo(-d.width * 0.35, -boxFront);
	c.lineTo(0, -d.drawbar);
	c.lineTo(d.width * 0.35, -boxFront);
	c.strokeStyle = "#d3dadd";
	c.lineWidth = 0.19;
	c.stroke();
	c.fillStyle = "#e7e9e9";
	c.fillRect(-d.width / 2, -boxFront, d.width, boxFront + boxBack);
	c.strokeStyle = "#152028";
	c.lineWidth = 0.115;
	c.strokeRect(-d.width / 2, -boxFront, d.width, boxFront + boxBack);
	c.fillStyle = "#6b7b82";
	c.fillRect(-d.width / 2, 0, d.width, 0.133);
	const span = axleOffset(d);
	for (const k of [-1, 1]) {
		c.fillStyle = "#141d22";
		for (const z of span ? [-span, span] : [0])
			c.fillRect((k * d.width) / 2 - 0.13, z - 0.31, 0.26, 0.62);
		c.fillStyle = "#ff7853";
		c.fillRect(k * (d.width / 2 - 0.307) - 0.166, boxBack - 0.185, 0.34, 0.15);
	}
	if (attached) return;
	c.fillStyle = "#74deb1";
	dot(c, { x: 0, z: -d.drawbar }, 0.32);
	c.fill();
}

function drawCar(c: Pen, { d }: Session) {
	const { carFront, carBack } = body(d);
	const { width } = carOf(d);
	c.fillStyle = yellow;
	c.beginPath();
	c.roundRect(-width / 2, -carFront, width, carFront + carBack, 0.41);
	c.fill();
	c.strokeStyle = "#19232b";
	c.lineWidth = 0.09;
	c.stroke();
	c.fillStyle = "#354047";
	c.fillRect(-0.728, -d.wheelbase + 0.16, 1.456, 0.76);
	c.fillRect(-0.685, -0.118, 1.37, 0.54);
	c.fillStyle = "#fff9d1";
	for (const k of [-1, 1])
		c.fillRect(k * 0.55 - 0.2, -carFront + 0.12, 0.38, 0.16);
	c.fillStyle = yellow;
	dot(c, { x: 0, z: d.overhang }, 0.194);
	c.fill();
}
