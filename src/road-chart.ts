import { t } from "./language.ts";
import { body, carOf } from "./rig.ts";
import type { RoadDrive } from "./road-drive.ts";
import {
	along,
	bays,
	bendSpeed,
	beyond,
	crossSection,
	farLeftEdge,
	joinEnd,
	lanes,
	leaveStart,
	limits,
	median,
	motorwayLane,
	placeAt,
	roadAt,
	roadLength,
	villageEnd,
	villageStart,
	zoneAt,
} from "./road-map.ts";
import { trafficSizes } from "./road-traffic.ts";
import type { Session } from "./session.ts";

// The map for the open road. It turns with the car, so the next bend on the
// map lies the same way round as the one in the windscreen.
const land = "#22302b",
	town = "#39393a",
	tarmac = "#4d5a63",
	elsewhere = "#37434a",
	white = "#e9eef1",
	amber = "#ffbf48",
	red = "#e0523f";
const gentle = 1.4; // comfortable braking with a trailer, m/s²

type Mapped = (s: number, q: number) => { x: number; y: number };

// Both roads from end to end, also where only the other traffic goes. The
// strip of the motorway covers both carriageways.
const farEdge = farLeftEdge - 0.6 - 2 * motorwayLane;
const wholeRoads = (["country", "motorway"] as const).map((road) => {
	const { loopAt, length } = road === "country" ? lanes.ahead : lanes.right;
	const trace = (q: number) =>
		Array.from({ length: Math.ceil(length / 10) + 1 }, (_, i) =>
			beyond(road, loopAt(Math.min(i * 10, length)), q),
		);
	if (road === "country") return { width: 7, line: trace(0), gap: undefined };
	return {
		width: motorwayLane - farEdge,
		line: trace((motorwayLane + farEdge) / 2),
		gap: trace(farLeftEdge + median / 2),
	};
});

// Colour of the road at some distance ahead: white is fine at this speed, amber
// needs less speed by then, red means that braking has to start now.
function pace(road: RoadDrive, ahead: number, speed: number) {
	if (ahead < 0) return undefined;
	const wanted = bendSpeed(roadAt(road.s + ahead).k) / 3.6 + 1.5;
	if (speed <= wanted) return undefined;
	const needed = (speed ** 2 - wanted ** 2) / (2 * gentle) + speed;
	return needed > ahead ? red : amber;
}

