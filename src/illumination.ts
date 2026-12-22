import * as T from "three";
import type { DeadLamp } from "./faults.ts";
import { illuminate, type Lamps, type Lights } from "./lights.ts";
import { body, clamp, type Dimensions } from "./rig.ts";

// ------------------------------------------------------------ Lamps on the car ---

// The light of a headlamp skims along the road and would hardly touch a
// perfectly flat surface. Real stones and blades of grass face the lamp, and
// road paint contains glass beads for this purpose. So the flatter a spotlight
// comes in, the more of it a rough surface returns. GRAIN sets how much. The
// sun is no spotlight, so daylight stays as it is.
T.ShaderChunk.lights_pars_begin += `
#if NUM_SPOT_LIGHTS > 0
	#ifndef GRAIN
		#define GRAIN .25
	#endif
	float skimming( const in vec3 normal, const in vec3 light, const in float coarse ) {
		float slope = dot( normal, light );
		return slope > 0. ? 1. + GRAIN * coarse * pow( 1. - slope, 8. ) / max( slope, .004 ) : 1.;
	}
#endif`;
T.ShaderChunk.lights_fragment_begin =
	T.ShaderChunk.lights_fragment_begin.replace(
		/#undef SPOT_LIGHT_MAP_INDEX\s/,
		`$&
		#ifdef STANDARD
			directLight.color *= skimming( geometryNormal, directLight.direction, smoothstep( .45, .85, material.roughness ) );
		#else
			directLight.color *= skimming( geometryNormal, directLight.direction, 1. );
		#endif
		`,
	);

// How strongly a dipped beam shines in a direction, given as the slope to the
// right and upwards. For right-hand traffic its edge falls by 1.6 %, so on a
// level road it ends about 42 m ahead. To the right it climbs at 15 degrees and
// shows the kerb for another 20 m, without dazzling anybody ahead.
export function dippedBeam(right: number, up: number) {
	const edge = -0.0158 + clamp(0.268 * right, 0, 0.021);
	const sharp = clamp((edge - up) / 0.004, 0, 1);
	if (!sharp) return 0;
	// The ground close to the car needs less light than the end of the beam.
	const down = Math.max(0, -up);
	const wide = right / (0.27 + 1.3 * down);
	return (sharp * Math.exp(-wide * wide)) / (1 + (down / 0.1) ** 2);
}
// Half the opening angle of the lamp, and the slope at the edge of its picture.
const opening = 0.62;
const slope = Math.tan(opening);

const byte = (share: number) => Math.round(255 * clamp(share, 0, 1));
const picture = (
	width: number,
	height: number,
	pixel: (u: number, v: number) => [light: number, alpha: number],
) => {
	const pixels = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			const [light, alpha] = pixel(
				(x + 0.5) / width - 0.5,
				(y + 0.5) / height - 0.5,
			);
			const i = 4 * (y * width + x);
			pixels.fill(byte(light), i, i + 3);
			pixels[i + 3] = byte(alpha);
		}
	const map = new T.DataTexture(pixels, width, height);
	map.magFilter = map.minFilter = T.LinearFilter;
	map.needsUpdate = true;
	return map;
};
// Encoded for the screen, so eight bits also hold the dim parts.
function beamPicture() {
	const map = picture(128, 1024, (u, v) => [
		dippedBeam(2 * u * slope, 2 * v * slope) ** (1 / 2.2),
		1,
	]);
	map.colorSpace = T.SRGBColorSpace;
	return map;
}

// Car and trailer light up together, with one exception. The socket turns off
// the rear fog lamp of the car while a trailer is plugged in, because its light
// would only fall on the front of the trailer. Lamps that have failed stay dark.
export function switchLamps(
	{ carLamps, trailerLamps }: { carLamps: Lamps; trailerLamps: Lamps },
	lights: Lights,
	connected: boolean,
	dead: readonly DeadLamp[] = [],
) {
	const own = { ...lights, fog: lights.fog && !connected };
	illuminate(carLamps, own, true, true);
	illuminate(trailerLamps, lights, connected, false);
	for (const bank of [carLamps, trailerLamps])
		for (const lamp of Object.values(bank)) lamp.userData.failed = 0;
	for (const { on, lamp, side } of dead) {
		const failed = (on === "car" ? carLamps : trailerLamps)[lamp];
		if (side) failed.userData.failed = side;
		else failed.emissiveIntensity = 0;
	}
}

// What the lamps at the back throw on the ground.
const red = new T.Color(0xff3020);
const amber = new T.Color(0xff9a1c);
const white = new T.Color(0xdeefff);

// --------------------------------------------------------------- Street lamps ---

const haloPicture = () =>
	picture(128, 128, (u, v) => {
		const d = Math.hypot(u, v) * 2;
		return [1, Math.exp(-5.4 * d) * (1 - d) + 0.32 * Math.exp(-120 * d * d)];
	});
const poolPicture = () =>
	picture(128, 128, (u, v) => {
		const d = Math.hypot(u, v) * 2;
		return [1, (1 - T.MathUtils.smoothstep(d, 0.05, 1)) ** 2];
	});

interface Rig {
	bonnet: T.Object3D;
	boxTrailer: T.Object3D;
	// Where the left and the right headlamp sit, seen from the bonnet.
	beams: readonly T.Vector3[];
}

