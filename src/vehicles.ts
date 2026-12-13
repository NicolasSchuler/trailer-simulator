import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { estate, indicatorGlow } from "./estate.ts";
import { towBallHeight } from "./head.ts";
import { type Lamps, lamps } from "./lights.ts";
import { trailerProfiles } from "./profile.ts";
import {
	axleOffset,
	body,
	carHalfTrack,
	carTyreRadius,
	type Dimensions,
	standard,
	trailerHalfTrack,
	trailerTyreRadius,
} from "./rig.ts";
import {
	batch,
	box,
	canvasTexture,
	cylinder,
	group,
	keepShared,
	mesh,
	panel,
	rod,
	vec,
} from "./shapes.ts";
import { trailerBodywork } from "./trailer-bodies.ts";

const rubber = new T.MeshStandardMaterial({
	color: "#1e2022",
	roughness: 0.89,
});
// A continuous tyre cap wraps once round the tread. The four rain grooves
// and alternating shoulder sipes turn with the wheel rather than the car.
function treadRubber() {
	const width = 768,
		height = 128;
	const data = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			const shoulder = Math.min(y, height - y);
			const groove = Math.abs(((y + 1) % 24) - 5);
			const notch = (x + 0.72 * shoulder + (y > 64 ? 7 : 0)) % 16;
			const inset =
				(groove < 1.6 && shoulder > 9) ||
				(notch < 2 && shoulder < 22) ||
				(notch < 1 && shoulder > 36);
			const value = inset ? 13 : 35 + 8 * Math.sin(x * 11 + y * 203);
			const i = 4 * (y * width + x);
			data.fill(value, i, i + 3);
			data[i + 3] = 255;
		}
	const map = new T.DataTexture(data, width, height);
	map.needsUpdate = true;
	map.colorSpace = T.SRGBColorSpace;
	map.wrapS = T.RepeatWrapping;
	map.magFilter = T.LinearFilter;
	map.minFilter = T.LinearMipmapLinearFilter;
	map.generateMipmaps = true;
	return new T.MeshStandardMaterial({
		map,
		bumpMap: map,
		bumpScale: 0.0015,
		roughness: 0.88,
	});
}
const tread = treadRubber();
const alloy = new T.MeshStandardMaterial({
	color: "#b8c2c7",
	metalness: 0.59,
	roughness: 0.39,
});
const chrome = new T.MeshStandardMaterial({
	color: "#ced5d8",
	metalness: 0.75,
	roughness: 0.19,
});
const black = "#1a2024";
const bodywork = new T.MeshStandardMaterial({
	color: "#edece5",
	roughness: 0.33,
	metalness: 0.13,
});
const plastic = new T.MeshStandardMaterial({
	color: "#313941",
	roughness: 0.52,
});
const red = new T.MeshStandardMaterial({
	color: "#b31416",
	roughness: 0.28,
	emissive: "#520001",
});
const amber = new T.MeshStandardMaterial({
	color: "#ff9d17",
	roughness: 0.27,
	emissive: "#974400",
});
const shadowTexture = canvasTexture(128, 128, (c) => {
	const f = c.createRadialGradient(64, 64, 1, 64, 64, 64);
	f.addColorStop(0, "rgba(9,11,17,.75)");
	f.addColorStop(0.59, "rgba(12,13,16,.55)");
	f.addColorStop(1, "rgba(25,28,30,0)");
	c.fillStyle = f;
	c.fillRect(0, 0, 128, 128);
});
const shade = new T.MeshBasicMaterial({
	map: shadowTexture,
	transparent: true,
	depthWrite: false,
});
keepShared(
	rubber,
	tread,
	alloy,
	chrome,
	bodywork,
	plastic,
	red,
	amber,
	shade,
	shadowTexture,
);
if (tread.map) keepShared(tread.map);
function shadow(g: T.Group, x: number, z: number, w: number, l: number) {
	panel(g, shade, x, 0.027, z, w, l).rotation.x = -Math.PI / 2;
}

