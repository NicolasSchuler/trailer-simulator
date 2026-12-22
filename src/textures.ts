import * as T from "three";
import { keepShared, randomSource } from "./shapes.ts";

// Painters for the details of a surface. Every picture repeats without a seam.

export type Random = () => number;
export type Context = CanvasRenderingContext2D;

export const between = (random: Random, a: number, b: number) =>
	a + (b - a) * random();
export const pick = <A>(random: Random, items: readonly A[]) =>
	items[Math.floor(random() * items.length)];

// Repeat on the opposite side whatever crosses the edge of the tile.
function scatter(
	c: Context,
	random: Random,
	count: number,
	reach: number,
	shape: () => () => void,
) {
	const n = c.canvas.width;
	const wrap = (v: number) =>
		v < reach ? [0, n] : v > n - reach ? [0, -n] : [0];
	for (let i = 0; i < count; i++) {
		const x = random() * n,
			y = random() * n;
		const draw = shape();
		for (const dx of wrap(x))
			for (const dy of wrap(y)) {
				c.setTransform(1, 0, 0, 1, x + dx, y + dy);
				draw();
			}
	}
	c.setTransform(1, 0, 0, 1, 0, 0);
}
function speckle(c: Context, random: Random, strength: number) {
	const n = c.canvas.width;
	const image = c.getImageData(0, 0, n, n);
	const { data } = image;
	for (let i = 0; i < data.length; i += 4) {
		const light = (random() + random() - 1) * strength;
		data[i] += light;
		data[i + 1] += light;
		data[i + 2] += light;
	}
	c.putImageData(image, 0, 0);
}
export function fill(c: Context, colour: string) {
	c.fillStyle = colour;
	c.fillRect(0, 0, c.canvas.width, c.canvas.height);
}
export const grey = (v: number) => {
	const n = Math.round(v);
	return `rgb(${n},${n},${n})`;
};

export function stones(c: Context, random: Random) {
	fill(c, "#5b5b5a");
	const tones = [
		"#737371",
		"#7c7b79",
		"#868582",
		"#8e8d89",
		"#737679",
		"#808385",
		"#666665",
		"#9a9893",
		"#aaa79f",
		"#7d796e",
	];
	scatter(c, random, 7600, 6, () => {
		const r = 0.9 + 3.3 * random() ** 2.2,
			squash = between(random, 0.55, 1),
			turn = random() * Math.PI,
			tone = pick(random, tones);
		return () => {
			c.rotate(turn);
			c.fillStyle = tone;
			c.beginPath();
			c.ellipse(0, 0, r, r * squash, 0, 0, 7);
			c.fill();
		};
	});
	speckle(c, random, 22);
}

export function blades(
	tones: string[],
	ground: string,
	count: number,
	long: number,
) {
	return (c: Context, random: Random) => {
		fill(c, ground);
		c.lineCap = "round";
		scatter(c, random, count, 40, () => {
			const turn = random() * 7,
				l = between(random, long * 0.35, long),
				bend = between(random, -l, l) * 0.32,
				tone = pick(random, tones),
				w = between(random, 0.8, 1.9);
			return () => {
				c.rotate(turn);
				c.strokeStyle = tone;
				c.lineWidth = w;
				c.beginPath();
				c.moveTo(0, 0);
				c.quadraticCurveTo(bend, l * 0.5, bend * 0.4, l);
				c.stroke();
			};
		});
		speckle(c, random, 12);
	};
}

export function clods(c: Context, random: Random) {
	fill(c, "#594835");
	scatter(c, random, 3400, 16, () => {
		const r = 1.5 + 11 * random() ** 3,
			squash = between(random, 0.5, 0.95),
			turn = random() * 7,
			tone = pick(random, ["#6d5941", "#7a6449", "#867054", "#634f39"]);
		return () => {
			c.rotate(turn);
			c.fillStyle = "rgba(32,23,14,.5)";
			c.beginPath();
			c.ellipse(r * 0.18, r * 0.22, r, r * squash, 0, 0, 7);
			c.fill();
			c.fillStyle = tone;
			c.beginPath();
			c.ellipse(0, 0, r * 0.9, r * squash * 0.86, 0, 0, 7);
			c.fill();
		};
	});
	speckle(c, random, 26);
}