export function drawRoadChart(canvas: HTMLCanvasElement, s: Session) {
	const c = canvas.getContext("2d");
	const { road } = s;
	if (!c || !road) return;
	const { width: w, height: h } = canvas;
	const u = w / 315; // line widths follow the size of the picture
	const range = 150 + 8 * s.speed; // metres shown ahead of the car
	const scale = (h * 0.76) / range;
	const here = placeAt(road.s, 0);
	const heading = roadAt(road.s).yaw;
	const cos = Math.cos(heading),
		sin = Math.sin(heading);
	const to = (x: number, z: number) => {
		const dx = x - here.x,
			dz = z - here.z;
		return {
			x: w / 2 + (dx * cos + dz * sin) * scale,
			y: h * 0.8 + (dz * cos - dx * sin) * scale,
		};
	};
	const at: Mapped = (distance, q) => {
		const p = placeAt(distance, q);
		return to(p.x, p.z);
	};
	const zone = zoneAt(road.s);
	c.fillStyle = zone === "village" ? town : land;
	c.fillRect(0, 0, w, h);
	const first = road.s - range * 0.3,
		last = road.s + range * 1.25;
	const step = range / 45;
	c.lineCap = "butt";
	c.lineJoin = "round";
	const follow = (line: { x: number; z: number }[]) => {
		c.beginPath();
		let on = false;
		for (const { x, z } of line) {
			const near = Math.hypot(x - here.x, z - here.z) < range * 1.6;
			const p = to(x, z);
			if (near && on) c.lineTo(p.x, p.y);
			else if (near) c.moveTo(p.x, p.y);
			on = near;
		}
		c.stroke();
	};
	for (const { width, line, gap } of wholeRoads) {
		c.strokeStyle = elsewhere;
		c.lineWidth = 9 * u + width * scale;
		follow(line);
		if (!gap) continue;
		c.strokeStyle = land;
		c.lineWidth = Math.max(1.5 * u, median * scale);
		follow(gap);
	}
	// Our own way: a carriageway of the motorway or the whole country road. The
	// middle moves over gradually where a lane begins or ends.
	const middle = (d: number) => {
		const { left, right } = crossSection(d);
		return (left + right) / 2;
	};
	const centre = (d: number) =>
		[-40, -20, 0, 20, 40].reduce((sum, near) => sum + middle(d + near), 0) / 5;
	c.strokeStyle = tarmac;
	c.lineWidth = 9 * u + 7 * scale;
	c.beginPath();
	for (let d = first; d <= last; d += step) {
		const p = at(d, centre(d));
		c.lineTo(p.x, p.y);
	}
	c.stroke();
	// The line down the middle carries the pace.
	c.lineWidth = 2.6 * u;
	for (let d = first; d < last; d += step * 2) {
		const from = at(d, centre(d)),
			until = at(d + step * 1.25, centre(d + step * 1.25));
		c.strokeStyle = pace(road, d - road.s, s.speed) ?? "#aab6bd";
		c.lineWidth = (c.strokeStyle === "#aab6bd" ? 1.6 : 4.5) * u;
		c.beginPath();
		c.moveTo(from.x, from.y);
		c.lineTo(until.x, until.y);
		c.stroke();
	}
	drawSigns(c, road, at, range, u);
	for (const v of road.traffic.vehicles) {
		const pose = road.traffic.pose(v);
		const p = to(pose.x, pose.z);
		if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) continue;
		const { front, back, width } = trafficSizes[v.kind];
		c.save();
		c.translate(p.x, p.y);
		c.rotate(pose.yaw - heading);
		c.fillStyle = "#93a5b1";
		const long = Math.max((front + back) * scale, 7 * u),
			wide = Math.max(width * scale, 4 * u);
		c.beginPath();
		c.roundRect(-wide / 2, -long * (front / (front + back)), wide, long, u);
		c.fill();
		c.restore();
	}
	drawRig(c, s, to, heading, Math.max(scale, 2.1 * u));
}

function drawSigns(
	c: CanvasRenderingContext2D,
	road: RoadDrive,
	at: Mapped,
	range: number,
	u: number,
) {
	const visible = (s: number) => {
		const far = along(road.s, s);
		return far > -range * 0.1 && far < range;
	};
	const board = (s: number, draw: (x: number, y: number) => void) => {
		if (!visible(s)) return;
		const p = at(s, crossSection(s).right);
		draw(p.x + 21 * u, p.y);
	};
	c.textAlign = "center";
	c.textBaseline = "middle";
	for (const { from, speed } of limits)
		board(from, (x, y) => {
			c.beginPath();
			c.arc(x, y, 9.5 * u, 0, 2 * Math.PI);
			c.fillStyle = white;
			c.fill();
			c.strokeStyle = "#d6342b";
			c.lineWidth = 3 * u;
			c.stroke();
			c.fillStyle = "#14181c";
			c.font = `750 ${9.5 * u}px "Inter Variable", sans-serif`;
			c.fillText(String(speed), x, y + 0.6 * u);
		});
	for (const { from } of [bays.north, bays.south])
		board(from, (x, y) => {
			c.fillStyle = "#1f6bd0";
			c.beginPath();
			c.roundRect(x - 9 * u, y - 9 * u, 18 * u, 18 * u, 3 * u);
			c.fill();
			c.fillStyle = "#fff";
			c.font = `750 ${13 * u}px "Inter Variable", sans-serif`;
			c.fillText("P", x, y + 0.8 * u);
		});
}

