import { boundary, halfRoad, route, type Sample } from "./course.ts";
import { Cup } from "./cup.ts";
import { drivingRoute, stopLine } from "./drive.ts";
import { t } from "./language.ts";
import { trailerProfiles } from "./profile.ts";
import {
	advance,
	angle,
	axle,
	axleOffset,
	ball,
	body,
	carOf,
	carOutline,
	clamp,
	type Dimensions,
	offset,
	outline,
	type Point,
	type Pose,
	type Rig,
	rad,
	steeringRatio,
	trailerHalfTrack,
} from "./rig.ts";

// Small looping pictures that show one idea each. Every rig is moved by the
// trailer model of the simulator, so what a learner sees here is what happens
// on the road. Time is the only input: the same second always gives the same
// picture. Positions are in a frame of 360 by 240 units.
export const frame = { width: 360, height: 240 };

type Spot = readonly [number, number];
interface Story {
	about: string; // what a screen reader says
	length: number; // seconds until it starts again
	moment: number; // the second that tells the idea in a still picture
	steps?: readonly number[]; // when each step of the lesson begins
	draw(t: number): void;
}

// A canvas cannot read the tokens of theme.css, so the shared ones are repeated
// here. They keep their meaning: blue is what the driver does, green is good,
// red is dangerous, amber is the car and whatever matters right now.
const ink = "#0e1317";
const paper = "#26313a";
const tarmac = "#3b4852";
const text = "#f3f5f7";
const muted = "#bcc7cf";
const amber = "#ffbf48";
const blue = "#1f6bd0";
const green = "#67d8a0";
const red = "#e04a3c";
const kerb = "#80909a";
const paint = "#d5dcde";
const panel = "#eceff0"; // side and roof of the trailer
const tyre = "#0a0e11";
const steel = "#98a5ab";
const glass = "#31404a";
const wood = "#c99a63";
const skin = "#e7b48e";
const lampOn = "#ff5a45";
const lampOff = "#a4483b";
const flash = "#ff9a3d";

const box = trailerProfiles.box.d;
const utility = trailerProfiles.utility.d;

// --- Time ---------------------------------------------------------------------
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const ramp = (t: number, from: number, to: number) => {
	const u = clamp((t - from) / (to - from), 0, 1);
	return u * u * (3 - 2 * u);
};
const during = (t: number, from: number, to: number, soft = 0.3) =>
	ramp(t, from, from + soft) - ramp(t, to - soft, to);
const blink = (t: number) => (t * 1.5) % 1 < 0.55;
const once = <T>(make: () => T) => {
	let value: T | undefined;
	return () => {
		value ??= make();
		return value;
	};
};

interface Shot {
	rig: Rig;
	steer: number;
	speed: number;
	way: number;
}
// Drive the real rig by a script and keep sixty pictures per second.
function film(
	seconds: number,
	d: Dimensions,
	start: Partial<Rig>,
	control: (t: number, now: Shot) => { steer: number; speed: number },
) {
	const shots = once(() => {
		const rig = { x: 0, z: 0, yaw: 0, trailer: 0, ...start };
		let now: Shot = { rig, steer: 0, speed: 0, way: 0 };
		return Array.from({ length: seconds * 60 + 1 }, (_, i) => {
			const shot = { ...now, ...control(i / 60, now) };
			const step = shot.speed / 60;
			now = {
				...shot,
				rig: advance(shot.rig, shot.steer, step, d),
				way: shot.way + step,
			};
			return shot;
		});
	});
	return (t: number) =>
		shots()[clamp(Math.round(t * 60), 0, shots().length - 1)];
}
const bendOf = (rig: Rig) => angle(rig.trailer - rig.yaw);
const sampleAt = (path: Sample[], distance: number) =>
	path[clamp(Math.round(distance / 0.02), 0, path.length - 1)];

// --- Pen ------------------------------------------------------------------------
let c: CanvasRenderingContext2D; // the canvas being painted
let textSize = 13; // grows when the picture is shown smaller than drawn
let wordless = false; // too small for words that anyone can read

const setFont = (size: number) => {
	c.font = `650 ${size}px "Inter Variable", system-ui, sans-serif`;
};
function write(
	words: string,
	x: number,
	y: number,
	color: string,
	size = textSize,
	align: CanvasTextAlign = "center",
) {
	if (wordless) return;
	setFont(size);
	c.textAlign = align;
	c.textBaseline = "middle";
	c.fillStyle = color;
	c.fillText(t(words), x, y + 0.5);
}
function widthOf(words: string, size = textSize) {
	setFont(size);
	return c.measureText(t(words)).width;
}
function line(color: string, width: number, ...xy: number[]) {
	c.beginPath();
	for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
	c.strokeStyle = color;
	c.lineWidth = width;
	c.stroke();
}
function finish(fill: string, edge = "", width = 1.6) {
	c.fillStyle = fill;
	c.fill();
	if (!edge) return;
	c.strokeStyle = edge;
	c.lineWidth = width;
	c.stroke();
}
function disc(x: number, y: number, r: number, fill: string, edge = "") {
	c.beginPath();
	c.arc(x, y, r, 0, Math.PI * 2);
	finish(fill, edge, r / 5);
}
function ring(x: number, y: number, r: number, color: string, width = 2) {
	c.beginPath();
	c.arc(x, y, r, 0, Math.PI * 2);
	c.strokeStyle = color;
	c.lineWidth = width;
	c.stroke();
}
function block(
	x: number,
	y: number,
	width: number,
	height: number,
	radius: number,
	fill: string,
	edge = "",
	edgeWidth = 1.6,
) {
	c.beginPath();
	c.roundRect(x, y, width, height, radius);
	finish(fill, edge, edgeWidth);
}
function shape(fill: string, edge: string, width: number, ...xy: number[]) {
	c.beginPath();
	for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
	c.closePath();
	finish(fill, edge, width);
}
function moved(x: number, y: number, turn: number, draw: () => void) {
	c.save();
	c.translate(x, y);
	c.rotate(turn);
	draw();
	c.restore();
}
function label(
	words: string,
	x: number,
	y: number,
	color = text,
	size = textSize,
) {
	if (wordless) return;
	const width = widthOf(words, size) + 16;
	const height = size + 10;
	const left = clamp(x - width / 2, 5, frame.width - width - 5);
	block(left, y - height / 2, width, height, 7, "#0e1317f0");
	write(words, left + 8, y, color, size, "left");
}
// The sentence of the moment, at the foot of the picture.
const caption = (words: string, color = text) =>
	label(words, frame.width / 2, 221, color, textSize + 1);

// Blue arrows with a white edge look like the signs for "do this". Every other
// arrow shows what happens. The edge keeps both readable on any background.
function arrow(x0: number, y0: number, x1: number, y1: number, color: string) {
	const long = Math.hypot(x1 - x0, y1 - y0);
	const neck = long - 11;
	const outlineOf = (edge: string, width: number) =>
		shape(
			color,
			edge,
			width,
			...[0, -2.6, neck, -2.6, neck, -7.5, long, 0],
			...[neck, 7.5, neck, 2.6, 0, 2.6],
		);
	moved(x0, y0, Math.atan2(y1 - y0, x1 - x0), () => {
		c.lineJoin = "round";
		outlineOf(color === blue ? "#fff" : ink, 4);
		outlineOf("", 0);
		c.lineJoin = "miter";
	});
}
const halo = (x: number, y: number, r: number, t: number) =>
	ring(x, y, r + 1.5 * Math.sin(t * 5), amber, 3);
const kmh = (speed: number) => `${Math.round(speed)} km/h`;
const degrees = (radians: number) => `${Math.round(Math.abs(radians) / rad)}°`;

// Words in a row. What is done is green, what happens now is amber.
function chips(words: readonly string[], state: (i: number) => string) {
	if (wordless) return;
	const widths = words.map((word) => widthOf(word));
	const gap = 5;
	const spare = frame.width - 16 - widths.reduce((a, b) => a + b, 0);
	const padding = (spare - gap * (words.length - 1)) / words.length;
	let x = 8;
	words.forEach((word, i) => {
		const width = widths[i] + padding;
		const now = state(i) === "now";
		const done = state(i) === "done";
		block(x, 10, width, 28, 7, now ? amber : ink, done ? green : "", 1.5);
		write(word, x + width / 2, 24, now ? "#1c1608" : done ? green : muted);
		x += width + gap;
	});
}

// --- The world from above, in metres ----------------------------------------------
interface Camera extends Point {
	at: Spot;
	scale: number;
	turn?: number;
}
function toFrame({ x, z, at, scale, turn = 0 }: Camera, p: Point): Spot {
	const dx = (p.x - x) * scale,
		dz = (p.z - z) * scale;
	const cos = Math.cos(turn),
		sin = Math.sin(turn);
	return [at[0] + dx * cos - dz * sin, at[1] + dx * sin + dz * cos];
}
function above({ x, z, at, scale, turn = 0 }: Camera, draw: () => void) {
	moved(at[0], at[1], turn, () => {
		c.scale(scale, scale);
		c.translate(-x, -z);
		draw();
	});
}
const local = (p: Pose, draw: () => void) => moved(p.x, p.z, p.yaw, draw);

// Dots on the ground show which way the rig rolls.
function ground({ x, z, scale }: Camera, spacing = 2) {
	const reach = 230 / scale;
	const size = 1.8 / scale;
	const first = (v: number) => Math.ceil((v - reach) / spacing) * spacing;
	c.fillStyle = "#60717c";
	for (let i = first(x); i < x + reach; i += spacing)
		for (let j = first(z); j < z + reach; j += spacing)
			c.fillRect(i - size / 2, j - size / 2, size, size);
}
const flat = (points: readonly Point[]) => points.flatMap((p) => [p.x, p.z]);
const trace = (points: readonly Point[], color: string, width: number) =>
	line(color, width, ...flat(points));
