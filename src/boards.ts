import * as T from "three";
import { canvasTexture, mesh } from "./shapes.ts";

// Signs, street names, house numbers and labels of one place. All of them are
// painted on one sheet, so they share a texture and a draw call. They keep a
// little brightness at night, as printed boards do in the light of the lamps.
const size = 1024;
const margin = 3;
type Draw = (
	c: CanvasRenderingContext2D,
	width: number,
	height: number,
) => void;

export class Boards {
	private canvas?: CanvasRenderingContext2D;
	private material: T.MeshLambertMaterial;
	private x = 0;
	private y = 0;
	private row = 0;
	constructor() {
		const map =
			typeof document === "undefined"
				? new T.Texture()
				: canvasTexture(size, size, (c) => {
						this.canvas = c;
					});
		this.material = new T.MeshLambertMaterial({
			map,
			emissiveMap: map,
			emissive: "#ffffff",
			emissiveIntensity: 0.2,
		});
		this.material.name = "Boards";
	}

	// Paint a picture of this many pixels and show it on a shape whose own
	// texture coordinates run from 0 to 1. The sheet is uploaded with the first
	// frame, so finish painting before that.
	add(
		parent: T.Object3D,
		geometry: T.BufferGeometry,
		[x, y, z]: [number, number, number],
		[width, height]: [number, number],
		draw: Draw,
	) {
		if (this.x + width + margin > size) {
			this.x = 0;
			this.y += this.row + margin;
			this.row = 0;
		}
		if (this.y + height > size) throw new Error("The sheet of boards is full");
		const left = this.x,
			top = this.y;
		this.x += width + margin;
		this.row = Math.max(this.row, height);
		const c = this.canvas;
		if (c) {
			c.save();
			c.translate(left, top);
			c.beginPath();
			c.rect(0, 0, width, height);
			c.clip();
			draw(c, width, height);
			c.restore();
		}
		const uv = geometry.getAttribute("uv");
		for (let i = 0; i < uv.count; i++)
			uv.setXY(
				i,
				(left + 0.5 + uv.getX(i) * (width - 1)) / size,
				1 - (top + 0.5 + (1 - uv.getY(i)) * (height - 1)) / size,
			);
		const board = mesh(parent, geometry, this.material, x, y, z);
		board.castShadow = false;
		return board;
	}

	// One line of text on a coloured ground, with an optional border.
	label(
		parent: T.Object3D,
		at: [number, number, number],
		[width, height]: [number, number],
		text: string,
		ground: string,
		{ pixels = 96, border = 0, ink = "#f6f5ef" } = {},
	) {
		const across = Math.round((pixels * width) / height);
		return this.add(
			parent,
			new T.PlaneGeometry(width, height),
			at,
			[across, pixels],
			(c, w, h) => {
				c.fillStyle = ground;
				c.fillRect(0, 0, w, h);
				if (border) {
					c.strokeStyle = ink;
					c.lineWidth = border;
					c.strokeRect(
						1.4 * border,
						1.4 * border,
						w - 2.8 * border,
						h - 2.8 * border,
					);
				}
				c.fillStyle = ink;
				c.font = `bold ${Math.round(h * 0.68)}px Arial`;
				c.textAlign = "center";
				c.fillText(text, w / 2, h * 0.75, w * 0.92);
			},
		);
	}
}
