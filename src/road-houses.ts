import type { Corner, Look, Masonry } from "./masonry.ts";
import { pane, type Room } from "./panes.ts";
import { dice, type Site } from "./road-land.ts";
import type { Signs } from "./road-signs.ts";
import { type House, move } from "./road-village-plan.ts";

// Draws the buildings of the village and the farms around it.

interface Tools {
	stone: Masonry; // walls and roofs, which also throw shadows
	trim: Masonry; // frames, sills and beams, which only count nearby
	panes: Masonry;
	signs: Signs;
}
const footing = 2.2; // how deep the walls reach, for houses on a slope
// The foot of a wall. Its back looks outwards.
interface Wall extends Site {
	wide: number;
}
const wallsOf = (at: Site, wide: number, deep: number): Wall[] => [
	{ ...move(at, 0, deep / 2), wide },
	{ ...move(at, wide / 2, 0, -Math.PI / 2), wide: deep },
	{ ...move(at, 0, -deep / 2, Math.PI), wide },
	{ ...move(at, -wide / 2, 0, Math.PI / 2), wide: deep },
];
const rectangle = (
	x: number,
	y: number,
	w: number,
	h: number,
	out: number,
): Corner[] => [
	[x - w / 2, y, out],
	[x + w / 2, y, out],
	[x + w / 2, y + h, out],
	[x - w / 2, y + h, out],
];

// A flat piece on a wall: its front and its edges. y is its lower side.
function plate(
	trim: Masonry,
	wall: Site,
	look: Look,
	x: number,
	y: number,
	w: number,
	h: number,
	out: number,
) {
	const front = rectangle(x, y, w, h, out),
		rear = rectangle(x, y, w, h, 0);
	trim.face(wall, look, front);
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		trim.face(wall, look, [rear[i], rear[j], front[j], front[i]]);
	}
}

const corners = new Map<Room, number[]>();
function room(name: Room) {
	let uv = corners.get(name);
	if (!uv) {
		const map = pane(name).getAttribute("uv");
		uv = [2, 3, 1, 0].flatMap((i) => [map.getX(i), map.getY(i)]);
		corners.set(name, uv);
	}
	return uv;
}
const upstairs: Room[] = [
	"net",
	"drapes",
	"blind",
	"shutter",
	"dark",
	"lamp",
	"closed",
	"net",
];
const downstairs: Room[] = [
	"net",
	"flowers",
	"drapes",
	"lamp",
	"flowers",
	"blind",
	"dark",
];
interface Opening {
	x: number;
	y: number;
	w: number;
	h: number;
	view: Room;
	frame?: Look;
	shutters?: Look;
	plain?: boolean; // without a sill and bars
}
function opening({ trim, panes }: Tools, wall: Site, o: Opening) {
	const { x, y, w, h, view, frame = "#ece9e1", shutters, plain } = o;
	trim.face(wall, frame, rectangle(x, y - 0.08, w + 0.16, h + 0.16, 0.05));
	panes.face(wall, "#ffffff", rectangle(x, y, w, h, 0.058), room(view));
	if (plain) return;
	trim.face(wall, frame, rectangle(x, y, 0.07, h, 0.066));
	plate(trim, wall, "concrete #cfccc2", x, y - 0.17, w + 0.34, 0.08, 0.15);
	if (shutters)
		for (const s of [-1, 1])
			plate(
				trim,
				wall,
				shutters,
				x + s * (0.76 * w + 0.1),
				y - 0.05,
				w / 2,
				h + 0.1,
				0.07,
			);
}
function door({ trim, panes }: Tools, wall: Site, x: number, colour: string) {
	const lintel = base + 2.15;
	plate(trim, wall, "#dedbd2", x, base, 1.3, 2.25, 0.05);
	trim.face(wall, `timber ${colour}`, rectangle(x, base, 1.06, 2.1, 0.06));
	panes.face(
		wall,
		"#ffffff",
		rectangle(x, base + 1, 0.55, 0.9, 0.07),
		room("door"),
	);
	trim.box(wall, "concrete #a9a69c", x, base - 0.65, 0.55, 1.7, 1.3, 1.1);
	trim.box(wall, "roof #7a5a4c", x, lintel + 0.22, 0.5, 1.8, 0.09, 1);
}