// Car and trailer never get smaller than a clearly visible size.
function drawRig(
	c: CanvasRenderingContext2D,
	s: Session,
	to: (x: number, z: number) => { x: number; y: number },
	heading: number,
	scale: number,
) {
	const { d, pose } = s;
	const b = body(d);
	const { x, y } = to(pose.x, pose.z);
	c.save();
	c.translate(x, y);
	c.rotate(pose.yaw - heading);
	c.scale(scale, scale);
	const wide = carOf(d).width;
	c.fillStyle = amber;
	c.beginPath();
	c.roundRect(-wide / 2, -b.carFront, wide, b.carFront + b.carBack, 0.5);
	c.fill();
	c.fillStyle = "#2b353c";
	c.fillRect(-wide * 0.38, -d.wheelbase + 0.2, wide * 0.76, 0.8);
	c.translate(0, d.overhang);
	c.rotate(pose.trailer - pose.yaw);
	c.fillStyle = white;
	c.fillRect(
		-d.width / 2,
		d.drawbar - b.boxFront,
		d.width,
		b.boxFront + b.boxBack,
	);
	c.fillRect(-0.12, 0, 0.24, d.drawbar);
	c.restore();
}

// The whole loop for the enlarged map.
const outline = Array.from({ length: 401 }, (_, i) => {
	const p = roadAt((i / 400) * roadLength);
	return { x: p.x, z: p.z, s: p.s, zone: zoneAt(p.s) };
});
const bounds = {
	left: Math.min(...outline.map((p) => p.x)),
	right: Math.max(...outline.map((p) => p.x)),
	top: Math.min(...outline.map((p) => p.z)),
	bottom: Math.max(...outline.map((p) => p.z)),
};
const middle = {
	x: (bounds.left + bounds.right) / 2,
	z: (bounds.top + bounds.bottom) / 2,
};
const names = [
	{ text: "Country road", s: villageStart * 0.62 },
	{ text: "Village", s: (villageStart + villageEnd) / 2 },
	{ text: "Motorway", s: (joinEnd + leaveStart) / 2 },
];

// The loop is three times as long as it is wide, so in a wide window it lies
// down with its start on the left.
function wholeRoadView(w: number, h: number, u: number) {
	const lying = w > h;
	const long = bounds.bottom - bounds.top,
		wide = bounds.right - bounds.left;
	const scale = Math.min(
		(w - (lying ? 130 : 210) * u) / (lying ? long : wide),
		(h - (lying ? 150 : 110) * u) / (lying ? wide : long),
	);
	const to = (x: number, z: number) => {
		const dx = (x - middle.x) * scale,
			dz = (z - middle.z) * scale;
		return lying
			? { x: w / 2 + dz, y: h / 2 - dx }
			: { x: w / 2 + dx, y: h / 2 + dz };
	};
	// A place beside the road, some picture dots to the outside of the loop.
	const beside = (s: number, dots: number) => {
		const p = placeAt(s, 0),
			out = placeAt(s, -10);
		const from = to(p.x, p.z),
			until = to(out.x, out.z);
		const far = Math.hypot(until.x - from.x, until.y - from.y);
		return {
			x: from.x + ((until.x - from.x) / far) * dots,
			y: from.y + ((until.y - from.y) / far) * dots,
		};
	};
	return { to, beside, turned: lying ? -Math.PI / 2 : 0 };
}

