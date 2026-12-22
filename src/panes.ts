import * as T from "three";
import { canvasTexture, keepShared, randomSource } from "./shapes.ts";
import {
	between,
	type Context,
	fill,
	grey,
	pick,
	type Random,
} from "./textures.ts";

// Windows with a room behind them, and the covers of street lamps. Both glow
// at night.

// Rooms behind glass, painted side by side. Each entry tells how the picture
// looks by day and how bright the room is at night.
const rooms = {
	net: { light: 0.55 },
	drapes: { light: 0 },
	blind: { light: 0 },
	shutter: { light: 0 },
	dark: { light: 0 },
	lamp: { light: 1 },
	flowers: { light: 0.8 },
	closed: { light: 0 },
	door: { light: 0.35 },
	tall: { light: 0.7 },
	shop: { light: 0.6 },
	roof: { light: 0 },
} as const;
export type Room = keyof typeof rooms;
const roomNames = Object.keys(rooms) as Room[];
const roomColumns = 4;
const roomRows = 3;
const roomWidth = 256;
const roomHeight = 320;

function paintRoom(c: Context, random: Random, room: Room) {
	const w = roomWidth,
		h = roomHeight;
	const wash = (stops: [number, string][]) => {
		const gradient = c.createLinearGradient(0, 0, 0, h);
		for (const [at, colour] of stops) gradient.addColorStop(at, colour);
		c.fillStyle = gradient;
		c.fillRect(0, 0, w, h);
	};
	const folds = (x: number, width: number, tones: string[], step: number) => {
		for (let i = 0; i * step < width; i++) {
			c.fillStyle = tones[i % tones.length];
			c.fillRect(x + i * step, 0, Math.min(step + 0.5, width - i * step), h);
		}
	};
	const slats = (top: number, bottom: number, light: number) => {
		for (let y = top; y < bottom; y += 11) {
			c.fillStyle = grey(light * between(random, 0.95, 1.03));
			c.fillRect(0, y, w, 11);
			c.fillStyle = grey(light * 0.62);
			c.fillRect(0, y + 8.5, w, 2.5);
		}
	};
	wash([
		[0, "#1c2226"],
		[0.5, "#343a3c"],
		[1, "#22272a"],
	]);
	// A doorway, a cupboard and a picture deep in the room.
	c.fillStyle = "#474b4a";
	c.fillRect(w * between(random, 0.12, 0.5), h * 0.26, w * 0.24, h * 0.6);
	c.fillStyle = "#54534c";
	c.fillRect(w * between(random, 0.55, 0.7), h * 0.3, w * 0.18, h * 0.16);
	if (room === "net") {
		wash([
			[0, "rgba(226,229,227,.62)"],
			[1, "rgba(236,238,234,.8)"],
		]);
		folds(
			0,
			w,
			[
				"rgba(255,255,255,.1)",
				"rgba(60,66,70,.1)",
				"rgba(255,255,255,.05)",
				"rgba(60,66,70,.16)",
			],
			9,
		);
	} else if (room === "drapes" || room === "lamp") {
		const tones =
			room === "lamp"
				? ["#b9a88a", "#a39173", "#c8b999", "#8f7e62"]
				: ["#8d9a9c", "#75838a", "#a0abab", "#65727a"];
		folds(0, w * 0.24, tones, 10);
		folds(w * 0.77, w * 0.23, tones, 10);
		if (room === "lamp") {
			c.fillStyle = "#d8c59d";
			c.beginPath();
			c.moveTo(w * 0.44, h * 0.3);
			c.lineTo(w * 0.56, h * 0.3);
			c.lineTo(w * 0.62, h * 0.44);
			c.lineTo(w * 0.38, h * 0.44);
			c.fill();
			c.fillRect(w * 0.495, 0, w * 0.01, h * 0.3);
		}
	} else if (room === "blind") {
		slats(0, h * between(random, 0.34, 0.6), 208);
	} else if (room === "shutter") slats(0, h * 0.62, 186);
	else if (room === "closed") slats(0, h, 194);
	else if (room === "flowers") {
		folds(0, w * 0.16, ["#d5d2c8", "#bfbcb2"], 10);
		folds(w * 0.85, w * 0.15, ["#d5d2c8", "#bfbcb2"], 10);
		for (let i = 0; i < 4; i++) {
			const x = w * (0.2 + 0.2 * i);
			c.fillStyle = "#a4674a";
			c.fillRect(x - 13, h - 42, 26, 42);
			for (let j = 0; j < 36; j++) {
				const a = random() * 7,
					r = 34 * Math.sqrt(random());
				c.fillStyle = pick(random, [
					"#4d6b34",
					"#5f7f3e",
					"#3d5529",
					"#c25a64",
				]);
				c.beginPath();
				c.ellipse(
					x + r * Math.cos(a),
					h - 66 + r * Math.sin(a) * 1.1,
					8,
					4,
					a,
					0,
					7,
				);
				c.fill();
			}
		}
	} else if (room === "door") {
		wash([
			[0, "#6b7779"],
			[1, "#4c5658"],
		]);
		c.fillStyle = "rgba(225,232,232,.3)";
		for (let y = 6; y < h; y += 26) c.fillRect(6, y, w - 12, 17);
	} else if (room === "tall") {
		folds(0, w * 0.2, ["#cfc9ba", "#b5af9f", "#dcd6c8"], 11);
		c.fillStyle = "#70604b";
		c.fillRect(w * 0.3, h * 0.72, w * 0.55, h * 0.28);
		c.fillStyle = "#8b8f8b";
		c.fillRect(w * 0.36, h * 0.6, w * 0.3, h * 0.14);
	} else if (room === "shop") {
		c.fillStyle = "#59605f";
		c.fillRect(0, h * 0.7, w, h * 0.3);
		for (let i = 0; i < 7; i++) {
			c.fillStyle = pick(random, ["#76685a", "#8d8b80", "#5c6f7a", "#a4917a"]);
			const top = between(random, 0.42, 0.62);
			c.fillRect(w * (0.04 + 0.135 * i), h * top, w * 0.1, h * (0.86 - top));
		}
	} else if (room === "roof")
		wash([
			[0, "#3b4852"],
			[1, "#1d252b"],
		]);
	// Daylight does not reach the upper edge and the sides of the reveal.
	const shade = c.createLinearGradient(0, 0, 0, h * 0.2);
	shade.addColorStop(0, "rgba(6,9,12,.62)");
	shade.addColorStop(1, "rgba(6,9,12,0)");
	c.fillStyle = shade;
	c.fillRect(0, 0, w, h * 0.2);
}

