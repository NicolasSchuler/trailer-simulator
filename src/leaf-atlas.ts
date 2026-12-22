import * as T from "three";
import { randomSource } from "./shapes.ts";

// Leaves, needles, grass and bark, painted on one sheet for all plants.

export type Random = () => number;
export const tau = Math.PI * 2;
// The angle between one leaf and the next that spreads them most evenly.
export const golden = 2.399963;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const between = (random: Random, a: number, b: number) =>
	mix(a, b, random());
export const ease = (a: number, b: number, x: number) =>
	T.MathUtils.smoothstep(x, a, b);

// Bark runs down the left edge at full height, so it can repeat along a
// trunk. The sprays fill a grid of three columns and four rows beside it.
export const atlasSize = 1024;
export const spray = 256;
const sprites = [
	"broadA",
	"broadB",
	"broadC",
	"birchA",
	"birchB",
	"spruceA",
	"spruceB",
	"pineA",
	"pineB",
	"hedge",
	"bush",
	"tuft",
] as const;
export type Sprite = (typeof sprites)[number];
export const barks = { oak: 0, birch: 1, pine: 2 };
export type Bark = keyof typeof barks;
export const barkWidth = 80;
export const spriteAt = (name: Sprite) => {
	const i = sprites.indexOf(name);
	return { x: spray * (1 + (i % 3)), y: spray * Math.floor(i / 3) };
};

interface Tones {
	back: string[];
	lit: string[];
}
const tones = {
	broad: {
		back: ["#323e24", "#3a4728", "#414e2c"],
		lit: ["#526236", "#5e6e3d", "#6b7b46", "#79864f", "#58693e"],
	},
	birch: {
		back: ["#475634", "#505f3a"],
		lit: ["#70804a", "#7e8c54", "#8c975f", "#677845"],
	},
	spruce: {
		back: ["#1f2c1b", "#263420"],
		lit: ["#3a5032", "#455c38", "#516a42", "#33482d"],
	},
	pine: {
		back: ["#26371f", "#2d4126"],
		lit: ["#4a6539", "#587345", "#647d4c", "#3f5a35"],
	},
	hedge: {
		back: ["#2a3721", "#334127"],
		lit: ["#485a32", "#54673a", "#627546", "#3e502c"],
	},
	bush: {
		back: ["#313d25", "#3a472b"],
		lit: ["#586638", "#677544", "#778350", "#4e5e35"],
	},
	tuft: {
		back: ["#434f28", "#4e5a2e"],
		lit: ["#5f7038", "#6d7d42", "#7d8a4c", "#55662f", "#8d9158"],
	},
} satisfies Record<string, Tones>;

export const choose = <A>(random: Random, items: readonly A[]) =>
	items[Math.floor(random() * items.length)];

// One leaf from its stalk, with the half beside the midrib in shade.
function blade(
	c: CanvasRenderingContext2D,
	x: number,
	y: number,
	turn: number,
	length: number,
	width: number,
	colour: string,
) {
	c.save();
	c.translate(x, y);
	c.rotate(turn);
	c.fillStyle = colour;
	c.beginPath();
	c.moveTo(0, 0);
	c.quadraticCurveTo(width, -length * 0.42, 0, -length);
	c.quadraticCurveTo(-width, -length * 0.42, 0, 0);
	c.fill();
	c.fillStyle = "rgba(12,20,6,.2)";
	c.beginPath();
	c.moveTo(0, 0);
	c.quadraticCurveTo(width, -length * 0.42, 0, -length);
	c.closePath();
	c.fill();
	c.restore();
}