export function drawWholeRoad(canvas: HTMLCanvasElement, s: Session) {
	const c = canvas.getContext("2d");
	const { road } = s;
	if (!c || !road) return;
	const { width: w, height: h } = canvas;
	const u = Math.min(w / 640, h / 440);
	const { to, beside, turned } = wholeRoadView(w, h, u);
	// Text stays readable on a phone, where the picture is small.
	const letters = Math.max(15 * u, (12 * w) / (canvas.clientWidth || w));
	c.fillStyle = land;
	c.fillRect(0, 0, w, h);
	c.lineCap = c.lineJoin = "round";
	const draw = (colour: string, thick: (zone: string) => number) => {
		c.strokeStyle = colour;
		for (let i = 1; i < outline.length; i++) {
			const width = thick(outline[i].zone);
			if (!width) continue;
			c.lineWidth = width * u;
			const from = to(outline[i - 1].x, outline[i - 1].z),
				until = to(outline[i].x, outline[i].z);
			c.beginPath();
			c.moveTo(from.x, from.y);
			c.lineTo(until.x, until.y);
			c.stroke();
		}
	};
	const motorway = (zone: string) => zone === "motorway";
	draw("#3a3f41", (zone) => (zone === "village" ? 62 : 0));
	draw("#7e8d96", (zone) => (motorway(zone) ? 19 : 11));
	draw("#4d5a63", (zone) => (motorway(zone) ? 15 : 8));
	draw("#7e8d96", (zone) => (motorway(zone) ? 2 : 0));
	// The part already driven.
	c.strokeStyle = amber;
	c.lineWidth = 4 * u;
	c.beginPath();
	for (let d = road.s - road.travelled; d <= road.s; d += 12) {
		const p = placeAt(d, 0);
		const { x, y } = to(p.x, p.z);
		c.lineTo(x, y);
	}
	c.stroke();
	c.font = `600 ${letters}px "Inter Variable", sans-serif`;
	c.textBaseline = "middle";
	c.fillStyle = white;
	for (const { text, s: place } of names) {
		const on = beside(place, 0),
			// The village lies inside the loop, clear of the other names.
			offset = text === "Village" ? -31 * u - letters : 9 * u + letters,
			{ x, y } = beside(place, offset);
		const sideways = Math.abs(x - on.x) > Math.abs(y - on.y);
		c.textAlign = !sideways ? "center" : x > on.x ? "left" : "right";
		c.fillText(t(text), x, y);
	}
	// The lay-bys. The one to reach has an amber frame.
	c.textAlign = "center";
	c.font = `750 ${15 * u}px "Inter Variable", sans-serif`;
	for (const bay of [bays.north, bays.south]) {
		const { x, y } = beside((bay.from + bay.to) / 2, 28 * u);
		const goal = road.target && Math.abs(along(bay.from, road.target.from)) < 1;
		c.beginPath();
		c.roundRect(x - 12 * u, y - 12 * u, 24 * u, 24 * u, 4 * u);
		c.fillStyle = "#1f6bd0";
		c.fill();
		if (goal) {
			c.strokeStyle = amber;
			c.lineWidth = 3 * u;
			c.stroke();
		}
		c.fillStyle = "#fff";
		c.fillText("P", x, y + u);
	}
	const { x, y } = to(s.pose.x, s.pose.z);
	c.save();
	c.translate(x, y);
	c.rotate(s.pose.yaw + turned);
	c.fillStyle = amber;
	c.strokeStyle = "#14181c";
	c.lineWidth = 2 * u;
	c.beginPath();
	c.moveTo(0, -13 * u);
	c.lineTo(9 * u, 11 * u);
	c.lineTo(0, 6 * u);
	c.lineTo(-9 * u, 11 * u);
	c.closePath();
	c.fill();
	c.stroke();
	c.restore();
}

// Where the car and the trailer are between the lines of their lane.
export function drawLane(canvas: HTMLCanvasElement, s: Session) {
	const c = canvas.getContext("2d");
	const { road } = s;
	if (!c || !road) return;
	const { width: w, height: h } = canvas;
	const { lane } = road.section;
	const scale = (w * 0.68) / lane;
	const trailer = road.trailerQ - road.q + road.laneOffset;
	c.clearRect(0, 0, w, h);
	c.fillStyle = white;
	for (const side of [-1, 1])
		c.fillRect(w / 2 + (side * lane * scale) / 2 - 2.5, 2, 5, h - 4);
	const block = (off: number, wide: number, y: number, colour: string) => {
		const outside = Math.abs(off) + wide / 2 > lane / 2 + 0.1;
		c.fillStyle = outside ? red : colour;
		c.beginPath();
		c.roundRect(w / 2 + (off - wide / 2) * scale, y, wide * scale, 19, 5);
		c.fill();
	};
	block(road.laneOffset, carOf(s.d).width, 6, amber);
	block(trailer, s.d.width, 31, "#b9c6ce");
}
