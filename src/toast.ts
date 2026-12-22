import { controlWords } from "./control-words.ts";
import { t } from "./language.ts";
import { label, on, picture, show } from "./page.ts";
import { type SignName, sign } from "./signs.ts";

interface Offer {
	label: string;
	act(): void;
}

// A short remark over the driving view that goes away by itself. It may bring
// a button along for what the driver probably wants to do about it.
let timer = 0;

export function say(text: string, name?: SignName, offer?: Offer) {
	clearTimeout(timer);
	label("toastText", controlWords(t(text)));
	show("toastSign", !!name);
	if (name) picture("toastSign", name, () => sign(name));
	show("toastOffer", !!offer);
	if (offer) {
		label("toastOffer", offer.label);
		on("toastOffer", () => {
			hush();
			offer.act();
		});
	}
	show("toast", true);
	// Longer remarks stay longer, at a calm reading speed.
	timer = window.setTimeout(hush, (offer ? 9000 : 1800) + text.length * 45);
}
export function hush() {
	clearTimeout(timer);
	show("toast", false);
}
