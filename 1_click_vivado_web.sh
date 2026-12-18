#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

PORT="${1:-${PORT:-8080}}"

echo "============================================================================"
echo "  WEBverilog.FPGA - Vivado 2025.2 Web IDE + Virtual Digilent Basys 3"
echo "  Target Device : AMD Artix-7 xc7a35tcpg236-1 (cpg236, -1, 100 MHz W5)"
echo "  Mode          : True 1-Click Installer & Smart-Port Launcher (Unix)"
echo "============================================================================"
echo ""

# 1. Verify or auto-install Node.js (if in Ubuntu/Debian container with passwordless sudo)
if ! command -v node >/dev/null 2>&1; then
  if command -v apt-get >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
    echo "[1/4] Node.js not found - installing nodejs & npm via apt-get..."
    DEBIAN_FRONTEND=noninteractive sudo apt-get update -qq
    DEBIAN_FRONTEND=noninteractive sudo apt-get install -y --no-install-recommends nodejs npm
  else
    echo "[ERROR] Node.js (>= 18) is required. Install from https://nodejs.org/ and retry."
    exit 1
  fi
fi

echo "[1/4] Node.js detected: $(node -v)"

# Optional fast native C++ EDA acceleration (GitHub Codespaces / Ubuntu containers)
if (! command -v yosys >/dev/null 2>&1 || ! command -v iverilog >/dev/null 2>&1) \
   && command -v apt-get >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
  echo "[EDA] Provisioning native C++ Yosys & Icarus Verilog (<0.1s compile acceleration)..."
  (DEBIAN_FRONTEND=noninteractive sudo apt-get update -qq && \
   DEBIAN_FRONTEND=noninteractive sudo apt-get install -y --no-install-recommends yosys iverilog) || \
   echo "[EDA] Native apt install skipped - falling back to built-in @yowasp/yosys WebAssembly."
fi

# 2. Install npm packages if missing
if [ ! -d "node_modules" ] || [ ! -f "node_modules/@yowasp/yosys/gen/bundle.js" ]; then
  echo "[2/4] First-time setup: Installing FPGA WebAssembly & Schematic dependencies..."
  npm install --no-audit --no-fund
else
  echo "[2/4] Dependencies verified (node_modules ready)."
fi

if [ ! -f "public/vendor/elk.bundled.js" ]; then
  npm run prepare-vendor >/dev/null 2>&1 || true
fi

# 3. Ensure portable projects/ workspace exists
mkdir -p projects
echo "[3/4] Portable project workspace ready: $(pwd)/projects"

# 4. Smart-port launch (detects running Vivado instance via /api/health or switches to next free port)
echo "[4/4] Launching Vivado 2025.2 Web IDE (preferred port ${PORT}, auto-fallback if busy)..."
echo ""
exec node server/index.js --open --auto-port --port "${PORT}"