const area = (points: readonly Point[], color: string) =>
	shape(color, "", 0, ...flat(points));
const cone = (p: Point) => disc(p.x, p.z, 0.26, flash, ink);
function dashed(dash: number[], draw: () => void) {
	c.setLineDash(dash);
	draw();
	c.setLineDash([]);
}
// The junction of the exercises: a main road and a side street.
const kerbs = once(boundary);
function junction() {
	area(kerbs(), tarmac);
	trace([...kerbs(), kerbs()[0]], kerb, 0.2);
	dashed([1.2, 1.1], () => {
		line(paint, 0.1, -7, 0, -46, 0);
		line(paint, 0.1, 0, -5.5, 0, -46);
		line(paint, 0.1, 0, 5.5, 0, 46);
	});
}

interface Look {
	steer?: number;
	brake?: boolean;
	left?: boolean;
	right?: boolean;
	tail?: boolean; // marks the trailer's tail in blue
	load?: number; // heavy load, metres behind the axle
}
const wheel = (x: number, z: number, turn = 0) =>
	moved(x, z, turn, () => block(-0.16, -0.36, 0.32, 0.72, 0.09, tyre));
function lamps(side: number, back: number, look: Look) {
	for (const k of [-1, 1]) {
		c.fillStyle = look.brake ? lampOn : lampOff;
		c.fillRect(k * side - 0.19, back - 0.06, 0.38, 0.2);
		if (look.brake) disc(k * side, back + 0.06, 0.42, "#ff5a4578");
		if (k < 0 ? look.left : look.right)
			disc(k * (side + 0.12), back + 0.04, 0.27, flash);
	}
}
function carAbove(p: Pose, d: Dimensions, look: Look = {}) {
	const { width } = carOf(d);
	const { carFront, carBack } = body(d);
	const long = carFront + carBack;
	const front = -d.wheelbase;
	local(p, () => {
		for (const k of [-1, 1]) {
			wheel(k * (width / 2 - 0.02), 0);
			wheel(k * (width / 2 - 0.02), front, look.steer);
		}
		line(steel, 0.15, 0, carBack - 0.1, 0, d.overhang);
		block(-width / 2, -carFront, width, long, 0.46, amber, ink, 0.1);
		// The large pane is the windscreen, so front and back are easy to tell.
		c.beginPath();
		c.moveTo(-0.66, front + 1.06);
		c.lineTo(-0.77, front + 0.34);
		c.quadraticCurveTo(0, front + 0.02, 0.77, front + 0.34);
		c.lineTo(0.66, front + 1.06);
		finish(glass);
		block(-0.66, 0.16, 1.32, 0.42, 0.14, glass);
		for (const k of [-1, 1]) {
			block(k * 0.62 - 0.2, 0.1 - carFront, 0.4, 0.17, 0.05, "#fff7d6");
			if (k < 0 ? look.left : look.right)
				disc(k * (width / 2 - 0.1), 0.35 - carFront, 0.24, flash);
		}
		lamps(width / 2 - 0.24, carBack - 0.2, look);
	});
}
function trailerAbove(p: Pose, d: Dimensions, look: Look = {}) {
	const { boxFront, boxBack } = body(d);
	const half = d.width / 2;
	const span = axleOffset(d);
	local(p, () => {
		const bar = 0.1 - boxFront;
		line(steel, 0.17, -half * 0.66, bar, 0, -d.drawbar, half * 0.66, bar);
		for (const k of [-1, 1])
			for (const z of span ? [-span, span] : [0]) wheel(k * (half + 0.02), z);
		block(-half, -boxFront, d.width, boxFront + boxBack, 0.12, panel, ink, 0.1);
		if (look.load !== undefined)
			block(-0.62, look.load - 0.42, 1.24, 0.84, 0.1, "#6f7c85", ink, 0.08);
		c.fillStyle = "#8a979d";
		c.fillRect(0.1 - half, -0.06, d.width - 0.2, 0.12);
		if (look.tail)
			block(0.05 - half, boxBack - 0.5, d.width - 0.1, 0.45, 0.06, blue);
		else lamps(half - 0.3, boxBack - 0.2, look);
	});
}
function rigAbove(rig: Rig, d: Dimensions, look: Look = {}) {
	carAbove(rig, d, look);
	trailerAbove(axle(rig, d), d, look);
	const hitch = ball(rig, d);
	disc(hitch.x, hitch.z, 0.22, amber, ink);
}
// Other traffic, drawn around its centre.
const otherCar = (p: Pose, color = "#8b99a2") =>
	local(p, () => {
		block(-0.92, -2.2, 1.84, 4.4, 0.4, color, ink, 0.09);
		block(-0.7, -1.2, 1.4, 0.62, 0.1, glass);
	});
const lorry = (p: Pose) =>
	local(p, () => {
		block(-1.25, -6, 2.5, 2.2, 0.3, "#8b99a2", ink, 0.1);
		block(-1.27, -3.5, 2.54, 9.5, 0.1, "#b4bfc4", ink, 0.1);
	});
// Where the driver looks: a soft beam from the driver's seat.
const sight = "#6aa5f06b";
function gaze(p: Pose, side: number, reach = 7) {
	const eye = offset(p, -0.39, -1.35);
	const middle = p.yaw - Math.PI / 2 + side;
	c.beginPath();
	c.moveTo(eye.x, eye.z);
	c.arc(eye.x, eye.z, reach, middle - 0.25, middle + 0.25);
	c.closePath();
	finish(sight);
}

// --- The driver's hands -------------------------------------------------------------
// The rim turns with the real ratio of 15 to 1. The amber mark is its top.
function handwheel(x: number, y: number, r: number, steer: number) {
	moved(x, y, steer * steeringRatio, () => {
		ring(0, 0, r, ink, r * 0.3);
		ring(0, 0, r, "#c9d2d5", r * 0.19);
		const spoke = r * 0.88;
		line("#8d9aa0", r * 0.16, -spoke, 0, spoke, 0);
		line("#8d9aa0", r * 0.16, 0, 0, 0, spoke);
		disc(0, 0, r * 0.27, "#5c6a71");
		block(-r * 0.08, -r * 1.12, r * 0.16, r * 0.24, r * 0.06, amber);
	});
}
// A hand on the rim, `turned` radians clockwise from the bottom.
function hand(x: number, y: number, r: number, turned: number) {
	moved(x, y, turned, () => {
		const w = r * 0.58,
			h = r * 0.46;
		block(-w / 2, r - h / 2, w, h, h * 0.4, blue, "#fff", 2.4);
		for (const k of [-1, 0, 1])
			line("#fffb", 1.4, (k * w) / 4, r - h * 0.36, (k * w) / 4, r + h * 0.06);
	});
}
// A blue arrow around the wheel. Angles start at the bottom and run clockwise.
function arcArrow(x: number, y: number, r: number, from: number, to: number) {
	const side = Math.sign(to - from);
	const at = (a: number) => [x - r * Math.sin(a), y + r * Math.cos(a)];
	const way = Array.from({ length: 25 }, (_, i) =>
		at(mix(from, to - 0.15 * side, i / 24)),
	).flat();
	line("#fff", 7.8, ...way);
	line(blue, 5, ...way);
	const [x0, y0] = at(to - 0.17 * side);
	const [x1, y1] = at(to + 0.05 * side);
	arrow(x0, y0, x1, y1, blue);
}
// The way of the hand, from the bottom of the wheel.
function rimArrow(x: number, y: number, r: number, turned: number) {
	if (Math.abs(turned) > 0.7)
		arcArrow(x, y, r, 0.34 * Math.sign(turned), turned);
}
// The arrow of the signs "steer left" and "steer right", over the wheel.
const steerArrow = (x: number, y: number, r: number, side: number) =>
	arcArrow(x, y, r, Math.PI - 0.8 * side, Math.PI + 0.9 * side);

// --- A broom, seen from the side -----------------------------------------------------
// It pivots at (x, y). A positive lean moves the brush to the left.
function broom(
	x: number,
	y: number,
	length: number,
	lean: number,
	standing: boolean,
) {
	moved(x, y, standing ? -lean : lean + Math.PI, () => {
		const brush = 20 - length;
		const end = -length - 8;
		c.lineCap = "round";
		line(ink, 8.4, 0, 0, 0, brush + 10);
		line(wood, 5.2, 0, 0, 0, brush + 10);
		c.lineCap = "butt";
		shape(panel, ink, 1.6, -20, brush, -26, end, 26, end, 20, brush);
		for (let i = -3; i <= 3; i++)
			line("#9aa6ab", 1, i * 5.4, brush - 2, i * 7, end + 3);
		block(-22, brush, 44, 12, 3, "#8c5a37", ink);
	});
}
const crease = "#b98261";
function palm(x: number, y: number) {
	block(x - 9, y + 12, 18, 38, 5, skin, ink);
	block(x - 25, y, 50, 18, 8, skin, ink);
	for (const k of [6, 13, 19]) line(crease, 1.4, x + k, y + 4, x + k, y + 12);
}
function fist(x: number, y: number) {
	block(x - 7, y - 60, 16, 50, 5, skin, ink);
	block(x - 15, y - 17, 30, 27, 9, skin, ink);
	for (const k of [-10, -3, 4]) line(crease, 1.4, x - 13, y + k, x + 5, y + k);
}
// What a door mirror shows: the trailer's side fills more of the glass.
function mirror(x: number, y: number, side: number, share: number) {
	const w = 32,
		h = 44,
		left = x - w / 2,
		top = y - h / 2;
	const strip = clamp(share, 0.06, 1) * w;
	c.save();
	c.beginPath();
	c.roundRect(left, top, w, h, 7);
	c.clip();
	c.fillStyle = "#5d7180";
	c.fillRect(left, top, w, h);
	c.fillStyle = "#3d4a52";
	c.fillRect(left, y + 2, w, h / 2);
	c.fillStyle = panel;
	c.fillRect(side < 0 ? left + w - strip : left, top, strip, h);
	c.restore();
	c.beginPath();
	c.roundRect(left, top, w, h, 7);
	c.strokeStyle = share > 0.34 ? amber : ink;
	c.lineWidth = 3;
	c.stroke();
}

