#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
./gradlew :app:compileDebugKotlin :app:testDebugUnitTest --console=plain
