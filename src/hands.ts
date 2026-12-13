import * as T from "three";
import { wheelRadius } from "./head.ts";
import { rad } from "./rig.ts";

// A driving hand can move through a limited arc before the other takes
// the load. Parameterise that exchange by actual wheel travel so seeking,
// reversing and taking over the demo all give the same pose.
export function gripPose(rotation: number, side: number, sport: boolean) {
	const progress = (rotation * side) / rad;
	// Each hand feeds the wheel for 61° and returns over 51°. On the
	// opposite side those windows are reversed, overlapping only on grip.
	const cycle = 112;
	const overlap = 5;
	const travel = cycle / 2 - overlap;
	const local = T.MathUtils.euclideanModulo(progress, cycle);
	const phase = T.MathUtils.clamp((2 * (local - overlap)) / travel - 1, -1, 1);
	// Ease into an almost constant return speed. The slope 7/12 (1 - phase^6)
	// vanishes at both ends so the hand catches the moving rim without a snap.
	const advance = 0.5 + (7 * phase - phase ** 7) / 12;
	const relaxed = (1 - phase ** 2) ** 2;
	const tilt = (19 + local - cycle * advance) * rad;
	const angle = side > 0 ? tilt : Math.PI - tilt;
	return {
		...fitToRim(rotation, angle, relaxed, sport),
		lift: 0.006 * relaxed,
	};
}

// For parking, pull one hand across the top of the wheel while the other
// pushes. The pose depends on wheel travel, including during replay. The
// two free-hand intervals (20..98 and 117..195 degrees) never overlap.
export function crossoverPose(rotation: number, side: number, sport: boolean) {
	const travel = Math.abs(rotation) / rad;
	const leftTurn = rotation >= 0;
	const pull = leftTurn ? side < 0 : side > 0;
	const phase = travel % 208;
	const u = T.MathUtils.clamp((phase - (pull ? 20 : 117)) / 78, 0, 1);
	const release = u * u * (3 - 2 * u);
	const relaxed = (4 * u * (1 - u)) ** 2;
	const angle = ((pull ? 161 : 19) + phase - 208 * release) * rad;
	const adjusted = leftTurn ? angle : Math.PI - angle;
	const pose = fitToRim(rotation, adjusted, relaxed, sport);
	// Pass above the other glove on the reach and inside the rim on return.
	const radius = T.MathUtils.lerp(
		pose.radius,
		wheelRadius(sport) + (pull ? 0.054 : -0.067),
		relaxed,
	);
	return { ...pose, radius, lift: relaxed * (pull ? 0.109 : 0.092) };
}

function fitToRim(
	rotation: number,
	angle: number,
	relaxed: number,
	sport: boolean,
) {
	const radius = wheelRadius(sport);
	// The Sport rim has a flat bottom. Orient the fingers along the
	// chord between the two sides of the palm as it crosses either corner.
	const reach = (a: number) =>
		sport && Math.sin(a) < -0.835 ? -0.835 / Math.sin(a) : 1;
	const localAngle = angle - rotation;
	const span = 0.036 / radius;
	const near = localAngle - span,
		far = localAngle + span;
	const tiltOnRim = sport
		? Math.atan2(
				Math.cos(near) * reach(near) - Math.cos(far) * reach(far),
				Math.sin(far) * reach(far) - Math.sin(near) * reach(near),
			) + rotation
		: angle;
	return { angle, relaxed, radius: radius * reach(localAngle), tiltOnRim };
}
// The patterns below are measured in mm. Each row gives the centre of
// an elliptical cross section and its two radii along the seam.
type Section = [number, number, number, number, number];
const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const up = vec(0, 1, 0);
const charcoal = "#25292f",
	palm = "#494f56",
	insert = "#484e56",
	dark = "#171a1f",
	thread = "#87888b";

