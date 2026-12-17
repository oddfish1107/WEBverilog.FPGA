#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

PORT="${PORT:-8080}"

echo "============================================================================"
echo "  WEBverilog.FPGA — Vivado 2025.2 Web IDE + Virtual Digilent Basys 3"
echo "  Target Device : AMD Artix-7 xc7a35tcpg236-1 (cpg236, -1, 100 MHz W5)"
echo "  Mode          : True 1-Click Installer & Auto-Launcher (Codespaces/Unix)"
echo "============================================================================"
echo ""

# 1. Verify or auto-install Node.js (if in Ubuntu/Debian container with passwordless sudo)
if ! command -v node >/dev/null 2>&1; then
  if command -v apt-get >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
    echo "[1/3] Node.js not found — installing nodejs & npm via apt-get..."
    DEBIAN_FRONTEND=noninteractive sudo apt-get update -qq
    DEBIAN_FRONTEND=noninteractive sudo apt-get install -y --no-install-recommends nodejs npm
  else
    echo "[ERROR] Node.js (>= 18) is required. Install from https://nodejs.org/ and retry."
    exit 1
  fi
fi

echo "[1/3] Node.js detected: $(node -v)"

# Optional fast native C++ EDA acceleration (GitHub Codespaces / Ubuntu containers)
if (! command -v yosys >/dev/null 2>&1 || ! command -v iverilog >/dev/null 2>&1) \
   && command -v apt-get >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
  echo "[EDA] Provisioning native C++ Yosys & Icarus Verilog (<0.1s compile acceleration)..."
  (DEBIAN_FRONTEND=noninteractive sudo apt-get update -qq && \
   DEBIAN_FRONTEND=noninteractive sudo apt-get install -y --no-install-recommends yosys iverilog) || \
   echo "[EDA] Native apt install skipped — falling back to built-in @yowasp/yosys WebAssembly."
fi

# 2. Install npm packages if missing
if [ ! -d "node_modules" ] || [ ! -f "node_modules/@yowasp/yosys/gen/bundle.js" ]; then
  echo "[2/3] First-time setup: Installing FPGA WebAssembly & Schematic dependencies..."
  npm install --no-audit --no-fund
else
  echo "[2/3] Dependencies verified (node_modules ready)."
fi

if [ ! -f "public/vendor/elk.bundled.js" ]; then
  npm run prepare-vendor >/dev/null 2>&1 || true
fi

# Determine live URL (GitHub Codespaces vs Localhost)
if [ -n "${CODESPACE_NAME:-}" ]; then
  LIVE_URL="https://${CODESPACE_NAME}-${PORT}.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
else
  LIVE_URL="http://127.0.0.1:${PORT}"
fi

# 3. Check if server is already listening on $PORT
if PORT="$PORT" node -e "const s=require('net').connect(Number(process.env.PORT||8080),'127.0.0.1',()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));" 2>/dev/null; then
  echo "[3/3] Vivado 2025.2 Web IDE is already running!"
  echo "      Live URL: ${LIVE_URL}"
  if [ -n "${BROWSER:-}" ]; then
    "$BROWSER" "$LIVE_URL" >/dev/null 2>&1 || true
  elif [ -z "${CODESPACE_NAME:-}" ]; then
    if command -v open >/dev/null 2>&1; then
      open "$LIVE_URL" >/dev/null 2>&1 || true
    elif command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$LIVE_URL" >/dev/null 2>&1 || true
    fi
  fi
  exit 0
fi

echo "[3/3] Launching Vivado 2025.2 Web IDE..."
echo "      Live URL: ${LIVE_URL}"
echo ""
exec node server/index.js --open
