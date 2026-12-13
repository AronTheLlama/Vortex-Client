#!/usr/bin/env bash
set -euo pipefail
PROFILE_BASE="$(getent passwd "$(id -u)" | cut -d: -f6)"
PROFILE_DIR="${VORTEX_MC_PROFILE:-$PROFILE_BASE/.vortex-client/profiles/ranked-bedwars}"
MC_JAR="$(find "$PROFILE_DIR/.fabric/remappedJars" -name 'client-intermediary.jar' -print -quit)"
if [[ -z "$MC_JAR" ]]; then echo "No Fabric intermediary Minecraft jar found in $PROFILE_DIR" >&2; exit 1; fi
ROOT="$(cd "$(dirname "$0")" && pwd)"
CLASSES="$ROOT/build/classes"
mkdir -p "$CLASSES"
rm -rf "$CLASSES"/*
CP="$MC_JAR:$(find "$PROFILE_DIR/.fabric/processedMods" "$PROFILE_DIR/libraries" -type f -name '*.jar' -printf '%p:' | tr -d '\n')"
javac --release 17 -proc:none -cp "$CP" -d "$CLASSES" "$ROOT/src/main/java/com/vortex/client/VortexClient.java"
cp -R "$ROOT/src/main/resources/." "$CLASSES/"
jar --create --file "$ROOT/vortex-client.jar" -C "$CLASSES" .
node -e 'const fs=require("fs"); const b=fs.readFileSync(process.argv[1]).toString("base64"); fs.writeFileSync(process.argv[2], "module.exports = " + JSON.stringify(b) + ";\n")' "$ROOT/vortex-client.jar" "$ROOT/../../vortexClientMod.js"
echo "Built $ROOT/vortex-client.jar and sidecar/vortexClientMod.js"
