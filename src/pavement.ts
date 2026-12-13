import * as T from "three";
import { canvasTexture, grain, randomSource } from "./shapes.ts";

// ShapeGeometry retains metre coordinates as UVs. One large run of asphalt
// keeps tyre traces and repair seams anchored at the bends. The two practice
// streets are three texture spans apart so both can reuse this material.
export function pavement() {
	const width = 170 / 3,
		depth = 96,
		n = 1024,
		x0 = 49;
	const random = randomSource(587);
	const albedo = canvasTexture(n, n * 2, (c) => {
		c.fillStyle = "#686b6a";
		c.fillRect(0, 0, n, n * 2);
		c.save();
		c.scale(n / width, (2 * n) / depth);
		c.translate(x0, depth / 2);
		// Patched utilities and dribbled strips of dark tar.
		for (let i = 0; i < 48; i++) {
			c.save();
			if (i % 2) c.rotate(Math.PI / 2);
			const x = (random() - 0.5) * 8.4,
				z = (random() - 0.5) * 90;
			c.translate(x, z);
			if (i % 4 === 0) {
				c.fillStyle = "rgba(22,27,32,.11)";
				c.strokeStyle = "rgba(14,17,19,.17)";
				c.lineWidth = 0.043;
				c.beginPath();
				c.roundRect(
					-0.51,
					-0.82,
					0.79 + random() * 0.83,
					1.56 + random(),
					0.08,
				);
				c.fill();
				c.stroke();
			} else {
				c.strokeStyle = "rgba(18,19,21,.29)";
				c.lineWidth = 0.019 + random() * 0.033;
				c.lineJoin = "round";
				c.beginPath();
				c.moveTo(0, 0);
				let offset = 0;
				for (let j = 1; j < 26; j++) {
					offset += (random() - 0.5) * 0.117;
					c.lineTo(offset + 0.03 * Math.sin(j), j * 0.129);
				}
				c.stroke();
			}
			c.restore();
		}
		// Diffuse wheel wear on straight runs, shorter dark scuffs on tight arcs.
		for (const side of [-1, 1]) {
			for (const direction of [-1, 1]) {
				c.save();
				if (direction < 0) c.rotate(Math.PI / 2);
				for (const centre of [2.28, -2.28]) {
					const x = centre + 0.793 * side;
					const fade = c.createLinearGradient(x - 0.62, 0, x + 0.62, 0);
					fade.addColorStop(0, "rgba(29,31,34,0)");
					fade.addColorStop(0.47, "rgba(29,31,34,.116)");
					fade.addColorStop(1, "rgba(29,31,34,0)");
					c.fillStyle = fade;
					c.fillRect(
						x - 0.62,
						direction > 0 ? -47 : 0,
						1.24,
						direction > 0 ? 94 : 47,
					);
				}
				c.restore();
			}
			for (let i = 0; i < 6; i++) {
				c.strokeStyle = "rgba(30,31,34,.046)";
				c.lineWidth = 0.045 + random() * 0.095;
				c.beginPath();
				c.arc(-8, -8, 8.52 + side * 0.78 + random() * 0.35, 0.27, 1.44);
				c.stroke();
			}
		}
		for (let i = 0; i < 1450; i++) {
			c.fillStyle =
				random() > 0.48 ? "rgba(45,39,26,.42)" : "rgba(167,125,55,.52)";
			const x = (i % 2 ? -1 : 1) * (4.59 - 0.72 * random() ** 3),
				z = (random() - 0.5) * 94;
			if (x < 0 && Math.abs(z) < 7.8) continue;
			c.fillRect(x, z, 0.025 + 0.082 * random(), 0.018 + 0.046 * random());
		}
		c.restore();
		const bitmap = c.getImageData(0, 0, n, n * 2);
		for (let i = 0; i < bitmap.data.length; i += 4) {
			const strength = 33 * (random() + random() - 1);
			for (let j = 0; j < 3; j++) bitmap.data[i + j] += strength;
		}
		c.putImageData(bitmap, 0, 0);
	});
	albedo.wrapS = albedo.wrapT = T.RepeatWrapping;
	albedo.repeat.set(1 / width, 1 / depth);
	albedo.offset.set(x0 / width, 0.5);
	const grit = grain("#999999", 117, 256);
	grit.repeat.set(0.31, 0.31);
	return new T.MeshStandardMaterial({
		map: albedo,
		bumpMap: grit,
		bumpScale: 0.0018,
		roughness: 0.915,
	});
}