// Twigs fan out from the middle of the square with leaves on both sides.
function rosette(
	c: CanvasRenderingContext2D,
	random: Random,
	palette: Tones,
	twigs: number,
	reach: number,
	leaf: number,
	slim: number,
) {
	for (const layer of [0, 1, 2]) {
		const colours = layer ? palette.lit : palette.back;
		for (let i = 0; i < twigs; i++) {
			const heading = ((i + layer / 3) / twigs) * tau + random() * 0.5;
			const length = reach * between(random, 0.62, 1) * (1 - layer * 0.12);
			const sweep = between(random, -0.5, 0.5);
			c.strokeStyle = "#4b3d28";
			c.lineWidth = 1.7;
			c.beginPath();
			c.moveTo(0, 0);
			const steps = Math.max(3, Math.round(length / (leaf * 0.42)));
			const nodes = Array.from({ length: steps }, (_, j) => {
				const t = (j + 1) / steps;
				const a = heading + sweep * t;
				return {
					x: Math.sin(a) * length * t,
					y: -Math.cos(a) * length * t,
					a,
				};
			});
			for (const n of nodes) c.lineTo(n.x, n.y);
			c.stroke();
			for (const [j, n] of nodes.entries()) {
				for (const side of j === steps - 1 ? [-1, 0, 1] : [-1, 1]) {
					const size = leaf * between(random, 0.72, 1.12);
					blade(
						c,
						n.x,
						n.y,
						n.a + side * between(random, 0.55, 1.15),
						size,
						size * slim * between(random, 0.7, 1),
						choose(random, colours),
					);
				}
			}
		}
	}
}

function strands(c: CanvasRenderingContext2D, random: Random, palette: Tones) {
	for (const layer of [0, 1]) {
		for (let i = 0; i < 13; i++) {
			let x = between(random, -94, 94) * (layer ? 1 : 0.8);
			let y = between(random, -112, -58);
			const end = between(random, 40, 116) - Math.abs(x) * 0.35;
			const drift = between(random, -0.24, 0.24) + x * 0.0016;
			c.strokeStyle = "#4e3a30";
			c.lineWidth = 1.1;
			c.beginPath();
			c.moveTo(x * 0.4, -118);
			const start = { x, y };
			while (y < end) {
				c.lineTo(x, y);
				x += drift * 9 + between(random, -1.6, 1.6);
				y += 9;
			}
			c.stroke();
			({ x, y } = start);
			while (y < end) {
				const size = between(random, 12, 18);
				blade(
					c,
					x,
					y,
					between(random, 1.9, 4.4),
					size,
					size * 0.46,
					choose(random, layer ? palette.lit : palette.back),
				);
				x += drift * 6;
				y += between(random, 4, 7.4);
			}
		}
	}
}

// A flat bough seen from above, with its stem along the middle.
function bough(c: CanvasRenderingContext2D, random: Random, palette: Tones) {
	const needles = (
		x: number,
		y: number,
		a: number,
		length: number,
		size: number,
	) => {
		const n = Math.round(length / 2.1);
		for (let i = 0; i < n; i++) {
			const t = i / n;
			const px = x + Math.sin(a) * length * t,
				py = y - Math.cos(a) * length * t;
			for (const side of [-1, 1]) {
				const b = a + side * between(random, 0.5, 1.05);
				const l = size * between(random, 0.7, 1.15) * (1 - 0.4 * t);
				c.strokeStyle = choose(
					random,
					random() < 0.3 ? palette.back : palette.lit,
				);
				c.beginPath();
				c.moveTo(px, py);
				c.lineTo(px + Math.sin(b) * l, py - Math.cos(b) * l);
				c.stroke();
			}
		}
	};
	c.lineWidth = 1.9;
	c.lineCap = "round";
	for (let i = 0; i < 22; i++) {
		const t = i / 22;
		const y = 120 - 226 * t;
		const length = (104 * (1 - t) ** 0.72 + 9) * between(random, 0.72, 1.06);
		for (const side of [-1, 1]) {
			const a = side * between(random, 0.82, 1.12);
			needles(0, y, a, length, 9.5);
			// Smaller side shoots close the gaps near the tips.
			if (length > 34)
				for (const f of [0.38, 0.68])
					needles(
						Math.sin(a) * length * f,
						y - Math.cos(a) * length * f,
						a - side * 0.62,
						length * 0.34,
						8,
					);
		}
	}
	needles(0, 122, 0, 240, 9);
	c.strokeStyle = "#4a3a2a";
	c.lineWidth = 2.4;
	c.beginPath();
	c.moveTo(0, 126);
	c.lineTo(0, -96);
	c.stroke();
}

