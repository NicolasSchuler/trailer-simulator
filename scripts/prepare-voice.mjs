// Optional on-device cue bank. Generated audio is local, outside the source tree.
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cues } from "../src/local-cues.ts";

if (process.platform !== "darwin")
	throw new Error(
		"The optional local voice build uses macOS speech synthesis.",
	);
const temporary = await mkdtemp(join(tmpdir(), "rangierplatz-cues-"));
const bank = {};
try {
	for (const [id, line] of Object.entries(cues)) {
		const raw = join(temporary, `${id}.aiff`),
			dest = join(temporary, `${id}.m4a`);
		execFileSync("/usr/bin/say", [
			"-v",
			"Samantha",
			"-r",
			"184",
			"-o",
			raw,
			line,
		]);
		if ((await readFile(raw)).length < 6144)
			throw new Error(
				"Could not render a local cue. Check the installed Samantha voice and macOS speech permissions.",
			);
		execFileSync("/usr/bin/afconvert", [
			"-f",
			"m4af",
			"-d",
			"aac",
			"-b",
			"48000",
			raw,
			dest,
		]);
		bank[id] =
			`data:audio/mp4;base64,${(await readFile(dest)).toString("base64")}`;
	}
} finally {
	await rm(temporary, { recursive: true, force: true });
}
await mkdir("output/coach-voice", { recursive: true });
await writeFile("output/coach-voice/local.json", JSON.stringify(bank));
console.log(
	`Prepared ${Object.keys(bank).length} local voice cues. Rebuild the offline file to include them.`,
);
