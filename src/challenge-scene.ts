import * as T from "three";
import { bake } from "./bake.ts";
import { Boards } from "./boards.ts";
import { bayEnd, type Challenge, entrance, streetX } from "./challenge.ts";
import { gable, house } from "./houses.ts";
import {
	asphalt,
	brick,
	concrete,
	grass,
	marking,
	paving,
	plaster,
	roofTiles,
	timber,
} from "./materials.ts";
import { lampCover } from "./panes.ts";
import { Garden, kerbs, lamp, mown, turf } from "./scenery.ts";
import { shade } from "./shade.ts";
import {
	box,
	cylinder,
	group,
	mesh,
	randomSource,
	retireModel,
	rod,
	slab,
	vec,
} from "./shapes.ts";
import { parkingModel } from "./vehicles.ts";

const charcoal = "#33393c",
	chalk = "#e9e5d8",
	steel = "#858d90",
	mint = "#6fe6b8";

// Keep the map, the visible kerb and the collision surfaces on the same
// vertices.
function surface(parent: T.Group, c: Challenge) {
	const h = c.plan.width / 2;
	const farm = c.plan.site === "farm";
	const outline = c.edges.map((p) => new T.Vector2(p.x - streetX, -p.z));
	const lay = (shape: T.Shape, material: T.Material, y: number) => {
		const m = mesh(parent, new T.ShapeGeometry(shape), material, streetX, y, 0);
		m.rotation.x = -Math.PI / 2;
		m.castShadow = false;
	};
	const far = 78;
	const land = new T.Shape([
		new T.Vector2(-far, -far),
		new T.Vector2(far, -far),
		new T.Vector2(far, far),
		new T.Vector2(-far, far),
	]);
	land.holes.push(new T.Path(outline));
	lay(land, farm ? grass("meadow") : mown(), turf);
	lay(new T.Shape(outline), asphalt({ lane: h, worn: farm ? 1 : 0.7 }), 0.003);
	kerbs(parent, c.edges, c.side < 0);
	const slabs = paving("slabs"),
		paint = marking(chalk);
	for (const s of [-1, 1]) {
		const walk = c.worldX(s * (h + 1.07));
		// The driveway interrupts the pavement on its side.
		for (const end of s < 0 ? [-1, 1] : [0])
			box(
				parent,
				slabs,
				walk,
				0.049,
				end * 19,
				1.8,
				0.103,
				end ? 18 : 56,
			).castShadow = false;
		const line = c.worldX(s * (h - 0.42));
		for (const end of s < 0 ? [-1, 1] : [0])
			slab(parent, paint, line, 0.007, end * 18, 0.1, end ? 20 : 56);
	}
	for (const z of [-25, -19, -13, 13, 19, 25])
		slab(parent, paint, streetX, 0.007, z, 0.12, 2.6);
	// A strip drain marks the entrance to the private driveway.
	const drain = group(parent, c.worldX(-11.82), 0, 0);
	slab(drain, charcoal, 0, 0.008, 0, 0.23, 2 * h);
	for (let i = -39; i <= 39; i++)
		slab(drain, steel, 0, 0.012, (i * h) / 40, 0.2, 0.034);
	// The place where the trailer axle has to stop.
	const { x, width, length } = c.zone;
	for (const sign of [-1, 1]) {
		const line = (dx: number, dz: number, w: number, l: number) => {
			box(parent, mint, x + width / 2 + dx, 0.012, dz, w, 0.008, l).castShadow =
				false;
		};
		line((sign * width) / 2, 0, 0.075, c.mouth * 2);
		line(0, (sign * length) / 2, width, 0.075);
	}
	if (c.plan.site === "parking")
		for (const sign of [-1, 1])
			for (const z of [1.62, Math.min(h - 0.07, 4.2)])
				slab(parent, paint, c.worldX(-19.7), 0.007, sign * z, 6.6, 0.1);
}

function endFence(
	parent: T.Group,
	c: Challenge,
	garage: boolean,
	farm: boolean,
) {
	const fence = group(parent, c.worldX(bayEnd - 0.1), 0, 0);
	const h = c.plan.width / 2;
	const height = garage ? 3.9 : farm ? 1.45 : 1.75;
	box(
		fence,
		garage ? plaster("#cfcbbf") : timber(farm ? "#5e4735" : "#735a49"),
		0,
		height / 2,
		0,
		0.2,
		height,
		2 * h,
	);
	box(fence, charcoal, 0, height, 0, 0.23, 0.08, 2 * h + 0.08);
	shade(fence, 0, 0, 0.2, 2 * h, { y: 0.006, spread: 0.5 });
	const boards = [timber("#9a7857"), timber("#876748")];
	if (!garage)
		for (let i = -25; i <= 25; i++)
			box(
				fence,
				boards[i % 4 ? 0 : 1],
				c.side * 0.086,
				height / 2,
				(i * h) / 26,
				0.024,
				height - 0.07,
				h / 29,
			);
	// High-contrast vertical reference centred on the stop mark.
	for (const s of [-1, 1]) {
		const post = group(fence, c.side * 0.096, 0, s * 1.35);
		box(post, charcoal, 0, 0.8, 0, 0.025, 1.4, 0.15);
		for (let i = 0; i < 5; i++)
			box(
				post,
				"#ffe09b",
				c.side * 0.014,
				0.22 + 0.277 * i,
				0,
				0.009,
				0.12,
				0.15,
			);
	}
}

