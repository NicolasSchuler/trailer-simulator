#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
xcrun clang -O2 -Wall -Wextra -Werror -fobjc-arc -mmacosx-version-min=12.0 \
  -framework Cocoa -framework WebKit -framework IOKit -framework ForceFeedback \
  native/WheelHost.m -o dist/Rangierplatz-mac
dist/Rangierplatz-mac --self-test
