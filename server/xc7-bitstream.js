/**
 * WEBverilog.FPGA — Vivado-Free Artix-7 (xc7a35tcpg236-1) Bitstream Builder & JTAG Flasher
 *
 * Uses strictly the self-contained native Windows toolchain bundled under
 * `toolchain/basys3-win64/` (zero AMD Vivado, zero Python, zero WSL, zero Docker):
 *   Stage 1 : yosys.exe (`synth_xilinx -flatten -abc9 -arch xc7`)
 *   Stage 2 : nextpnr-xilinx.exe (`--chipdb db/xc7a35tcpg236-1.bin`)
 *   Stage 3a: Pure Node.js `server/xc7-fasm2frames.js` (`.fasm` -> `.frames`)
 *   Stage 3b: xc7frames2bit.exe (`.frames` -> physical `.bit`)
 *   Flash   : basys3-jtag.exe (FTDI D2XX, zero Zadig) -> fallback openFPGALoader.exe (WinUSB)
 *
 * All temporary files live inside `PROJECT_ROOT/.tmp-work/` so Drive C is untouched.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assembleFasmToFrames } from './xc7-fasm2frames.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');
export const TMP_WORK_ROOT = path.join(PROJECT_ROOT, '.tmp-work');

export const BUNDLED_TOOLCHAIN_ROOT = path.join(PROJECT_ROOT, 'toolchain', 'basys3-win64');
export const BUNDLED_BIN_DIR = path.join(BUNDLED_TOOLCHAIN_ROOT, 'bin');
export const BUNDLED_YOSYS_DIR = path.join(BUNDLED_TOOLCHAIN_ROOT, 'yosys');
export const BUNDLED_YOSYS_BIN_DIR = path.join(BUNDLED_YOSYS_DIR, 'bin');
export const BUNDLED_DB_DIR = path.join(BUNDLED_TOOLCHAIN_ROOT, 'db');
export const BUNDLED_PRJXRAY_ARTIX7 = path.join(BUNDLED_DB_DIR, 'prjxray-artix7');
export const BUNDLED_CHIPDB = path.join(BUNDLED_DB_DIR, 'xc7a35tcpg236-1.bin');
export const BUNDLED_PART_YAML = path.join(BUNDLED_PRJXRAY_ARTIX7, 'xc7a35tcpg236-1', 'part.yaml');
export const BUNDLED_YOSYS_SHARE = path.join(BUNDLED_YOSYS_DIR, 'share', 'yosys');
export const BUNDLED_YOSYS_SHARE_LEGACY = path.join(BUNDLED_TOOLCHAIN_ROOT, 'share', 'yosys');
export const BUNDLED_PYTHON_STDLIB = path.join(BUNDLED_TOOLCHAIN_ROOT, 'lib', 'python3.11', 'encodings', '__init__.py');
export const BUNDLED_YOWASP_YOSYS = path.join(PROJECT_ROOT, 'node_modules', '@yowasp', 'yosys', 'gen', 'bundle.js');

function findOnPath(names = []) {
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const full = path.join(dir, name);
      try {
        const st = fs.statSync(full);
        if (st.isFile() && st.size > 0) return full;
      } catch {
        // ignore
      }
    }
  }
  return null;
}

export function getBundledBinaries() {
  const isWin = process.platform === 'win32';
  const ext = isWin ? '.exe' : '';
  const checkIn = (dir, name) => {
    const p = path.join(dir, `${name}${ext}`);
    try {
      const st = fs.statSync(p);
      return st.isFile() && st.size > 0 ? p : null;
    } catch {
      return null;
    }
  };
  const check = (name) => checkIn(BUNDLED_BIN_DIR, name);
  const nativeYosys = checkIn(BUNDLED_YOSYS_BIN_DIR, 'yosys')
    || check('yosys')
    || findOnPath(isWin ? ['yosys.exe', 'yosys.bat'] : ['yosys']);
  const nativeYosysAbc = checkIn(BUNDLED_YOSYS_BIN_DIR, 'yosys-abc')
    || check('yosys-abc')
    || (nativeYosys ? checkIn(path.dirname(nativeYosys), 'yosys-abc') : null);
  const openFPGALoader = check('openFPGALoader') || findOnPath(isWin ? ['openFPGALoader.exe'] : ['openFPGALoader']);
  return {
    yosys: nativeYosys,
    yosysAbc: nativeYosysAbc,
    yowaspYosys: fs.existsSync(BUNDLED_YOWASP_YOSYS) ? BUNDLED_YOWASP_YOSYS : null,
    nextpnrXilinx: check('nextpnr-xilinx'),
    xc7frames2bit: check('xc7frames2bit'),
    bitread: check('bitread'),
    basys3Jtag: check('basys3-jtag'),
    openFPGALoader,
    pythonHome: fs.existsSync(BUNDLED_PYTHON_STDLIB) ? BUNDLED_TOOLCHAIN_ROOT : null,
    chipdb: fs.existsSync(BUNDLED_CHIPDB) ? BUNDLED_CHIPDB : null,
    prjxrayDb: fs.existsSync(BUNDLED_PRJXRAY_ARTIX7) ? BUNDLED_PRJXRAY_ARTIX7 : null,
    partYaml: fs.existsSync(BUNDLED_PART_YAML) ? BUNDLED_PART_YAML : null,
    yosysShare: fs.existsSync(BUNDLED_YOSYS_SHARE)
      ? BUNDLED_YOSYS_SHARE
      : (fs.existsSync(BUNDLED_YOSYS_SHARE_LEGACY) ? BUNDLED_YOSYS_SHARE_LEGACY : null)
  };
}

export function isOpenXC7Ready() {
  const b = getBundledBinaries();
  return Boolean(
    (b.yosys || b.yowaspYosys) &&
    b.nextpnrXilinx &&
    b.xc7frames2bit &&
    b.chipdb &&
    b.prjxrayDb &&
    b.partYaml
  );
}

/**
 * Ensures `PROJECT_ROOT/.tmp-work` exists and creates a unique temp directory inside it.
 */
