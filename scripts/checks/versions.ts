// One version and one licence for the app, one Node version everywhere, exact
// versions for all packages and pinned GitHub Actions. With them, every machine
// builds and checks with the same tools.
//
// The release workflow calls this file with --tag v1.2.3 to compare only the
// app version, before anything is installed. The last line is the version.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { report } from "./report.ts";

type Files = Map<string, string>;

const exact = /^\d+\.\d+\.\d+(-[\w.-]+)?$/;
const json = (files: Files, file: string) =>
	JSON.parse(files.get(file) ?? "{}");
const find = (files: Files, file: string, pattern: RegExp) =>
	pattern.exec(files.get(file) ?? "")?.[1];

export function appVersions(files: Files, tag = ""): string[] {
	const { version } = json(files, "package.json");
	const lock = json(files, "package-lock.json");
	const tauri = json(files, "src-tauri/tauri.conf.json");
	const copies: Record<string, string | undefined> = {
		"package-lock.json": lock.version,
		"The project in package-lock.json": lock.packages?.[""]?.version,
		"src-tauri/tauri.conf.json": tauri.version,
		"src-tauri/Cargo.toml": find(
			files,
			"src-tauri/Cargo.toml",
			/^version = "(.+)"/m,
		),
		"src-tauri/Cargo.lock": find(
			files,
			"src-tauri/Cargo.lock",
			/^name = "rangierplatz"\r?\nversion = "(.+)"/m,
		),
	};
	if (tag) copies["The Git tag"] = tag.replace(/^v/, "");
	const problems = Object.entries(copies)
		.filter(([, copy]) => copy !== version)
		.map(
			([place, copy]) =>
				`${place} has version ${copy}, package.json has ${version}.`,
		);
	if (!exact.test(version))
		problems.push(`package.json has version ${version}. Use the form 1.2.3.`);
	return problems;
}

// SHA-256 of the MIT terms below the copyright line, with single spaces.
const mitTerms =
	"fe2a9817987f862eaced948f0468c7f51d2fedfc48c5c505b246a49a3870e9a5";

export function licences(files: Files): string[] {
	const lock = json(files, "package-lock.json");
	const names: Record<string, string | undefined> = {
		"package.json": json(files, "package.json").license,
		"package-lock.json": lock.packages?.[""]?.license,
		"src-tauri/Cargo.toml": find(
			files,
			"src-tauri/Cargo.toml",
			/^license = "(.+)"/m,
		),
	};
	const problems = Object.entries(names)
		.filter(([, name]) => name !== "MIT")
		.map(([file, name]) => `${file} has the licence ${name}, expected MIT.`);
	const [, terms = ""] =
		/^MIT License\s+Copyright \(c\) \d{4}.*\s+(Permission[\s\S]+)/.exec(
			files.get("LICENSE") ?? "",
		) ?? [];
	const hash = createHash("sha256")
		.update(terms.replace(/\s+/g, " ").trim())
		.digest("hex");
	if (hash !== mitTerms)
		problems.push("LICENSE is missing or is not the text of the MIT licence.");
	return problems;
}

export function packages(files: Files): string[] {
	const problems: string[] = [];
	const manifest = json(files, "package.json");
	const lock = json(files, "package-lock.json");
	for (const kind of ["dependencies", "devDependencies"]) {
		const locked = lock.packages?.[""]?.[kind];
		for (const [name, version] of Object.entries<string>(manifest[kind] ?? {}))
			if (!exact.test(version))
				problems.push(
					`package.json asks for ${name} ${version}. Name one exact version.`,
				);
			else if (locked?.[name] !== version)
				problems.push(
					`package-lock.json has ${name} ${locked?.[name]}, package.json has ${version}. Run npm install.`,
				);
	}
	// npm lists here what it installed. Optional packages depend on the system.
	const installed = json(files, "node_modules/.package-lock.json").packages;
	const different = Object.entries<{ version: string; optional?: boolean }>(
		lock.packages ?? {},
	).filter(([path, { version, optional }]) => {
		const found = installed?.[path]?.version;
		return path && found !== version && (found || !optional);
	});
	if (different.length)
		problems.push(
			`${different.length} installed packages differ from package-lock.json, for example ${different[0][0]}. Run npm ci.`,
		);
	return problems;
}

export function nodeVersions(files: Files): string[] {
	const wanted = files.get(".nvmrc")?.trim();
	const { engines, devDependencies } = json(files, "package.json");
	const found = [
		["package.json, engines,", engines?.node],
		["package.json, @types/node,", devDependencies?.["@types/node"]],
	];
	for (const [file, text] of files)
		if (/\.ya?ml$/.test(file))
			// Each setup-node step up to the next step of the job.
			for (const [step] of text.matchAll(
				/uses: actions\/setup-node@.*\n(?: +(?![ -]).*\n?)*/g,
			)) {
				const version = /\bnode-version: *["']?([\w.*]+)/.exec(step)?.[1];
				if (version || !/\bnode-version-file: \S*\.nvmrc\b/.test(step))
					found.push([file, version]);
			}
		else if (/\.(md|txt)$/.test(file))
			for (const [, version] of text.matchAll(/\bNode(?:\.js)? (\d+)/g))
				found.push([file, version]);
	const problems = found
		.filter(([, version]) => version?.split(".")[0] !== wanted)
		.map(
			([place, version]) =>
				`${place} has Node ${version ?? "without a version"}, .nvmrc has ${wanted}.`,
		);
	return [...new Set(problems)];
}

export function actionPins(files: Files): string[] {
	const problems: string[] = [];
	for (const [file, text] of files) {
		if (!/\.ya?ml$/.test(file)) continue;
		for (const [i, line] of text.split("\n").entries()) {
			const [, action, comment] =
				/^[\s-]*uses: *["']?([^\s"']+)["']? *(.*)/.exec(line) ?? [];
			if (!action || action.startsWith("./")) continue;
			if (!/@[\da-f]{40}$/.test(action))
				problems.push(
					`${file}:${i + 1} uses ${action}. Pin it to a full commit SHA.`,
				);
			else if (!/^# (v\d[\w.-]*|stable)$/.test(comment))
				problems.push(
					`${file}:${i + 1} needs the version of the action as a comment, like "# v1.2.3".`,
				);
		}
	}
	return problems;
}

export function versionFiles(): Files {
	const list = (folder: string, pattern: RegExp) =>
		readdirSync(folder || ".")
			.filter((name) => pattern.test(name))
			.sort()
			.map((name) => folder + name);
	const files = [
		".nvmrc",
		"LICENSE",
		"package.json",
		"package-lock.json",
		"node_modules/.package-lock.json",
		"src-tauri/tauri.conf.json",
		"src-tauri/Cargo.toml",
		"src-tauri/Cargo.lock",
		"llm.txt",
		...list("", /\.md$/),
		...list("docs/", /\.md$/),
		...list(".github/workflows/", /\.ya?ml$/),
	];
	return new Map(
		files
			.filter((file) => existsSync(file))
			.map((file) => [file, readFileSync(file, "utf8")]),
	);
}

if (import.meta.main) {
	const files = versionFiles();
	const [, , option, tag] = process.argv;
	const problems =
		option === "--tag"
			? appVersions(files, tag)
			: [
					...appVersions(files),
					...licences(files),
					...packages(files),
					...nodeVersions(files),
					...actionPins(files),
				];
	report(problems, json(files, "package.json").version);
}
