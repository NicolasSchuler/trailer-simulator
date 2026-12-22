import type { CarType } from "./cars.ts";
import {
	corridors,
	dice,
	hamlets,
	pavement,
	point,
	roadsNear,
	type Site,
} from "./road-land.ts";
import type { Plant, SignName } from "./road-layout.ts";
import {
	schoolEnd,
	schoolStart,
	villageEnd,
	villageStart,
} from "./road-map.ts";

// The village: which plot carries which house, and what stands around it. A
// house looks at the street, so its site has the street behind the back, and
// it is as wide as it runs along the street.
export interface House extends Site {
	kind: "house" | "barn" | "shop" | "church" | "school" | "station" | "garage";
	wide: number;
	deep: number;
	floors: number;
	gable: boolean; // the gable faces the street
	pitch: number; // slope of the roof, rise per metre
	walls: string;
	tiles: string;
	trim: string; // shutters, doors and gates
	timber: boolean; // a frame of beams shows on the walls
	seed: number;
	sign?: SignName;
}
export interface Fence {
	from: Site;
	to: Site;
	kind: "pickets" | "wall" | "hedge";
}
export interface Parked extends Site {
	kind: CarType;
	color: number; // 0 to 1, picks the paint
}
// A road or a driveway that leaves the village street at a right angle.
export interface SideStreet {
	d: number;
	side: Side;
	width: number;
	from: number; // metres from the edge of the village street
	to: number;
	paved: boolean; // with stones, as a driveway
}
// A level place with a floor of its own.
export interface Yard extends Site {
	wide: number;
	deep: number;
	floor: "pavers" | "slabs" | "gravel";
}
export interface Village {
	houses: House[];
	fences: Fence[];
	streets: SideStreet[];
	yards: Yard[];
	lamps: Site[];
	parked: Parked[];
	trees: Pick<Plant, "kind" | "x" | "z" | "height">[];
	shelter: Site;
}
type Side = 1 | -1;
type Height = (x: number, z: number) => number;

const street = corridors.country;
export const crossingAt = schoolStart + 0.42 * (schoolEnd - schoolStart);
export const busStopAt = villageStart + 176;

// Move within a site: to its right and back.
export const move = (
	at: Site,
	right: number,
	back: number,
	turn = 0,
): Site => ({
	x: at.x + right * Math.cos(at.yaw) - back * Math.sin(at.yaw),
	y: at.y,
	z: at.z + right * Math.sin(at.yaw) + back * Math.cos(at.yaw),
	yaw: at.yaw + turn,
});
// Whether a point lies in a house, or closer to it than the room it needs.
export function within(house: House, at: { x: number; z: number }, room = 0) {
	const dx = at.x - house.x,
		dz = at.z - house.z;
	const c = Math.cos(house.yaw),
		s = Math.sin(house.yaw);
	return (
		Math.abs(dx * c + dz * s) < house.wide / 2 + room &&
		Math.abs(dz * c - dx * s) < house.deep / 2 + room
	);
}

const plasters = [
	"#efe5cf",
	"#f2efe6",
	"#e6d3ac",
	"#dde0da",
	"#ecd6b4",
	"#e2c4a0",
	"#d8d5c6",
	"#f0dfc4",
	"#cfd6d6",
];
const roofs = [
	"#a65b41",
	"#97503a",
	"#7f4a3c",
	"#b36a4c",
	"#5c5654",
	"#8d4b38",
];
const trims = ["#3d5a45", "#5b3a29", "#34506b", "#7a2f2a", "#4a4f52"];
const pick = <A>(items: readonly A[], luck: number) =>
	items[Math.floor(luck * items.length)];

function dwelling(at: Site, seed: number): House {
	const r = (k: number) => dice(seed, k);
	const gable = r(1) < 0.45;
	return {
		...at,
		kind: "house",
		wide: gable ? 8.2 + 1.6 * r(2) : 10.5 + 3.5 * r(2),
		deep: gable ? 10.5 + 2.5 * r(3) : 8.8 + 1.8 * r(3),
		floors: r(4) < 0.35 ? 1 : 2,
		gable,
		pitch: 0.75 + 0.35 * r(5),
		walls: pick(plasters, r(6)),
		tiles: pick(roofs, r(7)),
		trim: pick(trims, r(8)),
		timber: r(9) < 0.2,
		seed,
	};
}

const sideStreets: SideStreet[] = [
	{ side: 1, at: 128, to: 104 },
	{ side: -1, at: 288, to: 104 },
	{ side: 1, at: 500, to: 92 },
].map(({ side, at, to }) => ({
	d: villageStart + at,
	side: side as Side,
	width: 5.2,
	from: 0,
	to,
	paved: false,
}));

