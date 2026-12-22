import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { german } from "../src/german/index.ts";
import { decimal, shown, speak, t, texts } from "../src/language.ts";
import { capital, counted, lower } from "../src/words.ts";

afterEach(() => speak("en", {}));

test("English needs no entries, and a missing entry stays English", () => {
	const sentences = () => [
		t("Pull forward"),
		t`The turn begins in ${3} m.`,
		t("{0} points", 7),
		t("toString"),
	];
	const english = ["Pull forward", "The turn begins in 3 m.", "7 points"];
	assert.deepEqual(sentences(), [...english, "toString"]);
	speak("de", {});
	assert.deepEqual(sentences(), [...english, "toString"]);
});

test("a German entry may move the values and bend its words around them", () => {
	speak("de", {
		"The {0} lamp fails after {1} m.":
			"Nach {1} m ist {0:left=die linke|right=die rechte} Lampe aus.",
	});
	const failure = (side: string) => t`The ${side} lamp fails after ${20} m.`;
	assert.equal(failure("left"), "Nach 20 m ist die linke Lampe aus.");
	assert.equal(failure("right"), "Nach 20 m ist die rechte Lampe aus.");
	// A value without a form of its own stays as it is.
	assert.equal(failure("G29"), "Nach 20 m ist G29 Lampe aus.");
});

test("a note tells two uses of a word apart and is never shown", () => {
	const both = () => [t("Wide [street]"), t("Wide [corner]"), t("Wide")];
	assert.deepEqual(both(), ["Wide", "Wide", "Wide"]);
	speak("de", { "Wide [street]": "Breit", "Wide [corner]": "Weit" });
	assert.deepEqual(both(), ["Breit", "Weit", "Wide"]);
});

test("a table keeps its form, its numbers and the names of its pictures", () => {
	const table = {
		look: "lineUp",
		tips: ["Look back", "Drive slowly"],
		at: 4,
		later: undefined,
	};
	assert.equal(texts(table), table);
	speak("de", { "Look back": "Schau nach hinten", lineUp: "falsch" });
	assert.deepEqual(texts(table), {
		...table,
		tips: ["Schau nach hinten", "Drive slowly"],
	});
});

test("names that the rules compare become German when they are shown", () => {
	assert.equal(shown("3/10 · Straighten up"), "3/10 · Straighten up");
	speak("de", { "Straighten up": "Gerade ziehen" });
	assert.equal(shown("3/10 · Straighten up"), "3/10 · Gerade ziehen");
	assert.equal(shown(""), "");
});

test("numbers, plurals and capital letters follow the language", () => {
	const facts = () => [
		decimal(1.5),
		decimal(2, 1),
		...[0, 1, 2].map((n) => counted(n, "contact")),
		lower("Trailer"),
	];
	const english = ["1.5", "2.0", "no contacts", "1 contact", "2 contacts"];
	assert.deepEqual(facts(), [...english, "trailer"]);
	speak("de", german);
	const own = ["1,5", "2,0", "keine Berührung", "1 Berührung", "2 Berührungen"];
	assert.deepEqual(facts(), [...own, "Trailer"]);
	assert.equal(capital(counted(0, "contact")), "Keine Berührung");
});
