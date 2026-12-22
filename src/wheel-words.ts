import { t, texts } from "./language.ts";
import type { LeverGear } from "./wheel.ts";
import { type Guide, isGear, type Step } from "./wheel-guide.ts";

// What the setup window says at each step.
export const gearNames: Record<LeverGear, string> = texts({
	1: "1st gear",
	2: "2nd gear",
	3: "3rd gear",
	4: "4th gear",
	5: "5th gear",
	6: "6th gear",
	R: t("reverse"),
});

type Words = [title: string, instruction: string];
const fixed: Record<
	Exclude<Step, "centre" | "paddles" | "shifter">,
	Words
> = texts({
	steer: [
		"Turn fully right",
		"Turn the wheel to the right until it stops, and hold it there.",
	],
	rotation: [
		"A quarter turn",
		"Centre the wheel. Then give it a quarter turn to the right, as in the picture, and hold it there.",
	],
	accelerator: [
		"Throttle",
		"Press the throttle all the way down, then let go.",
	],
	brake: ["Brake", "Press the brake as hard as you ever would, then let go."],
	clutch: [
		"Clutch",
		"Press the clutch all the way down, then let go. Skip this without a clutch pedal.",
	],
	buttons: [
		"Buttons",
		"Choose a function, then press the button you want for it.",
	],
	test: [
		"Try it out",
		"Turn the wheel and press the pedals. The picture should move exactly as they do.",
	],
});

export function words(
	step: Step,
	{ target, measuring, draft }: Guide,
	connected: boolean,
): Words {
	if (step === "centre")
		return connected
			? [
					t("Centre your wheel"),
					t(
						measuring
							? "Hold still…"
							: "Hold it straight, take your feet off the pedals and choose Next.",
					),
				]
			: [
					t("Connect your wheel"),
					t("Plug it in, then press any button on it."),
				];
	if (step === "paddles")
		return [
			t("Gear paddles"),
			target
				? t`Pull the paddle or lever that shifts ${target === "gearDown" ? "down" : "up"}.`
				: t("Both are set. Choose one to change it."),
		];
	if (step === "shifter")
		return [
			t("H-pattern shifter"),
			!isGear(target)
				? t("The shifter is set. Choose a gear to change it.")
				: draft.gears
					? t`Now move the lever into ${gearNames[target]}.`
					: t`Move the lever into ${gearNames[target]}. Skip this if you have none.`,
		];
	return fixed[step];
}

// The label of the button that goes on.
export function onward(guide: Guide) {
	const { step, target, draft, canFinish, assigned } = guide;
	if (step === "test") return t(guide.device ? "Save" : "Done");
	if (step === "steer" && canFinish && !assigned) return t("This is the stop");
	if (step === "centre" || canFinish) return t("Next");
	return step === "shifter" && draft.gears && isGear(target)
		? t`Skip ${gearNames[target]}`
		: t("Skip");
}
