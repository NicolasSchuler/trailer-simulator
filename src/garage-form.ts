import { type CarType, cars, type PaintName, paints } from "./cars.ts";
import { check, radios } from "./fields.ts";
import { vehicleCanvas } from "./garage-pictures.ts";
import { icon } from "./icons.ts";
import { t } from "./language.ts";
import { el } from "./page.ts";
import { adjustments, dimensions, type Setup } from "./preferences.ts";
import { type TrailerType, trailerProfiles } from "./profile.ts";
import { tabList, tabPanel } from "./tabs.ts";
import { defaultViewSetup } from "./view-setup.ts";

// The form of the garage: how its fields look, and the setup that they hold.
function each<V>(
	table: Record<string, V>,
	item: (key: string, v: V) => string,
) {
	return Object.entries(table)
		.map(([key, value]) => item(key, value))
		.join("");
}
interface Described {
	label: string;
	character: string;
}
const tile = (
	kind: "car" | "trailer",
	type: string,
	{ label, character }: Described,
) =>
	`<label class="tile" title="${character}"><input type="radio" name="${kind}" value="${type}">${vehicleCanvas(kind, type)}<b>${label}</b><small id="fact-${type}"></small></label>`;
const tiles = (kind: "car" | "trailer", table: Record<string, Described>) =>
	`<fieldset class="tiles" aria-label="${t(kind === "car" ? "Car" : "Trailer")}">${each(table, (type, vehicle) => tile(kind, type, vehicle))}</fieldset>
	<div class="about"><p id="${kind}Character"></p><p id="${kind}Facts"></p></div>`;
const swatches = `<fieldset class="swatches"><legend>${t("Paint")}<output id="paintName"></output></legend>${each(
	paints,
	(name, { label, color }) =>
		`<label title="${label}"><input type="radio" name="paint" value="${name}" aria-label="${label}" style="--paint: ${color}"></label>`,
)}</fieldset>`;

const sliders = (
	title: string,
	list: readonly (typeof adjustments)[number][],
) =>
	`<div class="sliders"><h3>${t(title)}</h3>${list
		.map(
			([key, name, min, max]) =>
				`<label class="line"><span>${name}</span><input type="range" min="${min}" max="${max}" name="${key}"><output id="out-${key}"></output></label>`,
		)
		.join("")}</div>`;
const seat = `${sliders("Seat", adjustments.slice(0, 3))}
	<div>${sliders("Mirrors", adjustments.slice(3))}
	<p class="footnote">${t("A wider view shows more of the road. Everything in the mirrors then looks smaller and further away than it is.")}</p></div>
	${check("extended", false, "Extended towing mirrors", "You need them when the trailer is wider than the car and hides the road behind.")}
	${radios(
		"dashboard",
		"Dashboard",
		[
			["touring", "Two dials"],
			["sport", "One dial, low seat"],
		],
		"",
	)}
	${check("hands", false, "Hands on the wheel", "They show how to turn it without crossing your arms.")}
	${check("motion", false, "Head and seat motion", "The view leans and nods with the car.")}
	<div class="devices"><button type="button" id="calibrate"><i>${icon("keys")}</i><span>${t("Keyboard steering")}<small>${t("Find the speed that suits your fingers")}</small></span></button></div>`;

const together = (grip: number) => `<section id="together">
	<h3>${t("How it drives")}</h3>
	<p id="manner"></p>
	<p class="footnote" id="licence"></p>
	<p class="footnote" id="testRig"></p>
	<div class="compare"><figure><div id="fromAbove"></div><figcaption>${t("After 3 m back with the wheel held at 120°")}</figcaption></figure><dl id="benchmarks"></dl></div>
	<details id="measured"><summary>${t("Measurements and weights")}</summary><div class="stack">
		<p>${t("Match the rig of your driving school. Both hitch lengths end at the middle of the tow ball.")}</p>
		<div id="measurements" class="pair"></div>
		<p class="footnote">${t`Then compare the figures above with the real rig on a practice ground. They are estimates for a level, ${grip < 1 ? "wet" : "dry"} road: the outer front tyre at full lock, half a second on the reverse pedal, and braking without reaction time.`}</p>
	</div></details>
	${check("save", false, "Save as my driving school's rig", "Vehicle and view, on this device")}
</section>`;

export const garageForm = (
	grip: number,
	schoolRig: boolean,
) => `<form id="setup" novalidate>
	${tabList("Garage", { car: "Car", trailer: "Trailer", seat: "Seat and mirrors" })}
	${tabPanel("car", tiles("car", cars) + swatches)}
	${tabPanel("trailer", tiles("trailer", trailerProfiles))}
	${tabPanel("seat", seat)}
	${together(grip)}
	<div class="row">
		<div id="weight" role="status"><i class="sign" id="weightSign"></i><p><b id="weightTitle"></b> <span id="weightText"></span></p><span class="load"><i id="load"></i></span></div>
		<p class="footnote" id="restarts" hidden>${t("The exercise starts again with this change.")}</p>
		<button id="defaults" type="button">${t("Use defaults")}</button>${schoolRig ? `<button id="recall" type="button">${t("Load school rig")}</button>` : ""}
		<button class="action" type="submit">${t("Apply")}</button>
	</div></form>`;

function measurements(d: Setup["d"]) {
	const fields = dimensions(d.trailerType).map(([key, title, min, max]) => {
		const mass = key === "mass" || key === "carMass";
		return `<label class="field">${title}<span><input type="number" step="${mass ? 1 : 0.01}" min="${min}" max="${max}" required name="${key}" value="${d[key]}">${mass ? "kg" : "m"}</span></label>`;
	});
	return (
		fields.join("") + check("braked", d.braked, "Trailer has its own brake")
	);
}

// Sliders move in whole degrees, centimetres and percent.
export const steps = (unit: string) => (unit === "°" ? 1 : 100);

export function setupFields(form: HTMLFormElement) {
	const field = (name: string) =>
		form.elements.namedItem(name) as HTMLInputElement;
	// A trailer brings its own measurements, and some of them have other limits.
	function fillRig(d: Setup["d"]) {
		field("car").value = d.car;
		field("trailer").value = d.trailerType;
		el("measurements").innerHTML = measurements(d);
	}
	function fill(setup: Setup) {
		fillRig(setup.d);
		field("paint").value = setup.paint;
		field("dashboard").value = setup.sport ? "sport" : "touring";
		field("hands").checked = setup.hands;
		field("motion").checked = setup.motion;
		field("extended").checked = setup.view.extended;
		for (const [key, , , , unit] of adjustments)
			field(key).value = String(Math.round(steps(unit) * setup.view[key]));
	}
	function read(): Setup {
		const view = { ...defaultViewSetup, extended: field("extended").checked };
		for (const [key, , , , unit] of adjustments)
			view[key] = Number(field(key).value) / steps(unit);
		const type = field("trailer").value as TrailerType;
		const d = {
			...trailerProfiles[type].d,
			car: field("car").value as CarType,
			braked: field("braked").checked,
			extendedMirrors: view.extended,
		};
		for (const [key] of dimensions(type)) d[key] = Number(field(key).value);
		return {
			d,
			view,
			sport: field("dashboard").value === "sport",
			paint: field("paint").value as PaintName,
			hands: field("hands").checked,
			motion: field("motion").checked,
		};
	}
	return { field, fillRig, fill, read };
}
