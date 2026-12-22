import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("committed PWA, macOS and Tauri icon assets exist", () => {
	for (const file of [
		"assets/icons/icon-192.png",
		"assets/icons/icon-512.png",
		"assets/icons/icon-512-maskable.png",
		"assets/icons/apple-touch-icon.png",
		"assets/icons/AppIcon.icns",
	])
		assert.ok(existsSync(file), `Missing ${file}`);
	const tauri = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
	for (const icon of tauri.bundle.icon)
		assert.ok(existsSync(`src-tauri/${icon}`), `Missing src-tauri/${icon}`);
});

test("Homebrew cask renderer validates inputs and emits the universal DMG cask", () => {
	const sha = "a".repeat(64);
	const render = (version: string, sha256: string) =>
		execFileSync(
			process.execPath,
			["scripts/render-cask.mjs", "--version", version, "--sha256", sha256],
			{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
		);
	const cask = render("0.1.0", sha);
	assert.match(cask, /cask "rangierplatz" do/);
	assert.match(cask, /version "0\.1\.0"/);
	assert.match(cask, new RegExp(`sha256 "${sha}"`));
	assert.match(cask, /Rangierplatz-macOS-universal\.dmg/);
	assert.doesNotMatch(cask, /verified:/);
	assert.match(cask, /app "Rangierplatz\.app"/);
	assert.ok(
		cask.includes(
			"  livecheck do\n    url :url\n    strategy :github_latest\n  end",
		),
	);
	assert.match(cask, /depends_on macos: :monterey/);
	assert.ok(
		cask.includes(
			'  zap trash: [\n    "~/Library/Caches/io.github.nicolasschuler.rangierplatz",\n    "~/Library/Preferences/io.github.nicolasschuler.rangierplatz.plist",\n    "~/Library/WebKit/io.github.nicolasschuler.rangierplatz",\n  ]',
		),
	);
	assert.ok(cask.indexOf("zap trash:") < cask.indexOf("caveats <<~EOS"));
	assert.throws(() => render("bad", sha));
	assert.throws(() => render("0.1.0", "short"));
});

test("PWA and desktop builds produce clean, self-contained outputs without local audio", async () => {
	const work = mkdtempSync(join(tmpdir(), "rangierplatz-pkg-test-"));
	const pagesDir = join(work, "pages");
	const desktopDir = join(work, "desktop");
	try {
		execFileSync(
			process.execPath,
			["scripts/build.mjs", "--pages", "--out", pagesDir],
			{ stdio: "pipe" },
		);
		execFileSync(
			process.execPath,
			["scripts/build.mjs", "--desktop", "--out", desktopDir],
			{ stdio: "pipe" },
		);

		const pagesHtml = readFileSync(join(pagesDir, "index.html"), "utf8");
		assert.ok(pagesHtml.includes('href="./manifest.webmanifest"'));
		assert.ok(pagesHtml.includes('href="./icons/apple-touch-icon.png"'));
		assert.ok(pagesHtml.includes("./sw.js"));
		assert.ok(!pagesHtml.includes("./assets/"));
		assert.ok(!/data:audio\/[^,]+;base64,[A-Za-z0-9+/]{20}/.test(pagesHtml));

		const manifest = JSON.parse(
			readFileSync(join(pagesDir, "manifest.webmanifest"), "utf8"),
		);
		assert.equal(manifest.name, "Rangierplatz");
		assert.equal(manifest.display, "standalone");
		for (const icon of manifest.icons)
			assert.ok(
				existsSync(join(pagesDir, icon.src.replace(/^\.\//, ""))),
				`Missing manifest icon ${icon.src}`,
			);

		const sw = readFileSync(join(pagesDir, "sw.js"), "utf8");
		assert.match(sw, /const CACHE = "rangierplatz-[0-9a-f]{12}"/);
		assert.ok(sw.includes('cache: "reload"'));
		assert.ok(sw.includes("caches.open(CACHE)"));
		assert.ok(sw.includes("const isApp ="));

		// Verify the generated service worker only caches ./index.html for app navigations.
		const handlers = new Map<string, (event: unknown) => void>();
		const stored: string[] = [];
		const fakeCache = {
			put: async (key: string) => {
				stored.push(key);
			},
			match: async () => undefined,
		};
		const fn = new Function("self", "caches", "fetch", "Request", "URL", sw);
		const origin = "https://example.test";
		const scope = `${origin}/trailer-simulator/`;
		fn(
			{
				location: { href: `${scope}sw.js`, origin },
				addEventListener: (name: string, handler: (e: unknown) => void) =>
					handlers.set(name, handler),
				skipWaiting: () => {},
				clients: { claim: () => {} },
			},
			{
				open: async () => fakeCache,
				keys: async () => [],
				delete: async () => true,
			},
			async () => ({ status: 200, type: "basic", clone: () => ({}) }),
			Request,
			URL,
		);
		const fetchHandler = handlers.get("fetch");
		assert.ok(fetchHandler);
		const runNav = async (url: string) => {
			let pending: Promise<unknown> = Promise.resolve();
			let waited: Promise<unknown> = Promise.resolve();
			fetchHandler({
				request: { method: "GET", mode: "navigate", url },
				respondWith: (p: Promise<unknown>) => {
					pending = p;
				},
				waitUntil: (p: Promise<unknown>) => {
					waited = p;
				},
			});
			await pending;
			await waited;
		};
		await runNav(`${scope}icons/icon-512.png`);
		assert.deepEqual(stored, []);
		await runNav(scope);
		assert.deepEqual(stored, ["./index.html"]);
		await runNav(`${scope}index.html`);
		assert.deepEqual(stored, ["./index.html", "./index.html"]);

		const desktopHtml = readFileSync(join(desktopDir, "index.html"), "utf8");
		assert.ok(!desktopHtml.includes("manifest.webmanifest"));
		assert.ok(!desktopHtml.includes("serviceWorker"));
		assert.ok(!desktopHtml.includes("./assets/"));
		assert.ok(!/data:audio\/[^,]+;base64,[A-Za-z0-9+/]{20}/.test(desktopHtml));
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
});
