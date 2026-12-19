import "./drive-controls.css";
import { selector, type Transmission } from "./drivetrain.ts";
import type { Input } from "./input.ts";
import type { Session } from "./session.ts";
import {
	type Binding,
	Feedback,
	gamepads,
	learn,
	type Wheel,
	wheelAxes,
} from "./wheel.ts";

const sliders = [
	["grade", "Slope to north", -8, 8, 1, 0, "%"],
	["texture", "Surface texture", 1, 4, 0.5, 1, "×"],
	["noseWeight", "Tow ball load", 2, 10, 1, 5, "%"],
	["offset", "Load to right", -12, 12, 1, 0, "cm"],
	["resistance", "Steering weight", 30, 220, 10, 100, "%"],
	["centering", "Self-centring", 0, 250, 10, 100, "%"],
] as const;
type Key = (typeof sliders)[number][0];
const help = {
	assisted:
		"W forward · S reverse · Shift creep · Space brake. Automatic hold on hills.",
	automatic:
		"1 P · 2 R · 3 N · 4 D. Hold S or Space to shift. W accelerates. Release the brake to creep. Shift limits speed. Press 5 for the parking brake.",
	manual:
		"1 N · 2 R · 3 first · 4 second. Hold Shift to select a gear. Press 5 to release the parking brake. Use W and release Shift to take up drive. Hold Shift + S to stop. If stalled, hold Shift and press O.",
};
const axes = ["steer", "accelerator", "brake", "clutch"] as const;
type Role = (typeof axes)[number];
const captions = {
	steer: "Wheel",
	accelerator: "Throttle",
	brake: "Brake",
	clutch: "Clutch",
};