function needleTufts(
	c: CanvasRenderingContext2D,
	random: Random,
	palette: Tones,
) {
	c.lineCap = "round";
	for (let i = 0; i < 17; i++) {
		const r = i ? 78 * Math.sqrt(random()) : 0,
			a = i * golden;
		const x = r * Math.cos(a),
			y = r * Math.sin(a) * 0.82;
		c.strokeStyle = "#5b4433";
		c.lineWidth = 2.6;
		c.beginPath();
		c.moveTo(0, 30);
		c.quadraticCurveTo(x * 0.4, 24, x, y);
		c.stroke();
		for (let j = 0; j < 64; j++) {
			const b = random() * tau;
			const l = between(random, 20, 37);
			c.strokeStyle = choose(random, j < 24 ? palette.back : palette.lit);
			c.lineWidth = 1.35;
			c.beginPath();
			c.moveTo(x, y);
			c.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l * 0.85 - 4);
			c.stroke();
		}
	}
}

// Dense leaves with a solid middle. Clipped hedges use the opaque part.
function thicket(
	c: CanvasRenderingContext2D,
	random: Random,
	palette: Tones,
	round: boolean,
	leaf: number,
	count: number,
) {
	const inside = () => {
		if (round) {
			const r = 100 * Math.sqrt(random()),
				a = random() * tau;
			return [r * Math.cos(a), r * Math.sin(a)];
		}
		return [between(random, -112, 112), between(random, -112, 112)];
	};
	if (!round) {
		c.fillStyle = palette.back[0];
		c.fillRect(-88, -88, 176, 176);
	}
	for (let i = 0; i < count; i++) {
		const [x, y] = inside();
		const size = leaf * between(random, 0.7, 1.2);
		blade(
			c,
			x,
			y,
			random() * tau,
			size,
			size * 0.52,
			choose(random, i < count * 0.38 ? palette.back : palette.lit),
		);
	}
}

function grassTuft(
	c: CanvasRenderingContext2D,
	random: Random,
	palette: Tones,
) {
	for (let i = 0; i < 74; i++) {
		const x = between(random, -58, 58);
		const lean = x * 0.011 + between(random, -0.35, 0.35);
		const l = between(random, 84, 226) * (1 - Math.abs(x) * 0.005);
		c.fillStyle = choose(random, i < 24 ? palette.back : palette.lit);
		c.beginPath();
		c.moveTo(x - 2.6, 126);
		c.quadraticCurveTo(
			x + lean * l * 0.2,
			126 - l * 0.6,
			x + lean * l,
			126 - l,
		);
		c.quadraticCurveTo(x + lean * l * 0.2 + 5, 126 - l * 0.55, x + 2.8, 126);
		c.fill();
	}
}

function paintBark(
	c: CanvasRenderingContext2D,
	random: Random,
	kind: Bark,
	x: number,
) {
	const w = barkWidth,
		h = atlasSize;
	const wash = c.createLinearGradient(x, 0, x + w, 0);
	const base = {
		oak: ["#51463a", "#6b5d4c", "#564a3c"],
		birch: ["#c9c6bd", "#e4e1d8", "#cfccc3"],
		pine: ["#6d4b35", "#9a6a49", "#75503a"],
	}[kind];
	for (const [i, tone] of base.entries()) wash.addColorStop(i / 2, tone);
	c.save();
	c.beginPath();
	c.rect(x, 0, w, h);
	c.clip();
	c.fillStyle = wash;
	c.fillRect(x, 0, w, h);
	if (kind === "birch") {
		for (let i = 0; i < 210; i++) {
			const y = random() * h,
				l = between(random, 5, 34);
			c.fillStyle = `rgba(38,34,32,${between(random, 0.25, 0.82)})`;
			for (const wrap of [-h, 0, h])
				c.fillRect(
					x + random() * w - 6,
					y + wrap,
					l,
					between(random, 1.2, 4.5),
				);
		}
	} else {
		for (let i = 0; i < 520; i++) {
			const y = random() * h,
				l = between(random, 18, 74);
			const dark = random() < 0.62;
			c.strokeStyle = dark
				? `rgba(28,20,14,${between(random, 0.18, 0.55)})`
				: `rgba(196,176,146,${between(random, 0.08, 0.24)})`;
			c.lineWidth = between(random, 1, dark ? 4 : 2.6);
			const px = x + random() * w,
				bend = between(random, -5, 5);
			for (const wrap of [-h, 0, h]) {
				c.beginPath();
				c.moveTo(px, y + wrap);
				c.quadraticCurveTo(px + bend, y + wrap + l / 2, px, y + wrap + l);
				c.stroke();
			}
		}
	}
	c.restore();
}