function sideWalls(parent: T.Group, c: Challenge, roof: T.Group) {
	const garage = c.plan.site === "garage",
		farm = c.plan.site === "farm";
	const length = entrance - bayEnd;
	const h = c.plan.width / 2;
	const postHeight = garage ? 3.88 : farm ? 1.8 : 1.57;
	const material = garage
		? plaster("#cbc4b4")
		: farm
			? timber("#6d4a31")
			: brick("#a5705b");
	const wood = timber("#8a6141");
	const midpoint = c.worldX((entrance + bayEnd) * 0.5);
	for (const sign of [-1, 1]) {
		const v = sign * (c.mouth + 0.12);
		const wall = group(parent, midpoint, 0, v);
		shade(wall, 0, 0, length, 0.24, { y: 0.006, spread: 0.45 });
		if (garage) {
			box(wall, material, 0, 1.92, 0, length, 3.84, 0.24);
			for (let j = 0; j < 8; j++) {
				box(
					wall,
					concrete("#bdb9ad"),
					j * 1.42 - 4.92,
					1.08,
					-sign * 0.12,
					1.4,
					1.92,
					0.025,
				);
				box(
					wall,
					"#a9b7b9",
					j * 1.42 - 4.92,
					2.69,
					-sign * 0.12,
					1.37,
					0.65,
					0.025,
				);
			}
			box(wall, charcoal, 0, 0.14, -sign * 0.125, length, 0.27, 0.03);
		} else {
			const n = farm ? 7 : 10;
			for (let j = 0; j <= n; j++) {
				box(
					wall,
					material,
					(length - 0.22) * (j / n - 0.5),
					postHeight * 0.45,
					0,
					0.17,
					postHeight * 0.9,
					0.2,
				);
			}
			if (!farm) {
				for (let i = 0; i < 68; i++)
					box(
						wall,
						timber(i % 3 ? "#8f7459" : "#7f664e"),
						length * ((i + 0.5) / 68 - 0.5),
						0.69,
						0,
						0.143,
						1.32,
						0.08,
					);
				box(wall, charcoal, 0, 1.34, 0, length, 0.064, 0.148);
			}
			for (const y of [0.37, 0.86, 1.27])
				box(
					wall,
					farm ? wood : timber("#65503c"),
					0,
					y,
					0.07,
					length,
					0.12,
					0.067,
				);
		}
		const pier = group(
			parent,
			c.worldX(entrance - 0.16),
			0,
			sign * (c.mouth + 0.16),
		);
		box(pier, material, 0, postHeight / 2, 0, 0.32, postHeight, 0.32);
		if (!farm && !garage) {
			box(pier, charcoal, 0, postHeight, 0, 0.36, 0.076, 0.36);
			box(pier, lampCover(), 0, postHeight + 0.106, 0, 0.18, 0.17, 0.18);
			box(pier, charcoal, 0, postHeight + 0.208, 0, 0.241, 0.044, 0.241);
		} else {
			const marker = group(pier, 0.16, 0, 0);
			box(marker, charcoal, 0, 0.96, 0, 0.02, 1.27, 0.25);
			for (let i = 0; i < 4; i++) {
				box(
					marker,
					"#ffc24c",
					0.013,
					0.48 + i * 0.305,
					0,
					0.015,
					0.154,
					0.25,
				).rotation.x = 0.29 * sign;
			}
		}
		const lip = group(
			parent,
			c.worldX(entrance - 0.17),
			0,
			(sign * (c.mouth + h + 0.32)) / 2,
		);
		const width = h - c.mouth - 0.32;
		if (garage) box(lip, material, 0, 1.93, 0, 0.28, 3.86, width);
		else {
			for (const y of [0.39, 0.87, 1.28])
				box(lip, wood, 0, y, 0, 0.16, 0.135, width);
			box(lip, material, 0, 0.78, sign * (width / 2 - 0.075), 0.17, 1.56, 0.15);
		}
	}
	if (garage) {
		box(roof, charcoal, midpoint, 3.97, 0, length + 0.65, 0.32, 2 * h + 0.4);
		box(roof, "#b2bcc2", midpoint, 4.14, 0, length + 0.71, 0.055, 2 * h + 0.48);
		box(
			roof,
			"#acb8bb",
			c.worldX(entrance - 0.125),
			3.7,
			0,
			0.27,
			0.44,
			2 * c.mouth,
		);
		for (const u of [-15, -18.5, -22]) {
			box(roof, lampCover(), c.worldX(u), 3.788, 0, 0.14, 0.05, 2.25);
		}
	}
}

