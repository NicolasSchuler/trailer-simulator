import * as T from "three";
import { coffeeGlass } from "./coffee.ts";
import { weld } from "./finishes.ts";
import { driverHands } from "./hands.ts";
import { steeringColumn, wheelRadius } from "./head.ts";
import { driveDisplay, instruments } from "./instruments.ts";
import type { Paint } from "./shapes.ts";
import {
	box,
	canvasTexture,
	cylinder,
	grain,
	group,
	mesh,
	panel,
	rod,
	vec,
} from "./shapes.ts";

const shadow = "#090b0e",
	black = "#14181d",
	graphite = "#31353b";
const metal = new T.MeshStandardMaterial({
	color: "#c7cdd2",
	metalness: 0.45,
	roughness: 0.27,
});
const chrome = new T.MeshStandardMaterial({
	color: "#e4eaed",
	metalness: 0.78,
	roughness: 0.13,
});
const plastic = new T.MeshStandardMaterial({
	map: grain("#252a30", 12),
	roughness: 0.77,
});
const lacquer = new T.MeshStandardMaterial({
	color: "#14191e",
	roughness: 0.18,
	metalness: 0.21,
});
const texture = grain("#858585", 98);
texture.repeat.set(3, 1);
const grip = new T.MeshStandardMaterial({
	map: grain("#292c30", 18),
	bumpMap: texture,
	bumpScale: 0.00028,
	roughness: 0.58,
});
const leather = new T.MeshStandardMaterial({
	map: grain("#212326", 13),
	bumpMap: texture,
	bumpScale: 0.00015,
	roughness: 0.68,
});
// Pebbled leather with rows of pin perforations on the outer grips.
const perforations = canvasTexture(512, 256, (c) => {
	c.fillStyle = "#393c41";
	c.fillRect(0, 0, 512, 256);
	for (let i = 0; i < 32; i++)
		for (let j = 0; j < 24; j++) {
			const x = 16 * i + 4 + 8 * (j % 2),
				y = ((j + 0.5) * 256) / 24;
			c.fillStyle = "#686b70";
			c.beginPath();
			c.arc(x, y + 1, 2.1, 0, 2 * Math.PI);
			c.fill();
			c.fillStyle = "#121217";
			c.beginPath();
			c.arc(x, y, 2, 0, 2 * Math.PI);
			c.fill();
		}
});
perforations.wrapS = perforations.wrapT = T.RepeatWrapping;
perforations.repeat.set(2, 1.5);
const insert = new T.MeshStandardMaterial({
	map: perforations,
	bumpMap: perforations,
	bumpScale: 0.001,
	roughness: 0.64,
});
const red = "#ca3527";
function carbon() {
	const grain = canvasTexture(512, 256, (c) => {
		c.fillStyle = "#16171a";
		c.fillRect(0, 0, 512, 256);
		for (let i = 0; i < 64; i++)
			for (let j = 0; j < 32; j++) {
				c.fillStyle = (i + j) % 4 < 2 ? "#383c40" : "#23272a";
				c.fillRect(i * 8, j * 8, 7.3, 7.6);
			}
	});
	grain.wrapS = grain.wrapT = T.RepeatWrapping;
	grain.repeat.set(4, 1);
	return new T.MeshStandardMaterial({
		map: grain,
		metalness: 0.2,
		roughness: 0.32,
	});
}
function tube(
	parent: T.Group,
	col: Paint,
	path: T.Vector3[],
	r: number,
	closed = false,
) {
	const curve = new T.CatmullRomCurve3(path, closed);
	return mesh(
		parent,
		new T.TubeGeometry(curve, Math.max(16, path.length * 2), r, 10, closed),
		col,
		0,
		0,
		0,
	);
}
function face(
	parent: T.Group,
	col: Paint,
	x: number,
	y: number,
	z: number,
	r: number,
	d: number,
) {
	const part = cylinder(parent, col, x, y, z, r, d, 48);
	part.rotation.x = Math.PI / 2;
	return part;
}
function stitched(
	parent: T.Group,
	col: Paint,
	path: T.Vector3[],
	spacing = 0.006,
) {
	const line = new T.CatmullRomCurve3(path);
	const n = Math.ceil(line.getLength() / spacing);
	for (let i = 0; i < n; i++)
		rod(
			parent,
			col,
			line.getPointAt(i / n),
			line.getPointAt((i + 0.61) / n),
			0.00056,
			5,
		);
}
function bevel(
	g: T.Group,
	color: Paint,
	outline: number[][],
	z: number,
	depth: number,
	amount: number,
) {
	const path = new T.Shape();
	for (const [i, [x, y]] of outline.entries()) {
		if (i) path.lineTo(x, y);
		else path.moveTo(x, y);
	}
	path.closePath();
	const geo = new T.ExtrudeGeometry(path, {
		depth,
		bevelSegments: 4,
		bevelSize: amount,
		bevelThickness: amount,
	});
	return mesh(g, geo, color, 0, 0, z);
}
function emblem(w: T.Group, sport: boolean, z: number) {
	const badge = canvasTexture(384, 384, (c) => {
		const g = c.createLinearGradient(0, 47, 0, 322);
		for (const [i, tone] of [
			"#fbfcff",
			"#b3bdc7",
			"#edf1f8",
			"#808991",
			"#b4c3ce",
		].entries())
			g.addColorStop(i * 0.25, tone);
		c.fillStyle = sport ? "#861c15" : "#161a20";
		c.fillRect(0, 0, 384, 384);
		c.strokeStyle = g;
		c.lineWidth = 15;
		c.beginPath();
		c.arc(192, 192, 178, 0, Math.PI * 2);
		c.stroke();
		c.lineWidth = 24;
		c.beginPath();
		c.moveTo(73, 245);
		c.lineTo(156, 109);
		c.lineTo(242, 245);
		c.lineTo(175, 245);
		c.stroke();
		c.beginPath();
		c.moveTo(222, 108);
		c.lineTo(307, 245);
		c.stroke();
	});
	face(w, black, 0, 0, z, 0.029, 0.006);
	mesh(
		w,
		new T.CircleGeometry(0.0265, 48),
		new T.MeshBasicMaterial({ map: badge }),
		0,
		0,
		z + 0.0032,
	);
	const lettering = canvasTexture(256, 48, (c) => {
		c.fillStyle = "#505359";
		c.font = "bold 34px Arial";
		c.fillText("A I R B A G", 29, 39);
	});
	panel(
		w,
		new T.MeshBasicMaterial({ map: lettering, transparent: true }),
		0,
		-0.041,
		z + 0.0002,
		0.047,
		0.009,
	);
}
function wheelControls(parent: T.Group, side: number, sport: boolean) {
	const controls = group(parent, side * 0.116, -0.001, 0.01);
	controls.rotation.z = side * 0.071;
	box(controls, shadow, 0, 0, 0, 0.077, 0.048, 0.014, 0.006);
	const map = canvasTexture(480, 290, (c) => {
		c.fillStyle = "#14171b";
		c.fillRect(0, 0, 480, 290);
		const labels =
			side < 0
				? ["SET", "+", "RES", "LIM", "−", "0"]
				: ["‹", "OK", "›", "−", "VOL", "+"];
		for (let i = 0; i < 6; i++) {
			const x = (i % 3) * 160,
				y = i >= 3 ? 145 : 0;
			const bg = c.createLinearGradient(x, y, x, y + 135);
			bg.addColorStop(0, "#444a4f");
			bg.addColorStop(0.15, "#272c31");
			bg.addColorStop(1, "#14171a");
			c.fillStyle = bg;
			c.beginPath();
			c.roundRect(x + 4, y + 3, 151, 134, 17);
			c.fill();
			c.font = labels[i].length > 1 ? "bold 45px Arial" : "bold 78px Arial";
			c.fillStyle = "#d3d8dc";
			c.textAlign = "center";
			c.textBaseline = "middle";
			c.fillText(labels[i], x + 79, y + 75);
		}
	});
	panel(
		controls,
		new T.MeshStandardMaterial({ map, roughness: 0.3 }),
		0,
		0,
		0.0071,
		0.073,
		0.043,
	);
	box(controls, sport ? red : metal, 0, -0.0242, 0.001, 0.064, 0.002, 0.006);
}
function wheel(parent: T.Group, sport: boolean) {
	const shaft = steeringColumn();
	parent.add(shaft);
	const w = group(shaft);
	const radius = wheelRadius(sport);
	const tubeRadius = sport ? 0.022 : 0.0204;
	const stitch = sport ? "#ce4435" : "#989899";
	const point = (t: number, r = radius, z = 0) =>
		vec(
			r * Math.cos(t),
			r * (sport ? Math.max(-0.835, Math.sin(t)) : Math.sin(t)),
			z,
		);
	const ring = (
		r: number,
		size: number,
		color: Paint,
		z: number,
		start: number = 0,
		end: number = 2 * Math.PI,
	) => {
		const closed = start === 0 && end === 2 * Math.PI;
		const n = Math.max(9, Math.ceil((end - start) * 16));
		tube(
			w,
			color,
			Array.from({ length: closed ? n : n + 1 }, (_, i) =>
				point(start + ((end - start) * i) / n, r, z),
			),
			size,
			closed,
		);
	};
	ring(radius, tubeRadius, grip, 0);
	ring(radius - 0.0155, 0.0012, shadow, 0.0139);
	for (const sign of [-1, 1]) {
		const a = sign < 0 ? Math.PI : 0;
		ring(
			radius - 0.001,
			tubeRadius + 0.0015,
			insert,
			0.001,
			a - 0.55,
			a + 0.55,
		);
		for (const t of [a - 0.55, a + 0.55]) {
			const cut = mesh(
				w,
				new T.TorusGeometry(tubeRadius + 0.0017, 0.00082, 6, 36),
				shadow,
				0,
				0,
				0,
			);
			cut.position.copy(point(t, radius - 0.001, 0.001));
			cut.rotation.set(Math.PI / 2, 0, t, "ZXY");
		}
		const gripBase = group(w, sign * 0.154, 0.017, -0.003);
		gripBase.rotation.z = 0.23 * sign;
		box(gripBase, leather, 0, 0, 0, 0.037, 0.089, 0.041, 0.018);
		box(
			gripBase,
			leather,
			-sign * 0.009,
			0.017,
			-0.004,
			0.034,
			0.052,
			0.04,
			0.016,
		);
		const outer = group(w);
		outer.rotation.z = sign * 0.11;
		box(
			outer,
			sport ? lacquer : metal,
			sign * 0.113,
			-0.022,
			-0.007,
			0.115,
			0.058,
			0.027,
			0.014,
		);
		box(outer, black, sign * 0.115, -0.017, 0.001, 0.101, 0.054, 0.019, 0.009);
		wheelControls(w, sign, sport);
		const under = group(w, sign * 0.035, -0.106, -0.008);
		under.rotation.z = -sign * 0.228;
		box(
			under,
			sport ? lacquer : metal,
			0,
			0,
			0,
			0.032,
			sport ? 0.11 : 0.154,
			0.022,
			0.01,
		);
		box(
			under,
			sport ? red : shadow,
			-sign * 0.005,
			0,
			0.006,
			0.02,
			sport ? 0.11 : 0.154,
			0.02,
			0.008,
		);
		if (sport) {
			const paddle = group(w, sign * 0.123, 0.024, -0.045);
			paddle.rotation.z = sign * 0.18;
			box(paddle, metal, 0, 0, 0, 0.027, 0.111, 0.008, 0.003);
			box(paddle, graphite, 0, 0, 0.003, 0.024, 0.108, 0.006, 0.003);
			box(paddle, chrome, 0, 0.038, 0.006, 0.017, 0.002, 0.002);
			if (sign === 1) box(paddle, chrome, 0, 0.038, 0.006, 0.002, 0.017, 0.002);
			face(w, shadow, sign * 0.089, -0.045, 0.007, 0.015, 0.013);
			face(
				w,
				sign === 1 ? red : metal,
				sign * 0.089,
				-0.045,
				0.014,
				0.012,
				0.006,
			);
			box(w, "#f1f0eb", sign * 0.089, -0.045, 0.018, 0.002, 0.01, 0.001);
		}
	}
	for (let i = 0; i < 192; i++) {
		const t = (i * Math.PI) / 96;
		const offset = Math.abs(Math.cos(t)) > 0.854 ? 0.0034 : 0;
		rod(
			w,
			stitch,
			point(t, radius - 0.014 - offset, 0.0154),
			point(t + 0.019, radius - 0.0118 - offset, 0.0176),
			0.00065,
			5,
		);
	}
	ring(radius, tubeRadius + 0.0004, sport ? red : "#efb748", 0, 1.534, 1.608);
	if (sport) {
		face(w, metal, 0, 0, -0.01, 0.067, 0.046);
		face(w, shadow, 0, 0, 0.004, 0.064, 0.031);
		face(w, leather, 0, 0, 0.013, 0.061, 0.03);
		ring(0.057, 0.0008, red, 0.0285);
		emblem(w, true, 0.029);
	} else {
		const outline = [
			[-0.071, 0.032],
			[-0.051, 0.045],
			[0.051, 0.045],
			[0.071, 0.032],
			[0.074, -0.014],
			[0.045, -0.061],
			[0.022, -0.073],
			[-0.022, -0.073],
			[-0.045, -0.061],
			[-0.074, -0.014],
		];
		bevel(w, black, outline, -0.015, 0.026, 0.014);
		bevel(w, graphite, outline, 0.002, 0.019, 0.011);
		emblem(w, false, 0.032);
	}
	weld(w, { spinning: true });
	return w;
}
function vent(
	g: T.Group,
	x: number,
	y: number,
	z: number,
	width: number,
	sport: boolean,
) {
	const v = group(g, x, y, z);
	v.rotation.x = -0.146;
	if (sport) {
		const r = width * 0.418;
		face(v, shadow, 0, 0, -0.008, r + 0.006, 0.032);
		face(v, metal, 0, 0, 0.002, r, 0.017);
		face(v, black, 0, 0, 0.01, r - 0.004, 0.013);
		mesh(v, new T.TorusGeometry(r - 0.008, 0.002, 8, 44), red, 0, 0, 0.015);
		for (let i = 0; i < 12; i++) {
			const f = group(v);
			f.rotation.z = (i * Math.PI) / 6;
			box(f, graphite, 0, r * 0.48, 0.017, 0.006, r * 0.66, 0.011).rotation.y =
				0.43;
		}
		face(v, metal, 0, 0, 0.019, 0.018, 0.012);
		face(v, lacquer, 0, 0, 0.024, 0.016, 0.005);
		return;
	}
	box(v, shadow, 0, 0, -0.014, width + 0.014, 0.102, 0.049, 0.022);
	box(v, metal, 0, 0, -0.01, width, 0.091, 0.042, 0.016);
	box(v, shadow, 0, 0, -0.003, width - 0.009, 0.082, 0.037, 0.014);
	for (let i = 0; i < 5; i++) {
		box(
			v,
			graphite,
			0,
			0.028 - i * 0.014,
			0.015,
			width - 0.023,
			0.004,
			0.011,
		).rotation.x = 0.175;
		box(
			v,
			"#616367",
			0,
			0.029 - i * 0.014,
			0.0206,
			width - 0.023,
			0.0012,
			0.001,
		);
	}
	box(v, black, 0, 0, 0.021, 0.044, 0.012, 0.01, 0.004);
	box(v, chrome, 0, 0.002, 0.026, 0.041, 0.005, 0.003);
}
function consoleStack(g: T.Group, sport: boolean) {
	const centre = group(g, 0.406, -0.46, -0.701);
	centre.rotation.x = -0.215;
	centre.rotation.y = -0.14;
	box(centre, black, 0, -0.124, -0.026, 0.386, 0.563, 0.165, 0.053);
	box(
		centre,
		sport ? lacquer : graphite,
		0,
		-0.103,
		0.022,
		0.372,
		0.493,
		0.091,
		0.026,
	);
	vent(centre, -0.09, 0.075, 0.068, 0.15, sport);
	vent(centre, 0.09, 0.075, 0.068, 0.15, sport);
	box(centre, black, 0, 0.07, 0.07, 0.025, 0.049, 0.013, 0.005);
	for (const sign of [-1, 1])
		rod(
			centre,
			red,
			vec(0, 0.08, 0.077),
			vec(0.009 * sign, 0.064, 0.077),
			0.0014,
		);
	box(centre, red, 0, 0.064, 0.077, 0.019, 0.002, 0.001);
	box(centre, shadow, 0, -0.091, 0.066, 0.329, 0.186, 0.027, 0.011);
	for (const x of [-0.11, 0, 0.11]) {
		face(centre, metal, x, -0.246, 0.076, 0.042, 0.032);
		face(centre, black, x, -0.246, 0.09, 0.038, 0.019);
		box(centre, "#d7e1eb", x, -0.215, 0.1, 0.002, 0.01, 0.001);
	}
	return driveDisplay(centre, sport);
}

