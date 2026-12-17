#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

RELEASE=0
MAKE_DMG=0
NATIVE_ARCH_ONLY=0
for arg in "$@"; do
	case "$arg" in
		--release) RELEASE=1 ;;
		--dmg) MAKE_DMG=1 ;;
		--arch-native) NATIVE_ARCH_ONLY=1 ;;
		*)
			echo "Unknown option: $arg" >&2
			exit 1
			;;
	esac
done

if [ "$RELEASE" -eq 1 ]; then
	HTML_SOURCE="dist/desktop/index.html"
else
	HTML_SOURCE="dist/Rangierplatz.html"
fi

if [ ! -f "$HTML_SOURCE" ]; then
	echo "Missing $HTML_SOURCE. Run npm run build (or npm run build:desktop for --release) first." >&2
	exit 1
fi

VERSION=$(node -e 'const p = JSON.parse(require("node:fs").readFileSync("package.json", "utf8")); console.log(p.version);')
APP="dist/Rangierplatz.app"
TMP=$(mktemp -d "${TMPDIR:-/tmp}/rangierplatz-mac.XXXXXX")
trap 'rm -rf "$TMP"' EXIT

mkdir -p dist
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

COMMON_FLAGS="-O2 -Wall -Wextra -Werror -fobjc-arc -mmacosx-version-min=12.0 -framework Cocoa -framework WebKit -framework IOKit -framework ForceFeedback"

if [ "$NATIVE_ARCH_ONLY" -eq 1 ]; then
	# shellcheck disable=SC2086
	xcrun clang $COMMON_FLAGS native/WheelHost.m -o "$APP/Contents/MacOS/Rangierplatz"
else
	# shellcheck disable=SC2086
	xcrun clang -arch arm64 $COMMON_FLAGS native/WheelHost.m -o "$TMP/Rangierplatz-arm64"
	# shellcheck disable=SC2086
	xcrun clang -arch x86_64 $COMMON_FLAGS native/WheelHost.m -o "$TMP/Rangierplatz-x86_64"
	lipo -create "$TMP/Rangierplatz-arm64" "$TMP/Rangierplatz-x86_64" -output "$APP/Contents/MacOS/Rangierplatz"
fi

cp "$HTML_SOURCE" "$APP/Contents/Resources/Rangierplatz.html"
cp "assets/icons/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
sed "s/@VERSION@/$VERSION/g" native/Info.plist.in > "$APP/Contents/Info.plist"

if [ -n "${APPLE_SIGNING_IDENTITY:-}" ]; then
	codesign --force --deep --options runtime --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$APP"
else
	codesign --force --deep --sign - "$APP"
fi

"$APP/Contents/MacOS/Rangierplatz" --self-test
echo "macOS app written to $APP"

if [ "$MAKE_DMG" -eq 1 ]; then
	SUFFIX="universal"
	if [ "$NATIVE_ARCH_ONLY" -eq 1 ]; then
		SUFFIX=$(uname -m)
	fi
	DMG="dist/Rangierplatz-macOS-$SUFFIX.dmg"
	ZIP="dist/Rangierplatz-macOS-$SUFFIX.zip"
	STAGE="$TMP/dmg"
	mkdir -p "$STAGE"
	cp -R "$APP" "$STAGE/"
	ln -s /Applications "$STAGE/Applications"
	rm -f "$DMG" "$ZIP"
	attempt=1
	while ! hdiutil create -volname "Rangierplatz" -srcfolder "$STAGE" -ov -format UDZO "$DMG" >/dev/null; do
		if [ "$attempt" -ge 3 ]; then
			echo "hdiutil create failed after $attempt attempts" >&2
			exit 1
		fi
		attempt=$((attempt + 1))
		sleep 2
	done
	ditto -c -k --keepParent "$APP" "$ZIP"
	echo "macOS packages written to $DMG and $ZIP"
fi
