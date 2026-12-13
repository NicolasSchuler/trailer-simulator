import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Lamps } from "./lights.ts";
import { body, clamp, type Dimensions } from "./rig.ts";
import {
	box,
	canvasTexture,
	cylinder,
	group,
	mesh,
	type Paint,
	panel,
	rod,
	vec,
} from "./shapes.ts";

const piano = new T.MeshStandardMaterial({
	color: "#11171c",
	roughness: 0.27,
	metalness: 0.18,
});
const smoked = new T.MeshStandardMaterial({
	color: "#132634",
	roughness: 0.115,
	metalness: 0.44,
	envMapIntensity: 1.75,
});
const chrome = new T.MeshStandardMaterial({
	color: "#b8c2ca",
	metalness: 0.67,
	roughness: 0.225,
});
const rubber = "#171b1f";
const gap = "#101318";
const reflector = new T.MeshStandardMaterial({
	color: "#bd1021",
	roughness: 0.29,
});
type V = T.Vector3;
const mix = T.MathUtils.lerp;
const samples = <A>(n: number, f: (t: number) => A) =>
	Array.from({ length: n + 1 }, (_, i) => f(i / n));

let diffusion: T.CanvasTexture | undefined;
// Local lens scatter, depth-tested so the bodywork masks the far side.
// The same live lamp material drives the lens and its faint halo.
export function indicatorGlow(
	parent: T.Group,
	lamp: T.MeshStandardMaterial,
	centre: V,
	width: number,
	height: number,
) {
	diffusion ??= canvasTexture(64, 64, (ctx) => {
		const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
		gradient.addColorStop(0, "#fff");
		gradient.addColorStop(0.35, "rgba(255,255,255,0.43)");
		gradient.addColorStop(1, "rgba(255,255,255,0)");
		ctx.fillStyle = gradient;
		ctx.fillRect(0, 0, 64, 64);
	});
	const halo = new T.Sprite(
		new T.SpriteMaterial({
			map: diffusion,
			color: "#ff9412",
			blending: T.AdditiveBlending,
			depthWrite: false,
		}),
	);
	halo.position.copy(centre);
	halo.scale.set(width, height, 1);
	halo.onBeforeRender = () => {
		halo.material.opacity = 0.24 * lamp.emissiveIntensity;
	};
	parent.add(halo);
}

// Surface rows run around the car. Choose outward winding for each mirrored panel.
function surface(g: T.Group, material: Paint, rows: V[][], out: V) {
	const n = rows[0].length;
	const i = Math.floor((n - 1) / 2),
		j = Math.floor((rows.length - 1) / 2);
	const u = rows[j][i + 1].clone().sub(rows[j][i]);
	const v = rows[j + 1][i].clone().sub(rows[j][i]);
	const reverse = u.cross(v).dot(out) < 0;
	const indices: number[] = [];
	for (let y = 1; y < rows.length; y++)
		for (let x = 1; x < n; x++) {
			const a = (y - 1) * n + x - 1;
			indices.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
		}
	const geo = new T.BufferGeometry().setFromPoints(rows.flat());
	geo.setIndex(reverse ? indices.reverse() : indices);
	geo.computeVertexNormals();
	return mesh(g, geo, material, 0, 0, 0);
}

function strip(g: T.Group, mat: Paint, r: number, points: V[]) {
	if (points.length === 2) return rod(g, mat, points[0], points[1], r);
	return mesh(
		g,
		new T.TubeGeometry(
			new T.CatmullRomCurve3(points),
			Math.max(14, points.length * 2),
			r,
			6,
		),
		mat,
		0,
		0,
		0,
	);
}

