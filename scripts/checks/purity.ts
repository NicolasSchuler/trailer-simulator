// The same commands must give the same drive, on every machine and every time.
// Rewind, replay, the mock exam and the golden drives rely on it. This check
// follows the imports from src/session.ts and reports whatever could differ
// between two runs: chance, clocks, timers, the page and the environment.
import { report } from "./report.ts";
import { type Module, parse, resolveImport, sources } from "./source.ts";

const entry = "src/session.ts";

// Exceptions, as "file declaration use". The reason has to explain why a drive
// still repeats. An entry that no longer matches fails the check, so the list
// shrinks together with the code.
const allowed: Record<string, string> = {
	"src/challenge.ts reroll Math.random":
		"Draws the seed for a new approach. The plan stores it, so the drive repeats.",
	"src/drive.ts import three":
		"roadFurniture draws the junction. The rules above it use plain numbers.",
	"src/shapes.ts import three":
		"Building blocks for scenes. The simulation only takes randomSource.",
	"src/shapes.ts canvasTexture document":
		"Paints textures for scenes. The simulation only takes randomSource.",
};

// Matches "document" and "...document", but not "view.document".
const globals = (names: string) =>
	new RegExp(`(?<![\\w$#]|(?<!\\.\\.)\\.)(?:${names})(?![\\w$])`, "g");
const rules: [use: RegExp, advice: string][] = [
	[globals("Math\\.random|crypto"), "Take numbers from a seeded randomSource."],
	[
		globals("Math(?!\\.)"),
		"Call Math functions directly, so that this check sees them.",
	],
	[
		globals("Date|performance|Temporal"),
		"Count ticks instead of reading a clock.",
	],
	[
		globals(
			"set(?:Timeout|Interval|Immediate)|request(?:Animation|Idle)\\w+|queueMicrotask",
		),
		"Act on a later tick instead of starting a timer.",
	],
	[
		globals(
			"document|window|navigator|location|localStorage|sessionStorage|self|globalThis|addEventListener|matchMedia|devicePixelRatio|Image|Audio|AudioContext|Worker",
		),
		"Keep the page in the interface modules.",
	],
	[
		globals("fetch|WebSocket|process|import\\.meta"),
		"Pass the value in instead.",
	],
	[globals("Intl"), "The result depends on the locale."],
	[
		/(?<=\.)(?:toLocale\w+|localeCompare)\b/g,
		"The result depends on the locale.",
	],
];

interface Finding {
	key: string; // as in the list of exceptions
	file: string;
	line: number;
	what: string;
	advice: string;
}

function uses(file: string, { code, imports, line, statement }: Module) {
	const found: Finding[] = [];
	for (const [pattern, advice] of rules)
		for (const { 0: use, index } of code.matchAll(pattern)) {
			const around = statement(index);
			const before = code.slice(Math.max(0, index - 30), index);
			const after = code.slice(index + use.length, index + use.length + 10);
			const isPropertyKey =
				/(?:^|[{(,;])\s*$/.test(before) && /^\??:/.test(after);
			const isLocal =
				isPropertyKey ||
				new RegExp(
					`\\b(?:const|let|var|function|class) ${use}\\b|\\([^(){}]*\\b${use}\\??:`,
				).test(around.code);
			if (isLocal) continue;
			const name = around.name || "(top level)";
			found.push({
				key: `${file} ${name} ${use}`,
				file,
				line: line(index),
				what: `${name} uses ${use}`,
				advice,
			});
		}
	for (const { index } of code.matchAll(/\bimport\s*\(\s*(?!")/g)) {
		const name = statement(index).name || "(top level)";
		found.push({
			key: `${file} ${name} computed import`,
			file,
			line: line(index),
			what: `${name} uses computed import`,
			advice: "Use a static import instead.",
		});
	}
	for (const { from, typeOnly, line } of imports) {
		if (typeOnly || resolveImport(file, from)) continue;
		const what = `import ${from.split("/")[0]}`;
		const advice = "The simulation must run without other packages.";
		found.push({ key: `${file} ${what}`, file, line, what, advice });
	}
	return found;
}

// Every module that runs with the entry, and the file that first imports it.
function graph(files: Map<string, string>, entry: string) {
	const modules = new Map<string, Module>();
	const importer = new Map([[entry, ""]]);
	for (const file of importer.keys()) {
		const module = parse(files.get(file) ?? "");
		modules.set(file, module);
		for (const { from, typeOnly } of module.imports) {
			const next = resolveImport(file, from);
			if (next && !typeOnly && !importer.has(next)) importer.set(next, file);
		}
	}
	return { modules, importer };
}

export function impurities(
	files: Map<string, string>,
	entry: string,
	allowed: Record<string, string>,
) {
	const { modules, importer } = graph(files, entry);
	const found = [...modules].flatMap(([file, module]) => uses(file, module));
	const route = (file: string): string => {
		const from = importer.get(file);
		return from ? `${route(from)} > ${file}` : file;
	};
	const problems = found
		.filter(({ key }) => !Object.hasOwn(allowed, key))
		.map(
			({ file, line, what, advice }) =>
				`${file}:${line} ${what}. ${advice}\n    Part of the simulation: ${route(file)}`,
		);
	for (const key of Object.keys(allowed))
		if (!found.some((finding) => finding.key === key))
			problems.push(`"${key}" matches nothing. Remove it from the exceptions.`);
	return { problems, modules: [...modules.keys()] };
}

if (import.meta.main) {
	const { problems, modules } = impurities(sources(["src"]), entry, allowed);
	report(
		problems,
		`${modules.length} simulation modules, ${Object.keys(allowed).length} exceptions`,
	);
}
