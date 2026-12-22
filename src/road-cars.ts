import * as T from "three";
import { type CarType, paints } from "./cars.ts";
import { vehicleMaterials } from "./finishes.ts";
import { dark, illuminate } from "./lights.ts";
import { Reach } from "./masonry.ts";
import type { RoadDrive } from "./road-drive.ts";
import type { Parked } from "./road-village-plan.ts";
import {
	type TrafficKind,
	type TrafficVehicle,
	trafficVehicle,
} from "./traffic-vehicles.ts";

// Draws the other vehicles on the open road. Models return to a pool when
// their vehicle leaves the picture.

// The usual colours of cars, most of them grey.
const colours = [
	paints.silver.color,
	"#3c4248",
	paints.black.color,
	paints.white.color,
	"#6b7378",
	paints.graphite.color,
	paints.white.color,
	paints.red.color,
	paints.blue.color,
	"#7a7f77",
	paints.green.color,
	paints.black.color,
	paints.silver.color,
	paints.amber.color,
].map((name) => new T.Color(name));
const cabs = ["#c9ced0", "#1f4f8a", "#a3221f", "#e2e4e1", "#2f6b4a"].map(
	(name) => new T.Color(name),
);
const coaches = ["#e4e6e2", "#b8322a", "#2c6a9c"].map((n) => new T.Color(n));
const paintOf = (kind: TrafficKind, luck: number) => {
	const list = kind === "truck" ? cabs : kind === "bus" ? coaches : colours;
	return list[Math.floor(luck * list.length) % list.length];
};

const kinds: TrafficKind[] = [
	"estate",
	"hatch",
	"suv",
	"van",
	"pickup",
	"truck",
	"bus",
];
const flash = 0.68; // seconds from one flash of an indicator to the next
const near = 220; // metres up to which one can see the wheels
interface Model extends TrafficVehicle {
	kind: TrafficKind;
	color: number;
	seen: number;
	// The wheels and the shade under the car.
	small: T.Object3D[];
}

export class RoadCars {
	private group = new T.Group();
	private models: Model[] = [];
	private idle = new Map<TrafficKind, Model[]>();
	private active = new Map<number, Model>();
	private ready = 0;
	private frame = 0;
	// Everybody drives with their lamps on.
	private lights = { ...dark(), beam: true };
	private parked: Parked[];
	private standing?: Reach;
	constructor(parent: T.Object3D, parked: Parked[]) {
		this.group.name = "Traffic";
		this.parked = parked;
		parent.add(this.group);
	}

	// The first model of a kind takes a while, so each picture prepares one.
	private prepare() {
		if (this.ready > kinds.length) return;
		const kind = kinds[this.ready++];
		if (kind) this.idle.set(kind, [this.build(kind)]);
		else {
			const cars = standing(this.parked);
			this.group.add(...cars);
			this.standing = new Reach(cars);
		}
	}
	private build(kind: TrafficKind): Model {
		const vehicle = trafficVehicle(kind);
		const small = vehicle.group.children.filter((o) => o instanceof T.Mesh);
		const model = { ...vehicle, kind, color: -1, seen: 0, small };
		model.group.rotation.order = "YXZ";
		model.group.visible = false;
		this.group.add(model.group);
		this.models.push(model);
		return model;
	}
	private take(kind: TrafficKind, luck: number) {
		const free = this.idle.get(kind);
		if (!free) return undefined;
		const model = free.pop() ?? this.build(kind);
		model.paint.color.copy(paintOf(kind, luck));
		model.color = luck;
		model.group.visible = true;
		return model;
	}
	private release(id: number, model: Model) {
		model.group.visible = false;
		this.idle.get(model.kind)?.push(model);
		this.active.delete(id);
	}

	update({ traffic }: RoadDrive, eye: T.Vector3, sight: number, time: number) {
		this.prepare();
		this.standing?.update(eye, sight);
		this.frame++;
		for (const v of traffic.vehicles) {
			let model = this.active.get(v.id);
			// After a new start the same number may be another vehicle.
			if (model && model.kind !== v.kind) {
				this.release(v.id, model);
				model = undefined;
			}
			if (!model) {
				model = this.take(v.kind, v.color);
				if (!model) continue;
				this.active.set(v.id, model);
			} else if (model.color !== v.color) {
				model.paint.color.copy(paintOf(v.kind, v.color));
				model.color = v.color;
			}
			model.seen = this.frame;
			const p = traffic.pose(v);
			model.group.position.set(p.x, p.y, p.z);
			model.group.rotation.set(
				Math.atan(p.grade),
				-p.yaw,
				-Math.atan(p.camber),
			);
			const close = Math.hypot(p.x - eye.x, p.z - eye.z) < near;
			for (const part of model.small) part.visible = close;
			const turn = (-v.travel / model.tyreRadius) % (2 * Math.PI);
			for (const wheel of model.wheels) wheel.rotation.x = turn;
			// Indicators do not flash in step with each other.
			const lit = (time / flash + 0.37 * v.id) % 1 < 0.5;
			this.lights.brake = v.braking;
			this.lights.signal = lit ? v.signal : 0;
			illuminate(model.lights, this.lights, true, true);
		}
		for (const [id, model] of this.active)
			if (model.seen !== this.frame) this.release(id, model);
	}

