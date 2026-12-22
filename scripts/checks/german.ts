// Every text of the app has a German version in src/german. This check reads
// the modules and index.html the way src/language.ts looks texts up. It finds
// texts without an entry, words in markup that nobody translates, entries that
// nothing uses, and entries that have lost a value or the name of a control.
import { readFileSync } from "node:fs";
import { parseAst } from "vite";
import { type Entries, isName } from "../../src/language.ts";
import { report } from "./report.ts";
import { sources } from "./source.ts";

// Texts that are the same in every language, with the reason.
const unchanged: Record<string, string> = {
	Rangierplatz: "The name of the app.",
	English: "Every language has its own name for itself.",
	Deutsch: "Every language has its own name for itself.",
	Escape: "The code of a key.",
	Period: "The code of a key.",
	Comma: "The code of a key.",
	"Opening ahead": "Tells the instructor what has been said already.",
	"Change steering": "Tells the instructor what has been said already.",
};
const products =
	/^(?:Asetek|Cammus|Fanatec|Hori|Lite Star|Logitech|Moza|Simagic|Simucube|Thrustmaster|Turtle Beach) /;
// These modules draw the world. The words in them name things for whoever
// inspects the scene, or stand on German road signs.
const scenery =
	/\/(?:finishes|foliage|glow|illumination|materials|panes|road-scene|road-signs|scenery|sky)\.ts$/;

// Functions that translate what they are given, and which of their arguments.
// A name that has another meaning elsewhere stands behind its module.
const translating = new Map<string, readonly number[]>([
	["t", [0]],
	["shown", [0]],
	["texts", [0]],
	["label", [1]],
	["say", [0, 2]],
	["popup", [0]],
	["select", [1, 2]],
	["radios", [1, 2]],
	["check", [2, 3]],
	["onward", [2, 3]],
	["tabList", [0, 1]],
	["teaching together", [0]],
	["lesson-diagram caption", [0]],
	["lesson-diagram label", [0]],
	["lesson-diagram write", [0]],
	["lesson-diagram chips", [0]],
	["replay tool", [2]],
	["replay reading", [1]],
	["replay-comparison row", [1]],
	["results-window button", [1]],
	["results-window main", [1]],
	["drive-hud step", [1]],
	["pause-window choice", [2]],
	["garage-form sliders", [0]],
]);
// Their tables hold names of pictures and choices between the texts.
const mixed = /^(?:texts|together|select|radios)$/;

// A text is either translated right there, or it is a bare value that a
// function above or a German entry picks up later. Exposed text goes to the
// page as it is, and that is always a mistake.
interface Text {
	key: string;
	line: number;
	use: "translated" | "bare" | "exposed";
}

// ---------------------------------------------------- What counts as a text ---

const units = /^(?:km\/h|km|m|cm|kg|min|px)$/;
// Anything with two letters next to each other, except units and colours.
export const isText = (text: string) =>
	!/^#[\da-f]+$/.test(text) &&
	(text.replace(/\{[^}]*\}|&\w+;/g, " ").match(/[\p{L}/]+/gu) ?? []).some(
		(word) => word.length > 1 && !units.test(word),
	);
const shader = /#include <|\bvec\d\b|\bgl_\w|\buniform \w/;
// Two words, or one that begins with a capital letter: "Pull forward", "Stop".
const isReadable = (text: string) =>
	!text.startsWith("(") &&
	(/(?:^|[ (-])[A-Za-z][a-zß]+[,.:;?!]? +[A-Za-z(\d]/.test(text) ||
		/\} [a-z]{2,} \{/.test(text) ||
		/^[A-Z][a-z]+[.:?!]?$/.test(text));

// Visible words in markup: between the tags, and in the attributes that people
// see or hear.
const attributes = /\b(?:title|aria-label|aria-valuetext)="([^"]*)"/g;
export function wordsIn(markup: string): string[] {
	const title = /<title>([^<]*)</.exec(markup)?.[1] ?? "";
	const body = markup.replace(/<(svg|script|head)\b[\s\S]*?<\/\1>/g, "");
	const said = [...body.matchAll(attributes)].map((match) => match[1]);
	return [title, ...said, ...body.split(/<[^>]*>?/)]
		.map((text) => text.replace(/\s+/g, " ").trim())
		.filter(isText);
}