interface Shell {
	long: number; // along the ridge
	across: number;
	eaves: number;
	pitch: number;
	walls: Look;
	tiles: Look;
	trim?: Look;
	over?: number; // how far the roof reaches beyond the walls
}
// Four walls under a gabled roof whose ridge runs from left to right. Returns
// the height of the ridge.
function shell(stone: Masonry, at: Site, plan: Shell) {
	const { long, across, eaves, pitch, walls, tiles } = plan;
	const { trim = "#6a5a4a", over = 0.45 } = plan;
	const l = long / 2,
		a = across / 2,
		top = eaves + a * pitch;
	const e = a + over,
		low = eaves - over * pitch,
		end = l + 0.7 * over,
		thick = 0.17;
	for (const half of [at, move(at, 0, 0, Math.PI)]) {
		stone.face(half, walls, [
			[-l, -footing, a],
			[l, -footing, a],
			[l, eaves, a],
			[-l, eaves, a],
		]);
		stone.face(half, walls, [
			[l, -footing, a],
			[l, -footing, -a],
			[l, eaves, -a],
			[l, top, 0],
			[l, eaves, a],
		]);
		stone.face(half, tiles, [
			[-end, low + thick, e],
			[end, low + thick, e],
			[end, top + thick, 0],
			[-end, top + thick, 0],
		]);
		stone.face(half, trim, [
			[end, low, e],
			[-end, low, e],
			[-end, top, 0],
			[end, top, 0],
		]);
		stone.face(half, trim, [
			[end, low, e],
			[end, top, 0],
			[end, top + thick, 0],
			[end, low + thick, e],
		]);
		stone.face(half, trim, [
			[-end, top, 0],
			[-end, low, e],
			[-end, low + thick, e],
			[-end, top + thick, 0],
		]);
		// The gutter hides the lower edge of the tiles.
		stone.box(half, "#8d8f8c", 0, low + 0.08, e + 0.05, 2 * end, 0.13, 0.13);
	}
	return top;
}

const storey = 2.75,
	base = 0.4; // height of the ground floor
// Positions of the windows along a wall.
function axes(wide: number, step = 2.7) {
	const n = Math.max(1, Math.round((wide - 1.2) / step));
	return Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * wide);
}
const luckOf = (house: House) => (k: number) => dice(house.seed, 60 + k);

function dwelling(tools: Tools, house: House, near: boolean) {
	const { stone, trim } = tools;
	const { gable, wide, deep, floors, pitch, timber } = house;
	const r = luckOf(house);
	const ridge = gable ? move(house, 0, 0, Math.PI / 2) : house;
	const plan = {
		long: gable ? deep : wide,
		across: gable ? wide : deep,
		eaves: base + storey * floors + 0.25,
		pitch,
		walls: `plaster ${house.walls}`,
		tiles: `roof ${house.tiles}`,
		trim: r(1) < 0.5 ? "#e4e0d6" : "#6b5846",
	};
	const top = shell(stone, ridge, plan);
	const attic = top - plan.eaves;
	const frame = timber || r(2) < 0.7 ? "#efece4" : "#5a4a3c";
	const walls = wallsOf(house, wide, deep);
	for (const [side, wall] of walls.entries()) {
		facade(tools, house, wall, side, frame, near);
		// The rooms below the roof look out of the gables.
		if (attic < 2.2 || side % 2 === (gable ? 1 : 0)) continue;
		opening(tools, wall, {
			x: 0,
			y: plan.eaves + 0.55,
			w: 0.95,
			h: 1.1,
			view: pick(upstairs, r(50 + side)),
			frame,
			plain: !near,
		});
		if (timber && near) gableBeams(trim, wall, plan, top);
	}
	const chimney = (r(60) - 0.5) * 0.5 * plan.long;
	stone.box(ridge, "brick #a06a55", chimney, top, 0.75, 0.62, 2.3, 0.62);
	trim.box(ridge, "#5d5a56", chimney, top + 1.18, 0.75, 0.74, 0.09, 0.74);
	if (!near) return;
	if (!gable && attic > 2.6 && r(61) < 0.5)
		for (const x of plan.long > 11.5 ? [-2.4, 2.4] : [0])
			dormer(tools, ridge, plan, x, frame);
	else if (r(62) < 0.35) solarPanels(stone, ridge, plan, r(63) < 0.5);
}
const pick = (list: readonly Room[], luck: number) =>
	list[Math.floor(luck * list.length)];