export class VillagePlan implements Village {
	houses: House[] = [];
	fences: Fence[] = [];
	streets = [...sideStreets];
	yards: Yard[] = [];
	lamps: Site[] = [];
	parked: Parked[] = [];
	trees: Village["trees"] = [];
	shelter: Site;
	private height: Height;

	constructor(height: Height) {
		this.height = height;
		this.shelter = this.beside(busStopAt - 3, 1, pavement + 1);
		for (const side of [-1, 1] as const) this.mainStreet(side);
		for (const side of [-1, 1] as const) this.secondRow(side);
		for (const s of sideStreets) this.alongSideStreet(s);
		this.farm();
		for (const { x, z, houses } of hamlets) this.hamlet(x, z, houses);
		// No crown may grow through a wall.
		this.trees = this.trees.filter((tree) =>
			this.houses.every((house) => !within(house, tree, 0.3 * tree.height)),
		);
		for (let d = villageStart + 12, n = 0; d < villageEnd - 4; d += 26, n++) {
			const side = n % 2 ? 1 : -1;
			const busy = this.streets.some(
				(s) => s.side === side && Math.abs(s.d - d) < s.width / 2 + 0.8,
			);
			this.lamps.push(this.beside(busy ? d + 6 : d, side, pavement - 0.3));
		}
	}

	// A site beside the street that looks at it.
	private beside(d: number, side: Side, out: number, right = 0): Site {
		const q = side > 0 ? street.right(d) + out : street.left(d) - out;
		const p = point(street, d, q);
		const at = move({ ...p, yaw: p.yaw + (side * Math.PI) / 2 }, right, 0);
		at.y = this.height(at.x, at.z);
		return at;
	}
	// Houses stand level, on the highest corner of their ground.
	private build(house: House) {
		const { wide, deep } = house;
		for (const [right, back] of [
			[-0.5, -0.5],
			[0.5, -0.5],
			[-0.5, 0.5],
			[0.5, 0.5],
		]) {
			const { x, z } = move(house, right * wide, back * deep);
			house.y = Math.max(house.y, this.height(x, z));
		}
		this.houses.push(house);
	}
	private free(at: Site, room: number) {
		const { x, z } = at;
		return (
			this.houses.every(
				(h) => Math.hypot(h.x - x, h.z - z) > room + 0.36 * (h.wide + h.deep),
			) && !roadsNear(x, z).some((road) => road.out < room + 3)
		);
	}

