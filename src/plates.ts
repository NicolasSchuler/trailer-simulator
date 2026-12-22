import * as T from "three";
import { canvasTexture, keepShared } from "./shapes.ts";

const plates = new Map<string, T.MeshStandardMaterial>();

// A German number plate, 52 by 11 centimetres.
export function plateMaterial(town: string, number: string) {
	const text = `${town} ${number}`;
	let material = plates.get(text);
	if (!material) {
		const map = canvasTexture(1040, 220, (c) => draw(c, town, number));
		material = keepShared(
			new T.MeshStandardMaterial({
				map,
				emissiveMap: map,
				emissive: "#141414",
				roughness: 0.4,
			}),
			map,
		);
		plates.set(text, material);
	}
	return material;
}

function draw(c: CanvasRenderingContext2D, town: string, number: string) {
	const disc = (x: number, y: number, r: number, color: string) => {
		c.fillStyle = color;
		c.beginPath();
		c.arc(x, y, r, 0, 2 * Math.PI);
		c.fill();
	};
	c.fillStyle = "#16191c";
	c.fillRect(0, 0, 1040, 220);
	c.fillStyle = "#f8f8f0";
	c.fillRect(7, 7, 1026, 206);
	c.fillStyle = "#164a9c";
	c.fillRect(7, 7, 90, 206);
	for (let i = 0; i < 12; i++)
		disc(
			52 + 28 * Math.cos((i * Math.PI) / 6),
			62 + 28 * Math.sin((i * Math.PI) / 6),
			4,
			"#f9cc3a",
		);
	c.fillStyle = "#fff";
	c.font = "bold 74px Arial";
	c.fillText("D", 26, 188);
	c.fillStyle = "#101418";
	c.font = "bold 172px Arial";
	c.fillText(town, 118, 172, 230);
	c.fillText(number, 452, 172, 562);
	disc(396, 66, 31, "#7ba568");
	disc(396, 154, 31, "#c9d0d2");
}
