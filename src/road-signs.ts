import * as T from "three";
import { Masonry } from "./masonry.ts";
import type { Site } from "./road-land.ts";
import {
	type Layout,
	type SignName,
	signSize,
	signSizes,
} from "./road-layout.ts";
import { canvasTexture } from "./shapes.ts";

// German road signs, painted once into a shared picture. All places are made
// up. Every painter works in centimetres of the real sign.

type Context = CanvasRenderingContext2D;
type Painter = (c: Context, w: number, h: number) => void;

const blue = "#0b4a9e",
	yellow = "#f7c600",
	red = "#c1121c",
	white = "#f4f4f0",
	black = "#16181a",
	steel = "#8b9193";
const font = (size: number) =>
	`700 ${size}px "DIN Alternate","Bahnschrift","Arial Narrow",Arial,sans-serif`;

function shape(c: Context, path: string, fill: string) {
	c.fillStyle = fill;
	c.fill(new Path2D(path));
}
function stroke(c: Context, path: string, colour: string, width: number) {
	c.strokeStyle = colour;
	c.lineWidth = width;
	c.lineCap = c.lineJoin = "round";
	c.stroke(new Path2D(path));
}
// Text shrinks sideways until it fits, as on real boards.
function text(
	c: Context,
	value: string,
	x: number,
	y: number,
	size: number,
	colour: string,
	align: CanvasTextAlign = "center",
	room = 999, // nothing at all is drawn when this is infinite
) {
	c.font = font(size);
	c.fillStyle = colour;
	c.textAlign = align;
	c.textBaseline = "middle";
	c.fillText(value, x, y + size * 0.04, room);
}
function board(
	c: Context,
	w: number,
	h: number,
	fill: string,
	edge: string,
	border = 2.5,
	radius = 6,
) {
	c.fillStyle = edge;
	c.beginPath();
	c.roundRect(0, 0, w, h, radius);
	c.fill();
	c.fillStyle = fill;
	c.beginPath();
	c.roundRect(
		border,
		border,
		w - 2 * border,
		h - 2 * border,
		radius - border / 2,
	);
	c.fill();
}
function disc(c: Context, w: number, fill: string, scale = 1) {
	c.fillStyle = fill;
	c.beginPath();
	c.arc(w / 2, w / 2, (w / 2) * scale, 0, 7);
	c.fill();
}

const limit =
	(speed: number): Painter =>
	(c, w) => {
		disc(c, w, white);
		disc(c, w, red, 0.97);
		disc(c, w, white, 0.74);
		text(c, String(speed), w / 2, w / 2, w * 0.5, black);
	};
const limitEnd =
	(speed: number): Painter =>
	(c, w) => {
		disc(c, w, "#c9ccca");
		disc(c, w, white, 0.96);
		text(c, String(speed), w / 2, w / 2, w * 0.5, "#8d9292");
		c.save();
		c.beginPath();
		c.arc(w / 2, w / 2, w * 0.48, 0, 7);
		c.clip();
		for (let i = -2; i <= 2; i++)
			stroke(
				c,
				`M${w * 0.1 + i * 4.4} ${w * 0.9 + i * 4.4}L${w * 0.9 + i * 4.4} ${w * 0.1 + i * 4.4}`,
				black,
				1.7,
			);
		c.restore();
	};
const warning =
	(draw: (c: Context) => void): Painter =>
	(c, w) => {
		c.scale(w / 105, w / 105);
		const outline = "M52.5 7 98 86H7Z";
		stroke(c, outline, white, 13);
		shape(c, outline, white);
		stroke(c, outline, red, 10);
		draw(c);
	};
const mirrored = (draw: (c: Context) => void) => (c: Context) => {
	c.translate(105, 0);
	c.scale(-1, 1);
	draw(c);
};
const bend = (c: Context) => {
	stroke(c, "M46 78V66Q46 58 52 53L58 48", black, 7);
	shape(c, "M69 37 66 56 52 41Z", black);
};
const plate =
	(value: string): Painter =>
	(c, w, h) => {
		board(c, w, h, white, black, 1.6, 3);
		text(c, value, w / 2, h / 2, h * 0.62, black, "center", w * 0.86);
	};
