import "./garage.css";
import { cars, paints } from "./cars.ts";
import { garageForm, setupFields, steps } from "./garage-form.ts";
import { vehiclePictures } from "./garage-pictures.ts";
import { icon } from "./icons.ts";
import { decimal, inGerman, t } from "./language.ts";
import { el, label, on, picture, show } from "./page.ts";
import {
	adjustments,
	dimensions,
	readLocal,
	referenceRun,
	restoreSetup,
	type Setup,
} from "./preferences.ts";
import { carDimensions, trailerProfiles } from "./profile.ts";
import { body, carOf, type Dimensions } from "./rig.ts";
import { sign } from "./signs.ts";
import { tabs } from "./tabs.ts";
import {
	type Behaviour,
	fromAbove,
	kilograms,
	licence,
	manner,
	testRig,
	towLimit,
	weightCheck,
} from "./towing.ts";
import type { Popup } from "./windows.ts";

type Rig = Setup["d"];

function describe({ d, view, paint }: Setup) {
	label("paintName", paints[paint].label);
	const { character, power, width } = carOf(d);
	const { carFront, carBack, boxBack } = body(d);
	label("carCharacter", character);
	label(
		"carFacts",
		t`${decimal(carFront + carBack, 2)} m long, ${decimal(width, 2)} m wide, ${kilograms(d.carMass)} loaded, ${power} kW`,
	);
	const trailer = trailerProfiles[d.trailerType];
	label("trailerCharacter", trailer.character);
	label(
		"trailerFacts",
		t`${decimal(d.drawbar + boxBack, 2)} m behind the ball, ${decimal(d.width, 2)} m wide, ${decimal(d.height, 2)} m high, ${trailer.tandem ? "two axles" : "one axle"}`,
	);
	for (const [key, , , , unit] of adjustments) {
		const n = Math.round(view[key] * steps(unit));
		const signed = unit !== "%" && key !== "fov" && n > 0;
		const space = unit === "cm" || (unit === "%" && inGerman()) ? " " : "";
		label(`out-${key}`, `${signed ? "+" : ""}${n}${space}${unit}`);
	}
}

// Every tile says whether it fits the other half of the rig.
function matches(d: Rig) {
	const fact = (type: string, text: string, problem?: string) =>
		picture(`fact-${type}`, `${text}${problem}`, () =>
			problem ? `<i>${icon("warning")}</i>${text}, ${problem}` : text,
		);
	for (const car of Object.keys(cars) as Rig["car"][]) {
		const limit = towLimit({ ...d, car });
		fact(
			car,
			t`Tows ${kilograms(limit)}`,
			d.mass > limit ? t("too little") : "",
		);
	}
	for (const [type, profile] of Object.entries(trailerProfiles)) {
		const { mass, braked } = type === d.trailerType ? d : profile.d;
		const heavy = mass > towLimit({ ...d, braked });
		fact(type, kilograms(mass), heavy ? t("too heavy") : "");
	}
}

function weigh(d: Rig) {
	const { allowed, share, title, text } = weightCheck(d);
	el("weight").dataset.allowed = String(allowed);
	const name = allowed ? "done" : "stop";
	picture("weightSign", name, () => sign(name));
	label("weightTitle", title);
	label("weightText", text);
	label("licence", licence(d));
	label("testRig", testRig(d));
	el("load").style.width = `${100 * share}%`;
}

function compare(now: Behaviour, known: Behaviour, name: string) {
	label("manner", manner(now, known, name));
	el("fromAbove").innerHTML = fromAbove(now, known);
	const rows = [
		["Bend at the hitch", "bend", "°", 1],
		["Turning circle", "circle", " m", 1],
		["Roll after a tap", "tap", " m", 2],
		["Stop from 8 km/h", "stop", " m", 2],
	] as const;
	el("benchmarks").innerHTML = rows
		.map(([title, key, unit, digits]) => {
			const change = Number((now[key] - known[key]).toFixed(digits));
			const size = decimal(Math.abs(change), digits);
			const difference = change
				? `${change > 0 ? "+" : "−"}${size}`
				: t("same");
			return `<div><dt>${t(title)}</dt><dd>${decimal(now[key], digits)}${unit}<small>${difference}</small></dd></div>`;
		})
		.join("");
}

