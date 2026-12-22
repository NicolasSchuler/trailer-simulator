// The simulator is one file that works offline. This check builds it twice, in
// two different environments, and expects the same bytes. Nothing in the file
// may come from the network, the licences of its parts have to be included, and
// it has to stay within its size budget.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { report } from "./report.ts";

const sizeBudget = 1_900_000; // bytes

const environments = [
	{ TZ: "UTC", LC_ALL: "en_US.UTF-8", NODE_ENV: "production" },
	{ TZ: "Asia/Kathmandu", LC_ALL: "tr_TR.UTF-8", NODE_ENV: "development" },
];

type Output = Map<string, Buffer>;

function build(variant: string, folder: string, env: object) {
	const { status } = spawnSync(
		process.execPath,
		["scripts/build.mjs", `--${variant}`, "--out", folder],
		{
			env: { ...process.env, ...env },
			stdio: ["ignore", "ignore", "inherit"], // shows the reason of a failure
		},
	);
	if (status !== 0) return;
	const files: Output = new Map();
	for (const entry of readdirSync(folder, {
		recursive: true,
		withFileTypes: true,
	})) {
		const path = join(entry.parentPath, entry.name);
		if (entry.isFile()) files.set(relative(folder, path), readFileSync(path));
	}
	return files;
}

export function differences(first: Output, second: Output): string[] {
	const names = [...new Set([...first.keys(), ...second.keys()])].sort();
	return names.flatMap((name) => {
		const a = first.get(name);
		const b = second.get(name);
		if (!a || !b) return [`Only one of two builds contains ${name}.`];
		if (a.equals(b)) return [];
		let at = 0;
		while (a[at] === b[at]) at++;
		const excerpt = (bytes: Buffer) =>
			JSON.stringify(bytes.toString("utf8", Math.max(0, at - 30), at + 50));
		return [
			`Two builds of ${name} differ from byte ${at}:\n    ${excerpt(a)}\n    ${excerpt(b)}`,
		];
	});
}

const licences = /<template id="licences">([\s\S]*?)<\/template>/;

// The licence notices in the file, as plain text.
export const notices = (html: string) =>
	(licences.exec(html)?.[1] ?? "")
		.replaceAll("&lt;", "<")
		.replaceAll("&gt;", ">")
		.replaceAll("&amp;", "&");

// Addresses that the file could load. The names of XML formats look the same,
// but are never opened. The licences are text and name some websites.
export function addresses(html: string): string[] {
	const app = html.replace(licences, "");
	const found = app.match(
		/\b(?:https?|wss?):\/\/[^\s"'`<>\\)]+|(?<=["'`(=])\/\/[\w-]+\.[^\s"'`<>\\)]+/g,
	);
	return [...new Set(found)].filter(
		(address) => !address.startsWith("http://www.w3.org/"),
	);
}

if (import.meta.main) {
	const work = mkdtempSync(join(tmpdir(), "rangierplatz-build-"));
	const problems: string[] = [];
	const { dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
	const packages = Object.keys(dependencies).map(
		(name) => `node_modules/${name}`,
	);
	let largest = 0;
	try {
		for (const variant of ["desktop", "pages"]) {
			const [one, other] = environments;
			const first = build(variant, join(work, `${variant}-1`), one);
			const second = first && build(variant, join(work, `${variant}-2`), other);
			if (!second) {
				problems.push(`The ${variant} build failed.`);
				break;
			}
			problems.push(...differences(first, second));
			const html = String(first.get("index.html"));
			largest = Math.max(largest, Buffer.byteLength(html));
			for (const address of addresses(html))
				problems.push(
					`The ${variant} build contains ${address}. The simulator has to work offline.`,
				);
			for (const folder of [".", ...packages]) {
				const notice = readFileSync(join(folder, "LICENSE"), "utf8").trim();
				if (!notice || !notices(html).includes(notice))
					problems.push(
						`The ${variant} build lacks the text of ${folder}/LICENSE. Add it in scripts/build.mjs.`,
					);
			}
			if (html.includes(process.cwd()))
				problems.push(
					`The ${variant} build contains the path of this folder, so it differs on other computers.`,
				);
		}
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
	if (largest > sizeBudget)
		problems.push(
			`The offline file has ${largest} bytes, the budget is ${sizeBudget}. Save some, or raise sizeBudget in scripts/checks/build.ts.`,
		);
	const megabytes = (bytes: number) => (bytes / 1e6).toFixed(2);
	report(problems, `${megabytes(largest)} of ${megabytes(sizeBudget)} MB`);
}