const chevron: Painter = (c, w, h) => {
	board(c, w, h, white, "#d8d8d4", 1, 2);
	shape(c, "M12 5H38L62 35 38 65H12L36 35Z", red);
};
const turned =
	(painter: Painter): Painter =>
	(c, w, h) => {
		c.translate(w, 0);
		c.scale(-1, 1);
		painter(c, w, h);
	};
// Two carriageways that meet at the horizon below a bridge.
function motorwaySymbol(c: Context, x: number, y: number, size: number) {
	c.save();
	c.translate(x, y);
	c.scale(size / 100, size / 100);
	shape(c, "M41 8H47L41 92H10ZM53 8H59L90 92H59Z", white);
	shape(c, "M2 28H98V44H2Z", blue);
	shape(c, "M4 32H96V40H4Z", white);
	c.restore();
}
function strike(c: Context, x: number, y: number, w: number, h: number) {
	stroke(c, `M${x} ${y + h}L${x + w} ${y}`, red, 5.5);
}
const beacon =
	(bars: number): Painter =>
	(c, w, h) => {
		board(c, w, h, blue, white, 2.5, 4);
		for (let i = 0; i < bars; i++) {
			const y = h * 0.8 - i * 46;
			shape(c, `M9 ${y}L${w - 9} ${y - 30}V${y - 14}L9 ${y + 16}Z`, white);
		}
	};
function arrow(c: Context, x: number, y: number, size: number, angle: number) {
	c.save();
	c.translate(x, y);
	c.rotate(angle);
	c.scale(size / 100, size / 100);
	shape(c, "M0-50 34-8H11V50H-11V-8H-34Z", c.fillStyle as string);
	c.restore();
}
// A place on the left and its distance on the right of the same line.
function line(
	c: Context,
	[place, distance]: [string, string],
	w: number,
	y: number,
	size: number,
	ink: string,
) {
	const edge = w * 0.07;
	text(c, distance, w - edge, y, size, ink, "right");
	const room = w - 2 * edge - c.measureText(distance).width - size * 0.5;
	text(c, place, edge, y, size, ink, "left", room);
}
const next =
	(place: string, distance: string): Painter =>
	(c, w, h) => {
		board(c, w, h, yellow, black, 2, 5);
		line(c, [place, distance], w, h * 0.25, 20, black);
		stroke(c, `M2 ${h / 2}H${w - 2}`, black, 2);
		text(c, "Deichselbach", w / 2, h * 0.75, 23, black, "center", w * 0.86);
		strike(c, 12, h * 0.56, w - 24, h * 0.37);
	};
const list =
	(fill: string, ink: string, lines: [string, string][]): Painter =>
	(c, w, h) => {
		board(c, w, h, fill, ink, 3, 7);
		const step = h / (lines.length + 0.3);
		for (const [i, entry] of lines.entries())
			line(c, entry, w, step * (i + 0.66), step * 0.58, ink);
	};
const shop =
	(value: string, fill: string, ink: string): Painter =>
	(c, w, h) => {
		board(c, w, h, fill, fill, 1, 3);
		text(c, value, w / 2, h / 2, h * 0.68, ink, "center", w * 0.92);
	};

