import { type Action, keyFor } from "./actions.ts";
import { t } from "./language.ts";

// Sentences name a control in braces: "Signal left {with signalLeft}." or
// "Press {forward}." Everybody then reads what they have in their hands.
export type Hands = "keys" | "touch" | "pad" | "wheel";
let hands: Hands = "keys";
export const useHands = (next: Hands) => {
	hands = next;
};

// Outside, while nobody can drive.
const walking: Record<Hands, string> = {
	keys: "Drag, scroll or use the arrow keys to walk round and come closer.",
	touch: "Drag to walk round, pinch to come closer.",
	pad: "Walk round and come closer with the right stick.",
	wheel: "Drag, scroll or use the arrow keys to walk round and come closer.",
};
// While the car can still drive, the arrow keys are taken.
const watching: Record<Hands, string> = {
	...walking,
	keys: "Drag to walk round, scroll to come closer.",
	wheel: "Drag to walk round, scroll to come closer.",
};
export const walkingWords = (using: Hands, driving = false) =>
	t((driving ? watching : walking)[using]);
export const wayBack = (using: Hands) =>
	t(
		using === "keys"
			? "Get back in {with driverView}."
			: "The seat button takes you back.",
	);

const throttle: Record<Hands, string> = {
	keys: keyFor("forward"),
	touch: "Gas",
	pad: t("the right trigger"),
	wheel: t("the throttle"),
};
// Only a key needs to be named. Fingers see the buttons, and the buttons of a
// wheel or gamepad are wherever their owner has put them.
export const controlWords = (text: string, using = hands) =>
	text
		.replace(/( ?)\{(with )?(\w+)\}/g, (_, space, by, name) => {
			if (!by) return space + throttle[using];
			return using === "keys" ? t` with ${keyFor(name as Action)}` : "";
		})
		// A number and its unit stay on one line.
		.replace(/([\d½]) (?=(?:m|cm|km|km\/h|kg|times)\b)/g, "$1\u00a0");
