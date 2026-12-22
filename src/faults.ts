import { t } from "./language.ts";
import type { Lamps, Lights } from "./lights.ts";

// What can be wrong with the rig during the pre-drive checks. Each fault can be
// seen from the stop where it belongs, and it disappears with its repair.

// A lamp that stays dark: all of it, or the left (-1) or right (1) one of a pair.
export interface DeadLamp {
	on: "car" | "trailer";
	lamp: keyof Lamps;
	side?: -1 | 1;
}
interface Fault {
	again: string; // where to look after passing it over
	found: string; // what is wrong
	why: string; // what it does to you on the road
	repair: string; // the button
	mended: string; // what can be seen now
	missed: string; // in the result, if it was passed over
	dead?: DeadLamp & { together?: true }; // only while both sides flash
}

const bulb = "Change the bulb";
const sides = { left: -1, right: 1 } as const;
type Side = keyof typeof sides;
const other = { left: "right", right: "left" } as const;

const beam = (side: Side): Fault => ({
	again: "Look again at the two headlamps. Do both burn?",
	found: "One headlamp is dark.",
	why: "In the dark others take you for a motorbike and leave you too little room.",
	repair: bulb,
	mended: "Both headlamps burn now.",
	missed: "Overlooked: the dark headlamp",
	dead: { on: "car", lamp: "front", side: sides[side] },
});
const tail = (side: Side): Fault => ({
	again: "Look again at the red tail lamps. Do both sides burn?",
	found: t`The ${side} tail lamp is dark.`,
	why: "In the dark nobody can see how wide your trailer is.",
	repair: bulb,
	mended: "Both tail lamps burn now.",
	missed: "Overlooked: the dark tail lamp",
	dead: { on: "trailer", lamp: "tail", side: sides[side] },
});
const indicator = (side: Side, why: string): Fault => ({
	again: t`Look again at the ${side} side. Does it flash?`,
	found: t`The ${side} indicator stays dark.`,
	why,
	repair: bulb,
	mended: t`The ${side} side flashes now.`,
	missed: "Overlooked: the dark indicator",
	dead: { on: "trailer", lamp: side },
});
// Each lamp works alone, but not together with the other one.
const contact = (side: Side): Fault => ({
	again: "Look again at both sides. They have to flash together.",
	found: t`Only the ${other[side]} side flashes. The plug has a poor contact.`,
	why: "That looks like a turn, so nobody expects you to stand still.",
	repair: "Clean the plug",
	mended: "Both sides flash together now.",
	missed: "Overlooked: only one side was flashing",
	dead: { on: "trailer", lamp: side, together: true },
});
const brake = (side: Side): Fault => ({
	again: "Look again at the brake lamps. Both sides have to be equally bright.",
	found: t`The ${side} brake lamp is dark.`,
	why: "The driver behind you notices later that you brake, and that costs metres.",
	repair: bulb,
	mended: "Both brake lamps burn now.",
	missed: "Overlooked: the dark brake lamp",
	dead: { on: "trailer", lamp: "brake", side: sides[side] },
});
const reversing = (side: Side): Fault => ({
	again: "Look again at the white lamps. There is one on each side.",
	found: t`The ${side} reversing lamp is dark.`,
	why: "People behind the trailer may not notice that it comes towards them.",
	repair: bulb,
	mended: "Both white lamps burn now.",
	missed: "Overlooked: the dark reversing lamp",
	dead: { on: "trailer", lamp: "reverse", side: sides[side] },
});
const mirror = (side: Side): Fault => ({
	again:
		"Look again into both mirrors. You need the trailer's side and the road.",
	found: t`The ${side} mirror points much too high.`,
	why: "You would not see your own trailer on that side, or anybody beside it.",
	repair: "Set the mirror",
	mended: "It shows the trailer and the road again.",
	missed: "Overlooked: the mirror that points too high",
});

const all = {
	tyre: {
		again: "Look again at this tyre. Is it squashed at the bottom?",
		found: "The trailer's left tyre is flat.",
		why: "On the road it gets hot and bursts, and then the trailer pulls to one side.",
		repair: "Change the wheel",
		mended: "The tyre is round now, and the trailer stands level again.",
		missed: "Overlooked: the flat tyre",
	},
	lock: {
		again: "Look again at the red lever on the coupling.",
		found: "The coupling is open. Its red lever stands up.",
		why: "The first bump can throw it off the ball, and then the trailer is loose.",
		repair: "Close the lever",
		mended: "The lever lies flat, and the coupling holds the ball.",
		missed: "Overlooked: the open coupling",
	},
	cable: {
		again: "Look again for the thin red cable between trailer and car.",
		found: "The breakaway cable hangs loose.",
		why: "Without the cable nothing brakes the trailer if it comes off.",
		repair: "Hook it on",
		mended: "The red cable runs to the car now.",
		missed: "Overlooked: the loose breakaway cable",
	},
	plug: {
		again: "Look again for the black lead between trailer and car.",
		found: "The plug hangs loose.",
		why: "Without it no lamp of the trailer works, and nobody sees you brake.",
		repair: "Plug it in",
		mended: "The black lead runs to the car now.",
		missed: "Overlooked: the loose plug",
	},
	jockey: {
		again: "Look again at the small wheel under the drawbar.",
		found: "The jockey wheel is still down.",
		why: "It is only made for pushing by hand. The first bump on the road breaks it.",
		repair: "Wind it up",
		mended: "It hangs well above the road now.",
		missed: "Overlooked: the lowered jockey wheel",
	},
	leftBeam: beam("left"),
	rightBeam: beam("right"),
	leftTail: tail("left"),
	rightTail: tail("right"),
	plate: {
		again: "Look again at the number plate. It needs light of its own.",
		found: "The number plate has no light.",
		why: "In the dark nobody can read it, and then you may not drive.",
		repair: "Change the bulbs",
		mended: "It has light from both ends now.",
		missed: "Overlooked: the dark number plate",
		dead: { on: "trailer", lamp: "plate" },
	},
	left: indicator(
		"left",
		"The driver behind you starts to overtake, just when you turn left.",
	),
	right: indicator(
		"right",
		"A cyclist beside you rides on, just when you turn right.",
	),
	leftContact: contact("left"),
	rightContact: contact("right"),
	leftBrake: brake("left"),
	rightBrake: brake("right"),
	leftReversing: reversing("left"),
	rightReversing: reversing("right"),
	fog: {
		again: "Look again to the left of the number plate.",
		found: "The rear fog lamp is dark.",
		why: "In thick fog the driver behind you sees the trailer too late.",
		repair: bulb,
		mended: "It burns bright red now.",
		missed: "Overlooked: the dark fog lamp",
		dead: { on: "trailer", lamp: "fog" },
	},
	leftMirror: mirror("left"),
	rightMirror: mirror("right"),
} satisfies Record<string, Fault>;
export type FaultName = keyof typeof all;
export const faults: Record<FaultName, Fault> = all;

// The lamps that stay dark at this moment.
export const deadLamps = (
	open: readonly FaultName[],
	{ signal }: Lights,
): DeadLamp[] =>
	open.flatMap((name) => {
		const { dead } = faults[name];
		return dead && (!dead.together || signal === 2) ? [dead] : [];
	});
