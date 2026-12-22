import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { addresses, differences, notices } from "../scripts/checks/build.ts";
import {
	anchors,
	brokenLinks,
	undescribedCourses,
	unexplainedKeys,
} from "../scripts/checks/docs.ts";
import { idProblems } from "../scripts/checks/ids.ts";
import { impurities } from "../scripts/checks/purity.ts";
import { codeOf, parse } from "../scripts/checks/source.ts";
import { unusedExports } from "../scripts/checks/unused.ts";
import {
	actionPins,
	appVersions,
	licences,
	nodeVersions,
	packages,
	versionFiles,
} from "../scripts/checks/versions.ts";

// The development checks have to find what they promise to find. A check that
// silently looks at nothing would pass forever.

test("Comments, text and patterns are blanked, code and positions stay", () => {
	const source = [
		"const a = 1; // Date",
		// biome-ignore lint/suspicious/noTemplateCurlyInString: source code
		"/* Date\n Date */ const b = `Date ${now(`Date ${c}`)} Date`;",
		"const d = 'it\\'s Date' + \"Date\";",
		"const e = /[/]Date/.test(a) ? a / b / c : a++ / 2;",
	].join("\n");
	const code = codeOf(source);
	assert.equal(code.length, source.length);
	assert.equal(code.split("\n").length, source.split("\n").length);
	assert.ok(!code.includes("Date"));
	for (const part of ["{now(`", "{c}`)}", "a / b / c : a++ / 2;", ".test(a)"])
		assert.equal(code.indexOf(part), source.indexOf(part), part);
});

test("Imports and exports are read in every form the project uses", () => {
	const { imports, exports, statement, code } = parse(
		[
			'import fs, { readFileSync as read } from "node:fs";',
			'import * as THREE from "three";',
			'import type { Rig } from "./rig.ts";',
			"import {",
			"\ttype Course,",
			"\tcourses,",
			'} from "./course.ts";',
			'import "./ui.css";',
			'export { a, b as c } from "./other.ts";',
			'export * from "./all.ts";',
			"export const wide = 3,",
			"\thigh = 2;",
			"export async function load() {",
			'\treturn import("./later.ts");',
			"}",
			"export type Name = string;",
			"const hidden = 1;",
			'const text = "import x from y";',
		].join("\n"),
	);
	assert.deepEqual(
		imports.map(({ from, names, typeOnly }) => [from, names, typeOnly]),
		[
			["node:fs", ["default", "readFileSync"], false],
			["three", ["*"], false],
			["./rig.ts", ["Rig"], true],
			["./course.ts", ["Course", "courses"], false],
			["./ui.css", [], false],
			["./other.ts", ["a", "b"], false],
			["./all.ts", ["*"], false],
			["./later.ts", ["*"], false],
		],
	);
	assert.deepEqual(
		exports.map(({ name, line }) => [name, line]),
		[
			["wide", 11],
			["load", 13],
			["Name", 16],
			["a", 9],
			["c", 9],
		],
	);
	assert.equal(statement(code.indexOf("return")).name, "load");
});

test("An id that is taken, or that no element has, is found", () => {
	const page = '<button id="why"></button>\n<i id="chart"></i>';
	const lines = [
		'import { el, on } from "./page.ts";',
		'const button = (id: string) => `<button id="$' + '{id}"></button>`;',
		'const body = button("again") + button("why") + tab("car");',
		'const tab = (name: string) => `<p id="tab-$' + '{name}"></p>`;',
		'on("again", close);',
		'el("chart").hidden = true;',
		'el("tab-car").focus();',
		'el("gone").focus();',
	];
	const { problems } = idProblems(
		page,
		new Map([["src/window.ts", lines.join("\n")]]),
	);
	assert.deepEqual(problems, [
		"src/window.ts:3 why is taken by index.html:1 why.",
		"src/window.ts:8 gone is no element.",
	]);
	assert.deepEqual(idProblems(page + page, new Map()).problems.length, 2);
});

// Runs the purity check on one module that the simulation imports.
const inSimulation = (source: string, allowed = {}) =>
	impurities(
		new Map([
			["src/session.ts", 'import { rule } from "./rule.ts";'],
			["src/rule.ts", source],
		]),
		"src/session.ts",
		allowed,
	).problems;

test("The simulation cannot use chance, clocks, timers or the page", () => {
	for (const use of [
		"Math.random()",
		"crypto.getRandomValues(list)",
		"new Date()",
		"performance.now()",
		"Temporal.Now.instant()",
		"setTimeout(rule, 5)",
		"requestAnimationFrame(rule)",
		"document.title",
		"[...document.images]",
		"globalThis.name",
		"addEventListener('blur', rule)",
		// biome-ignore lint/suspicious/noTemplateCurlyInString: source code
		"`${window.name}`",
		"process.env.SEED",
		"import.meta.env",
		"a.localeCompare(b)",
		"speed.toLocaleString()",
		"Object.keys(Math)",
	]) {
		const problems = inSimulation(`export const rule = () => ${use};`);
		assert.equal(problems.length, 1, use);
		assert.match(problems[0], /^src\/rule\.ts:1 rule uses /);
		assert.match(problems[0], /src\/session\.ts > src\/rule\.ts$/);
	}
	assert.match(
		inSimulation('import { Mesh } from "three";')[0],
		/^src\/rule\.ts:1 import three/,
	);
	assert.match(
		inSimulation("export const rule = (name: string) => import(name);")[0],
		/^src\/rule\.ts:1 rule uses computed import/,
	);
	assert.match(
		inSimulation(
			"export const rule = () => ({ window: 3, href: window.location });",
		)[0],
		/^src\/rule\.ts:1 rule uses window/,
	);
});

