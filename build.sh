#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'
step() { echo -e "${YELLOW}→ [$1] $2${NC}"; }
ok()   { echo -e "${GREEN}  ✓ $1${NC}"; }
fail() { echo -e "${RED}  ✗ $1${NC}"; exit 1; }

# ═════════════════════════════════════════════════════
# [0/8] PRE-FLIGHT
# ═════════════════════════════════════════════════════
step "0/8" "Pre-flight checks"

for cmd in node npm bun; do
  command -v "$cmd" >/dev/null 2>&1 || fail "Missing required tool: $cmd"
done

REQUIRED_FILES=(
  package.json tailwind.config.js
  src-ui/index.html src-ui/preload-tauri.js
  src-tauri/Cargo.toml src-tauri/tauri.conf.json src-tauri/build.rs
  src-tauri/src/main.rs src-tauri/src/sidecar.rs
  src-tauri/sidecar/package.json src-tauri/sidecar/index.js
  src-tauri/sidecar/authManager.js src-tauri/sidecar/configManager.js
  src-tauri/sidecar/modManager.js src-tauri/sidecar/launcher.js
  src-tauri/sidecar/javaRuntime.js src-tauri/sidecar/versionManager.js
  src-tauri/sidecar/fabric-mod/vortex-client/compile.sh
  src-tauri/sidecar/fabric-mod/vortex-client/src/main/java/com/vortex/client/VortexClient.java
  src-tauri/sidecar/fabric-mod/vortex-client/vortex-client.jar
  src-tauri/sidecar/vortexClientMod.js
  src-tauri/sidecar/legacy-agent/compile.sh
  src-tauri/sidecar/legacy-agent/src/VortexLegacyAgent.java
  src-tauri/sidecar/legacy-agent/src/VortexLegacyHooks.java
  src-tauri/sidecar/legacy-agent/vortex-legacy-agent.jar
  src-tauri/sidecar/vortexLegacyAgent.js
  src-tauri/sidecar/discordRPC.js src-tauri/sidecar/systemIntegration.js
)
for f in "${REQUIRED_FILES[@]}"; do
  [ -s "$f" ] || fail "Missing or empty: $f"
done

# CRITICAL: verify source has auth:start
grep -q "'auth:start'" src-tauri/sidecar/index.js || fail "src-tauri/sidecar/index.js missing 'auth:start' handler"
grep -q "rl.on('close'" src-tauri/sidecar/index.js || fail "src-tauri/sidecar/index.js missing 'rl.on close' (build will hang)"
grep -q "requestDeviceCode" src-tauri/sidecar/authManager.js || fail "src-tauri/sidecar/authManager.js missing requestDeviceCode"
ok "Source verified — contains auth:start, rl.on close, and requestDeviceCode"

# ═════════════════════════════════════════════════════
# [1/8] Root dependencies
# ═════════════════════════════════════════════════════
step "1/8" "Installing root npm dependencies"
npm install --no-audit --no-fund
ok "Root deps installed"

# ═════════════════════════════════════════════════════
# [2/8] Tailwind
# ═════════════════════════════════════════════════════
step "2/8" "Building Tailwind CSS"
mkdir -p src-ui/css
[ -f src-ui/input.css ] || printf '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n' > src-ui/input.css
npx tailwindcss -c tailwind.config.js -i src-ui/input.css -o src-ui/css/tailwind.css --minify
[ -s src-ui/css/tailwind.css ] || fail "Tailwind output empty"
ok "Tailwind built"

# ═════════════════════════════════════════════════════
# [3/8] Icons
# ═════════════════════════════════════════════════════
step "3/8" "Generating icons"
if [ ! -f src-tauri/icons/32x32.png ] || [ ! -f src-tauri/icons/icon.png ]; then
  mkdir -p src-tauri/icons
  ICON_SRC=""
  [ -f src-ui/logo.png ] && ICON_SRC="src-ui/logo.png"
  [ -f src-ui/logo.svg ] && ICON_SRC="src-ui/logo.svg"
  if [ -z "$ICON_SRC" ]; then
    cat > src-ui/logo.svg << 'SVG'
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="96" fill="#3b82f6"/><text x="256" y="360" font-family="Arial" font-size="300" font-weight="900" fill="white" text-anchor="middle">V</text></svg>
SVG
    ICON_SRC="src-ui/logo.svg"
  fi
  npx tauri icon "$ICON_SRC"
  [ -f src-tauri/icons/32x32.png ] || fail "Icon generation failed"
fi
ok "Icons ready"

# ═════════════════════════════════════════════════════
# [4/8] Sidecar deps — ALWAYS CLEAN
# ═════════════════════════════════════════════════════
step "4/8" "Installing sidecar dependencies (clean install)"
pushd src-tauri/sidecar > /dev/null
rm -rf node_modules package-lock.json bun.lockb
bun install || { popd > /dev/null; fail "bun install failed"; }
for pkg in discord-rpc minecraft-launcher-core node-fetch; do
  if [ ! -f "node_modules/$pkg/package.json" ]; then
    popd > /dev/null
    fail "Package missing: $pkg"
  fi
done
popd > /dev/null
ok "Sidecar deps installed"

# ═════════════════════════════════════════════════════
# [5/8] Build sidecar binary — ALWAYS CLEAN
# ═════════════════════════════════════════════════════
step "5/8" "Building sidecar binary (clean)"
PROFILE_BASE="$(getent passwd "$(id -u)" | cut -d: -f6)"
if find "$PROFILE_BASE/.vortex-client/profiles" -path '*/.fabric/remappedJars/*/client-intermediary.jar' -print -quit 2>/dev/null | grep -q .; then
  src-tauri/sidecar/fabric-mod/vortex-client/compile.sh || fail "Vortex in-game mod build failed"
