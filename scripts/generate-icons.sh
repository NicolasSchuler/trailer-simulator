#!/bin/sh
# Regenerates PWA and desktop icon assets from docs/images/rangierplatz-*.webp.
# Run on macOS after updating the source icons; commit the generated outputs so
# Linux and Windows builds do not depend on macOS image tools.
set -eu
cd "$(dirname "$0")/.."

if [ "$(uname -s)" != "Darwin" ]; then
	echo "Icon regeneration uses macOS sips and iconutil." >&2
	exit 1
fi

ROUNDED="docs/images/rangierplatz-icon.webp"
SQUARE="docs/images/rangierplatz-square.webp"
OUT="assets/icons"
mkdir -p "$OUT"

TMP=$(mktemp -d "${TMPDIR:-/tmp}/rangierplatz-icons.XXXXXX")
trap 'rm -rf "$TMP"' EXIT

sips -s format png -z 192 192 "$ROUNDED" --out "$OUT/icon-192.png" >/dev/null
sips -s format png -z 512 512 "$ROUNDED" --out "$OUT/icon-512.png" >/dev/null
sips -s format png -z 512 512 "$SQUARE" --out "$OUT/icon-512-maskable.png" >/dev/null
sips -s format png -z 180 180 "$SQUARE" --out "$OUT/apple-touch-icon.png" >/dev/null

ICONSET="$TMP/AppIcon.iconset"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
	sips -s format png -z "$size" "$size" "$ROUNDED" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
	double=$((size * 2))
	sips -s format png -z "$double" "$double" "$ROUNDED" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$OUT/AppIcon.icns"

if [ -d "src-tauri" ]; then
	sips -s format png -z 1024 1024 "$ROUNDED" --out "$TMP/tauri-source.png" >/dev/null
	npx tauri icon "$TMP/tauri-source.png" -o src-tauri/icons >/dev/null
	rm -rf src-tauri/icons/android src-tauri/icons/ios src-tauri/icons/Square*Logo.png src-tauri/icons/StoreLogo.png
fi

echo "Icons generated in $OUT"
