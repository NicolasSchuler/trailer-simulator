import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const sha256Pattern = /^[0-9a-f]{64}$/;

export function renderCask({ version, sha256 }) {
	if (!versionPattern.test(version))
		throw new Error(`Invalid version for Homebrew cask: ${version}`);
	if (!sha256Pattern.test(sha256))
		throw new Error(`Invalid SHA-256 digest for Homebrew cask: ${sha256}`);
	return `cask "rangierplatz" do
  version "${version}"
  sha256 "${sha256}"

  url "https://github.com/NicolasSchuler/trailer-simulator/releases/download/v#{version}/Rangierplatz-macOS-universal.dmg",
      verified: "github.com/NicolasSchuler/trailer-simulator/"
  name "Rangierplatz"
  desc "First-person trailer simulator for German Klasse BE learners"
  homepage "https://nicolasschuler.github.io/trailer-simulator/"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on macos: :monterey

  app "Rangierplatz.app"

  zap trash: [
    "~/Library/Caches/io.github.nicolasschuler.rangierplatz",
    "~/Library/Preferences/io.github.nicolasschuler.rangierplatz.plist",
    "~/Library/WebKit/io.github.nicolasschuler.rangierplatz",
  ]

  caveats <<~EOS
    Rangierplatz is ad-hoc signed rather than notarized with an Apple Developer ID.
    If macOS Gatekeeper blocks the first launch, right-click the app and choose Open,
    or allow it in System Settings -> Privacy & Security.
  EOS
end
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const arg = (name) => {
		const index = process.argv.indexOf(name);
		return index === -1 ? "" : (process.argv[index + 1] ?? "");
	};
	const cask = renderCask({
		version: arg("--version"),
		sha256: arg("--sha256").toLowerCase(),
	});
	const out = arg("--out");
	if (out) await writeFile(out, cask);
	else process.stdout.write(cask);
}