// The day in the upper half of the sheet and the lit rooms in the lower half.
function paintRooms(c: Context, random: Random) {
	fill(c, "#000");
	for (const [i, room] of roomNames.entries()) {
		const x = (i % roomColumns) * roomWidth,
			y = Math.floor(i / roomColumns) * roomHeight;
		c.save();
		c.beginPath();
		c.rect(x, y, roomWidth, roomHeight);
		c.clip();
		c.translate(x, y);
		paintRoom(c, random, room);
		c.restore();
		const { light } = rooms[room];
		if (!light) continue;
		const below = y + roomRows * roomHeight;
		c.drawImage(
			c.canvas,
			x,
			y,
			roomWidth,
			roomHeight,
			x,
			below,
			roomWidth,
			roomHeight,
		);
		c.globalCompositeOperation = "screen";
		const glow = c.createRadialGradient(
			x + roomWidth / 2,
			below + roomHeight * 0.38,
			8,
			x + roomWidth / 2,
			below + roomHeight * 0.45,
			roomHeight * 0.72,
		);
		glow.addColorStop(0, `rgba(255,226,170,${0.95 * light})`);
		glow.addColorStop(1, `rgba(214,142,70,${0.42 * light})`);
		c.fillStyle = glow;
		c.fillRect(x, below, roomWidth, roomHeight);
		c.globalCompositeOperation = "source-over";
	}
}

// Window panes and lamp covers glow at night. Buildings share them.
const glowing: { material: T.MeshStandardMaterial; glow: number }[] = [];
const lit = (
	name: string,
	parameters: T.MeshStandardMaterialParameters,
	glow: number,
) => {
	const material = keepShared(
		new T.MeshStandardMaterial({ ...parameters, emissiveIntensity: 0 }),
	);
	material.name = name;
	glowing.push({ material, glow });
	return material;
};
const cover = lit("Lamp cover", { color: "#fff8df", emissive: "#ffdda6" }, 2);
export const lampCover = () => cover;
let night = false;
export function lightWindows(on: boolean) {
	night = on;
	for (const { material, glow } of glowing)
		material.emissiveIntensity = night ? glow : 0;
}

let glazing: T.MeshStandardMaterial | undefined;
// All panes of all buildings. pane() gives the part of the sheet for a room.
export function glass() {
	if (glazing) return glazing;
	const sheet = (offset: number) => {
		const map = canvasMap ?? blankMap;
		const half = map.clone();
		half.repeat.y = 0.5;
		half.offset.y = offset;
		return keepShared(half);
	};
	const canvasMap =
		typeof document === "undefined"
			? undefined
			: canvasTexture(roomColumns * roomWidth, 2 * roomRows * roomHeight, (c) =>
					paintRooms(c, randomSource(3391)),
				);
	const blankMap = new T.Texture();
	glazing = lit(
		"Window panes",
		{
			map: sheet(0.5),
			emissiveMap: sheet(0),
			emissive: "#ffffff",
			roughness: 0.07,
			envMapIntensity: 2.4,
		},
		0.85,
	);
	glazing.emissiveIntensity = night ? 0.85 : 0;
	return glazing;
}
const panes = new Map<string, T.PlaneGeometry>();
// A flat pane of one by one metre that shows this room.
export function pane(room: Room, mirrored = false) {
	const key = `${room}/${mirrored}`;
	let geometry = panes.get(key);
	if (!geometry) {
		const i = roomNames.indexOf(room);
		geometry = keepShared(new T.PlaneGeometry());
		const uv = geometry.getAttribute("uv");
		const inset = 1.5 / roomWidth;
		for (let k = 0; k < uv.count; k++) {
			const u = mirrored ? 1 - uv.getX(k) : uv.getX(k);
			uv.setXY(
				k,
				((i % roomColumns) + inset + u * (1 - 2 * inset)) / roomColumns,
				1 -
					(Math.floor(i / roomColumns) +
						1 -
						inset -
						uv.getY(k) * (1 - 2 * inset)) /
						roomRows,
			);
		}
		panes.set(key, geometry);
	}
	return geometry;
}