export function pebbles(c: Context, random: Random) {
	fill(c, "#57524a");
	const tones = ["#8f897d", "#a39d90", "#b5afa2", "#7f7a70", "#978c79"];
	for (const size of [3.2, 6.2, 9.4])
		scatter(c, random, 9000 / size ** 1.3, 14, () => {
			const r = size * between(random, 0.6, 1.15),
				squash = between(random, 0.62, 0.96),
				turn = random() * 7,
				tone = pick(random, tones);
			return () => {
				c.fillStyle = "rgba(28,24,18,.5)";
				c.beginPath();
				c.ellipse(r * 0.22, r * 0.25, r, r * squash, turn, 0, 7);
				c.fill();
				c.fillStyle = tone;
				c.beginPath();
				c.ellipse(0, 0, r, r * squash, turn, 0, 7);
				c.fill();
				c.fillStyle = "rgba(255,250,238,.2)";
				c.beginPath();
				c.ellipse(-r * 0.2, -r * 0.22, r * 0.6, r * squash * 0.5, turn, 0, 7);
				c.fill();
			};
		});
	speckle(c, random, 18);
}

// Rows of rectangular blocks with worn edges and dark joints.
export function blocks(
	columns: number,
	rows: number,
	joint: number,
	shift: number,
	spread: number,
	base: number,
) {
	return (c: Context, random: Random) => {
		const n = c.canvas.width,
			w = n / columns,
			h = n / rows;
		fill(c, grey(base * 0.42));
		for (let row = 0; row < rows; row++)
			for (let i = -1; i <= columns; i++) {
				// The block that leaves on the right returns on the left.
				const seed = randomSource(
					97 * row + ((i + columns) % columns) * 7919 + 13,
				);
				seed();
				const x = (i + (row % 2) * shift) * w,
					y = row * h;
				const tone = base * (1 + (seed() - 0.5) * spread);
				c.fillStyle = grey(tone);
				c.beginPath();
				c.roundRect(
					x + joint / 2,
					y + joint / 2,
					w - joint,
					h - joint,
					joint * 0.8,
				);
				c.fill();
				c.fillStyle = "rgba(255,255,255,.1)";
				c.fillRect(x + joint, y + joint / 2, w - 2 * joint, joint * 0.45);
				c.fillStyle = "rgba(0,0,0,.12)";
				c.fillRect(
					x + joint,
					y + h - joint * 0.95,
					w - 2 * joint,
					joint * 0.45,
				);
			}
		scatter(c, random, 420, 20, () => {
			const r = between(random, 2, 13),
				dark = random() < 0.6;
			return () => {
				c.fillStyle = dark ? "rgba(20,18,14,.05)" : "rgba(255,255,255,.05)";
				c.beginPath();
				c.ellipse(0, 0, r, r * 0.7, 1, 0, 7);
				c.fill();
			};
		});
		speckle(c, random, 26);
	};
}

export function render(c: Context, random: Random) {
	fill(c, "#ececec");
	scatter(c, random, 5200, 6, () => {
		const r = between(random, 0.7, 2.6),
			light = random() < 0.5;
		return () => {
			c.fillStyle = light ? "rgba(255,255,255,.35)" : "rgba(60,55,48,.12)";
			c.beginPath();
			c.arc(0, 0, r, 0, 7);
			c.fill();
		};
	});
	speckle(c, random, 12);
}

export function pantiles(c: Context, random: Random) {
	const n = c.canvas.width,
		columns = 8,
		rows = 7,
		w = n / columns,
		h = n / rows;
	for (let row = 0; row < rows; row++)
		for (let i = 0; i < columns; i++) {
			const x = i * w,
				y = row * h,
				tone = 205 * between(random, 0.8, 1.12);
			const roll = c.createLinearGradient(x, 0, x + w, 0);
			for (const [at, light] of [
				[0, 0.5],
				[0.1, 0.78],
				[0.34, 1.12],
				[0.62, 0.95],
				[0.86, 0.72],
				[1, 0.5],
			])
				roll.addColorStop(at, grey(Math.min(255, tone * light)));
			c.fillStyle = roll;
			c.fillRect(x, y, w + 0.5, h);
			// Each course covers the head of the one below it.
			const lap = c.createLinearGradient(0, y, 0, y + h);
			lap.addColorStop(0, "rgba(0,0,0,.62)");
			lap.addColorStop(0.09, "rgba(0,0,0,.2)");
			lap.addColorStop(0.24, "rgba(0,0,0,0)");
			lap.addColorStop(0.95, "rgba(255,255,255,.1)");
			c.fillStyle = lap;
			c.fillRect(x, y, w + 0.5, h);
		}
	scatter(c, random, 240, 30, () => {
		const r = between(random, 3, 22);
		return () => {
			c.fillStyle = "rgba(38,42,24,.07)";
			c.beginPath();
			c.ellipse(0, 0, r, r * 0.6, 0.4, 0, 7);
			c.fill();
		};
	});
	speckle(c, random, 24);
}

