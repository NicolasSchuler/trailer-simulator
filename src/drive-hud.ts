import type { Action } from "./actions.ts";
import { controlWords } from "./control-words.ts";
import type { Gear } from "./drivetrain.ts";
import type { GearLever } from "./gear-lever.ts";
import { t } from "./language.ts";
import type { Session } from "./session.ts";

const picture = (path: string) =>
	`<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></i>`;
// The lamp of a parking brake, as in every car.
const parkingBrake = picture(
	"M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14M10.300 15.500v-7h2.200a2 2 0 0 1 0 4.200h-2.200M3.500 6a10.500 10.500 0 0 0 0 12M20.500 6a10.500 10.500 0 0 1 0 12",
);
const step = (control: Action, name: string, path: string) =>
	`<button type="button" class="step" data-control="${control}" aria-label="${t(name)}">${picture(path)}</button>`;

// The gears over the road, with the next step or the engine speed below. Fingers
// get the current gear with one button to either side instead.
export class DriveHud {
	private lever: GearLever;
	private panel = document.createElement("div");
	private session?: Session;
	private layout = "";
	private state = "";

	constructor(lever: GearLever) {
		this.lever = lever;
		const { panel } = this;
		panel.id = "driveSelector";
		panel.hidden = true;
		panel.setAttribute("role", "group");
		panel.setAttribute("aria-label", t("Gears"));
		// The view keeps the focus, so that Space stays the brake.
		panel.onpointerdown = (e) => e.preventDefault();
		panel.onclick = (e) => this.press(e);
		document.getElementById("stage")?.append(panel);
	}
	private press(e: Event) {
		const button = (e.target as Element).closest("button");
		const { session, lever } = this;
		if (!button || !session) return;
		const { gear, control } = button.dataset;
		if (gear) lever.choose(gear as Gear, session);
		else lever.perform(control as Action, session);
	}
	private build(s: Session) {
		const { lever } = this;
		const numbered = !lever.keysNameGears(s);
		const gears = lever
			.gears(s)
			.map((gear, i) =>
				numbered
					? `<button type="button" class="quiet" data-gear="${gear}" aria-label="${t`Gear ${gear}, key ${i + 1}`}"><kbd>${i + 1}</kbd>${gear}</button>`
					: `<button type="button" class="quiet" data-gear="${gear}" aria-label="${t`Gear ${gear}`}">${gear}</button>`,
			);
		const brake = s.dynamics.gear
			? `<button type="button" class="quiet" data-control="parkingBrake" aria-label="${t("Parking brake, key 5")}"><kbd>5</kbd>${parkingBrake}</button>`
			: "";
		this.panel.innerHTML = `<div>${step("gearDown", "Shift down", "m6 9 6 6 6-6")}${gears.join("")}${step("gearUp", "Shift up", "m6 15 6-6 6 6")}${brake}</div>
			<p><span></span><button type="button" class="action" data-control="restartEngine" aria-label="${t("Restart the engine, key O")}">${t("Restart")} <kbd>O</kbd></button></p>`;
	}

	// Returns whether the display has changed.
	update(s: Session) {
		this.session = s;
		const { panel, lever } = this;
		const d = s.dynamics;
		const gears = lever.gears(s);
		const hidden =
			!gears.length ||
			s.watching ||
			s.inspecting ||
			s.rigWork ||
			!!s.outcome ||
			!s.spotterRequested;
		panel.hidden = hidden;
		if (hidden) return false;
		const layout = `${d.transmission}/${gears.join()}`;
		const hint = controlWords(lever.hint(s));
		const state = `${layout}/${s.gear}/${d.parkingBrake}/${d.stalled}/${hint}`;
		if (state === this.state) return false;
		if (layout !== this.layout) this.build(s);
		this.layout = layout;
		this.state = state;
		for (const button of panel.querySelectorAll("button")) {
			const { gear, control } = button.dataset;
			if (control === "restartEngine") button.hidden = !d.stalled;
			else if (gear || control === "parkingBrake")
				button.setAttribute(
					"aria-pressed",
					String(gear ? gear === s.gear : d.parkingBrake),
				);
		}
		const text = panel.querySelector("span");
		if (text) text.textContent = hint;
		return true;
	}
}
