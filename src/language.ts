// Every text is written in English where it is used, and that English text is
// the key for its German version in src/german. The code stays readable, and a
// text without an entry appears in English instead of as a riddle.
//
// The simulation loads this file too. It therefore knows nothing about the
// page, the storage or the locale: src/language-choice.ts decides.
export type Language = "en" | "de";
export type Entries = Readonly<Record<string, string>>;
type Value = string | number;

let language: Language = "en";
let entries: Entries = {};
export function speak(next: Language, table: Entries) {
	language = next;
	entries = next === "en" ? {} : table;
}
export const inGerman = () => language === "de";

// German bends its words. An entry may therefore choose a form by the English
// value: "The {0} lamp": "Die {0:left=linke|right=rechte} Lampe".
const gap = /\{(\d)(?::([^{}]*))?\}/g;
function choose(value: Value, forms = "") {
	const start = `${value}=`;
	const form = forms.split("|").find((form) => form.startsWith(start));
	return form === undefined ? String(value) : form.slice(start.length);
}
const fill = (text: string, values: Value[]) =>
	text.replace(gap, (_, i, forms) => choose(values[i], forms));

// The key of t`The turn begins in ${distance}.` is "The turn begins in {0}.".
const keys = new WeakMap<TemplateStringsArray, string>();
function keyOf(parts: TemplateStringsArray) {
	const known = keys.get(parts);
	if (known !== undefined) return known;
	const key = parts.reduce((text, part, i) => `${text}{${i - 1}}${part}`);
	keys.set(parts, key);
	return key;
}

// A note in square brackets tells two uses of one word apart, as in
// "Wide [corner]" and "Wide [street]". Nobody ever sees it.
const note = / \[[^\]]*\]$/;

// t("Pull forward"), t`The turn begins in ${distance}.` or, where the text is
// a value itself, t("{0} contacts", 3).
export function t(
	text: string | TemplateStringsArray,
	...values: Value[]
): string {
	const key = typeof text === "string" ? text : keyOf(text);
	const found = Object.hasOwn(entries, key)
		? entries[key]
		: key.replace(note, "");
	return values.length ? fill(found, values) : found;
}

// Titles, tasks and results stay English inside the program, because rules
// compare them and drives are saved with them. They become German here, on
// their way to the screen. "3/10 · Straighten up" consists of two such names.
export const shown = (name: string) =>
	name
		.split(" · ")
		.map((part) => t(part))
		.join(" · ");

// A whole table of texts at once, such as the lessons. Lower-case words like
// "broom" or "lineUp" are names of pictures and signs and stay as they are.
export const isName = (text: string) => /^[a-z][\w-]*$/.test(text);
export function texts<Table>(table: Table): Table {
	const read = (value: unknown): unknown => {
		if (typeof value === "string") return isName(value) ? value : t(value);
		if (Array.isArray(value)) return value.map(read);
		if (!value || typeof value !== "object") return value;
		return Object.fromEntries(
			Object.entries(value).map(([key, inner]) => [key, read(inner)]),
		);
	};
	return language === "en" ? table : (read(table) as Table);
}

// 1.5 or 1,5
export function decimal(value: number, digits?: number) {
	const text = digits === undefined ? String(value) : value.toFixed(digits);
	return language === "de" ? text.replace(".", ",") : text;
}
