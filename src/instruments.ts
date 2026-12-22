import * as T from "three";
import { decimal, t } from "./language.ts";
import { rad } from "./rig.ts";
import { box, canvasTexture, group, panel } from "./shapes.ts";

type Context = CanvasRenderingContext2D;
const ice = "#edf7ff";
function text(
	c: Context,
	str: string,
	x: number,
	y: number,
	size: number,
	color = ice,
	bold = true,
) {
	c.textAlign = "center";
	c.textBaseline = "middle";
	c.fillStyle = color;
	c.font = `${bold ? "bold " : ""}${size}px Arial`;
	c.fillText(str, x, y);
}
function arc(
	c: Context,
	r: number,
	begin: number,
	end: number,
	color: string,
	width: number,
) {
	c.lineWidth = width;
	c.strokeStyle = color;
	c.beginPath();
	c.arc(0, 0, r, begin, end);
	c.stroke();
}
function dial(
	c: Context,
	x: number,
	rev: boolean,
	value: number,
	sport = false,
) {
	c.save();
	c.translate(x, sport ? 194 : 244);
	const scale = sport ? 0.84 : 0.88;
	c.scale(scale, scale);
	const wash = c.createLinearGradient(0, -195, 0, 195);
	wash.addColorStop(0, "#2d3740");
	wash.addColorStop(0.46, "#12181e");
	wash.addColorStop(1, "#080e13");
	c.fillStyle = wash;
	c.beginPath();
	c.arc(0, 0, 195, 0, Math.PI * 2);
	c.fill();
	const a = 0.765 * Math.PI,
		sweep = Math.PI * 1.47;
	const lines = rev ? 40 : 60;
	const rim = sport ? "#d53226" : "#829aa9";
	arc(c, 192, 0, Math.PI * 2, rim, 5);
	arc(c, 180, a, a + sweep, sport ? "#5c2726" : "#47596a", 10);
	if (rev) arc(c, 180, a + sweep * 0.805, a + sweep, "#f34b3f", 10);
	if (sport) arc(c, 180, a, a + sweep * value, "#ffb84c", 13);
	for (let i = 0; i <= lines; i++) {
		const t = a + (sweep * i) / lines,
			u = Math.cos(t),
			v = Math.sin(t);
		const major = i % 5 === 0;
		const radius = major ? 149 : 166;
		const color = rev && i / lines > 0.8 ? "#ff6045" : ice;
		c.lineWidth = major ? 5 : 2;
		c.strokeStyle = color;
		c.beginPath();
		c.moveTo(u * 178, v * 178);
		c.lineTo(u * radius, v * radius);
		c.stroke();
		if (major && (rev || i % 10 === 0))
			text(
				c,
				String(rev ? i / 5 : i * 4),
				u * 124,
				v * 124,
				rev ? 35 : 28,
				color,
				false,
			);
	}
	c.save();
	c.rotate(a + sweep * value);
	c.beginPath();
	c.moveTo(sport ? 88 : -38, -6);
	c.lineTo(168, -1);
	c.lineTo(168, 2);
	c.lineTo(sport ? 88 : -38, 6);
	c.fillStyle = sport ? "#ffe174" : "#ff5337";
	c.fill();
	c.restore();
	if (!sport) {
		arc(c, 14, 0, Math.PI * 2, "#85919b", 8);
		text(c, rev ? "×1000" : "km/h", 0, 72, 23, "#b4c6d6", false);
	}
	c.restore();
}

