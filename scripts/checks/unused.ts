// An export that nothing imports is either dead code or a name that should stay
// private to its file. Exports that only the tests import are listed as well,
// because a test can be the reason to export something.
import { report } from "./report.ts";
import { parse, resolveImport, sources } from "./source.ts";

export function unusedExports(files: Map<string, string>) {
	const modules = new Map(
		[...files].map(([file, source]) => [file, parse(source)]),
	);
	const users = new Map<string, Set<string>>(); // by "file name"
	for (const [user, { imports }] of modules)
		for (const { from, names } of imports) {
			const file = resolveImport(user, from) ?? from;
			const all = modules.get(file)?.exports.map(({ name }) => name) ?? [];
			for (const name of names.includes("*") ? all : names) {
				const key = `${file} ${name}`;
				users.set(key, (users.get(key) ?? new Set()).add(user));
			}
		}
	const unused: string[] = [];
	const testOnly: string[] = [];
	for (const [file, { exports }] of modules) {
		if (!file.startsWith("src/")) continue;
		for (const { name, line } of exports) {
			const by = [...(users.get(`${file} ${name}`) ?? [])];
			const at = `${file}:${line} ${name}`;
			if (!by.length) unused.push(at);
			else if (by.every((user) => user.startsWith("tests/"))) testOnly.push(at);
		}
	}
	return { unused, testOnly };
}

if (import.meta.main) {
	const { unused, testOnly } = unusedExports(
		sources(["src", "tests", "scripts"]),
	);
	for (const item of testOnly) console.log(`${item} is only used by tests`);
	report(
		unused.map((item) => `${item} is exported, but nothing imports it.`),
		`${unused.length} unused, ${testOnly.length} only for tests`,
	);
}