const painters: Record<keyof typeof signSizes, Painter> = {
	limit30: limit(30),
	limit50: limit(50),
	limit60: limit(60),
	end50: limitEnd(50),
	end60: limitEnd(60),
	doubleBend: warning((c) => {
		stroke(
			c,
			"M61 79V74Q61 67 54 63L48 60Q43 56 48 51L56 46Q60 43 60 39",
			black,
			7,
		);
		shape(c, "M60 24 70 41H50Z", black);
	}),
	bendRight: warning(bend),
	bendLeft: warning(mirrored(bend)),
	children: warning((c) => {
		for (const [x, y, s] of [
			[0, 0, 1],
			[25, 14, 0.78],
		]) {
			c.save();
			c.translate(39 + x, 38 + y);
			c.scale(s, s);
			c.fillStyle = black;
			c.beginPath();
			c.arc(3, 0, 4.6, 0, 7);
			c.fill();
			stroke(c, "M1 9 0 21M0 21 8 28 5 39M0 21-6 30-13 34", black, 5);
			stroke(c, "M1 10 10 17 16 14M1 10-7 17-8 22", black, 3.4);
			c.restore();
		}
	}),
	deer: warning((c) => {
		shape(
			c,
			"M33 64C36 55 50 54 61 52L69 43 68 38 73 40 80 45 79 48 74 48 69 58C66 64 56 64 49 66L44 70 31 78 29 75 39 67 35 68Z",
			black,
		);
		stroke(c, "M65 60 74 68 82 65M60 62 68 73", black, 2.8);
		stroke(c, "M70 40 66 30 62 27M67 32 71 26", black, 1.8);
	}),
	gusts: warning((c) => {
		stroke(c, "M38 79V37", black, 4);
		shape(c, "M39 36 77 43V50L39 56Z", black);
		shape(
			c,
			"M47 37.500 56 39.200V53.200L47 54.700ZM65 40.800 71 41.900V51L65 51.900Z",
			white,
		);
	}),
	crossing(c, w, h) {
		board(c, w, h, blue, white, 1.5, 4);
		shape(c, "M35 9 63 59H7Z", white);
		c.fillStyle = black;
		c.beginPath();
		c.arc(36, 25, 3, 0, 7);
		c.fill();
		stroke(
			c,
			"M35 30 34 39 39 45 41 52M34 39 30 46 27 52M35 31 41 37M35 31 30 37",
			black,
			3,
		);
		for (const x of [14, 23, 32, 41, 50]) shape(c, `M${x} 53h5l1 4h-7z`, black);
	},
	parking(c, w, h) {
		board(c, w, h, blue, white, 2, 5);
		text(c, "P", w / 2, h / 2, h * 0.86, white);
	},
	busStop(c, w) {
		disc(c, w, "#12793d");
		disc(c, w, yellow, 0.84);
		text(c, "H", w / 2, w / 2, w * 0.66, "#12793d");
	},
	turnIn(c, w, h) {
		board(c, w, h, white, black, 1.6, 3);
		c.fillStyle = black;
		arrow(c, w / 2, h / 2, 46, Math.PI / 2);
	},
	in100: plate("100 m"),
	in200: plate("200 m"),
	chevronRight: chevron,
	chevronLeft: turned(chevron),
	village(c, w, h) {
		board(c, w, h, yellow, black, 2, 5);
		text(c, "Deichselbach", w / 2, h * 0.42, 27, black, "center", w * 0.86);
		text(c, "Kreis Achsenau", w / 2, h * 0.74, 13, black);
	},
	leavingNorth: next("Kupplingen", "3 km"),
	leavingSouth: next("Hängerode", "3 km"),
	motorway(c, w, h) {
		board(c, w, h, blue, white, 2.5, 7);
		motorwaySymbol(c, w * 0.14, h * 0.14, w * 0.72);
	},
	motorwayEnd(c, w, h) {
		board(c, w, h, blue, white, 2.5, 7);
		motorwaySymbol(c, w * 0.14, h * 0.14, w * 0.72);
		strike(c, w * 0.1, h * 0.1, w * 0.8, h * 0.8);
	},
	beacon3: beacon(3),
	beacon2: beacon(2),
	beacon1: beacon(1),
	toMotorway(c, w, h) {
		board(c, w, h, yellow, black, 3, 8);
		text(c, "Kupplingen", 20, 34, 27, black, "left", 150);
		c.fillStyle = black;
		arrow(c, 214, 38, 48, 0);
		c.fillStyle = white;
		c.beginPath();
		c.roundRect(12, 66, w - 24, h - 78, 6);
		c.fill();
		c.fillStyle = blue;
		c.beginPath();
		c.roundRect(15, 69, w - 30, h - 84, 5);
		c.fill();
		motorwaySymbol(c, 24, 80, 38);
		text(c, "A 87", 74, 100, 25, white, "left");
		text(c, "Achsenbrück", 24, 140, 25, white, "left", 156);
		text(c, "Bad Auflauf", 24, 168, 25, white, "left", 156);
		c.fillStyle = white;
		arrow(c, 214, 128, 66, Math.PI / 4);
	},
	turnToMotorway(c, w, h) {
		const outline = (o: number) =>
			`M${o} ${o}H${w - 28}L${w - o * 1.4} ${h / 2}L${w - 28} ${h - o}H${o}Z`;
		shape(c, outline(0), white);
		shape(c, outline(3), blue);
		motorwaySymbol(c, 9, 10, 42);
		text(c, "Achsenbrück", 62, h / 2, 29, white, "left", 136);
	},
	distances: list(yellow, black, [
		["Deichselbach", "2"],
		["Kupplingen", "5"],
	]),
	distancesOn: list(yellow, black, [
		["Kupplingen", "3"],
		["Achsenbrück", "64"],
	]),
	exitSoon(c, w, h) {
		board(c, w, h, blue, white, 4, 9);
		text(c, "Ausfahrt", 30, 48, 38, white, "left");
		text(c, "Hängerode", 30, 120, 52, white, "left", 340);
		text(c, "Deichselbach", 30, 176, 52, white, "left", 340);
		text(c, "1000 m", 30, 233, 38, white, "left");
	},
	exitNext(c, w, h) {
		board(c, w, h, blue, white, 4, 9);
		stroke(c, "M70 322V46", white, 17);
		stroke(c, "M70 292 140 222V190", white, 17);
		shape(c, "M70 14 96 58H44ZM140 158 166 202H114Z", white);
		text(c, "Achsenbrück", 186, 52, 38, white, "left", 204);
		text(c, "Bad Auflauf", 186, 98, 38, white, "left", 204);
		text(c, "Hängerode", 186, 184, 38, white, "left", 204);
		text(c, "Deichselbach", 186, 230, 38, white, "left", 204);
		text(c, "500 m", 186, 300, 32, white, "left");
	},
	exitHere(c, w, h) {
		board(c, w, h, blue, white, 4, 9);
		text(c, "Hängerode", 26, 76, 46, white, "left", 216);
		text(c, "Deichselbach", 26, 144, 46, white, "left", 216);
		c.fillStyle = white;
		arrow(c, 297, 110, 92, Math.PI / 4);
	},
	exitArrow(c, w, h) {
		board(c, w, h, blue, white, 3.5, 8);
		text(c, "Ausfahrt", 15, h / 2, 30, white, "left", 104);
		c.fillStyle = white;
		arrow(c, 158, h / 2, 54, Math.PI / 4);
	},
	motorwayDistances: list(blue, white, [
		["Hängerode", "3 km"],
		["Bad Auflauf", "28 km"],
		["Achsenbrück", "61 km"],
	]),
	bakery: shop("Bäckerei Krume", "#f3e6cf", "#6b3518"),
	inn: shop("Gasthof zur Deichsel", "#23402f", "#ecd9a0"),
	fireStation: shop("FEUERWEHR", "#e9e9e6", "#b3151d"),
	school: shop("Grundschule Deichselbach", "#e8ecee", "#2c4a63"),
};