export class DriveControls {
	private input: Input;
	private message: (text: string) => void;
	private mode: Transmission = "assisted";
	private values = Object.fromEntries(
		sliders.map(([key, , , , , v]) => [key, v]),
	) as Record<Key, number>;
	private draft?: Wheel;
	private feedback = new Feedback();
	private rumble = false;
	private hud = document.createElement("div");
	private target?: Session;
	private previous = "";
	private contact = "";
	constructor(input: Input, message: (text: string) => void) {
		this.input = input;
		this.message = message;
		this.hud.id = "driveSelector";
		this.hud.className = "surface";
		this.hud.hidden = true;
		this.hud.setAttribute("role", "group");
		this.hud.setAttribute("aria-label", "Transmission");
		document.getElementById("stage")?.append(this.hud);
	}
	form() {
		const rows = (from: number, to: number) =>
			sliders
				.slice(from, to)
				.map(
					([key, title, min, max, step]) =>
						`<label class="driveRange">${title}<input type="range" min="${min}" max="${max}" step="${step}" name="${key}" value="${this.values[key]}"><output id="${key}Out"></output></label>`,
				)
				.join("");
		return `<section id="driveSetup">
  <h3>Transmission</h3>
  <select name="transmission" aria-label="Transmission"><option value="assisted">Assisted · W / S</option><option value="automatic">Automatic · P R N D</option><option value="manual">Manual · clutch and low gears</option></select>
  <p class="footnote" id="driveHelp"></p>
  <details><summary>Road and loading</summary>
  ${rows(0, 4)}
  <p class="footnote">Positive grades rise towards the top of the map. Automatic and manual rigs can roll in neutral. Load settings simulate longitudinal weight transfer and sideways lean. They are experimental, not loading advice.</p>
  <button type="button" id="roadReset">Level road and balanced load</button></details>
  <details id="wheelSetup"><summary>Steering and hardware</summary>
  ${rows(4, 6)}
  <p class="footnote">Weight changes resistance to key presses. Self-centring changes how quickly a released wheel unwinds while rolling.</p>
  <select aria-label="Hardware input" name="wheelPort"><option value="-1">Standard gamepad · automatic detection</option>${[0, 1, 2, 3].map((i) => `<option value="${i}">Steering wheel · device ${i + 1}</option>`).join("")}</select>
  <p class="footnote" id="wheelStatus"></p>
  <div id="wheelLearn" hidden>
  <label class="driveRange">Wheel rotation<input type="range" min="270" max="1080" step="30" name="wheelRotation" value="${this.input.wheel?.rotation ?? 900}"><output id="wheelRotationOut"></output></label>
  <p class="footnote">Start centred with pedals up. Choose Learn, then turn fully right or press one pedal. Let go after the reading appears. Use separate pedal axes where available. Select automatic or manual for pedal control in reverse.</p>
  ${axes.map((role) => `<div class="learnRow"><span>${captions[role]}</span><output id="${role}Axis"></output><button type="button" data-learn="${role}">Learn</button><button type="button" aria-label="Clear ${captions[role]} assignment" data-clear="${role}">×</button></div>`).join("")}
  <p class="footnote" role="status" id="learnHint"></p></div>
  <label class="check"><input name="rumble" type="checkbox" ${this.rumble ? "checked" : ""}>Road and contact vibration</label>
  <p class="footnote">Vibration needs dual rumble. The optional Mac wheel spring runs separately in the native app. Wheel assignments stay in this tab.</p>
  </details>
  <p class="footnote">Changing driving settings restarts the exercise.</p></section>`;
	}
	bind(form: HTMLFormElement) {
		const field = (name: string) =>
			form.elements.namedItem(name) as HTMLInputElement;
		const item = (id: string) => document.getElementById(id) as HTMLElement;
		const mode = field("transmission");
		mode.value = this.mode;
		const hint = () => {
			item("driveHelp").textContent = help[mode.value as Transmission];
		};
		mode.onchange = hint;
		hint();
		for (const [key, , , , , , unit] of sliders) {
			const slider = field(key);
			const report = () => {
				const v = Number(slider.value);
				item(`${key}Out`).textContent =
					`${v > 0 && (key === "offset" || key === "grade") ? "+" : ""}${v}${unit}`;
			};
			slider.oninput = report;
			report();
		}
		item("roadReset").onclick = () => {
			for (const [key, , , , , v] of sliders.slice(0, 4)) {
				field(key).value = String(v);
				field(key).dispatchEvent(new Event("input"));
			}
		};
		this.draft = this.input.wheel ? { ...this.input.wheel } : undefined;
		const port = field("wheelPort");
		port.value = String(this.draft?.index ?? -1);
		const rotation = field("wheelRotation");
		const reportRotation = () => {
			const deg = Number(rotation.value);
			item("wheelRotationOut").textContent = `${deg}°`;
			if (this.draft) this.draft.rotation = deg;
		};
		rotation.value = String(this.draft?.rotation ?? 900);
		rotation.oninput = reportRotation;
		reportRotation();
		let sample:
			| { role: Role; began: number; axes: number[]; best?: Binding }
			| undefined;
		const device = () => {
			const pads = gamepads();
			return this.draft
				? pads[this.draft.index]
				: pads.find((p) => p?.connected && p.mapping === "standard");
		};
		port.onchange = () => {
			const index = Number(port.value);
			this.draft =
				index < 0
					? undefined
					: index === this.input.wheel?.index
						? { ...this.input.wheel }
						: { index, rotation: Number(rotation.value) };
			if (this.draft) rotation.value = String(this.draft.rotation ?? 900);
			reportRotation();
			sample = undefined;
			item("learnHint").textContent = "";
		};
		for (const role of axes) {
			const start = form.querySelector(
				`[data-learn="${role}"]`,
			) as HTMLButtonElement;
			const clear = form.querySelector(
				`[data-clear="${role}"]`,
			) as HTMLButtonElement;
			start.onclick = () => {
				const pad = device();
				if (!pad) {
					item("learnHint").textContent =
						"Press a button on your wheel or try a different device.";
					return;
				}
				sample = { role, began: performance.now(), axes: [...pad.axes] };
				item("learnHint").textContent =
					role === "steer"
						? "Turn fully right within three seconds."
						: `Fully depress ${captions[role].toLowerCase()} within three seconds.`;
			};
			clear.onclick = () => {
				sample = undefined;
				if (this.draft) delete this.draft[role];
				item("learnHint").textContent = "";
			};
		}
		const panel = item("wheelSetup") as HTMLDetailsElement;
		const refresh = () => {
			if (!form.isConnected || !form.closest("dialog[open]")) return;
			if (panel.open) {
				const pad = device();
				item("wheelLearn").hidden = !this.draft;
				const status = pad?.connected
					? `Device ${pad.index + 1} · ${pad.id} · ${pad.axes.length} axes · ${typeof pad.vibrationActuator?.playEffect === "function" && !this.feedback.unsupported ? "Vibration available" : "No vibration"}`
					: "No device detected. Connect it and press a button.";
				if (item("wheelStatus").textContent !== status)
					item("wheelStatus").textContent = status;
				if (this.draft) {
					if (sample) {
						if (pad) sample.best = learn(sample.axes, pad.axes, sample.best);
						if (performance.now() - sample.began > 3000) {
							if (pad && sample.best) {
								this.draft[sample.role] = sample.best;
								item("learnHint").textContent =
									`${captions[sample.role]} learned. Check the reading and release.`;
							} else
								item("learnHint").textContent =
									"No clear movement. Release, then try again.";
							sample = undefined;
						}
					}
					const result = wheelAxes(pad?.axes ?? [], this.draft);
					for (const role of axes) {
						const axis = this.draft[role];
						const value =
							sample?.role === role
								? "Listening…"
								: axis
									? `A${axis.axis + 1} · ${Math.round((result[role] ?? 0) * 100)}%`
									: "Unassigned";
						const out = item(`${role}Axis`);
						if (out.textContent !== value) out.textContent = value;
					}
				}
			}
			window.setTimeout(refresh, 100);
		};
		refresh();
	}
	apply(form: HTMLFormElement) {
		const values = new FormData(form);
		const mode = String(values.get("transmission")) as Transmission;
		const wheel = this.draft;
		let changed =
			this.mode !== mode ||
			JSON.stringify(this.input.wheel) !== JSON.stringify(wheel);
		this.mode = mode;
		for (const [key] of sliders) {
			const v = Number(values.get(key));
			if (this.values[key] !== v) changed = true;
			this.values[key] = v;
		}
		this.input.wheel = wheel;
		this.rumble = values.has("rumble");
		this.feedback = new Feedback();
		return changed;
	}
	configure(s: Session) {
		const d = s.dynamics,
			v = this.values;
		d.setupTransmission(this.mode);
		d.grade = v.grade;
		d.texture = v.texture;
		d.noseWeight = v.noseWeight / 100;
		d.offset = v.offset / 100;
		s.steering.resistance = v.resistance / 100;
		s.steering.centering = v.centering / 100;
		this.mount(s);
	}
	private mount(s: Session) {
		this.previous = this.contact = "";
		this.target = s;
		const mode = s.dynamics.transmission;
		this.input.gear = s.dynamics.gear;
		const setLabel = (key: string, name: string) => {
			const label = document
				.querySelector(`footer [data-key="${key}"]`)
				?.parentElement?.querySelector("span");
			if (label) label.textContent = name;
		};
		setLabel("KeyW", mode === "assisted" ? "Drive / reverse" : "Gas / brake");
		setLabel("ShiftLeft", mode === "manual" ? "Clutch" : "Creep");
		this.hud.hidden = true;
		this.hud.replaceChildren();
		if (mode === "assisted") return;
		this.hud.innerHTML = `<div>${selector[mode].map((gear, i) => `<button type="button" data-shift="${i + 1}" aria-label="Gear ${gear}, key ${i + 1}"><small>${i + 1}</small>${gear}</button>`).join("")}<button type="button" data-shift="5" aria-label="Parking brake, key 5"><small>5</small>Ⓟ</button></div>
   <div id="driveInfo"><span></span><button type="button" data-shift="0" hidden>O · Restart</button></div>`;
		for (const b of this.hud.querySelectorAll<HTMLButtonElement>("button")) {
			b.onpointerdown = (e) => e.preventDefault();
			b.onclick = () => this.shift(Number(b.dataset.shift), s);
		}
		this.update(s);
	}
	private shift(index: number, s: Session) {
		if (s.watching || s.outcome || s.inspecting || s.rigWork) return;
		const input = this.input,
			d = s.dynamics;
		const clutch = input.down("ShiftLeft", "ShiftRight") || input.pad.slow;
		const brake =
			input.down("KeyS", "ArrowDown") || input.down("Space") || input.pad.brake;
		const notice =
			index === 0
				? d.restart(s.speed, clutch)
				: d.select(index, s.speed, brake, clutch);
		if (notice) this.message(notice);
		this.input.gear = d.gear;
	}
	key(e: KeyboardEvent, s: Session) {
		if (!s.dynamics.gear) return false;
		const number = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
		if (!number && e.code !== "KeyO") return false;
		e.preventDefault();
		if (!e.repeat) this.shift(number ? Number(number[1]) : 0, s);
		return true;
	}
	update(s: Session): boolean {
		if (s !== this.target) this.mount(s);
		const d = s.dynamics;
		this.input.gear = d.gear;
		const hidden =
			!d.gear ||
			s.watching ||
			s.inspecting ||
			s.rigWork ||
			!!s.outcome ||
			!s.spotterRequested;
		this.hud.hidden = hidden;
		if (this.rumble && !s.outcome && !s.watching && !s.rigWork && !s.inspecting)
			this.feedback.pulse(
				this.input.device,
				performance.now(),
				Math.abs(s.steering.rate),
				d.roughness,
				!!s.contact && s.contact !== this.contact,
			);
		this.contact = s.contact;
		if (hidden) return false;
		const state = `${d.gear}/${d.parkingBrake}/${d.stalled}/${Math.round(d.rpm / 25)}/${Math.round(d.clutch * 100)}`;
		if (state === this.previous) return false;
		this.previous = state;
		const gears = selector[d.transmission] as readonly string[];
		const buttons = this.hud.querySelectorAll<HTMLButtonElement>("button");
		for (const [i, b] of buttons.entries()) {
			if (i >= 5) continue;
			b.setAttribute(
				"aria-pressed",
				String(i === 4 ? d.parkingBrake : gears[i] === d.gear),
			);
		}
		const info = this.hud.querySelector("#driveInfo span") as HTMLElement;
		info.textContent = d.stalled
			? "Stalled"
			: d.parkingBrake
				? "Parking brake · 5 to release"
				: d.gear === "P"
					? "Hold brake to shift"
					: d.gear === "N" && d.transmission === "manual"
						? "Shift + 2 reverse · Shift + 3 first"
						: `${Math.round(d.rpm / 25) * 25} rpm${d.transmission === "manual" ? ` · Clutch ${Math.round(100 * d.clutch)}%` : ""}`;
		buttons[5].hidden = !d.stalled;
		this.hud.classList.toggle("stalled", d.stalled);
		return true;
	}
}
