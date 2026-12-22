import { actions } from "./actions.ts";
import { icon } from "./icons.ts";
import { label, picture, pressed, show } from "./page.ts";
import type { Simulator } from "./simulator.ts";

// Show pedals and a large steering bar to fingers, and take them away again as
// soon as someone uses a keyboard. A laptop with a touch screen may do both.
// The coach's card needs more height than a phone has when it lies on its side.
export function followTouch(sim: Simulator) {
	const { classList } = document.body;
	const low = matchMedia("(max-height: 30rem)");
	let touch = matchMedia("(hover: none) and (pointer: coarse)").matches;
	const arrange = () => {
		classList.toggle("touch", touch);
		classList.toggle("banner", touch || low.matches);
		sim.changed = true;
	};
	const choose = (next: boolean) => {
		if (next === touch) return;
		touch = next;
		sim.input.creeping = false; // its button comes and goes with the pedals
		arrange();
	};
	arrange();
	low.addEventListener("change", arrange);
	window.addEventListener(
		"pointerdown",
		(e) => choose(e.pointerType === "touch"),
		true,
	);
	window.addEventListener("keydown", () => choose(false), true);
}

// Browsers only make a click out of the first finger. While one thumb steers or
// holds a pedal, the other one has to be able to signal and to shift.
export function clickWithEveryFinger() {
	const fingers = new Map<number, HTMLButtonElement>();
	const buttonAt = (place: EventTarget | null) =>
		(place as Element | null)?.closest("button");
	document.addEventListener("pointerdown", (e) => {
		const button = buttonAt(e.target);
		if (button && !e.isPrimary) fingers.set(e.pointerId, button);
	});
	document.addEventListener("pointerup", ({ pointerId, clientX, clientY }) => {
		const button = fingers.get(pointerId);
		fingers.delete(pointerId);
		// Whoever slides off a button does not want it any more.
		const last = document.elementFromPoint(clientX, clientY);
		if (button && button === buttonAt(last)) button.click();
	});
	document.addEventListener("pointercancel", ({ pointerId }) =>
		fingers.delete(pointerId),
	);
}

const pedals = [
	["creep", "Creep"],
	["reverse", "Back", "back"],
	["brake", "Brake", "brake"],
	["forward", "Forward", "ahead"],
] as const;
// The pedals of this gearbox under their own names. The brake is always the
// second from the right, as in a car. Where S already brakes, a second one
// would only confuse.
export function updatePedals({ drivetrain, input, session }: Simulator) {
	const { hints } = drivetrain;
	for (const [action, usual, symbol] of pedals) {
		const name = hints[action] ?? usual;
		label(`pedal-${action}`, name);
		if (symbol)
			picture(`picture-${action}`, name, () =>
				icon(name === "Brake" ? "brake" : symbol),
			);
	}
	show("button-creep", !session.road || !!hints.creep);
	pressed(
		"button-creep",
		input.creeping || input.keys.has(actions.creep.keys[0]),
	);
	show("button-brake", hints.reverse !== "Brake");
}