// Merge detail for independently rolling wheels and static trailer parts.
function weld(g: T.Group) {
	const merged = new Map<T.Material, T.BufferGeometry[]>();
	g.updateWorldMatrix(true, true);
	const inverse = g.matrixWorld.clone().invert();
	const pieces: T.Mesh[] = [];
	g.traverse((o) => {
		if (o instanceof T.Mesh && !o.material.map && !Array.isArray(o.material))
			pieces.push(o);
	});
	for (const piece of pieces) {
		const material = piece.material as T.Material;
		const geo = piece.geometry.index
			? piece.geometry.toNonIndexed()
			: piece.geometry.clone();
		geo.deleteAttribute("uv");
		geo.applyMatrix4(
			new T.Matrix4().multiplyMatrices(inverse, piece.matrixWorld),
		);
		const parts = merged.get(material) ?? [];
		parts.push(geo);
		merged.set(material, parts);
		piece.removeFromParent();
	}
	for (const [m, parts] of merged) mesh(g, mergeGeometries(parts), m, 0, 0, 0);
}
function wheelTemplate(isCar: boolean) {
	const g = new T.Group();
	const r = isCar ? carTyreRadius : trailerTyreRadius;
	const w = isCar ? 0.214 : 0.169;
	const rim = isCar ? 0.222 : 0.18;
	function disc(
		mat: T.Material | string,
		rad: number,
		x: number,
		h: number,
		n = 44,
	) {
		cylinder(g, mat, x, 0, 0, rad, h, n).rotation.z = Math.PI / 2;
	}
	function ring(
		mat: T.Material | string,
		rad: number,
		x: number,
		size: number,
	) {
		mesh(g, new T.TorusGeometry(rad, size, 8, 52), mat, x, 0, 0).rotation.y =
			Math.PI / 2;
	}
	// Rounded shoulders, sidewall beads, tread, rim, recessed brake disc and bolts.
	disc(rubber, r, 0, w * 0.81, 60);
	mesh(
		g,
		new T.CylinderGeometry(r + 0.0007, r + 0.0007, w * 0.816, 60, 1, true),
		tread,
		0,
		0,
		0,
	).rotation.z = Math.PI / 2;
	disc(rubber, r - 0.022, 0, w);
	for (const s of [-1, 1]) ring(rubber, r - 0.022, s * (w / 2 - 0.022), 0.022);
	for (let i = 0; i < 4; i++)
		ring("#0c0f11", r - 0.002, (i - 1.5) * w * 0.16, 0.0036);
	ring("#343638", r - 0.041, w / 2, 0.0027);
	ring(rubber, rim + 0.014, w / 2, 0.006);
	for (let i = 0; i < 36; i++) {
		const band = group(g);
		band.rotation.x = (i * Math.PI) / 18;
		box(band, "#2b2e31", w * 0.505, r - 0.057, 0, 0.0014, 0.011, 0.002);
	}
	disc("#363839", rim, w * 0.4, 0.031);
	disc("#5f6468", rim - 0.032, w * 0.413, 0.026);
	ring(chrome, rim - 0.007, w * 0.505, 0.009);
	if (isCar) {
		for (let i = 0; i < 30; i++) {
			const a = (i * Math.PI) / 15;
			discBolt(g, w * 0.476, 0.163 * Math.cos(a), 0.163 * Math.sin(a));
		}
		for (let i = 0; i < 5; i++) {
			const spoke = group(g);
			spoke.rotation.x = i * Math.PI * 0.4;
			for (const s of [-1, 1]) {
				box(
					spoke,
					alloy,
					w * 0.493,
					rim * 0.56,
					s * 0.037,
					0.019,
					0.196,
					0.026,
				).rotation.x = s * 0.312;
			}
		}
	} else {
		disc(alloy, rim - 0.014, w * 0.496, 0.014);
		for (let i = 0; i < 12; i++) {
			const a = (i * Math.PI) / 6;
			cylinder(
				g,
				black,
				w * 0.55,
				0.125 * Math.cos(a),
				0.125 * Math.sin(a),
				0.018,
				0.006,
				12,
			).rotation.z = Math.PI / 2;
		}
		ring(chrome, 0.09, w * 0.54, 0.008);
	}
	disc(alloy, 0.069, w * 0.52, 0.034);
	disc(black, 0.031, w * 0.61, 0.019);
	for (let i = 0; i < 5; i++)
		cylinder(
			g,
			chrome,
			w * 0.636,
			0.048 * Math.cos(i * 1.257),
			0.048 * Math.sin(i * 1.257),
			0.01,
			0.012,
			6,
		).rotation.z = Math.PI / 2;
	weld(g);
	return g;
}
function discBolt(g: T.Group, x: number, y: number, z: number) {
	cylinder(g, "#2a2a2b", x, y, z, 0.004, 0.002, 6).rotation.z = Math.PI / 2;
}
const rimCar = wheelTemplate(true),
	rimBox = wheelTemplate(false);
