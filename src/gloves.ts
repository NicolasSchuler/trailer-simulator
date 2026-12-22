import * as T from "three";

// The driver's gloves and sleeves, sewn from cross sections.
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
export function glove(accent: string) {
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
export function jacket(accent: string, sport: boolean) {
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
export function upperArm(sport: boolean) {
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
// Knitted fabric and leather in one material, coloured by the patterns.
export function fabric() {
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