// --- The rig from the side, for work at the hitch ---------------------------------------
interface Hitch {
	car?: number; // how far the car stands ahead of the coupled position
	lift?: number; // height of the coupling above the coupled position
	leg?: number; // 1 jockey wheel on the ground, 0 wound up
	chocks?: number; // 1 at the wheel, 0 away
	cable?: "on" | "tight" | "torn";
	plug?: boolean;
	lit?: boolean; // position lamps
	braking?: boolean;
	brake?: boolean; // trailer brake pulled
	parked?: boolean; // parking brake of the car
	roll?: number; // distance rolled
}
const level = 200; // height of the road in the frame
const joint = { x: 238, y: 160 }; // tow ball when coupled
function roller(x: number, r: number, roll: number) {
	disc(x, level - r, r + 4, ink);
	disc(x, level - r, r, tyre);
	disc(x, level - r, r * 0.56, "#aeb9be");
	for (let i = 0; i < 5; i++)
		moved(x, level - r, roll / r + (i * Math.PI * 2) / 5, () =>
			line("#59666d", 2.8, 0, r * 0.18, 0, r * 0.52),
		);
}
function roadside(roll = 0) {
	c.fillStyle = tarmac;
	c.fillRect(0, level, frame.width, frame.height - level);
	line(kerb, 2, 0, level, frame.width, level);
	c.fillStyle = "#6b7a82";
	const shift = ((roll % 46) + 46) % 46;
	for (let i = 0; i < 10; i++) c.fillRect(i * 46 - shift, level + 4, 20, 3);
}
function tailLamp(x: number, y: number, view: Hitch) {
	const on = view.lit || view.braking;
	block(x, y, 8, 17, 2, on ? lampOn : lampOff, ink, 1);
	if (on) disc(x + 3, y + 8, view.braking ? 17 : 12, "#ff5a4559");
}
// The rear half of the car. Its ball sits at the joint.
function carTail() {
	line(steel, 5, joint.x, joint.y + 3, joint.x, 174, 272, 174);
	disc(joint.x, joint.y, 6, amber, ink);
	c.beginPath();
	c.moveTo(258, 182);
	c.lineTo(256, 148);
	c.lineTo(263, 135);
	c.lineTo(284, 96);
	c.quadraticCurveTo(290, 88, 304, 87);
	c.lineTo(440, 87);
	c.lineTo(440, 182);
	c.closePath();
	finish(amber, ink, 2);
	shape(glass, "", 0, 277, 132, 294, 100, 330, 99, 330, 132);
	c.fillRect(337, 99, 60, 33);
}
function carBeside(view: Hitch) {
	moved(view.car ?? 0, 0, 0, () => {
		carTail();
		roller(318, 21, view.roll ?? 0);
		tailLamp(255, 141, view);
		if (!view.parked) return;
		disc(345, 156, 11, ink);
		ring(345, 156, 9, lampOn);
		write("P", 345, 156, text, 13);
	});
}
function hang([x0, y0]: Spot, [x1, y1]: Spot, sag: number, color: string) {
	for (const [edge, width] of [
		[ink, 5],
		[color, 2.8],
	] as const) {
		c.beginPath();
		c.moveTo(x0, y0);
		c.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + sag, x1, y1);
		c.strokeStyle = edge;
		c.lineWidth = width;
		c.stroke();
	}
}
function trailerBeside(view: Hitch) {
	const { lift = 0, leg = 0, car = 0 } = view;
	const nose = joint.y - lift;
	const bar = (x: number) => mix(168, nose + 2, (x - 118) / (joint.x - 124));
	const lever = view.brake ? 0.1 : -1.15;
	const pivot = bar(160) - 4;
	const top: Spot = [160 + 25 * Math.sin(lever), pivot - 25 * Math.cos(lever)];
	line(ink, 11, 118, 168, joint.x - 6, nose + 2);
	line(steel, 7, 118, 168, joint.x - 6, nose + 2);
	// The coupling, a cup over the ball, with its handle.
	c.beginPath();
	c.moveTo(joint.x - 24, nose - 6);
	c.lineTo(joint.x + 4, nose - 9);
	c.quadraticCurveTo(joint.x + 11, nose - 7, joint.x + 10, nose + 5);
	c.lineTo(joint.x - 9, nose + 5);
	c.lineTo(joint.x - 24, nose + 7);
	c.closePath();
	finish("#c5ced2", ink);
	line(ink, 5, joint.x - 4, nose - 9, joint.x - 24, nose - 17);
	// Jockey wheel in its tube.
	const post = bar(190);
	const foot = mix(post + 13, level - 8, leg);
	line("#d9e0e2", 4, 190, post + 5, 190, foot);
	block(186, post - 27, 8, 34, 2, "#d9e0e2", ink, 1.4);
	line("#d9e0e2", 3, 190, post - 28, 200, post - 32);
	disc(190, foot, 7.5, tyre);
	disc(190, foot, 3, steel);
	// Parking brake lever.
	line(ink, 7, 160, pivot, ...top);
	line(view.brake ? lampOn : "#cfd7da", 4, 160, pivot, ...top);
	// Body, wheel and lamp.
	block(22, 78, 122, 92, 5, panel, ink, 2);
	for (const x of [62, 103]) line("#c3ccd0", 1.5, x, 82, x, 166);
	roller(84, 19, view.brake ? 0 : (view.roll ?? 0));
	if (view.brake) ring(84, level - 19, 22, lampOn, 3);
	tailLamp(19, 142, view);
	if (view.chocks)
		for (const k of [-1, 1]) {
			const x = 84 + k * mix(60, 19, view.chocks);
			shape(
				flash,
				ink,
				1.4,
				...[x, level, x + k * 22, level, x + k * 22, level - 7],
				...[x + k * 5, level - 15],
			);
		}
	const lead = "#5fa8d8";
	const anchor: Spot = [252 + car, 173];
	if (view.plug) {
		hang([146, 162], [257 + car, 165], 40, lead);
		block(251 + car, 159, 10, 12, 2, lead, ink, 1.2);
	}
	if (view.cable === "on") hang(top, anchor, 14, lampOn);
	if (view.cable === "tight") hang(top, anchor, -14, lampOn);
	if (view.cable === "torn") {
		hang(top, [top[0] + 22, top[1] + 34], 10, lampOn);
		hang(anchor, [anchor[0] - 14, anchor[1] + 16], 6, lampOn);
	}
}

// --- The stories -----------------------------------------------------------------------

// Turn the trailer: a hand at the bottom of the wheel.
const handFilm = film(9, box, {}, (t) => ({
	steer: 8 * rad * ramp(t, 1.4, 2.8),
	speed: -0.76 * during(t, 3.1, 6.3),
}));
const handStory: Story = {
	about:
		"A hand at the bottom of the steering wheel moves left. The rig reverses, and the trailer's tail goes left too.",
	length: 8.6,
	moment: 7,
	steps: [0, 1.4, 3, 6.3],
	draw(t) {
		const { rig, steer } = handFilm(t);
		const view: Camera = { x: 0, z: 2.05, at: [264, 104], scale: 16 };
		const goal = axle(handFilm(9).rig, box);
		above(view, () => {
			ground(view);
			cone(offset(goal, -1.7, 0));
			cone(offset(goal, 1.7, 0));
			rigAbove(rig, box, { steer, tail: true });
		});
		const turned = steer * steeringRatio;
		handwheel(98, 98, 53, steer);
		rimArrow(98, 98, 75, turned);
		hand(98, 98, 53, turned);
		if (t > 3.3) {
			const back = offset(axle(rig, box), -1.3, body(box).boxBack - 0.25);
			const [x, y] = toFrame(view, back);
			arrow(x, y, x - 38, y, blue);
		}
		if (t < 1.4) caption("one hand at the bottom");
		else if (t < 3) caption("move it left");
		else caption(t < 6.3 ? "hand left, tail left" : "small bend: stop");
	},
};

// Why: ball right, nose right, tail left.
const pivotFilm = film(7, box, {}, (t) => ({
	steer: 15 * rad * ramp(t, 0.3, 1.1),
	speed: -0.95 * during(t, 1.2, 4.2),
}));
const pivotStory: Story = {
	about:
		"Close-up of the hitch in reverse. The tow ball moves right and takes the trailer's nose with it. The trailer turns on its wheels, so its tail moves left.",
	length: 6.4,
	moment: 4.6,
	draw(t) {
		const { rig, steer } = pivotFilm(t);
		const centre = axle(rig, box);
		const { boxFront, boxBack } = body(box);
		const view: Camera = {
			...{ x: centre.x, z: centre.z },
			at: [180, 146],
			scale: 29,
		};
		above(view, () => {
			ground(view, 1);
			rigAbove(rig, box, { steer, tail: true });
			// Where the trailer pointed before, around the same wheels.
			const before = { ...centre, yaw: 0 };
			const old = outline(before, box.width, boxFront, boxBack);
			dashed([0.2, 0.16], () => trace([...old, old[0]], "#bcc7cfc0", 0.06));
		});
		disc(180, 146, 6, text, ink);
		label("turns on its wheels", 292, 146);
		const [x, y] = toFrame(view, ball(rig, box));
		if (x < 185) return;
		arrow(178, y - 2, x + 22, y - 2, amber);
		label("ball right", 300, y - 2, amber, textSize + 1);
		const tail = toFrame(view, offset(centre, -0.99, boxBack - 0.25));
		arrow(tail[0], tail[1], tail[0] - 36, tail[1] - 4, blue);
		label("tail left", 58, tail[1] + 14, text, textSize + 1);
	},
};

