import * as T from "three";
import { boundary, cornerRadius, halfRoad } from "./course.ts";
import { pavement } from "./pavement.ts";
import {
	batch,
	box,
	canvasTexture,
	cylinder,
	grain,
	group,
	keepShared,
	paint as materialOf,
	mesh,
	panel,
	randomSource,
	rod,
	vec,
} from "./shapes.ts";

const h = halfRoad;
const sidewalk = "#c6c1b6",
	iron = "#555e60";
const rand = randomSource(650);
const pick = <A>(xs: A[]) => xs[Math.floor(rand() * xs.length)];
function sky(s: T.Scene) {
	const globe = mesh(
		s,
		new T.SphereGeometry(205, 48, 20),
		new T.ShaderMaterial({
			side: T.BackSide,
			depthWrite: false,
			vertexShader: `varying vec3 pos;
      void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
			fragmentShader: `varying vec3 pos;
      float hash(vec2 p){return fract(sin(dot(mod(p,1000.),vec2(12.789,78.233)))*43758.545);}
      float noise(vec2 p){
        vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),u.x),u.y);
      }
      void main(){
        vec3 dir=normalize(pos);
        float y=max(dir.y,0.);
        vec3 col=mix(vec3(.86,.931,1.),vec3(.122,.443,.82),pow(min(1.,y*1.65),.56));
        vec2 p=dir.xz/(y+.04)*1.48;
        float n=noise(p)*.53+noise(p*2.7)*.255+noise(p*6.8)*.13+noise(p*16.)*.064+noise(p*35.)*.026;
        col=mix(col,vec3(1.,.992,.96),smoothstep(.495,.73,n)*smoothstep(.005,.11,y)*.92);
        float sun=max(0.,dot(dir,normalize(vec3(-.6,.65,-.48))));
        gl_FragColor=vec4(col+vec3(.35,.25,.13)*pow(sun,9.),1.);
        #include <colorspace_fragment>
      }`,
		}),
		0,
		0,
		0,
	);
	globe.castShadow = false;
	globe.renderOrder = -5;
	s.fog = new T.FogExp2(0xd5e5ee, 0.0105);
	s.add(new T.HemisphereLight(0xe1f0ff, 0xd1bb93, 1.68));
	const sun = new T.DirectionalLight(0xffeed3, 2.38);
	sun.position.set(-29, 38, -19);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	Object.assign(sun.shadow.camera, {
		left: -36,
		right: 36,
		top: 36,
		bottom: -36,
		near: 1,
		far: 120,
	});
	sun.shadow.normalBias = 0.023;
	sun.shadow.bias = -0.0002;
	sun.shadow.radius = 2;
	s.add(sun);
}
function streets(s: T.Group) {
	const grass = grain("#7b9942", 63);
	grass.repeat.set(78, 78);
	box(
		s,
		new T.MeshStandardMaterial({ map: grass }),
		0,
		-0.055,
		0,
		230,
		0.1,
		230,
	).castShadow = false;
	const roadPath = new T.Shape();
	const edges = boundary();
	edges.forEach(({ x, z }, i) => {
		if (i) roadPath.lineTo(x, -z);
		else roadPath.moveTo(x, -z);
	});
	roadPath.closePath();
	const road = mesh(s, new T.ShapeGeometry(roadPath), pavement(), 0, 0.003, 0);
	road.name = "asphalt";
	road.rotation.x = -Math.PI / 2;
	road.castShadow = false;
	// Cast concrete kerbstones, verge, drainage seam and pedestrian paving.
	const stone = Array.from({ length: 4 }, () =>
		pick(["#aaa99d", "#bdbbb2", "#b1afa5", "#a6a69e"]),
	);
	for (let i = 0; i < edges.length; i++) {
		const a = edges[i],
			b = edges[(i + 1) % edges.length];
		const l = Math.hypot(b.x - a.x, b.z - a.z);
		const frame = group(s, (a.x + b.x) / 2, 0, (a.z + b.z) / 2);
		frame.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
		const n = Math.ceil(l / 1.05);
		box(frame, "#797a74", 0.085, 0.054, 0, 0.17, 0.108, l);
		box(frame, "#525755", -0.1, 0.004, 0, 0.2, 0.004, l).castShadow = false;
		box(frame, "#444948", -0.207, 0.005, 0, 0.018, 0.004, l).castShadow = false;
		if (l > 1) {
			box(frame, sidewalk, 1.07, 0.049, 0, 1.8, 0.103, l);
			for (let j = 0; j < 3; j++)
				box(frame, "#96978f", 0.17 + 0.6 * j, 0.101, 0, 0.008, 0.003, l);
		}
		for (let j = 0; j < n; j++) {
			const z = ((j + 0.5) * l) / n - l / 2;
			box(frame, pick(stone), 0.08, 0.085, z, 0.16, 0.07, l / n - 0.011);
			if (l > 1) box(frame, "#9b9b92", 1.07, 0.101, z, 1.8, 0.003, 0.008);
		}
	}
	const sidewalkDisk = materialOf(sidewalk).clone();
	sidewalkDisk.side = T.DoubleSide;
	for (const sign of [-1, 1]) {
		const center = h + cornerRadius;
		const disk = mesh(
			s,
			new T.RingGeometry(
				cornerRadius - 1.82,
				cornerRadius - 0.16,
				48,
				1,
				sign < 0 ? -Math.PI / 2 : 0,
				Math.PI / 2,
			),
			sidewalkDisk,
			-center,
			0.1,
			sign * center,
		);
		disk.rotation.x = -Math.PI / 2;
	}
	const paint = "#eae6d9";
	for (let z = 8; z < 45; z += 6) {
		for (const dir of [-1, 1])
			box(s, paint, 0, 0.008, dir * z, 0.125, 0.006, 2.6).castShadow = false;
		box(s, paint, -z, 0.008, 0, 2.6, 0.006, 0.125).castShadow = false;
	}
	for (let z = -42; z < 46; z += 13) {
		box(s, "#343c40", h - 0.21, 0.009, z, 0.4, 0.008, 0.56);
		for (let i = -3; i <= 3; i++)
			box(s, "#727773", h - 0.21, 0.016, z + i * 0.075, 0.39, 0.009, 0.031);
	}
	for (const z of [-29, -5, 19]) {
		const a = group(s, 1.18, 0.012, z);
		cylinder(a, "#494c4b", 0, 0, 0, 0.36, 0.009, 36).castShadow = false;
		cylinder(a, "#717470", 0, 0.007, 0, 0.328, 0.009, 36).castShadow = false;
		for (let i = 0; i < 15; i++)
			box(
				a,
				iron,
				0.274 * Math.cos(i * 0.419),
				0.013,
				0.274 * Math.sin(i * 0.419),
				0.042,
				0.002,
				0.05,
			);
	}
}
const treeLeaf = new T.IcosahedronGeometry(1, 0);
const bush = new T.IcosahedronGeometry(1, 1);
// A single flecked canopy texture is shared across near and distant trees.
const leafTexture = canvasTexture(256, 256, (c) => {
	const rng = randomSource(8541);
	c.fillStyle = "#dedede";
	c.fillRect(0, 0, 256, 256);
	for (let i = 0; i < 6300; i++) {
		const shade = Math.round(119 + rng() * 136);
		c.fillStyle = `rgb(${shade},${shade},${shade})`;
		c.beginPath();
		c.ellipse(
			rng() * 256,
			rng() * 256,
			1 + rng() * 3,
			0.8 + rng(),
			rng() * Math.PI,
			0,
			Math.PI * 2,
		);
		c.fill();
	}
});
leafTexture.wrapS = leafTexture.wrapT = T.RepeatWrapping;
leafTexture.repeat.set(3, 1.5);
const greens = [
	"#59773b",
	"#608c3b",
	"#8ead49",
	"#739834",
	"#a4b64d",
	"#8aa843",
].map((color) => new T.MeshStandardMaterial({ color, map: leafTexture }));
// Small, double-sided branch clusters break up the canopy silhouettes while
// the solid crown behind them keeps the cost of the shadow pass low.
const twig = new T.PlaneGeometry(1, 1);
const needles = new T.MeshStandardMaterial({
	side: T.DoubleSide,
	alphaTest: 0.38,
	map: canvasTexture(128, 128, (c) => {
		const random = randomSource(1734);
		for (let i = 0; i < 115; i++) {
			const a = random() * Math.PI * 2,
				r = 51 * Math.sqrt(random());
			const x = 64 + Math.cos(a) * r,
				y = 64 + Math.sin(a) * r;
			c.fillStyle = pickLeaf(random());
			c.beginPath();
			c.ellipse(x, y, 7 + random() * 5, 3 + random() * 3, a, 0, Math.PI * 2);
			c.fill();
		}
	}),
});
function pickLeaf(seed: number) {
	return ["#415f2a", "#6f8537", "#506937", "#92a956", "#69953f"][
		Math.floor(seed * 5)
	];
}
const pineBranches = new T.ConeGeometry(1, 1, 13);
function conifer(s: T.Group, x: number, z: number, height: number) {
	const g = group(s, x, 0, z);
	cylinder(g, "#624a39", 0, height * 0.31, 0, 0.138, height * 0.62, 8);
	for (let i = 0; i < 7; i++) {
		const b = mesh(
			g,
			pineBranches,
			greens[i < 5 ? 0 : 1],
			0,
			height * (0.265 + i * 0.099),
			0,
		);
		const w = height * (0.18 - i * 0.019);
		b.rotation.y = i * 0.4;
		b.scale.set(w, height * (0.39 - 0.018 * i), w);
	}
}
export function tree(
	s: T.Group,
	x: number,
	z: number,
	height: number,
	far = false,
) {
	const root = group(s, x, 0, z);
	root.scale.setScalar(height);
	const bark = "#624a39";
	cylinder(root, bark, 0, 0.304, 0, 0.021, 0.61, 9);
	root.scale.y *= 0.86 + rand() * 0.28;
	root.scale.x *= 0.8 + rand() * 0.32;
	const base = pick([0, 0, 1, 2]);
	for (let i = 0; i < (far ? 4 : 9); i++) {
		const theta = i * 2.4;
		const q = 0.095 + rand() * 0.097;
		const u = q * Math.cos(theta),
			v = q * Math.sin(theta);
		const y = 0.53 + i * 0.036 + rand() * 0.052;
		if (!far) rod(root, bark, vec(0, 0.29 + i * 0.034, 0), vec(u, y, v), 0.011);
		const b = mesh(root, bush, greens[base + (i % 3)], u, y, v);
		b.scale.set(
			0.13 + rand() * 0.045,
			0.16 + rand() * 0.062,
			0.14 + rand() * 0.036,
		);
		if (far) continue;
		for (let j = 0; j < 6; j++) {
			const a = (i + j) * 2.399;
			const brush = mesh(
				root,
				twig,
				needles,
				u + 0.163 * Math.cos(a),
				y + 0.138 * Math.sin(a * 1.72),
				v + 0.161 * Math.sin(a),
			);
			brush.rotation.set(0.47 * Math.cos(a), 1.571 - a, a * 0.76);
			brush.scale.set(0.145, 0.146, 0.14);
			brush.castShadow = false;
		}
		for (let j = 0; j < 19; j++) {
			const a = rand() * 6.283,
				t = rand() * 2 - 1,
				w = Math.sqrt(1 - t * t);
			const leaf = mesh(
				root,
				treeLeaf,
				greens[clampColor(base + (t > 0.22 ? 2 : 0) + Math.floor(rand() * 2))],
				u + w * 0.142 * Math.cos(a),
				y + t * 0.174,
				v + w * 0.143 * Math.sin(a),
			);
			leaf.rotation.set(rand(), rand(), rand());
			leaf.scale.set(
				0.036 + rand() * 0.039,
				0.023 + rand() * 0.028,
				0.045 + rand() * 0.038,
			);
			leaf.castShadow = false;
		}
	}
}
function clampColor(index: number) {
	return Math.min(greens.length - 1, index);
}
const tileMap = canvasTexture(512, 512, (c) => {
	c.fillStyle = "#fafafa";
	c.fillRect(0, 0, 512, 512);
	const random = randomSource(91);
	for (let j = 0; j < 8; j++)
		for (let i = 0; i < 12; i++) {
			const w = 512 / 12,
				x = i * w;
			const glaze = c.createLinearGradient(x, 0, x + w, 0);
			glaze.addColorStop(0, "#a1a1a1");
			glaze.addColorStop(0.2, "#fbfbfb");
			glaze.addColorStop(0.85, random() > 0.5 ? "#e1e1e1" : "#ededed");
			glaze.addColorStop(1, "#bdbdbd");
			c.fillStyle = glaze;
			c.fillRect(x, j * 64, w + 0.5, 60);
			c.fillStyle = "#898989";
			c.fillRect(x, j * 64 + 60, w + 0.5, 4);
		}
});
tileMap.wrapS = tileMap.wrapT = T.RepeatWrapping;
tileMap.repeat.set(4, 2);
const tiles = ["#99543d", "#a55738", "#575f6d", "#ae5c40", "#744836"].map(
	(color) => new T.MeshStandardMaterial({ map: tileMap, color }),
);
const plaster = grain("#f8f8f8", 19);
plaster.repeat.set(4, 3);
const walls = ["#f8ead2", "#e1dfd4", "#ffefcc", "#e2c8a9", "#d6dbe0"].map(
	(color) => new T.MeshStandardMaterial({ map: plaster, color }),
);
const panes = ["#516875", "#647d88", "#42535d"].map((color, index) => {
	const curtains = canvasTexture(128, 128, (c) => {
		const wash = c.createLinearGradient(0, 0, 0, 128);
		wash.addColorStop(0, "#eeeeee");
		wash.addColorStop(0.4, "#9c9c9c");
		wash.addColorStop(0.63, "#babab9");
		wash.addColorStop(1, "#575757");
		c.fillStyle = wash;
		c.fillRect(0, 0, 128, 128);
		for (let i = 0; i < 128; i += 4) {
			if (index === 0 && i > 25 && i < 106) continue;
			c.fillStyle = i % 8 ? "#16151330" : "#ffffff10";
			if (index !== 2) c.fillRect(i, 0, 3, 128);
			else c.fillRect(0, i, 128, 1.5);
		}
	});
	const glass = new T.MeshStandardMaterial({
		color,
		map: curtains,
		metalness: 0.27,
		roughness: 0.24,
		emissive: 0xffb875,
		emissiveIntensity: 0,
		emissiveMap: curtains,
	});
	if (index === 0) glass.name = "Occupied windows";
	return glass;
});
export function house(s: T.Group, x: number, z: number, rotation: number) {
	const g = group(s, x, 0, z);
	g.rotation.y = rotation;
	const width = 8 + rand() * 2.2,
		length = 7 + rand() * 2.5;
	const wall = pick(walls);
	const roof = pick(tiles);
	const roofAngle = 0.49 + rand() * 0.14;
	const rise = (Math.tan(roofAngle) * length) / 2;
	box(g, wall, 0, 2.85, 0, width, 5.7, length);
	box(g, "#aeaca1", 0, 0.32, 0, width + 0.05, 0.64, length + 0.05);
	const shape = new T.Shape();
	shape.moveTo(-length / 2, 0);
	shape.lineTo(0, rise);
	shape.lineTo(length / 2, 0);
	const face = new T.ExtrudeGeometry(shape, {
		depth: width,
		bevelEnabled: false,
	});
	mesh(g, face, wall, -width / 2, 5.7, 0).rotation.y = Math.PI / 2;
	for (const side of [-1, 1]) {
		box(
			g,
			roof,
			0,
			5.66 + rise / 2,
			(side * length) / 4,
			width + 0.66,
			0.23,
			length / 2 / Math.cos(roofAngle) + 0.61,
		).rotation.x = side * roofAngle;
		box(g, iron, 0, 5.35, side * (length / 2 + 0.39), width + 0.72, 0.16, 0.15);
		cylinder(
			g,
			iron,
			side * (width / 2 - 0.16),
			2.72,
			length / 2 + 0.15,
			0.064,
			5.44,
		);
	}
	if (rand() < 0.4) {
		const panels = group(g, 0, 5.89 + rise / 2, length / 4);
		panels.rotation.x = roofAngle;
		for (let j = -2; j <= 2; j++) {
			box(panels, "#afbbc1", j * 1.14, 0, 0, 1.112, 0.043, 2.25);
			box(panels, "#26374a", j * 1.14, 0.026, 0, 1.079, 0.016, 2.196);
			for (let k = -2; k <= 2; k++)
				box(panels, "#78849a", j * 1.14, 0.036, k * 0.394, 1.074, 0.003, 0.009);
		}
	}
	box(g, "#97614a", 1.9, 6.64, -0.84, 0.77, 4, 0.65);
	box(g, "#636462", 1.9, 8.65, -0.84, 0.92, 0.19, 0.8);
	const trim = pick(["#426154", "#56626b", "#805342"]);
	for (const side of [-1, 0, 1]) {
		const f = group(g);
		f.rotation.y = (side * Math.PI) / 2;
		const z = (side ? width : length) / 2;
		for (let row = 0; row < 2; row++)
			for (let i = -1; i <= 1; i++) {
				const x = i * (side ? length : width) * 0.31,
					y = 1.74 + 2.55 * row;
				if (!i && !row && !side) {
					box(f, trim, 0, 1.25, z + 0.04, 1.43, 2.45, 0.14);
					box(f, "#81979f", 0, 1.62, z + 0.12, 0.82, 1.36, 0.06);
					box(f, "#a4a499", 0, 0.16, z + 0.37, 1.82, 0.29, 0.72);
					box(f, iron, 0, 2.68, z + 0.34, 1.94, 0.09, 1.33);
					continue;
				}
				box(f, "#fdfaf2", x, y, z + 0.04, 1.42, 1.59, 0.12);
				box(f, pick(panes), x, y, z + 0.105, 1.26, 1.45, 0.04);
				box(f, "#d7e3e3", x, y, z + 0.133, 0.055, 1.46, 0.026);
				box(f, "#edeae1", x, y + 0.39, z + 0.133, 1.28, 0.05, 0.024);
				box(f, "#e1dbce", x, y - 0.81, z + 0.13, 1.6, 0.085, 0.29);
				if (!side && i === 1) {
					box(f, "#835441", x, y - 0.694, z + 0.23, 0.983, 0.16, 0.17);
					for (let j = -4; j <= 4; j++) {
						const plant = mesh(
							f,
							bush,
							greens[1],
							x + j * 0.106,
							y - 0.576,
							z + 0.216,
						);
						plant.scale.set(0.101, 0.083, 0.087);
						const flower = mesh(
							f,
							treeLeaf,
							row ? "#df5647" : "#f2e7ba",
							x + j * 0.104,
							y - 0.526 + 0.031 * Math.sin(j * 3),
							z + 0.29,
						);
						flower.scale.setScalar(0.039);
					}
				}
				if (!side && i)
					for (const d of [-1, 1])
						box(f, trim, x + d * 0.98, y, z + 0.072, 0.44, 1.52, 0.07);
			}
	}
}
const lantern = new T.MeshStandardMaterial({
	color: "#fff8df",
	emissive: "#ffdda6",
	emissiveIntensity: 0,
});
lantern.name = "Lamp diffuser";
export function lamp(s: T.Group, x: number, z: number, side: number) {
	const s1 = group(s, x, 0, z);
	cylinder(s1, "#737d80", 0, 3.55, 0, 0.073, 7.1);
	cylinder(s1, iron, 0, 0.61, 0, 0.115, 1.22);
	rod(s1, "#737d80", vec(0, 6.55, 0), vec(side * 0.92, 7.15, 0), 0.062);
	box(s1, iron, side * 1.12, 7.12, 0, 0.93, 0.14, 0.36);
	box(s1, lantern, side * 1.18, 7.04, 0, 0.65, 0.045, 0.29);
	group(s1, side * 1.18, 6.99, 0).name = "Street lamp";
}
function sign(s: T.Group, x: number, z: number, rot: number, name: string) {
	const g = group(s, x, 0, z);
	g.rotation.y = rot;
	cylinder(g, "#a6acad", 0, 1.43, 0, 0.042, 2.86);
	const map = canvasTexture(512, 512, (c) => {
		c.fillStyle = "#fffcf3";
		c.fillRect(0, 0, 512, 512);
		c.lineWidth = 57;
		c.strokeStyle = "#cd2621";
		c.beginPath();
		c.arc(256, 256, 222, 0, Math.PI * 2);
		c.stroke();
		c.font = "bold 246px Arial";
		c.fillStyle = "#172027";
		c.textAlign = "center";
		c.fillText("30", 256, 342);
	});
	cylinder(g, iron, 0, 2.55, 0.025, 0.365, 0.058, 52).rotation.x = Math.PI / 2;
	mesh(
		g,
		new T.CircleGeometry(0.36, 56),
		new T.MeshBasicMaterial({ map }),
		0,
		2.55,
		0.058,
	).castShadow = false;
	if (!name) return;
	const txt = canvasTexture(1024, 176, (c) => {
		c.fillStyle = "#215182";
		c.fillRect(0, 0, 1024, 176);
		c.lineWidth = 6;
		c.strokeStyle = "white";
		c.strokeRect(8, 8, 1008, 160);
		c.fillStyle = "white";
		c.font = "bold 120px Arial";
		c.textAlign = "center";
		c.fillText(name, 512, 128);
	});
	box(g, iron, 0, 3.17, 0, 1.64, 0.305, 0.066);
	panel(g, new T.MeshBasicMaterial({ map: txt }), 0, 3.17, 0.036, 1.61, 0.28);
}
const coneRings = Array.from({ length: 5 }, (_, i) => {
	const r = 0.148 - 0.024 * i;
	return keepShared(new T.CylinderGeometry(r - 0.024, r, 0.105, 16));
});
export function cone(parent: T.Group, x: number, z: number) {
	const g = group(parent, x, 0, z);
	box(g, "#313437", 0, 0.041, 0, 0.35, 0.08, 0.35);
	for (let i = 0; i < 5; i++) {
		mesh(
			g,
			coneRings[i],
			i % 2 ? "#f8f6e8" : "#fa5a16",
			0,
			0.129 + 0.105 * i,
			0,
		);
	}
	return g;
}
function fence(s: T.Group, x: number, z: number, angle: number) {
	const g = group(s, x, 0.09, z);
	g.rotation.y = angle;
	box(g, "#b3aca0", 0, 0.155, 0, 0.36, 0.31, 11.8);
	const wood = pick(["#805d42", "#867260", "#54635e"]);
	for (let i = 0; i < 48; i++)
		box(g, wood, 0, 0.682, i * 0.245 - 5.77, 0.091, 0.93, 0.151);
	for (const y of [0.48, 0.973]) box(g, wood, 0.052, y, 0, 0.068, 0.095, 11.8);
	for (let j = -2; j <= 2; j++)
		box(g, "#cec7bb", 0, 0.698, j * 2.91, 0.37, 1.4, 0.37);
	for (let j = -5; j <= 5; j++) {
		const hedge = mesh(g, bush, pick(greens), 0.83, 0.994, j);
		hedge.scale.set(0.82, 0.83 + rand() * 0.39, 0.95);
	}
	// Flush enamel street numbers and letterboxes on the gateposts.
	const mailbox = group(g, -0.225, 0.94, 2.91);
	mailbox.rotation.y = -Math.PI / 2;
	box(mailbox, iron, 0, 0, 0, 0.4, 0.32, 0.13);
	box(mailbox, "#adb6b6", 0, 0.075, 0.075, 0.36, 0.065, 0.037);
	box(mailbox, "#272b2c", 0, 0.042, 0.084, 0.31, 0.012, 0.014);
	box(mailbox, "#eee9df", 0, -0.05, 0.07, 0.17, 0.047, 0.015);
	const number = 2 + Math.round((z + 42) / 7) + Number(x < 0);
	const tag = canvasTexture(96, 84, (c) => {
		c.fillStyle = "#204476";
		c.fillRect(0, 0, 96, 84);
		c.strokeStyle = "#fff";
		c.lineWidth = 3;
		c.strokeRect(4, 4, 88, 76);
		c.fillStyle = "#fff";
		c.font = "bold 59px Arial";
		c.textAlign = "center";
		c.fillText(String(number), 48, 62);
	});
	panel(
		mailbox,
		new T.MeshStandardMaterial({ map: tag }),
		0,
		0.28,
		0.046,
		0.23,
		0.198,
	);
	if (z % 28 !== 0) {
		const bin = group(g, -0.578, 0.049, 1.975);
		box(bin, "#384345", 0, 0.436, 0, 0.535, 0.814, 0.505);
		box(bin, x > 0 ? "#325c7d" : "#6a7653", 0, 0.872, 0, 0.574, 0.069, 0.542);
		box(bin, "#242b2c", 0.182, 0.891, 0, 0.113, 0.048, 0.578);
		for (const side of [-1, 1])
			cylinder(
				bin,
				"#23292b",
				0.212,
				0.064,
				0.253 * side,
				0.088,
				0.068,
				10,
			).rotation.x = Math.PI / 2;
	}
}
function barrier(s: T.Group, x: number, z: number, rot: number) {
	const g = group(s, x, 0, z);
	g.rotation.y = rot;
	for (const q of [-1, 1]) {
		box(g, iron, q * 0.94, 0.47, 0, 0.069, 0.94, 0.069);
		box(g, "#333838", q * 0.94, 0.09, 0, 0.38, 0.16, 0.63);
	}
	box(g, "#eee9df", 0, 0.85, 0, 2.55, 0.26, 0.061);
	for (let k = -2; k <= 2; k++)
		box(g, "#cd4029", 0.48 * k, 0.85, 0.032, 0.24, 0.25, 0.004).rotation.z =
			-0.23;
}

function depot(town: T.Group) {
	// West of the junction. The concrete apron ends at the far pavement edge.
	const g = group(town, -33, 0, -18);
	const blue = "#284e63",
		metal = "#727e86",
		stripe = "#eeac3b";
	const corrugated = canvasTexture(256, 64, (c) => {
		c.fillStyle = "#acbac0";
		c.fillRect(0, 0, 256, 64);
		for (let i = 0; i < 8; i++) {
			c.fillStyle = "#94a0a9";
			c.fillRect(32 * i, 0, 5, 64);
			c.fillStyle = "#d2dde0";
			c.fillRect(32 * i + 5, 0, 4, 64);
		}
	});
	corrugated.wrapS = T.RepeatWrapping;
	corrugated.repeat.x = 14;
	const siding = new T.MeshStandardMaterial({
		map: corrugated,
		roughness: 0.65,
		metalness: 0.1,
	});
	box(g, siding, 0, 3.8, -7, 26, 7.6, 14);
	box(g, blue, 0, 6.72, 0.07, 26.24, 1.15, 0.22);
	box(g, metal, 0, 7.63, -7, 26.3, 0.22, 14.4);
	box(g, metal, 0, 0.39, 0.01, 26, 0.78, 0.15);
	box(g, "#a09f98", 0, 0.025, 5.65, 26, 0.052, 11.3);
	for (let j = -3; j <= 3; j++)
		box(g, "#787f80", j * 4, 0.055, 5.65, 0.016, 0.005, 11.25);
	function label(
		text: string,
		x: number,
		y: number,
		width: number,
		ratio: number,
	) {
		const map = canvasTexture(ratio * 100, 100, (c) => {
			c.fillStyle = blue;
			c.fillRect(0, 0, ratio * 100, 100);
			c.fillStyle = "#f8fbfb";
			c.font = "bold 73px Arial";
			c.textAlign = "center";
			c.fillText(text, ratio * 50, 77, ratio * 95);
		});
		panel(
			g,
			new T.MeshStandardMaterial({ map }),
			x,
			y,
			0.203,
			width,
			width / ratio,
		);
	}
	label("WESTHOF    LOGISTIK", 4.94, 6.72, 10.8, 11);
	for (let j = 0; j < 3; j++) {
		const x = -9 + j * 5.58;
		box(g, iron, x, 2.29, 0.108, 4.52, 4.61, 0.14);
		box(g, "#dbe1e3", x, 2.21, 0.203, 4.04, 4.28, 0.067);
		for (let i = 1; i < 13; i++)
			box(g, metal, x, 0.09 + i * 0.323, 0.246, 4.012, 0.011, 0.014);
		for (const slot of [-1, 0, 1])
			box(g, "#344552", x + slot * 1.23, 1.867, 0.253, 1.07, 0.27, 0.021);
		for (const dir of [-1, 1]) {
			const pillar = x + dir * 2.166;
			cylinder(g, stripe, pillar, 0.487, 0.604, 0.088, 0.872, 12);
			for (const y of [0.29, 0.61])
				cylinder(g, "#333838", pillar, y, 0.604, 0.091, 0.13, 12);
			box(g, "#f3edc7", pillar, 0.056, 4.03, 0.095, 0.006, 6.53);
		}
		label(`TOR ${j + 1}`, x, 5.23, 2, 3);
	}
	box(g, blue, 8, 2.6, 0.084, 7.33, 4.97, 0.181);
	for (let i = 0; i < 3; i++) {
		const x = 5.81 + i * 2.16;
		box(g, "#e1e7e5", x, 3.983, 0.209, 2, 1.31, 0.1);
		box(g, "#405f6c", x, 3.983, 0.271, 1.87, 1.193, 0.024);
	}
	box(g, iron, 8, 2.811, 0.76, 7.55, 0.18, 1.62);
	box(g, "#c7d7d9", 8, 1.36, 0.233, 1.9, 2.61, 0.081);
	for (const dx of [-0.439, 0.439])
		box(g, "#344c59", 8 + dx, 1.59, 0.281, 0.773, 1.91, 0.067);
	for (const x of [-11.5, -6.32, -0.84, 4.18, 11.83])
		cylinder(g, metal, x, 3.7, 0.312, 0.061, 7.3);
	for (let j = 0; j < 4; j++) {
		const stack = group(g, 10.6, 0.063 + 0.34 * j, 3.9);
		stack.rotation.y = 0.12 * j;
		for (const x of [-0.5, 0, 0.5])
			box(stack, "#9b7955", x, 0.13, 0, 0.134, 0.112, 1.1);
		for (let i = 0; i < 7; i++)
			box(stack, "#bb9667", 0, 0.225, i * 0.166 - 0.5, 1.32, 0.08, 0.134);
	}
	for (const x of [-34, -22]) tree(town, x, 8.35, 6.7 + rand() * 2.2);
}
function park(town: T.Group) {
	// Alternating grass cuts, paths and benches make this leg visually distinct.
	for (let i = 0; i < 8; i++)
		box(
			town,
			i % 2 ? "#849e52" : "#819e4c",
			27,
			0.004,
			12 + i * 4.68,
			40,
			0.016,
			4.68,
		).castShadow = false;
	box(town, "#caba94", 15, 0.026, 25, 2.1, 0.024, 35);
	for (const z of [16, 36]) {
		box(town, "#d6c6a9", 10.4, 0.039, z, 7.2, 0.026, 1.81);
		const seat = group(town, 8.5, 0.064, z + 3.1);
		for (const d of [-1, 1]) {
			box(seat, iron, 0, 0.227, 0.768 * d, 0.53, 0.44, 0.058);
			box(seat, iron, 0.21, 0.631, 0.768 * d, 0.049, 0.696, 0.049).rotation.z =
				-0.106;
		}
		for (let i = 0; i < 5; i++) {
			box(seat, "#915634", i * 0.102 - 0.226, 0.45, 0, 0.089, 0.056, 1.992);
			box(
				seat,
				"#915634",
				0.177 + i * 0.01,
				0.56 + i * 0.097,
				0,
				0.05,
				0.077,
				1.99,
			);
		}
		cylinder(town, iron, 7.76, 0.417, z + 1.619, 0.216, 0.73, 12);
		cylinder(town, "#363f48", 7.76, 0.796, z + 1.619, 0.231, 0.074, 12);
	}
	for (let i = 0; i < 8; i++)
		tree(town, 10 + rand() * 3, 10 + i * 4.8, 6 + rand() * 3, false);
	for (let i = 0; i < 16; i++)
		conifer(town, 26 + rand() * 17, 7 + i * 2.54, 8 + rand() * 7);
	const bank = mesh(town, bush, "#759949", 21, -2.16, 22);
	bank.scale.set(6, 3.58, 10);
	const log = "#896e48";
	for (let i = 0; i <= 10; i++)
		cylinder(town, log, 7.1, 0.378, 9 + i * 3.52, 0.073, 0.783, 7);
	for (let i = 0; i < 10; i++) {
		if (i === 2 || i === 7 || i === 8) continue;
		for (const y of [0.324, 0.635])
			box(town, log, 7.083, y, 10.76 + i * 3.52, 0.073, 0.12, 3.53);
	}
}
export function environment(s: T.Scene) {
	sky(s);
	const town = group(s);
	town.name = "Town";
	streets(town);
	for (const side of [-1, 1]) {
		for (let j = -3; j <= 3; j++) {
			const z = j * 14;
			if ((side < 0 && !j) || (side > 0 && j >= 1)) continue;
			house(
				town,
				side * (side < 0 && Math.abs(j) === 1 ? 14 : 16 + rand() * 3),
				z,
				(-side * Math.PI) / 2,
			);
			fence(town, side * 7.52, z, side > 0 ? 0 : Math.PI);
			if (j !== 0)
				tree(
					town,
					side * (7.1 + rand() * 1.7),
					z + (side > 0 ? 4.7 : -4.3),
					7.6 + rand() * 3.4,
				);
			if (j % 2 !== 0) lamp(town, side * 5.96, z - 4, -side);
		}
		for (let k = 0; k < 8; k++)
			tree(town, side * (49 + rand() * 5), k * 13 - 44, 10 + rand() * 5, true);
		for (let k = -4; k <= 4; k++)
			tree(town, k * 5, side * (52 + rand() * 5), 8 + rand() * 4, true);
		for (let k = -1; k <= 1; k++)
			barrier(town, k * 2.9, side * 46, side < 0 ? 0 : Math.PI);
	}
	for (const x of [-28, -42]) {
		house(town, x, 16 + rand() * 2.6, Math.PI);
		fence(town, x, 7.4, -Math.PI / 2);
		tree(town, x + 2.1, 8.46, 7 + rand() * 3);
	}
	depot(town);
	park(town);
	for (const z of [-55, 55]) {
		if (z < 0) for (const x of [-18, -5, 9, 22]) house(town, x, z, 0);
		for (let i = -9; i <= 9; i++) {
			const hedge = mesh(
				town,
				bush,
				pick(greens),
				i * 2,
				1.3,
				Math.sign(z) * 48,
			);
			hedge.scale.set(2, 1.3 + rand(), 1.7);
		}
	}
	for (let i = 0; i < 26; i++) {
		const t = i * 0.24;
		const x = Math.sin(t) * 103,
			z = Math.cos(t) * 103;
		// Keep the training yard and its approaches level.
		if (x > 20 && Math.abs(z) < 70) continue;
		const hill = mesh(
			town,
			bush,
			pick(["#588063", "#69855c", "#637d6a"]),
			x,
			-9,
			z,
		);
		hill.scale.set(39, 14 + rand() * 9, 35);
		hill.castShadow = false;
	}
	for (const x of [-39, -28, -13])
		for (const s of [-1, 1]) {
			const drain = group(town, x, 0.008, s * (h - 0.211));
			box(drain, "#373f45", 0, 0.004, 0, 0.64, 0.008, 0.38);
			for (let i = -4; i <= 4; i++)
				box(drain, "#73787b", i * 0.063, 0.011, 0, 0.028, 0.009, 0.37);
		}
	sign(town, h + 0.59, -25.1, -0.17, "Lindenweg");
	sign(town, -h - 0.65, 27, Math.PI - 0.15, "Lindenweg");
	sign(town, -12, -h - 0.65, Math.PI / 2, "Bergstraße");
	lamp(town, h + 1.26, -5.1, -1);
	lamp(town, -15.6, -h - 1.38, 1);
	lamp(town, -32.2, h + 0.78, -1);
	lamp(town, h + 1.32, 13.8, -1);
	for (const z of [-39.4, -33.5, -21.5, 12, 25, 33]) {
		for (const side of [-1, 1])
			cone(town, side * (h + 0.31), z + side * 0.4).position.y = 0.12;
	}
	batch(town);
	return town;
}