export async function createWorkspaceTempDir(prefix = 'work-') {
  await fsp.mkdir(TMP_WORK_ROOT, { recursive: true });
  return fsp.mkdtemp(path.join(TMP_WORK_ROOT, prefix));
}

function runTool(exePath, args, { cwd, timeoutMs = 180000, envExtra = {}, onLine } = {}) {
  return new Promise((resolve, reject) => {
    const exeDir = path.dirname(path.resolve(exePath));
    const isIsolatedYosys = exeDir.toLowerCase() === BUNDLED_YOSYS_BIN_DIR.toLowerCase();
    // Keep isolated native Yosys (MSYS2 POSIX libstdc++) separate from openXC7 bin (MCF libstdc++)
    const toolPathPrefix = isIsolatedYosys ? exeDir : `${exeDir}${path.delimiter}${BUNDLED_BIN_DIR}`;
    const env = {
      ...process.env,
      TMP: TMP_WORK_ROOT,
      TEMP: TMP_WORK_ROOT,
      PATH: `${toolPathPrefix}${path.delimiter}${process.env.PATH || ''}`,
      ...(!isIsolatedYosys && fs.existsSync(BUNDLED_PYTHON_STDLIB) ? { PYTHONHOME: BUNDLED_TOOLCHAIN_ROOT } : {}),
      ...envExtra
    };

    const child = spawn(exePath, args, {
      cwd,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const maxBytes = 8 * 1024 * 1024;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === 'win32' && child.pid) {
          spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore'
          });
        } else {
          child.kill('SIGKILL');
        }
      } catch {
        // Ignore kill race
      }
    }, timeoutMs);

    const handleChunk = (chunk, isErr) => {
      const text = chunk.toString('utf8');
      if (isErr) {
        if (stderr.length < maxBytes) stderr += text;
      } else {
        if (stdout.length < maxBytes) stdout += text;
      }
      if (typeof onLine === 'function') {
        for (const l of text.split(/\r?\n/)) {
          if (l.trim()) onLine(l);
        }
      }
    };

    child.stdout.on('data', (c) => handleChunk(c, false));
    child.stderr.on('data', (c) => handleChunk(c, true));

    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolve({ code: code ?? (timedOut ? 124 : 1), timedOut, stdout, stderr });
      }
    });
  });
}

/**
 * Translates AMD Vivado XDC syntax into `nextpnr-xilinx`-compatible XDC syntax:
 *   - `PULLUP TRUE`   -> `PULLTYPE PULLUP`
 *   - `PULLDOWN TRUE` -> `PULLTYPE PULLDOWN`
 *   - Keeps `PACKAGE_PIN`, `IOSTANDARD`, `DRIVE`, `SLEW`, and `create_clock`
 *   - Comments out Vivado-only directives (`[current_design]`, `set_false_path`, `BITSTREAM.*`, `CONFIG_*`)
 */
export function normalizeXdcForNextpnr(xdcText = '') {
  const out = [];
  for (const rawLine of String(xdcText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      out.push(rawLine);
      continue;
    }
    if (
      /\[current_design\]/i.test(line) ||
      /^set_false_path\b/i.test(line) ||
      /^set_property\s+(CFGBVS|CONFIG_VOLTAGE|CONFIG_MODE|BITSTREAM\.)/i.test(line)
    ) {
      out.push(`# (vivado-only) ${rawLine}`);
      continue;
    }
    let rewritten = rawLine
      .replace(/\bPULLUP\s+(TRUE|1)\b/gi, 'PULLTYPE PULLUP')
      .replace(/\bPULLDOWN\s+(TRUE|1)\b/gi, 'PULLTYPE PULLDOWN')
      .replace(/\bPULLUP\s+(FALSE|0)\b/gi, 'PULLTYPE NONE')
      .replace(/\bPULLDOWN\s+(FALSE|0)\b/gi, 'PULLTYPE NONE');
    out.push(rewritten);
  }
  return `${out.join('\n')}\n`;
}