// ------------------------------------------------------- Texts of a module ---

// The parts of the syntax tree that matter here.
interface Node {
	type: string;
	start: number;
	[field: string]: unknown;
}
const isNode = (value: unknown): value is Node =>
	!!value && typeof value === "object" && "type" in value;
const nodes = (value: unknown) =>
	(Array.isArray(value) ? value : [value]).filter(isNode);
const nameOf = (node: unknown): string => {
	const { name, property, value } = (node ?? {}) as Node;
	return String(name ?? value ?? (property ? nameOf(property) : ""));
};
// The key of a template: "The turn begins in {0}.".
const keyOf = (template: Node) =>
	nodes(template.quasis)
		.map(({ value }) => (value as { cooked: string }).cooked)
		.reduce((text, part, i) => `${text}{${i - 1}}${part}`);

const spoken = /^(?:title|aria-label|aria-valuetext)$/;
// Comparisons and lookups mention texts without showing them.
const comparing =
	/^(?:startsWith|endsWith|includes|indexOf|has|get|delete|replace|replaceAll|split|querySelector|querySelectorAll|closest|matches|getContext|toggle|contains)$/;

export function textsOf(source: string, module = ""): Text[] {
	const found: Text[] = [];
	const add = (key: string, node: Node, use: Text["use"]) => {
		const line = source.slice(0, node.start).split("\n").length;
		found.push({ key, line, use });
	};
	const show = (key: string, node: Node, use: Text["use"]) => {
		if (isText(key)) add(key, node, use);
	};
	const plain = (text: string, node: Node) => {
		if (shader.test(text)) return;
		if (/<\/?[a-z]/.test(text))
			for (const words of wordsIn(text)) show(words, node, "exposed");
		else if (isReadable(text)) show(text, node, "bare");
	};

	// The texts that an expression can have as its value. Everything else in it
	// is ordinary code.
	function values(node: Node, use: Text["use"], names = false) {
		const each = (...inner: unknown[]) => {
			for (const node of nodes(inner.flat())) values(node, use, names);
		};
		if (node.type === "Literal") {
			// Whole tables stay as they are in English, with any note in them.
			if (typeof node.value === "string" && !(names && isName(node.value)))
				show(
					node.value,
					node,
					names && note.test(node.value) ? "exposed" : use,
				);
		} else if (node.type === "ConditionalExpression") {
			walk(node.test);
			each(node.consequent, node.alternate);
		} else if (node.type === "LogicalExpression") each(node.left, node.right);
		else if (/^TS(?:As|Satisfies)Expression$/.test(node.type))
			each(node.expression);
		else if (node.type === "ArrayExpression") each(node.elements);
		else if (node.type === "ObjectExpression")
			each(nodes(node.properties).map((p) => p.value ?? p.argument));
		else if (node.type === "TemplateLiteral" && use === "exposed") {
			show(keyOf(node), node, use);
			walk(node.expressions);
		} else walk(node);
	}
	function call(node: Node) {
		const name = nameOf(node.callee);
		const given = nodes(node.arguments);
		if (nameOf(node.callee) !== (node.callee as Node).name) walk(node.callee);
		if (name === "counted") {
			const [one, many = `${one}s`] = given.slice(1).map(nameOf);
			for (const key of [`no ${many}`, `1 ${one}`, `{0} ${many}`])
				add(key, node, "translated");
			walk(given[0]);
		} else if (comparing.test(name))
			walk(given.filter(({ type }) => type !== "Literal"));
		else {
			const places =
				translating.get(`${module} ${name}`) ?? translating.get(name) ?? [];
			// attribute(id, "aria-label", words)
			const heard = given.findIndex(({ value }) => spoken.test(String(value)));
			given.forEach((argument, i) => {
				if (places.includes(i))
					values(argument, "translated", mixed.test(name));
				else if (heard >= 0 && i === heard + 1) values(argument, "exposed");
				else walk(argument);
			});
		}
	}
	function walk(...inner: unknown[]) {
		for (const node of nodes(inner.flat())) visit(node);
	}
	function visit(node: Node) {
		const { type } = node;
		if (type === "Literal") {
			if (typeof node.value === "string") plain(node.value, node);
		} else if (type === "TemplateLiteral") {
			plain(keyOf(node), node);
			walk(node.expressions);
		} else if (type === "TaggedTemplateExpression") {
			const quasi = node.quasi as Node;
			if (nameOf(node.tag) === "t") add(keyOf(quasi), node, "translated");
			walk(quasi.expressions);
		} else if (type === "CallExpression") call(node);
		else if (type === "NewExpression" && /Error$/.test(nameOf(node.callee))) {
			// Errors are for whoever repairs the program, unless they are translated.
			const [text] = nodes(node.arguments);
			if (text?.type === "CallExpression") walk(text);
		} else if (type === "BinaryExpression" && node.operator !== "+") {
			for (const side of nodes([node.left, node.right]))
				if (side.type !== "Literal") visit(side);
		} else if (type === "AssignmentExpression") {
			const name = nameOf(node.left);
			if (/^(?:textContent|innerText|ariaLabel)$/.test(name))
				values(node.right as Node, "exposed");
			// Things in the scene have names as well, for whoever inspects it.
			else if (!/^(?:name|font)$/.test(name)) walk(node.right);
		} else if (type === "SwitchCase") walk(node.consequent);
		else if (type === "MemberExpression") {
			walk(node.object);
			if (node.computed && (node.property as Node).type !== "Literal")
				walk(node.property);
		} else if (
			/^(?:Property|PropertyDefinition|MethodDefinition)$/.test(type)
		) {
			if (node.computed) walk(node.key);
			walk(node.value);
		} else if (/^TS(?:As|Satisfies|NonNull)Expression$/.test(type))
			walk(node.expression);
		else if (!/^(?:TS|Import|ExportAll)/.test(type))
			for (const inner of Object.values(node)) walk(inner);
	}
	walk(parseAst(source, { lang: "ts" }) as unknown as Node);
	return found;
}