// The rear of a sign has its outline and nothing on it.
const backs: Record<string, Painter> = {
	disc: (c, w) => disc(c, w, steel),
	triangle: (c) => {
		stroke(c, "M52.5 7 98 86H7Z", steel, 13);
		shape(c, "M52.5 7 98 86H7Z", steel);
	},
	plate: (c, w, h) => board(c, w, h, steel, "#7d8385", 2, 5),
};
const backSizes: Record<string, [number, number]> = {
	disc: [0.75, 0.75],
	triangle: [1.05, 0.93],
	plate: [0.8, 0.6],
};
function backOf(name: SignName) {
	const [w, h] = signSize(name);
	if (/^limit|^end|busStop/.test(name)) return "disc";
	return Math.abs(h / w - 0.93 / 1.05) < 0.01 ? "triangle" : "plate";
}

// ------------------------------------------------------------------ Atlas ---

interface Cell {
	x: number;
	y: number;
	w: number;
	h: number;
	paint: Painter;
	scale: number; // pixels for each centimetre
}
const wide = 2048;
// Fill the picture row by row, the tallest signs first.
function pack(names: readonly string[]) {
	const cells = new Map<string, Cell>();
	const items = names.map((name) => {
		const [w, h] = backSizes[name] ?? signSize(name as SignName);
		const scale = Math.max(w, h) > 2.5 ? 1 : Math.max(w, h) > 1.45 ? 1.4 : 1.9;
		const paint: Painter =
			backs[name] ??
			painters[name as keyof typeof painters] ??
			((c, width, height) => {
				board(c, width, height, blue, white, 2, 5);
				text(c, name.slice(3), width / 2, height / 2, 33, white, "center", 76);
			});
		return { name, w: 100 * w, h: 100 * h, scale, paint };
	});
	let x = 0,
		y = 0,
		row = 0;
	for (const { name, w, h, scale, paint } of items.sort(
		(a, b) => b.h * b.scale - a.h * a.scale,
	)) {
		const pw = Math.ceil(w * scale) + 4,
			ph = Math.ceil(h * scale) + 4;
		if (x + pw > wide) {
			x = 0;
			y += row;
			row = 0;
		}
		cells.set(name, { x: x + 2, y: y + 2, w, h, paint, scale });
		x += pw;
		row = Math.max(row, ph);
	}
	return { cells, high: y + row };
}

