// Reads just enough TypeScript for the checks, without another dependency.
// Comments and text are blanked first. A few patterns then find the imports,
// exports and names in what is left. They rely on Biome's formatting, which
// starts every top-level statement in the first column.
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";

const comment = /\/\/.*|\/\*[\s\S]*?\*\//y;
const text = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/y;
const regex = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\/\w*/y;
// From a backtick, or the brace that ends ${ }, to the next one of either.
const template = /[`}](?:\\[\s\S]|\$(?!\{)|[^\\`$])*(?:`|\$\{)/y;
const word = /[\w$]+|[\s\S]/y;
// A slash divides after a value and starts a regular expression elsewhere.
const value = /[\w$)\]}"'`/]$/;
const operator =
	/^(?:return|typeof|case|in|of|delete|void|throw|new|do|else|instanceof|await|yield)$/;

const blank = (found: string) => found.replace(/[^\n]/g, " ");

// The same source with comments, text and regular expressions replaced by
// spaces. Quotes stay, and so does the position of every character.
export function codeOf(source: string): string {
	const open: string[] = []; // "{" is a block, "`" is code inside a template
	let code = "";
	let last = ""; // word or sign before this position
	const read = (pattern: RegExp) => {
		pattern.lastIndex = code.length;
		return pattern.exec(source)?.[0];
	};
	while (code.length < source.length) {
		const c = source[code.length];
		const note = read(comment);
		if (note) {
			code += blank(note);
			continue;
		}
		const inTemplate = c === "}" && open.at(-1) === "`";
		const divides = value.test(last) && !operator.test(last);
		const found =
			(c === "`" || inTemplate ? read(template) : read(text)) ??
			(divides ? undefined : read(regex));
		if (found) {
			if (inTemplate) open.pop();
			if (found.endsWith("${")) open.push("`");
			last = c === "/" ? c : (found.at(-1) ?? "");
			code += c + blank(found.slice(1, -1)) + (c === "/" ? " " : last);
			continue;
		}
		const next = read(word) ?? c;
		if (next === "{") open.push(next);
		if (next === "}") open.pop();
		if (next.trim()) last = next;
		code += next;
	}
	return code;
}

export interface Import {
	from: string;
	names: string[]; // as the other file exports them, "*" for all
	typeOnly: boolean; // disappears when Node or Vite strips the types
	line: number;
}
export interface Module {
	code: string;
	imports: Import[];
	exports: { name: string; line: number }[];
	line(at: number): number;
	// The top-level statement around a position and the name it declares.
	statement(at: number): { name: string; code: string };
}

const declaration =
	/^(?:(?:export|declare|abstract|async|const(?= enum)) )*(?:const|let|var|function\*?|class|interface|type|enum|namespace) ([\w$]+)/;

// Expects one name per exported const, as the code base has it.
export function parse(source: string): Module {
	const code = codeOf(source);
	const line = (at: number) => code.slice(0, at).split("\n").length;
	const imports: Import[] = [];
	const exports: Module["exports"] = [];
	// Lines that start with a closing bracket or quote end a statement.
	const starts = [...code.matchAll(/^[^\s)\]}>"'`;]/gm)].map((m) => m.index);
	const statement = (at: number) => {
		const i = starts.findLastIndex((start) => start <= at);
		const around = i < 0 ? "" : code.slice(starts[i], starts[i + 1]);
		return { name: declaration.exec(around)?.[1] ?? "", code: around };
	};
	for (const start of starts) {
		const { name, code: around } = statement(start);
		const isDefault = around.startsWith("export default");
		if (around.startsWith("export ") && (name || isDefault))
			exports.push({ name: isDefault ? "default" : name, line: line(start) });
	}

	// import a, { b as c } from "x"; import * as d from "x"; import "x";
	// export { e }; export type { f as g } from "x"; export * from "x";
	const links = /^(import|export)( type)? ([^"`;=(]*?)(?: from )?("\s*")?;/gm;
	for (const found of code.matchAll(links)) {
		const [all, keyword, type, clause, text] = found;
		const star = /\*(?: as ([\w$]+))?/.exec(clause);
		const names = (/\{([^}]*)\}/.exec(clause)?.[1] ?? "")
			.split(",")
			.map((item) => item.trim().replace(/^type (?!as )/, ""))
			.filter(Boolean)
			.map((item) => item.split(/\s+as\s+/));
		if (keyword === "export") {
			if (!/^[{*]/.test(clause)) continue;
			for (const name of star ? [star[1]] : names.map((pair) => pair.at(-1)))
				if (name) exports.push({ name, line: line(found.index) });
		}
		if (!text) continue;
		const end = found.index + all.length;
		imports.push({
			from: source.slice(end - text.length, end - 2),
			names: [
				...(/^[\w$]/.test(clause) ? ["default"] : []),
				...(star ? ["*"] : names.map(([outer]) => outer)),
			],
			typeOnly: !!type,
			line: line(found.index),
		});
	}
	// import("./file.ts") anywhere. A computed path cannot be followed.
	for (const { 0: all, index } of code.matchAll(/\bimport\("\s*"\)/g))
		imports.push({
			from: source.slice(index + 8, index + all.length - 2),
			names: ["*"],
			typeOnly: false,
			line: line(index),
		});
	return { code, imports, exports, line, statement };
}

// All files below the given folders, named with forward slashes everywhere.
export function sources(folders: string[], pattern = /\.(ts|mjs)$/) {
	const files = new Map<string, string>();
	for (const folder of folders)
		for (const name of readdirSync(folder, { recursive: true }).sort()) {
			const path = posix.join(folder, String(name).replaceAll("\\", "/"));
			if (pattern.test(path)) files.set(path, readFileSync(path, "utf8"));
		}
	return files;
}

// The file that "./rig.ts" means inside src/session.ts, or undefined for
// packages and Node modules.
export const resolveImport = (file: string, from: string) =>
	from.startsWith(".") ? posix.join(posix.dirname(file), from) : undefined;