// Pull forward: a hanging broom settles by itself.
const pendulumFilm = film(10, box, { trailer: 24 * rad }, (t) => ({
	steer: 7 * rad * (1 - ramp(t, 0.3, 1.4)),
	speed: 1.35 * during(t, 2.6, 7.4, 0.5),
}));
const pendulumStory: Story = {
	about:
		"A broom hangs from a hand and swings back to straight. Beside it a car pulls forward with a centred wheel, and the trailer lines up behind it in the same way.",
	length: 9.4,
	moment: 4.4,
	steps: [0, 1.6, 3.3, 7.2],
	draw(t) {
		const { rig, steer, speed } = pendulumFilm(t);
		const bend = bendOf(rig);
		const hitch = ball(rig, box);
		const view: Camera = {
			...{ x: hitch.x, z: hitch.z },
			at: [254, 100],
			scale: 18.5,
		};
		const end = pendulumFilm(10).rig;
		above(view, () => {
			ground(view);
			const stop = offset({ ...end, yaw: 0 }, 0, -body(box).carFront - 0.5);
			cone({ x: stop.x - 1.6, z: stop.z });
			cone({ x: stop.x + 1.6, z: stop.z });
			if (t > 1.6 && t < 3.3) gaze(rig, 0, 5);
			rigAbove(rig, box, { steer, brake: t > 7 });
		});
		broom(76, 64, 122, bend, false);
		fist(76, 64);
		if (speed > 0.2) arrow(322, 92, 322, 46, blue);
		label(degrees(bend), 322, 118, bend > 6 * rad ? text : green, 17);
		if (t < 1.6) {
			handwheel(164, 62, 27, steer);
			caption("centre the wheel");
		} else if (t < 3.3) caption("way clear? drive off slowly");
		else if (t < 7.2) caption("both settle by themselves");
		else caption("straight: stop", green);
	},
};

// The heart of towing: the same bend, two directions.
const forwardFilm = film(7, box, { trailer: 8 * rad }, (t) => ({
	steer: 0,
	speed: during(t, 0.9, 5.2),
}));
const reverseFilm = film(7, box, { trailer: 8 * rad }, (t) => ({
	steer: 0,
	speed: -during(t, 0.9, 5.2),
}));
const doubleStory: Story = {
	about:
		"Two rigs start with the same bend of 8 degrees and a centred wheel. Driving forward four metres leaves 2 degrees. Reversing four metres makes it 29 degrees.",
	length: 7.4,
	moment: 6,
	draw(t) {
		for (const [x, top, shot, color, name, result] of [
			[90, -7.75, forwardFilm(t), green, "Forward", "bend shrinks"],
			[270, -3.75, reverseFilm(t), red, "Reverse", "bend grows"],
		] as const) {
			const view: Camera = { x: 0, z: top, at: [x, 44], scale: 11.8 };
			c.save();
			c.beginPath();
			c.rect(x - 88, 0, 176, frame.height);
			c.clip();
			above(view, () => {
				ground(view);
				rigAbove(shot.rig, box);
			});
			c.restore();
			label(name, x, 20, color, textSize + 1);
			const [, y] = toFrame(view, ball(shot.rig, box));
			label(degrees(bendOf(shot.rig)), x + 54, y, color, 19);
			if (shot.speed > 0.1) arrow(x - 48, y + 20, x - 48, y - 24, color);
			if (shot.speed < -0.1) arrow(x - 48, y - 20, x - 48, y + 24, color);
			if (t > 5.2) label(result, x, 221, color, textSize + 1);
		}
		line("#60717c", 1.5, 180, 12, 180, 230);
		if (t <= 5.2) caption("same bend, wheel straight");
	},
};

// Reverse straight: a broom on the palm needs a hand that moves early.
const broomFilm = film(11, box, { trailer: 1.1 * rad }, (t, { rig, steer }) => {
	const bend = bendOf(rig);
	// Steering that lets the bend die away over about 1.5 m.
	const wanted =
		t < 4.2
			? 0
			: Math.atan(
					(-box.wheelbase * ((box.drawbar * bend) / 1.5 + Math.sin(bend))) /
						(box.drawbar + box.overhang * Math.cos(bend)),
				);
	return {
		steer: steer + clamp(wanted - steer, -0.0028, 0.0028),
		speed: -1.25 * during(t, 0.8, 9.2, 0.5),
	};
});
const broomStory: Story = {
	about:
		"A broom stands on a palm and starts to lean left, so the palm moves left under it. Beside it a rig reverses. The trailer leans left, the left mirror shows more of it, and the driver steers a little to the left until it stands straight again.",
	length: 10.6,
	moment: 5.2,
	steps: [0, 3.2, 6.4, 9],
	draw(t) {
		const { rig, steer } = broomFilm(t);
		const bend = bendOf(rig);
		const hitch = ball(rig, box);
		const view: Camera = {
			...{ x: hitch.x, z: hitch.z },
			at: [266, 97],
			scale: 16.5,
		};
		const goal = axle(broomFilm(11).rig, box);
		above(view, () => {
			ground(view);
			for (const x of [-1.7, 1.7])
				for (const z of [-0.9, 0.9]) cone(offset(goal, x, z));
			rigAbove(rig, box, { steer });
		});
		// The broom leans three times as far, so the idea is easy to see.
		const under = 64 + clamp((steer / rad) * 3.4, -26, 26);
		broom(under, 156, 118, bend * 3, true);
		palm(under, 156);
		mirror(209, 42, -1, 0.18 + bend * 3.4);
		mirror(323, 42, 1, 0.18 - bend * 3.4);
		handwheel(152, 160, 26, steer);
		if (t < 3.2) caption("both mirrors look the same");
		else if (t < 6.4) {
			if (steer < -1.5 * rad) arrow(under + 16, 194, under - 34, 194, blue);
			caption("more on the left? steer left");
		} else if (t < 9) caption("coming back: centre the wheel");
		else caption("straight: stop", green);
	},
};

// Right turn: the route of the exercise, seen in the driving direction.
const turnRoute = once(() => route("forward", box));
const turnTracks = once(() =>
	turnRoute()
		.path.filter((_, i) => i % 8 === 0)
		.map((p) => ({
			distance: p.distance,
			car: offset(p, carOf(box).halfTrack, 0),
			trailer: offset(axle(p, box), trailerHalfTrack(box), 0),
		})),
);
const shortcutStory: Story = {
	about:
		"A rig turns right at a junction. The car's inside wheel runs wide around the kerb. The trailer's wheel takes a tighter line, about 70 centimetres closer to the kerb.",
	length: 11.4,
	moment: 7,
	steps: [0, 2.2, 4.1, 7.6],
	draw(t) {
		const distance = 4 + 2.65 * Math.min(t, 9.4);
		const now = sampleAt(turnRoute().path, distance);
		const passed = turnTracks().filter((p) => p.distance <= distance);
		const car = passed.map((p) => p.car);
		const trailer = passed.map((p) => p.trailer);
		const view: Camera = {
			...{ x: -7.4, z: mix(-11.5, -4.1, ramp(t, 0.6, 5)) },
			at: [180, 112],
			scale: 12.6,
			turn: Math.PI,
		};
		above(view, () => {
			junction();
			area([...car, ...trailer.slice().reverse()], "#e04a3c80");
			trace(car, amber, 0.22);
			trace(trailer, "#fff", 0.22);
			rigAbove(now, box, { steer: now.steer, right: t < 7.6 && blink(t) });
		});
		if (t < 2.2) caption("mirror, signal, slow down");
		else if (t < 4.1) caption("first drive a little further");
		else if (t < 7.6) caption("the trailer takes the short cut");
		else caption("car wide, trailer tight");
	},
};

// Why: a lead pulls a dog exactly as a drawbar pulls an axle.
const walk = { ...box, wheelbase: 1, overhang: 0, drawbar: 1.9 };
const dogFilm = film(9, walk, { x: -2.6, z: 1.9 }, (_, { way }) => ({
	steer: Math.atan(0.46 * (ramp(way, 1.2, 2) - ramp(way, 4.6, 5.4))),
	speed: 1.25,
}));
function dog(t: number) {
	const coat = "#c47f4c",
		dark = "#8d5530";
	const trot = 0.1 * Math.sin(t * 11);
	moved(0, 0.42, 0.35 * Math.sin(t * 14), () => line(coat, 0.1, 0, 0, 0, 0.42));
	for (const x of [-0.17, 0.17])
		for (const z of [-0.3, 0.3])
			disc(x, z + trot * Math.sign(x * z), 0.09, dark);
	block(-0.2, -0.46, 0.4, 0.94, 0.2, coat, ink, 0.05);
	disc(0, -0.62, 0.23, coat, ink);
	for (const k of [-1, 1]) disc(k * 0.19, -0.54, 0.1, dark);
	disc(0, -0.82, 0.06, ink);
}
const dogStory: Story = {
	about:
		"A person walks around a corner with a dog on a lead. The dog takes the short cut and passes much closer to the corner. A trailer does the same.",
	length: 7.6,
	moment: 3.9,
	draw(t) {
		const { rig } = dogFilm(t);
		const pet = axle(rig, walk);
		const view: Camera = { x: 1.2, z: 0.75, at: [180, 120], scale: 36 };
		const past = Array.from(
			{ length: Math.floor(t * 12) + 1 },
			(_, i) => dogFilm(i / 12).rig,
		);
		above(view, () => {
			ground(view, 1);
			block(-1.5, -0.45, 9, 8, 0.5, "#3f6b53", "#5c9074", 0.09);
			c.lineCap = "round";
			dashed([0.02, 0.24], () => {
				trace(past, amber, 0.12);
				trace(
					past.map((p) => axle(p, walk)),
					"#fff",
					0.12,
				);
			});
			c.lineCap = "butt";
			local(pet, () => dog(t));
			trace([offset(pet, 0, -0.42), rig], lampOn, 0.07);
			local(rig, () => {
				block(-0.42, -0.2, 0.84, 0.4, 0.2, amber, ink, 0.05);
				disc(0, 0, 0.23, "#6a4a35", ink);
			});
		});
		caption(t < 2.6 ? "you walk round the corner" : "the dog cuts it short");
	},
};