function dashboard(root: T.Group, sport: boolean) {
	const fascia = sport ? carbon() : graphite;
	const stitch = sport ? "#ee5546" : "#c2b9ae";
	box(root, plastic, 0.386, -0.581, -1.03, 1.827, 0.563, 0.53, 0.069);
	box(root, black, 0.39, -0.674, -0.87, 1.808, 0.49, 0.43, 0.077);
	for (const side of [-1, 1]) {
		const size = side === -1 ? 0.319 : 1.074;
		const cx = side * (0.205 + size / 2);
		box(root, grip, cx, -0.412, -0.864, size, 0.218, 0.314, 0.048);
		box(root, fascia, cx, -0.435, -0.721, size, 0.128, 0.071, 0.02);
		box(root, metal, cx, -0.496, -0.691, size, 0.007, 0.014);
		box(root, sport ? red : "#7590a4", cx, -0.49, -0.69, size, 0.002, 0.017);
		stitched(root, stitch, [
			vec(cx - size / 2, -0.357, -0.7068),
			vec(cx, -0.357, -0.7068),
			vec(cx + size / 2, -0.357, -0.7068),
		]);
		// Twin French seams follow the shoulder of each padded dash panel.
		for (const y of [-0.333, -0.341]) {
			const z = -0.712 + 0.005 * (y < -0.34 ? 1 : 0);
			stitched(
				root,
				stitch,
				[
					vec(cx - size / 2 + 0.03, y, z),
					vec(cx, y, z + 0.001),
					vec(cx + size / 2 - 0.03, y, z),
				],
				0.0078,
			);
		}
	}
	for (const x of [-0.339, 1.12]) vent(root, x, -0.427, -0.689, 0.149, sport);
	// Vary the brow's cross section to let its two shoulders flow into the dash.
	const path = [
		[-0.26, -0.401],
		[-0.235, -0.307],
		[-0.19, -0.248],
		[-0.12, -0.223],
		[0, -0.214],
		[0.12, -0.223],
		[0.19, -0.248],
		[0.235, -0.307],
		[0.26, -0.401],
	];
	const lip = path.map(([x, y]) => vec(x, y, -0.747 - 0.031 * Math.cos(x * 7)));
	const edge = new T.CatmullRomCurve3(lip).getPoints(52);
	const vertices: number[] = [],
		uvs: number[] = [],
		indices: number[] = [];
	edge.forEach((v, i) => {
		const row = i * 4;
		const u = i / Math.max(1, edge.length - 1);
		vertices.push(
			v.x,
			-0.394,
			v.z - 0.013,
			v.x,
			v.y,
			v.z,
			v.x,
			v.y - 0.018,
			-0.902,
			v.x,
			-0.317,
			-1.149,
		);
		uvs.push(u, 0, u, 0.33, u, 0.67, u, 1);
		if (i > 0)
			for (let k = row; k < row + 3; k++)
				indices.push(k - 4, k, k + 1, k - 4, k + 1, k - 3);
	});
	const cowling = new T.BufferGeometry();
	cowling.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
	cowling.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
	cowling.setIndex(indices);
	cowling.computeVertexNormals();
	const surface = plastic.clone();
	surface.side = T.DoubleSide;
	mesh(root, cowling, surface, 0, 0, 0);
	tube(root, leather, lip, 0.011);
	stitched(
		root,
		stitch,
		lip.map((p) => p.clone().add(vec(0, 0.005, 0.0096))),
	);
	stitched(
		root,
		stitch,
		lip.map((p) => p.clone().add(vec(0, -0.0048, 0.0099))),
		0.0065,
	);
	box(root, black, 0, -0.481, -0.727, 0.453, 0.104, 0.158, 0.046);
	for (let i = -1; i <= 1; i += 2) {
		rod(
			root,
			black,
			vec(i * 0.071, -0.4, -0.675),
			vec(i * 0.223, -0.367, -0.623),
			0.011,
		);
		const lever = group(root, i * 0.213, -0.367, -0.624);
		lever.rotation.z = i * 0.145;
		box(lever, black, 0, 0, 0, 0.088, 0.032, 0.037, 0.014);
		for (let n = 0; n < 3; n++)
			box(lever, graphite, i * (0.022 + n * 0.004), 0, 0, 0.002, 0.033, 0.038);
		const text = canvasTexture(256, 80, (c) => {
			c.font = "bold 57px Arial";
			c.fillStyle = "#d6dada";
			c.fillText(i === 1 ? "AUTO" : "L    R", 15, 61);
		});
		panel(
			lever,
			new T.MeshBasicMaterial({ map: text, transparent: true }),
			-i * 0.004,
			0,
			0.019,
			0.041,
			0.012,
		);
	}
	return consoleStack(root, sport);
}
function pedals(scene: T.Scene, sport: boolean) {
	const root = group(scene);
	const levers = [-0.146, -0.024, 0.127].map((x, i) => {
		const brake = i === 1;
		const lever = group(root, x, -0.785, -0.785);
		const pedal = group(lever, 0, -0.153, 0.055);
		pedal.rotation.x = -0.44;
		const width = brake ? 0.104 : 0.067;
		box(pedal, black, 0, 0.079, -0.031, 0.025, 0.168, 0.027);
		box(
			pedal,
			sport ? metal : graphite,
			0,
			0,
			0,
			width,
			i === 2 ? 0.128 : 0.081,
			0.017,
			0.006,
		);
		const rows = i === 2 ? 4 : 2;
		for (let j = -rows; j <= rows; j++)
			box(pedal, shadow, 0, j * 0.013, 0.009, width - 0.013, 0.007, 0.004);
		weld(lever, { spinning: true });
		return lever;
	});
	return (
		manual: boolean,
		clutch: number,
		braking: boolean,
		throttle: number,
	) => {
		levers[0].visible = manual;
		levers[0].rotation.x = 0.57 * clutch;
		levers[1].rotation.x = braking ? 0.19 : 0;
		levers[2].rotation.x = 0.25 * throttle;
	};
}