// Upright grain with a few knots. The tint turns it into stained wood.
export function grainy(c: Context, random: Random) {
	const n = c.canvas.width;
	fill(c, "#d2d2d2");
	for (let i = 0; i < 620; i++) {
		const x = random() * n,
			w = between(random, 0.6, 3.4),
			sway = between(random, -4, 4);
		c.strokeStyle =
			random() < 0.62
				? `rgba(40,30,20,${between(random, 0.05, 0.2)})`
				: `rgba(255,250,240,${between(random, 0.08, 0.24)})`;
		c.lineWidth = w;
		for (const dx of [-n, 0, n]) {
			c.beginPath();
			c.moveTo(x + dx, 0);
			c.bezierCurveTo(
				x + dx + sway,
				n / 3,
				x + dx - sway,
				(2 * n) / 3,
				x + dx,
				n,
			);
			c.stroke();
		}
	}
	scatter(c, random, 16, 24, () => {
		const r = between(random, 3, 8);
		return () => {
			c.fillStyle = "rgba(46,30,18,.42)";
			c.beginPath();
			c.ellipse(0, 0, r * 0.6, r * 1.5, 0, 0, 7);
			c.fill();
		};
	});
	speckle(c, random, 16);
}

// Trapezoid sheets, five ribs to the metre.
export function ribs(c: Context, random: Random) {
	const n = c.canvas.width,
		w = n / 5;
	for (let i = 0; i < 5; i++) {
		const profile = c.createLinearGradient(i * w, 0, (i + 1) * w, 0);
		for (const [at, light] of [
			[0, 196],
			[0.36, 200],
			[0.44, 250],
			[0.5, 214],
			[0.82, 206],
			[0.9, 118],
			[0.97, 172],
			[1, 196],
		])
			profile.addColorStop(at, grey(light));
		c.fillStyle = profile;
		c.fillRect(i * w, 0, w + 0.5, n);
	}
	speckle(c, random, 9);
}

// Four independent fields of soft noise that repeat at the edges.
export function blotches() {
	const n = 256;
	const pixels = new Uint8Array(4 * n * n);
	const random = randomSource(4177);
	const field = new Float32Array(n * n);
	for (let channel = 0; channel < 4; channel++) {
		field.fill(0);
		let weight = 1;
		for (const cells of channel === 3 ? [16, 32, 64] : [4, 8, 16, 32, 64]) {
			const lattice = Float32Array.from({ length: cells * cells }, random);
			const step = cells / n;
			for (let y = 0; y < n; y++) {
				const v = y * step,
					j = Math.floor(v),
					fy = v - j,
					sy = fy * fy * (3 - 2 * fy),
					row = j * cells,
					below = ((j + 1) % cells) * cells;
				for (let x = 0; x < n; x++) {
					const u = x * step,
						i = Math.floor(u),
						fx = u - i,
						sx = fx * fx * (3 - 2 * fx),
						right = (i + 1) % cells;
					const top = lattice[row + i] * (1 - sx) + lattice[row + right] * sx;
					const base =
						lattice[below + i] * (1 - sx) + lattice[below + right] * sx;
					field[y * n + x] += weight * (top * (1 - sy) + base * sy);
				}
			}
			weight *= 0.56;
		}
		let low = Infinity,
			high = -Infinity;
		for (const v of field) {
			low = Math.min(low, v);
			high = Math.max(high, v);
		}
		for (let i = 0; i < field.length; i++)
			pixels[4 * i + channel] = Math.round(
				(255 * (field[i] - low)) / (high - low),
			);
	}
	return repeating(new T.DataTexture(pixels, n, n));
}

