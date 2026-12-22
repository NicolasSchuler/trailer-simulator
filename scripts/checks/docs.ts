// Keeps the guides in step with the project. Every relative link, anchor and
// image leads somewhere, every key is explained and every exercise described.
// Links to the web are left alone, because the answer depends on the network.
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { type ActionSpec, actions, keyLabel } from "../../src/actions.ts";
import { courses } from "../../src/course.ts";
import { report } from "./report.ts";

const generated =
	/^(?:node_modules|dist|output|target|gen|\.(?!github$|githooks$).*)$/;

// Links are looked up in this list and not on the disk, because macOS and
// Windows would accept a wrong capital letter that fails on GitHub.
export function projectFiles(folder = "."): string[] {
	return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		const path = posix.join(folder, entry.name);
		if (!entry.isDirectory()) return [path];
		return generated.test(entry.name) ? [] : [path, ...projectFiles(path)];
	});
}

// Keeps the line breaks, so that line numbers still fit.
const withoutBlocks = (text: string) =>
	text.replace(/^ *(```|~~~)[\s\S]*?^ *\1/gm, (found) =>
		found.replace(/[^\n]/g, ""),
	);

// The anchors that GitHub creates: "Driver’s view" becomes "drivers-view", and
// a second heading with the same words "drivers-view-1".
export function anchors(guide: string): Set<string> {
	const found = new Set<string>();
	const text = withoutBlocks(guide);
	for (const [, heading] of text.matchAll(/^#{1,6} +(.+?)(?: +#+)?$/gm)) {
		const slug = heading
			.replace(/<[^>]+>|\]\([^)]*\)/g, "") // tags and link targets
			.trim()
			.toLowerCase()
			.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
			.replaceAll(" ", "-");
		let anchor = slug;
		for (let i = 1; found.has(anchor); i++) anchor = `${slug}-${i}`;
		found.add(anchor);
	}
	for (const [, id] of text.matchAll(/<\w[^>]* (?:id|name)="([^"]+)"/g))
		found.add(id);
	return found;
}

const links = [
	/\]\(<?([^\s)>]+)>?(?: +"[^"]*")?\)/g, // [text](target "title")
	/^ {0,3}\[[^\]]+\]: *<?([^\s>]+)/gm, // [name]: target
	/<\w[^>]* (?:href|src)="([^"]+)"/g,
];

export function brokenLinks(guides: Map<string, string>, files: string[]) {
	const known = new Set(files);
	const problems: string[] = [];
	for (const [guide, source] of guides) {
		const text = withoutBlocks(source).replace(/(`+).+?\1/g, "");
		for (const pattern of links)
			for (const { 1: target, index } of text.matchAll(pattern)) {
				if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) continue;
				const [path, anchor] = decodeURI(target).split("#");
				const folder = path.startsWith("/") ? "." : posix.dirname(guide);
				const file = path ? posix.join(folder, path).replace(/\/$/, "") : guide;
				const line = text.slice(0, index).split("\n").length;
				const linked = guides.get(file);
				if (file !== "." && !known.has(file))
					problems.push(`${guide}:${line} links to ${file}, which is missing.`);
				else if (anchor && linked && !anchors(linked).has(anchor))
					problems.push(
						`${guide}:${line} links to #${anchor}, but ${file} has no such heading.`,
					);
			}
	}
	return problems;
}

export const unexplainedKeys = (
	controls: string,
	actions: Record<string, ActionSpec>,
) =>
	Object.values(actions).flatMap(({ keys, label }) =>
		[...new Set(keys.map((key) => `<kbd>${keyLabel(key)}</kbd>`))]
			.filter((key) => !controls.includes(key))
			.map((key) => `docs/controls.md does not mention ${key} (${label}).`),
	);

export const undescribedCourses = (
	exercises: string,
	courses: Record<string, { title: string }>,
) =>
	Object.values(courses)
		.filter(({ title }) => !exercises.includes(title))
		.map(({ title }) => `docs/exercises.md does not describe "${title}".`);

if (import.meta.main) {
	const files = projectFiles();
	const guides = new Map(
		files
			.filter((file) => file.endsWith(".md") || file === "llm.txt")
			.sort()
			.map((file) => [file, readFileSync(file, "utf8")]),
	);
	report(
		[
			...brokenLinks(guides, files),
			...unexplainedKeys(guides.get("docs/controls.md") ?? "", actions),
			...undescribedCourses(guides.get("docs/exercises.md") ?? "", courses),
		],
		`${guides.size} guides, ${Object.keys(actions).length} actions, ${Object.keys(courses).length} exercises`,
	);
}