// Pre-drive checks: one lap, then the lamps, then the seat.
const lap: readonly Spot[] = [
	[252, 70],
	[322, 78],
	[338, 112],
	[322, 152],
	[232, 154],
	[120, 158],
	[34, 150],
	[26, 112],
	[34, 74],
	[120, 70],
	[192, 76],
];
const legs = lap
	.slice(1)
	.map(([x, y], i) => Math.hypot(x - lap[i][0], y - lap[i][1]));
function alongLap(share: number): Spot {
	let rest = share * legs.reduce((a, b) => a + b, 0);
	let i = 0;
	while (i < legs.length - 1 && rest > legs[i]) rest -= legs[i++];
	const u = Math.min(1, rest / legs[i]);
	const [from, to] = [lap[i], lap[i + 1]];
	return [mix(from[0], to[0], u), mix(from[1], to[1], u)];
}
const lampRound: readonly { name: string; from: Spot; to: Spot }[] = [
	{ name: "front lamps", from: [192, 76], to: [344, 84] },
	{ name: "left indicator", from: [344, 84], to: [26, 70] },
	{ name: "right indicator", from: [26, 70], to: [22, 154] },
	{ name: "brake lamps", from: [22, 154], to: [15, 112] },
];
const lapStory: Story = {
	about:
		"A person walks once around car and trailer and looks at every wheel. Then they check the hitch, look at each lamp in turn, and sit down in the driver's seat.",
	length: 12.4,
	moment: 8.6,
	steps: [0, 5.2, 6.8, 10.8],
	draw(t) {
		const view: Camera = { x: 0, z: 0, at: [222, 112], scale: 25 };
		const yaw = Math.PI / 2;
		const rig: Rig = { x: -0.2, z: 0, yaw, trailer: yaw };
		const lamp = t >= 6.8 && t < 10.8 ? Math.floor(t - 6.8) : -1;
		above(view, () => {
			ground(view);
			if (lamp === 0)
				for (const k of [-0.62, 0.62]) {
					const eye = offset(rig, k, -3.6);
					c.beginPath();
					c.moveTo(eye.x, eye.z);
					c.arc(eye.x, eye.z, 2.2, -0.3, 0.3);
					finish("#fff7d690");
				}
			rigAbove(rig, box, {
				left: lamp === 1 && blink(t),
				right: lamp === 2 && blink(t),
				brake: lamp === 3,
			});
		});
		// A green dot at every wheel that has been looked at.
		const share = clamp(t / 5, 0, 1);
		for (const [x, y, when] of [
			[285, 89, 0.05],
			[285, 135, 0.29],
			[217, 135, 0.42],
			[113, 137, 0.55],
			[113, 87, 0.88],
			[217, 89, 1],
		])
			if (share >= when) disc(x, y, 6, green, ink);
		if (t > 5.2 && t < 6.8) halo(192, 112, 17, t);
		let [x, y] = alongLap(share);
		if (lamp >= 0) {
			const { from, to } = lampRound[lamp];
			const u = ramp((t - 6.8) % 1, 0, 0.5);
			x = mix(from[0], to[0], u);
			y = mix(from[1], to[1], u);
		} else if (t >= 10.8) {
			const u = ramp(t, 10.8, 11.5),
				v = ramp(t, 11.5, 11.9);
			x = mix(mix(15, 254, u), 256, v);
			y = mix(mix(112, 66, u), 102, v);
		}
		disc(x, y, 9, skin, ink);
		disc(x, y, 4, "#6a4a35");
		if (t < 5.2) caption("one lap: wheels, load, doors");
		else if (t < 6.8) caption("stop at the hitch");
		else if (lamp >= 0) caption(`${lampRound[lamp].name}: on, then look`);
		else caption("seat, mirrors, belt", green);
	},
};

// Why: nose weight.
const seesawStory: Story = {
	about:
		"A trailer from the side. With the load behind the wheels its front lifts. When the load moves over the wheels, the front presses lightly on the tow ball.",
	length: 8,
	moment: 6,
	draw(t) {
		const u = ramp(t, 2.6, 4.4) - ramp(t, 7.4, 8);
		const tilt = mix(-0.085, 0.02, u);
		const x = 124,
			y = level - 22;
		const noseX = x + 142 * Math.cos(tilt),
			noseY = y - 8 + 142 * Math.sin(tilt);
		roadside();
		// The car's tail goes up and down with the ball.
		moved(28, noseY - joint.y, 0, carTail);
		roller(346, 21, 0);
		moved(x, y, tilt, () => {
			line(ink, 11, 60, -6, 142, -8);
			line(steel, 7, 60, -6, 142, -8);
			block(130, -17, 20, 14, 5, "#c5ced2", ink);
			const load = mix(-66, 4, u);
			block(load - 29, -68, 58, 46, 4, "#6f7c85", ink, 2);
			write("heavy", load, -45, "#fff", 14);
			block(-98, -23, 166, 13, 3, panel, ink, 2);
		});
		roller(x, 22, 0);
		disc(x, y, 5, text, ink);
		if (u < 0.3) {
			arrow(noseX, noseY - 14, noseX, noseY - 58, red);
			label("front lifts", noseX - 8, noseY - 78, red, textSize + 1);
			caption("heavy at the back: it sways early");
		} else if (u > 0.7) {
			arrow(noseX, noseY - 60, noseX, noseY - 16, green);
			label("presses lightly", noseX - 16, noseY - 78, green, textSize + 1);
			caption("over the wheels: it runs calmly");
		}
	},
};

// Couple: reverse, close, five L's, brake test.
const linksStory: Story = {
	about:
		"A car reverses to a trailer and the coupling closes on the ball. Then five parts light up in order: lock, leash, legs, lead and lights. At the end the rig rolls and brakes.",
	length: 14.2,
	moment: 6.1,
	steps: [0, 2.4, 4.2, 10.4],
	draw(t) {
		const now = t < 4.2 ? -1 : Math.floor((t - 4.2) / 1.24);
		const roll = 150 * ramp(t, 10.7, 12.9);
		const near = 74 * (1 - ramp(t, 0.2, 2.1));
		const view: Hitch = {
			car: near,
			lift: 15 * (1 - ramp(t, 2.8, 3.8)),
			leg: 1 - ramp(t, 6.8, 7.6),
			chocks: 1 - ramp(t, 7.2, 7.8),
			cable: now >= 1 ? "on" : undefined,
			plug: now >= 3,
			lit: now === 4 && blink(t),
			brake: t < 2.8,
			braking: t > 12.2 && t < 13.4,
			roll: roll + near,
		};
		roadside(roll);
		carBeside(view);
		trailerBeside(view);
		if (t < 2.4) return caption("stop just short of the coupling");
		if (t < 4.2) return caption("brake off, coupling onto the ball");
		chips(["Lock", "Leash", "Legs", "Lead", "Lights"], (i) =>
			i < now ? "done" : i === now ? "now" : "",
		);
		if (now > 4)
			return caption(t < 12.2 ? "roll at walking pace" : "brake firmly, once");
		const [x, y, r, words] = [
			[234, 154, 21, "the coupling grips the ball"],
			[204, 174, 27, "this cable can pull the brake"],
			[190, 166, 27, "jockey wheel up, chocks away"],
			[257, 165, 20, "the plug for the lamps"],
			[22, 150, 20, "every lamp: on, then look"],
		][now] as [number, number, number, string];
		halo(x, y, r, t);
		if (now === 2) halo(84, 186, 36, t);
		caption(words);
	},
};

// Why: the breakaway cable does its job.
const leashStory: Story = {
	about:
		"On the road the coupling jumps off the ball. The breakaway cable pulls the trailer's brake lever, then it tears. The car drives on and the trailer brakes to a stop.",
	length: 8,
	moment: 3.4,
	draw(t) {
		const loose = ramp(t, 1.5, 2.9);
		// The brake stops the trailer in 2.8 seconds. The car drives on.
		const slowing = clamp(t - 2.8, 0, 2.8);
		const trailer = 130 * (Math.min(t, 2.8) + slowing - slowing ** 2 / 5.6);
		const roll = 130 * t;
		const view: Hitch = {
			car: 36 * loose + roll - trailer,
			lift: -10 * loose,
			cable: t < 2.5 ? "on" : t < 3.4 ? "tight" : "torn",
			brake: t > 2.8,
			roll,
		};
		roadside(trailer);
		carBeside(view);
		trailerBeside(view);
		if (t < 1.5) caption("all is well");
		else if (t < 2.7) caption("the coupling jumps off", red);
		else if (t < 3.8) {
			halo(162, 148, 22, t);
			caption("the leash pulls the brake on");
		} else caption("the trailer stops by itself", green);
	},
};