function signMaterial({ cells, high }: ReturnType<typeof pack>) {
	const map = canvasTexture(wide, high, (c) => {
		for (const { x, y, w, h, paint, scale } of cells.values()) {
			c.save();
			c.translate(x, y);
			c.scale(scale, scale);
			paint(c, w, h);
			c.restore();
		}
	});
	map.anisotropy = 8;
	const material = new T.MeshStandardMaterial({
		map,
		alphaTest: 0.5,
		roughness: 0.5,
		emissive: "#ffffff",
		emissiveMap: map,
		emissiveIntensity: 0,
	});
	material.name = "Road signs";
	return material;
}

export class Signs {
	readonly material: T.MeshStandardMaterial;
	private atlas: ReturnType<typeof pack>;
	private faces: Masonry;
	constructor(names: Iterable<string>) {
		this.atlas = pack([
			...new Set([
				...Object.keys(signSizes),
				...names,
				...Object.keys(backSizes),
			]),
		]);
		this.material = signMaterial(this.atlas);
		this.faces = new Masonry(this.material, 320);
	}
	// Hang a picture up. Its middle is x metres to the right and y above.
	hang(at: Site, name: string, x: number, y: number, z: number, of = name) {
		const { cells, high } = this.atlas;
		const cell = cells.get(name);
		if (!cell) return;
		const [w, h] = signSize(of as SignName);
		const u0 = cell.x / wide,
			u1 = (cell.x + cell.w * cell.scale) / wide,
			v1 = 1 - cell.y / high,
			v0 = 1 - (cell.y + cell.h * cell.scale) / high;
		this.faces.face(
			at,
			"#ffffff",
			[
				[x - w / 2, y - h / 2, z],
				[x + w / 2, y - h / 2, z],
				[x + w / 2, y + h / 2, z],
				[x - w / 2, y + h / 2, z],
			],
			[u0, v0, u1, v0, u1, v1, u0, v1],
		);
	}
	draw(parent: T.Object3D) {
		return this.faces.draw(parent, { shadows: true, reach: 480 });
	}
}

export function drawSigns(signs: Signs, steelwork: Masonry, layout: Layout) {
	for (const sign of layout.signs) {
		const { faces, back, foot, legs } = sign;
		const from = { ...sign, yaw: sign.yaw + Math.PI };
		const sizes = faces.map(signSize);
		const wide = Math.max(...sizes.map(([w]) => w)),
			tall = sizes.reduce((sum, [, h]) => sum + h + 0.04, 0);
		const thick = tall * wide > 4 ? 0.075 : 0.032;
		// Boards for both directions hold the posts between them. Otherwise the
		// posts stand behind the sign.
		const front = back.length ? thick + 0.015 : 0.045;
		let y = foot + tall;
		for (const [i, name] of faces.entries()) {
			const [, h] = sizes[i];
			const middle = y - h / 2;
			signs.hang(sign, name, 0, middle, front);
			if (back[i]) signs.hang(from, back[i], 0, middle, front);
			else signs.hang(from, backOf(name), 0, middle, -0.035, name);
			y -= h + 0.04;
		}
		for (const x of legs === 2 ? [-0.31 * wide, 0.31 * wide] : [0])
			steelwork.pole(
				sign,
				"#8d9597",
				x,
				back.length ? 0 : 0.03 - thick,
				-0.5,
				foot + tall - 0.06,
				thick,
			);
	}
}