// Windows, the front door and beams of one wall.
function facade(
	tools: Tools,
	house: House,
	wall: Wall,
	side: number,
	frame: Look,
	near: boolean,
) {
	const { floors, timber, trim: colour, kind } = house;
	const r = luckOf(house);
	const shutters =
		!timber && side % 2 === 0 && r(3) < 0.5 ? `timber ${colour}` : undefined;
	tools.stone.face(
		wall,
		"concrete #a7a298",
		rectangle(0, -footing, wall.wide + 0.08, footing + base, 0.04),
	);
	const places = axes(wall.wide);
	const way = side === 0 ? Math.floor(r(4) * places.length) : -1;
	for (let floor = 0; floor < floors; floor++) {
		if (!floor && !side && kind === "shop") continue;
		for (const [i, x] of places.entries())
			if (!floor && i === way) door(tools, wall, x, colour);
			else if (r(10 * side + 3 * floor + i + 9) > 0.12)
				opening(tools, wall, {
					x,
					y: base + 0.95 + storey * floor,
					w: 1.12,
					h: 1.25,
					view: pick(
						floor ? upstairs : downstairs,
						r(i + 7 * floor + 31 * side),
					),
					frame,
					shutters,
					plain: !near,
				});
	}
	if (timber && near) beams(tools.trim, wall, floors, places);
}

const oak = "timber #54402f";
// Posts between the windows, rails above and below, and slanted braces.
function beams(trim: Masonry, wall: Wall, floors: number, places: number[]) {
	const half = wall.wide / 2,
		step = wall.wide / places.length;
	const strip = (x: number, y: number, w: number, h: number) =>
		trim.face(wall, oak, rectangle(x, y, w, h, 0.03));
	for (let floor = 0; floor < floors; floor++) {
		const y = base + storey * floor;
		strip(0, y, wall.wide, 0.2);
		strip(0, y + storey - 0.02, wall.wide, 0.18);
		for (let i = 0; i <= places.length; i++) {
			const x = i * step - half;
			strip(Math.max(-half + 0.1, Math.min(half - 0.1, x)), y, 0.18, storey);
		}
		for (const s of [-1, 1]) {
			const x = s * (half - 0.2),
				lean = -s * Math.min(0.55, step / 2 - 0.75);
			const p = [x, x + 0.17, x + lean + 0.17, x + lean];
			trim.face(wall, oak, [
				[p[0], y + 0.2, 0.028],
				[p[1], y + 0.2, 0.028],
				[p[2], y + storey, 0.028],
				[p[3], y + storey, 0.028],
			]);
		}
	}
}
function gableBeams(
	trim: Masonry,
	wall: Wall,
	{ across, eaves, pitch }: Shell,
	top: number,
) {
	const strip = (x: number, y: number, w: number, h: number) =>
		trim.face(wall, oak, rectangle(x, y, w, h, 0.03));
	const middle = eaves + 0.42 * (top - eaves);
	strip(
		0,
		middle + 0.75,
		across - (2 * (middle + 0.75 - eaves)) / pitch - 0.3,
		0.17,
	);
	for (const x of [-0.72, 0.72, -2, 2]) {
		const high = top - Math.abs(x) * pitch - eaves - 0.25;
		if (high > 0.4) strip(x, eaves + 0.1, 0.17, high);
	}
}