// The measurements as the car and the trailer left the factory.
const stock = ({ car, trailerType }: Rig) => ({
	...trailerProfiles[trailerType].d,
	...carDimensions(car),
});
const differs = (a: Rig, b: Rig) =>
	dimensions(a.trailerType).some(([key]) => a[key] !== b[key]);
export const restarts = (next: Rig, now: Rig) =>
	(Object.keys(next) as (keyof Rig)[]).some((key) => next[key] !== now[key]);

// The rig stands beside the window. The picture shows what is on the open tab:
// the car, the trailer, or the view from the seat.
export type GarageTab = "car" | "trailer" | "seat";
export function openGarage(
	current: Setup,
	grip: number,
	popup: Popup,
	preview: (next: Setup, tab: GarageTab) => void,
	apply: (next: Setup, save: boolean) => void,
	draft?: Setup, // not applied yet, from before a look at the keys
) {
	const saved = readLocal("school");
	popup("Garage", garageForm(grip, !!saved));
	el("dialog").dataset.size = "side";
	const form = el<HTMLFormElement>("setup");
	tabs(form, draft ? "seat" : "car");
	const { field, fillRig, fill, read } = setupFields(form);
	const showPictures = vehiclePictures(form);
	const seated = () => !el("panel-seat").hidden;
	const tab = (): GarageTab =>
		seated() ? "seat" : el("panel-car").hidden ? "trailer" : "car";

	// The rig that a learner knows is the yardstick for all others.
	const drive = (d: Dimensions) => ({ d, ...referenceRun(d, grip) });
	const known = drive(saved ? restoreSetup(saved).d : trailerProfiles.box.d);
	const yardstick = t(saved ? "your school's rig" : "the driving-school box");

	function refresh() {
		const next = read();
		describe(next);
		matches(next.d);
		showPictures(next.paint);
		show("together", !seated());
		show("weight", !seated());
		const complete = !form.querySelector("input:invalid");
		form.dataset.complete = String(complete);
		show("restarts", complete && restarts(next.d, current.d));
		if (!complete)
			return label(
				"manner",
				"One of the measurements is missing or out of range.",
			);
		weigh(next.d);
		compare(drive(next.d), known, yardstick);
		preview(next, tab());
	}
	function use(setup: Setup) {
		fill(setup);
		refresh();
	}

	const first = draft ?? current;
	use(first);
	// Do not hide measurements that somebody has changed.
	el<HTMLDetailsElement>("measured").open = differs(first.d, stock(first.d));
	form.oninput = ({ target }) => {
		const { name } = target as HTMLInputElement;
		const { d } = read();
		// A new trailer keeps the car, and a new car keeps the trailer.
		const { wheelbase, overhang, carMass } = d;
		if (name === "trailer")
			fillRig({ ...stock(d), wheelbase, overhang, carMass });
		if (name === "car") fillRig({ ...d, ...carDimensions(d.car) });
		refresh();
	};
	const bar = form.querySelector<HTMLElement>("[role=tablist]");
	bar?.addEventListener("click", refresh);
	bar?.addEventListener("keyup", refresh);
	on("defaults", () => {
		const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
		const defaults = restoreSetup(null, still);
		const { d, paint } = read();
		use(seated() ? { ...defaults, d, paint } : defaults);
	});
	on("recall", () => use(restoreSetup(saved)));
	form.onsubmit = (e) => {
		e.preventDefault();
		const wrong = form.querySelector<HTMLInputElement>("input:invalid");
		if (!wrong) return apply(read(), field("save").checked);
		if (seated()) el("tab-car").click();
		el<HTMLDetailsElement>("measured").open = true;
		wrong.reportValidity();
	};
}
