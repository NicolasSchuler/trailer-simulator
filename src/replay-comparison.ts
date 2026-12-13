import { type PerspectiveCamera, Vector3 } from "three";
import { canCompare, measure, projectSteering } from "./replay-analysis.ts";
import {
	angle,
	axle,
	ball,
	body,
	carWidth,
	handwheelDegrees,
	lock,
	offset,
	outline,
	type Point,
	type Rig,
	rad,
	steeringRatio,
} from "./rig.ts";
import type { Session } from "./session.ts";

const amber = "#ffd266";
const mint = "#69ffd9";
const max = handwheelDegrees(lock);
const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
	document.getElementById(id) as T;
const wheel = (degrees: number) =>
	degrees === 0 ? "Centre" : `${Math.abs(degrees)}° ${degrees < 0 ? "L" : "R"}`;
const bend = (p: Rig) => `${(angle(p.trailer - p.yaw) / rad).toFixed(1)}°`;

export const comparePanel = `
<div id="compareLayer" hidden>
<canvas id="comparisonPlot" aria-hidden="true"></canvas>
<aside aria-label="Steering comparison" class="comparePanel">
<div class="matchTable">
<div class="matchLegend"><small>At this point</small><small>Wheel</small><small id="headingMetric">Hitch</small></div>
<div><span>As driven</span><strong id="actualWheel"></strong><strong id="actualBend"></strong></div>
<div class="idealPath"><span>Example</span><strong id="idealWheel"></strong><strong id="idealBend"></strong></div>
</div>
<p id="matchDistance"></p>
<button id="firstDeparture" hidden>First departure ↗</button>
<details id="experiment" open>
<summary>Try different steering</summary>
<label class="testLock">Target wheel <output for="trialWheel" id="trialReading"></output></label>
<input aria-label="Alternative steering wheel angle in degrees" id="trialWheel" type="range" min="-${max}" max="${max}" step="1" value="0">
<div class="experimentPresets"><button id="trialLeft">−30°</button><button id="trialCentre">Centre</button><button id="trialSample">Example</button><button id="trialRight">+30°</button></div>
<p id="testDistance"></p>
<div class="testVehicle"><span>Keep wheel</span><b id="holdResult"></b></div>
<div class="testVehicle trialPath"><span>Try instead</span><b id="turnResult"></b></div>
<small>Traffic held still. Only the preview changes.</small>
</details>
</aside>
</div>`;

// Project the paths through the actual overhead camera. This keeps them
// registered to the road on tall screens and after any field-of-view change.
function plot(canvas: HTMLCanvasElement, camera: PerspectiveCamera) {
	const w = canvas.clientWidth,
		h = canvas.clientHeight;
	const ratio = Math.min(2, window.devicePixelRatio || 1);
	if (canvas.width !== Math.round(w * ratio))
		canvas.width = Math.round(w * ratio);
	if (canvas.height !== Math.round(h * ratio))
		canvas.height = Math.round(h * ratio);
	const c = canvas.getContext("2d");
	if (!c || !w || !h) return;
	c.setTransform(ratio, 0, 0, ratio, 0, 0);
	c.clearRect(0, 0, w, h);
	c.lineCap = "round";
	c.lineJoin = "round";
	const v = new Vector3();
	return (
		points: Point[],
		color: string,
		dash: number[] = [],
		face = false,
		width = 2,
	) => {
		c.beginPath();
		for (const p of points) {
			v.set(p.x, 0.05, p.z).project(camera);
			c.lineTo((v.x + 1) * w * 0.5, (1 - v.y) * h * 0.5);
		}
		if (face) {
			c.closePath();
			c.fillStyle = `${color}28`;
			c.fill();
		}
		c.setLineDash(dash);
		c.strokeStyle = "#091a25b8";
		c.lineWidth = width + 2.6;
		c.stroke();
		c.strokeStyle = color;
		c.lineWidth = width;
		c.stroke();
	};
}

export class Comparison {
	private layer = byId("compareLayer");
	private slider = byId<HTMLInputElement>("trialWheel");
	private experiment = byId<HTMLDetailsElement>("experiment");
	private reference = 0;
	private camera: PerspectiveCamera;
	private trace: Point[];