// Keep the number of draw calls independent of trim and lens detail. Bake
// non-textured shapes into car coordinates, leaving lamp materials live.
function consolidate(g: T.Group) {
	const groups = new Map<T.Material, T.BufferGeometry[]>();
	g.updateMatrixWorld(true);
	const local = g.matrixWorld.clone().invert();
	const parts: T.Mesh[] = [];
	g.traverse((o) => {
		if (o instanceof T.Mesh && !o.material.map) parts.push(o);
	});
	for (const o of parts) {
		if (Array.isArray(o.material)) continue;
		const geo = o.geometry.index
			? o.geometry.toNonIndexed()
			: o.geometry.clone();
		geo.deleteAttribute("uv");
		geo.applyMatrix4(new T.Matrix4().multiplyMatrices(local, o.matrixWorld));
		const geometries = groups.get(o.material) ?? [];
		geometries.push(geo);
		groups.set(o.material, geometries);
		o.removeFromParent();
	}
	for (const [mat, geometries] of groups)
		mesh(g, mergeGeometries(geometries), mat, 0, 0, 0);
}

function numberPlate() {
	const map = canvasTexture(1040, 220, (c) => {
		c.fillStyle = "#f9f9ee";
		c.fillRect(0, 0, 1040, 220);
		c.fillStyle = "#124c99";
		c.fillRect(0, 0, 91, 220);
		c.fillStyle = "#ffc955";
		for (let i = 0; i < 12; i++) {
			const a = (i * Math.PI) / 6;
			c.beginPath();
			c.arc(46 + 29 * Math.cos(a), 57 + 29 * Math.sin(a), 4.3, 0, Math.PI * 2);
			c.fill();
		}
		c.fillStyle = "#fff";
		c.font = "bold 76px Arial";
		c.fillText("D", 18, 186);
		c.fillStyle = "#11151b";
		c.font = "bold 179px Arial";
		c.fillText("KA", 116, 174, 238);
		c.fillText("KR 431", 456, 174, 565);
		for (const y of [65, 151]) {
			c.fillStyle = y < 100 ? "#72a45c" : "#d7c6a9";
			c.beginPath();
			c.arc(402, y, 32, 0, 6.29);
			c.fill();
			c.strokeStyle = "#282c29";
			c.lineWidth = 4;
			c.stroke();
		}
	});
	return new T.MeshStandardMaterial({ map, roughness: 0.44 });
}