function streetEnd(parent: T.Group, h: number, side: number) {
	const barrier = group(parent, streetX, 0, side * 27.98);
	for (const dx of [-h + 0.19, 0, h - 0.19])
		cylinder(barrier, steel, dx, 0.54, 0, 0.05, 1.08, 10);
	for (const y of [0.41, 1.01]) {
		box(barrier, chalk, 0, y, 0, 2 * h, 0.18, 0.05);
		for (let i = -5; i <= 5; i++)
			box(
				barrier,
				"#c23a2c",
				(i * h) / 5.6,
				y,
				-side * 0.03,
				h / 12,
				0.18,
				0.012,
			).castShadow = false;
	}
}

function farmyard(parent: T.Group, c: Challenge) {
	const rand = randomSource(6512);
	const boards = timber("#8a4b3c"),
		beam = timber("#b09d7a");
	const shed = group(parent, c.worldX(-32), 0, 2);
	shed.rotation.y = c.side < 0 ? Math.PI : 0;
	box(shed, boards, 0, 2.7, 0, 12, 5.4, 21);
	box(shed, concrete("#a7a397"), 0, 0.3, 0, 12.1, 0.6, 21.1);
	gable(shed, boards, [0, 5.4, 0], [21, 2.4, 12]).rotation.y = Math.PI / 2;
	shade(shed, 0, 0, 12, 21, { y: turf + 0.01, spread: 1.4 });
	for (const sign of [-1, 1])
		box(
			shed,
			roofTiles("#8a5a46"),
			sign * 3.3,
			6.62,
			0,
			7.2,
			0.18,
			22,
		).rotation.z = -sign * 0.38;
	for (let i = -4; i <= 4; i++)
		box(shed, beam, 6.01, 2.6, i * 2.35, 0.2, 5.2, 0.19);
	for (const z of [-8, -1, 6]) {
		box(shed, timber("#3f3a34"), 6.03, 2.12, z, 0.215, 4.24, 4.3);
		for (const s of [-1, 1])
			rod(
				shed,
				beam,
				vec(6.181, 0.19, z + 2 * s),
				vec(6.181, 4.1, z - 2 * s),
				0.053,
			);
	}
	for (let i = 0; i < 18; i++) {
		const x = c.worldX(12 + rand() * 16),
			z = rand() * 48 - 24;
		const bale = cylinder(parent, "#b49a5c", x, 0.82, z, 0.82, 1.28, 20);
		bale.rotation.set(0, rand() * 3, Math.PI / 2, "YXZ");
		shade(parent, x, z, 1, 1, { y: turf + 0.01, spread: 0.7, strength: 0.6 });
	}
}

// Signs of their own tell the grounds apart, even at night.
function nameBoard(parent: T.Group, c: Challenge) {
	const text = {
		driveway: "GARTENWEG",
		farm: "OBSTHOF",
		parking: "PARKHOF",
		garage: "TOR  04",
		blind: "EINFAHRT",
	}[c.plan.site];
	const sign = group(parent, c.worldX(-13.1), 0, -c.plan.width / 2 - 1);
	sign.rotation.y = (c.side * Math.PI) / 2;
	cylinder(sign, steel, 0, 1.09, 0, 0.045, 2.18);
	box(sign, "#7d8587", 0, 2.18, 0.02, 1.76, 0.51, 0.03);
	new Boards().label(sign, [0, 2.18, 0.047], [1.74, 0.49], text, "#204456", {
		pixels: 128,
		border: 6,
	});
}

