import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "vite";

// Both variants work at any path. Only personal builds can use local voice data.
const pages = process.argv.includes("--pages");
const result = await build({
	mode: pages ? "pages" : "production",
	plugins: pages
		? [
				{
					name: "omit-local-voice",
					load(id) {
						if (id.endsWith("/output/coach-voice/local.json")) return "{}";
					},
				},
			]
		: [],
	base: "./",
	build: {
		write: false,
		assetsInlineLimit: 1000000,
		modulePreload: false,
		cssCodeSplit: false,
	},
});
const { output } = Array.isArray(result) ? result[0] : result;
const page = output.find((item) => item.fileName === "index.html");
const modules = output.filter((item) => item.type === "chunk");
const css = output.find((item) => item.fileName.endsWith(".css"));
if (!page || !css || modules.length !== 1 || output.length !== 3)
	throw new Error(
		"Expected one script and one stylesheet. Check the build for external assets.",
	);
const notices = await Promise.all(
	["three", "@fontsource-variable/inter"].map((p) =>
		readFile(`node_modules/${p}/LICENSE`, "utf8"),
	),
);
const escapeHtml = (text) =>
	text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const html = String(page.source)
	.replace(
		/<link[^>]+href="[^"]+\.css"[^>]*>/,
		() => `<style>${css.source}</style>`,
	)
	.replace(
		"</body>",
		() =>
			`<template id="licences">${escapeHtml(notices.join("\n\n"))}</template></body>`,
	)
	.replace(
		/<script[^>]+src="[^"]+\.js"[^>]*><\/script>/,
		() =>
			'<script type="module">' +
			modules[0].code.replace(/<\/script/gi, "<\\/script") +
			"</script>",
	);
if (
	!html.includes('<script type="module">') ||
	!html.includes("<style>") ||
	html.includes("./assets/")
)
	throw new Error("Failed to inline all assets");
if (pages && /data:audio\/[^,]+;base64,[A-Za-z0-9+/]{20}/.test(html))
	throw new Error(
		"Public build contains embedded audio. Check local voice settings.",
	);
const folder = pages ? "dist/pages" : "dist";
const target = pages ? "dist/pages/index.html" : "dist/Rangierplatz.html";
await mkdir(folder, { recursive: true });
await writeFile(target, html);
console.log(`Simulator written to ${target}`);