// Keep street illumination independent of whichever lens renders first.
// Two point lights crossfade between nearby lamp heads. The more distant
// lamps retain their visible glow and warm pools on the road.
export class Illumination {
	private night = new T.Group();
	private heads: T.SpotLight[] = [];
	private rear = new T.SpotLight(0xffffff, 0, 14, 1.05, 0.85, 1.6);
	private posts = [
		new T.PointLight(0xffd9a8, 0, 22),
		new T.PointLight(0xffd9a8, 0, 22),
	];
	private halos = new T.Group();
	private bulbs: { position: T.Vector3; distance: number }[] = [];
	private glow = new T.SpriteMaterial({
		map: haloPicture(),
		blending: T.AdditiveBlending,
		transparent: true,
		opacity: 0.6,
		depthWrite: false,
		color: 0xffe6c6,
	});
	private pool = new T.MeshBasicMaterial({
		map: poolPicture(),
		blending: T.AdditiveBlending,
		transparent: true,
		opacity: 0.135,
		depthWrite: false,
		color: 0xffd29d,
	});
	private geometry = new T.PlaneGeometry(19, 19);
	private origin = new T.Vector3();
	private grade = NaN;
	private area?: T.Object3D;
	private dirty = true;
	constructor(scene: T.Scene) {
		this.night.visible = false;
		this.rear.name = "Light behind the rig";
		this.night.add(this.rear, this.rear.target, this.halos, ...this.posts);
		scene.add(this.night);
		const lens = beamPicture();
		for (const name of ["Left dipped beam", "Right dipped beam"]) {
			// The eye adapts to near and far, so the light fades slowly.
			const head = new T.SpotLight(0xfff4e3, 0, 140, opening, 0.4, 1);
			head.map = lens;
			head.shadow.camera.near = 0.05;
			head.name = name;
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
	private lamp(head: T.Object3D) {
		const position = head.getWorldPosition(new T.Vector3());
		const glow = new T.Sprite(this.glow);
		glow.position.copy(position);
		glow.scale.set(2.85, 2.85, 1);
		const pool = new T.Mesh(this.geometry, this.pool);
		pool.rotation.x = -Math.PI / 2;
		pool.position.copy(position);
		// The marker sits at the height of the lamp above its own ground.
		pool.position.y += 0.031 - head.position.y;
		this.halos.add(glow, pool);
		this.bulbs.push({ position, distance: 0 });
	}
	// Ground coordinate axes stay aligned with the road model. Vertical features
	// lean toward -Z on an uphill road, while contact patches stay put at y=0.
	// Every marker named "Street lamp" lights up at night.
	survey(area: T.Object3D | undefined, grade: number) {
		if (!this.dirty && this.grade === grade && this.area === area) return false;
		this.grade = grade;
		this.area = area;
		this.dirty = false;
		this.bulbs.length = 0;
		this.halos.clear();
		if (!area) return true;
		area.updateMatrix();
		area.matrixAutoUpdate = false;
		area.matrix.multiply(
			new T.Matrix4().makeShear(0, 0, 0, -grade / 100, 0, 0),
		);
		area.updateWorldMatrix(true, true);
		if (this.active)
			area.traverse((o) => {
				if (o.name === "Street lamp") this.lamp(o);
			});
		return true;
	}
	update(
		lights: Lights,
		{ bonnet, boxTrailer, beams }: Rig,
		d: Dimensions,
		connected: boolean,
		dead: readonly DeadLamp[] = [],
	) {
		if (!this.active) return;
		bonnet.updateWorldMatrix(true, false);
		boxTrailer.updateWorldMatrix(true, false);
		this.lightStreet(bonnet);
		const { carFront, carBack, boxBack } = body(d);
		for (const [i, head] of this.heads.entries()) {
			const { x, y } = beams[i];
			// Start at the very front, so that no light falls on the car itself.
			head.position
				.set(x, y, -carFront - 0.02)
				.applyMatrix4(bonnet.matrixWorld);
			head.target.position
				.set(x, y, -carFront - 25)
				.applyMatrix4(bonnet.matrixWorld);
			const burns = !dead.some(
				({ lamp, side }) => lamp === "front" && side === (i ? 1 : -1),
			);
			head.intensity = lights.beam && burns ? 52 : 0;
		}
		if (connected)
			this.lightBehind(lights, boxTrailer, boxBack, d.width / 2, dead);
		else this.lightBehind(lights, bonnet, carBack, 0.8);
	}
	private lightStreet(car: T.Object3D) {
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
	}
	// One light stands for all lamps at the back. It has their colours and
	// moves to the side on which an indicator flashes.
	private lightBehind(
		{ beam, fog, brake, reverse, signal }: Lights,
		root: T.Object3D,
		back: number,
		half: number,
		dead: readonly DeadLamp[] = [],
	) {
		const { rear } = this;
		const burning: [keyof Lamps, T.Color, power: number, side: number][] = [
			["tail", red, beam ? 0.45 : 0, 0],
			["fog", red, beam && fog ? 1.2 : 0, -half / 2],
			["brake", red, brake ? 2.4 : 0, 0],
			["reverse", white, reverse ? 9 : 0, 0],
			["left", amber, signal === -1 || signal === 2 ? 2 : 0, -half],
			["right", amber, signal === 1 || signal === 2 ? 2 : 0, half],
		];
		let total = 0,
			x = 0;
		rear.color.setScalar(0);
		for (const [name, colour, full, middle] of burning) {
			const gone = dead.find(
				({ on, lamp }) => on === "trailer" && lamp === name,
			);
			// One lamp of a pair leaves half of the light, on its own side.
			const power = !gone ? full : gone.side ? full / 2 : 0;
			total += power;
			x += power * (gone?.side ? (-gone.side * half) / 2 : middle);
			rear.color.r += power * colour.r;
			rear.color.g += power * colour.g;
			rear.color.b += power * colour.b;
		}
		rear.intensity = total ? 1 : 0;
		x /= total || 1;
		rear.position.set(x, 0.61, back + 0.08).applyMatrix4(root.matrixWorld);
		rear.target.position.set(x, 0, back + 2.9).applyMatrix4(root.matrixWorld);
	}
}
