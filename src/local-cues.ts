// Fixed phrases for a personal offline build when the browser exposes no
// local speech synthesizer. Dynamic distances stay in the written coach.
export const cues = {
	preview: "Steer left and follow the trailer. Watch its wheel.",
	approach: "Hold a straight line. Find the opening in the left mirror.",
	opening: "The trailer axle is nearing the opening.",
	unwind: "Steer left. The bend keeps growing with straight wheels.",
	point: "Steer right, and the trailer goes left.",
	follow:
		"Steer left, after the trailer. Check the inside wheel and the front swing.",
	straighten: "Stay left until both are in line, then centre the wheel.",
	limit: "Stop. The trailer is about to jack-knife.",
	obstacle: "Stop. This line leads to contact.",
	missed: "Pause. The trailer is still straight at the opening.",
	stopLine:
		"Brake now. Continuing would take you across the line before you have stopped.",
	crossing:
		"Stay behind the line. Check both ways after traffic clears and keep the left signal on.",
	bay: "Check the right side and signal before pulling in.",
	growing: "The bend is growing. Check the inside wheel.",
	urgent: "Stop. The bend is growing too quickly.",
	stop: "Stop. Check your surroundings.",
	yield: "Wait for the crossing to clear.",
	left: "Steer left.",
	right: "Steer right.",
	centre: "Bring the wheel back towards centre.",
};
type Cue = keyof typeof cues;
export function cueFor(text: string): Cue | undefined {
	for (const key of Object.keys(cues) as Cue[])
		if (text === cues[key]) return key;
	if (text.startsWith("The bend is growing")) return "growing";
	if (/^(Stop|Brake|Pause)\b/.test(text)) return "stop";
	if (/^(Wait for|Give way|Stay stopped\. Let)/.test(text)) return "yield";
	if (/^Steer (?:\d+° )?left/i.test(text)) return "left";
	if (/^Steer (?:\d+° )?right/i.test(text)) return "right";
	if (/^Centre the wheel/.test(text)) return "centre";
}