function roadside(parent: T.Group, c: Challenge) {
	const h = c.plan.width / 2;
	const farm = c.plan.site === "farm";
	const rand = randomSource(65);
	const garden = new Garden(parent, 911);
	const facing = (-c.side * Math.PI) / 2;
	for (const z of [-21, -7, 7, 21]) {
		lamp(parent, c.worldX(h + 0.98), z, -c.side);
		garden.tree(c.worldX(h + 3.45), z + 3, 7 + 2 * rand());
		if (!farm) house(parent, c.worldX(h + 11), z, facing);
	}
	lamp(parent, c.worldX(-h - 1), -24, c.side);
	lamp(parent, c.worldX(-13.8), h + 1, c.side);
	for (const side of [-1, 1]) {
		if (!farm) {
			// Leave room for the default walk-around camera on the approach.
			house(parent, c.worldX(-21), side * 18, side < 0 ? 0 : Math.PI);
			for (const u of [-18, -5, 9, 22])
				house(parent, c.worldX(u), side * 42, side < 0 ? 0 : Math.PI);
		}
		const hedge = (
			u0: number,
			z0: number,
			u1: number,
			z1: number,
			height: number,
		) => garden.hedge(c.worldX(u0), side * z0, c.worldX(u1), side * z1, height);
		hedge(-25, 30.4, 25, 30.4, 1.9);
		hedge(-12.2, 10.6, -12.2, 26, 1.2);
		hedge(h + 2.5, 0.4, h + 2.5, 24, 1.25);
		// Uncut grass along the fence and behind the kerbs.
		garden.rough(c.worldX(-18.6), side * (h + 0.5), 11, 0.7, 7, 0.16);
		garden.rough(c.worldX(-10.5), side * (h + 2.8), 5, 3, 3, 0.13);
		garden.rough(c.worldX(-h - 2.4), side * 18, 0.7, 18, 8, 0.15);
		garden.rough(c.worldX(h + 2.1), side * 14, 0.4, 27, 7, 0.15);
		streetEnd(parent, h, side);
		for (let j = 0; j < 14; j++) {
			garden.tree(
				c.worldX(j * 4 - 30),
				side * (32.5 + rand() * 2.1),
				8 + rand() * 5,
			);
			garden.tree(c.worldX(31 + rand() * 3), side * j * 4.4, 10 + rand() * 4);
		}
		for (const u of [-25, -19, -13])
			garden.tree(c.worldX(u), side * (h + 4 + rand()), 5 + rand() * 4);
		for (let i = 0; i < 5; i++)
			garden.bush(
				c.worldX(-13.5 - i * 2.4),
				side * (h + 1.9 + rand()),
				0.7 + rand() * 0.8,
			);
	}
	if (farm) farmyard(parent, c);
	else
		for (const z of [-13, 0, 13])
			house(parent, c.worldX(-34), z, (Math.PI * c.side) / 2);
	nameBoard(parent, c);
	garden.grow(parent);
}

function parked(parent: T.Group, c: Challenge) {
	const model = parkingModel();
	for (const [i, p] of c.cars.entries()) {
		const copy = model.parked.clone();
		const paint = model.paint.clone();
		paint.color.set(i ? "#812024" : "#354b62");
		copy.traverse((o) => {
			if (o instanceof T.Mesh && o.material === model.paint) o.material = paint;
		});
		copy.position.set(p.x, 0, p.z);
		copy.rotation.y = -p.yaw;
		parent.add(copy);
	}
}

export class ChallengeScene {
	buildings?: T.Group;
	private scene: T.Scene;
	private root?: T.Group;
	private roof?: T.Group;
	private layout = "";
	constructor(scene: T.Scene) {
		this.scene = scene;
	}
	update(c: Challenge | undefined, overhead: boolean): boolean {
		if (!c) {
			const changed = Boolean(this.root?.visible);
			if (this.root) this.root.visible = false;
			return changed;
		}
		let changed = false;
		const key = [c.plan.site, c.plan.width, c.plan.radius, c.zone.x].join("/");
		if (key !== this.layout) {
			changed = true;
			const old = this.root;
			old?.removeFromParent();
			this.layout = key;
			this.root = group(this.scene);
			this.root.name = "Reversing ground";
			const ground = group(this.root),
				buildings = group(this.root);
			this.roof = group(buildings);
			this.roof.name = "Garage roof";
			ground.name = "Street surface";
			buildings.name = "Street buildings";
			this.buildings = buildings;
			surface(ground, c);
			endFence(buildings, c, c.plan.site === "garage", c.plan.site === "farm");
			if (c.plan.site !== "parking") sideWalls(buildings, c, this.roof);
			roadside(buildings, c);
			bake(ground, 200);
			// The retractable roof cannot share a mesh with the fixed walls.
			this.roof.removeFromParent();
			bake(buildings, 200);
			bake(this.roof);
			buildings.add(this.roof);
			// Parked cars follow the road grade. Only upright scenery
			// needs the compensating slope applied to the buildings.
			if (c.cars.length) parked(this.root, c);
			if (old) retireModel(this.scene, [old]);
		}
		if (this.root) {
			if (!this.root.visible) changed = true;
			this.root.visible = true;
		}
		if (this.roof) {
			const showRoof = !overhead;
			if (this.roof.visible !== showRoof) {
				this.roof.visible = showRoof;
				changed = true;
			}
		}
		return changed;
	}
}