// Join pieces into a single draw call per glove or sleeve. A second set
// of vertex positions uncoils the fingers while the other hand pushes.
class Pattern {
	private positions: number[] = [];
	private released: number[] = [];
	private colours: number[] = [];
	private indices: number[] = [];
	private uv: number[] = [];
	sew(
		colour: string | [string, string],
		sections: Section[],
		axis = up,
		sides = 16,
		subdivisions = 3,
		loosen?: (p: T.Vector3, t: number) => void,
	) {
		const base = new T.Color(typeof colour === "string" ? colour : colour[0]);
		const end = typeof colour === "string" ? base : new T.Color(colour[1]);
		const dye = base.clone();
		const ridge: T.Vector3[] = [];
		const curve = new T.CatmullRomCurve3(
			sections.map(([x, y, z]) => vec(x, y, z)),
		);
		const count = (sections.length - 1) * subdivisions;
		const length = curve.getLength();
		for (let i = 0; i <= count; i++) {
			const t = i / count;
			dye.lerpColors(base, end, T.MathUtils.smoothstep(t, 0.38, 0.43));
			const mid = curve.getPoint(t),
				tangent = curve.getTangent(t);
			const b = tangent.clone().cross(axis).normalize();
			const a = b.clone().cross(tangent);
			const j = Math.min(sections.length - 2, Math.floor(i / subdivisions));
			const u = i / subdivisions - j;
			const radiusA = T.MathUtils.lerp(sections[j][3], sections[j + 1][3], u);
			const radiusB = T.MathUtils.lerp(sections[j][4], sections[j + 1][4], u);
			for (let k = 0; k < sides; k++) {
				const theta = k * ((2 * Math.PI) / sides);
				const p = mid
					.clone()
					.addScaledVector(a, radiusA * Math.cos(theta))
					.addScaledVector(b, radiusB * Math.sin(theta));
				if (k === 0) ridge.push(p.clone());
				const v = this.positions.length / 3;
				this.positions.push(p.x / 1000, p.y / 1000, p.z / 1000);
				if (loosen) loosen(p, t);
				this.released.push(p.x / 1000, p.y / 1000, p.z / 1000);
				this.uv.push(k / sides, (t * length) / 130);
				this.colours.push(dye.r, dye.g, dye.b);
				if (i < count) {
					const n = k === sides - 1 ? v - sides + 1 : v + 1;
					this.indices.push(v, n, v + sides, n, n + sides, v + sides);
				}
			}
		}
		return ridge;
	}
	piping(colour: string, points: T.Vector3[], width: number, axis = up) {
		this.sew(
			colour,
			points.map((p) => [p.x, p.y, p.z, width, width]),
			axis,
			6,
			2,
		);
	}
	geometry(flex = false) {
		const g = new T.BufferGeometry();
		g.setIndex(this.indices);
		g.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
		g.setAttribute("color", new T.Float32BufferAttribute(this.colours, 3));
		g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
		g.computeVertexNormals();
		if (flex) {
			g.morphAttributes.position = [
				new T.Float32BufferAttribute(this.released, 3),
			];
		}
		g.computeBoundingSphere();
		return g;
	}
}
function glove(accent: string) {
	const g = new Pattern();
	// Heel, palm and metacarpals. The knuckle line is deliberately arched.
	const seam = g.sew(
		palm,
		[
			[28, -58, 113, 24, 17],
			[25, -45, 97, 32, 22],
			[22, -31, 80, 36, 24],
			[20, -17, 60, 40, 26],
			[24, -7, 42, 43, 24],
			[29, -2, 31, 42, 21],
			[32, 0, 22, 40, 15],
			[33, 0, 15, 37, 11],
			[34, 0, 10, 31, 5],
		],
		up,
		28,
	);
	g.piping(charcoal, seam.slice(5, 20), 1.85);
	g.piping(
		accent,
		seam.slice(5, 20).map((p) => p.add(vec(0, 0.1, 1.35))),
		0.82,
	);
	const flex = (v: T.Vector3, t: number) => {
		// Extend the distal joints and lift the fingertips away from the back of the rim.
		v.x += 26 * t * t;
		v.z -= 17 * t;
	};
	for (const [index, height] of [30, 10, -10, -29].entries()) {
		const end = [0, 5, 2, -6][index],
			r = [10.2, 10.8, 10.4, 9.3][index];
		const shift = index === 0 ? -3 : index === 3 ? -4 : 0;
		const at = (x: number, y: number, z: number, size: number): Section => [
			x + shift,
			height + y,
			z,
			r * size,
			r * size * 1.04,
		];
		g.sew(
			index % 2 === 0 ? palm : "#353940",
			[
				at(30, -3, 27, 1.04),
				at(35, -1, 18, 1.11),
				at(34, 0, 5, 1.02),
				at(31, 0, -12, 0.94),
				at(25, 0, -23, 1),
				at(8, 0, -31, 0.9),
				at(-5, 0, -32, 0.89),
				at(-17, 0, -27, 0.85),
				at(-24, 0, -20 + end, 0.82),
				at(-26, 0, -14 + end, 0.55),
				at(-26, 0, -12 + end, 0.1),
			],
			up,
			16,
			3,
			flex,
		);
		// Reinforced knuckles.
		g.sew(
			charcoal,
			[
				at(36, -2, 25, 0.75),
				at(40, -1, 18, 0.78),
				at(40, 0, 10, 0.65),
				at(38, 0, 5, 0.45),
			],
			up,
			14,
			2,
			(p, t) => flex(p, t * 0.2),
		);
	}
	// Opposed thumb. Its pad rests on the visible face of the rim.
	const thumb = (p: T.Vector3, t: number) => {
		p.x -= t * 10;
		p.z += t * 11;
		p.y += t * 5;
	};
	g.sew(
		[insert, "#30373f"],
		[
			[17, -17, 73, 18, 14],
			[9, -2, 61, 23, 20],
			[1, 11, 52, 21, 19],
			[-11, 21, 44, 16, 15],
			[-19, 31, 37, 14, 13],
			[-23, 41, 33, 12, 12],
			[-26, 49, 29, 12, 11],
			[-27, 55, 26, 10, 9],
			[-28, 59, 25, 7, 6],
			[-28, 61, 24, 3, 3],
			[-28, 61.5, 23, 0.05, 0.05],
		],
		vec(1, 0, 0),
		20,
		3,
		thumb,
	);
	// Contrasting leather reinforcement down the outside of the hand.
	g.sew(charcoal, [
		[41, -35, 87, 20, 5],
		[42, -23, 67, 28, 7],
		[43, -13, 50, 31, 6.1],
		[43, -7, 34, 26, 5],
		[42, -4, 26, 19, 3],
	]);
	g.piping(
		thread,
		[
			vec(40, -9, 91),
			vec(45, 0, 73),
			vec(47, 9, 56),
			vec(47, 14, 41),
			vec(44, 15, 33),
		],
		0.39,
	);
	return g.geometry(true);
}
function jacket(accent: string, sport: boolean) {
	const g = new Pattern();
	const black = "#15191e";
	// A gathered leather wrist, stitched glove closure and rib-knit sleeve.
	g.sew(
		charcoal,
		[
			[0, 0, -16, 28, 21],
			[0, 0, -10, 34, 24],
			[0, 0, -6, 36, 26],
			[0, 0, 1, 33, 25],
			[0, 0, 5, 35, 25],
			[0, 0, 10, 36, 27],
			[0, 0, 23, 36, 28],
		],
		up,
		28,
	);
	g.sew(
		dark,
		[
			[0, 0, 4, 35, 26],
			[0, 0, 6, 37, 28],
			[0, 0, 21, 38, 29],
			[0, 0, 23, 36, 27],
		],
		up,
		32,
	);
	g.sew(
		accent,
		[
			[0, 0, 19, 38, 29],
			[0, 0, 20, 38.6, 29.7],
			[0, 0, 22, 38.6, 29.7],
			[0, 0, 23, 36, 27],
		],
		up,
		32,
		1,
	);
	g.sew(
		black,
		[
			[0, 0, 20, 33, 25],
			[0, 0, 25, 37, 29],
			[0, 0, 53, 39, 33],
			[0, 0, 57, 38, 33],
		],
		up,
		32,
	);
	for (let k = 0; k < 37; k++) {
		const t = (k * Math.PI * 2) / 37;
		g.piping(
			"#2a2d33",
			[
				vec(28 * Math.sin(t), 36 * Math.cos(t), 25),
				vec(33 * Math.sin(t), 39 * Math.cos(t), 52),
			],
			0.87,
		);
	}
	g.sew(
		sport ? "#292d35" : "#374351",
		[
			[0, 0, 41, 33, 32],
			[0, 0, 49, 43, 37],
			[-2, 1, 57, 49, 41],
			[2, 1, 66, 46, 40],
			[0, 0, 75, 47, 41],
			[-2, 0, 84, 53, 44],
			[0, 0, 92, 48, 41],
			[1, 1, 102, 50, 44],
			[0, 0, 137, 55, 47],
			[0, -1, 204, 62, 56],
			[1, 0, 244, 64, 59],
			[1, 0, 330, 66, 64],
			[1, 0, 380, 60, 60],
		],
		up,
		28,
	);
	return g.geometry();
}
// Continue the sleeves back to the shoulder. This part enters the frame
// when the driver reaches across the top of the wheel or looks down.
function upperArm(sport: boolean) {
	const fabric = new Pattern();
	fabric.sew(
		sport ? "#292d35" : "#374351",
		[
			[0, 0, 314, 63, 61],
			[0, 0, 344, 66, 65],
			[0, -3, 366, 68, 67],
			[0, 0, 385, 67, 65],
			[0, 1, 415, 73, 71],
			[0, 4, 511, 79, 75],
			[0, 11, 606, 88, 84],
			[0, 15, 692, 90, 90],
		],
		up,
		24,
	);
	return fabric.geometry();
}
function finish() {
	const n = 128;
	const data = new Uint8Array(n * n * 4);
	let random = 7;
	for (let i = 0; i < data.length; i += 4) {
		random = (random * 16807) % 2147483647;
		const value = 180 + (random % 76);
		data[i] = data[i + 1] = data[i + 2] = value;
		data[i + 3] = 255;
	}
	const thread = new T.DataTexture(data, n, n);
	thread.needsUpdate = true;
	thread.wrapS = thread.wrapT = T.RepeatWrapping;
	thread.magFilter = T.LinearFilter;
	thread.minFilter = T.LinearMipmapLinearFilter;
	thread.generateMipmaps = true;
	return new T.MeshStandardMaterial({
		vertexColors: true,
		map: thread,
		roughness: 0.7,
		metalness: 0.03,
	});
}

