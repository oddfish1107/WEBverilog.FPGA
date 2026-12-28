#!/usr/bin/env node
/**
 * WEBverilog.FPGA — Automated Vivado-Free Basys 3 (xc7a35tcpg236-1) Toolchain Installer
 *
 * Downloads and installs the self-contained open-source Windows x64 toolchain into
 * `toolchain/basys3-win64/` (zero AMD Vivado, zero system Python, zero WSL/Docker):
 *   - nextpnr-xilinx.exe + bundled Python 3.11 stdlib + xc7frames2bit.exe + bitread.exe
 *   - Project X-Ray Artix-7 database (`db/prjxray-artix7`, including `xc7a35tcpg236-1/part.yaml`)
 *   - Pre-built Basys 3 chipdb (`db/xc7a35tcpg236-1.bin`)
 *   - Standalone USB-JTAG programmer (`bin/openFPGALoader.exe`)
 *
 * Note: Stage 1 RTL synthesis uses native `yosys.exe` when present and automatically
 * uses the bundled `@yowasp/yosys` WebAssembly engine (already in `node_modules`) otherwise.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const TOOLCHAIN_ROOT = path.join(PROJECT_ROOT, 'toolchain', 'basys3-win64');
export const TMP_DL_ROOT = path.join(PROJECT_ROOT, '.tmp-work', 'toolchain-dl');

export const TOOLCHAIN_SOURCES = Object.freeze({
  openxc7Tag: '2026-09-24',
  openxc7Win64Url:
    'https://github.com/FPGAwars/tools-openxc7/releases/download/2026-09-24/apio-openxc7-windows-amd64-20260924.tgz',
  chipdbUrl:
    'https://github.com/FPGAwars/tools-openxc7/releases/download/2026-09-24/apio-xilinx-chipdb-xc7a35tcpg236-20260924.bin.tgz',
  openFpgaLoaderUrl:
    'https://github.com/fredemmott/openFPGALoader/releases/download/v1.1.1%2Bfredemmott.1/openFPGALoader.exe',
  msys2YosysPackages: [
    {
      pkg: 'mingw-w64-ucrt-x86_64-yosys',
      url: 'https://mirror.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-yosys-0.66-1-any.pkg.tar.zst'
    },
    {
      pkg: 'mingw-w64-ucrt-x86_64-tcl',
      url: 'https://mirror.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-tcl-8.6.18-1-any.pkg.tar.zst'
    },
    {
      pkg: 'mingw-w64-ucrt-x86_64-readline',
      url: 'https://mirror.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-readline-8.3.006-1-any.pkg.tar.zst'
    },
    {
      pkg: 'mingw-w64-ucrt-x86_64-zlib',
      url: 'https://mirror.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-zlib-1.4-3-any.pkg.tar.zst'
    },
    {
      pkg: 'mingw-w64-ucrt-x86_64-termcap',
      url: 'https://mirror.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-termcap-1.3.1-8-any.pkg.tar.zst'
    },
    {
      pkg: 'mingw-w64-ucrt-x86_64-libffi',
      url: 'https://mirror.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-libffi-3.8.3-1-any.pkg.tar.zst'
    },
    {
      pkg: 'mingw-w64-ucrt-x86_64-libwinpthread',
      url: 'https://mirror.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-libwinpthread-14.0.0.r777.g38da246f8-2-any.pkg.tar.zst'
    },
    {
      pkg: 'mingw-w64-ucrt-x86_64-libgcc',
      url: 'https://mirror.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-libgcc-16.2.0-8-any.pkg.tar.zst'
    },
    {
      pkg: 'mingw-w64-ucrt-x86_64-libstdc++',
      url: 'https://mirror.msys2.org/mingw/ucrt64/mingw-w64-ucrt-x86_64-libstdc%2B%2B-16.2.0-8-any.pkg.tar.zst'
    }
  ]
});

export function getToolchainInstallStatus() {
  const binDir = path.join(TOOLCHAIN_ROOT, 'bin');
  const yosysBinDir = path.join(TOOLCHAIN_ROOT, 'yosys', 'bin');
  const dbDir = path.join(TOOLCHAIN_ROOT, 'db');
  const checks = {
    nativeYosys:
      fs.existsSync(path.join(yosysBinDir, 'yosys.exe')) &&
      fs.existsSync(path.join(yosysBinDir, 'yosys-abc.exe')),
    nextpnrXilinx: fs.existsSync(path.join(binDir, 'nextpnr-xilinx.exe')),
    xc7frames2bit: fs.existsSync(path.join(binDir, 'xc7frames2bit.exe')),
    pythonStdlib: fs.existsSync(path.join(TOOLCHAIN_ROOT, 'lib', 'python3.11', 'encodings', '__init__.py')),
    chipdb: fs.existsSync(path.join(dbDir, 'xc7a35tcpg236-1.bin')),
    prjxrayArtix7: fs.existsSync(path.join(dbDir, 'prjxray-artix7', 'xc7a35tcpg236-1', 'part.yaml')),
    basys3Jtag: fs.existsSync(path.join(binDir, 'basys3-jtag.exe')),
    openFPGALoader: fs.existsSync(path.join(binDir, 'openFPGALoader.exe'))
  };
  const canExtractZstd = typeof zlib.zstdDecompressSync === 'function';
  const missing = Object.entries(checks)
    .filter(([k, ok]) => !ok && (k !== 'nativeYosys' || canExtractZstd))
    .map(([k]) => k);
  return {
    ready: missing.length === 0,
    checks,
    missing,
    toolchainRoot: TOOLCHAIN_ROOT
  };
}

function findWindowsCsc() {
  const windir = process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export async function buildBasys3JtagBinary({ emit = () => {} } = {}) {
  const srcPath = path.join(PROJECT_ROOT, 'scripts', 'basys3-jtag.cs');
  const outPath = path.join(TOOLCHAIN_ROOT, 'bin', 'basys3-jtag.exe');
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing source file: ${srcPath}`);
  }
  const csc = findWindowsCsc();
  if (!csc) {
    throw new Error('Windows .NET Framework C# compiler (csc.exe) not found.');
  }
  await fsp.mkdir(path.dirname(outPath), { recursive: true });
  emit('[build] Compiling zero-Zadig FTDI D2XX flasher (basys3-jtag.exe)...');
  await runCommand(csc, ['/nologo', '/platform:x64', '/optimize+', `/out:${outPath}`, srcPath]);
  return outPath;
}

function runCommand(cmd, args, { cwd = PROJECT_ROOT } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stderr = '';
    child.stderr.on('data', (c) => {
      stderr += c.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}: ${stderr.trim()}`));
    });
  });
}

async function downloadFile(url, destPath, label, emit) {
  await fsp.mkdir(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.downloading`;
  emit(`[download] Fetching ${label}...`);

  const resp = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'WEBverilog.FPGA-Toolchain-Installer/2025.2' }
  });
  if (!resp.ok || !resp.body) {
    throw new Error(`HTTP ${resp.status} downloading ${label} (${url})`);
  }

  const totalBytes = Number(resp.headers.get('content-length') || 0);
  let receivedBytes = 0;
  let lastPct = -1;

  const reader = resp.body.getReader();
  const fileStream = fs.createWriteStream(tmpPath);

  const source = new Readable({
    async read() {
      try {
        const { done, value } = await reader.read();
        if (done) {
          this.push(null);
          return;
        }
        receivedBytes += value.byteLength;
        if (totalBytes > 0) {
          const pct = Math.floor((receivedBytes / totalBytes) * 100);
          if (pct >= lastPct + 15 || pct === 100) {
            lastPct = pct;
            const mb = (receivedBytes / 1048576).toFixed(1);
            const totMb = (totalBytes / 1048576).toFixed(1);
            emit(`[download] ${label}: ${pct}% (${mb} / ${totMb} MB)`);
          }
        }
        this.push(Buffer.from(value));
      } catch (err) {
        this.destroy(err);
      }
    }
  });

  try {
    await pipeline(source, fileStream);
    await fsp.rename(tmpPath, destPath);
  } catch (err) {
    await fsp.rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

async function copyDirRecursive(src, dest) {
  await fsp.mkdir(dest, { recursive: true });
  const entries = await fsp.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      await fsp.copyFile(srcPath, destPath);
    }
  }
}

async function resolveMsys2PackageUrl(pkgName, pinnedUrl) {
  try {
    const head = await fetch(pinnedUrl, {
      method: 'HEAD',
      redirect: 'follow',
      headers: { 'User-Agent': 'WEBverilog.FPGA-Toolchain-Installer/2025.2' }
    });
    if (head.ok) return pinnedUrl;
  } catch {
    // fallback to dynamic lookup below
  }
  const page = await fetch(`https://packages.msys2.org/packages/${encodeURIComponent(pkgName)}`, {
    headers: { 'User-Agent': 'WEBverilog.FPGA-Toolchain-Installer/2025.2' }
  });
  if (!page.ok) {
    throw new Error(`Could not resolve MSYS2 package URL for ${pkgName} (HTTP ${page.status})`);
  }
  const html = await page.text();
  const m = html.match(/https:\/\/mirror\.msys2\.org\/mingw\/ucrt64\/[^"'\s<>]+\.pkg\.tar\.zst/);
  if (!m) {
    throw new Error(`MSYS2 package page for ${pkgName} did not list a .pkg.tar.zst download URL.`);
  }
  return m[0];
}

async function installNativeYosysAbc9({ emit = () => {} } = {}) {
  if (typeof zlib.zstdDecompressSync !== 'function') {
    emit('[warn] Node.js lacks built-in zlib.zstdDecompressSync; skipping native Yosys ABC9 download (using @yowasp/yosys fallback).');
    return false;
  }
  const yosysWork = path.join(TMP_DL_ROOT, 'msys2-yosys');
  const yosysDest = path.join(TOOLCHAIN_ROOT, 'yosys');
  await fsp.rm(yosysWork, { recursive: true, force: true });
  await fsp.mkdir(yosysWork, { recursive: true });

  emit('[download] Installing isolated native Yosys + ABC9 (~23 MB, required for 100 MHz Artix-7 timing closure)...');
  for (const item of TOOLCHAIN_SOURCES.msys2YosysPackages) {
    const url = await resolveMsys2PackageUrl(item.pkg, item.url);
    const zstPath = path.join(yosysWork, path.basename(decodeURIComponent(url)));
    const tarPath = zstPath.replace(/\.zst$/i, '');
    await downloadFile(url, zstPath, item.pkg, emit);
    const tarBuf = zlib.zstdDecompressSync(await fsp.readFile(zstPath));
    await fsp.writeFile(tarPath, tarBuf);
    await runCommand('tar', ['-xf', tarPath, '-C', yosysWork]);
    await fsp.rm(zstPath, { force: true }).catch(() => {});
    await fsp.rm(tarPath, { force: true }).catch(() => {});
  }

  await fsp.rm(yosysDest, { recursive: true, force: true });
  await fsp.mkdir(path.join(yosysDest, 'bin'), { recursive: true });
  const srcBin = path.join(yosysWork, 'ucrt64', 'bin');
  for (const fname of await fsp.readdir(srcBin)) {
    if (/\.(exe|dll)$/i.test(fname) && !/^(tclsh|yosys-smtbmc|yosys-witness|yosys-filterlib)/i.test(fname)) {
      await fsp.copyFile(path.join(srcBin, fname), path.join(yosysDest, 'bin', fname));
    }
  }
  const srcShare = path.join(yosysWork, 'ucrt64', 'share', 'yosys');
  if (fs.existsSync(srcShare)) {
    await copyDirRecursive(srcShare, path.join(yosysDest, 'share', 'yosys'));
  }
  const srcTcl = path.join(yosysWork, 'ucrt64', 'lib', 'tcl8.6');
  if (fs.existsSync(srcTcl)) {
    await copyDirRecursive(srcTcl, path.join(yosysDest, 'lib', 'tcl8.6'));
  }
  await fsp.rm(yosysWork, { recursive: true, force: true }).catch(() => {});
  emit('[ok] Isolated native Yosys + yosys-abc.exe installed under toolchain/basys3-win64/yosys/.');
  return true;
}

let _activeInstallPromise = null;

/**
 * Installs the self-contained Windows Basys 3 openXC7 toolchain into `toolchain/basys3-win64/`.
 */