// A window that looks out of the roof below a flat slope of its own.
function dormer(
	tools: Tools,
	at: Site,
	{ across, eaves, pitch, walls, tiles }: Shell,
	x: number,
	frame: Look,
) {
	const { stone } = tools;
	const wide = 1.7,
		front = across / 2 - 0.65;
	const low = eaves + 0.65 * pitch,
		high = low + 1.5;
	const back = front - (high - low) / (pitch - 0.25),
		meet = high + (front - back) * 0.25;
	stone.face(at, walls, rectangle(x, low - 0.1, wide, high - low + 0.1, front));
	for (const s of [-1, 1]) {
		const side: Corner[] = [
			[x + (s * wide) / 2, low - 0.1, front],
			[x + (s * wide) / 2, meet, back],
			[x + (s * wide) / 2, high, front],
		];
		stone.face(at, walls, s > 0 ? side : side.reverse());
	}
	const w = wide / 2 + 0.2;
	stone.face(at, tiles, [
		[x - w, high + 0.02, front + 0.28],
		[x + w, high + 0.02, front + 0.28],
		[x + w, meet + 0.1, back],
		[x - w, meet + 0.1, back],
	]);
	stone.face(
		at,
		"#7a6a58",
		rectangle(x, high - 0.08, 2 * w, 0.12, front + 0.28),
	);
	opening(tools, move(at, 0, front), {
		x,
		y: low + 0.35,
		w: 1.1,
		h: 0.95,
		view: "net",
		frame,
		plain: true,
	});
}
function solarPanels(
	stone: Masonry,
	at: Site,
	{ long, across, eaves, pitch }: Shell,
	front: boolean,
) {
	const slope = front ? at : move(at, 0, 0, Math.PI);
	const a = across / 2;
	const y = (z: number) => eaves + (a - z) * pitch + 0.26;
	const n = Math.floor((long - 2.2) / 1.1);
	for (const [z0, z1] of [
		[a - 0.6, a - 1.95],
		[a - 2.02, a - 3.37],
	])
		for (let i = 0; i < n; i++) {
			const x = (i - (n - 1) / 2) * 1.1;
			stone.face(slope, "#18233a", [
				[x - 0.52, y(z0), z0],
				[x + 0.52, y(z0), z0],
				[x + 0.52, y(z1), z1],
				[x - 0.52, y(z1), z1],
			]);
		}
}

function barn(tools: Tools, house: House) {
	const { stone, trim } = tools;
	const { wide, deep, floors, walls, tiles, pitch } = house;
	const eaves = floors > 1 ? 5.4 : 3.8;
	shell(stone, house, {
		long: wide,
		across: deep,
		eaves,
		pitch,
		walls: `${wide > 24 ? "timber" : "brick"} ${walls}`,
		tiles: `roof ${tiles}`,
		trim: "#5c4a3a",
	});
	const [front, right, , left] = wallsOf(house, wide, deep);
	const gate = `timber ${house.trim}`;
	for (const x of wide > 24 ? [-7, 4] : [-wide * 0.2]) {
		const h = Math.min(4, eaves - 0.5);
		plate(trim, front, gate, x, -0.1, 4, h, 0.08);
		for (const s of [-0.96, 0.96])
			trim.face(front, "#3a2c21", rectangle(x + s, 0.1, 0.06, h - 0.3, 0.09));
	}
	for (const x of axes(wide, 4))
		opening(tools, front, {
			x: x + 1.4,
			y: eaves - 1.15,
			w: 0.9,
			h: 0.6,
			view: "dark",
			frame: "#cfc8b8",
			plain: true,
		});
	for (const wall of [left, right])
		plate(trim, wall, gate, 0, eaves - 0.6, 1.6, 1.8, 0.07);
}

