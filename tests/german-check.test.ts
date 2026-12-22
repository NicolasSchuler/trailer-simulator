import assert from "node:assert/strict";
import test from "node:test";
import {
	germanProblems,
	isText,
	stringsOf,
	textsOf,
	wordsIn,
} from "../scripts/checks/german.ts";

// The check has to find every text that somebody can see, and every way in
// which a German entry can be wrong.

test("Texts are told apart from units, colours and values", () => {
	for (const text of ["Stop", "{0} of {1}", "Über 80", "km/h left"])
		assert.ok(isText(text), text);
	for (const text of ["", "{0}", "3 / 10", "#ffcc00", "12 km/h", "&nbsp;", "R"])
		assert.ok(!isText(text), text);
});

test("Words in markup are found between tags and in spoken attributes", () => {
	const page = `<head><title>The app</title></head>
		<button title="Rewind" aria-label="Go back" class="Not this">↺</button>
		<p>80 outside,
		50 inside. <b>Look</b></p><svg><text>Not this</text></svg>`;
	assert.deepEqual(wordsIn(page), [
		"The app",
		"Rewind",
		"Go back",
		"80 outside, 50 inside.",
		"Look",
	]);
});

test("Every text in the code is found with the way it reaches the page", () => {
	// A value in a template of the source.
	const value = (code: string) => ["$", "{", code, "}"].join("");
	const lines = [
		`t("Pull forward");`,
		`t\`The turn begins in ${value("far")} m.\`;`,
		`t(late ? "Too late" : "Too early");`,
		`const title = "Straighten up";`,
		`el("hint").textContent = "Nobody";`,
		`const page = \`<p title="Nobody">${value(`t("Look back")`)}</p>\`;`,
		`button.setAttribute("aria-label", "Nobody");`,
		`counted(faults, "fault");`,
		`texts({ look: "lineUp", say: "Look at the ball" });`,
		`texts(["Wide [street]"]);`,
		`if (title === "Only compared") el("notText");`,
		`throw new Error("Only for the console");`,
	];
	assert.deepEqual(
		textsOf(lines.join("\n")).map(({ line, use, key }) => [line, use, key]),
		[
			[1, "translated", "Pull forward"],
			[2, "translated", "The turn begins in {0} m."],
			[3, "translated", "Too late"],
			[3, "translated", "Too early"],
			[4, "bare", "Straighten up"],
			[5, "exposed", "Nobody"],
			[6, "exposed", "Nobody"],
			[6, "translated", "Look back"],
			[7, "exposed", "Nobody"],
			[8, "translated", "no faults"],
			[8, "translated", "1 fault"],
			[8, "translated", "{0} faults"],
			[9, "translated", "Look at the ball"],
			// English shows a whole table as it is, and would show the note.
			[10, "exposed", "Wide [street]"],
		],
	);
	// Some functions translate only in one module.
	const caption = `caption("Follow it");`;
	assert.equal(textsOf(caption, "lesson-diagram")[0].use, "translated");
	assert.equal(textsOf(caption, "toast")[0].use, "bare");
});

// Without a source, every key counts as used.
function problems(entries: Record<string, string>, source?: string) {
	const used = Object.keys(entries).map((key) => `t(${JSON.stringify(key)});`);
	const code = source ?? used.join("\n");
	const found = textsOf(code).map((text) => ({ ...text, file: "src/a.ts" }));
	return germanProblems(found, new Set(stringsOf(code)), entries).problems;
}

test("Missing, exposed and unused texts are reported with their place", () => {
	const lines = [
		`t("Stop");`,
		`el("a").textContent = "Go";`,
		`const b = "Look back";`,
	];
	assert.deepEqual(problems({ Go: "Los", Wait: "Warte" }, lines.join("\n")), [
		"src/a.ts:1 No German for “Stop”.",
		"src/a.ts:2 Nobody translates “Go”.",
		"src/a.ts:3 No German for “Look back”.",
		"src/german “Wait” is used nowhere.",
	]);
});

test("A name with a value may have one entry for each value", () => {
	const lines = [
		'const side = "Left";',
		"const name = `$",
		"{side} lamp dark`;",
	];
	const source = `${lines[0]}\n${lines[1]}${lines[2]}`;
	assert.deepEqual(problems({ "Left lamp dark": "Links dunkel" }, source), []);
	assert.deepEqual(problems({}, source), [
		"src/a.ts:1 No German for “Left”.",
		"src/a.ts:2 No German for “{0} lamp dark”.",
	]);
});

test("Entries keep values, keys and tags, and the tone of the coach", () => {
	assert.deepEqual(
		problems({
			"In {0} m {with brake}, <b>now</b>":
				"<b>Jetzt</b> {with brake}, in {0} m",
			"Wide [street]": "Breit",
		}),
		[],
	);
	for (const [key, entry, problem] of [
		["In {0} m", "Gleich", "has other values"],
		["Signal {with signalLeft}", "Blink links", "has other controls"],
		["Now <b>stop</b>", "Halt jetzt", "has other tags"],
		["Stop at ", "Halt bei", "has other spaces at the ends"],
		["Side {0}", "{0:lft=Links}", "has a form for the unknown value “lft”"],
		["Stop", "Halt an!", "calls out"],
		["Stop", "Bitte anhalten", "says bitte"],
		["Say “Stop”", "Sag “Stopp”", "has English quotation marks"],
		["Half a metre", "0.5 Meter", "has a decimal point"],
	])
		assert.deepEqual(problems({ [key]: entry }), [
			`src/german “${key}” ${problem}.`,
		]);
	// "Go on" would come out as "Anfang", because "Start" is English as well.
	assert.deepEqual(
		problems({ "Go on": "Start", Start: "Anfang", Taxi: "Taxi" }),
		["src/german “Go on” would then become “Anfang”."],
	);
});
