import { type PerspectiveCamera, Vector3 } from "three";
import { decimal, shown, t } from "./language.ts";
import { attribute, el, label, on, show } from "./page.ts";
import { canCompare, measure, projectSteering } from "./replay-analysis.ts";
import {
	angle,
	axle,
	ball,
	body,
	carOutline,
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
import { wheelWords } from "./words.ts";

// The three lines on the road. replay.css shows a piece of each in the panel.
const own = "#f2f7ff";
const example = "#ffbf48";
const trial = "#7db8ff";
const most = handwheelDegrees(lock);

const row = (line: string, name: string, wheel: string, bend: string) =>
	`<tr><th scope="row" data-line="${line}">${t(name)}</th><td id="${wheel}"></td><td id="${bend}"></td></tr>`;
export const comparePanel = `<canvas id="comparisonPlot" aria-hidden="true" hidden></canvas>
<aside id="comparePanel" aria-label="${t("You beside the example")}" hidden>
<table><thead><tr><td></td><th scope="col">${t("Wheel")}</th><th scope="col" id="headingMetric">${t("Bend")}</th></tr></thead>
<tbody>${row("own", "You", "actualWheel", "actualBend")}${row("example", "Example", "idealWheel", "idealBend")}</tbody></table>
<p id="matchDistance"></p>
<button type="button" id="firstDeparture" hidden>${t("Show where you left it")}</button>
<details id="experiment" open><summary>${t("What if you had steered differently?")}</summary><div>
<p data-line="trial" id="trialReading"></p>
<input id="trialWheel" type="range" min="-${most}" max="${most}" step="1" value="0" aria-label="${t("Another steering angle")}">
<div class="presets"><button type="button" id="trialLeft">${t("More left")}</button><button type="button" id="trialCentre">${t("Straight")}</button><button type="button" id="trialSample">${t("Example")}</button><button type="button" id="trialRight">${t("More right")}</button></div>
<h3 id="testDistance"></h3>
<dl class="facts"><div><dt data-line="own">${t("As you steered")}</dt><dd id="holdResult"></dd></div><div><dt data-line="trial">${t("Steered like this")}</dt><dd id="turnResult"></dd></div></dl>
</div></details>
</aside>`;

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

// Where the trailer points against the car, or the car alone without one.
const turned = (s: Session, p: Rig) =>
	Math.round(angle(s.attached ? p.trailer - p.yaw : p.yaw) / rad);
const steerFor = (degrees: number) => (degrees * rad) / steeringRatio;

export class Comparison {
	private slider = el<HTMLInputElement>("trialWheel");
	private experiment = el<HTMLDetailsElement>("experiment");
	private reference = 0; // steering wheel of the example, degrees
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
		const { slider, experiment } = this;
		const set = (value: number) => {
			slider.value = String(value);
			refresh();
		};
		slider.oninput = refresh;
		experiment.ontoggle = refresh;
		// On a phone the experiment would push the two bends out of sight.
		const small = "(max-width: 42rem), (max-height: 30rem)";
		if (globalThis.matchMedia?.(small).matches) experiment.open = false;
		on("trialLeft", () => set(Number(slider.value) - 30));
		on("trialRight", () => set(Number(slider.value) + 30));
		on("trialCentre", () => set(0));
		on("trialSample", () => set(this.reference));
		show("firstDeparture", !!departure);
		if (departure) on("firstDeparture", departure);
	}
	hide(hidden = true) {
		show("comparisonPlot", !hidden);
		show("comparePanel", !hidden);
	}
	draw(s: Session) {
		if (!canCompare(s)) return this.hide();
		this.hide(false);
		const line = plot(el<HTMLCanvasElement>("comparisonPlot"), this.camera);
		if (!line) return;
		const { d } = s;
		const centre = (p: Rig) => (s.attached ? axle(p, d) : ball(p, d));
		const { reference, lateral } = measure(s);
		line(this.trace, own, [], false, 1.9);
		line(
			s.route.path.filter((_, i) => !(i % 8) || i === s.end).map(centre),
			example,
			[6, 6],
		);
		drawRig(line, s, reference, example, [7, 4]);
		this.reference = handwheelDegrees(reference.steer);
		this.describe(s, reference, lateral);
		if (!this.experiment.open) return;

		const degrees = Number(this.slider.value);
		const kept = projectSteering(s, handwheelDegrees(s.steer));
		const tried = projectSteering(s, degrees);
		line(tried.path.map(centre), trial);
		drawRig(line, s, tried.path[tried.path.length - 1], trial, []);
		label("trialReading", wheelWords(steerFor(degrees)));
		attribute("trialWheel", "aria-valuetext", wheelWords(steerFor(degrees)));
		label(
			"testDistance",
			t`${s.attached ? "Bend" : "Direction of the car"} after 2 m ${tried.direction < 0 ? "back" : "forward"}`,
		);
		const outcome = ({ path, stopped, travelled }: typeof kept) =>
			stopped
				? t`${shown(stopped)} after ${decimal(travelled, 1)}\u00a0m`
				: `${Math.abs(turned(s, path[path.length - 1]))}°`;
		label("holdResult", outcome(kept));
		label("turnResult", outcome(tried));
	}
	private describe(
		s: Session,
		reference: Rig & { steer: number },
		lateral: number,
	) {
		const mine = turned(s, s.pose),
			good = turned(s, reference);
		const opposite =
			mine * good < 0 && Math.min(Math.abs(mine), Math.abs(good)) > 1;
		label("headingMetric", s.attached ? "Bend" : "Direction");
		label("actualWheel", wheelWords(s.steer));
		label("idealWheel", wheelWords(reference.steer));
		label(
			"actualBend",
			`${Math.abs(mine)}°${t(opposite ? " the other way" : "")}`,
		);
		label("idealBend", `${Math.abs(good)}°`);
		const part = s.attached ? "trailer" : "tow ball";
		label(
			"matchDistance",
			Math.abs(lateral) < 0.05
				? t`Your ${part} is right on the line of the example.`
				: t`Your ${part} is ${decimal(Math.abs(lateral), 2)} m ${lateral < 0 ? "left" : "right"} of the example.`,
		);
	}
}

type Line = NonNullable<ReturnType<typeof plot>>;
// The outline of car and trailer, with an arrow for the car's nose.
function drawRig(
	line: Line,
	s: Session,
	p: Rig,
	color: string,
	dash: number[],
) {
	const { d } = s;
	const { carFront, boxFront, boxBack } = body(d);
	const nose = 0.32 - carFront;
	line(carOutline(p, d), color, dash, true);
	line(
		[
			offset(p, -0.5, nose + 0.63),
			offset(p, 0, nose),
			offset(p, 0.5, nose + 0.63),
		],
		color,
	);
	if (!s.attached) return;
	const a = axle(p, d);
	line(outline(a, d.width, boxFront, boxBack), color, dash, true);
	line(
		[
			offset(a, -d.width * 0.34, -boxFront),
			ball(p, d),
			offset(a, d.width * 0.34, -boxFront),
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