test("Names that only look like a clock or the page are fine", () => {
	for (const source of [
		"// Date.now()\nexport const rule = 'Math.random()';",
		"export const rule = (view: View) => view.document.window;",
		"export const rule = { window: 3, date: 4 };",
		"export function rule(window: number) {\n\treturn window + 1;\n}",
		"export function rule() {\n\tconst window = 3;\n\treturn window + 1;\n}",
		"export const rule = Math.max(1, Math.PI);",
		'import type { Mesh } from "three";',
		'import type { View } from "./page.ts";',
	])
		assert.deepEqual(inSimulation(source), [], source);
});

test("An exception covers one use and must not outlive it", () => {
	const allowed = { "src/rule.ts reroll Math.random": "The plan stores it." };
	const reroll = "export const reroll = () => Math.random();\n";
	assert.deepEqual(inSimulation(reroll, allowed), []);
	const more = `${reroll}export const wind = () => Math.random();`;
	assert.match(inSimulation(more, allowed)[0], /^src\/rule\.ts:2 wind uses/);
	assert.match(inSimulation("", allowed)[0], /matches nothing/);
});

test("Unused exports are found, exports for tests are listed apart", () => {
	const files = new Map([
		["src/a.ts", "export const one = 1;\nexport const two = 2;"],
		["src/b.ts", "export type Three = 3;\nexport const four = 4;"],
		["src/c.ts", "export const five = 5;\nexport const six = 6;"],
		["src/d.ts", 'import { one } from "./a.ts";\nimport "./b.ts";'],
		["src/e.ts", 'import * as c from "./c.ts";'],
		["tests/a.test.ts", 'import { two } from "../src/a.ts";'],
	]);
	assert.deepEqual(unusedExports(files), {
		unused: ["src/b.ts:1 Three", "src/b.ts:2 four"],
		testOnly: ["src/a.ts:2 two"],
	});
});

// Changes one place in the project and returns the problems that this adds.
const files = versionFiles();
function change(
	check: (files: Map<string, string>) => string[],
	file: string,
	from: string | RegExp,
	to: string,
) {
	const text = files.get(file) ?? "";
	assert.notEqual(text.replace(from, to), text, `${file} has no ${from}`);
	const before = check(files);
	return check(new Map(files).set(file, text.replace(from, to))).filter(
		(problem) => !before.includes(problem),
	);
}

test("The MIT licence is named everywhere and its text stays complete", () => {
	for (const [file, from, to] of [
		["package.json", '"license": "MIT"', '"license": "ISC"'],
		["package-lock.json", '"license": "MIT"', '"license": "ISC"'],
		["src-tauri/Cargo.toml", 'license = "MIT"', ""],
		["LICENSE", "sublicense, ", ""],
		["LICENSE", /^Copyright.*$/m, ""],
		["LICENSE", /[\s\S]*/, ""],
	] as const)
		assert.equal(change(licences, file, from, to).length, 1, `${file} ${from}`);
	assert.deepEqual(change(licences, "LICENSE", /\d{4}/, "2030"), []);
	assert.deepEqual(change(licences, "LICENSE", /\n(?=\w)/g, " "), []);
});