export function estate(
	parent: T.Group,
	d: Dimensions,
	paint: T.MeshStandardMaterial,
	lights: Lamps,
	bonnet = parent,
): void {
	const car = group(parent);
	const player = bonnet !== parent;
	const dimensions = body(d);
	const front = -dimensions.carFront + 0.05,
		rear = dimensions.carBack - 0.05;
	const length = rear - front;
	const cowl = -d.wheelbase + 0.265;
	const roofStart = cowl + 0.865;
	const roofEnd = rear - 0.545;
	const hatch = rear - 0.132;
	const up = vec(0, 1, 0);
	const curve = (q: number) => 1 - Math.sqrt(Math.max(0, 1 - q * q));
	const width = (z: number) =>
		0.907 -
		0.242 * curve(clamp(1 - (z - front) / 0.242, 0, 1)) -
		0.196 * curve(clamp(1 - (rear - z) / 0.196, 0, 1));
	const belt = (z: number) =>
		0.881 +
		(0.122 * (z - front)) / length -
		0.135 * Math.max(0, (cowl - z) / (cowl - front)) ** 1.64;
	const floor = (z: number) => {
		const dist = Math.min(Math.abs(z), Math.abs(z + d.wheelbase));
		return dist <= 0.368001
			? 0.329 + Math.sqrt(Math.max(0, 0.368 ** 2 - dist ** 2))
			: 0.209;
	};
	const fender = (z: number, y: number) =>
		width(z) -
		0.071 * ((y - 0.7) / 0.515) ** 2 -
		0.026 * Math.max(0, 1 - (belt(z) - y) / 0.076) ** 2;
	const stations = [
		front,
		front + 0.009,
		front + 0.03,
		front + 0.074,
		front + 0.131,
		-d.wheelbase - 0.369,
	];
	for (const axle of [-d.wheelbase, 0]) {
		stations.push(
			...samples(40, (t) => axle - 0.368 * Math.cos(Math.PI * t)),
			axle + 0.369,
		);
		if (axle < 0)
			stations.push(
				-d.wheelbase + 0.49,
				-d.wheelbase + 0.86,
				-d.wheelbase * 0.51,
				-0.89,
				-0.52,
				-0.369,
			);
	}
	stations.push(
		rear - 0.223,
		rear - 0.132,
		rear - 0.065,
		rear - 0.026,
		rear - 0.006,
		rear,
	);
	// Outer body is swept around two semicircular wheel wells. The inner
	// liners leave a real open gap between the tread and the painted arch.
	for (const s of [-1, 1]) {
		const facing = vec(s, 0, 0);
		const outer = (z: number, y: number, offset = 0) =>
			vec(s * (fender(z, y) + offset), y, z);
		const sideRows = [0, 0.09, 0.19, 0.3, 0.52, 0.71, 0.86, 0.92, 0.975, 1].map(
			(t) =>
				stations.map((z) => {
					const y = mix(floor(z), belt(z), t);
					return outer(z, y);
				}),
		);
		surface(car, paint, sideRows, facing);
		surface(
			car,
			rubber,
			[sideRows[0], sideRows[0].map((p) => vec(s * 0.618, p.y - 0.008, p.z))],
			vec(0, -1, 0),
		);
		for (const axle of [-d.wheelbase, 0]) {
			const arc = (r: number, off: number) =>
				samples(40, (t) =>
					outer(
						axle - r * Math.cos(t * Math.PI),
						0.329 + r * Math.sin(t * Math.PI),
						off,
					),
				);
			surface(car, rubber, [arc(0.362, 0.007), arc(0.378, 0.01)], facing);
			surface(car, paint, [arc(0.378, 0.01), arc(0.403, 0.002)], facing);
			for (const dir of [-1, 1]) {
				const end = axle + dir * 0.374;
				box(car, rubber, s * 0.877, 0.271, end, 0.035, 0.126, 0.024);
			}
		}
		box(
			car,
			rubber,
			s * 0.854,
			0.215,
			-d.wheelbase / 2,
			0.095,
			0.105,
			d.wheelbase - 0.757,
			0.028,
		);
		strip(car, chrome, 0.009, [
			vec(s * 0.9, 0.246, -d.wheelbase + 0.42),
			vec(s * 0.9, 0.246, -0.42),
		]);
		const doorBreak = mix(cowl, hatch, 0.473);
		for (const z of [cowl + 0.21, doorBreak, -0.086]) {
			const edge = z > -0.2 ? -0.4 : z;
			const trace = samples(16, (t) => {
				const zAt = mix(edge, z, Math.max(0, 2 * t - 1));
				return outer(zAt, mix(0.264, belt(zAt), t), 0.004);
			});
			strip(car, gap, 0.0039, trace);
		}
		strip(
			car,
			piano,
			0.0031,
			samples(20, (t) => {
				const z = mix(cowl + 0.24, hatch - 0.081, t);
				return outer(z, belt(z) - 0.12, 0.004);
			}),
		);
		for (const z of [doorBreak - 0.15, -0.256]) {
			const y = belt(z) - 0.086,
				x = fender(z, y);
			box(car, piano, s * x, y, z, 0.022, 0.039, 0.159, 0.017);
			box(car, paint, s * (x + 0.011), y, z, 0.036, 0.027, 0.161, 0.013);
			box(car, chrome, s * (x + 0.029), y, z, 0.005, 0.006, 0.12);
		}
		// Side glass has tumblehome, a slight shoulder curve and a rising belt.
		const side = (u: number, v: number, pad = 0) => {
			const z = mix(mix(cowl, roofStart, v), mix(hatch, roofEnd, v), u);
			return vec(
				s * (0.858 - 0.159 * v + 0.024 * Math.sin(v * Math.PI) + pad),
				mix(belt(z) - 0.006, 1.431 + 0.032 * Math.sin(Math.PI * u), v),
				z,
			);
		};
		const patch = (
			mat: Paint,
			left: number,
			right: number,
			bottom: number,
			top: number,
			pad: number,
		) =>
			surface(
				car,
				mat,
				samples(7, (t) =>
					samples(10, (u) =>
						side(mix(left, right, u), mix(bottom, top, t), pad),
					),
				),
				facing,
			);
		patch(piano, 0, 1, 0, 1, 0);
		// Sill bridges the rolled steel shoulder to the gasket.
		surface(
			car,
			paint,
			[
				samples(32, (u) => side(u, 0)),
				samples(32, (u) => {
					const z = mix(cowl, hatch, u);
					return outer(z, belt(z));
				}),
			],
			up,
		);
		patch(smoked, 0.041, 0.455, 0.047, 0.919, 0.004);
		patch(smoked, 0.495, 0.777, 0.047, 0.919, 0.004);
		patch(smoked, 0.805, 0.915, 0.064, 0.912, 0.004);
		patch(paint, 0, 0.029, 0, 1, 0.008);
		patch(paint, 0.925, 1, 0, 1, 0.01);
		strip(
			car,
			chrome,
			0.009,
			samples(16, (t) => side(t * 0.91, 0.019, 0.012)),
		);
		strip(
			car,
			chrome,
			0.006,
			samples(16, (t) => side(t * 0.91, 0.967, 0.012)),
		);
		strip(
			car,
			piano,
			0.015,
			samples(8, (t) => side(0.474, t, 0.012)),
		);
		// Body-coloured towing mirrors with dark seals and side repeaters.
		const mirror = group(car, 0, belt(cowl + 0.29) + 0.103, cowl + 0.332);
		rod(
			mirror,
			piano,
			vec(s * 0.823, -0.071, -0.06),
			vec(s * 1.019, 0.005, 0),
			0.026,
		);
		box(mirror, paint, s * 1.037, 0.034, 0, 0.257, 0.152, 0.145, 0.062);
		box(mirror, piano, s * 1.037, 0.023, 0.042, 0.257, 0.141, 0.096, 0.041);
		box(mirror, chrome, s * 1.037, 0.022, 0.084, 0.229, 0.114, 0.019, 0.009);
		const repeater = s < 0 ? lights.left : lights.right;
		if (player) {
			// Follow the rounded housing all the way to its outer tip.
			const edge = samples(10, (t) => {
				const a = (t * Math.PI) / 2;
				return vec(
					s * (1.103 + 0.063 * Math.sin(a)),
					0.016,
					-0.01 - 0.063 * Math.cos(a),
				);
			});
			edge.unshift(vec(s * 0.991, 0.016, -0.073));
			edge.push(vec(s * 1.166, 0.016, 0.028));
			strip(mirror, repeater, 0.009, edge);
			indicatorGlow(
				mirror,
				repeater,
				vec(s * 1.161, 0.016, -0.049),
				0.132,
				0.074,
			);
		} else {
			box(
				mirror,
				repeater,
				s * 1.075,
				0.015,
				-0.068,
				0.144,
				0.012,
				0.014,
				0.006,
			);
		}
		// Raised aluminium longitudinal rails.
		const rail = (t: number) =>
			vec(
				s * 0.584,
				1.506 + 0.042 * Math.sin(Math.PI * t),
				mix(roofStart - 0.028, roofEnd + 0.014, t),
			);
		strip(car, chrome, 0.017, samples(12, rail));
		for (const t of [0.045, 0.94]) {
			const p = rail(t);
			box(car, piano, p.x, p.y - 0.024, p.z, 0.042, 0.063, 0.133, 0.016);
		}
	}
	box(
		car,
		rubber,
		0,
		0.237,
		(front + rear) / 2,
		1.274,
		0.135,
		length - 0.21,
		0.04,
	);
	// Bonnet ribs blend into the crown of the windscreen.
	const hood = (u: number, t: number) => {
		const z = mix(front, cowl, t);
		const a = Math.abs(u),
			y = belt(z);
		const w = fender(z, y);
		return vec(
			w * u,
			y +
				(0.043 + 0.054 * t) * (1 - u * u) +
				0.014 * Math.exp(-(((a - 0.7) / 0.09) ** 2)),
			z,
		);
	};
	const lid = bonnet === parent ? car : bonnet;
	surface(
		lid,
		paint,
		samples(44, (t) => samples(36, (u) => hood(2 * u - 1, t))),
		up,
	);
	for (const s of [-1, 1])
		strip(
			lid,
			gap,
			0.0033,
			samples(15, (t) => hood(s * (0.704 + 0.175 * t), t)),
		);
	if (lid !== car) {
		// Looking down from the seat exposes the return lip under the
		// windscreen. Continue into the recessed seal behind the dashboard.
		const edge = (lower: number, back: number) =>
			samples(36, (u) => {
				const v = hood(2 * u - 1, 1);
				v.y -= lower;
				v.z += back;
				return v;
			});
		const lip = edge(0.033, 0.051);
		surface(lid, paint, [edge(0, 0), edge(0.009, 0.028), lip], up);
		strip(lid, rubber, 0.005, lip);
		surface(lid, piano, [lip, edge(0.047, 0.068), edge(0.128, 0.143)], up);
		consolidate(lid);
	}
	const roof = (u: number, t: number) =>
		vec(
			0.704 * u,
			1.431 + 0.032 * Math.sin(Math.PI * t) + 0.054 * (1 - u * u),
			mix(roofStart, roofEnd, t),
		);
	surface(
		car,
		paint,
		samples(18, (t) => samples(22, (u) => roof(2 * u - 1, t))),
		up,
	);
	const plate = numberPlate();
	for (const end of [-1, 1]) {
		const back = end > 0;
		const facing = vec(0, 0, end);
		const base = back ? hatch : cowl;
		const top = back ? roofEnd : roofStart;
		const screen = (x: number, t: number) => {
			const z = mix(base, top, t);
			return vec(
				x * (0.858 - 0.159 * t + 0.024 * Math.sin(t * Math.PI)),
				mix(belt(z) - 0.006, 1.431, t) + (0.068 - 0.014 * t) * (1 - x * x),
				z +
					end * (0.028 * Math.sin(Math.PI * t) + 0.035 * (1 - x * x) * (1 - t)),
			);
		};
		surface(
			car,
			smoked,
			samples(11, (v) => samples(24, (u) => screen(2 * u - 1, v))),
			facing,
		);
		const lowerSeal = samples(30, (t) => {
			const x = t * 2 - 1;
			return back
				? vec(
						x * fender(base, belt(base)),
						belt(base) + 0.063 * (1 - x * x),
						base,
					)
				: hood(x, 1);
		});
		surface(
			car,
			piano,
			[lowerSeal, samples(30, (t) => screen(t * 2 - 1, 0.026))],
			up,
		);
		for (const t of [0.01, 0.962])
			strip(
				car,
				piano,
				0.012,
				samples(24, (u) => screen(2 * u - 1, t)),
			);
		for (const s of [-1, 1])
			strip(
				car,
				paint,
				0.032,
				samples(12, (t) => screen(s * 0.991, t)),
			);
		if (back) {
			// Printed heater traces follow the double curvature of the rear glass.
			if (player)
				for (let j = 0; j < 12; j++) {
					const v = 0.168 + 0.059 * j;
					strip(
						car,
						"#665148",
						0.00087,
						samples(20, (t) => {
							const p = screen((2 * t - 1) * 0.92, v);
							p.z += 0.002;
							return p;
						}),
					);
				}
			const zs = stations.filter((z) => z > hatch);
			zs.unshift(hatch);
			surface(
				car,
				paint,
				zs.map((z) =>
					samples(18, (t) =>
						vec(
							fender(z, belt(z)) * (2 * t - 1),
							belt(z) + 0.063 * (1 - (2 * t - 1) ** 2),
							z,
						),
					),
				),
				up,
			);
			box(car, paint, 0, 1.451, roofEnd + 0.057, 1.403, 0.064, 0.243, 0.028);
			box(
				car,
				lights.brake,
				0,
				1.435,
				roofEnd + 0.18,
				0.675,
				0.02,
				0.018,
				0.008,
			);
			strip(car, piano, 0.009, [
				screen(0, 0.038),
				screen(0.241, 0.124),
				screen(0.66, 0.141),
			]);
			strip(car, rubber, 0.012, [screen(0.155, 0.126), screen(0.742, 0.151)]);
			for (let j = 1; j <= 7; j++)
				strip(
					car,
					"#39454b",
					0.0013,
					samples(12, (u) => screen(u * 1.78 - 0.89, j * 0.1 + 0.144)),
				);
		} else {
			for (const shift of [-0.47, 0.38]) {
				strip(car, piano, 0.008, [
					screen(shift - 0.23, 0.035),
					screen(shift + 0.23, 0.131),
				]);
				strip(
					car,
					rubber,
					0.011,
					samples(9, (t) =>
						screen(shift - 0.165 + 0.675 * t, 0.088 + 0.044 * t),
					),
				);
			}
		}
		const z = back ? rear : front;
		const half = fender(z, belt(z));
		const face = samples(9, (t) =>
			samples(16, (u) => {
				const x = u * 2 - 1;
				const y = mix(0.209, belt(z), t);
				return vec(
					x * fender(z, y),
					y + t * (1 - x * x) * (back ? 0.063 : 0.043),
					z,
				);
			}),
		);
		surface(car, paint, face, facing);
		const fascia = group(car, 0, 0, z);
		if (!back) fascia.rotation.y = Math.PI;
		box(fascia, piano, 0, 0.249, -0.016, half * 1.98, 0.095, 0.078, 0.031);
		const regHeight = back ? 0.723 : 0.459;
		box(fascia, rubber, 0, regHeight, 0.012, 0.547, 0.132, 0.029, 0.012);
		panel(fascia, plate, 0, regHeight, 0.028, 0.52, 0.11);
		if (back) {
			box(fascia, chrome, 0, 0.817, 0.009, 1.075, 0.018, 0.023, 0.007);
			for (const dir of [-1, 1]) {
				box(
					fascia,
					lights.plate,
					dir * 0.182,
					0.799,
					0.018,
					0.066,
					0.01,
					0.012,
				);
				box(
					fascia,
					reflector,
					dir * 0.515,
					0.343,
					0.009,
					0.176,
					0.025,
					0.02,
					0.01,
				);
				box(
					fascia,
					chrome,
					dir * 0.471,
					0.249,
					0.029,
					0.153,
					0.045,
					0.02,
					0.009,
				);
				box(
					fascia,
					piano,
					dir * 0.471,
					0.249,
					0.041,
					0.126,
					0.029,
					0.015,
					0.007,
				);
			}
			box(fascia, lights.fog, -0.273, 0.347, 0.012, 0.123, 0.039, 0.024, 0.01);
			strip(fascia, gap, 0.005, [
				vec(-0.601, 0.945, 0.007),
				vec(-0.586, 0.601, 0.007),
				vec(-0.492, 0.524, 0.007),
				vec(0, 0.515, 0.007),
				vec(0.492, 0.524, 0.007),
				vec(0.586, 0.601, 0.007),
				vec(0.601, 0.945, 0.007),
			]);
		} else {
			box(fascia, chrome, 0, 0.642, 0.007, 0.842, 0.183, 0.022, 0.011);
			box(fascia, piano, 0, 0.642, 0.014, 0.815, 0.156, 0.016, 0.008);
			box(fascia, rubber, 0, 0.337, 0.009, 1.114, 0.149, 0.022, 0.01);
			for (let k = 0; k < 4; k++) {
				box(fascia, chrome, 0, 0.599 + 0.032 * k, 0.023, 0.781, 0.006, 0.011);
				box(fascia, piano, 0, 0.298 + 0.029 * k, 0.026, 1.06, 0.009, 0.009);
			}
		}
		const logoY = back ? 0.915 : 0.647;
		cylinder(fascia, chrome, 0, logoY, 0.031, 0.054, 0.014, 32).rotation.x =
			Math.PI / 2;
		cylinder(fascia, piano, 0, logoY, 0.04, 0.046, 0.008, 32).rotation.x =
			Math.PI / 2;
		for (const s of [-1, 1]) {
			rod(
				fascia,
				chrome,
				vec(0, logoY + 0.026, 0.046),
				vec(s * 0.023, logoY - 0.019, 0.046),
				0.004,
			);
			const dir = back ? s : -s;
			const blink = dir < 0 ? lights.left : lights.right;
			// Wrap the lamp around the rounded quarter panel into the shoulder.
			const lens = (u: number, y: number, off: number) => {
				const a = clamp((u - 0.49) * Math.PI, 0, Math.PI / 2);
				const r = back ? 0.196 : 0.242;
				const localZ = z - end * r * (1 - Math.cos(a));
				const x =
					mix(back ? 0.255 : 0.396, width(z), Math.min(1, u / 0.49)) +
					r * Math.sin(a);
				return vec(
					dir * (x + off * Math.sin(a) - 0.019 * Math.sin(a)),
					y,
					localZ + end * off * Math.cos(a),
				);
			};
			const light = (
				mat: Paint,
				start: number,
				stop: number,
				y: number,
				h: number,
				inset: number,
			) => {
				const line = (u: number, v: number) => {
					const at = mix(start, stop, u);
					return lens(
						at,
						(back ? 0.823 : 0.564) + y + 0.063 * at + v * h,
						inset,
					);
				};
				surface(
					car,
					mat,
					samples(2, (v) => samples(28, (u) => line(u, v))),
					vec(dir, 0, end),
				);
			};
			light(piano, 0, 1, 0, 0.131, 0.011);
			light(
				back ? lights.tail : lights.position,
				0.025,
				0.99,
				0.094,
				0.027,
				0.022,
			);
			light(
				back ? lights.brake : lights.front,
				0.17,
				0.75,
				0.041,
				0.045,
				0.025,
			);
			if (player) {
				if (!back) {
					for (const u of [0.184, 0.335]) {
						const p = lens(u, 0.628 + 0.063 * u, 0.033);
						cylinder(car, chrome, p.x, p.y, p.z, 0.029, 0.012, 20).rotation.x =
							Math.PI / 2;
						cylinder(
							car,
							piano,
							p.x,
							p.y,
							p.z - 0.006,
							0.026,
							0.004,
							20,
						).rotation.x = Math.PI / 2;
						cylinder(
							car,
							lights.front,
							p.x,
							p.y,
							p.z - 0.009,
							0.021,
							0.005,
							20,
						).rotation.x = Math.PI / 2;
					}
				} else {
					for (let k = 0; k < 23; k++) {
						const u = 0.183 + k * 0.024;
						light("#651923", u, u + 0.004, 0.04, 0.046, 0.026);
					}
				}
				// A strip below the stop lamp or projector remains visible
				// head-on. The outer lens wraps onto the side of the car.
				light(blink, 0.308, 0.757, 0.009, 0.025, 0.024);
				light(blink, 0.756, 0.99, 0.009, 0.077, 0.027);
				const y = (back ? 0.823 : 0.564) + 0.063;
				const side = (t: number, v: number) => {
					const p = lens(
						0.99,
						y + 0.047 + (v - 0.5) * (0.076 - t * 0.049),
						0.027,
					);
					p.z -= end * t * 0.112;
					p.x -= dir * t * t * 0.012;
					return p;
				};
				surface(
					car,
					blink,
					samples(2, (v) => samples(6, (t) => side(t, v))),
					vec(dir, 0, 0),
				);
				indicatorGlow(car, blink, lens(0.526, y - 0.008, 0.031), 0.355, 0.139);
				indicatorGlow(car, blink, side(0.1, 0.5), 0.137, 0.122);
			} else light(blink, 0.741, 0.985, 0.023, 0.064, 0.024);
			if (back) light(lights.reverse, 0.017, 0.278, 0.011, 0.029, 0.024);
			else {
				const projector = group(fascia, s * 0.525, 0.637, 0.032);
				cylinder(projector, chrome, 0, 0, 0, 0.049, 0.015, 24).rotation.x =
					Math.PI / 2;
				cylinder(
					projector,
					lights.front,
					0,
					0,
					0.011,
					0.038,
					0.011,
					24,
				).rotation.x = Math.PI / 2;
			}
		}
	}
	consolidate(car);
}