// Reverse left: the example path of the exercise.
const reverseRoute = once(() => route("corner", box));
const wheelLine = once(() =>
	reverseRoute()
		.path.filter((_, i) => i % 12 === 0)
		.map((p) => axle(p, box)),
);
const followStory: Story = {
	about:
		"A rig reverses left around a corner. First the driver steers right to point the trailer into the street. Then they steer left to follow it. At last car and trailer line up parallel to the kerb.",
	length: 14.4,
	moment: 6.4,
	steps: [0, 4, 8, 12.4],
	draw(t) {
		const { path, turnIn } = reverseRoute();
		const end = path[path.length - 1].distance;
		const distance =
			t < 4
				? mix(1.4, 8, t / 4)
				: t < 8
					? mix(8, 15.6, (t - 4) / 4)
					: mix(15.6, end, clamp((t - 8) / 4.4, 0, 1));
		const now = sampleAt(path, distance);
		const view: Camera = { x: -5.6, z: -4.3, at: [206, 106], scale: 10.6 };
		above(view, () => {
			junction();
			dashed([0.5, 0.45], () => trace(wheelLine(), "#fff9", 0.17));
			rigAbove(now, box, { steer: now.steer, tail: true });
		});
		handwheel(62, 66, 32, now.steer);
		const side = Math.abs(now.steer) < 1.5 * rad ? 0 : Math.sign(now.steer);
		if (side && t < 12.4) {
			steerArrow(62, 66, 48, side);
			label(side < 0 ? "steer left" : "steer right", 62, 122);
		}
		if (distance < turnIn) caption("straight back to the opening");
		else if (t < 4) caption("point the trailer into the street");
		else if (t < 8) caption("follow it before the bend is too big");
		else if (t < 12.4) caption("bring the car in line");
		else caption("parallel to the kerb: stop", green);
	},
};

// One moment of it at a time, for the drills with the instructor.
const moment = (
	from: number,
	to: number,
	still: number,
	about: string,
): Story => ({
	about,
	length: to - from,
	moment: still - from,
	draw: (t) => followStory.draw(from + t),
});
const pointStory = moment(
	0,
	5.4,
	3.4,
	"A rig reverses straight back to an opening on its left. The driver steers right, and the trailer's tail turns into the opening.",
);
const catchStory = moment(
	3.2,
	8.8,
	6.4,
	"The trailer is turning into the side street. The driver steers left through the middle, and the car follows the trailer round.",
);
const lineUpStory = moment(
	7.6,
	14.2,
	10.4,
	"The trailer is in the side street. The driver keeps steering left until the car stands in line with it, then centres the wheel.",
);

// Why: a pocket knife. The short trailer closes fastest.
const knifeFilm = film(13, utility, { trailer: 6 * rad }, (t, shot) => {
	const back = t < 6.6;
	const wanted = back && bendOf(shot.rig) > 50 * rad ? -35 * rad : 0;
	return {
		steer: shot.steer + clamp(wanted - shot.steer, -0.016, 0.016),
		speed: back ? -during(t, 0.5, 6.6, 0.25) : 1.15 * during(t, 7.4, 12.6, 0.4),
	};
});
const knifeStory: Story = {
	about:
		"A rig folds like a pocket knife in reverse. Beyond a certain bend even full steering cannot stop it. Pulling forward opens it again.",
	length: 13,
	moment: 6.5,
	draw(t) {
		const { rig, steer, speed } = knifeFilm(t);
		const bend = bendOf(rig);
		const hitch = ball(rig, utility);
		// The car keeps its place, so the rig folds just like the knife.
		const view: Camera = {
			...{ x: hitch.x, z: hitch.z, turn: -rig.yaw },
			at: [128, 100],
			scale: 17.5,
		};
		above(view, () => {
			ground(view);
			local({ ...hitch, yaw: rig.yaw }, () => {
				for (const [from, to, color] of [
					[0, 25, green],
					[25, 50, amber],
					[50, 82, red],
				] as const) {
					c.beginPath();
					c.arc(0, 0, 4.3, (90 + from) * rad, (89 + to) * rad);
					c.strokeStyle = color;
					c.lineWidth = 0.3;
					c.stroke();
				}
			});
			rigAbove(rig, utility, { steer });
		});
		// The knife beside it closes by the same angle.
		moved(284, 102, bend, () => {
			c.beginPath();
			c.moveTo(-8, 0);
			c.lineTo(-8, 62);
			c.quadraticCurveTo(-7, 80, 9, 86);
			c.lineTo(9, 0);
			finish("#d9e1e4", ink);
		});
		block(271, 12, 26, 100, 11, "#b23a30", ink);
		disc(284, 102, 4.5, "#d9e1e4", ink);
		disc(284, 24, 3, "#d9e1e4");
		const far = bend > 48 * rad;
		label(degrees(bend), 210, 32, far ? red : text, 21);
		if (t > 12.4) caption("open again", green);
		else if (speed > 0) caption("forward: it opens", green);
		else if (t > 6.6) caption("stop");
		else if (far) caption("too far: steering cannot stop it", red);
		else caption("reverse: it folds by itself");
	},
};

// Drive through town: the crossing is free when the last wheel has left it.
const townRoute = once(() => drivingRoute(box));
const wait = 18.5; // the car stands here, just before the line
function townDistance(t: number) {
	if (t < 2.6) return mix(8.5, wait, 1 - (1 - t / 2.6) ** 2);
	const u = Math.max(0, t - 5.6);
	return wait + (u < 1.6 ? 1.05 * u * u : 2.69 + 3.36 * (u - 1.6));
}
const inCrossing = (points: Point[]) =>
	points.some((p) => p.x > -halfRoad && p.x < 0 && p.z > -9);
const trainStory: Story = {
	about:
		"A rig waits at a stop line and lets two cars pass. When it turns left, the car is through the crossing long before the trailer. The crossing is free only when the last wheel has left it.",
	length: 16.4,
	moment: 10.7,
	steps: [0, 2.6, 5.6, 11.8],
	draw(t) {
		const now = sampleAt(townRoute().path, townDistance(t));
		const { boxFront, boxBack } = body(box);
		const car = inCrossing(carOutline(now, box));
		const trailer = inCrossing(
			outline(axle(now, box), box.width, boxFront, boxBack),
		);
		const pan = ramp(t, 9.8, 13.4);
		const view: Camera = {
			x: mix(-7.6, -2.6, pan),
			z: mix(-1.8, -13, pan),
			at: [180, 104],
			scale: 10.4,
		};
		above(view, () => {
			junction();
			c.fillStyle = paint;
			c.fillRect(stopLine.x, stopLine.z, stopLine.width, stopLine.length);
			if (t > 5.8) {
				c.fillStyle = car || trailer ? "#e04a3c8c" : "#67d8a070";
				c.fillRect(-halfRoad, -9, halfRoad, 13.6);
			}
			// One car from each side, then the next one after the gap.
			const south = (z: number) => otherCar({ x: -2.3, z, yaw: Math.PI });
			south(9.5 * (t - 1.4) - 24);
			otherCar({ x: 2.3, z: 24 - 9.5 * (t - 2.7), yaw: 0 });
			if (t > 9) south(4.4 * (t - 9) - 46);
			if (t > 2.8 && t < 5.4) gaze(now, t < 4.1 ? -1.35 : 1.35, 9);
			rigAbove(now, box, {
				steer: now.steer,
				brake: t > 1 && t < 5.6,
				left: t < 9.4 && blink(t),
				right: t > 13.2 && blink(t),
			});
		});
		if (t < 2.6) caption("signal, stop before the line");
		else if (t < 5.6) caption(t < 4.1 ? "look left" : "look right");
		else if (car) caption("a long gap: now go");
		else if (trailer) caption("the trailer is still on the crossing", red);
		else if (t < 13.2) caption("last wheel out: now it is free", green);
		else caption("signal right, pull in");
	},
};

// Uncouple: what holds the trailer right now?
const standStory: Story = {
	about:
		"Four lamps show what holds the trailer. The car holds it first. Then the brake, the chocks and the jockey wheel take over. Only then does the coupling open and the car let go.",
	length: 12.4,
	moment: 7.5,
	steps: [0, 2, 5.4, 7.8],
	draw(t) {
		const away = 80 * ramp(t, 10, 11.6);
		const view: Hitch = {
			car: away,
			lift: 15 * ramp(t, 9, 9.9),
			leg: ramp(t, 5.7, 7.1),
			chocks: ramp(t, 3.4, 4.6),
			cable: t < 8.5 ? "on" : undefined,
			plug: t < 8.2,
			brake: t > 2.6,
			parked: t > 0.8 && t < 10,
			roll: away,
		};
		roadside();
		carBeside(view);
		trailerBeside(view);
		const holds = [t < 9, t > 2.6, t > 4.5, t > 7.1];
		chips(["Car", "Brake", "Chocks", "Jockey wheel"], (i) =>
			holds[i] ? "done" : "",
		);
		write("What holds the trailer?", 180, 53, muted);
		if (t > 7.8 && t < 10) halo(236, 156, 24, t);
		if (t < 2) caption("secure the car");
		else if (t < 5.4) caption("brake and chocks hold it");
		else if (t < 7.8) caption("the jockey wheel carries the nose");
		else if (t < 10) caption("three holds: open the coupling");
		else caption("it stands, so the car may go", green);
	},
};

