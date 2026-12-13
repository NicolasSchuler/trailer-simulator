import {
	adjustments,
	dimensions,
	readLocal,
	referenceRun,
	restoreSetup,
	type Setup,
} from "./preferences.ts";
import { type TrailerType, trailerProfiles } from "./profile.ts";

export type Popup = (title: string, body: string) => void;
export function openGarage(
	current: Setup,
	grip: number,
	popup: Popup,
	preview: (next: Setup) => void,
	apply: (next: Setup, save: boolean) => void,
	calibrate: () => void,
) {
	const saved = readLocal("school");
	const scale = (unit: string) => (unit === "°" ? 1 : 100);
	popup(
		"Vehicle setup",
		`<form id="setup">
	<div class="segmented" id="garageTabs"><button type="button" aria-pressed="true" id="vehicleTab">Vehicle</button><button type="button" aria-pressed="false" id="mirrorTab">Seat & mirrors</button><button type="button" id="calibrate">Keyboard ↗</button></div>
	<div id="vehiclePanel">
	<div class="setupColumns"><div><h3>Trailer</h3><select aria-label="Trailer type" name="type">${Object.entries(
		trailerProfiles,
	)
		.map(([v, p]) => `<option value="${v}">${p.label}</option>`)
		.join("")}</select></div>
	<div><h3>Dashboard</h3><select name="trim" aria-label="Dashboard"><option value="touring">Touring · Analogue</option><option value="sport">Sport · Central dial</option></select></div></div>
	<div class="setupColumns"><label class="check"><input name="hands" type="checkbox">Hands on the wheel</label>
	<label class="check"><input name="motion" type="checkbox">Head and seat motion</label></div>
	<label class="check"><input name="handOverHand" type="checkbox">Hand-over-hand steering animation</label>
	<div id="measurements" class="setupColumns"></div>
	<p id="profileNote" class="footnote"></p>
	<details id="reference"><summary>Compare with your driving-school rig</summary>
	<div id="benchmarks"></div>
	<p class="footnote">Model estimates for this setup. Compare with instructor measurements on a practice ground. Height is measured from the road.</p></details>
	<label class="check"><input name="save" type="checkbox">Save vehicle and view as my school rig</label>
	<p class="footnote">Changing the trailer, dimensions, mass, brakes or mirror extensions restarts this exercise. Settings stay in this browser.</p>
	</div>
	<div id="viewPanel" hidden>
	<div class="setupColumns">${adjustments.map(([key, label, min, max, unit]) => `<label class="adjust"><span>${label}</span><input type="range" min="${min}" max="${max}" name="${key}" aria-label="${label}"><output id="out-${key}">${unit}</output></label>`).join("")}
	<label class="check"><input name="extended" type="checkbox">Extended towing mirrors</label></div>
	</div>
	<div class="row"><button id="defaults" type="button">Use defaults</button>${saved ? '<button id="recall" type="button">Load school rig</button>' : ""}<button class="action" type="submit">Apply setup</button></div></form>`,
	);
	const form = document.getElementById("setup") as HTMLFormElement;
	const element = (id: string) => document.getElementById(id) as HTMLElement;
	const field = (id: string) => form.elements.namedItem(id) as HTMLInputElement;
	const type = () => field("type").value as TrailerType;
	function rig(setup: Setup["d"]) {
		field("type").value = setup.trailerType;
		element("measurements").innerHTML =
			dimensions(type())
				.map(([key, title, min, max]) => {
					const mass = key === "mass" || key === "carMass";
					return `<label>${title}<span><input type="number" step="${mass ? 1 : 0.01}" min="${min}" max="${max}" required name="${key}" value="${setup[key]}" aria-label="${title}"> ${mass ? "kg" : "m"}</span></label>`;
				})
				.join("") +
			`<label class="check"><input name="braked" type="checkbox" ${setup.braked ? "checked" : ""}>Overrun brake</label>`;
	}
	function fill(setup: Setup) {
		rig(setup.d);
		field("trim").value = setup.sport ? "sport" : "touring";
		for (const id of ["hands", "motion"] as const)
			field(id).checked = setup[id];
		field("extended").checked = setup.view.extended;
		field("handOverHand").checked = setup.view.handOverHand;
		for (const [key, , , , unit] of adjustments)
			field(key).value = String(Math.round(scale(unit) * setup.view[key]));
	}
	function read() {
		const view = {
			...current.view,
			extended: field("extended").checked,
			handOverHand: field("handOverHand").checked,
		};
		for (const [key, , , , unit] of adjustments) {
			const n = Number(field(key).value);
			view[key] = n / scale(unit);
			element(`out-${key}`).textContent =
				`${n > 0 && unit !== "%" && key !== "fov" ? "+" : ""}${n}${unit}`;
		}
		const d = {
			...trailerProfiles[type()].d,
			braked: field("braked").checked,
			extendedMirrors: view.extended,
		};
		for (const [key] of dimensions(type())) d[key] = Number(field(key).value);
		return {
			d,
			view,
			sport: field("trim").value === "sport",
			hands: field("hands").checked,
			motion: field("motion").checked,
		};
	}
	function refresh() {
		const next = read();
		const note =
			type() === "horse"
				? "Two axles share a turning centre. "
				: "Single axle. ";
		element("profileNote").textContent =
			note +
			(next.d.braked
				? "Braked trailer."
				: "Unbraked. Coupling and equipment checks use the braked school box.");
		if (!form.querySelector(":invalid")) {
			const values = referenceRun(next.d, grip);
			element("benchmarks").innerHTML =
				`<span>Outer front tyre circle<b>${values.circle.toFixed(2)} m</b></span>
			<span>Half-second reverse tap to rest<b>${values.tap.toFixed(2)} m</b></span>
			<span>Hitch bend after 3 m back at 120°<b>${values.bend.toFixed(1)}°</b></span>
			<span>Brake from 8 km/h · ${grip < 1 ? "wet" : "dry"}<b>${values.stop.toFixed(2)} m</b></span>`;
		} else
			element("benchmarks").textContent =
				"Complete all measurements to compare.";
		if (!element("viewPanel").hidden) preview(next);
	}
	function tab(view: boolean) {
		if (view && !form.reportValidity()) return;
		element("vehicleTab").setAttribute("aria-pressed", String(!view));
		element("mirrorTab").setAttribute("aria-pressed", String(view));
		element("vehiclePanel").hidden = view;
		element("viewPanel").hidden = !view;
		form.closest("dialog")?.scrollTo(0, 0);
		refresh();
	}
	fill(current);
	refresh();
	form.oninput = (e) => {
		form.dataset.edited = "true";
		if (e.target === field("type")) rig(trailerProfiles[type()].d);
		refresh();
	};
	element("defaults").onclick = () => {
		form.dataset.edited = "true";
		const defaults = restoreSetup(
			null,
			matchMedia("(prefers-reduced-motion: reduce)").matches,
		);
		fill(
			element("viewPanel").hidden
				? defaults
				: { ...read(), view: defaults.view },
		);
		refresh();
	};
	if (saved)
		element("recall").onclick = () => {
			form.dataset.edited = "true";
			fill(restoreSetup(saved));
			refresh();
		};
	element("vehicleTab").onclick = () => tab(false);
	element("mirrorTab").onclick = () => tab(true);
	element("calibrate").onclick = calibrate;
	form.onsubmit = (e) => {
		e.preventDefault();
		apply(read(), field("save").checked);
	};
}