// Every string in the source, for names such as "kerb" that are translated
// far away from where they stand.
export function stringsOf(source: string): string[] {
	const read = (value: unknown): string[] => {
		if (!value || typeof value !== "object") return [];
		if (isNode(value) && value.type === "Literal")
			return typeof value.value === "string" ? [value.value] : [];
		return Object.values(value).flatMap(read);
	};
	return read(parseAst(source, { lang: "ts" }));
}

// ------------------------------------------------------------- The entries ---

const gaps = /\{(\d)(?::([^{}]*))?\}/g;
// The English values that an entry has German forms for.
const chosen = (entry: string) =>
	[...entry.matchAll(gaps)].flatMap(([, , forms]) =>
		forms ? forms.split("|").map((form) => form.split("=")[0]) : [],
	);
// "Car at the {0}" stands for every text that begins like this.
const pattern = (key: string) =>
	new RegExp(
		`^${key
			.split(gaps)
			.filter((_, i) => i % 3 === 0)
			.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
			.join("(.+)")}$`,
	);
const marks: Record<string, RegExp> = {
	values: /(?<=\{)\d/g,
	controls: /\{[a-z][^{}]*(?:\{\d\}\})?/g,
	tags: /<[^>]+>/g,
	"spaces at the ends": /^ | $/g,
};
const note = / \[[^\]]*\]$/;
const style: [RegExp, string][] = [
	[/!/, "calls out"],
	[/\bbitte\b/i, "says bitte"],
	[/["”]|“[^„]*“/, "has English quotation marks"],
	[/\d\.\d/, "has a decimal point"],
];

export function germanProblems(
	texts: (Text & { file: string })[],
	strings: Set<string>,
	entries: Entries,
) {
	const problems: string[] = [];
	const all = Object.entries(entries);
	const forms = new Set(all.flatMap(([, german]) => chosen(german)));
	const ready = [...Object.keys(entries), ...forms];
	const templates = [
		...new Set(texts.filter(({ use }) => use === "bare").map(({ key }) => key)),
	].filter((key) => key.includes("{0}"));
	const isKnown = ({ key, use }: Text) => {
		if (Object.hasOwn(entries, key) || Object.hasOwn(unchanged, key))
			return use !== "exposed";
		if (use !== "bare") return false;
		return (
			forms.has(key) ||
			products.test(key) ||
			(key.includes("{0}")
				? ready.some((text) => pattern(key).test(text))
				: templates.some((part) =>
						Object.hasOwn(entries, part.replace("{0}", key)),
					))
		);
	};
	for (const text of texts)
		if (!isKnown(text))
			problems.push(
				`${text.file}:${text.line} ${text.use === "exposed" ? "Nobody translates" : "No German for"} “${text.key}”.`,
			);

	const keys = new Set(texts.map(({ key }) => key));
	const german = new Set(Object.values(entries));
	for (const [key, entry] of all) {
		const blame = (what: string) =>
			problems.push(`src/german “${key}” ${what}.`);
		if (
			!keys.has(key) &&
			!strings.has(key) &&
			!templates.some((part) => pattern(part).test(key))
		)
			blame("is used nowhere");
		for (const [name, mark] of Object.entries(marks)) {
			const [here, there] = [key, entry].map((text) =>
				[...new Set(text.replace(note, "").match(mark))].sort().join(" "),
			);
			if (here !== there) blame(`has other ${name}`);
		}
		for (const form of chosen(entry))
			if (!strings.has(form) && !german.has(form) && !/^\d$/.test(form))
				if (!templates.some((part) => pattern(part).test(form)))
					blame(`has a form for the unknown value “${form}”`);
		const visible = entry.replace(gaps, (_, _i, forms = "") => forms);
		for (const [mark, what] of style) if (mark.test(visible)) blame(what);
		// Many texts are looked up when they are made and again at the page.
		if (Object.hasOwn(entries, entry) && entries[entry] !== entry)
			blame(`would then become “${entries[entry]}”`);
	}
	return {
		problems,
		summary: `${texts.length} texts, ${all.length} German entries`,
	};
}

if (import.meta.main) {
	const modules = [...sources(["src"], /^src\/[^/]+\.ts$/)].filter(
		([file]) => !scenery.test(file),
	);
	const texts = modules.flatMap(([file, source]) =>
		textsOf(source, file.slice(4, -3)).map((text) => ({ file, ...text })),
	);
	for (const key of wordsIn(readFileSync("index.html", "utf8")))
		texts.push({ key, file: "index.html", line: 0, use: "translated" });
	const strings = new Set(modules.flatMap(([, source]) => stringsOf(source)));

	// Two tables must not disagree about the same text.
	const entries: Record<string, string> = {};
	const twice: string[] = [];
	for (const file of sources(["src/german"], /\/(?!index)[\w-]+\.ts$/).keys())
		for (const table of Object.values<Entries>(await import(`../../${file}`)))
			for (const [key, german] of Object.entries(table)) {
				if (Object.hasOwn(entries, key))
					twice.push(`${file} “${key}” is double.`);
				entries[key] = german;
			}
	const { problems, summary } = germanProblems(texts, strings, entries);
	report([...twice, ...problems], summary);
}