export function paintAtlas(c: CanvasRenderingContext2D) {
	const random = randomSource(8541);
	for (const kind of Object.keys(barks) as Bark[])
		paintBark(c, random, kind, barks[kind] * (barkWidth + 4));
	const at = (name: Sprite, draw: () => void) => {
		const { x, y } = spriteAt(name);
		c.save();
		c.beginPath();
		c.rect(x + 3, y + 3, spray - 6, spray - 6);
		c.clip();
		c.translate(x + spray / 2, y + spray / 2);
		draw();
		c.restore();
	};
	at("broadA", () => rosette(c, random, tones.broad, 9, 108, 24, 0.6));
	at("broadB", () => rosette(c, random, tones.broad, 7, 112, 26, 0.54));
	at("broadC", () => rosette(c, random, tones.broad, 10, 96, 21, 0.6));
	at("birchA", () => strands(c, random, tones.birch));
	at("birchB", () => strands(c, random, tones.birch));
	at("spruceA", () => bough(c, random, tones.spruce));
	at("spruceB", () => bough(c, random, tones.spruce));
	at("pineA", () => needleTufts(c, random, tones.pine));
	at("pineB", () => needleTufts(c, random, tones.pine));
	at("hedge", () => thicket(c, random, tones.hedge, false, 21, 720));
	at("bush", () => thicket(c, random, tones.bush, true, 23, 300));
	at("tuft", () => grassTuft(c, random, tones.tuft));
}

export function drawing(size: number, readable = false) {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = size;
	const context = canvas.getContext("2d", { willReadFrequently: readable });
	if (!context) throw new Error("Canvas 2D context unavailable");
	return context;
}

// Transparent texels keep the colour of the leaves around them. Otherwise
// texture filtering would draw a dark line around every spray.
export function cutout(c: CanvasRenderingContext2D, block: number) {
	const size = c.canvas.width;
	const { data } = c.getImageData(0, 0, size, size);
	for (let by = 0; by < size; by += block)
		for (let bx = 0; bx < size; bx += block) {
			let r = 0,
				g = 0,
				b = 0,
				n = 0;
			for (let y = by; y < by + block; y += 2)
				for (let x = bx; x < bx + block; x += 2) {
					const i = 4 * (y * size + x);
					if (data[i + 3] < 200) continue;
					r += data[i];
					g += data[i + 1];
					b += data[i + 2];
					n++;
				}
			if (!n) continue;
			r /= n;
			g /= n;
			b /= n;
			for (let y = by; y < by + block; y++)
				for (let x = bx; x < bx + block; x++) {
					const i = 4 * (y * size + x);
					const a = data[i + 3];
					if (a > 235) continue;
					const keep = a / 255;
					data[i] = mix(r, data[i], keep);
					data[i + 1] = mix(g, data[i + 1], keep);
					data[i + 2] = mix(b, data[i + 2], keep);
				}
		}
	return texture(new Uint8Array(data.buffer), size);
}
export function texture(pixels: Uint8Array, size: number) {
	const map = new T.DataTexture(pixels, size, size);
	map.colorSpace = T.SRGBColorSpace;
	map.wrapT = T.RepeatWrapping;
	map.magFilter = T.LinearFilter;
	map.minFilter = T.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.anisotropy = 4;
	map.needsUpdate = true;
	return map;
}