function telltales(
	c: Context,
	indicator: number,
	lowBeam: boolean,
	fog: boolean,
	sport: boolean,
) {
	for (const sign of [-1, 1]) {
		c.save();
		c.translate(600 + sign * (sport ? 281 : 98), sport ? 94 : 83);
		c.scale(sign * 1.24, 1.24);
		const lit = indicator === sign || indicator === 2;
		c.fillStyle = lit ? "#76ff8d" : "#42515c";
		if (lit) {
			c.shadowColor = "#37ef62";
			c.shadowBlur = 18;
		}
		c.beginPath();
		c.moveTo(24, 0);
		c.lineTo(0, -21);
		c.lineTo(0, -9);
		c.lineTo(-23, -9);
		c.lineTo(-23, 9);
		c.lineTo(0, 9);
		c.lineTo(0, 21);
		c.fill();
		c.restore();
	}
	for (const sign of [-1, 1]) {
		if (sign === -1 ? !lowBeam : !fog) continue;
		c.save();
		c.translate(600 + sign * (sport ? 264 : 98), sport ? 330 : 323);
		c.scale(-sign, 1);
		c.strokeStyle = sign === -1 ? "#70ff91" : "#ffbc42";
		c.lineWidth = 5;
		c.beginPath();
		c.moveTo(0, -14);
		c.bezierCurveTo(35, -14, 35, 14, 0, 14);
		c.closePath();
		for (let i = -1; i <= 1; i++) {
			c.moveTo(-5, i * 11 - 3);
			c.lineTo(-25, i * 11 + (sign === 1 ? -3 : 5));
		}
		if (sign === 1) {
			c.moveTo(-16, -23);
			c.bezierCurveTo(-31, -8, -1, 8, -16, 23);
		}
		c.stroke();
		c.restore();
	}
}

// The car is fixed nose up on the display. Rotate the trailer about the
// hitch, so a clockwise articulation swings its tail to the driver's left.
function trailerIcon(c: Context, bend: number, accent: string) {
	c.save();
	c.translate(183, 197);
	c.fillStyle = accent;
	c.beginPath();
	c.roundRect(-26, -120, 52, 109, 12);
	c.fill();
	c.fillStyle = "#182331";
	c.beginPath();
	c.roundRect(-22, -90, 44, 58, 7);
	c.fill();
	c.fillStyle = accent;
	c.fillRect(-18, -76, 36, 34);
	c.strokeStyle = ice;
	c.lineWidth = 5;
	c.beginPath();
	c.moveTo(0, -11);
	c.lineTo(0, 0);
	c.stroke();
	c.rotate(bend);
	c.beginPath();
	c.moveTo(-16, 36);
	c.lineTo(0, 0);
	c.lineTo(16, 36);
	c.stroke();
	c.fillStyle = ice;
	c.beginPath();
	c.roundRect(-29, 34, 58, 95, 4);
	c.fill();
	c.fillStyle = "#f44c44";
	for (const x of [-23, 12]) c.fillRect(x, 121, 11, 6);
	c.restore();
}

// Keep speed and gear within sight on the centre display when the
// handwheel spokes sweep across the cluster. Solo omits articulation.
export function driveDisplay(centre: T.Group, sport: boolean) {
	const tex = canvasTexture(720, 370, () => {});
	const c = tex.image.getContext("2d");
	if (!c) throw new Error("Cannot render the centre display.");
	panel(
		centre,
		new T.MeshBasicMaterial({ map: tex }),
		0,
		-0.091,
		0.08,
		0.312,
		0.163,
	);
	const accent = sport ? "#ff7355" : "#acdfff";
	let previous = "";
	return (speed: number, gear: string, bend: number | null) => {
		const kmh = decimal(Math.abs(speed * 3.6), 1);
		const angle = bend === null ? null : Math.round(bend / rad);
		const key = [kmh, gear, angle].join();
		if (previous === key) return;
		previous = key;
		c.fillStyle = sport ? "#1f1211" : "#0e171d";
		c.fillRect(0, 0, 720, 370);
		if (angle !== null) trailerIcon(c, angle * rad, accent);
		c.fillStyle = accent;
		c.fillRect(309, 129, 351, 3);
		text(c, sport ? "SPORT" : "COMFORT", 401, 75, 35, accent);
		c.beginPath();
		c.roundRect(530, 23, 97, 91, 13);
		c.fill();
		text(c, gear, 578, 73, 78, "#10151d");
		text(c, kmh, 565, 214, 106);
		text(c, "km/h", 565, 305, 41, accent);
		tex.needsUpdate = true;
	};
}