// Country road: a full cup of coffee past bend, hill and village.
const loop = { bend: 44, top: 5.2, bottom: 35.4 };
const loopRadius = (loop.bottom - loop.top) / 2;
const cupSpeed = (t: number) =>
	t < 7
		? mix(80, 30, ramp(t, 0.6, 3))
		: mix(30, 60, ramp(t, 7, 8.6)) - 10 * ramp(t, 9.4, 10.4);
const coffeeFilm = once(() => {
	// The picture squeezes the distances between bend, hill and village.
	// Steering and trailer follow the drawn road exactly.
	const lane = 1.7;
	const outer = loopRadius + lane;
	const yaw = Math.PI / 2;
	let rig: Rig = { x: 2, z: loop.bottom + lane, yaw, trailer: yaw };
	const straight = loop.bend - rig.x;
	const arc = Math.PI * outer;
	const cup = new Cup();
	let way = 0;
	return Array.from({ length: 12.4 * 60 }, (_, i) => {
		const t = i / 60;
		const bend =
			ramp(way, straight - 2, straight + 2) -
			ramp(way, straight + arc - 2, straight + arc + 2);
		const steer = -Math.atan((box.wheelbase * bend) / outer);
		const push = (cupSpeed(t + 0.05) - cupSpeed(t - 0.05)) * 1.7;
		cup.step(push, -1.9 * bend, 1 / 60);
		const shot = { rig, steer, ahead: cup.tiltAhead, side: cup.tiltSide };
		const step = (t < 3.4 ? mix(17, 10, t / 3.4) : 14) / 60;
		rig = advance(rig, steer, step, box);
		way += step;
		return shot;
	});
});
function mug(x: number, y: number, tilt: number, size = 1) {
	moved(x, y, 0, () => {
		c.scale(size, size);
		ring(40, 2, 15, ink, 11);
		ring(40, 2, 15, panel, 7);
		const cup = () => {
			c.beginPath();
			c.moveTo(-36, -38);
			c.lineTo(36, -38);
			c.lineTo(31, 32);
			c.quadraticCurveTo(29, 40, 20, 40);
			c.lineTo(-20, 40);
			c.quadraticCurveTo(-29, 40, -31, 32);
			c.closePath();
		};
		const rise = 50 * Math.tan(clamp(tilt, -0.6, 0.6));
		c.save();
		cup();
		finish("#3b4850");
		c.clip();
		shape("#8a5632", "", 0, -50, -20 - rise, 50, -20 + rise, 50, 60, -50, 60);
		line("#d9a878", 4, -50, -20 - rise, 50, -20 + rise);
		c.restore();
		cup();
		c.strokeStyle = panel;
		c.lineWidth = 4;
		c.stroke();
	});
}
const coffeeStory: Story = {
	about:
		"A rig drives along a road with a tight bend, a hill and a village. It brakes on the straight, rolls through the bend at a steady speed, takes the hill in a lower gear and passes the yellow town sign at 50. The coffee stays in the cup.",
	length: 12.2,
	moment: 5,
	steps: [0, 3.4, 7, 9.4],
	draw(t) {
		const shots = coffeeFilm();
		const now = shots[clamp(Math.round(t * 60), 0, shots.length - 1)];
		const { top, bottom, bend } = loop;
		const middle = (top + bottom) / 2;
		const strip = (width: number, color: string) => {
			c.beginPath();
			c.moveTo(-10, bottom);
			c.lineTo(bend, bottom);
			c.arc(bend, middle, loopRadius, Math.PI / 2, -Math.PI / 2, true);
			c.lineTo(-10, top);
			c.strokeStyle = color;
			c.lineWidth = width;
			c.stroke();
		};
		above({ x: 0, z: 0, at: [4, -4], scale: 5.3 }, () => {
			strip(7.9, kerb);
			strip(7.4, tarmac);
			dashed([1.7, 1.5], () => strip(0.22, paint));
			// Chevrons climb the hill.
			for (let x = 40; x > 26; x -= 4.4)
				line(kerb, 0.4, x, top - 1, x - 1.6, top + 1.7, x, top + 4.4);
			rigAbove(now.rig, box, {
				steer: now.steer,
				brake: (t > 0.6 && t < 3) || (t > 9.4 && t < 10.4),
			});
		});
		line(steel, 3, 78, 78, 78, 88);
		block(46, 53, 64, 25, 3, "#ffcf2f", ink);
		write("Village", 78, 66, ink, 14);
		// Ahead is right while braking. In the bend you look at the cup from behind.
		const turning = Math.abs(now.side) > Math.abs(now.ahead);
		mug(180, 104, turning ? now.side : now.ahead, 0.9);
		label(kmh(cupSpeed(t)), 78, 116, text, 17);
		if (t < 3.4) caption("brake while the road is straight");
		else if (t < 7) caption("steady through the bend", green);
		else if (t < 9.4) caption("before the hill: a lower gear");
		else caption("50 at the yellow sign");
	},
};

// Why braking belongs on the straight.
const bent = once(() =>
	film(6, box, {}, () => ({ steer: -17 * rad, speed: 3 }))(6),
);
const pushStory: Story = {
	about:
		"Two rigs brake. On a straight road the trailer pushes in line with the car. In a bend it pushes the car's tail to the outside.",
	length: 4.8,
	moment: 1.2,
	draw(t) {
		const beat = 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / 1.6 - 1);
		const straight: Rig = { x: 0, z: 0, yaw: 0, trailer: 0 };
		for (const [x, rig, steer, color, words] of [
			[88, straight, 0, green, "straight: in line"],
			[264, bent().rig, -17 * rad, red, "bend: sideways"],
		] as const) {
			const hitch = ball(rig, box);
			const view: Camera = {
				...{ x: hitch.x, z: hitch.z, turn: -rig.yaw },
				at: [x, 116],
				scale: 16.5,
			};
			above(view, () => rigAbove(rig, box, { steer, brake: true }));
			// The push acts along the drawbar, from the trailer's wheels to the ball.
			const [x0, y0] = toFrame(view, offset(axle(rig, box), 0, -0.3));
			const reach = 1.25 + 0.3 * beat;
			arrow(x0, y0, x0 + (x - x0) * reach, y0 + (116 - y0) * reach, color);
			if (steer) arrow(x + 20, 98, x + 48 + 12 * beat, 98, red);
			// The right label stays clear of the pause button in the corner.
			label(words, steer ? x - 12 : x, 221, color, textSize + 1);
		}
		line("#60717c", 1.5, 176, 34, 176, 230);
		label("Braking: the trailer pushes", 180, 18);
	},
};

// Motorway, filmed from a camera that travels with the traffic. At the same
// speed the gap stands still in this picture. Lengths are to scale.
const wide = 24; // width of a lane in the frame
const lanes = { left: 34, right: 34 + wide, slip: 34 + 2 * wide };
const ownSpeed = (t: number) =>
	mix(46, 80, ramp(t, 0, 3.8)) - 28 * ramp(t, 12.6, 14.8);
const lags = once(() => {
	let metres = 0;
	return Array.from({ length: 16 * 60 }, (_, i) => {
		metres += (ownSpeed(i / 60) - 80) / 3.6 / 60;
		return metres;
	});
});
const mergeStory: Story = {
	about:
		"On the slip lane a rig speeds up until the gap beside it stands still. It signals, checks over the shoulder and moves across. Then it keeps 40 metres behind a lorry. It signals at the 300 metre sign, moves into the exit lane and only then brakes.",
	length: 15.2,
	moment: 5.4,
	steps: [0, 3.9, 7.4, 10.4],
	draw(t) {
		const scale = 5;
		const scroll = (t * 80 * scale) / 3.6;
		const { left, right, slip } = lanes;
		// The slip lane ends after joining and comes back as the exit lane.
		const extra = 1 - ramp(t, 7.4, 8.2) + ramp(t, 10.2, 11);
		const edge = slip - wide / 2 + wide * extra;
		const top = left - wide / 2;
		c.fillStyle = tarmac;
		c.fillRect(0, top - 7, frame.width, edge - top + 13);
		c.fillStyle = paint;
		c.fillRect(0, top - 1, frame.width, 2);
		c.fillRect(0, edge - 1, frame.width, 2);
		const every = (gap: number, start: number, put: (x: number) => void) => {
			for (let x = start - (scroll % gap); x < frame.width + 20; x += gap)
				put(x);
		};
		every(80, 0, (x) => c.fillRect(x, (left + right) / 2 - 1, 38, 2));
		if (extra > 0.5)
			every(38, 0, (x) => c.fillRect(x, (right + slip) / 2 - 1.5, 20, 3));
		// White posts, 50 m apart.
		every(50 * scale, 30, (x) => {
			block(x - 2.5, edge + 9, 5, 16, 1.5, panel);
			c.fillStyle = ink;
			c.fillRect(x - 2.5, edge + 12, 5, 3);
		});
		const gap = { from: 32, to: 300 };
		if (t < 7.4) {
			c.fillStyle = "#67d8a04d";
			c.fillRect(gap.from, right - wide / 2 + 1, gap.to - gap.from, wide - 2);
		}
		const across = (at: number) => ramp(at, 5, 7.2) - ramp(at, 11, 12.7);
		const x = 190 + lags()[clamp(Math.round(t * 60), 0, 16 * 60 - 1)] * scale;
		const y = slip - wide * across(t);
		const turn =
			((across(t + 0.05) - across(t - 0.05)) * wide * 10 * 3.6) / (80 * scale);
		const yaw = Math.PI / 2 - turn;
		const nose = { x: x / scale, z: y / scale, yaw };
		const rear = offset(nose, 0, body(box).carFront);
		const rig = { ...rear, yaw, trailer: Math.PI / 2 - turn * 0.6 };
		const at = (px: number, py: number) => ({
			x: px / scale,
			z: py / scale,
			yaw: Math.PI / 2,
		});
		above({ x: 0, z: 0, at: [0, 0], scale }, () => {
			lorry(at(gap.to + 30, right));
			otherCar(at(gap.from - 11, right));
			otherCar(at(((t * 34 + 60) % 460) - 40, left), "#6f7f89");
			if (t > 3.9 && t < 5.2) gaze(rig, -2.2, 7);
			rigAbove(rig, box, {
				left: t > 3.9 && t < 7.2 && blink(t),
				right: t > 10.5 && t < 12.7 && blink(t),
				brake: t > 12.7 && t < 14.8,
			});
		});
		if (t < 7.4 || t > 10.4) {
			const own = ownSpeed(t);
			for (const [row, name, speed, color] of [
				[148, "Traffic", 80, "#8b99a2"],
				[176, "You", own, own > 77 ? green : amber],
			] as const) {
				write(name, 14, row, text, textSize, "left");
				block(72, row - 7, 196, 14, 7, ink);
				block(72, row - 7, 1.96 * speed, 14, 7, color);
				write(kmh(speed), 280, row, text, textSize, "left");
			}
		}
		if (t < 3.9) caption("use the whole slip lane");
		else if (t < 7.4) caption("same speed: the gap stands still", green);
		else if (t < 10.4) {
			line(text, 2, x, 74, x, 132, gap.to, 132, gap.to, 74);
			label("40 m", (x + gap.to) / 2, 132, text, 19);
			label("80 km/h: half of it in metres", (x + gap.to) / 2, 164);
			caption("stay right, keep your distance");
		} else {
			// The first of three signs before the exit.
			const sign = 350 - ((t - 10.4) * 80 * scale) / 3.6;
			block(sign, edge + 5, 27, 20, 2, blue, "#fff", 1.6);
			for (const k of [5, 12, 19])
				line("#fff", 2.6, sign + k - 1, edge + 21, sign + k + 4, edge + 9);
			if (t < 12.7) caption("300 m sign: signal, change lane");
			else caption("now brake, in the exit lane");
		}
	},
};

