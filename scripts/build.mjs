import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "vite";

// All variants work at any path. Only personal builds can use local voice data.
const pages = process.argv.includes("--pages");
const desktop = process.argv.includes("--desktop");
if (pages && desktop)
	throw new Error("Choose either --pages or --desktop, not both.");
const outIndex = process.argv.indexOf("--out");
const outDir = outIndex === -1 ? undefined : process.argv[outIndex + 1];
if (outIndex !== -1 && !outDir) throw new Error("Missing value for --out.");

const publicBuild = pages || desktop;
const mode = pages ? "pages" : desktop ? "desktop" : "production";

const result = await build({
	// The files in this project decide alone. Settings elsewhere have no effect.
	configFile: false,
	envDir: false,
	mode,
	plugins: publicBuild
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
	[
		"LICENSE",
		"node_modules/three/LICENSE",
		"node_modules/@fontsource-variable/inter/LICENSE",
	].map((path) => readFile(path, "utf8")),
);
const escapeHtml = (text) =>
	text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

let html = String(page.source);
if (pages) {
	const pwaHead =
		'  <link rel="manifest" href="./manifest.webmanifest">\n' +
		'  <link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">\n' +
		"</head>";
	html = html.replace("</head>", () => pwaHead);
}

html = html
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
if (publicBuild && /data:audio\/[^,]+;base64,[A-Za-z0-9+/]{20}/.test(html))
	throw new Error(
		"Public build contains embedded audio. Check local voice settings.",
	);

const folder =
	outDir ?? (pages ? "dist/pages" : desktop ? "dist/desktop" : "dist");
const target = join(
	folder,
	pages || desktop ? "index.html" : "Rangierplatz.html",
);
await mkdir(folder, { recursive: true });
await writeFile(target, html);

if (pages) {
	const icons = [
		"icon-192.png",
		"icon-512.png",
		"icon-512-maskable.png",
		"apple-touch-icon.png",
	];
	const iconsDir = join(folder, "icons");
	await mkdir(iconsDir, { recursive: true });
	await Promise.all(
		icons.map((name) => copyFile(`assets/icons/${name}`, join(iconsDir, name))),
	);

	const manifest = {
		name: "Rangierplatz",
		short_name: "Rangierplatz",
		description:
			"Learn to drive with a trailer from the driver's seat. Reverse round corners with your mirrors, understand why it works, then take the rig out on a country road and the motorway.",
		start_url: "./",
		scope: "./",
		display: "standalone",
		background_color: "#111519",
		theme_color: "#111519",
		icons: [
			{
				src: "./icons/icon-192.png",
				sizes: "192x192",
				type: "image/png",
				purpose: "any",
			},
			{
				src: "./icons/icon-512.png",
				sizes: "512x512",
				type: "image/png",
				purpose: "any",
			},
			{
				src: "./icons/icon-512-maskable.png",
				sizes: "512x512",
				type: "image/png",
				purpose: "maskable",
			},
		],
	};
	const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
	await writeFile(join(folder, "manifest.webmanifest"), manifestJson);

	const digest = createHash("sha256").update(html).update(manifestJson);
	for (const name of icons)
		digest.update(await readFile(`assets/icons/${name}`));
	const hash = digest.digest("hex").slice(0, 12);

	const assets = [
		"./",
		"./index.html",
		"./manifest.webmanifest",
		...icons.map((name) => `./icons/${name}`),
	];
	const sw = `const CACHE = "rangierplatz-${hash}";
const ASSETS = ${JSON.stringify(assets)};
const BASE = new URL("./", self.location.href).pathname;

function store(request, response) {
	if (response.status !== 200 || response.type !== "basic") return;
	const copy = response.clone();
	return caches
		.open(CACHE)
		.then((cache) => cache.put(request, copy))
		.catch(() => {});
}

self.addEventListener("install", (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) =>
				cache.addAll(
					ASSETS.map((asset) => new Request(asset, { cache: "reload" })),
				),
			)
			.then(() => self.skipWaiting()),
	);
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys
						.filter((key) => key.startsWith("rangierplatz-") && key !== CACHE)
						.map((key) => caches.delete(key)),
				),
			)
			.then(() => self.clients.claim()),
	);
});

self.addEventListener("fetch", (event) => {
	const { request } = event;
	if (request.method !== "GET") return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE))
		return;
	if (request.mode === "navigate") {
		const isApp = url.pathname === BASE || url.pathname === \`\${BASE}index.html\`;
		event.respondWith(
			fetch(request)
				.then((response) => {
					if (isApp) {
						const write = store("./index.html", response);
						if (write) event.waitUntil(write);
					}
					return response;
				})
				.catch(() =>
					caches
						.open(CACHE)
						.then((cache) =>
							cache
								.match("./index.html")
								.then((cached) => cached || cache.match("./")),
						),
				),
		);
		return;
	}
	event.respondWith(
		caches.open(CACHE).then((cache) =>
			cache.match(request).then((cached) => {
				if (cached) return cached;
				return fetch(request).then((response) => {
					const write = store(request, response);
					if (write) event.waitUntil(write);
					return response;
				});
			}),
		),
	);
});
`;
	await writeFile(join(folder, "sw.js"), sw);
}

console.log(`Simulator written to ${target}`);