	dispose() {
		for (const { paint, lights } of this.models) {
			paint.dispose();
			for (const lamp of Object.values(lights)) lamp.dispose();
		}
	}
}

// Parked cars never move and stay dark, so all of a neighbourhood become one
// mesh. Their paint moves from the material into the corners.
const block = 110;
function standing(cars: Parked[]) {
	const groups = new Map<string, Parked[]>();
	for (const car of cars) {
		const key = `${Math.floor(car.x / block)}/${Math.floor(car.z / block)}`;
		const list = groups.get(key);
		if (list) list.push(car);
		else groups.set(key, [car]);
	}
	return Array.from(groups.values(), (list) => {
		const [{ x, y, z }] = list;
		const parts = list.flatMap((car) => shell(car, new T.Vector3(x, y, z)));
		const mesh = new T.Mesh(join(parts), vehicleMaterials.solid);
		mesh.name = "Parked cars";
		mesh.position.set(x, y, z);
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.geometry.computeBoundingSphere();
		mesh.userData.reach = 260;
		return mesh;
	});
}
interface Part {
	geometry: T.BufferGeometry;
	matrix: T.Matrix4;
	paint: T.Color;
}
const patterns = new Map<CarType, TrafficVehicle>();
function shell(car: Parked, origin: T.Vector3) {
	const model = patterns.get(car.kind) ?? trafficVehicle(car.kind);
	patterns.set(car.kind, model);
	const place = new T.Matrix4()
		.makeRotationY(-car.yaw)
		.setPosition(car.x - origin.x, car.y - origin.y, car.z - origin.z);
	const paint = paintOf(car.kind, car.color);
	const parts: Part[] = [];
	model.group.updateMatrixWorld(true);
	model.group.traverse((o) => {
		if (!(o instanceof T.Mesh) || !o.geometry.hasAttribute("surface")) return;
		const count = o instanceof T.InstancedMesh ? o.count : 1;
		for (let i = 0; i < count; i++) {
			const matrix = new T.Matrix4();
			if (o instanceof T.InstancedMesh) o.getMatrixAt(i, matrix);
			parts.push({
				geometry: o.geometry,
				matrix: matrix.premultiply(place),
				paint,
			});
		}
	});
	return parts;
}
function join(parts: Part[]) {
	let corners = 0;
	for (const { geometry } of parts)
		corners += geometry.getAttribute("position").count;
	const position = new Float32Array(3 * corners),
		normal = new Float32Array(3 * corners),
		color = new Float32Array(3 * corners),
		surface = new Float32Array(4 * corners);
	const index: number[] = [];
	const v = new T.Vector3(),
		turn = new T.Matrix3();
	let first = 0;
	for (const { geometry, matrix, paint } of parts) {
		const p = geometry.getAttribute("position"),
			n = geometry.getAttribute("normal"),
			c = geometry.getAttribute("color"),
			s = geometry.getAttribute("surface"),
			order = geometry.getIndex();
		turn.setFromMatrix4(matrix);
		for (let i = 0; i < p.count; i++) {
			const at = first + i;
			v.fromBufferAttribute(p, i)
				.applyMatrix4(matrix)
				.toArray(position, 3 * at);
			v.fromBufferAttribute(n, i)
				.applyMatrix3(turn)
				.toArray(normal, 3 * at);
			const painted = s.getZ(i) > 7.5;
			if (painted) paint.toArray(color, 3 * at);
			else v.fromBufferAttribute(c, i).toArray(color, 3 * at);
			surface.set([s.getX(i), s.getY(i), painted ? 0 : s.getZ(i), 0], 4 * at);
		}
		if (order) for (const i of order.array) index.push(first + i);
		first += p.count;
	}
	const joined = new T.BufferGeometry();
	joined.setAttribute("position", new T.BufferAttribute(position, 3));
	joined.setAttribute("normal", new T.BufferAttribute(normal, 3));
	joined.setAttribute("color", new T.BufferAttribute(color, 3));
	joined.setAttribute("surface", new T.BufferAttribute(surface, 4));
	joined.setIndex(index);
	return joined;
}