// Cracks and repairs are stored as distances, so their edges stay sharp when
// the camera comes close. Red holds the distance to the next crack and green
// the signed distance to the edge of a patch, both within 30 cm. Each of the
// four tiles keeps clear of its border and can be mirrored freely.
export const damageTile = 10;
export const damageReach = 0.3;
export function damage() {
	const n = 512,
		half = n / 2,
		metres = damageTile / half;
	const cracks = new Float32Array(n * n).fill(damageReach);
	const patches = new Float32Array(n * n).fill(damageReach);
	const random = randomSource(2203);
	const near = (
		tile: number,
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		visit: (index: number, x: number, y: number) => void,
	) => {
		const ox = (tile % 2) * half,
			oy = Math.floor(tile / 2) * half;
		const clip = (v: number) => T.MathUtils.clamp(Math.round(v), 0, half - 1);
		for (let y = clip(y0 / metres); y <= clip(y1 / metres); y++)
			for (let x = clip(x0 / metres); x <= clip(x1 / metres); x++)
				visit((oy + y) * n + ox + x, (x + 0.5) * metres, (y + 0.5) * metres);
	};
	const line = (tile: number, points: [number, number][]) => {
		for (let i = 1; i < points.length; i++) {
			const [ax, ay] = points[i - 1],
				[bx, by] = points[i];
			const dx = bx - ax,
				dy = by - ay,
				l = dx * dx + dy * dy;
			near(
				tile,
				Math.min(ax, bx) - damageReach,
				Math.min(ay, by) - damageReach,
				Math.max(ax, bx) + damageReach,
				Math.max(ay, by) + damageReach,
				(index, x, y) => {
					const t = T.MathUtils.clamp(
						((x - ax) * dx + (y - ay) * dy) / l,
						0,
						1,
					);
					const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
					cracks[index] = Math.min(cracks[index], d);
				},
			);
		}
	};
	const wander = (
		x: number,
		y: number,
		heading: number,
		length: number,
	): [number, number][] => {
		const points: [number, number][] = [[x, y]];
		let turn = heading;
		for (let run = 0; run < length; run += 0.16) {
			turn = heading + (turn - heading) * 0.8 + (random() - 0.5) * 1.1;
			x += Math.sin(turn) * 0.16;
			y += Math.cos(turn) * 0.16;
			if (Math.min(x, y) < 0.5 || Math.max(x, y) > damageTile - 0.5) break;
			points.push([x, y]);
		}
		return points;
	};
	for (let tile = 0; tile < 4; tile++) {
		// One long crack beside a wheel track and some short ones across.
		const main = wander(between(random, 2.4, 7.6), 0.7, 0, 5 + tile * 1.3);
		line(tile, main);
		for (let i = 0; i < 2 + tile; i++) {
			const [x, y] = pick(random, main);
			line(
				tile,
				wander(
					x,
					y,
					(random() < 0.5 ? -1 : 1) * between(random, 1, 1.9),
					between(random, 0.7, 2.8),
				),
			);
		}
		for (let i = 0; i < (tile % 2 ? 2 : 1); i++) {
			const x = between(random, 2, 8),
				y = between(random, 2, 8),
				w = between(random, 0.35, 0.85),
				h = between(random, 0.5, 1.5);
			near(
				tile,
				x - w - 0.4,
				y - h - 0.4,
				x + w + 0.4,
				y + h + 0.4,
				(i, u, v) => {
					const dx = Math.abs(u - x) - w,
						dy = Math.abs(v - y) - h;
					const d =
						Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
						Math.min(Math.max(dx, dy), 0);
					patches[i] = Math.min(patches[i], d);
				},
			);
		}
	}
	const pixels = new Uint8Array(4 * n * n);
	for (let i = 0; i < n * n; i++) {
		pixels[4 * i] = Math.round((255 * cracks[i]) / damageReach);
		pixels[4 * i + 1] = Math.round(
			127.5 * (1 + T.MathUtils.clamp(patches[i] / damageReach, -1, 1)),
		);
		pixels[4 * i + 3] = 255;
	}
	return repeating(new T.DataTexture(pixels, n, n));
}

export function repeating<Texture extends T.Texture>(
	map: Texture,
	anisotropy = 4,
) {
	map.wrapS = map.wrapT = T.RepeatWrapping;
	map.magFilter = T.LinearFilter;
	map.minFilter = T.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	map.anisotropy = anisotropy;
	map.needsUpdate = true;
	return keepShared(map);
}