// Why: sway is a swing that speed keeps pushing.
const rhythm = 4.65; // one swing takes about 1.35 s
const swaySpeed = (t: number) => mix(105, 68, ramp(t, 4.9, 8.4));
const swings = once(() => {
	let size = 1.1 * rad;
	return Array.from({ length: 12 * 60 }, (_, i) => {
		// Above the critical speed every swing grows, below it every swing fades.
		size *= Math.exp(((swaySpeed(i / 60) - 95) * 0.042) / 60);
		return size * Math.sin((i / 60) * rhythm);
	});
});
const swayStory: Story = {
	about:
		"A trailer with a heavy load at the back sways at 105 km/h, and every swing is bigger. The driver takes the foot off and holds the wheel still. As the speed falls, the swings fade, like a child's swing without a push.",
	length: 11.8,
	moment: 4.4,
	draw(t) {
		const bend = swings()[clamp(Math.round(t * 60), 0, 12 * 60 - 1)];
		const wild = t < 4.9;
		c.fillStyle = tarmac;
		c.fillRect(30, 0, 120, frame.height);
		c.fillStyle = paint;
		c.fillRect(30, 0, 2, frame.height);
		c.fillRect(148, 0, 2, frame.height);
		const way = wild ? t * 230 : 1127 + (t - 4.9) * 165;
		for (let y = (way % 76) - 76; y < frame.height; y += 76)
			c.fillRect(27, y, 3, 34);
		const rig: Rig = { x: 0, z: 0, yaw: -bend * 0.14, trailer: bend };
		const hitch = ball(rig, box);
		above({ x: hitch.x, z: hitch.z, at: [90, 99], scale: 18.5 }, () =>
			rigAbove(rig, box, { load: 0.82, brake: t > 5.6 && t < 8.4 }),
		);
		// A child on a swing keeps the same rhythm.
		const lean = clamp(bend * 4.4, -0.9, 0.9);
		const x = 264,
			y = 52;
		for (const k of [-1, 1]) line("#7a6a5c", 5, x, y - 2, x + k * 50, 194);
		moved(x, y, lean, () => {
			line(paint, 2, 0, 0, 0, 100);
			block(-15, 98, 30, 6, 3, wood, ink, 1.2);
			block(-8, 68, 16, 32, 7, "#8fb7e8", ink, 1.4);
			line("#4b6fa0", 6, 4, 96, 19, 102, 23, 114);
			disc(0, 58, 10, skin, ink);
		});
		disc(x, y, 4, steel);
		if (wild && Math.cos(t * rhythm) > 0.1) arrow(322, 124, 288, 130, red);
		label(kmh(swaySpeed(t)), x, 22, wild ? red : text, 18);
		if (wild) caption("speed pushes: every swing grows", red);
		else if (t < 8.4) caption("foot off, hands still, brake");
		else caption("no push: it settles", green);
	},
};

// Free drive: eyes far ahead. The road is the car's own path, drawn in advance.
const cruise = 9.5;
const eyesFilm = film(26, box, { yaw: 50 * rad }, (t) => ({
	steer: Math.atan(box.wheelbase * 0.045 * Math.cos((t * cruise) / 13.5)),
	speed: cruise,
}));
const winding = once(() =>
	Array.from({ length: 130 }, (_, i) => offset(eyesFilm(i / 5).rig, -1.7, 0)),
);
const eyesStory: Story = {
	about:
		"A rig follows a winding road. The driver looks far ahead along the road, takes a short look into both mirrors, slows down early, and the coffee in the cup stays calm.",
	length: 11.6,
	moment: 2,
	steps: [0, 3.2, 5.6, 8.6],
	draw(t) {
		const now = eyesFilm(t + 4);
		const goal = eyesFilm(t + 6.7).rig;
		const rear = axle(now.rig, box);
		const view: Camera = {
			x: mix(now.rig.x, goal.x, 0.45),
			z: mix(now.rig.z, goal.z, 0.45),
			at: [180, 98],
			scale: 6,
		};
		const back = t > 3.2 && t < 5.6;
		above(view, () => {
			c.lineJoin = "round";
			trace(winding(), kerb, 8);
			trace(winding(), tarmac, 7.5);
			dashed([1.7, 1.5], () => trace(winding(), paint, 0.18));
			c.lineJoin = "miter";
			if (back)
				for (const k of [-1, 1])
					area(
						[
							offset(now.rig, k * 1.05, -1.9),
							offset(rear, k * 2.8, 1.5),
							offset(rear, k * 1.1, 1.5),
						],
						sight,
					);
			else
				area(
					[
						offset(now.rig, -0.39, -1.35),
						offset(goal, -1.6, 0),
						offset(goal, 1.6, 0),
					],
					sight,
				);
			rigAbove(now.rig, box, { steer: now.steer, brake: t > 6 && t < 8 });
		});
		if (!back) {
			const [x, y] = toFrame(view, goal);
			ring(x, y, 9 + 1.5 * Math.sin(t * 5), text, 3);
			disc(x, y, 3.5, text);
		}
		if (t < 3.2) caption("eyes far ahead, hands calm");
		else if (back) caption("a short look in both mirrors");
		else if (t < 8.6) caption("slow down before the road asks");
		else {
			mug(48, 46, 0.03 * Math.sin(t * 5), 0.62);
			caption("the coffee stays calm", green);
		}
	},
};

const stories = {
	hand: handStory,
	pivot: pivotStory,
	pendulum: pendulumStory,
	double: doubleStory,
	broom: broomStory,
	shortcut: shortcutStory,
	dog: dogStory,
	lap: lapStory,
	seesaw: seesawStory,
	links: linksStory,
	leash: leashStory,
	follow: followStory,
	point: pointStory,
	catch: catchStory,
	lineUp: lineUpStory,
	knife: knifeStory,
	train: trainStory,
	stand: standStory,
	coffee: coffeeStory,
	push: pushStory,
	merge: mergeStory,
	sway: swayStory,
	eyes: eyesStory,
};
export type Scene = keyof typeof stories;
export const scenes = Object.keys(stories) as Scene[];
export const scene = (id: Scene): Omit<Story, "draw"> => stories[id];

// The step of the lesson that the picture shows, or -1 when it has none.
export function stepAt(id: Scene, seconds: number) {
	const { steps, length }: Story = stories[id];
	const t = seconds % length;
	return steps ? steps.filter((start) => t >= start).length - 1 : -1;
}

export const prefersStill = () =>
	typeof matchMedia === "function" &&
	matchMedia("(prefers-reduced-motion: reduce)").matches;

// Paint one picture. The style sheet decides how wide the canvas is. The
// drawing always fits in and stays sharp on high-density screens.
export function diagram(
	canvas: HTMLCanvasElement,
	id: Scene,
	seconds: number,
	still = prefersStill(),
) {
	const context = canvas.getContext("2d");
	if (!context) return;
	const shown = canvas.clientWidth || frame.width;
	const density = clamp(globalThis.devicePixelRatio || 1, 1, 3);
	const width = Math.round(shown * density);
	const height = Math.round((width * frame.height) / frame.width);
	if (canvas.width !== width || canvas.height !== height) {
		canvas.width = width;
		canvas.height = height;
	}
	const { length, moment, draw } = stories[id];
	const scale = width / frame.width;
	c = context;
	// Text never gets smaller than 13 pixels on screen. A picture that has no
	// room for it does without.
	textSize = clamp((13 * frame.width) / shown, 12, 18);
	wordless = shown < 250;
	c.save();
	c.setTransform(scale, 0, 0, scale, 0, 0);
	c.fillStyle = paper;
	c.fillRect(0, 0, frame.width, frame.height);
	draw(still ? moment : seconds % length);
	c.restore();
}