function garage({ stone, trim }: Tools, house: House) {
	const { wide, deep, gable, walls, tiles } = house;
	const plaster = `plaster ${walls}`;
	if (gable)
		shell(stone, move(house, 0, 0, Math.PI / 2), {
			long: deep,
			across: wide,
			eaves: 2.6,
			pitch: 0.6,
			walls: plaster,
			tiles: `roof ${tiles}`,
			over: 0.25,
		});
	else {
		stone.box(house, plaster, 0, 0.7, 0, wide, 3.8, deep);
		stone.box(house, "#77736c", 0, 2.66, 0.05, wide + 0.24, 0.2, deep + 0.3);
	}
	const [front] = wallsOf(house, wide, deep);
	plate(trim, front, "siding #d3d4cf", 0, -0.2, 2.6, 2.4, 0.03);
}

function shop(tools: Tools, house: House) {
	const { stone, panes, signs } = tools;
	const { wide, deep, sign = "bakery", trim } = house;
	dwelling(tools, { ...house, floors: 2 }, true);
	const [front] = wallsOf(house, wide, deep);
	// A shop front covers the windows of the ground floor.
	const w = wide - 1.6;
	plate(stone, front, `timber ${trim}`, 0, 0.1, w, 3.4, 0.2);
	const out = move(front, 0, 0.15);
	const n = Math.round(w / 2.6);
	for (let i = 0; i < n; i++) {
		const x = ((i + 0.5) / n - 0.5) * (w - 0.5);
		const entrance = i === Math.floor(n / 2);
		const wideness = (w - 0.5) / n - (entrance ? 1.1 : 0.3);
		panes.face(
			out,
			"#ffffff",
			rectangle(
				x,
				entrance ? 0.3 : 0.75,
				wideness,
				entrance ? 2.1 : 1.65,
				0.058,
			),
			room(entrance ? "door" : sign === "inn" ? "flowers" : "shop"),
		);
	}
	signs.hang(move(front, 0, 0.22), sign, 0, 3.12, 0.03);
	if (sign !== "bakery") return;
	// A striped awning.
	const stripes = Math.round(w / 0.45);
	for (let i = 0; i < stripes; i++) {
		const x0 = (i / stripes - 0.5) * w,
			x1 = ((i + 1) / stripes - 0.5) * w;
		const look = i % 2 ? "#efe9dc" : "#a63a2c";
		const y = 2.76;
		stone.face(out, look, [
			[x0, y - 0.5, 1.35],
			[x1, y - 0.5, 1.35],
			[x1, y, 0.06],
			[x0, y, 0.06],
		]);
		stone.face(out, look, [
			[x1, y - 0.5, 1.35],
			[x0, y - 0.5, 1.35],
			[x0, y, 0.06],
			[x1, y, 0.06],
		]);
		stone.face(
			out,
			look,
			rectangle((x0 + x1) / 2, y - 0.66, x1 - x0, 0.16, 1.35),
		);
	}
}

