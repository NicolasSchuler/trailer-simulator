import { inGerman, type Language } from "./language.ts";
import { startAfresh } from "./new-start.ts";
import { on } from "./page.ts";
import { writeLocal } from "./preferences.ts";
import type { Simulator } from "./simulator.ts";
import { say } from "./toast.ts";

// Every language by the name that its speakers know.
export const languages: Record<Language, string> = {
	en: "English",
	de: "Deutsch",
};
export const language = (): Language => (inGerman() ? "de" : "en");

// Texts are made in one language when the page loads, so it loads again.
export function switchLanguage(sim: Simulator, next: Language) {
	startAfresh(sim, () => {
		sim.windows.close();
		if (writeLocal("language", next)) location.reload();
		else say("This browser cannot keep the language.");
	});
}

// The button in the menu, for whoever cannot read the rest of it.
const other: Language = inGerman() ? "en" : "de";
export const languageButton = `<button type="button" class="quiet" id="language" lang="${other}">${languages[other]}</button>`;
export const listenToLanguage = (sim: Simulator) =>
	on("language", () => switchLanguage(sim, other));