	private mainStreet(side: Side) {
		const blocks = [
			...sideStreets
				.filter((s) => s.side === side)
				.map((s) => [s.d - villageStart - 6, s.d - villageStart + 6]),
			...(side > 0 ? this.rightSide() : this.leftSide()),
		].sort((a, b) => a[0] - b[0]);
		const end = villageEnd - villageStart - 14;
		let d = 14;
		for (const [from, to] of [...blocks, [end, end]]) {
			// Share the free stretch evenly among plots of ordinary width.
			const n = Math.floor((from - d) / 18);
			for (let i = 0; i < n; i++)
				this.plot(side, d + ((from - d) * (i + 0.5)) / n, (from - d) / n);
			d = to;
		}
	}
	// Buildings that everybody in the village knows, with the stretch each one
	// takes up along the street.
	private rightSide() {
		const at = (d: number, out: number) =>
			this.beside(villageStart + d, 1, out);
		this.build({ ...dwelling(at(24, 11), 3), gable: true, timber: true });
		this.build({
			...dwelling(at(45, 17), 5),
			kind: "barn",
			wide: 19,
			deep: 11,
			floors: 2,
			gable: false,
			walls: "#a9705a",
			tiles: "#8a4b39",
			trim: "#5a3f2c",
		});
		this.yards.push({ ...at(41, 6.9), wide: 26, deep: 9.2, floor: "gravel" });
		this.build({
			...dwelling(at(224, 9.4), 12),
			kind: "shop",
			gable: false,
			wide: 15,
			deep: 10.5,
			floors: 2,
			timber: false,
			walls: "#ecd9b4",
			trim: "#8c3b2a",
			sign: "bakery",
		});
		this.yards.push({ ...at(224, 3.2), wide: 21, deep: 2.1, floor: "slabs" });
		const school = schoolStart - villageStart + 69;
		this.build({
			...dwelling(at(school, 24), 8),
			kind: "school",
			wide: 47,
			deep: 13,
			floors: 2,
			gable: false,
			pitch: 0.36,
			walls: "#ebe4d2",
			tiles: "#77706b",
			trim: "#c9632f",
			timber: false,
			sign: "school",
		});
		this.yards.push({
			...at(school, 9.9),
			wide: 58,
			deep: 15.2,
			floor: "pavers",
		});
		for (const [d, out] of [
			[-24, 8],
			[-12, 12],
			[14, 11],
			[25, 7],
		]) {
			const { x, z } = at(school + d, out);
			this.trees.push({ kind: "broadleaf", x, z, height: 8 + 0.1 * d });
		}
		return [
			[14, 58],
			[busStopAt - villageStart - 10, busStopAt - villageStart + 9],
			[212, 236],
			[school - 32, school + 32],
		];
	}
	private leftSide() {
		const at = (d: number, out: number, right = 0) =>
			this.beside(villageStart + d, -1, out, right);
		this.build({
			...dwelling(at(202, 23), 41),
			kind: "church",
			wide: 24,
			deep: 11,
			floors: 3,
			gable: false,
			pitch: 1.3,
			walls: "#efece2",
			tiles: "#6d4a40",
			trim: "#4b443c",
			timber: false,
		});
		this.yards.push({ ...at(202, 9.6), wide: 40, deep: 14.6, floor: "pavers" });
		for (const [d, out, height] of [
			[182, 7, 11],
			[221, 8, 12],
			[186, 30, 10],
			[224, 33, 9],
		]) {
			const { x, z } = at(d, out);
			this.trees.push({ kind: "broadleaf", x, z, height });
		}
		for (const [i, right] of [-9, -6.2, -0.6, 7.8].entries())
			this.park(at(202, 6.2, right), 1, [0.2, 0.9, 0.5, 0.75][i]);
		this.build({
			...dwelling(at(249, 11), 23),
			kind: "shop",
			gable: true,
			wide: 13,
			deep: 15,
			floors: 2,
			timber: true,
			walls: "#f1ece0",
			tiles: "#8f4c38",
			trim: "#4a2f20",
			sign: "inn",
		});
		this.yards.push({ ...at(249, 2.95), wide: 24, deep: 1.7, floor: "pavers" });
		this.build({
			...dwelling(at(549, 17), 31),
			kind: "station",
			wide: 17,
			deep: 12,
			floors: 1,
			gable: false,
			pitch: 0.45,
			walls: "#eceae4",
			tiles: "#8b4a3a",
			trim: "#b3151d",
			timber: false,
			sign: "fireStation",
		});
		this.yards.push({ ...at(549, 6.6), wide: 20, deep: 9, floor: "pavers" });
		return [
			[176, 228],
			[236, 262],
			[536, 562],
		];
	}

	// Nose in or nose out, with the rear axle at the site.
	private park(at: Site, way: Side, luck: number) {
		const spot = way > 0 ? at : move(at, 0, -2.7, Math.PI);
		this.parked.push({
			...spot,
			kind: pick(["estate", "hatch", "suv", "van", "pickup", "hatch"], luck),
			color: (luck * 7.3) % 1,
		});
	}

	// One house with its garden, a garage and what separates it from the street.
	private plot(side: Side, middle: number, room: number) {
		const seed = Math.round(middle * 7 + side * 1000);
		const r = (k: number) => dice(seed, 20 + k);
		const d = villageStart + middle;
		const house = dwelling(this.shelter, seed);
		// The plots inside a bend become narrower towards the back.
		const back = room * Math.min(1, 1 - 18 * side * street.at(d).k);
		house.wide = Math.min(house.wide, back - 6.4);
		const set = pavement + 2.8 + 3.4 * r(1); // where the front begins
		// The driveway lies between this house and one of its neighbours.
		const way = r(2) < 0.5 ? 1 : -1;
		const drive = d + way * (room / 2 - 2.1);
		Object.assign(
			house,
			this.beside(d - way * 1.9, side, set + house.deep / 2),
		);
		this.build(house);
		const end = set + 0.55 * house.deep;
		this.streets.push({
			d: drive,
			side,
			width: 3,
			from: pavement,
			to: end + 0.2,
			paved: true,
		});
		if (r(3) < 0.75)
			this.build({
				...house,
				...this.beside(drive, side, end + 3),
				kind: "garage",
				wide: 3.4,
				deep: 6,
				floors: 1,
				gable: r(4) < 0.4,
				timber: false,
			});
		if (r(5) < 0.6)
			this.park(this.beside(drive, side, end - 4.2), r(7) < 0.6 ? 1 : -1, r(8));
		this.border(side, d, room, drive, pick(borders, r(30)));
		for (let k = 0; k < 3; k++) {
			const { x, z } = this.beside(
				d - way * 2 + (r(10 + k) - 0.5) * (room - 7),
				side,
				k ? set + house.deep + 5 + 8 * r(13 + k) : pavement + 1.5,
			);
			this.trees.push({
				kind: k ? pick(["broadleaf", "birch", "broadleaf"], r(16 + k)) : "bush",
				x,
				z,
				height: k ? 5 + 4 * r(18 + k) : 1 + 0.8 * r(18),
			});
		}
	}
	private border(
		side: Side,
		d: number,
		room: number,
		drive: number,
		kind?: Fence["kind"],
	) {
		if (!kind) return;
		const out = pavement + (kind === "hedge" ? 0.45 : 0.2);
		for (const [a, b] of [
			[d - room / 2 + 0.2, drive - 1.8],
			[drive + 1.8, d + room / 2 - 0.2],
		])
			if (b - a > 2)
				this.fences.push({
					from: this.beside(a, side, out),
					to: this.beside(b, side, out),
					kind,
				});
	}