/**
 * Verifies a generated Xilinx 7-Series `.bit` file structurally (header, sync word, IDCODE).
 */
export function inspectXilinxBitstreamBuffer(buf) {
  if (!buf || buf.length < 64) {
    return { valid: false, error: 'Bitstream buffer is too small.' };
  }
  const syncIdx = buf.indexOf(Buffer.from([0xAA, 0x99, 0x55, 0x66]));
  if (syncIdx < 0) {
    return { valid: false, error: 'Missing Xilinx 7-Series sync word 0xAA995566.' };
  }
  // Scan Type-1 write to IDCODE register (0x0C)
  let idcode = null;
  for (let pos = syncIdx + 4; pos + 4 <= buf.length; ) {
    const word = buf.readUInt32BE(pos);
    pos += 4;
    const pktType = (word >>> 29) & 0x7;
    if (pktType === 1) {
      const opcode = (word >>> 27) & 0x3;
      const reg = (word >>> 13) & 0x1F;
      const count = word & 0x7FF;
      if (opcode === 2 && reg === 0x0C && count === 1 && pos + 4 <= buf.length) {
        idcode = buf.readUInt32BE(pos);
        break;
      }
      pos += count * 4;
    } else if (pktType === 2) {
      const count = word & 0x07FFFFFF;
      pos += count * 4;
    }
  }
  const isBasys3 = idcode !== null && (idcode & 0x0FFFFFFF) === 0x0362D093;
  return {
    valid: true,
    syncOffset: syncIdx,
    idcode: idcode !== null ? `0x${idcode.toString(16).toUpperCase().padStart(8, '0')}` : null,
    isBasys3,
    sizeBytes: buf.length
  };
}

function parseOpenXC7Stats(yosysLog = '', nextpnrLog = '') {
  const fmaxAll = [...nextpnrLog.matchAll(/Max frequency for clock[^:]*:\s*([\d.]+)\s*MHz/gi)];
  const fmaxMatch = fmaxAll.length > 0 ? fmaxAll[fmaxAll.length - 1] : null;
  const lutMatch = nextpnrLog.match(/SLICE_LUTX:\s*(\d+)\s*\/\s*(\d+)/i);
  const ffMatch = nextpnrLog.match(/SLICE_FFX:\s*(\d+)\s*\/\s*(\d+)/i);
  const bram36Match = nextpnrLog.match(/RAMB36E1[^:]*:\s*(\d+)\s*\/\s*(\d+)/i);
  const bram18Match = nextpnrLog.match(/RAMB18E1[^:]*:\s*(\d+)\s*\/\s*(\d+)/i);

  const utilLines = ['=== openXC7 Basys 3 (xc7a35tcpg236-1) Utilization ==='];
  if (lutMatch) utilLines.push(`Slice LUTs : ${lutMatch[1]} / ${lutMatch[2]}`);
  if (ffMatch) utilLines.push(`Slice FFs  : ${ffMatch[1]} / ${ffMatch[2]}`);
  if (bram36Match) utilLines.push(`RAMB36E1   : ${bram36Match[1]} / ${bram36Match[2]}`);
  if (bram18Match) utilLines.push(`RAMB18E1   : ${bram18Match[1]} / ${bram18Match[2]}`);
  if (utilLines.length === 1 && yosysLog) {
    const statIdx = yosysLog.lastIndexOf('Printing statistics.');
    if (statIdx >= 0) {
      utilLines.push(yosysLog.slice(statIdx, statIdx + 1200).trim());
    }
  }

  const timingLines = ['=== openXC7 Static Timing Summary ==='];
  if (fmaxMatch) timingLines.push(`Max Clock Frequency : ${fmaxMatch[1]} MHz`);
  else timingLines.push('See build log for detailed timing estimates.');

  return {
    utilizationReport: utilLines.join('\n'),
    timingReport: timingLines.join('\n'),
    fmaxMhz: fmaxMatch ? Number(fmaxMatch[1]) : null
  };
}

/**
 * Generates a real physical Digilent Basys 3 (`xc7a35tcpg236-1`) `.bit` bitstream
 * using 100% open-source native Windows tools — ZERO Vivado required.
 */