function rolling(g: T.Group, x: number, z: number, car: boolean) {
	const base = group(g, x, car ? carTyreRadius : trailerTyreRadius, z);
	const hub = (car ? rimCar : rimBox).clone();
	if (x < 0) hub.rotation.y = Math.PI;
	base.add(hub);
	shadow(g, x, z, 0.61, 0.79);
	return base;
}
export function towCar(
	g: T.Group,
	d: Dimensions,
	paint: T.MeshStandardMaterial,
	l: Lamps,
	sprung = g,
	bonnet = sprung,
) {
	estate(sprung, d, paint, l, bonnet);
	const b = body(d);
	const middle = (b.carBack - b.carFront) / 2;
	shadow(g, 0, middle, 3.54, (b.carFront + b.carBack) * 1.44);
	const tow = group(sprung, 0, 0, d.overhang);
	box(tow, black, 0, 0.292, -0.148, 0.109, 0.084, 0.331, 0.019);
	cylinder(tow, black, 0, 0.366, 0, 0.025, 0.126);
	mesh(tow, new T.SphereGeometry(0.03, 20, 14), chrome, 0, towBallHeight, 0);
	return [-1, 1].flatMap((s) => [
		rolling(g, s * carHalfTrack, 0, true),
		rolling(g, s * carHalfTrack, -d.wheelbase, true),
	]);
}
function triangle(g: T.Group, x: number, y: number, z: number) {
	for (const [r, mat, dz] of [
		[0.118, alloy, 0],
		[0.106, red, 0.004],
	] as const) {
		const lens = mesh(
			g,
			new T.CircleGeometry(r, 3, Math.PI / 2),
			mat,
			x,
			y,
			z + dz,
		);
		lens.castShadow = false;
	}
}
function boxDoors(g: T.Group, d: Dimensions, end: number) {
	const w = d.width - 0.06;
	const door = group(g, 0, 0, end - 0.087);
	box(door, black, 0, 1.47, 0.012, w - 0.06, 1.687, 0.036);
	for (const s of [-1, 1]) {
		box(
			door,
			bodywork,
			s * (w / 4 - 0.016),
			1.473,
			0.029,
			w / 2 - 0.044,
			1.643,
			0.027,
		);
		box(door, alloy, s * 0.024, 1.474, 0.05, 0.035, 1.642, 0.017);
		cylinder(door, chrome, s * 0.164, 1.46, 0.079, 0.016, 1.687);
		for (const y of [0.694, 1.174, 1.91, 2.25]) {
			box(door, alloy, s * 0.164, y, 0.074, 0.09, 0.071, 0.047);
			for (const sign of [-1, 1])
				box(
					door,
					black,
					s * 0.164 + sign * 0.032,
					y,
					0.097,
					0.012,
					0.012,
					0.004,
				);
		}
		box(door, alloy, s * 0.21, 1.285, 0.064, 0.26, 0.082, 0.041, 0.013);
		box(door, black, s * 0.26, 1.286, 0.091, 0.149, 0.032, 0.024, 0.009);
		for (const y of [0.848, 1.478, 2.139]) {
			box(door, alloy, s * (w / 2 - 0.113), y, 0.055, 0.235, 0.065, 0.016);
			cylinder(door, chrome, s * (w / 2 - 0.023), y, 0.071, 0.023, 0.118);
			for (let i = 1; i < 4; i++)
				box(
					door,
					black,
					s * (w / 2 - 0.041 - i * 0.05),
					y,
					0.066,
					0.013,
					0.013,
					0.007,
				);
		}
	}
}
function rear(g: T.Group, d: Dimensions, l: Lamps, end: number) {
	const w = d.width - 0.06;
	const door = group(g, 0, 0, end - 0.087);
	box(door, alloy, 0, 0.484, 0.038, w, 0.202, 0.078, 0.012);
	for (const s of [-1, 1]) {
		const x = (w / 2 - 0.22) * s;
		triangle(door, x, 0.77, 0.07);
		const lamp = group(door, x, 0.489, 0.082);
		box(lamp, black, 0, 0, 0, 0.397, 0.169, 0.057, 0.024);
		box(lamp, l.tail, 0, 0.048, 0.03, 0.365, 0.039, 0.018, 0.009);
		const indicator = s < 0 ? l.left : l.right;
		box(lamp, indicator, s * 0.129, -0.018, 0.03, 0.106, 0.08, 0.019, 0.009);
		indicatorGlow(lamp, indicator, vec(s * 0.129, -0.018, 0.043), 0.203, 0.152);
		box(lamp, l.brake, s * 0.008, -0.018, 0.03, 0.122, 0.08, 0.019, 0.009);
		box(lamp, l.reverse, -s * 0.121, -0.018, 0.03, 0.103, 0.08, 0.019, 0.009);
		for (let i = 0; i < 26; i++)
			box(
				lamp,
				"#562324",
				-0.17 + i * 0.0134,
				-0.019,
				0.04,
				0.0012,
				0.078,
				0.002,
			);
		box(door, black, s * 0.32, 0.496, 0.09, 0.052, 0.098, 0.041);
		box(door, l.plate, s * 0.295, 0.496, 0.102, 0.016, 0.075, 0.026);
	}
	box(door, black, -0.443, 0.472, 0.083, 0.162, 0.102, 0.046, 0.016);
	box(door, l.fog, -0.443, 0.472, 0.102, 0.143, 0.078, 0.019, 0.013);
	const plate = canvasTexture(1040, 220, (c) => {
		c.fillStyle = "#fffcf1";
		c.fillRect(0, 0, 1040, 220);
		c.fillStyle = "#194398";
		c.fillRect(0, 0, 98, 220);
		c.fillStyle = "#f9cc3a";
		for (let i = 0; i < 12; i++) {
			c.beginPath();
			c.arc(
				49 + 29 * Math.cos(i * 0.524),
				55 + 29 * Math.sin(i * 0.524),
				4,
				0,
				2 * Math.PI,
			);
			c.fill();
		}
		c.fillStyle = "white";
		c.font = "bold 72px Arial";
		c.fillText("D", 22, 191);
		c.fillStyle = "#11161a";
		c.font = "bold 166px Arial";
		c.fillText("KA", 119, 169, 221);
		c.fillText("TR 820", 453, 169, 564);
		for (const y of [59, 152]) {
			c.beginPath();
			c.arc(389, y, 36, 0, 2 * Math.PI);
			c.fillStyle = y < 100 ? "#9dac7a" : "#c6cfd1";
			c.fill();
			c.stroke();
		}
	});
	box(door, black, 0, 0.491, 0.076, 0.555, 0.138, 0.034, 0.012);
	panel(
		door,
		new T.MeshStandardMaterial({
			map: plate,
			emissiveMap: plate,
			emissive: "#212121",
		}),
		0,
		0.491,
		0.096,
		0.52,
		0.11,
	);
}
function frame(g: T.Group, d: Dimensions) {
	const hitch = group(g, 0, 0, -d.drawbar);
	for (const s of [-1, 1]) {
		const beam = box(hitch, alloy, s * 0.394, 0.435, 1.14, 0.093, 0.118, 1.61);
		beam.rotation.y = s * 0.52;
		for (const z of [0.63, 1.28])
			cylinder(
				hitch,
				chrome,
				s * (z - 0.445) * 0.575,
				0.504,
				z,
				0.017,
				0.024,
				6,
			);
	}
	cylinder(hitch, alloy, 0, 0.443, 0.37, 0.075, 0.52).rotation.x = Math.PI / 2;
	const braked = d.braked ?? trailerProfiles[d.trailerType ?? "box"].d.braked;
	if (braked)
		for (let i = 0; i < 9; i++)
			cylinder(
				hitch,
				black,
				0,
				0.445,
				0.182 + i * 0.017,
				0.072 + i * 0.0016,
				0.013,
			).rotation.x = Math.PI / 2;
	box(hitch, chrome, 0, 0.466, 0.054, 0.096, 0.086, 0.2, 0.031);
	box(hitch, alloy, 0, 0.524, 0.071, 0.041, 0.045, 0.198, 0.016).rotation.x =
		0.34;
	const latch = box(hitch, black, 0, 0.564, -0.009, 0.063, 0.029, 0.124, 0.011);
	box(hitch, "#58a338", 0.036, 0.506, 0.052, 0.014, 0.017, 0.034);
	const jockey = group(hitch, 0.154, 0, 0.592);
	cylinder(jockey, alloy, 0, 0.523, 0, 0.034, 0.587);
	cylinder(jockey, chrome, 0, 0.451, 0, 0.042, 0.163);
	box(jockey, alloy, 0, 0.232, 0.021, 0.129, 0.062, 0.1, 0.017);
	cylinder(jockey, rubber, 0, 0.178, 0.043, 0.09, 0.068, 25).rotation.z =
		Math.PI / 2;
	cylinder(jockey, alloy, 0, 0.178, 0.043, 0.05, 0.071).rotation.z =
		Math.PI / 2;
	box(jockey, chrome, 0.061, 0.814, 0, 0.149, 0.025, 0.02);
	cylinder(jockey, black, 0.116, 0.847, 0, 0.019, 0.097);
	if (braked) {
		rod(
			hitch,
			alloy,
			vec(-0.074, 0.44, 0.535),
			vec(-0.12, 0.716, 0.262),
			0.021,
		);
		rod(
			hitch,
			black,
			vec(-0.112, 0.667, 0.311),
			vec(-0.146, 0.746, 0.192),
			0.028,
		);
	}
	const cables: T.Mesh[] = [];
	for (const s of [-1, 1]) {
		const curve = new T.CatmullRomCurve3([
			vec(s * 0.09, 0.447, 0.487),
			vec(s * 0.14, 0.249, 0.224),
			vec(s * 0.148, 0.263, -0.029),
			vec(s * 0.123, 0.357, -0.163),
		]);
		cables.push(
			mesh(
				hitch,
				new T.TubeGeometry(curve, 24, s < 0 ? 0.008 : 0.013, 8),
				s < 0 ? "#d82c18" : black,
				0,
				0,
				0,
			),
		);
	}
	return (
		raised: boolean,
		joined: boolean,
		plugged: boolean,
		cable: boolean,
		open: boolean,
	) => {
		hitch.position.y = joined ? 0 : 0.076;
		jockey.position.y = raised ? 0 : -0.087 - hitch.position.y;
		latch.rotation.x = open ? -0.85 : 0.31;
		latch.position.y = open ? 0.606 : 0.564;
		cables[0].visible = cable;
		cables[1].visible = plugged;
	};
}
function sideRail(
	g: T.Group,
	x: number,
	s: number,
	y: number,
	f: number,
	z: number,
	length: number,
) {
	box(
		g,
		alloy,
		x,
		y,
		z - 0.017,
		0.059,
		y < 1 ? 0.139 : 0.078,
		length - 0.014,
		0.012,
	);
	for (const yOffset of [-0.025, 0.025])
		box(
			g,
			chrome,
			x + s * 0.028,
			y + yOffset,
			z - 0.016,
			0.008,
			0.008,
			length - 0.057,
		);
	for (let i = 0; i <= 12; i++)
		cylinder(
			g,
			plastic,
			x + s * 0.031,
			y,
			f + 0.11 + ((length - 0.22) * i) / 12,
			0.007,
			0.006,
			8,
		).rotation.z = Math.PI / 2;
}
function closedBox(g: T.Group, d: Dimensions, l: Lamps) {
	const b = body(d),
		f = -b.boxFront,
		e = b.boxBack,
		length = e - f,
		z = (f + e) / 2;
	const w = d.width - 0.096;
	box(g, bodywork, 0, 1.473, z - 0.029, w, 1.73, length - 0.111, 0.024);
	for (const t of [f + 0.039, e - 0.065]) {
		for (const h of [0.601, 2.341])
			box(g, alloy, 0, h, t, w + 0.05, 0.081, 0.065, 0.011);
		for (const s of [-1, 1]) {
			const x = s * (w / 2 - 0.009);
			box(g, alloy, x, 1.464, t, 0.085, 1.822, 0.083, 0.013);
			box(g, chrome, x + s * 0.041, 1.476, t, 0.004, 1.723, 0.009);
			box(g, black, x, 2.295, t, 0.09, 0.081, 0.098);
			box(
				g,
				t > z ? l.tail : l.position,
				x,
				2.295,
				t + (t > z ? 0.05 : -0.05),
				0.074,
				0.049,
				0.015,
			);
			if (t < z) {
				box(g, black, x, 0.696, t - 0.036, 0.098, 0.085, 0.043);
				box(g, l.position, x, 0.696, t - 0.057, 0.087, 0.064, 0.014);
				box(g, chrome, x * 0.88, 0.688, t - 0.049, 0.078, 0.061, 0.018);
			}
		}
	}
	for (const s of [-1, 1]) {
		const x = (s * w) / 2;
		sideRail(g, x, s, 2.34, f, z, length);
		// Forged seam channels and a navy / amber reflective livery.
		for (let i = 0; i <= 4; i++) {
			const t = f + 0.103 + (i * (length - 0.201)) / 4;
			box(g, "#cfd1cc", x, 1.467, t, 0.004, 1.644, 0.011);
			for (const y of [0.92, 1.307, 1.79, 2.142])
				cylinder(g, alloy, x + s * 0.004, y, t, 0.008, 0.006, 8).rotation.z =
					Math.PI / 2;
		}
		const livery = canvasTexture(1536, 704, (c) => {
			const stripe = (color: string, y: number, h: number) => {
				c.fillStyle = color;
				c.beginPath();
				c.moveTo(0, y);
				c.lineTo(946, y);
				c.lineTo(1030, y - 57);
				c.lineTo(1536, y - 57);
				c.lineTo(1536, y + h - 57);
				c.lineTo(1040, y + h - 57);
				c.lineTo(956, y + h);
				c.lineTo(0, y + h);
				c.fill();
			};
			stripe("#22374a", 524, 69);
			stripe("#eda634", 603, 13);
			c.fillStyle = "#31465a";
			c.font = "italic 800 59px Arial";
			c.fillText("RANGIERPLATZ", 94, 179);
			c.fillStyle = "#cc8321";
			c.fillRect(96, 198, 103, 7);
			c.fillStyle = "#687883";
			c.font = "600 28px Arial";
			c.fillText("FAHRSCHULE", 95, 248);
			c.fillStyle = "#e7e8e8";
			c.font = "bold 32px Arial";
			c.fillText("BE", 1373, 512);
		});
		const mat = new T.MeshStandardMaterial({
			map: livery,
			transparent: true,
			alphaTest: 0.5,
			roughness: 0.42,
		});
		panel(
			g,
			mat,
			x + s * 0.006,
			1.479,
			z - 0.02,
			length - 0.21,
			1.605,
		).rotation.y = (s * Math.PI) / 2;
	}
	boxDoors(g, d, e);
}
function trailer(g: T.Group, d: Dimensions, l: Lamps, chassis: T.Group) {
	const b = body(d),
		f = -b.boxFront,
		e = b.boxBack,
		length = e - f,
		z = (f + e) / 2;
	const w = d.width - 0.096;
	shadow(chassis, 0, z, w * 1.78, length * 1.72);
	box(g, plastic, 0, 0.493, z, w - 0.47, 0.144, length - 0.12);
	const span = axleOffset(d);
	for (const axle of span ? [-span, span] : [0])
		cylinder(chassis, black, 0, 0.306, axle, 0.061, w - 0.191).rotation.z =
			Math.PI / 2;
	for (const s of [-1, 1]) {
		const x = (s * w) / 2;
		for (let j = 0; j < 4; j++)
			box(
				g,
				alloy,
				s * (w / 2 - 0.254),
				0.508,
				f + 0.287 + (j * (length - 0.58)) / 3,
				0.14,
				0.162,
				0.048,
			);
		sideRail(g, x, s, 0.579, f, z, length);
		for (const t of [f + 0.104, e - 0.123]) {
			box(g, black, x + s * 0.023, 0.592, t, 0.027, 0.077, 0.131, 0.011);
			box(g, l.side, x + s * 0.038, 0.593, t, 0.013, 0.051, 0.103, 0.006);
			cylinder(g, amber, x + s * 0.012, 0.781, t, 0.044, 0.023, 24).rotation.z =
				Math.PI / 2;
		}
		// Moulded guards over the wheels. A recessed orange lens marks the axle.
		for (const rear of [-1, 1]) {
			const part = group(g, x - s * 0.081, 0.529, rear * (0.337 + span));
			part.rotation.x = rear * 0.922;
			box(part, plastic, 0, 0, 0, 0.25, 0.057, 0.465, 0.025);
			box(part, black, s * 0.101, -0.032, 0, 0.039, 0.118, 0.461, 0.012);
			box(part, alloy, s * 0.112, 0.029, 0, 0.019, 0.012, 0.41);
		}
		box(
			g,
			plastic,
			x - s * 0.084,
			0.711,
			0,
			0.259,
			0.07,
			0.456 + 2 * span,
			0.024,
		);
		box(
			g,
			black,
			x + s * 0.016,
			0.684,
			0,
			0.057,
			0.095,
			0.47 + 2 * span,
			0.013,
		);
		box(g, amber, x + s * 0.045, 0.687, 0, 0.008, 0.043, 0.127);
		box(g, rubber, x - s * 0.068, 0.255, 0.472 + span, 0.203, 0.282, 0.018);
		// Ribbed polypropylene flaps and a riveted retaining plate.
		for (let k = -4; k <= 4; k++)
			box(
				g,
				"#2b2e31",
				x - s * 0.068 + k * 0.019,
				0.212,
				0.482 + span,
				0.007,
				0.176,
				0.004,
			);
		box(g, alloy, x - s * 0.068, 0.327, 0.485 + span, 0.192, 0.032, 0.006);
		for (const j of [-1, 0, 1])
			cylinder(
				g,
				black,
				x - s * 0.068 + j * 0.072,
				0.327,
				0.492 + span,
				0.006,
				0.008,
				8,
			).rotation.x = Math.PI / 2;
		// Folding rings on each chassis rail, behind the rounded guard.
		for (const t of [f + 0.25, e - 0.25]) {
			const tie = group(g, x - s * 0.015, 0.484, t);
			rod(tie, alloy, vec(0, 0.026, -0.074), vec(0, 0.026, 0.074), 0.012);
			mesh(
				tie,
				new T.TorusGeometry(0.051, 0.007, 6, 16),
				chrome,
				0,
				-0.013,
				0,
			).rotation.y = Math.PI / 2;
		}
	}

	const height = d.height ?? trailerProfiles[d.trailerType ?? "box"].d.height;
	if (!d.trailerType || d.trailerType === "box") {
		const shell = group(g);
		shell.scale.y = (height - 0.6) / (2.3815 - 0.6);
		shell.position.y = 0.6 * (1 - shell.scale.y);
		closedBox(shell, d, l);
	} else {
		trailerBodywork(g, d, l, height);
	}
	rear(g, d, l, e);
	weld(g);
}
export function parkingModel() {
	const parked = new T.Group();
	const paint = new T.MeshStandardMaterial({
		color: "#b2c2d0",
		metalness: 0.42,
		roughness: 0.22,
	});
	towCar(parked, standard, paint, lamps());
	return { parked, paint };
}
export function vehicles(scene: T.Scene, d: Dimensions) {
	const tractor = group(scene),
		boxTrailer = group(scene);
	const carLamps = lamps(),
		trailerLamps = lamps();
	// Smoked amber lenses darken between flashes. Steady marker lamps
	// and the parked cars retain their own materials.
	for (const bank of [carLamps, trailerLamps]) {
		for (const lens of [bank.left, bank.right]) {
			lens.color.set("#713509");
			lens.emissive.set("#ff9105");
			lens.roughness = 0.29;
		}
	}
	const paint = new T.MeshPhysicalMaterial({
		color: "#354c60",
		metalness: 0.49,
		roughness: 0.28,
		clearcoat: 0.78,
		clearcoatRoughness: 0.144,
	});
	// Body-space shading stays anchored to the panels through turns. Restrict
	// dried spray to the lower sill and to the zone behind the wheel arches.
	paint.onBeforeCompile = (shader) => {
		shader.vertexShader = `varying vec3 panelPosition;
		${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\npanelPosition=position;")}`;
		shader.fragmentShader = `varying vec3 panelPosition;
		${shader.fragmentShader.replace(
			"#include <color_fragment>",
			`#include <color_fragment>
		  vec3 grain=fract(floor(panelPosition*410.)*vec3(.1031,.11369,.13787));
		  grain+=dot(grain,grain.yzx+19.19);
		  float dust=fract((grain.x+grain.y)*grain.z);
		  float spray=(1.-smoothstep(.21,.59,panelPosition.y))*smoothstep(.6,.9,abs(panelPosition.x));
		  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.157,.131,.101),spray*(.19+.23*dust));`,
		)}`;
	};
	// Axles, wheel contact patches and ground shadows stay on the road.
	const carBody = group(tractor),
		trailerBody = group(boxTrailer);
	// Keep the bonnet visible through the windscreen, even while the
	// rest of the exterior model is hidden from the driver's eyes.
	const bonnet = group(scene);
	const wheelsCar = towCar(tractor, d, paint, carLamps, carBody, bonnet);
	trailer(trailerBody, d, trailerLamps, boxTrailer);
	batch(trailerBody);
	const hitch = frame(trailerBody, d);
	const span = axleOffset(d);
	const wheels = (span ? [-span, span] : [0]).flatMap((z) =>
		[-1, 1].map((side) =>
			rolling(boxTrailer, side * trailerHalfTrack(d), z, false),
		),
	);
	return {
		tractor,
		boxTrailer,
		carBody,
		bonnet,
		trailerBody,
		wheels,
		wheelsCar,
		hitch,
		paint,
		carLamps,
		trailerLamps,
	};
}