	constructor(
		camera: PerspectiveCamera,
		trace: Point[],
		refresh: () => void,
		departure?: () => void,
	) {
		this.camera = camera;
		this.trace = trace;
		const set = (value: number) => {
			this.slider.value = String(value);
			refresh();
		};
		this.slider.oninput = refresh;
		this.experiment.ontoggle = refresh;
		byId("trialLeft").onclick = () => set(Number(this.slider.value) - 30);
		byId("trialRight").onclick = () => set(Number(this.slider.value) + 30);
		byId("trialCentre").onclick = () => set(0);
		byId("trialSample").onclick = () => set(this.reference);
		if (departure) {
			byId("firstDeparture").hidden = false;
			byId("firstDeparture").onclick = departure;
		}
	}
	hide() {
		this.layer.hidden = true;
	}
	draw(s: Session) {
		if (!canCompare(s)) return this.hide();
		this.layer.hidden = false;
		const m = measure(s);
		const d = s.d,
			b = body(d);
		const line = plot(byId<HTMLCanvasElement>("comparisonPlot"), this.camera);
		if (!line) return;
		const centre = (p: Rig) => (s.attached ? axle(p, d) : ball(p, d));
		const ghost = (p: Rig, color: string, dash: number[]) => {
			line(outline(p, carWidth, b.carFront, b.carBack), color, dash, true);
			const nose = offset(p, 0, -b.carFront + 0.32);
			line(
				[
					offset(p, -0.5, -b.carFront + 0.95),
					nose,
					offset(p, 0.5, -b.carFront + 0.95),
				],
				color,
			);
			if (s.attached) {
				const a = axle(p, d);
				line(outline(a, d.width, b.boxFront, b.boxBack), color, dash, true);
				line(
					[
						offset(a, -d.width * 0.34, -b.boxFront),
						ball(p, d),
						offset(a, d.width * 0.34, -b.boxFront),
					],
					color,
					[],
					false,
					1.3,
				);
				line(
					[offset(a, -d.width / 2, 0), offset(a, d.width / 2, 0)],
					color,
					[],
					false,
					2.4,
				);
			}
		};
		const route = s.route.path
			.filter((_, i) => !(i % 8) || i === s.end)
			.map(centre);
		line(this.trace, "#f2f7ff", [], false, 1.9);
		line(route, amber, [6, 6]);
		ghost(m.reference, amber, [7, 4]);
		this.reference = handwheelDegrees(m.reference.steer);
		const label = (id: string, text: string) => {
			const element = byId(id);
			if (element.textContent !== text) element.textContent = text;
		};
		const angleText = (p: Rig) =>
			s.attached ? bend(p) : `${(angle(p.yaw) / rad).toFixed(1)}°`;
		label("actualWheel", wheel(handwheelDegrees(s.steer)));
		label("idealWheel", wheel(this.reference));
		label("headingMetric", s.attached ? "Hitch" : "Car");
		label("actualBend", angleText(s.pose));
		label("idealBend", angleText(m.reference));
		label(
			"matchDistance",
			`${s.attached ? "Trailer axle" : "Tow ball"} · ${Math.abs(m.lateral) < 0.005 ? "on the example line" : `${Math.abs(m.lateral).toFixed(2)} m ${m.lateral < 0 ? "left" : "right"} of example`}`,
		);
		if (!this.experiment.open) return;
		const alternative = Number(this.slider.value);
		const current = projectSteering(s, (s.steer * steeringRatio) / rad);
		const variant = projectSteering(s, alternative);
		line(variant.path.map(centre), mint);
		ghost(variant.path[variant.path.length - 1], mint, []);
		label("trialReading", wheel(alternative));
		this.slider.setAttribute("aria-valuetext", wheel(alternative));
		label(
			"testDistance",
			`${s.attached ? "Hitch angle" : "Car angle"} · 2 m ${variant.direction < 0 ? "back" : "ahead"} at 1 m/s`,
		);
		const report = (path: typeof current) =>
			path.stopped
				? `${path.stopped} · ${path.travelled.toFixed(2)} m`
				: angleText(path.path[path.path.length - 1]);
		label("holdResult", report(current));
		label("turnResult", report(variant));
	}
}
