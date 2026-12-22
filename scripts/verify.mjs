// Runs every check with one command and gives the same verdict everywhere:
//
//   npm run verify                     all steps
//   npm run verify -- --only=types     one step, or several with commas
//   npm run verify -- --list           what each step does and how to run it
//   npm run verify -- --staged         the fast steps on what git would commit
import { execFile, execFileSync } from "node:child_process";
import {
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, styleText } from "node:util";

// A step passes when its command succeeds and prints its proof. Without the
// proof, a wrong path that finds no files or tests would look like a success.
const lastLine = /(.+)\s*$/;
const steps = {
	versions: {
		purpose:
			"one app version, licence and Node, exact packages, pinned Actions",
		command: "scripts/checks/versions.ts",
		proof: lastLine,
	},
	lint: {
		purpose: "formatting and lint rules from biome.json",
		command:
			"node_modules/@biomejs/biome/bin/biome check --error-on-warnings --diagnostic-level=warn",
		proof: /Checked ([1-9]\d* files)/,
	},
	types: {
		purpose: "TypeScript in src and tests",
		command: "node_modules/typescript/bin/tsc --noEmit",
	},
	purity: {
		purpose: "no chance, clock or page in the simulation",
		command: "scripts/checks/purity.ts",
		proof: lastLine,
	},
	unused: {
		purpose: "no exports that nothing imports",
		command: "scripts/checks/unused.ts",
		proof: lastLine,
	},
	ids: {
		purpose: "every button that a window looks for exists once",
		command: "scripts/checks/ids.ts",
		proof: lastLine,
	},
	docs: {
		purpose: "links, keys and exercises in the guides",
		command: "scripts/checks/docs.ts",
		proof: lastLine,
	},
	german: {
		purpose: "a German version of every text, and none left over",
		command: "scripts/checks/german.ts",
		proof: lastLine,
	},
	build: {
		purpose: "same bytes twice, no network, all licences, size budget",
		command: "scripts/checks/build.ts",
		proof: lastLine,
		slow: true,
	},
	tests: {
		purpose: "unit tests, golden drives and work per tick",
		command: "--test --test-forbid-only --test-reporter=spec tests/*.test.ts",
		proof: /^ℹ (tests [1-9]\d*)$/m,
		noise: /^\s*✔.*\n/gm, // tests that passed
		slow: true,
	},
};

// The steps see these variables of your shell and nothing else.
const kept =
	/^(?:PATH|HOME|USERPROFILE|TMPDIR|TEMP|TMP|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT)$/i;
const env = {
	...Object.fromEntries(
		Object.entries(process.env).filter(([name]) => kept.test(name)),
	),
	TZ: "UTC",
	LANG: "en_US.UTF-8",
	LC_ALL: "en_US.UTF-8",
	NO_COLOR: "1",
};

function run(name, cwd) {
	const { command, proof, noise = "" } = steps[name];
	const start = performance.now();
	return new Promise((resolve) => {
		execFile(
			process.execPath,
			command.split(" "),
			{ cwd, env, maxBuffer: Number.POSITIVE_INFINITY },
			(error, stdout, stderr) => {
				const found = proof ? (proof.exec(stdout) ?? proof.exec(stderr)) : [];
				const passed = !error && !!found;
				let output = (stderr + stdout).replace(noise, "").trim();
				if (error && !output) output = error.message;
				if (!error && !passed)
					output += "\nThe command found nothing to check.";
				resolve({
					name,
					passed,
					output,
					note: (passed && found[1]) || "",
					seconds: (performance.now() - start) / 1000,
				});
			},
		);
	});
}

// Copies what git would commit to a temporary folder. Changes that are not
// staged stay out, and so does a file that somebody forgot to add.
function checkoutStaged() {
	const folder = mkdtempSync(join(tmpdir(), "rangierplatz-staged-"));
	const prefix = `--prefix=${folder.replaceAll("\\", "/")}/`;
	execFileSync("git", ["checkout-index", "--all", prefix]);
	symlinkSync(
		join(root, "node_modules"),
		join(folder, "node_modules"),
		"junction",
	);
	return folder;
}

function stop(message) {
	console.error(message);
	process.exit(2);
}

const root = fileURLToPath(new URL("..", import.meta.url));
process.chdir(root);

const wanted = readFileSync(".nvmrc", "utf8").trim();
if (process.versions.node.split(".")[0] !== wanted)
	stop(
		`The checks need Node ${wanted}, but this is Node ${process.versions.node}. Install Node ${wanted}, then run npm ci.`,
	);

let options;
try {
	options = parseArgs({
		options: {
			only: { type: "string", multiple: true, default: [] },
			list: { type: "boolean" },
			staged: { type: "boolean" },
		},
	}).values;
} catch (error) {
	stop(error.message);
}

const all = Object.keys(steps);
const only = options.only.flatMap((names) => names.split(","));
const unknown = only.filter((name) => !all.includes(name));
if (unknown.length)
	stop(`Unknown step "${unknown.join(", ")}". Choose from ${all.join(", ")}.`);
const chosen = all.filter((name) =>
	only.length ? only.includes(name) : !(options.staged && steps[name].slow),
);

if (options.list) {
	for (const name of all)
		console.log(
			`${name.padEnd(9)} ${steps[name].purpose}\n          node ${steps[name].command}`,
		);
	process.exit();
}

const start = performance.now();
const folder = options.staged ? checkoutStaged() : root;
const failed = [];
try {
	const running = chosen.map((name) => run(name, folder));
	for (const result of running) {
		const { name, passed, seconds, note, output } = await result;
		if (!passed) failed.push({ name, output });
		const sign = passed ? styleText("green", "✔") : styleText("red", "✖");
		console.log(
			`${sign} ${name.padEnd(9)} ${seconds.toFixed(1).padStart(5)} s  ${note}`.trimEnd(),
		);
	}
} finally {
	if (options.staged) {
		unlinkSync(join(folder, "node_modules"));
		rmSync(folder, { recursive: true, force: true });
	}
}
for (const { name, output } of failed)
	console.log(`\n${styleText("red", `✖ ${name}`)}\n${output}`);
const seconds = ((performance.now() - start) / 1000).toFixed(1);
console.log(
	`\n${chosen.length - failed.length} of ${chosen.length} steps passed in ${seconds} s.`,
);
if (failed.length)
	console.log(`Repeat one with npm run verify -- --only=${failed[0].name}`);
process.exitCode = failed.length ? 1 : 0;