function church(tools: Tools, house: House) {
	const { stone, panes } = tools;
	const { wide, deep, walls, tiles, pitch, trim } = house;
	const plaster = `plaster ${walls}`,
		edge = "concrete #c2b291",
		slate = `roof ${tiles}`;
	const eaves = 7.2;
	shell(stone, house, {
		long: wide,
		across: deep,
		eaves,
		pitch,
		walls: plaster,
		tiles: slate,
		trim: "#6d6455",
		over: 0.35,
	});
	const lancet = (wall: Site, x: number, y: number, w: number, h: number) => {
		plate(stone, wall, edge, x, y - 0.15, w + 0.4, h + 0.3, 0.06);
		const arch = Array.from({ length: 7 }, (_, i): Corner => {
			const a = (Math.PI * i) / 6;
			return [
				x + (w / 2 + 0.2) * Math.cos(a),
				y + h + 0.15 + (w / 2 + 0.2) * 1.15 * Math.sin(a),
				0.06,
			];
		});
		stone.face(wall, edge, arch);
		panes.face(
			wall,
			"#ffffff",
			rectangle(x, y, w, h + w * 0.4, 0.075),
			room("dark"),
		);
		stone.face(wall, "#3a3f42", rectangle(x, y, 0.06, h + w * 0.4, 0.085));
	};
	const [front, right, rear] = wallsOf(house, wide, deep);
	for (const wall of [front, rear]) {
		stone.face(wall, "concrete #a59d8c", rectangle(0, -1.4, wide, 2.2, 0.05));
		for (const x of axes(wide, 4.4)) lancet(wall, x, 2.4, 1.15, 2.9);
	}
	lancet(right, 0, 3, 1.5, 4);
	// The tower stands at the left end, with louvres, a clock and a spire.
	const size = 5.8,
		high = 18.5;
	const tower = move(house, -wide / 2 - size / 2 + 0.6, 0);
	stone.box(tower, plaster, 0, high / 2 - 0.7, 0, size, high + 1.4, size);
	for (const wall of wallsOf(tower, size, size)) {
		stone.face(wall, "concrete #a59d8c", rectangle(0, -1.4, size, 2.3, 0.05));
		for (const y of [6.2, 12.4, high - 0.35])
			plate(stone, wall, edge, 0, y, size + 0.3, 0.32, 0.15);
		for (const x of [-1.1, 1.1])
			plate(stone, wall, `timber ${trim}`, x, 15.2, 1.1, 2.4, 0.05);
		const round = (radius: number, look: Look, out: number) =>
			stone.face(
				wall,
				look,
				Array.from({ length: 20 }, (_, i): Corner => {
					const a = (Math.PI * i) / 10;
					return [radius * Math.cos(a), 13.9 + radius * Math.sin(a), out];
				}),
			);
		round(1.02, "#8b7440", 0.08);
		round(0.9, "#e9e7dc", 0.1);
		for (const [a, long, w] of [
			[0.9, 0.5, 0.1],
			[-0.6, 0.76, 0.07],
		]) {
			const dx = Math.sin(a),
				dy = Math.cos(a);
			stone.face(wall, "#20221f", [
				[-w * dy, 13.9 + w * dx, 0.12],
				[w * dy, 13.9 - w * dx, 0.12],
				[w * dy * 0.4 + long * dx, 13.9 - w * dx * 0.4 + long * dy, 0.12],
				[-w * dy * 0.4 + long * dx, 13.9 + w * dx * 0.4 + long * dy, 0.12],
			]);
		}
		const e = size / 2 + 0.35;
		stone.face(wall, slate, [
			[-e, high, 0.35],
			[e, high, 0.35],
			[0, high + 12.5, -size / 2],
		]);
	}
	stone.pole(tower, "#8b7440", 0, 0, high + 12, high + 14.2, 0.06);
	stone.box(tower, "#8b7440", 0, high + 13.5, 0, 0.9, 0.12, 0.1);
	const [porch] = wallsOf(tower, size, size);
	plate(stone, porch, edge, 0, 0, 2.5, 3.5, 0.1);
	stone.face(porch, `timber ${trim}`, rectangle(0, 0.1, 1.9, 3, 0.12));
	stone.face(porch, "#241d17", rectangle(0, 0.1, 0.05, 3, 0.13));
	stone.box(porch, "concrete #a9a69c", 0, -0.5, 0.8, 3.4, 1.2, 1.6);
}

