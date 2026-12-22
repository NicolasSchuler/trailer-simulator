import { german } from "./german/index.ts";
import { type Language, speak, t } from "./language.ts";

// The first thing the page loads. Other modules make their tables of texts as
// soon as they are loaded, so the language has to be known before that. This
// is also why nothing else of the program may be imported here.

// The choice is kept like every other setting, see preferences.ts. Without one
// the browser knows which of the two languages its owner prefers.
function chosen(): Language {
	try {
		const kept = JSON.parse(
			localStorage.getItem("rangierplatz.language") ?? "null",
		);
		if (kept === "de" || kept === "en") return kept;
	} catch {
		// No storage, or somebody has edited it.
	}
	const known = navigator.languages.find((code) => /^(de|en)\b/i.test(code));
	return known?.toLowerCase().startsWith("de") ? "de" : "en";
}

// What index.html says in English. The other texts are made by the program.
function translate(page: Document) {
	page.title = t(page.title);
	const nodes = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT);
	while (nodes.nextNode()) {
		const node = nodes.currentNode as Text;
		node.data = node.data.replace(/\S(.*\S)?/s, (text) =>
			t(text.replace(/\s+/g, " ")),
		);
	}
	for (const name of ["title", "aria-label"])
		for (const element of page.querySelectorAll(`[${name}]`))
			element.setAttribute(name, t(element.getAttribute(name) ?? ""));
}

const language = chosen();
speak(language, german);
document.documentElement.lang = language;
if (language === "de") translate(document);