// The seat beside the driver fills the view to the right.
function passengerSeat(root: T.Group, sport: boolean) {
	const seat = group(root, 0.77, -0.7, 0.18);
	const seam = sport ? "#ce4435" : "#989899";
	box(seat, black, 0, -0.2, -0.16, 0.42, 0.26, 0.42, 0.04);
	box(seat, leather, 0, 0, -0.22, 0.44, 0.13, 0.54, 0.055);
	const back = group(seat, 0, 0.02, 0.06);
	back.rotation.x = 0.4;
	box(back, leather, 0, 0.32, 0, 0.42, 0.66, 0.1, 0.045);
	for (const side of [-1, 1]) {
		box(seat, grip, side * 0.225, 0.03, -0.2, 0.08, 0.13, 0.48, 0.038);
		box(back, grip, side * 0.215, 0.3, -0.045, 0.08, 0.54, 0.13, 0.038);
		rod(
			back,
			chrome,
			vec(side * 0.07, 0.6, 0),
			vec(side * 0.07, 0.72, 0),
			6e-3,
		);
		stitched(
			seat,
			seam,
			[vec(side * 0.18, 0.064, -0.44), vec(side * 0.18, 0.066, 0.02)],
			0.012,
		);
		stitched(
			back,
			seam,
			[vec(side * 0.17, 0.08, -0.052), vec(side * 0.17, 0.6, -0.051)],
			0.012,
		);
	}
	box(back, leather, 0, 0.77, -0.012, 0.25, 0.17, 0.09, 0.042);
}

