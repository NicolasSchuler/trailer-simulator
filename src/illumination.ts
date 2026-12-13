import * as T from "three";
import type { Lights } from "./lights.ts";
import { body, type Dimensions } from "./rig.ts";

// Soft-edged light patterns. The dipped-beam pattern falls below the
// horizontal and rises slightly towards the nearside of a German road.
function pattern(kind: "headlamp" | "halo" | "ground") {
	const n = 128,
		pixels = new Uint8Array(n * n * 4);
	for (let y = 0; y < n; y++)
		for (let x = 0; x < n; x++) {
			const u = (x + 0.5) / n - 0.5,
				v = (y + 0.5) / n - 0.5,
				d = Math.hypot(u, v) * 2;
			const i = 4 * (y * n + x);
			if (kind === "headlamp") {
				const cutoff = 0.002 + T.MathUtils.smoothstep(u, 0, 0.15) * 0.018;
				const glow =
					(1 - T.MathUtils.smoothstep(v, cutoff - 0.012, cutoff)) *
					(0.12 + 0.88 * Math.exp(-11 * u * u - 115 * (v + 0.024) ** 2));
				pixels.fill(255 * glow, i, i + 3);
				pixels[i + 3] = 255;
			} else {
				const falloff =
					kind === "ground"
						? (1 - T.MathUtils.smoothstep(d, 0.05, 1)) ** 2
						: Math.exp(-5.4 * d) * (1 - d) + 0.32 * Math.exp(-120 * d * d);
				pixels.fill(255, i, i + 3);
				pixels[i + 3] = 255 * Math.max(0, falloff);
			}
		}
	const tex = new T.DataTexture(pixels, n, n);
	tex.magFilter = tex.minFilter = T.LinearFilter;
	tex.needsUpdate = true;
	return tex;
}

// Keep street illumination independent of whichever lens renders first.
// Two point lights crossfade between nearby lamp heads. The more distant
// lamps retain their visible glow and warm pools on the road.
export class Illumination {
	private night = new T.Group();
	private heads: T.SpotLight[] = [];
	private rear = new T.SpotLight(0xff4630, 0, 6, 1.05, 0.85, 1.6);
	private posts = [
		new T.PointLight(0xffd9a8, 0, 22),
		new T.PointLight(0xffd9a8, 0, 22),
	];
	private halos = new T.Group();
	private bulbs: { position: T.Vector3; distance: number }[] = [];
	private glow = new T.SpriteMaterial({
		map: pattern("halo"),
		blending: T.AdditiveBlending,
		transparent: true,
		opacity: 0.6,
		depthWrite: false,
		color: 0xffe6c6,
	});
	private pool = new T.MeshBasicMaterial({
		map: pattern("ground"),
		blending: T.AdditiveBlending,
		transparent: true,
		opacity: 0.135,
		depthWrite: false,
		color: 0xffd29d,
	});
	private geometry = new T.PlaneGeometry(19, 19);
	private origin = new T.Vector3();
	private centre = NaN;
	private grade = NaN;
	private area?: T.Object3D;
	private dirty = true;
	constructor(scene: T.Scene) {
		this.night.visible = false;
		this.night.add(this.rear, this.rear.target, this.halos, ...this.posts);
		scene.add(this.night);
		const lens = pattern("headlamp");
		for (const side of [-1, 1]) {
			const head = new T.SpotLight(0xfff4e3, 0, 38, 0.51, 0.51, 1.75);
			head.map = lens;
			head.name = side < 0 ? "Left dipped beam" : "Right dipped beam";
			this.heads.push(head);
			this.night.add(head, head.target);
		}
	}
	get active() {
		return this.night.visible;
	}
	set active(value: boolean) {
		if (this.night.visible !== value) this.dirty = true;
		this.night.visible = value;
	}
	private lamp(position: T.Vector3) {
		const glow = new T.Sprite(this.glow);
		glow.position.copy(position);
		glow.scale.set(2.85, 2.85, 1);
		const pool = new T.Mesh(this.geometry, this.pool);
		pool.rotation.x = -Math.PI / 2;
		pool.position.copy(position);
		pool.position.y = 0.031;
		this.halos.add(glow, pool);
		this.bulbs.push({ position, distance: 0 });
	}
	// Ground coordinate axes stay aligned with the road model. Vertical features
	// lean toward -Z on an uphill road, while contact patches stay put at y=0.
	location(centre: number, grade: number, buildings?: T.Object3D) {
		if (
			!this.dirty &&
			this.centre === centre &&
			this.grade === grade &&
			this.area === buildings
		)
			return false;
		this.centre = centre;
		this.grade = grade;
		this.area = buildings;
		this.dirty = false;
		this.bulbs.length = 0;
		this.halos.clear();
		if (buildings) {
			buildings.updateMatrix();
			buildings.matrixAutoUpdate = false;
			buildings.matrix.multiply(
				new T.Matrix4().makeShear(0, 0, 0, -grade / 100, 0, 0),
			);
			buildings.updateWorldMatrix(true, true);
		}
		if (!this.active) return true;
		buildings?.traverse((o) => {
			if (o.name === "Street lamp")
				this.lamp(o.getWorldPosition(new T.Vector3()));
		});
		// The schoolyard floodlights are outside the painted practice lane.
		if (centre === 80)
			for (const side of [-1, 1])
				for (const z of [-19, 0, 19])
					this.lamp(new T.Vector3(80 + 20.18 * side, 7.63, z - grade * 0.0763));
		return true;
	}
	update(
		lights: Lights,
		car: T.Object3D,
		trailer: T.Object3D,
		d: Dimensions,
		connected: boolean,
	) {
		if (!this.active) return;
		const extents = body(d);
		car.updateWorldMatrix(true, false);
		trailer.updateWorldMatrix(true, false);
		this.origin.setFromMatrixPosition(car.matrixWorld);
		for (const bulb of this.bulbs)
			bulb.distance = bulb.position.distanceTo(this.origin);
		this.bulbs.sort((a, b) => a.distance - b.distance);
		for (const [i, point] of this.posts.entries()) {
			const bulb = this.bulbs[i];
			if (!bulb) {
				point.intensity = 0;
				continue;
			}
			point.position.copy(bulb.position);
			const proximity = (this.bulbs[2]?.distance ?? 50) - bulb.distance;
			point.intensity = 46 * T.MathUtils.smoothstep(proximity, 0, 4);
		}
		for (const [i, head] of this.heads.entries()) {
			const s = i * 2 - 1;
			head.position
				.set(0.672 * s, 0.664, -extents.carFront)
				.applyMatrix4(car.matrixWorld);
			head.target.position
				.set(0.88 * s, 0.15, -extents.carFront - 24)
				.applyMatrix4(car.matrixWorld);
			head.intensity = lights.beam ? 260 : 0;
		}
		const matrix = connected ? trailer.matrixWorld : car.matrixWorld;
		const back = connected ? extents.boxBack : extents.carBack;
		this.rear.position.set(0, 0.61, back + 0.08).applyMatrix4(matrix);
		this.rear.target.position.set(0, 0, back + 2.9).applyMatrix4(matrix);
		this.rear.intensity = lights.reverse
			? 5.8
			: lights.brake
				? 2.45
				: lights.beam
					? 0.45
					: 0;
		this.rear.color.set(
			lights.reverse ? (lights.brake ? 0xffbab2 : 0xdeefff) : 0xff3020,
		);
	}
}