function school(tools: Tools, house: House) {
	const { stone, signs } = tools;
	const { wide, deep, walls, tiles, pitch, trim, sign = "school" } = house;
	const high = 3.5,
		base = 0.45;
	shell(stone, house, {
		long: wide,
		across: deep,
		eaves: base + 2 * high,
		pitch,
		walls: `plaster ${walls}`,
		tiles: `roof ${tiles}`,
		over: 0.7,
	});
	for (const [side, wall] of wallsOf(house, wide, deep).entries()) {
		stone.face(
			wall,
			"brick #a3725c",
			rectangle(0, -1.4, wall.wide + 0.08, 1.4 + base + 0.8, 0.05),
		);
		for (let floor = 0; floor < 2; floor++)
			for (const [i, x] of axes(wall.wide, 3.6).entries()) {
				if (!side && !floor && Math.abs(x) < 2.5) continue;
				const views: Room[] = ["tall", "blind", "net", "tall", "drapes"];
				opening(tools, wall, {
					x,
					y: base + 0.95 + high * floor,
					w: 2.5,
					h: 1.8,
					view: views[(3 * i + 2 * floor + side) % 5],
					frame: i % 4 === 1 ? trim : "#e9e7df",
				});
			}
	}
	const [front] = wallsOf(house, wide, deep);
	stone.box(front, `plaster ${trim}`, 0, 1.6, 0.7, 6.4, 4.4, 1.4);
	const porch = move(front, 0, 1.4);
	for (const x of [-0.95, 0.95])
		tools.panes.face(
			porch,
			"#ffffff",
			rectangle(x, 0.25, 1.7, 2.5, 0.02),
			room("door"),
		);
	stone.box(porch, "#5b5f61", 0, 3.05, 1, 7.4, 0.2, 2.8);
	for (const x of [-3.3, 3.3])
		stone.pole(porch, "#7c8082", x, 2.1, -1, 3, 0.07);
	signs.hang(porch, sign, 0, 3.45, 0.04);
	stone.box(porch, "concrete #a9a69c", 0, -0.35, 1.2, 7.4, 0.9, 2.6);
}

function fireStation(tools: Tools, house: House) {
	const { stone, signs } = tools;
	const { wide, deep, walls, tiles, pitch, trim, sign = "fireStation" } = house;
	shell(stone, house, {
		long: wide,
		across: deep,
		eaves: 4.6,
		pitch,
		walls: `plaster ${walls}`,
		tiles: `roof ${tiles}`,
	});
	const [front, right, , left] = wallsOf(house, wide, deep);
	for (const x of [-5.2, 0, 5.2]) {
		plate(stone, front, "#dfe0dc", x, -0.1, 4, 3.75, 0.05);
		stone.face(front, `siding ${trim}`, rectangle(x, 0, 3.6, 3.5, 0.07));
		tools.panes.face(
			front,
			"#ffffff",
			rectangle(x, 1.7, 3, 0.55, 0.08),
			room("dark"),
		);
	}
	signs.hang(front, sign, 0, 4.12, 0.05);
	for (const wall of [left, right])
		for (const x of axes(deep, 3.4))
			opening(tools, wall, { x, y: 1.4, w: 1.3, h: 1.2, view: "blind" });
	const tower = move(house, -wide / 2 + 1.7, -deep / 2 + 1.7);
	stone.box(tower, `plaster ${walls}`, 0, 4.4, 0, 3, 11.6, 3);
	stone.box(tower, "#77736c", 0, 10.3, 0, 3.4, 0.3, 3.4);
}

// Houses that nobody comes close to lose their sills, bars and beams.
export function drawHouse(tools: Tools, house: House, near: boolean) {
	if (house.kind === "barn") barn(tools, house);
	else if (house.kind === "garage") garage(tools, house);
	else if (house.kind === "shop") shop(tools, house);
	else if (house.kind === "church") church(tools, house);
	else if (house.kind === "school") school(tools, house);
	else if (house.kind === "station") fireStation(tools, house);
	else dwelling(tools, house, near);
}