function frame(root: T.Group, sport: boolean) {
	const liner = new T.MeshStandardMaterial({
		map: grain(sport ? "#2a2a2d" : "#777a79", 16),
		roughness: 0.96,
	});
	// The lower footwell enters the view in portrait and when looking down.
	box(root, shadow, 0.385, -1.087, -0.02, 1.836, 0.1, 2.58);
	box(root, shadow, 0.385, -0.947, -0.966, 1.836, 0.281, 0.31);
	box(root, black, 0.385, -0.967, -0.26, 0.302, 0.227, 0.99, 0.045);
	for (const side of [-1, 1]) {
		const x = side < 0 ? -0.528 : 1.298;
		const a = vec(x, -0.307, -1.175),
			b = vec(x * 0.92, 0.29, -0.397);
		rod(root, shadow, a, b, 0.065, 14);
		rod(
			root,
			liner,
			a.clone().add(vec(-0.02 * side, 0, 0)),
			b.clone().add(vec(-0.02 * side, 0, 0)),
			0.057,
			18,
		);
		rod(
			root,
			black,
			a.clone().add(vec(0.009 * side, -0.053, 0)),
			b.clone().add(vec(0.009 * side, -0.053, 0)),
			0.026,
		);
		box(root, shadow, x, -0.95, 0, 0.13, 0.2, 2.58);
		box(root, black, x, -0.57, 0.14, 0.164, 0.617, 2.52, 0.045);
		box(root, grip, x, -0.379, 0.17, 0.182, 0.148, 2.54, 0.038);
		box(
			root,
			metal,
			x - side * 0.094,
			-0.426,
			0.166,
			0.017,
			0.014,
			2.41,
			0.006,
		);
		box(
			root,
			sport ? red : "#748c9a",
			x - side * 0.099,
			-0.437,
			0.166,
			0.009,
			0.004,
			2.41,
		);
		box(root, black, x, -0.018, 0.302, 0.13, 1.31, 0.154, 0.035);
		box(root, shadow, x * 0.928, 0.285, 0.23, 0.123, 0.14, 1.52, 0.036);
		box(
			root,
			graphite,
			x - side * 0.084,
			-0.5,
			-0.35,
			0.078,
			0.073,
			0.389,
			0.022,
		);
		box(
			root,
			chrome,
			x - side * 0.125,
			-0.495,
			-0.35,
			0.026,
			0.025,
			0.172,
			0.011,
		);
		box(
			root,
			grip,
			x - side * 0.109,
			-0.605,
			-0.037,
			0.123,
			0.104,
			0.685,
			0.041,
		);
		for (let j = 0; j < 4; j++)
			box(
				root,
				black,
				x - side * 0.135,
				-0.551,
				-0.261 + j * 0.05,
				0.037,
				0.019,
				0.041,
				0.007,
			);
	}
	box(root, black, 0.384, 0.336, 0.081, 1.879, 0.172, 1.12, 0.042);
	box(root, liner, 0.378, 0.285, -0.39, 1.792, 0.124, 0.23, 0.045);
	for (const x of [-0.268, 0.294, 0.927]) {
		box(root, black, x, -0.298, -1.124, 0.35, 0.006, 0.042);
		for (let i = 0; i < 19; i++)
			box(
				root,
				graphite,
				x - 0.16 + i * 0.0178,
				-0.292,
				-1.124,
				0.006,
				0.005,
				0.04,
			);
	}
}
export function cabin(sport = false) {
	const scene = new T.Scene();
	const root = group(scene);
	const skylight = new T.HemisphereLight(0xe0efff, 0x939299, 1.36);
	scene.add(skylight);
	const key = new T.DirectionalLight(0xffefd7, 1.74);
	key.position.set(-5, 9, -2);
	scene.add(key);
	const fill = new T.DirectionalLight(0xd0e5ff, 0.57);
	fill.position.set(1, 1, 1);
	scene.add(fill);
	const light = canvasTexture(512, 256, (c) => {
		const g = c.createLinearGradient(0, 0, 0, 256);
		g.addColorStop(0, "#484854");
		g.addColorStop(0.31, "#151921");
		g.addColorStop(0.37, "#e1f3ff");
		g.addColorStop(0.49, "#989d9a");
		g.addColorStop(0.51, "#181920");
		g.addColorStop(1, "#0e0e0e");
		c.fillStyle = g;
		c.fillRect(0, 0, 512, 256);
		for (const x of [70, 207, 343]) {
			c.fillStyle = "#1c2026";
			c.fillRect(x, 79, 20, 99);
		}
	});
	light.mapping = T.EquirectangularReflectionMapping;
	scene.environment = light;
	scene.environmentIntensity = 0.67;
	const display = dashboard(root, sport);
	frame(root, sport);
	passengerSeat(root, sport);
	const gauges = instruments(root, sport);
	// Illuminated beltline inserts follow the colour of the instrument pack.
	const trim = new T.MeshStandardMaterial({
		color: sport ? 0x9d180e : 0x537387,
		emissive: sport ? 0xff392a : 0x65bafa,
		emissiveIntensity: 0,
		roughness: 0.22,
		metalness: 0.27,
	});
	for (const sign of [-1, 1]) {
		const x = sign < 0 ? -0.339 : 0.831,
			width = sign < 0 ? 0.29 : 0.868;
		box(root, trim, x, -0.486, -0.681, width, 0.0025, 0.005);
		box(root, trim, sign < 0 ? -0.427 : 1.197, -0.439, 0.17, 0.008, 0.003, 2.4);
	}
	weld(root, { live: [trim], spinning: true });
	const footwell = pedals(scene, sport);
	const lighting = (night: boolean, beam: boolean) => {
		skylight.intensity = night ? 0.48 : 1.36;
		key.intensity = night ? 0.19 : 1.74;
		key.color.set(night ? 0x78a9e2 : 0xffefd7);
		fill.intensity = night ? 0.135 : 0.57;
		fill.color.set(night ? (sport ? 0xff7255 : 0x88baff) : 0xd0e5ff);
		trim.emissiveIntensity = night ? (beam ? 0.99 : 0.36) : beam ? 0.27 : 0.025;
		scene.environmentIntensity = night ? 0.135 : 0.67;
	};
	const rim = wheel(group(scene), sport);
	const hands = driverHands(rim, sport);
	const coffee = coffeeGlass(scene);
	return {
		scene,
		wheel: rim,
		gauges,
		display,
		hands,
		lighting,
		footwell,
		coffee,
	};
}