test("Every kind of version drift is reported", () => {
	const { version } = JSON.parse(files.get("package.json") ?? "");
	const lock = "package-lock.json";
	const tauri = "src-tauri/tauri.conf.json";
	for (const [file, from] of [
		[lock, `"version": "${version}"`],
		[lock, `"name": "rangierplatz",\n      "version": "${version}"`],
		[tauri, `"version": "${version}"`],
		["src-tauri/Cargo.toml", `version = "${version}"`],
		["src-tauri/Cargo.lock", `name = "rangierplatz"\nversion = "${version}"`],
	]) {
		const to = from.replace(version, "99.0.0");
		assert.equal(change(appVersions, file, from, to).length, 1, file);
	}
	assert.deepEqual(appVersions(files, `v${version}`), appVersions(files));
	assert.match(appVersions(files, "v99.0.0").join(), /The Git tag has/);

	const manifest = "package.json";
	const installed = "node_modules/.package-lock.json";
	for (const [file, from, to, message] of [
		[manifest, '"vite": "', '"vite": "^', /one exact version/],
		[lock, '"vite": "', '"vite": "1', /Run npm install/],
		[installed, /("node_modules\/vite": \{\s+"version": ")/, "$11", /npm ci/],
	] as const)
		assert.match(change(packages, file, from, to).join(), message);

	const ci = ".github/workflows/ci.yml";
	const file = "node-version-file: .nvmrc";
	for (const [place, from, to] of [
		[manifest, /"node": "\d+/, '"node": "1'],
		[manifest, /"@types\/node": "\d+/, '"@types/node": "1'],
		[ci, file, "node-version: 1"],
		[ci, file, "check-latest: true"],
		["docs/development.md", /$/, "Install Node 1."],
	] as const)
		assert.equal(change(nodeVersions, place, from, to).length, 1, `${from}`);

	const pin = /(actions\/checkout)@\w+ # (v[\d.]+)/;
	assert.match(change(actionPins, ci, pin, "$1@$2").join(), /commit SHA/);
	assert.match(change(actionPins, ci, / # v[\d.]+/, "").join(), /comment/);
});

test("Broken links and anchors are found, code and the web are ignored", () => {
	const guide = [
		'# <img src="images/icon.webp" alt=""> Start **here**',
		"## The driver’s view",
		"## Start here",
		"[a](other.md) [b](#the-drivers-view) [c](#start-here-1) [d](../README.md)",
		"[e](https://example.com/x.md) [f](mailto:a@example.com) `[g](no.md)`",
		"```md\n[h](no.md)\n# No heading\n```",
		'[![i](images/icon.webp)](Images/icon.webp) <a id="mark"></a> [j](#mark)',
		"[k](other.md#gone) [l](#no-heading)",
		'<img src="images/no.webp"> [m]',
		"",
		"[m]: no.md",
	].join("\n");
	assert.deepEqual(
		[...anchors(guide)],
		["start-here", "the-drivers-view", "start-here-1", "mark"],
	);
	const guides = new Map([
		["docs/guide.md", guide],
		["docs/other.md", "# Other"],
	]);
	const files = ["README.md", "docs/images/icon.webp", ...guides.keys()];
	assert.deepEqual(brokenLinks(guides, files).sort(), [
		"docs/guide.md:10 links to docs/Images/icon.webp, which is missing.",
		"docs/guide.md:11 links to #gone, but docs/other.md has no such heading.",
		"docs/guide.md:11 links to #no-heading, but docs/guide.md has no such heading.",
		"docs/guide.md:12 links to docs/images/no.webp, which is missing.",
		"docs/guide.md:14 links to docs/no.md, which is missing.",
	]);
});

test("Every key and every exercise needs a place in the guides", () => {
	const actions = {
		left: {
			label: "Steer left",
			group: "drive",
			keys: ["KeyA", "ArrowLeft"],
		},
	} as const;
	assert.deepEqual(unexplainedKeys("Press <kbd>A</kbd>.", actions), [
		"docs/controls.md does not mention <kbd>←</kbd> (Steer left).",
	]);
	const courses = { a: { title: "Right turn" }, b: { title: "Motorway" } };
	assert.deepEqual(undescribedCourses("## Right turn", courses), [
		'docs/exercises.md does not describe "Motorway".',
	]);
});

test("Builds are compared by their bytes and must not load anything", () => {
	const build = (text: string) => new Map([["index.html", Buffer.from(text)]]);
	assert.deepEqual(differences(build("same"), build("same")), []);
	assert.match(differences(build("a 1"), build("a 2"))[0], /from byte 2/);
	assert.match(differences(build("a"), build("a b"))[0], /from byte 1/);
	assert.match(differences(build("a"), new Map())[0], /Only one/);
	assert.deepEqual(
		addresses(
			`<svg xmlns="http://www.w3.org/2000/svg"></svg>
			<script src="//cdn.example.com/a.js"></script>
			<style>@font-face { src: url(https://example.com/b.woff2) }</style>
			<script>// a comment, 1 //2
			new WebSocket("wss://example.com/c");</script>
			<template id="licences">https://example.com/licence</template>`,
		),
		[
			"//cdn.example.com/a.js",
			"https://example.com/b.woff2",
			"wss://example.com/c",
		],
	);
});

test("Licence notices are read from the page as plain text", () => {
	const page = `<p>MIT</p><template id="licences">Copyright &lt;a@b&gt; &amp;lt;
second line</template>`;
	assert.equal(notices(page), "Copyright <a@b> &lt;\nsecond line");
	assert.equal(notices("<p>MIT</p>"), "");
});

test("verify lists its steps and refuses unknown ones", () => {
	const verify = (option: string) =>
		spawnSync(process.execPath, ["scripts/verify.mjs", option], {
			encoding: "utf8",
		});
	const list = verify("--list");
	assert.equal(list.status, 0);
	for (const step of ["versions", "lint", "types", "purity", "unused"])
		assert.match(list.stdout, new RegExp(`^${step} `, "m"));
	const unknown = verify("--only=purity,typo");
	assert.equal(unknown.status, 2);
	assert.match(unknown.stderr, /Unknown step "typo"/);
});