export async function buildBasys3BitstreamOpenXC7({
  projectName = 'basys3_design',
  files = [],
  xdcText = '',
  topModule = '',
  onProgress = null,
  timeoutMs = 240000
} = {}) {
  const startTime = performance.now();
  const bins = getBundledBinaries();
  const log = [];
  const emit = (msg) => {
    const line = String(msg ?? '').trimEnd();
    if (!line) return;
    log.push(line);
    if (typeof onProgress === 'function') {
      onProgress({ stage: 'openxc7', message: line });
    }
  };

  if (!isOpenXC7Ready()) {
    const missing = Object.entries({
      'yosys (@yowasp/yosys or yosys.exe)': bins.yosys || bins.yowaspYosys,
      'nextpnr-xilinx.exe': bins.nextpnrXilinx,
      'xc7frames2bit.exe': bins.xc7frames2bit,
      'xc7a35tcpg236-1.bin': bins.chipdb,
      'prjxray-artix7': bins.prjxrayDb,
      'part.yaml': bins.partYaml
    })
      .filter(([, v]) => !v)
      .map(([k]) => k);
    return {
      ok: false,
      engine: 'openxc7-basys3',
      topModule: topModule || 'top',
      log,
      toolchainMissing: true,
      missingComponents: missing,
      durationMs: Math.round(performance.now() - startTime),
      error: `Bundled Basys 3 openXC7 toolchain is incomplete (missing: ${missing.join(', ')}). Click "Install Basys 3 Toolchain Now" or run "node scripts/install-basys3-toolchain.mjs" (or 1_CLICK_VIVADO_WEB.bat).`
    };
  }

  const stripBomLocal = (s) => {
    const str = String(s ?? '');
    return str.charCodeAt(0) === 0xfeff ? str.slice(1) : str;
  };
  const normalizedFiles = (Array.isArray(files) ? files : [])
    .filter((f) => f && f.path)
    .map((f) => {
      const safePath = stripBomLocal(f.path).replace(/\\/g, '/').replace(/^\/+/, '');
      const ext = path.posix.extname(safePath).toLowerCase();
      let type = String(f.type || '').toLowerCase().trim();
      if (!type) {
        if (ext === '.xdc') type = 'xdc';
        else if (/\.(mem|hex|mif|dat|coe|txt)$/i.test(safePath)) type = 'data';
        else if (/\.(xci|xcix|veo)$/i.test(safePath)) type = 'ip';
        else if (/(^|\/)(sim|tb|testbench)\//i.test(safePath) || /(^|[/_.-])(tb|testbench)([/_.-]|$)/i.test(path.posix.basename(safePath))) type = 'sim';
        else if (ext === '.vh' || ext === '.svh') type = 'header';
        else type = 'verilog';
      }
      return { path: safePath, type, content: stripBomLocal(f.content ?? f.code ?? f.text ?? '') };
    });
  const designFiles = normalizedFiles.filter(
    (f) => f.type !== 'sim' && f.type !== 'xdc' && f.type !== 'data' && f.type !== 'ip'
  );
  const dataFiles = normalizedFiles.filter((f) => f.type === 'data');
  const resolvedTop = stripBomLocal(topModule || '').trim() || 'top';

  if (designFiles.length === 0) {
    return {
      ok: false,
      engine: 'openxc7-basys3',
      topModule: resolvedTop,
      log,
      durationMs: Math.round(performance.now() - startTime),
      error: 'No synthesizable Verilog/SystemVerilog source files provided.'
    };
  }

  const tmpDir = await createWorkspaceTempDir('openxc7-');
  try {
    const synthEngineLabel = bins.yosys ? 'native yosys' : '@yowasp/yosys WASM';
    emit(`[1/4] Preparing openXC7 Basys 3 build for '${resolvedTop}' (xc7a35tcpg236-1, ${synthEngineLabel}, zero Vivado)...`);

    const readPaths = [];
    const includeDirs = new Set(['.']);
    for (const f of designFiles) {
      const safeRel = f.path;
      const dest = path.join(tmpDir, ...safeRel.split('/'));
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.writeFile(dest, f.content, 'utf8');
      const dir = path.posix.dirname(safeRel);
      if (dir && dir !== '.') includeDirs.add(dir);
      if (f.type !== 'header' && !/\.(vh|svh)$/i.test(safeRel)) {
        readPaths.push(safeRel);
      }
    }
    for (const df of dataFiles) {
      const safeRel = df.path;
      const dest = path.join(tmpDir, ...safeRel.split('/'));
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.writeFile(dest, df.content, 'utf8');
      const base = path.posix.basename(safeRel);
      if (base !== safeRel) {
        await fsp.writeFile(path.join(tmpDir, base), df.content, 'utf8');
      }
    }

    const rawXdc = stripBomLocal(xdcText || '').trim()
      || normalizedFiles.filter((f) => f.type === 'xdc').map((f) => f.content).join('\n\n');
    const nextpnrXdc = normalizeXdcForNextpnr(rawXdc);
    await fsp.writeFile(path.join(tmpDir, 'design.xdc'), nextpnrXdc, 'utf8');

    let yosysCombinedLog = '';
    const designJsonPath = path.join(tmpDir, 'design.json');

    // Stage 1: Artix-7 Synthesis (Native Yosys if present, else bundled @yowasp/yosys WASM)
    if (bins.yosys) {
      const incFlags = [...includeDirs].map((d) => `-I"${d}"`).join(' ');
      const readCmds = readPaths.map((p) => `read_verilog -sv ${incFlags} "${p}"`).join('\n');
      const runSynth = async (useAbc9) => {
        const flags = useAbc9 ? '-flatten -nowidelut -abc9 -family xc7' : '-flatten -nowidelut -family xc7';
        const ys = [
          readCmds,
          `synth_xilinx ${flags} -top ${resolvedTop}`,
          'stat -tech xilinx',
          'write_json design.json',
          ''
        ].join('\n');
        const ysPath = path.join(tmpDir, useAbc9 ? 'synth_abc9.ys' : 'synth_noabc9.ys');
        await fsp.writeFile(ysPath, ys, 'utf8');
        return runTool(bins.yosys, ['-s', path.basename(ysPath)], {
          cwd: tmpDir,
          timeoutMs: Math.min(timeoutMs, 180000),
          onLine: (l) => {
            if (/^(\d+\.|Executing|Warning:|ERROR:)/i.test(l.trim())) emit(`[yosys] ${l}`);
          }
        });
      };

      emit('[1/4] Running native Yosys synth_xilinx -flatten -nowidelut -abc9 -family xc7...');
      let yRes = await runSynth(true);
      if (yRes.code !== 0) {
        emit('[yosys] Retrying without -abc9 fallback...');
        yRes = await runSynth(false);
      }
      yosysCombinedLog = `${yRes.stdout}\n${yRes.stderr}`;
      if (yRes.code !== 0 || !fs.existsSync(designJsonPath)) {
        return {
          ok: false,
          engine: 'openxc7-basys3',
          projectName,
          topModule: resolvedTop,
          log,
          durationMs: Math.round(performance.now() - startTime),
          error: `Yosys synthesis failed (exit=${yRes.code}). Check build log.`
        };
      }
    } else {
      // Pure in-process @yowasp/yosys WebAssembly synthesis fallback (used when native yosys.exe is absent)
      emit('[1/4] Running @yowasp/yosys Artix-7 XC7 synthesis (in-process WASM fallback)...');
      const { runYosys } = await import('@yowasp/yosys');

      // Pad initial gate-to-$lut mapping to WIDTH=6 so Yosys `opt_lut` can pack multi-input 6-LUTs
      // in-process without needing an external yosys-abc binary.
      const GATE2LUT6_WASM_V = `
(* techmap_celltype = "$_NOT_" *)
module _90_lut_not (A, Y); input A; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'h5555555555555555)) _TECHMAP_REPLACE_ (.A({5'b0, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_BUF_" *)
module _90_lut_buf (A, Y); input A; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'hAAAAAAAAAAAAAAAA)) _TECHMAP_REPLACE_ (.A({5'b0, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_AND_" *)
module _90_lut_and (A, B, Y); input A, B; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'h8888888888888888)) _TECHMAP_REPLACE_ (.A({4'b0, B, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_NAND_" *)
module _90_lut_nand (A, B, Y); input A, B; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'h7777777777777777)) _TECHMAP_REPLACE_ (.A({4'b0, B, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_OR_" *)
module _90_lut_or (A, B, Y); input A, B; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'hEEEEEEEEEEEEEEEE)) _TECHMAP_REPLACE_ (.A({4'b0, B, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_NOR_" *)
module _90_lut_nor (A, B, Y); input A, B; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'h1111111111111111)) _TECHMAP_REPLACE_ (.A({4'b0, B, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_XOR_" *)
module _90_lut_xor (A, B, Y); input A, B; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'h6666666666666666)) _TECHMAP_REPLACE_ (.A({4'b0, B, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_XNOR_" *)
module _90_lut_xnor (A, B, Y); input A, B; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'h9999999999999999)) _TECHMAP_REPLACE_ (.A({4'b0, B, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_ANDNOT_" *)
module _90_lut_andnot (A, B, Y); input A, B; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'h2222222222222222)) _TECHMAP_REPLACE_ (.A({4'b0, B, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_ORNOT_" *)
module _90_lut_ornot (A, B, Y); input A, B; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'hBBBBBBBBBBBBBBBB)) _TECHMAP_REPLACE_ (.A({4'b0, B, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_MUX_" *)
module _90_lut_mux (A, B, S, Y); input A, B, S; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'hCACACACACACACACA)) _TECHMAP_REPLACE_ (.A({3'b0, S, B, A}), .Y(Y));
endmodule
(* techmap_celltype = "$_NMUX_" *)
module _90_lut_nmux (A, B, S, Y); input A, B, S; output Y;
  \\$lut #(.WIDTH(6), .LUT(64'h3535353535353535)) _TECHMAP_REPLACE_ (.A({3'b0, S, B, A}), .Y(Y));
endmodule
`.trim() + '\n';

      const putTree = (root, relPath, content) => {
        const parts = relPath.split('/').filter(Boolean);
        let cur = root;
        for (let i = 0; i < parts.length - 1; i += 1) {
          if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
          cur = cur[parts[i]];
        }
        if (parts.length > 0) cur[parts[parts.length - 1]] = content;
      };

      const vfs = { '__gate2lut.v': GATE2LUT6_WASM_V };
      for (const f of designFiles) putTree(vfs, f.path, f.content);
      for (const df of dataFiles) {
        putTree(vfs, df.path, df.content);
        const base = path.posix.basename(df.path);
        if (base !== df.path) vfs[base] = df.content;
      }

      const incFlags = [...includeDirs].map((d) => `-I${d}`).join(' ');
      const wasmScript = [
        ...readPaths.map((p) => `read_verilog -sv ${incFlags} ${p}`),
        `synth_xilinx -flatten -nowidelut -family xc7 -top ${resolvedTop} -run :map_luts`,
        'simplemap',
        'techmap -map __gate2lut.v',
        'opt_lut',
        'opt_lut',
        'opt_lut',
        'clean',
        'techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=6',
        'xilinx_dffopt',
        'opt_lut_ins -tech xilinx',
        `synth_xilinx -flatten -nowidelut -family xc7 -top ${resolvedTop} -run finalize:edif`,
        'stat -tech xilinx',
        'write_json design.json'
      ].join('; ');

      const decOut = new TextDecoder();
      const decErr = new TextDecoder();
      let yOut = '';
      let yErr = '';
      let carry = '';
      try {
        const outFiles = await runYosys(['-p', wasmScript], vfs, {
          stdout: (chunk) => {
            if (!chunk) return;
            const txt = typeof chunk === 'string' ? chunk : decOut.decode(chunk, { stream: true });
            yOut += txt;
            carry += txt;
            const lines = carry.split(/\r?\n/);
            carry = lines.pop() || '';
            for (const l of lines) {
              if (/^(\d+\.|Executing|Warning:|ERROR:)/i.test(l.trim())) emit(`[yosys-wasm] ${l}`);
            }
          },
          stderr: (chunk) => {
            if (!chunk) return;
            const txt = typeof chunk === 'string' ? chunk : decErr.decode(chunk, { stream: true });
            yErr += txt;
          }
        });
        if (carry.trim() && /^(\d+\.|Executing|Warning:|ERROR:)/i.test(carry.trim())) {
          emit(`[yosys-wasm] ${carry}`);
        }
        yosysCombinedLog = `${yOut}\n${yErr}`;
        const jsonPayload = outFiles?.['design.json'];
        if (!jsonPayload) {
          return {
            ok: false,
            engine: 'openxc7-basys3',
            projectName,
            topModule: resolvedTop,
            log,
            durationMs: Math.round(performance.now() - startTime),
            error: '@yowasp/yosys synthesis did not emit design.json. Check build log.'
          };
        }
        await fsp.writeFile(designJsonPath, jsonPayload);
      } catch (err) {
        yosysCombinedLog = `${yOut}\n${yErr}`;
        const errLine = yosysCombinedLog
          .split(/\r?\n/)
          .find((l) => /\bERROR:/i.test(l));
        if (errLine) emit(`[yosys-wasm] ${errLine}`);
        return {
          ok: false,
          engine: 'openxc7-basys3',
          projectName,
          topModule: resolvedTop,
          log,
          durationMs: Math.round(performance.now() - startTime),
          error: errLine || `Yosys WASM synthesis failed: ${err?.message || String(err)}`
        };
      }
    }

    // Stage 2: nextpnr-xilinx Place & Route
    emit('[2/4] Running nextpnr-xilinx Place & Route (xc7a35tcpg236-1)...');
    const pnrRes = await runTool(
      bins.nextpnrXilinx,
      [
        '--chipdb', bins.chipdb,
        '--xdc', 'design.xdc',
        '--json', 'design.json',
        '--fasm', 'design.fasm'
      ],
      {
        cwd: tmpDir,
        timeoutMs: Math.min(timeoutMs, 180000),
        onLine: (l) => {
          if (/Info:|Warning:|ERROR:|Max frequency|SLICE_LUTX|SLICE_FFX|RAMB/i.test(l)) {
            emit(`[nextpnr] ${l}`);
          }
        }
      }
    );
    if (pnrRes.code !== 0 || !fs.existsSync(path.join(tmpDir, 'design.fasm'))) {
      return {
        ok: false,
        engine: 'openxc7-basys3',
        projectName,
        topModule: resolvedTop,
        log,
        durationMs: Math.round(performance.now() - startTime),
        error: `nextpnr-xilinx place & route failed (exit=${pnrRes.code}).`
      };
    }

    // Stage 3a: Pure Node.js FASM -> Frames
    emit('[3/4] Assembling FASM -> Project X-Ray frames (pure Node.js)...');
    const fasmText = await fsp.readFile(path.join(tmpDir, 'design.fasm'), 'utf8');
    const fasmResult = assembleFasmToFrames({
      fasmText,
      dbRoot: bins.prjxrayDb,
      part: 'xc7a35tcpg236-1',
      sparse: false
    });
    const framesPath = path.join(tmpDir, 'design.frames');
    await fsp.writeFile(framesPath, fasmResult.framesText, 'utf8');
    emit(`[fasm2frames] Generated ${fasmResult.frameCount} frames (${fasmResult.setBitCount} set bits).`);

    // Stage 3b: xc7frames2bit -> Physical .bit
    const bitFilename = `${resolvedTop}.bit`;
    const bitPath = path.join(tmpDir, bitFilename);
    emit(`[4/4] Packing Artix-7 bitstream ${bitFilename} with xc7frames2bit...`);
    const fbRes = await runTool(
      bins.xc7frames2bit,
      [
        '--part_file', bins.partYaml,
        '--part_name', 'xc7a35tcpg236-1',
        '--frm_file', framesPath,
        '--output_file', bitPath
      ],
      { cwd: tmpDir, timeoutMs: 60000 }
    );
    if (fbRes.code !== 0 || !fs.existsSync(bitPath)) {
      emit(fbRes.stderr || fbRes.stdout);
      return {
        ok: false,
        engine: 'openxc7-basys3',
        projectName,
        topModule: resolvedTop,
        log,
        durationMs: Math.round(performance.now() - startTime),
        error: `xc7frames2bit failed (exit=${fbRes.code}).`
      };
    }

    const bitBuf = await fsp.readFile(bitPath);
    const check = inspectXilinxBitstreamBuffer(bitBuf);
    if (!check.valid) {
      return {
        ok: false,
        engine: 'openxc7-basys3',
        projectName,
        topModule: resolvedTop,
        log,
        durationMs: Math.round(performance.now() - startTime),
        error: `Generated bitstream failed structural check: ${check.error}`
      };
    }

    const stats = parseOpenXC7Stats(yosysCombinedLog, `${pnrRes.stdout}\n${pnrRes.stderr}`);
    emit(`[SUCCESS] Built ${bitFilename} (${bitBuf.length} bytes, IDCODE=${check.idcode || 'n/a'}) with zero Vivado!`);

    return {
      ok: true,
      engine: 'openxc7-basys3',
      projectName,
      topModule: resolvedTop,
      bitFilename,
      bitSizeBytes: bitBuf.length,
      bitBase64: bitBuf.toString('base64'),
      idcode: check.idcode,
      isBasys3: check.isBasys3,
      utilizationReport: stats.utilizationReport,
      timingReport: stats.timingReport,
      fmaxMhz: stats.fmaxMhz,
      log,
      durationMs: Math.round(performance.now() - startTime)
    };
  } catch (err) {
    return {
      ok: false,
      engine: 'openxc7-basys3',
      projectName,
      topModule: resolvedTop,
      log,
      durationMs: Math.round(performance.now() - startTime),
      error: err?.message || 'Unexpected error during openXC7 bitstream build.'
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Probes whether a physical Digilent Basys 3 board is connected (no Vivado needed).
 * Tries zero-Zadig FTDI D2XX first (`basys3-jtag.exe`), then WinUSB (`openFPGALoader.exe`).
 */
export async function detectPhysicalBasys3() {
  const bins = getBundledBinaries();
  const attempts = [];

  if (bins.basys3Jtag) {
    try {
      const res = await runTool(bins.basys3Jtag, ['--detect', '--json'], { timeoutMs: 8000 });
      const line = res.stdout.trim().split(/\r?\n/).reverse().find((l) => l.startsWith('{'));
      if (line) {
        const parsed = JSON.parse(line);
        attempts.push({ tool: 'basys3-jtag', ...parsed });
        if (parsed.detected) {
          return {
            ok: true,
            connected: true,
            driver: 'ftd2xx',
            engine: 'basys3-jtag-d2xx',
            idcode: parsed.idcode || null,
            serial: parsed.serial || null,
            description: parsed.description || 'Digilent Basys 3',
            message: `Digilent Basys 3 detected via FTDI D2XX (${parsed.idcode || 'xc7a35t'}).`
          };
        }
      }
    } catch (err) {
      attempts.push({ tool: 'basys3-jtag', error: err?.message || String(err) });
    }
  }

  if (bins.openFPGALoader) {
    try {
      const res = await runTool(bins.openFPGALoader, ['--detect', '-b', 'basys3'], { timeoutMs: 8000 });
      const out = `${res.stdout}\n${res.stderr}`.trim();
      const found = res.code === 0 && /0x0?362d093|xc7a35t/i.test(out);
      attempts.push({ tool: 'openFPGALoader', code: res.code, output: out.slice(0, 400) });
      if (found) {
        return {
          ok: true,
          connected: true,
          driver: 'winusb',
          engine: 'openFPGALoader',
          idcode: '0x0362D093',
          message: 'Digilent Basys 3 detected via openFPGALoader (WinUSB).'
        };
      }
    } catch (err) {
      attempts.push({ tool: 'openFPGALoader', error: err?.message || String(err) });
    }
  }

  return {
    ok: true,
    connected: false,
    driver: 'none',
    engine: null,
    idcode: null,
    message: 'No physical Digilent Basys 3 detected. Plug in the micro-USB cable (J4) and turn the board power switch ON.',
    attempts
  };
}

/**
 * Flashes a `.bit` bitstream into physical Digilent Basys 3 SRAM (no Vivado needed).
 *   1. Tries `basys3-jtag.exe` (zero-Zadig FTDI D2XX — keeps UART COM port intact!)
 *   2. Falls back automatically to `openFPGALoader.exe -b basys3` (WinUSB / Zadig).
 */
export async function flashPhysicalBasys3({
  bitBase64 = '',
  bitFilename = 'design.bit',
  freqHz = 6_000_000,
  onProgress = null,
  timeoutMs = 90000
} = {}) {
  const startTime = performance.now();
  const bins = getBundledBinaries();
  const log = [];
  const emit = (msg) => {
    const line = String(msg ?? '').trimEnd();
    if (!line) return;
    log.push(line);
    if (typeof onProgress === 'function') {
      onProgress({ stage: 'basys3-flash', message: line });
    }
  };

  const cleanB64 = String(bitBase64 || '').replace(/\s+/g, '');
  if (!cleanB64) {
    return {
      ok: false,
      engine: 'none',
      log,
      durationMs: Math.round(performance.now() - startTime),
      error: 'Missing bitstream data (bitBase64).'
    };
  }
  const bitBuf = Buffer.from(cleanB64, 'base64');
  const check = inspectXilinxBitstreamBuffer(bitBuf);
  if (!check.valid) {
    return {
      ok: false,
      engine: 'none',
      log,
      durationMs: Math.round(performance.now() - startTime),
      error: `Invalid bitstream: ${check.error}`
    };
  }

  const safeName = path.posix.basename(String(bitFilename || 'design.bit').replace(/\\/g, '/'))
    .replace(/[^A-Za-z0-9._-]/g, '_') || 'design.bit';
  const tmpDir = await createWorkspaceTempDir('flash-');
  const bitPath = path.join(tmpDir, safeName.toLowerCase().endsWith('.bit') ? safeName : `${safeName}.bit`);

  try {
    await fsp.writeFile(bitPath, bitBuf);

    // Tier 1: Zero-Zadig FTDI D2XX flasher (basys3-jtag.exe)
    if (bins.basys3Jtag) {
      emit(`[JTAG] Attempting zero-Zadig FTDI D2XX flash of ${safeName} (${bitBuf.length} bytes)...`);
      const res = await runTool(
        bins.basys3Jtag,
        ['--flash', bitPath, '--freq', String(freqHz)],
        { cwd: tmpDir, timeoutMs, onLine: (l) => emit(`[basys3-jtag] ${l}`) }
      );
      const line = res.stdout.trim().split(/\r?\n/).reverse().find((l) => l.startsWith('{'));
      if (line) {
        try {
          const parsed = JSON.parse(line);
          if (res.code === 0 && parsed.ok) {
            return {
              ok: true,
              engine: 'basys3-jtag-d2xx',
              driver: 'ftd2xx',
              idcode: parsed.idcode || check.idcode,
              done: Boolean(parsed.done),
              bytes: bitBuf.length,
              log,
              durationMs: Math.round(performance.now() - startTime),
              error: null
            };
          }
          emit(`[basys3-jtag] ${parsed.error || `exit=${res.code}`}`);
        } catch {
          // ignore malformed JSON
        }
      }
    }

    // Tier 2: openFPGALoader (WinUSB fallback)
    if (bins.openFPGALoader) {
      emit('[JTAG] Trying openFPGALoader (-b basys3) fallback...');
      const res = await runTool(
        bins.openFPGALoader,
        ['-b', 'basys3', bitPath],
        { cwd: tmpDir, timeoutMs, onLine: (l) => emit(`[openFPGALoader] ${l}`) }
      );
      if (res.code === 0) {
        return {
          ok: true,
          engine: 'openFPGALoader',
          driver: 'winusb',
          idcode: check.idcode,
          done: true,
          bytes: bitBuf.length,
          log,
          durationMs: Math.round(performance.now() - startTime),
          error: null
        };
      }
    }

    return {
      ok: false,
      engine: 'none',
      driver: 'none',
      done: false,
      bytes: bitBuf.length,
      log,
      durationMs: Math.round(performance.now() - startTime),
      error: 'Could not flash physical Basys 3. Verify the micro-USB cable (J4) is plugged in, board power is ON, and JP1 is set to JTAG.',
      hint: 'Your PC uses standard FTDI drivers (no Zadig needed for basys3-jtag). If another tool replaced the driver with WinUSB, openFPGALoader will automatically be used.'
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
