// A window finds its buttons by their ids. An id that the page has already, or
// one that no element has, leaves a button without a function and shows no
// error. This check compares index.html with the markup in the modules and
// with the ids that the modules look for.
import { readFileSync } from "node:fs";
import { report } from "./report.ts";
import { parse, sources } from "./source.ts";

// Elements that are in neither, with the reason.
const elsewhere: Record<string, string> = {
	licences: "scripts/build.mjs adds the notices to the finished file.",
};

const inMarkup = /\bid="([^"\s]+)"/g;
// By convention a function that builds an element with an id takes it first.
const builder = /\b(?:const (\w+) = |function (\w+))\(id\b/g;
const calls = (names: string[]) =>
	new RegExp(`\\b(?:${names.join("|")})(?:<\\w+>)?\\(\\s*"([\\w-]+)"`, "g");
// tool-${name} stands for every id that begins like this.
const variable = /\$\{.*?\}/g;

interface Place {
	id: string;
	file: string;
	line: number;
}
const find = (file: string, source: string, pattern: RegExp): Place[] =>
	[...source.matchAll(pattern)].map((match) => ({
		id: match[1],
		file,
		line: source.slice(0, match.index).split("\n").length,
	}));
const at = ({ file, line, id }: Place) => `${file}:${line} ${id}`;

export function idProblems(page: string, modules: Map<string, string>) {
	const fixed = find("index.html", page, inMarkup);
	const built: Place[] = [];
	const used: Place[] = [];
	for (const [file, source] of modules) {
		const helpers = [...source.matchAll(builder)].map((m) => m[1] ?? m[2]);
		built.push(...find(file, source, inMarkup));
		if (helpers.length) built.push(...find(file, source, calls(helpers)));
		const lookups = parse(source)
			.imports.filter(({ from }) => from === "./page.ts")
			.flatMap(({ names }) => names);
		used.push(
			...find(file, source, calls([...lookups, "lead", "getElementById"])),
		);
	}
	const problems: string[] = [];
	const first = new Map<string, Place>();
	for (const place of fixed) {
		const other = first.get(place.id);
		if (other) problems.push(`${at(place)} is also in line ${other.line}.`);
		first.set(place.id, place);
	}
	for (const place of built) {
		const other = first.get(place.id);
		if (other) problems.push(`${at(place)} is taken by ${at(other)}.`);
	}
	const known = new Set([...fixed, ...built].map(({ id }) => id));
	const patterns = [...known]
		.filter((id) => /\w/.test(id.replace(variable, "")) && id.includes("${"))
		.map((id) => new RegExp(`^${id.replace(variable, "[\\w-]+")}$`));
	// A name that the module mentions in another way may become an id there.
	const mentioned = ({ file, id }: Place) => {
		const words = modules.get(file)?.match(new RegExp(`\\b${id}\\b`, "g"));
		const uses = used.filter((other) => other.file === file && other.id === id);
		return (words?.length ?? 0) > uses.length;
	};
	for (const place of used)
		if (
			!known.has(place.id) &&
			!elsewhere[place.id] &&
			!patterns.some((pattern) => pattern.test(place.id)) &&
			!mentioned(place)
		)
			problems.push(`${at(place)} is no element.`);
	return { problems, summary: `${known.size} ids, ${used.length} uses` };
}

if (import.meta.main) {
	const page = readFileSync("index.html", "utf8");
	const { problems, summary } = idProblems(page, sources(["src"]));
	report(problems, summary);
}
