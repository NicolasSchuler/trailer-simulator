import { inGerman, t } from "./language.ts";
import { handwheelDegrees, rad } from "./rig.ts";

// Numbers and stored text in the words of the interface.
export const counted = (n: number, one: string, many = `${one}s`) =>
	n === 1 ? t(`1 ${one}`) : n ? t(`{0} ${many}`, n) : t(`no ${many}`);
export const minutes = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
export const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
export const lower = (text: string) =>
	// German nouns keep their capital letter in the middle of a sentence.
	inGerman() ? text : text[0].toLowerCase() + text.slice(1);

// A distance as a passenger would say it. It rarely changes, so a sentence
// with it stays readable while the rig rolls.
export const about = (metres: number) =>
	metres < 0.75
		? "½ m"
		: `${metres < 10 ? Math.round(metres) : Math.round(metres / 5) * 5} m`;

// In the last half metre before the hitch the passenger counts centimetres.
export const closeBy = (metres: number) =>
	metres < 0.45
		? `${Math.max(1, Math.round(metres * 10)) * 10} cm`
		: about(metres);

// Text from storage may have been edited, so it never becomes markup.
export const safe = (text: unknown) =>
	String(text)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");

// How instructors say it. Nobody can feel 137 degrees, but everybody can turn
// a wheel by a third.
const amounts: readonly (readonly [number, string])[] = [
	[1 / 12, "A touch"],
	[1 / 4, "¼ turn"],
	[1 / 3, "⅓ turn"],
	[1 / 2, "½ turn"],
	[2 / 3, "⅔ turn"],
	[3 / 4, "¾ turn"],
	[1, "1 turn"],
	[5 / 4, "1¼ turns"],
	[35 / 24, "Full lock"],
];
export function wheelWords(steer: number) {
	const turns = Math.abs(handwheelDegrees(steer)) / 360;
	if (turns < 0.03) return t("Straight");
	let nearest = amounts[0];
	for (const amount of amounts)
		if (Math.abs(amount[0] - turns) < Math.abs(nearest[0] - turns))
			nearest = amount;
	return t`${nearest[1]} ${steer < 0 ? "left" : "right"} [wheel]`;
}

// The gauge turns green within this angle. The words use the same limit, so
// that both say "hold" at the same moment.
export const onAim = 1.4 * rad;

// The way to the suggested angle. A smaller angle to the right calls for
// unwinding, not for more right lock.
export function wheelWay(current: number, aim: number) {
	const straight = wheelWords(aim) === t("Straight");
	if (Math.abs(aim - current) < onAim)
		return t(straight ? "Keep the wheel straight." : "Hold the wheel there.");
	if (straight) return t("Ease the wheel to centre.");
	const side = aim > 0 ? "right" : "left";
	if (current * aim < 0) return t`Unwind through centre and steer ${side}.`;
	if (Math.abs(current) > Math.abs(aim))
		return t("Ease the wheel back towards centre.");
	return t`Steer ${side}.`;
}
