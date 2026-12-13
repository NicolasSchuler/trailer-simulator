import * as T from "three";
import { bayEnd, type Challenge, entrance, streetX } from "./challenge.ts";
import { house, lamp, tree } from "./scenery.ts";
import {
	batch,
	box,
	canvasTexture,
	cylinder,
	grain,
	group,
	mesh,
	panel,
	randomSource,
	retireModel,
	rod,
	vec,
} from "./shapes.ts";
import { parkingModel } from "./vehicles.ts";

const charcoal = "#354149",
	chalk = "#f3eedc",
	wood = "#945d3d",
	steel = "#859196";
const asphaltName = "asphalt";

// Keep the map, the visible curb and the collision surfaces on the same
// vertices. The material follows the town's wet and dry asphalt.
function surface(parent: T.Group, c: Challenge, asphalt: T.Mesh) {
	const h = c.plan.width / 2;
	const grass = grain(c.plan.site === "farm" ? "#8b9946" : "#7b9942", 65);
	grass.repeat.set(88, 88);
	box(
		parent,
		new T.MeshStandardMaterial({ map: grass }),
		streetX,
		-0.065,
		0,
		230,
		0.1,
		230,
	).castShadow = false;
	const shape = new T.Shape(c.edges.map((p) => new T.Vector2(p.x, -p.z)));
	const road = mesh(
		parent,
		new T.ShapeGeometry(shape),
		asphalt.material as T.Material,
		0,
		0.003,
		0,
	);
	road.rotation.x = -Math.PI / 2;
	road.castShadow = false;
	for (let i = 0; i < c.edges.length; i++) {
		const a = c.edges[i],
			b = c.edges[(i + 1) % c.edges.length];
		const dx = b.x - a.x,
			dz = b.z - a.z;
		const length = Math.hypot(dx, dz);
		const x = (a.x + b.x) * 0.5,
			z = (a.z + b.z) * 0.5;
		const kerb = box(
			parent,
			"#c9c6bc",
			x + (c.side * dz * 0.079) / length,
			0.046,
			z - (c.side * dx * 0.079) / length,
			0.16,
			0.105,
			length + 0.015,
		);
		kerb.rotation.y = Math.atan2(dx, dz);
	}
	for (const s of [-1, 1]) {
		const verge = c.worldX(s * (h + 1.07));
		for (let i = -13; i <= 13; i++) {
			const z = 2 * i;
			if (s === -1 && Math.abs(z) < 10) continue;
			box(parent, "#bbb7af", verge, 0.028, z, 1.8, 0.087, 1.985);
		}
		for (let i = -12; i <= 12; i++) {
			const z = 2.2 * i;
			if (s === -1 && Math.abs(z) < 8) continue;
			box(parent, chalk, c.worldX(s * (h - 0.17)), 0.008, z, 0.086, 0.005, 2.2);
		}
	}
	for (const z of [-25, -19, -13, 13, 19, 25])
		box(parent, chalk, streetX, 0.009, z, 0.1, 0.005, 2.6);
	// Recessed strip drains mark the entrance to the private driveway.
	const drainage = group(parent, c.worldX(-11.82), 0, 0);
	box(drainage, charcoal, 0, 0.008, 0, 0.23, 0.006, 2 * h);
	for (let i = -39; i <= 39; i++)
		box(drainage, steel, 0, 0.013, (i * h) / 40, 0.22, 0.006, 0.026);
	const g = c.zone;
	const x = g.x + g.width * 0.5;
	for (const sign of [-1, 1]) {
		box(
			parent,
			"#7aedbf",
			x + sign * g.width * 0.5,
			0.014,
			0,
			0.065,
			0.01,
			c.mouth * 2,
		);
		box(
			parent,
			"#7aedbf",
			x,
			0.014,
			sign * g.length * 0.5,
			g.width,
			0.01,
			0.067,
		);
	}
	if (c.plan.site === "parking") {
		for (const sign of [-1, 1]) {
			for (const z of [1.62, Math.min(h - 0.07, 4.2)])
				box(parent, chalk, c.worldX(-19.7), 0.012, sign * z, 6.6, 0.01, 0.095);
		}
	}
	return road;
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
		garage ? "#bab6a8" : farm ? "#634935" : "#826455",
		0,
		height / 2,
		0,
		0.2,
		height,
		2 * h,
	);
	box(fence, charcoal, 0, height, 0, 0.23, 0.08, 2 * h + 0.08);
	if (!garage)
		for (let i = -25; i <= 25; i++)
			box(
				fence,
				i % 4 ? "#a88262" : wood,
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
	const material = garage ? "#c2b9a6" : farm ? "#76482b" : "#ae6953";
	const midpoint = c.worldX((entrance + bayEnd) * 0.5);
	for (const sign of [-1, 1]) {
		const v = sign * (c.mouth + 0.12);
		const wall = group(parent, midpoint, 0, v);
		if (garage) {
			box(wall, material, 0, 1.92, 0, length, 3.84, 0.24);
			for (let j = 0; j < 8; j++) {
				box(
					wall,
					"#c8c3b4",
					j * 1.42 - 4.92,
					1.08,
					-sign * 0.12,
					1.4,
					1.92,
					0.025,
				);
				box(
					wall,
					"#7d939a",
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
						i % 3 ? "#907359" : "#81664e",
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
				box(wall, farm ? wood : "#65503c", 0, y, 0.07, length, 0.12, 0.067);
		}
		const pier = group(
			parent,
			c.worldX(entrance - 0.16),
			0,
			sign * (c.mouth + 0.16),
		);
		box(pier, material, 0, postHeight / 2, 0, 0.32, postHeight, 0.32);
		if (!farm && !garage) {
			for (let i = 0; i < 14; i++)
				box(pier, "#dbaf8d", 0, 0.107 * i + 0.055, 0, 0.328, 0.016, 0.328);
			box(pier, charcoal, 0, postHeight, 0, 0.36, 0.076, 0.36);
			box(pier, "#f7e3ab", 0, postHeight + 0.106, 0, 0.18, 0.17, 0.18);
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
			box(roof, "#eceddd", c.worldX(u), 3.788, 0, 0.14, 0.05, 2.25);
		}
	}
}

function roadside(parent: T.Group, c: Challenge) {
	const h = c.plan.width / 2;
	const farm = c.plan.site === "farm";
	const rand = randomSource(65);
	const lowShrub = new T.IcosahedronGeometry(1, 1);
	const hills = new T.IcosahedronGeometry(1, 2);
	function hedge(u: number, z: number) {
		const bush = mesh(
			parent,
			lowShrub,
			rand() < 0.5 ? "#587637" : "#779445",
			c.worldX(u),
			0.5,
			z,
		);
		bush.scale.set(
			0.75 + rand() * 0.28,
			0.69 + rand() * 0.62,
			0.84 + rand() * 0.2,
		);
	}
	for (const z of [-21, -7, 7, 21]) {
		lamp(parent, c.worldX(h + 0.98), z, -c.side);
		tree(parent, c.worldX(h + 3.45), z + 3, 7 + 2 * rand());
		if (!farm) house(parent, c.worldX(h + 10.2), z, (-c.side * Math.PI) / 2);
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
		for (let i = -3; i <= 3; i++) {
			const hill = mesh(
				parent,
				hills,
				i % 2 ? "#718d55" : "#617e41",
				c.worldX(i * 17),
				-7,
				side * (66 + rand() * 12),
			);
			hill.scale.set(30, 14 + rand() * 12, 24);
		}
		for (let i = -24; i <= 24; i++) hedge(i * 1.04, side * (30 + rand() * 0.5));
		for (let i = 0; i < 15; i++)
			hedge(-12 - rand() * 0.23, side * (11 + i * 1.03));
		for (let i = 0; i < 20; i++)
			hedge(h + 2.35 + rand() * 0.2, side * (1.15 * i + 0.82));
		const barrier = group(parent, streetX, 0, side * 27.98);
		for (const dx of [-h + 0.19, 0, h - 0.19])
			cylinder(barrier, steel, dx, 0.54, 0, 0.06, 1.08);
		for (const y of [0.41, 1.01]) {
			box(barrier, chalk, 0, y, 0, 2 * h, 0.18, 0.075);
			for (let i = -5; i <= 5; i++) {
				box(
					barrier,
					"#d63b31",
					(i * h) / 5.6,
					y,
					-side * 0.045,
					h / 12,
					0.18,
					0.016,
				);
			}
		}
		for (let j = 0; j < 14; j++) {
			tree(
				parent,
				c.worldX(j * 4 - 30),
				side * (31 + rand() * 2.1),
				8 + rand() * 5,
				true,
			);
			tree(
				parent,
				c.worldX(29 + rand() * 3),
				side * j * 4.4,
				10 + rand() * 3,
				true,
			);
		}
		for (const u of [-25, -19, -13]) {
			tree(parent, c.worldX(u), side * (h + 4 + rand()), 5 + rand() * 4);
		}
	}
	if (farm) {
		const shed = group(parent, c.worldX(-32), 0, 2);
		box(shed, "#864839", 0, 2.7, 0, 12, 5.4, 21);
		for (const sign of [-1, 1]) {
			box(shed, charcoal, sign * 3.2, 6.48, 0, 7, 0.21, 22).rotation.z =
				-sign * 0.332;
		}
		for (let i = -4; i <= 4; i++)
			box(shed, "#b09d7a", 6.01, 2.6, i * 2.35, 0.2, 5.2, 0.19);
		for (const z of [-8, -1, 6]) {
			box(shed, charcoal, 6.03, 2.12, z, 0.215, 4.24, 4.3);
			for (const s of [-1, 1]) {
				rod(
					shed,
					"#ad9a79",
					vec(6.181, 0.19, z + 2 * s),
					vec(6.181, 4.1, z - 2 * s),
					0.053,
				);
			}
		}
		for (let i = 0; i < 18; i++) {
			const bale = cylinder(
				parent,
				"#b28b42",
				c.worldX(10 + rand() * 11),
				0.82,
				rand() * 42 - 21,
				0.82,
				1.28,
				24,
			);
			bale.rotation.z = Math.PI / 2;
		}
	} else {
		for (const z of [-13, 0, 13])
			house(parent, c.worldX(-34), z, (Math.PI * c.side) / 2);
	}
	// Deliberately local signs distinguish the grounds even at night.
	const text = (
		{
			driveway: "GARTENWEG",
			farm: "OBSTHOF",
			parking: "PARKHOF",
			garage: "TOR  04",
			blind: "EINFAHRT",
		} as const
	)[c.plan.site];
	const sign = group(parent, c.worldX(-13.1), 0, -h - 1);
	sign.rotation.y = (c.side * Math.PI) / 2;
	const map = canvasTexture(512, 144, (ctx) => {
		ctx.fillStyle = "#204456";
		ctx.fillRect(0, 0, 512, 144);
		ctx.strokeStyle = "#e1e7df";
		ctx.lineWidth = 7;
		ctx.strokeRect(9, 9, 494, 126);
		ctx.font = "bold 66px Arial";
		ctx.textAlign = "center";
		ctx.fillStyle = "#faf9ef";
		ctx.fillText(text, 256, 98, 471);
	});
	cylinder(sign, steel, 0, 1.09, 0, 0.045, 2.18);
	panel(sign, new T.MeshStandardMaterial({ map }), 0, 2.18, 0.047, 1.74, 0.49);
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
	private asphalt: T.Mesh;
	private road?: T.Mesh;
	private layout = "";
	constructor(scene: T.Scene) {
		this.scene = scene;
		this.asphalt = scene.getObjectByName(asphaltName) as T.Mesh;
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
			this.road = surface(ground, c, this.asphalt);
			endFence(buildings, c, c.plan.site === "garage", c.plan.site === "farm");
			if (c.plan.site !== "parking") sideWalls(buildings, c, this.roof);
			roadside(buildings, c);
			batch(ground);
			// The retractable roof cannot share a batch with the fixed walls.
			this.roof.removeFromParent();
			batch(buildings);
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
		if (this.road) this.road.material = this.asphalt.material;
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
