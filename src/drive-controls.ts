import "./drive-controls.css";
import type { Action } from "./actions.ts";
import { DeviceNews } from "./device-news.ts";
import { DriveHud } from "./drive-hud.ts";
import {
	keptSettings,
	restoreDriveSettings,
	roadSliders,
	sliders,
	steeringSliders,
	transmissions,
} from "./drive-settings.ts";
import type { Transmission } from "./drivetrain.ts";
import { GearLever } from "./gear-lever.ts";
import type { Input } from "./input.ts";
import { decimal, t } from "./language.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import { RoadDynamics } from "./road-dynamics.ts";
import type { Session } from "./session.ts";
import type { say } from "./toast.ts";
import { Feedback } from "./wheel.ts";

const roadNames = roadSliders.map(([name]) => name);
const restart = (id: string) =>
	`<p class="footnote" id="${id}" hidden>${t("The exercise starts again with this change when you close the window.")}</p>`;

// Everything between the driver and the car besides steering: the gearbox, the
// load on it, and what a wheel or gamepad tells the driver.
export class DriveControls {
	private input: Input;
	private lever: GearLever;
	private hud: DriveHud;
	private news: DeviceNews;
	private settings = restoreDriveSettings(readLocal("gearbox"));
	private session?: Session;
	private feedback = new Feedback();
	private contact = "";

	constructor(input: Input, message: typeof say, setUpWheel: () => void) {
		this.input = input;
		this.lever = new GearLever(input, message);
		this.hud = new DriveHud(this.lever);
		this.news = new DeviceNews(input, message, setUpWheel);
	}

	// ------------------------------------------------------------- Settings ---

	private rows(list: typeof steeringSliders | typeof roadSliders) {
		return list
			.map(
				([name, title, min, max, step]) =>
					`<label class="line"><span>${title}</span><input type="range" min="${min}" max="${max}" step="${step}" name="${name}" value="${this.settings[name]}"><output></output></label>`,
			)
			.join("");
	}
	gearbox() {
		const choice = (name: Transmission) =>
			`<label><input type="radio" name="transmission" value="${name}" ${name === this.settings.transmission ? "checked" : ""}><span>${transmissions[name].title}</span></label>`;
		return `<fieldset class="choices"><legend>${t("Gearbox")}</legend><div class="segmented">${(Object.keys(transmissions) as Transmission[]).map(choice).join("")}</div></fieldset>
		<p id="gearboxHelp"></p>
		${restart("gearboxNote")}
		<details class="tuning"><summary>${t("Feel of the steering with keys and mouse")}</summary>
			${this.rows(steeringSliders)}
			<p class="footnote">${t("More weight slows your keys down. Self-centring is how quickly the wheel unwinds when you let go. A real steering wheel has a weight of its own.")}</p>
		</details>`;
	}
	road() {
		return `<details class="tuning"><summary>${t("Slope, surface and load")}</summary>
			${this.rows(roadSliders)}
			<p class="footnote">${t("A positive slope rises towards the top of the map. The load changes how the rig pitches and leans. This is an experiment, not advice on loading.")}</p>
			<button type="button" id="levelRoad">${t("Level road, balanced load")}</button>
			${restart("roadNote")}
		</details>`;
	}
	// A form may leave out parts, which then keep their value.
	private read(form: HTMLFormElement) {
		const data = new FormData(form);
		const next = { ...this.settings };
		for (const [name] of sliders)
			if (data.has(name)) next[name] = Number(data.get(name));
		if (data.has("transmission"))
			next.transmission = data.get("transmission") as Transmission;
		return next;
	}
	private changes(form: HTMLFormElement) {
		const { settings } = this;
		const next = this.read(form);
		return {
			next,
			gearbox: next.transmission !== settings.transmission,
			road: roadNames.some((name) => next[name] !== settings[name]),
		};
	}
	bind(form: HTMLFormElement) {
		const item = (id: string) => form.querySelector<HTMLElement>(`#${id}`);
		const describe = () => {
			const { next, gearbox, road } = this.changes(form);
			const help = item("gearboxHelp");
			const { by, always } = transmissions[next.transmission];
			if (help)
				help.textContent = `${by[this.input.wheel ? "wheel" : this.input.hands]} ${always}`;
			item("gearboxNote")?.toggleAttribute("hidden", !gearbox);
			item("roadNote")?.toggleAttribute("hidden", !road);
			for (const [name, , min, , , , unit] of sliders) {
				const output = form.querySelector(`[name="${name}"] + output`);
				const sign = min < 0 && next[name] > 0 ? "+" : "";
				if (output)
					output.textContent = `${sign}${decimal(next[name])} ${unit}`;
			}
		};
		form.addEventListener("input", describe);
		const level = item("levelRoad");
		if (level)
			level.onclick = () => {
				for (const [name, , , , , usual] of roadSliders) {
					const slider = form.elements.namedItem(name) as HTMLInputElement;
					slider.value = String(usual);
				}
				describe();
			};
		describe();
	}
	// Returns whether the exercise has to start again.
	apply(form: HTMLFormElement) {
		const { next, gearbox, road } = this.changes(form);
		this.settings = next;
		writeLocal("gearbox", keptSettings(next));
		if (this.session) this.tune(this.session);
		return gearbox || road;
	}
	tune({ steering }: Session) {
		steering.resistance = this.settings.resistance / 100;
		steering.centering = this.settings.centering / 100;
	}
	configure(s: Session) {
		const { settings } = this;
		const d = s.dynamics;
		d.setupTransmission(settings.transmission);
		d.grade = settings.grade;
		d.texture = settings.texture;
		d.noseWeight = settings.noseWeight / 100;
		d.offset = settings.offset / 100;
		this.session = s;
		this.contact = "";
		this.tune(s);
		this.lever.update(s);
	}

	// -------------------------------------------------------------- Driving ---

	perform(action: Action, s: Session) {
		this.lever.perform(action, s);
	}
	// The instructor drives without a gear lever. Whoever takes over gets their
	// own gearbox back.
	lend({ dynamics }: Session) {
		dynamics.setupTransmission("assisted");
	}
	handBack({ dynamics, speed }: Session) {
		if (dynamics instanceof RoadDynamics)
			dynamics.changeGearbox(this.settings.transmission, speed);
	}
	// Returns whether it was a key for the gearbox.
	key(e: KeyboardEvent, s: Session) {
		return this.lever.key(e, s);
	}
	// What the pedals do now, where it is not what the key hints say anyway.
	get hints(): Partial<Record<Action, string>> {
		const { session } = this;
		const { transmission } = this.settings;
		if (transmission === "assisted" && !session?.road) return {};
		return {
			forward: "Gas",
			reverse: "Brake",
			...(transmission === "manual" && { creep: "Clutch" }),
		};
	}
	// Returns whether the gear display has changed.
	update(s: Session) {
		this.session = s;
		this.lever.update(s);
		this.news.update();
		this.vibrate(s);
		return this.hud.update(s);
	}
	private vibrate(s: Session) {
		const { device, hardware } = this.input;
		const impact = !!s.contact && s.contact !== this.contact;
		this.contact = s.contact;
		if (
			hardware.mapping?.vibration &&
			!s.outcome &&
			!s.watching &&
			!s.rigWork &&
			!s.inspecting
		)
			this.feedback.pulse(
				device,
				performance.now(),
				Math.abs(s.steering.rate),
				s.dynamics.roughness,
				impact,
			);
	}
}