export async function installBasys3Toolchain({ force = false, onProgress = null } = {}) {
  if (_activeInstallPromise) {
    return _activeInstallPromise;
  }

  const run = async () => {
    const startTime = performance.now();
    const log = [];
    const emit = (msg) => {
      const line = String(msg ?? '').trimEnd();
      if (!line) return;
      log.push(line);
      if (typeof onProgress === 'function') {
        onProgress({ stage: 'toolchain-install', message: line });
      }
    };

    if (process.platform !== 'win32') {
      return {
        ok: false,
        log,
        durationMs: Math.round(performance.now() - startTime),
        error: `Automatic Windows binary installer only targets win32 (current platform: ${process.platform}). Install openXC7/yosys/nextpnr-xilinx via your OS package manager or Apio.`
      };
    }

    const before = getToolchainInstallStatus();
    if (before.ready && !force) {
      emit('[toolchain] Basys 3 openXC7 toolchain is already installed and verified.');
      return {
        ok: true,
        alreadyInstalled: true,
        status: before,
        log,
        durationMs: Math.round(performance.now() - startTime)
      };
    }

    const binDir = path.join(TOOLCHAIN_ROOT, 'bin');
    const dbDir = path.join(TOOLCHAIN_ROOT, 'db');
    await fsp.mkdir(binDir, { recursive: true });
    await fsp.mkdir(dbDir, { recursive: true });
    await fsp.mkdir(TMP_DL_ROOT, { recursive: true });

    try {
      const needOpenXC7 =
        force ||
        !before.checks.nextpnrXilinx ||
        !before.checks.xc7frames2bit ||
        !before.checks.pythonStdlib ||
        !before.checks.prjxrayArtix7;

      if (needOpenXC7) {
        const openxc7Tgz = path.join(TMP_DL_ROOT, `apio-openxc7-windows-amd64-${TOOLCHAIN_SOURCES.openxc7Tag}.tgz`);
        const extractDir = path.join(TMP_DL_ROOT, 'extract-openxc7');
        await downloadFile(
          TOOLCHAIN_SOURCES.openxc7Win64Url,
          openxc7Tgz,
          'openXC7 Windows toolchain (nextpnr-xilinx, xc7frames2bit, prjxray-artix7)',
          emit
        );

        emit('[extract] Extracting nextpnr-xilinx, xc7frames2bit, Python 3.11 stdlib, and Artix-7 DB...');
        await fsp.rm(extractDir, { recursive: true, force: true });
        await fsp.mkdir(extractDir, { recursive: true });
        await runCommand('tar', [
          '-xzf',
          openxc7Tgz,
          '-C',
          extractDir,
          './bin',
          './lib/python3.11',
          './share/nextpnr/external/prjxray-db/artix7'
        ]);

        await copyDirRecursive(path.join(extractDir, 'bin'), binDir);

        const pyDest = path.join(TOOLCHAIN_ROOT, 'lib', 'python3.11');
        await fsp.rm(pyDest, { recursive: true, force: true });
        await fsp.mkdir(path.dirname(pyDest), { recursive: true });
        await fsp.rename(path.join(extractDir, 'lib', 'python3.11'), pyDest);

        const prjDest = path.join(dbDir, 'prjxray-artix7');
        await fsp.rm(prjDest, { recursive: true, force: true });
        await fsp.rename(path.join(extractDir, 'share', 'nextpnr', 'external', 'prjxray-db', 'artix7'), prjDest);

        await fsp.rm(extractDir, { recursive: true, force: true }).catch(() => {});
        await fsp.rm(openxc7Tgz, { force: true }).catch(() => {});
      }

      if (force || !before.checks.chipdb) {
        const chipdbTgz = path.join(TMP_DL_ROOT, `apio-xilinx-chipdb-xc7a35tcpg236-${TOOLCHAIN_SOURCES.openxc7Tag}.bin.tgz`);
        const chipExtract = path.join(TMP_DL_ROOT, 'extract-chipdb');
        await downloadFile(
          TOOLCHAIN_SOURCES.chipdbUrl,
          chipdbTgz,
          'Basys 3 chipdb (xc7a35tcpg236-1.bin)',
          emit
        );

        emit('[extract] Extracting Basys 3 Artix-7 chipdb...');
        await fsp.rm(chipExtract, { recursive: true, force: true });
        await fsp.mkdir(chipExtract, { recursive: true });
        await runCommand('tar', ['-xzf', chipdbTgz, '-C', chipExtract]);

        const rawBin = path.join(chipExtract, 'xc7a35tcpg236.bin');
        const targetBin = path.join(dbDir, 'xc7a35tcpg236-1.bin');
        if (!fs.existsSync(rawBin)) {
          throw new Error('Expected xc7a35tcpg236.bin inside chipdb archive.');
        }
        await fsp.rm(targetBin, { force: true }).catch(() => {});
        await fsp.rename(rawBin, targetBin);

        await fsp.rm(chipExtract, { recursive: true, force: true }).catch(() => {});
        await fsp.rm(chipdbTgz, { force: true }).catch(() => {});
      }

      if (force || !before.checks.nativeYosys) {
        await installNativeYosysAbc9({ emit });
      }

      if (force || !before.checks.basys3Jtag) {
        await buildBasys3JtagBinary({ emit });
      }

      if (force || !before.checks.openFPGALoader) {
        const loaderPath = path.join(binDir, 'openFPGALoader.exe');
        await downloadFile(
          TOOLCHAIN_SOURCES.openFpgaLoaderUrl,
          loaderPath,
          'openFPGALoader.exe (Basys 3 WinUSB fallback programmer)',
          emit
        );
      }

      const after = getToolchainInstallStatus();
      if (!after.ready) {
        return {
          ok: false,
          status: after,
          log,
          durationMs: Math.round(performance.now() - startTime),
          error: `Toolchain installation finished but components are still missing: ${after.missing.join(', ')}`
        };
      }

      emit('[SUCCESS] Basys 3 Vivado-free openXC7 toolchain installed in toolchain/basys3-win64/.');
      return {
        ok: true,
        alreadyInstalled: false,
        status: after,
        log,
        durationMs: Math.round(performance.now() - startTime)
      };
    } catch (err) {
      return {
        ok: false,
        status: getToolchainInstallStatus(),
        log,
        durationMs: Math.round(performance.now() - startTime),
        error: err?.message || String(err)
      };
    } finally {
      await fsp.rm(TMP_DL_ROOT, { recursive: true, force: true }).catch(() => {});
    }
  };

  _activeInstallPromise = run().finally(() => {
    _activeInstallPromise = null;
  });
  return _activeInstallPromise;
}

// Direct CLI execution
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const args = new Set(process.argv.slice(2));
  if (args.has('--check')) {
    const status = getToolchainInstallStatus();
    console.log(JSON.stringify(status, null, 2));
    process.exit(status.ready ? 0 : 1);
  } else {
    const force = args.has('--force');
    const res = await installBasys3Toolchain({
      force,
      onProgress: ({ message }) => console.log(message)
    });
    if (!res.ok) {
      console.error(`[ERROR] ${res.error}`);
      process.exit(1);
    }
  }
}