	// Houses behind the first row, seen between the others.
	private secondRow(side: Side) {
		for (let d = 40, n = 0; d < villageEnd - villageStart - 30; d += 24, n++) {
			const seed = 5000 + 10 * n + side;
			const at = this.beside(villageStart + d, side, 42 + 14 * dice(seed, 1));
			at.yaw += (Math.round(3 * dice(seed, 2)) * Math.PI) / 2;
			const crossed = sideStreets.some(
				(s) => s.side === side && Math.abs(s.d - villageStart - d) < 26,
			);
			if (!crossed && dice(seed, 3) > 0.2) this.settle(at, seed);
		}
	}
	private alongSideStreet({ d, side, to }: SideStreet) {
		for (const [i, out] of [33, 52, 71, 90].entries())
			for (const way of [-1, 1] as const) {
				if (out > to + 4) continue;
				const seed = Math.round(d) * 10 + i * 2 + way;
				const at = this.beside(d, side, out, way * (9.6 + 1.5 * dice(seed, 1)));
				at.yaw += (way * Math.PI) / 2;
				this.settle(at, seed);
			}
	}
	private settle(at: Site, seed: number) {
		if (!this.free(at, 8.4)) return;
		this.build(dwelling(at, seed));
		for (let k = 0; k < 2; k++) {
			const a = 7 * dice(seed, 40 + k),
				away = 10 + 3 * dice(seed, 42 + k);
			const { x, z } = move(at, away * Math.cos(a), away * Math.sin(a));
			if (!this.free({ ...at, x, z }, 3)) continue;
			this.trees.push({
				kind: pick(["broadleaf", "birch", "bush"], dice(seed, 44 + k)),
				x,
				z,
				height: 4 + 5 * dice(seed, 46 + k),
			});
		}
	}

	private farm() {
		const farm = this.beside(3196, -1, 46);
		this.build({ ...dwelling(farm, 71), floors: 2, timber: true });
		const barn = {
			...dwelling(farm, 72),
			kind: "barn" as const,
			gable: false,
			timber: false,
			trim: "#4c3626",
		};
		this.build({
			...barn,
			...move(farm, 23, -12, Math.PI / 2),
			wide: 26,
			deep: 13,
			floors: 2,
			walls: "#8d6a4c",
			tiles: "#7d4536",
		});
		this.build({
			...barn,
			...move(farm, -21, -15),
			wide: 21,
			deep: 11,
			floors: 1,
			walls: "#a3705a",
			tiles: "#8a4b39",
		});
		this.streets.push({
			d: 3188,
			side: -1,
			width: 3.4,
			from: 0,
			to: 44,
			paved: false,
		});
	}
	// A handful of houses among the fields, seen from far away.
	private hamlet(x: number, z: number, houses: number) {
		for (let i = 0; i < houses; i++) {
			const seed = Math.round(x + z) + 13 * i;
			const a = 2.4 * i,
				r = 13 * Math.sqrt(i + 0.6) + 3;
			const at = {
				x: x + 1.4 * r * Math.cos(a),
				z: z + r * Math.sin(a),
				y: 0,
				yaw: (Math.round(4 * dice(seed, 1)) * Math.PI) / 2 + 0.4,
			};
			at.y = this.height(at.x, at.z);
			this.settle(at, seed);
		}
	}
}
const borders = ["hedge", "pickets", "wall", "hedge", undefined] as const;