export function driverHands(wheel: T.Group, sport: boolean) {
	const root = new T.Group();
	wheel.parent?.add(root);
	root.name = "Driver";
	const accent = sport ? "#e04c33" : "#cf9b46";
	const gloveMesh = glove(accent),
		upper = upperArm(sport),
		sleeveMesh = jacket(accent, sport);
	const surface = finish();
	const hands = [-1, 1].map((side) => {
		const grip = new T.Mesh(gloveMesh, surface);
		grip.scale.x = side;
		const sleeve = new T.Mesh(sleeveMesh, surface);
		sleeve.add(new T.Mesh(upper, surface));
		root.add(grip, sleeve);
		return { side, grip, sleeve };
	});
	const direction = new T.Vector3(),
		z = vec(0, 0, 1);
	let previous = NaN;
	let crossing = false;
	return {
		update(enabled: boolean, handOverHand = false) {
			root.visible = enabled;
			if (
				!enabled ||
				(previous === wheel.rotation.z && crossing === handOverHand)
			)
				return;
			crossing = handOverHand;
			previous = wheel.rotation.z;
			for (const { side, grip, sleeve } of hands) {
				const pose = crossing
					? crossoverPose(previous, side, sport)
					: gripPose(previous, side, sport);
				const { angle, radius, relaxed, tiltOnRim, lift } = pose;
				// Let the open hand skim over the Sport rim's corners. It follows
				// the precise radius and tangent again as the fingers close.
				const reach = crossing
					? radius
					: T.MathUtils.lerp(radius, wheelRadius(sport) + 0.004, relaxed);
				grip.position.set(
					Math.cos(angle) * reach,
					Math.sin(angle) * reach,
					lift,
				);
				const tilt = tiltOnRim - relaxed * Math.sin(tiltOnRim - angle);
				grip.rotation.z = side > 0 ? tilt : tilt - Math.PI;
				if (grip.morphTargetInfluences) grip.morphTargetInfluences[0] = relaxed;
				sleeve.position
					.set(0.025 * side, -0.045, 0.097)
					.applyQuaternion(grip.quaternion)
					.add(grip.position);
				const over = T.MathUtils.smoothstep(
					-side * grip.position.x,
					-0.06,
					0.104,
				);
				const pull = previous * side < 0;
				direction
					.set(
						(0.276 - 0.119 * over) * side,
						-0.232 + 0.6 * sleeve.position.y,
						0.33 + over * (pull ? 0.142 : -0.071),
					)
					.sub(sleeve.position)
					.normalize();
				sleeve.quaternion.setFromUnitVectors(z, direction);
			}
		},
	};
}