export function instruments(root: T.Group, sport: boolean) {
	const tex = canvasTexture(1200, 436, () => {});
	const context = tex.image.getContext("2d");
	if (!context) throw new Error("Cannot render the instrument cluster.");
	const cluster = group(root, 0, -0.339, -0.763);
	cluster.rotation.x = -0.416;
	box(cluster, "#0e1114", 0, 0, -0.042, 0.425, 0.181, 0.076, 0.033);
	box(
		cluster,
		sport ? "#652724" : "#636d73",
		0,
		0,
		-0.013,
		0.395,
		0.153,
		0.022,
		0.01,
	);
	box(cluster, "#090d10", 0, 0, -0.007, 0.39, 0.148, 0.019, 0.009);
	panel(
		cluster,
		new T.MeshBasicMaterial({ map: tex }),
		0,
		0,
		0.0036,
		0.38,
		0.138,
	);
	let prev = "";
	return (
		speed: number,
		gear: string,
		rpm: number,
		indicator = 0,
		lowBeam = false,
		fog = false,
		parkingBrake = false,
	) => {
		const kmh = Math.abs(speed * 3.6);
		// Quantise the gauge texture updates without changing the engine model.
		const indicated = Math.round(rpm / 10) * 10;
		const key = [
			kmh.toFixed(1),
			gear,
			indicated,
			indicator,
			lowBeam,
			fog,
			parkingBrake,
		].join();
		if (key === prev) return;
		prev = key;
		const c = context;
		const rev = Math.min(1, indicated / 8000);
		c.fillStyle = "#080d11";
		c.fillRect(0, 0, 1200, 436);
		if (sport) {
			for (const sign of [-1, 1]) {
				c.save();
				c.translate(600, 0);
				c.scale(sign, 1);
				const g = c.createLinearGradient(154, 0, 555, 0);
				g.addColorStop(0, "#7a281c");
				g.addColorStop(0.8, "#1c1314");
				g.addColorStop(1, "#090b0f");
				c.fillStyle = g;
				c.beginPath();
				c.moveTo(165, 136);
				c.lineTo(520, 136);
				c.lineTo(550, 303);
				c.lineTo(170, 303);
				c.fill();
				c.strokeStyle = "#e1482c";
				c.lineWidth = 4;
				c.beginPath();
				c.moveTo(166, 112);
				c.lineTo(227, 136);
				c.lineTo(543, 136);
				c.stroke();
				c.restore();
			}
			dial(c, 600, true, rev, true);
			text(c, gear, 600, 182, 104, "#ffcd68");
			text(c, "SPORT", 600, 260, 26);
			text(c, decimal(kmh, 1), 303, 208, 88);
			text(c, "km/h", 303, 274, 30, "#d7c8c0");
			text(c, String(indicated), 890, 208, 66);
			text(c, t("rpm"), 890, 274, 30, "#d7c8c0");
		} else {
			dial(c, 289, true, rev);
			dial(c, 911, false, kmh / 240);
			text(c, decimal(kmh, 1), 600, 167, 102);
			text(c, "km/h", 600, 237, 32, "#b7d0de", false);
			c.fillStyle = "#2c3b48";
			c.fillRect(478, 273, 244, 3);
			text(c, gear, 600, 328, 66, "#ffca65");
		}
		telltales(c, indicator, lowBeam, fog, sport);
		if (!indicated) text(c, t("ENGINE STOPPED"), 600, 401, 36, "#ff6a41");
		if (parkingBrake)
			text(c, "(P)", sport ? 406 : 600, sport ? 328 : 70, 42, "#ff4936");
		tex.needsUpdate = true;
	};
}
