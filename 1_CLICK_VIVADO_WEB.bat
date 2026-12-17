@echo off
setlocal EnableExtensions
title WEBverilog.FPGA - Vivado 2025.2 Web IDE + Virtual Digilent Basys 3
cd /d "%~dp0"

echo ============================================================================
echo   WEBverilog.FPGA - Vivado 2025.2 Web IDE + Virtual Digilent Basys 3
echo   Target Device : AMD Artix-7 xc7a35tcpg236-1 (cpg236, -1, 100 MHz W5)
echo   Mode          : True 1-Click Installer ^& Auto-Launcher (Windows)
echo ============================================================================
echo.

where node >nul 2>&1
if %ERRORLEVEL% EQU 0 goto :node_ready

echo [1/3] Node.js not found. Installing OpenJS.NodeJS.LTS silently via winget...
where winget >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] winget is not available on this Windows installation.
    echo Please install Node.js LTS from https://nodejs.org/ and re-run this file.
    pause
    exit /b 1
)

winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
set "PATH=%ProgramFiles%\nodejs;%LOCALAPPDATA%\Programs\nodejs;%APPDATA%\npm;%PATH%"

where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js installation completed, but node.exe was not found in PATH.
    echo Please close and double-click 1_CLICK_VIVADO_WEB.bat once more.
    pause
    exit /b 1
)

:node_ready
for /f "delims=" %%V in ('node -v') do set "NODE_VER=%%V"
echo [1/3] Node.js detected: %NODE_VER%

if exist "node_modules\@yowasp\yosys\gen\bundle.js" goto :deps_ready

echo [2/3] First-time setup: Installing FPGA WebAssembly ^& Schematic engines...
call npm install --no-audit --no-fund
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] npm install failed. Please check your internet connection and retry.
    pause
    exit /b 1
)
goto :check_vendor

:deps_ready
echo [2/3] Dependencies verified (node_modules ready).

:check_vendor
if not exist "public\vendor\elk.bundled.js" (
    call npm run prepare-vendor >nul 2>&1
)

set "VIVADO_PORT=%PORT%"
if "%VIVADO_PORT%"=="" set "VIVADO_PORT=8080"

node -e "const s=require('net').connect(Number(process.env.VIVADO_PORT||8080),'127.0.0.1',()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));" >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [3/3] Vivado 2025.2 Web IDE is already running on http://127.0.0.1:%VIVADO_PORT%
    echo       Opening browser immediately...
    start "" "http://127.0.0.1:%VIVADO_PORT%"
    exit /b 0
)

echo [3/3] Starting Vivado 2025.2 Web IDE on http://127.0.0.1:%VIVADO_PORT% ...
echo       (Keep this window open while working; press Ctrl+C to stop server)
echo.
node server/index.js --open
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] Server exited unexpectedly. Review messages above.
    pause
    exit /b 1
)
