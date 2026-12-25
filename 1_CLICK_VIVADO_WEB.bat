@echo off
setlocal EnableExtensions
title WEBverilog.FPGA - Vivado-Free Basys 3 Web IDE (No Vivado Required)
cd /d "%~dp0"

rem Keep all temporary files and npm cache inside the project directory (protects Drive C)
if not exist "%~dp0.tmp-work" mkdir "%~dp0.tmp-work" >nul 2>&1
if not exist "%~dp0.tmp-work\npm-cache" mkdir "%~dp0.tmp-work\npm-cache" >nul 2>&1
set "TMP=%~dp0.tmp-work"
set "TEMP=%~dp0.tmp-work"
set "npm_config_cache=%~dp0.tmp-work\npm-cache"

echo ============================================================================
echo   WEBverilog.FPGA - Vivado-Free Basys 3 Web IDE + Real Hardware Flasher
echo   Target Device : AMD Artix-7 xc7a35tcpg236-1 (cpg236, -1, 100 MHz W5)
echo   Toolchain     : Bundled openXC7 + Yosys + Basys 3 JTAG (Zero Vivado)
echo ============================================================================
echo.

where node >nul 2>&1
if %ERRORLEVEL% EQU 0 goto :node_ready

echo [1/5] Node.js not found. Installing OpenJS.NodeJS.LTS silently via winget...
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
echo [1/5] Node.js detected: %NODE_VER%

if exist "node_modules\ws\package.json" if exist "node_modules\elkjs\lib\elk.bundled.js" goto :deps_ready

echo [2/5] First-time setup: Installing Web IDE dependencies...
call npm install --no-audit --no-fund
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] npm install failed. Please check your internet connection and retry.
    pause
    exit /b 1
)
goto :check_vendor

:deps_ready
echo [2/5] Dependencies verified (node_modules ready).

:check_vendor
if not exist "public\vendor\elk.bundled.js" (
    call npm run prepare-vendor >nul 2>&1
)

if exist "toolchain\basys3-win64\bin\nextpnr-xilinx.exe" if exist "toolchain\basys3-win64\bin\xc7frames2bit.exe" if exist "toolchain\basys3-win64\bin\basys3-jtag.exe" if exist "toolchain\basys3-win64\lib\python3.11\encodings\__init__.py" if exist "toolchain\basys3-win64\db\xc7a35tcpg236-1.bin" if exist "toolchain\basys3-win64\db\prjxray-artix7\xc7a35tcpg236-1\part.yaml" goto :toolchain_ready

if exist "toolchain\basys3-win64.tar.gz.part00" (
    echo [3/5] First-time setup: Reassembling bundled Basys 3 native toolchain archive...
    copy /b "toolchain\basys3-win64.tar.gz.part*" "%~dp0.tmp-work\basys3-win64.tar.gz" >nul
    if %ERRORLEVEL% EQU 0 (
        echo [3/5] Extracting native Basys 3 toolchain: nextpnr-xilinx, xc7frames2bit, prjxray-artix7...
        if not exist "toolchain" mkdir "toolchain" >nul 2>&1
        tar -xzf "%~dp0.tmp-work\basys3-win64.tar.gz" -C "toolchain"
        del /q "%~dp0.tmp-work\basys3-win64.tar.gz" >nul 2>&1
    )
) else if exist "toolchain\basys3-win64.tar.gz" (
    echo [3/5] First-time setup: Extracting bundled Basys 3 native toolchain...
    tar -xzf "toolchain\basys3-win64.tar.gz" -C "toolchain"
) else if exist "scripts\install-basys3-toolchain.mjs" (
    echo [3/5] First-time setup: Downloading openXC7 Basys 3 Windows toolchain ^(zero Vivado^)...
    node scripts/install-basys3-toolchain.mjs
)

:toolchain_ready
set "TC_OK=1"
if not exist "toolchain\basys3-win64\bin\nextpnr-xilinx.exe" set "TC_OK=0"
if not exist "toolchain\basys3-win64\bin\xc7frames2bit.exe" set "TC_OK=0"
if not exist "toolchain\basys3-win64\db\xc7a35tcpg236-1.bin" set "TC_OK=0"
if not exist "toolchain\basys3-win64\db\prjxray-artix7\xc7a35tcpg236-1\part.yaml" set "TC_OK=0"
if "%TC_OK%"=="1" (
    echo [3/5] Basys 3 Native Toolchain Ready - Zero Vivado Required.
) else (
    echo [3/5] [WARNING] Basys 3 openXC7 toolchain incomplete in toolchain\basys3-win64\.
    echo       Simulation will still run via WASM/JS; real .bit generation needs internet once to download toolchain.
)

if not exist "projects" (
    mkdir "projects" >nul 2>&1
)
echo [4/5] Portable project workspace ready: "%~dp0projects"

set "VIVADO_PORT=%~1"
if "%VIVADO_PORT%"=="" set "VIVADO_PORT=%PORT%"
if "%VIVADO_PORT%"=="" set "VIVADO_PORT=8080"

echo [5/5] Launching WEBverilog.FPGA Web IDE (preferred port %VIVADO_PORT%, auto-fallback if busy)...
echo       (Keep this window open while working; press Ctrl+C to stop server)
echo.
node server/index.js --open --auto-port --port %VIVADO_PORT%
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERROR] Server exited unexpectedly. Review messages above.
    pause
    exit /b 1
)