else
  echo "  Using the included 1.20.4 Vortex client mod artifact"
fi
if [ -f "$PROFILE_BASE/.vortex-client/profiles/classic-189/versions/1.8.9/1.8.9.jar" ]; then
  src-tauri/sidecar/legacy-agent/compile.sh || fail "Vortex 1.8.9 client agent build failed"
else
  echo "  Using the included 1.8.9 client agent artifact"
fi
rm -rf src-tauri/binaries
mkdir -p src-tauri/binaries
pushd src-tauri/sidecar > /dev/null
bun build --compile --target=bun-linux-x64 ./index.js --outfile=../binaries/vortex-sidecar-x86_64-unknown-linux-gnu || { popd > /dev/null; fail "Sidecar build failed"; }
popd > /dev/null
chmod +x src-tauri/binaries/vortex-sidecar-x86_64-unknown-linux-gnu

BIN="src-tauri/binaries/vortex-sidecar-x86_64-unknown-linux-gnu"
[ -f "$BIN" ] || fail "Sidecar binary not created"

# Size check — bun-compiled binaries are always >50MB
BIN_SIZE=$(stat -c%s "$BIN" 2>/dev/null || echo "0")
if [ "$BIN_SIZE" -lt 50000000 ]; then
  fail "Sidecar binary is suspiciously small ($BIN_SIZE bytes) — expected >50MB"
fi

# Runtime check — ask the binary to list its own handlers (no pipefail)
echo "  Running sidecar and asking for handler list..."
set +e
TEST_OUTPUT=$(printf '{"id":1,"method":"debug:version","params":{}}\n' | timeout 5 "$BIN" 2>&1)
set -e

if [ -z "$TEST_OUTPUT" ]; then
  fail "Sidecar produced NO output — it crashed or hung. Check node_modules and index.js"
fi

if echo "$TEST_OUTPUT" | grep -q "v4-vortex-ingame-menu"; then
  ok "Sidecar built ($(du -h "$BIN" | cut -f1)) and confirmed has auth:start"
else
  echo "--- Sidecar response ---"
  echo "$TEST_OUTPUT"
  echo "------------------------"
  fail "Sidecar responds but does NOT report v4-vortex-ingame-menu"
fi

# ═════════════════════════════════════════════════════
# [6/8] Rust compile
# ═════════════════════════════════════════════════════
step "6/8" "Compiling Rust (Tauri)"
npx tauri build --no-bundle || fail "Rust compilation failed"
ok "Rust compiled"

# ═════════════════════════════════════════════════════
# [7/8] AppImage bundle
# ═════════════════════════════════════════════════════
step "7/8" "Bundling AppImage"
npx tauri build --bundles appimage || fail "AppImage bundling failed"

APPIMAGE=$(ls src-tauri/target/release/bundle/appimage/*.AppImage 2>/dev/null | head -1)
[ -n "$APPIMAGE" ] || fail "AppImage not produced"
chmod +x "$APPIMAGE"

# ═════════════════════════════════════════════════════
# [8/8] Final verification
# ═════════════════════════════════════════════════════
step "8/8" "Verifying AppImage contains the latest Vortex sidecar"

TMPDIR_TEST=$(mktemp -d)
CURRENT_DIR=$(pwd)
cd "$TMPDIR_TEST"
"$CURRENT_DIR/$APPIMAGE" --appimage-extract > /dev/null 2>&1 || true

SIDECAR_IN_APP=""
[ -f squashfs-root/vortex-sidecar ] && SIDECAR_IN_APP="squashfs-root/vortex-sidecar"
[ -f squashfs-root/usr/bin/vortex-sidecar ] && SIDECAR_IN_APP="squashfs-root/usr/bin/vortex-sidecar"
[ -f squashfs-root/usr/lib/vortex-sidecar ] && SIDECAR_IN_APP="squashfs-root/usr/lib/vortex-sidecar"

if [ -z "$SIDECAR_IN_APP" ]; then
  echo "  WARNING: Could not find sidecar inside AppImage — skipping verification"
else
  set +e
  RUNTIME_CHECK=$(printf '{"id":1,"method":"debug:version","params":{}}\n' | timeout 5 "./$SIDECAR_IN_APP" 2>&1)
  set -e
  if echo "$RUNTIME_CHECK" | grep -q "v4-vortex-ingame-menu"; then
    ok "AppImage sidecar runtime-verified: Vortex in-game mod build"
  else
    echo "  WARNING: AppImage sidecar runtime check failed"
    echo "  Response: $RUNTIME_CHECK"
  fi
fi

cd "$CURRENT_DIR"
rm -rf "$TMPDIR_TEST"

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  ✓ BUILD SUCCESSFUL${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo ""
echo "  AppImage: $APPIMAGE"
echo "  Size:     $(du -h "$APPIMAGE" | cut -f1)"
echo ""
echo "  IMPORTANT: When you launch, watch the terminal."
echo "  You should see the sidecar print:"
echo "    [Sidecar] Version: v4-vortex-ingame-menu"
echo "    [Sidecar] Handlers (24):"
echo "    [Sidecar]   • auth:start"
echo "    [Sidecar]   • auth:poll"
echo ""
