/**
 * WEBverilog.FPGA — Vivado Hardware Manager Pro Debug Studio (Patch v2025.6.0)
 * File: public/js/hardware/hardware-debug-studio.js
 *
 * Authentic AMD Vivado Hardware Manager split-pane Debug Studio:
 *  - Left Panel (~210px): Live Hardware Target Device Tree
 *      localhost:3121 -> xilinx_tcf / Digilent Basys 3 (210183A) -> xc7a35t_0
 *        - hw_ila_1  (Real Triggered Integrated Logic Analyzer)
 *        - hw_vio_1  (Virtual Input / Output Live Probes)
 *        - XADC      (System Monitor: Die Temp, VCCINT/AUX/BRAM + 4x JXADC Sliders)
 *        - s25fl032p-spi-x1_x2_x4 (32 Mb QSPI Flash .mcs Auto-Boot)
 *        - USB-HID / PS2 (J2 — C17/B17 Set-2 Keyboard Injector)
 *      + Physical Basys 3 (Vivado CLI) Build Real .bit / Flash Real Board actions
 *  - Right Panel: 5 Interactive Hardware Debug Dashboards
 *
 * Universal ES Module: zero top-level DOM/window access (safe to import in Node.js ESM).
 */

const STYLE_ELEMENT_ID = 'vhds-styles';
const ILA_DEPTH = 256;
const XADC_HISTORY_LEN = 60;
const MAX_DISPLAY_CHANNELS = 8;

const BUILTIN_CHANNELS = [
  { name: 'led[15:0]', width: 16, builtin: 'led' },
  { name: 'sw[15:0]',  width: 16, builtin: 'sw' },
  { name: 'btn[4:0]',  width: 5,  builtin: 'btn' },
  { name: 'seg[6:0]',  width: 7,  builtin: 'seg' },
  { name: 'an[3:0]',   width: 4,  builtin: 'an' },
];

const JXADC_CHANNELS = [
  { idx: 0, name: 'VAUX6',  pins: 'J3 / K3',  label: 'VAUX6 (J3)' },
  { idx: 1, name: 'VAUX14', pins: 'L3 / M3',  label: 'VAUX14 (L3)' },
  { idx: 2, name: 'VAUX7',  pins: 'M2 / M1',  label: 'VAUX7 (M2)' },
  { idx: 3, name: 'VAUX15', pins: 'N2 / N1',  label: 'VAUX15 (N2)' },
];

// Authentic IBM PS/2 Set-2 Make Scancodes
const PS2_SET2_MAP = {
  '0': 0x45, '1': 0x16, '2': 0x1E, '3': 0x26, '4': 0x25,
  '5': 0x2E, '6': 0x36, '7': 0x3D, '8': 0x3E, '9': 0x46,
  A: 0x1C, B: 0x32, C: 0x21, D: 0x23, E: 0x24, F: 0x2B,
  G: 0x34, H: 0x33, I: 0x43, J: 0x3B, K: 0x42, L: 0x4B,
  M: 0x3A, N: 0x31, O: 0x44, P: 0x4D, Q: 0x15, R: 0x2D,
  S: 0x1B, T: 0x2C, U: 0x3C, V: 0x2A, W: 0x1D, X: 0x22,
  Y: 0x35, Z: 0x1A,
  UP: 0x75, DN: 0x72, LT: 0x6B, RT: 0x74,
  ARROWUP: 0x75, ARROWDOWN: 0x72, ARROWLEFT: 0x6B, ARROWRIGHT: 0x74,
  ENTER: 0x5A, SPACE: 0x29, ' ': 0x29, ESC: 0x76, ESCAPE: 0x76,
  BS: 0x66, BACKSPACE: 0x66, TAB: 0x0D,
};

const PS2_KEYPAD_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const PS2_KEYPAD_HEX = ['A', 'B', 'C', 'D', 'E', 'F'];
const PS2_KEYPAD_WASD = ['W', 'A', 'S', 'D'];
const PS2_KEYPAD_NAV = ['UP', 'DN', 'LT', 'RT'];
const PS2_KEYPAD_CTRL = ['ENTER', 'SPACE', 'ESC'];

/* ============================================================================
 * Pure Utility & Exported Trigger / VCD Engine Functions (Unit-Testable)
 * ========================================================================== */

function normalizeTriggerOp(rawOp) {
  const s = String(rawOp || '==').trim();
  const upper = s.toUpperCase();
  if (upper === '==' || upper === 'EQ') return '==';
  if (upper === '!=' || upper === 'NE' || upper === 'NEQ') return '!=';
  if (upper === '>' || upper === 'GT') return '>';
  if (upper === '<' || upper === 'LT') return '<';
  if (upper === '>=' || upper === 'GE') return '>=';
  if (upper === '<=' || upper === 'LE') return '<=';
  if (upper === 'R' || upper.startsWith('R ') || upper === 'RISING' || upper === 'POSEDGE') return 'R';
  if (upper === 'F' || upper.startsWith('F ') || upper === 'FALLING' || upper === 'NEGEDGE') return 'F';
  if (upper === 'B' || upper.startsWith('B ') || upper === 'BOTH' || upper === 'ANY' || upper === 'EDGE') return 'B';
  return '==';
}

function toUnsignedNumeric(val) {
  if (typeof val === 'bigint') return Number(val & 0xffffffffn) >>> 0;
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? (n >>> 0) : Math.trunc(n);
}

/**
 * Evaluate a single ILA hardware trigger comparator step.
 *
 * Supported operators:
 *  - '==' : curVal === targetVal
 *  - '!=' : curVal !== targetVal
 *  - '>'  : curVal > targetVal
 *  - '<'  : curVal < targetVal
 *  - 'R'  : Rising transition (prevVal !== null/undefined && curVal > prevVal)
 *  - 'F'  : Falling transition (prevVal !== null/undefined && curVal < prevVal)
 *  - 'B'  : Both / Any change (prevVal !== null/undefined && curVal !== prevVal)
 *
 * @param {number|null|undefined} prevVal
 * @param {number} curVal
 * @param {{ op: string, targetVal?: number }} condition
 * @returns {boolean}
 */
export function evaluateIlaTrigger(prevVal, curVal, { op = '==', targetVal = 0 } = {}) {
  const normOp = normalizeTriggerOp(op);
  const cur = toUnsignedNumeric(curVal);
  const target = toUnsignedNumeric(targetVal);
  const hasPrev = prevVal !== null && prevVal !== undefined && !Number.isNaN(Number(prevVal));
  const prev = hasPrev ? toUnsignedNumeric(prevVal) : 0;

  switch (normOp) {
    case '==': return cur === target;
    case '!=': return cur !== target;
    case '>':  return cur > target;
    case '<':  return cur < target;
    case '>=': return cur >= target;
    case '<=': return cur <= target;
    case 'R':  return hasPrev && cur > prev;
    case 'F':  return hasPrev && cur < prev;
    case 'B':  return hasPrev && cur !== prev;
    default:   return false;
  }
}

function encodeVcdId(index) {
  // Printable ASCII '!' (33) through '~' (126) -> 94 symbols
  const base = 94;
  let n = index;
  let id = '';
  do {
    id = String.fromCharCode(33 + (n % base)) + id;
    n = Math.floor(n / base) - 1;
  } while (n >= 0);
  return id;
}

function sanitizeVcdSignalDef(rawName, width) {
  const str = String(rawName || 'sig').trim();
  const baseRaw = str.replace(/\[[^\]]*\]/g, '').trim() || 'sig';
  const safeBase = baseRaw.replace(/[^a-zA-Z0-9_.$]/g, '_');
  const w = Math.max(1, Math.min(64, Math.floor(Number(width) || 1)));
  return {
    baseName: safeBase,
    width: w,
    declSuffix: w > 1 ? ` [${w - 1}:0]` : '',
  };
}

function formatVcdBinaryValue(val, width) {
  const w = Math.max(1, Math.floor(Number(width) || 1));
  if (w === 1) {
    return (toUnsignedNumeric(val) & 1) ? '1' : '0';
  }
  let big;
  if (typeof val === 'bigint') {
    big = val < 0n ? 0n : val;
  } else {
    const n = Number(val);
    big = Number.isFinite(n) && n > 0 ? BigInt(Math.floor(n)) : 0n;
  }
  const mask = (1n << BigInt(w)) - 1n;
  const bin = (big & mask).toString(2).padStart(w, '0');
  return 'b' + bin;
}

/**
 * Export captured ILA channels & samples into a standards-compliant IEEE-1364 VCD string.
 *
 * Accepts flexible `samples` formats:
 *  - Channel-major: `samples[channelIdx][sampleIdx]` (Array<Array<number>|TypedArray>)
 *  - Sample-major objects: `samples[sampleIdx][channel.name]` (Array<Record<string, number>>)
 *  - Sample-major rows: `samples[sampleIdx][channelIdx]` when `samples.length === cycleStamps.length`
 *
 * @param {{
 *   channels: Array<{ name: string, width?: number, buffer?: ArrayLike<number>, samples?: ArrayLike<number> }>,
 *   samples?: Array<any>,
 *   cycleStamps?: ArrayLike<number>,
 *   timescale?: string,
 *   moduleName?: string
 * }} opts
 * @returns {string}
 */
export function exportIlaSamplesToVcd({
  channels = [],
  samples = [],
  cycleStamps = [],
  timescale = '10ns',
  moduleName = 'hw_ila_1',
} = {}) {
  const safeChannels = Array.isArray(channels) ? channels : [];
  const safeScope = String(moduleName || 'hw_ila_1').replace(/[^a-zA-Z0-9_]/g, '_') || 'hw_ila_1';
  const safeTimescale = String(timescale || '10ns').trim() || '10ns';

  // Resolve sample accessor & sample count across supported shapes
  let sampleCount = 0;
  let getSampleVal = () => 0;

  if (Array.isArray(samples) && samples.length > 0) {
    const first = samples[0];
    const firstIsArrayLike = Array.isArray(first) || ArrayBuffer.isView(first);

    if (!firstIsArrayLike && typeof first === 'object' && first !== null) {
      // Sample-major array of objects: [{ 'led[15:0]': 1, ... }, ...]
      sampleCount = samples.length;
      getSampleVal = (chIdx, sIdx) => {
        const chName = safeChannels[chIdx]?.name;
        const row = samples[sIdx];
        if (!row || !chName) return 0;
        return row[chName] ?? 0;
      };
    } else if (firstIsArrayLike) {
      const stampsLen = cycleStamps ? cycleStamps.length : 0;
      const isSampleMajorRows =
        stampsLen > 0 &&
        samples.length === stampsLen &&
        samples.length !== safeChannels.length &&
        first.length === safeChannels.length;

      if (isSampleMajorRows) {
        sampleCount = samples.length;
        getSampleVal = (chIdx, sIdx) => samples[sIdx]?.[chIdx] ?? 0;
      } else {
        // Channel-major: samples[chIdx][sIdx]
        sampleCount = first.length || 0;
        for (let c = 1; c < samples.length; c++) {
          const len = samples[c]?.length || 0;
          if (len < sampleCount) sampleCount = len;
        }
        getSampleVal = (chIdx, sIdx) => samples[chIdx]?.[sIdx] ?? 0;
      }
    }
  } else if (safeChannels.length > 0) {
    // Fallback: channel objects carry .samples or .buffer directly
    const buf0 = safeChannels[0]?.samples || safeChannels[0]?.buffer;
    if (buf0 && typeof buf0.length === 'number') {
      sampleCount = buf0.length;
      getSampleVal = (chIdx, sIdx) => {
        const b = safeChannels[chIdx]?.samples || safeChannels[chIdx]?.buffer;
        return b ? (b[sIdx] ?? 0) : 0;
      };
    }
  }

  if (cycleStamps && cycleStamps.length > 0 && sampleCount > cycleStamps.length) {
    sampleCount = cycleStamps.length;
  }

  const lines = [];
  lines.push('$date');
  lines.push(`   ${new Date().toISOString()}`);
  lines.push('$end');
  lines.push('$version');
  lines.push('   WEBverilog.FPGA Vivado Hardware Manager hw_ila_1');
  lines.push('$end');
  lines.push(`$timescale ${safeTimescale} $end`);
  lines.push(`$scope module ${safeScope} $end`);

  const chMeta = safeChannels.map((ch, idx) => {
    const id = encodeVcdId(idx);
    const def = sanitizeVcdSignalDef(ch?.name || `probe_${idx}`, ch?.width || 1);
    lines.push(`$var wire ${def.width} ${id} ${def.baseName}${def.declSuffix} $end`);
    return { id, width: def.width };
  });

  lines.push('$upscope $end');
  lines.push('$enddefinitions $end');

  if (sampleCount <= 0 || chMeta.length === 0) {
    lines.push('#0');
    lines.push('$dumpvars');
    for (const m of chMeta) {
      const zeroStr = formatVcdBinaryValue(0, m.width);
      lines.push(m.width === 1 ? `${zeroStr}${m.id}` : `${zeroStr} ${m.id}`);
    }
    lines.push('$end');
    return lines.join('\n') + '\n';
  }

  // Normalize timestamps to monotonic non-negative integers starting relative to sample 0
  const rawBase = cycleStamps && cycleStamps.length > 0 && Number.isFinite(Number(cycleStamps[0]))
    ? Math.floor(Number(cycleStamps[0]))
    : 0;
  let lastTimestamp = 0;

  const prevEncoded = new Array(chMeta.length);

  // Sample 0 -> #0 + $dumpvars
  lines.push('#0');
  lines.push('$dumpvars');
  for (let c = 0; c < chMeta.length; c++) {
    const encoded = formatVcdBinaryValue(getSampleVal(c, 0), chMeta[c].width);
    prevEncoded[c] = encoded;
    lines.push(chMeta[c].width === 1 ? `${encoded}${chMeta[c].id}` : `${encoded} ${chMeta[c].id}`);
  }
  lines.push('$end');

  // Subsequent samples
  for (let s = 1; s < sampleCount; s++) {
    let t = s;
    if (cycleStamps && s < cycleStamps.length && Number.isFinite(Number(cycleStamps[s]))) {
      const rel = Math.floor(Number(cycleStamps[s])) - rawBase;
      t = rel > lastTimestamp ? rel : lastTimestamp + 1;
    } else if (t <= lastTimestamp) {
      t = lastTimestamp + 1;
    }

    const changes = [];
    for (let c = 0; c < chMeta.length; c++) {
      const encoded = formatVcdBinaryValue(getSampleVal(c, s), chMeta[c].width);
      if (encoded !== prevEncoded[c]) {
        prevEncoded[c] = encoded;
        changes.push(chMeta[c].width === 1 ? `${encoded}${chMeta[c].id}` : `${encoded} ${chMeta[c].id}`);
      }
    }

    if (changes.length > 0 || s === sampleCount - 1) {
      lines.push(`#${t}`);
      for (const chLine of changes) {
        lines.push(chLine);
      }
      lastTimestamp = t;
    }
  }

  return lines.join('\n') + '\n';
}

/* ============================================================================
 * Formatting & Parsing Helpers
 * ========================================================================== */

function formatHex(val, widthBits = 16) {
  const digits = Math.max(1, Math.ceil((Number(widthBits) || 1) / 4));
  const u = toUnsignedNumeric(val);
  return '0x' + u.toString(16).toUpperCase().padStart(digits, '0');
}

function formatByRadix(val, widthBits, radix) {
  const w = Math.max(1, Math.min(32, Number(widthBits) || 1));
  const mask = w >= 32 ? 0xffffffff : ((1 << w) - 1);
  const u = (toUnsignedNumeric(val) & mask) >>> 0;

  switch (radix) {
    case 'bin':
      return '0b' + u.toString(2).padStart(w, '0');
    case 'udec':
      return String(u);
    case 'ascii': {
      const byte = u & 0xff;
      if (byte >= 32 && byte <= 126) {
        return `'${String.fromCharCode(byte)}' (0x${byte.toString(16).toUpperCase().padStart(2, '0')})`;
      }
      return `. (0x${byte.toString(16).toUpperCase().padStart(2, '0')})`;
    }
    case 'hex':
    default:
      return formatHex(u, w);
  }
}

function parseNumericInput(raw) {
  const clean = String(raw ?? '').trim().replace(/_/g, '');
  if (!clean) return null;

  // Verilog literal: 16'h00A5, 8'b1010_0101, 4'd12
  const vHex = clean.match(/^\d*'h([0-9a-fA-F]+)$/i);
  if (vHex) return parseInt(vHex[1], 16) >>> 0;
  const vBin = clean.match(/^\d*'b([01]+)$/i);
  if (vBin) return parseInt(vBin[1], 2) >>> 0;
  const vDec = clean.match(/^\d*'d([0-9]+)$/i);
  if (vDec) return parseInt(vDec[1], 10) >>> 0;

  if (/^0x[0-9a-fA-F]+$/i.test(clean)) return parseInt(clean.slice(2), 16) >>> 0;
  if (/^0b[01]+$/i.test(clean)) return parseInt(clean.slice(2), 2) >>> 0;
  if (/^[0-9]+$/.test(clean)) return parseInt(clean, 10) >>> 0;
  if (/^[0-9a-fA-F]+$/.test(clean)) return parseInt(clean, 16) >>> 0;
  return null;
}

function popcount32(x) {
  let v = x >>> 0;
  let c = 0;
  while (v) {
    v &= (v - 1);
    c++;
  }
  return c;
}

function triggerFileDownload(content, filename, mimeType = 'text/plain;charset=utf-8') {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return;
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ }
    }, 1500);
  } catch (_) {
    // Ignore in restricted environments
  }
}

/* ============================================================================
 * Lazy Scoped CSS Injection (Light + Dark Vivado Theme Support)
 * ========================================================================== */

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .vhds-root {
      --vhds-bg: var(--viv-bg-panel, #ffffff);
      --vhds-bg-alt: var(--viv-bg-panel-alt, #f6f8fb);
      --vhds-header: var(--viv-bg-panel-header, #e6e9ef);
      --vhds-subbar: var(--viv-bg-panel-subbar, #f1f3f7);
      --vhds-border: var(--viv-border, #cfd5df);
      --vhds-border-subtle: var(--viv-border-subtle, #e2e6ee);
      --vhds-text: var(--viv-text-primary, #181c24);
      --vhds-text-sec: var(--viv-text-secondary, #475467);
      --vhds-text-muted: var(--viv-text-muted, #667085);
      --vhds-input-bg: var(--viv-bg-input, #ffffff);
      --vhds-hover: var(--viv-bg-row-hover, #eaf2ff);
      --vhds-selected: var(--viv-bg-row-selected, #d6e7ff);
      --vhds-accent: var(--viv-accent, #1d6fd8);
      --vhds-green: var(--viv-green-ok, #16a34a);
      --vhds-green-bg: var(--viv-green-bg, #e6f7ec);
      --vhds-amber: var(--viv-amber-warn, #d97706);
      --vhds-amber-bg: var(--viv-amber-bg, #fef3c7);
      --vhds-red: var(--viv-red-err, #dc2626);
      --vhds-red-bg: var(--viv-red-bg, #fee2e2);
      --vhds-blue-bg: var(--viv-info-bg, #dbeafe);
      --vhds-font-sans: var(--viv-font-sans, "Segoe UI", system-ui, -apple-system, sans-serif);
      --vhds-font-mono: var(--viv-font-mono, "JetBrains Mono", "Cascadia Mono", Consolas, monospace);

      display: flex;
      flex-direction: row;
      width: 100%;
      min-height: 336px;
      background: var(--vhds-bg);
      color: var(--vhds-text);
      font-family: var(--vhds-font-sans);
      font-size: 12px;
      border-radius: 6px;
      overflow: hidden;
      box-sizing: border-box;
    }

    :root[data-theme="dark"] .vhds-root,
    body[data-theme="dark"] .vhds-root,
    #vivado-app[data-theme="dark"] .vhds-root,
    body.dark-theme .vhds-root {
      --vhds-bg: #171c24;
      --vhds-bg-alt: #1d232e;
      --vhds-header: #242b38;
      --vhds-subbar: #1f2632;
      --vhds-border: #323c4e;
      --vhds-border-subtle: #273040;
      --vhds-text: #e6edf7;
      --vhds-text-sec: #b4c0d2;
      --vhds-text-muted: #8695ab;
      --vhds-input-bg: #12161d;
      --vhds-hover: #253246;
      --vhds-selected: #1e3a60;
      --vhds-accent: #3b82f6;
      --vhds-green: #34d399;
      --vhds-green-bg: rgba(16, 185, 129, 0.16);
      --vhds-amber: #fbbf24;
      --vhds-amber-bg: rgba(245, 158, 11, 0.16);
      --vhds-red: #f87171;
      --vhds-red-bg: rgba(239, 68, 68, 0.18);
      --vhds-blue-bg: rgba(59, 130, 246, 0.18);
    }

    .vhds-root *, .vhds-root *::before, .vhds-root *::after {
      box-sizing: border-box;
    }

    /* ---------------- Left Panel: Hardware Device Tree (~215px) ---------------- */
    .vhds-tree-pane {
      width: 222px;
      min-width: 205px;
      max-width: 245px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      background: var(--vhds-bg-alt);
      border-right: 1px solid var(--vhds-border);
    }

    .vhds-pane-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 9px;
      background: var(--vhds-header);
      border-bottom: 1px solid var(--vhds-border);
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--vhds-text-sec);
    }

    .vhds-tree-scroll {
      flex: 1 1 auto;
      overflow-y: auto;
      padding: 6px 5px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .vhds-tree-node {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 5px;
      padding: 4px 6px;
      border-radius: 4px;
      font-size: 11px;
      line-height: 1.3;
      color: var(--vhds-text);
      border: 1px solid transparent;
      user-select: none;
    }

    .vhds-tree-node.is-lvl-0 { padding-left: 5px; font-weight: 600; color: var(--vhds-text-sec); }
    .vhds-tree-node.is-lvl-1 { padding-left: 14px; font-weight: 600; }
    .vhds-tree-node.is-lvl-2 { padding-left: 22px; font-weight: 700; }
    .vhds-tree-node.is-lvl-3 {
      padding-left: 30px;
      cursor: pointer;
      transition: background-color 0.12s ease, border-color 0.12s ease;
    }

    .vhds-tree-node.is-lvl-3:hover {
      background: var(--vhds-hover);
    }

    .vhds-tree-node.is-lvl-3.is-active {
      background: var(--vhds-selected);
      border-color: rgba(59, 130, 246, 0.45);
      font-weight: 600;
    }

    .vhds-tree-left {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      overflow: hidden;
    }

    .vhds-tree-label {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-family: var(--vhds-font-mono);
      font-size: 10.5px;
    }

    .vhds-tree-icon {
      width: 13px;
      height: 13px;
      flex-shrink: 0;
      opacity: 0.85;
    }

    .vhds-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 5px;
      border-radius: 3px;
      font-family: var(--vhds-font-mono);
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.02em;
      flex-shrink: 0;
      background: var(--vhds-border-subtle);
      color: var(--vhds-text-sec);
    }

    .vhds-badge.is-ok { background: var(--vhds-green-bg); color: var(--vhds-green); }
    .vhds-badge.is-info { background: var(--vhds-blue-bg); color: var(--vhds-accent); }
    .vhds-badge.is-warn { background: var(--vhds-amber-bg); color: var(--vhds-amber); }
    .vhds-badge.is-err { background: var(--vhds-red-bg); color: var(--vhds-red); }

    /* Physical Basys 3 CLI Footer */
    .vhds-cli-footer {
      border-top: 1px solid var(--vhds-border);
      padding: 7px 8px;
      background: var(--vhds-subbar);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .vhds-cli-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10px;
      font-weight: 700;
      color: var(--vhds-text-sec);
    }

    .vhds-cli-btns {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
    }

    /* ---------------- Right Panel: Debug Dashboards ---------------- */
    .vhds-main-pane {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      background: var(--vhds-bg);
    }

    .vhds-tab-bar {
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 4px 8px 0;
      background: var(--vhds-header);
      border-bottom: 1px solid var(--vhds-border);
      overflow-x: auto;
    }

    .vhds-tab-btn {
      appearance: none;
      border: 1px solid transparent;
      border-bottom: none;
      border-radius: 4px 4px 0 0;
      background: transparent;
      color: var(--vhds-text-sec);
      padding: 5px 10px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .vhds-tab-btn:hover {
      background: var(--vhds-hover);
      color: var(--vhds-text);
    }

    .vhds-tab-btn.is-active {
      background: var(--vhds-bg);
      color: var(--vhds-text);
      border-color: var(--vhds-border);
      margin-bottom: -1px;
      padding-bottom: 6px;
    }

    .vhds-dashboard {
      display: none;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
      padding: 8px 10px;
      gap: 8px;
    }

    .vhds-dashboard.is-active {
      display: flex;
    }

    /* Common Toolbar & Form Controls */
    .vhds-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      background: var(--vhds-subbar);
      border: 1px solid var(--vhds-border-subtle);
      border-radius: 5px;
    }

    .vhds-field {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      color: var(--vhds-text-sec);
    }

    .vhds-select,
    .vhds-input {
      background: var(--vhds-input-bg);
      color: var(--vhds-text);
      border: 1px solid var(--vhds-border);
      border-radius: 4px;
      padding: 3px 6px;
      font-family: var(--vhds-font-mono);
      font-size: 11px;
      height: 24px;
      outline: none;
    }

    .vhds-select:focus,
    .vhds-input:focus {
      border-color: var(--vhds-accent);
    }

    .vhds-input:disabled {
      opacity: 0.48;
      cursor: not-allowed;
    }

    .vhds-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 24px;
      padding: 0 8px;
      border-radius: 4px;
      border: 1px solid var(--vhds-border);
      background: var(--vhds-bg);
      color: var(--vhds-text);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 0.12s ease, border-color 0.12s ease;
    }

    .vhds-btn:hover:not(:disabled) {
      background: var(--vhds-hover);
      border-color: var(--vhds-accent);
    }

    .vhds-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .vhds-btn-primary {
      background: var(--vhds-accent);
      border-color: var(--vhds-accent);
      color: #ffffff;
    }

    .vhds-btn-primary:hover:not(:disabled) {
      filter: brightness(1.08);
      background: var(--vhds-accent);
      color: #ffffff;
    }

    .vhds-btn-ok {
      background: var(--vhds-green-bg);
      border-color: var(--vhds-green);
      color: var(--vhds-green);
    }

    .vhds-btn-danger {
      background: var(--vhds-red-bg);
      border-color: var(--vhds-red);
      color: var(--vhds-red);
    }

    .vhds-btn-compact {
      height: 22px;
      padding: 0 6px;
      font-size: 10px;
    }

    .vhds-sep {
      width: 1px;
      height: 18px;
      background: var(--vhds-border);
      margin: 0 2px;
    }

    /* ---------------- ILA Dashboard ---------------- */
    .vhds-ila-status {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-family: var(--vhds-font-mono);
      font-size: 10.5px;
      color: var(--vhds-text-sec);
    }

    .vhds-ila-canvas-wrap {
      position: relative;
      width: 100%;
      height: 196px;
      border-radius: 5px;
      border: 1px solid var(--vhds-border);
      background: #0c1118;
      overflow: hidden;
    }

    .vhds-ila-canvas {
      width: 100%;
      height: 100%;
      display: block;
      cursor: crosshair;
    }

    /* ---------------- VIO Dashboard ---------------- */
    .vhds-table-wrap {
      flex: 1 1 auto;
      max-height: 245px;
      overflow: auto;
      border: 1px solid var(--vhds-border);
      border-radius: 5px;
      background: var(--vhds-bg);
    }

    .vhds-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }

    .vhds-table th {
      position: sticky;
      top: 0;
      z-index: 2;
      text-align: left;
      padding: 5px 8px;
      background: var(--vhds-header);
      border-bottom: 1px solid var(--vhds-border);
      font-size: 10.5px;
      font-weight: 700;
      color: var(--vhds-text-sec);
    }

    .vhds-table td {
      padding: 4px 8px;
      border-bottom: 1px solid var(--vhds-border-subtle);
      vertical-align: middle;
    }

    .vhds-table tr:hover td {
      background: var(--vhds-hover);
    }

    .vhds-mono {
      font-family: var(--vhds-font-mono);
    }

    .vhds-vio-force-cell {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    /* ---------------- XADC Dashboard ---------------- */
    .vhds-xadc-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(110px, 1fr));
      gap: 6px;
    }

    .vhds-metric-card {
      padding: 6px 8px;
      border-radius: 5px;
      background: var(--vhds-bg-alt);
      border: 1px solid var(--vhds-border-subtle);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .vhds-metric-title {
      font-size: 10px;
      font-weight: 700;
      color: var(--vhds-text-muted);
      text-transform: uppercase;
    }

    .vhds-metric-val {
      font-family: var(--vhds-font-mono);
      font-size: 15px;
      font-weight: 700;
      color: var(--vhds-text);
    }

    .vhds-metric-sub {
      font-family: var(--vhds-font-mono);
      font-size: 9.5px;
      color: var(--vhds-text-muted);
    }

    .vhds-xadc-canvas-wrap {
      width: 100%;
      height: 106px;
      border-radius: 5px;
      border: 1px solid var(--vhds-border);
      background: #0c1118;
      overflow: hidden;
    }

    .vhds-xadc-canvas {
      width: 100%;
      height: 100%;
      display: block;
    }

    .vhds-xadc-sliders {
      display: grid;
      grid-template-columns: repeat(2, minmax(210px, 1fr));
      gap: 6px;
    }

    .vhds-slider-row {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 5px 8px;
      background: var(--vhds-subbar);
      border: 1px solid var(--vhds-border-subtle);
      border-radius: 5px;
    }

    .vhds-slider-name {
      font-family: var(--vhds-font-mono);
      font-size: 10.5px;
      font-weight: 700;
      min-width: 78px;
    }

    .vhds-slider-row input[type="range"] {
      flex: 1 1 auto;
      min-width: 60px;
      accent-color: var(--vhds-accent);
    }

    .vhds-slider-readout {
      font-family: var(--vhds-font-mono);
      font-size: 10.5px;
      min-width: 96px;
      text-align: right;
      color: var(--vhds-text-sec);
    }

    /* ---------------- QSPI Flash Dashboard ---------------- */
    .vhds-qspi-card {
      padding: 12px 14px;
      border-radius: 6px;
      background: var(--vhds-bg-alt);
      border: 1px solid var(--vhds-border);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .vhds-qspi-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }

    .vhds-qspi-meta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 6px;
      font-family: var(--vhds-font-mono);
      font-size: 11px;
    }

    .vhds-qspi-kv {
      padding: 6px 8px;
      background: var(--vhds-bg);
      border: 1px solid var(--vhds-border-subtle);
      border-radius: 4px;
    }

    .vhds-qspi-progress {
      height: 6px;
      border-radius: 999px;
      background: var(--vhds-border-subtle);
      overflow: hidden;
      display: none;
    }

    .vhds-qspi-progress.is-visible { display: block; }

    .vhds-qspi-progress-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #2563eb, #22c55e);
      transition: width 0.25s ease;
    }

    .vhds-hint-box {
      padding: 8px 10px;
      border-radius: 5px;
      background: var(--vhds-blue-bg);
      border: 1px solid rgba(59, 130, 246, 0.35);
      color: var(--vhds-text);
      font-size: 11px;
      line-height: 1.45;
    }

    /* ---------------- PS/2 Keyboard Dashboard ---------------- */
    .vhds-ps2-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .vhds-ps2-input {
      flex: 1 1 220px;
      height: 28px;
      padding: 4px 8px;
    }

    .vhds-ps2-last {
      font-family: var(--vhds-font-mono);
      font-size: 11px;
      padding: 4px 8px;
      border-radius: 4px;
      background: var(--vhds-bg-alt);
      border: 1px solid var(--vhds-border-subtle);
      color: var(--vhds-text);
    }

    .vhds-ps2-pad {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .vhds-ps2-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      align-items: center;
    }

    .vhds-ps2-group-label {
      font-size: 10px;
      font-weight: 700;
      color: var(--vhds-text-muted);
      min-width: 58px;
      text-transform: uppercase;
    }

    .vhds-key-btn {
      min-width: 34px;
      height: 28px;
      padding: 0 7px;
      border-radius: 4px;
      border: 1px solid var(--vhds-border);
      border-bottom-width: 2px;
      background: var(--vhds-bg-alt);
      color: var(--vhds-text);
      font-family: var(--vhds-font-mono);
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.06s ease, background-color 0.1s ease;
    }

    .vhds-key-btn:hover {
      background: var(--vhds-hover);
      border-color: var(--vhds-accent);
    }

    .vhds-key-btn:active,
    .vhds-key-btn.is-flash {
      transform: translateY(1px);
      background: var(--vhds-accent);
      border-color: var(--vhds-accent);
      color: #ffffff;
    }

    .vhds-ps2-log {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      align-items: center;
      min-height: 24px;
      padding: 4px 6px;
      border-radius: 4px;
      background: var(--vhds-subbar);
      border: 1px solid var(--vhds-border-subtle);
      font-family: var(--vhds-font-mono);
      font-size: 10.5px;
    }

    @media (max-width: 740px) {
      .vhds-root { flex-direction: column; }
      .vhds-tree-pane { width: 100%; max-width: none; border-right: none; border-bottom: 1px solid var(--vhds-border); }
      .vhds-xadc-grid { grid-template-columns: repeat(2, 1fr); }
      .vhds-xadc-sliders { grid-template-columns: 1fr; }
    }
  `;
  document.head.appendChild(style);
}

/* ============================================================================
 * Main Class: VivadoHardwareDebugStudio
 * ========================================================================== */

export class VivadoHardwareDebugStudio {
  /**
   * @param {HTMLElement|null} mountEl
   * @param {object} [options]
   */
  constructor(mountEl, {
    onArmIla = null,
    onOpenIlaInSurfer = null,
    onDriveVioProbe = null,
    onXadcChange = null,
    onProgramQspi = null,
    onEraseQspi = null,
    onSendPs2Key = null,
    onBuildRealBit = null,
    onFlashRealBoard = null,
  } = {}) {
    this.mountEl = mountEl || null;
    this.callbacks = {
      onArmIla,
      onOpenIlaInSurfer,
      onDriveVioProbe,
      onXadcChange,
      onProgramQspi,
      onEraseQspi,
      onSendPs2Key,
      onBuildRealBit,
      onFlashRealBoard,
    };

    this.sim = null;
    this.activeTab = 'ila';
    this._destroyed = false;
    this._cleanupFns = [];
    this._timers = new Set();
    this._resizeObserver = null;

    // Hardware target connection & QSPI state
    this.conn = {
      usbConnected: false,
      bitfileLoaded: false,
      designName: '',
      qspiFlashed: false,
      qspiDesignName: '',
      vivadoCliAvailable: false,
    };

    // ILA Trigger & 256-sample Pre/Post-Trigger Capture Engine
    this.ilaState = 'IDLE'; // 'IDLE' | 'WAITING' | 'TRIGGERED'
    this.ilaConfig = {
      channel: 'led[15:0]',
      op: '==',
      targetVal: 0x0001,
      triggerPositionPct: 50,
    };
    this.ilaChannels = BUILTIN_CHANNELS.map((c) => ({ ...c }));
    this.availableInternalProbes = [];

    // Continuous rolling pre-trigger ring buffer (256 samples)
    this._ringWritePtr = 0;
    this._ringCount = 0;
    this._ringCycles = new Float64Array(ILA_DEPTH);
    this._ringData = this.ilaChannels.map(() => new Float64Array(ILA_DEPTH));

    // Frozen linear capture buffer (populated on trigger)
    this._capCount = 0;
    this._capCycles = new Float64Array(ILA_DEPTH);
    this._capData = this.ilaChannels.map(() => new Float64Array(ILA_DEPTH));
    this._triggerIndex = -1;
    this._prevTriggerVal = null;
    this._postRemaining = 0;
    this._pendingPostCapture = false;
    this._ilaHoverSample = -1;

    // Latest snapshot cache
    this._lastSnapshot = null;
    this._prevLedMask = 0;

    // VIO state
    this._vioRadix = 'hex';
    this._vioFilter = '';
    this._vioProbes = [];
    this._lastVioRenderMs = 0;

    // XADC System Monitor state
    this._xadcVoltages = [0.0, 0.0, 0.0, 0.0];
    this._xadcCurrent = {
      tempC: 41.8,
      vccint: 1.001,
      vccaux: 1.802,
      vccbram: 1.000,
    };
    this._xadcHistory = {
      tempC: [],
      vccint: [],
      vccaux: [],
      vccbram: [],
    };
    this._xadcTick = 0;
    this._lastXadcRenderMs = 0;

    // PS/2 state
    this._ps2History = [];
    this._ps2LastText = 'None';

    this.dom = {};

    if (this.mountEl && typeof document !== 'undefined') {
      ensureStyles();
      this._buildDom();
      this._bindEvents();
      this._syncConnectionDom();
      this._syncIlaStatusDom();
      this._renderVioTable(true);
      this._renderXadcReadouts();
      this._drawIlaCanvas();
      this._drawXadcCanvas();
    }
  }

  /* ==========================================================================
   * Public API
   * ======================================================================== */

  setConnectionState(partial = {}) {
    if (!partial || typeof partial !== 'object') return;
    if (partial.usbConnected !== undefined) this.conn.usbConnected = Boolean(partial.usbConnected);
    if (partial.bitfileLoaded !== undefined) this.conn.bitfileLoaded = Boolean(partial.bitfileLoaded);
    if (partial.designName !== undefined) this.conn.designName = String(partial.designName || '');
    if (partial.qspiFlashed !== undefined) this.conn.qspiFlashed = Boolean(partial.qspiFlashed);
    if (partial.qspiDesignName !== undefined) this.conn.qspiDesignName = String(partial.qspiDesignName || '');
    if (partial.vivadoCliAvailable !== undefined) this.conn.vivadoCliAvailable = Boolean(partial.vivadoCliAvailable);

    this._syncConnectionDom();
  }

  setSimulator(sim) {
    this.sim = sim || null;
    this._refreshInternalProbes();
    this._rebuildChannelBuffers();

    // Push current JXADC analog slider voltages into newly attached simulator
    if (this.sim && typeof this.sim.setXadcVoltage === 'function') {
      for (let i = 0; i < 4; i++) {
        this.sim.setXadcVoltage(i, this._xadcVoltages[i]);
      }
    }

    this._renderVioTable(true);
    this._updateXadcFromSnapshot(null, true);
    this._drawIlaCanvas();
  }

  ingestSnapshot(snapshot) {
    if (!snapshot || this._destroyed) return;
    this._lastSnapshot = snapshot;

    // 1. Feed Real Triggered ILA Engine
    this._ingestIlaSnapshot(snapshot);

    // 2. Throttle VIO & XADC UI refreshes to ~10 Hz to stay butter-smooth at 60 FPS
    const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    if (now - this._lastVioRenderMs >= 100) {
      this._lastVioRenderMs = now;
      if (this.activeTab === 'vio') {
        this._renderVioTable(false);
      } else {
        this._refreshVioCountBadge();
      }
    }

    if (now - this._lastXadcRenderMs >= 110) {
      this._lastXadcRenderMs = now;
      this._updateXadcFromSnapshot(snapshot, this.activeTab === 'xadc');
    }
  }

  setActiveTab(tab) {
    const valid = ['ila', 'vio', 'xadc', 'qspi', 'ps2'];
    if (!valid.includes(tab)) return;
    this.activeTab = tab;

    if (this.dom.treeItems) {
      for (const [key, el] of Object.entries(this.dom.treeItems)) {
        el.classList.toggle('is-active', key === tab);
      }
    }
    if (this.dom.tabBtns) {
      for (const [key, el] of Object.entries(this.dom.tabBtns)) {
        el.classList.toggle('is-active', key === tab);
      }
    }
    if (this.dom.dashboards) {
      for (const [key, el] of Object.entries(this.dom.dashboards)) {
        el.classList.toggle('is-active', key === tab);
      }
    }

    if (tab === 'ila') {
      this._drawIlaCanvas();
    } else if (tab === 'vio') {
      this._renderVioTable(true);
    } else if (tab === 'xadc') {
      this._renderXadcReadouts();
      this._drawXadcCanvas();
    } else if (tab === 'qspi') {
      this._syncConnectionDom();
    }
  }

  getIlaTriggerState() {
    const capturedCount = this.ilaState === 'TRIGGERED' || this._pendingPostCapture
      ? this._capCount
      : this._ringCount;
    return {
      state: this.ilaState,
      capturedCount,
      triggerIndex: this._triggerIndex,
    };
  }

  exportIlaVcd() {
    const { channels, samples, cycleStamps } = this._getExportSeries();
    return exportIlaSamplesToVcd({
      channels,
      samples,
      cycleStamps,
      timescale: '10ns',
      moduleName: this.conn.designName ? `${this.conn.designName}_hw_ila_1` : 'hw_ila_1',
    });
  }

  exportIlaCsv() {
    const { channels, samples, cycleStamps } = this._getExportSeries();
    const count = cycleStamps.length;
    const header = ['sample', 'cycle', 'time_ns', ...channels.map((c) => c.name)];
    const lines = [header.join(',')];

    for (let s = 0; s < count; s++) {
      const cyc = Math.floor(cycleStamps[s] || 0);
      const row = [String(s), String(cyc), String(cyc * 10)];
      for (let c = 0; c < channels.length; c++) {
        const val = samples[c][s] ?? 0;
        row.push(channels[c].width <= 1 ? (val ? '1' : '0') : formatHex(val, channels[c].width));
      }
      lines.push(row.join(','));
    }
    return lines.join('\n') + '\n';
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;

    for (const id of this._timers) {
      clearTimeout(id);
    }
    this._timers.clear();

    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }

    for (const fn of this._cleanupFns) {
      try { fn(); } catch (_) { /* ignore */ }
    }
    this._cleanupFns.length = 0;

    if (this.mountEl) {
      this.mountEl.innerHTML = '';
    }
    this.sim = null;
  }

  /* ==========================================================================
   * ILA Trigger Engine (256-Sample Pre/Post-Trigger Ring Buffer)
   * ======================================================================== */

  armIla() {
    this._resetCaptureBuffers();
    this.ilaState = 'WAITING';
    this._pendingPostCapture = false;
    this._triggerIndex = -1;
    this._prevTriggerVal = null;
    this._postRemaining = 0;

    this.callbacks.onArmIla?.({ ...this.ilaConfig });
    this._syncIlaStatusDom();
    this._drawIlaCanvas();
  }

  triggerImmediate() {
    // Freeze whatever is in the rolling buffer right away (or synthesize 1 sample from latest snapshot)
    const chCount = this.ilaChannels.length;
    if (this._ringCount === 0 && this._lastSnapshot) {
      const vals = this._extractChannelValues(this._lastSnapshot);
      this._pushRingSample(this._lastSnapshot.cycles ?? 0, vals);
    }

    const n = Math.min(ILA_DEPTH, this._ringCount);
    const start = this._ringCount < ILA_DEPTH ? 0 : this._ringWritePtr;

    for (let i = 0; i < n; i++) {
      const rIdx = (start + i) % ILA_DEPTH;
      this._capCycles[i] = this._ringCycles[rIdx];
      for (let c = 0; c < chCount; c++) {
        this._capData[c][i] = this._ringData[c][rIdx];
      }
    }

    this._capCount = n;
    this._triggerIndex = n > 0 ? Math.min(n - 1, Math.floor(n * (this.ilaConfig.triggerPositionPct / 100))) : 0;
    this._pendingPostCapture = false;
    this._postRemaining = 0;
    this.ilaState = 'TRIGGERED';

    this._syncIlaStatusDom();
    this._drawIlaCanvas();
  }

  stopIla() {
    this.ilaState = 'IDLE';
    this._pendingPostCapture = false;
    this._postRemaining = 0;
    this._syncIlaStatusDom();
    this._drawIlaCanvas();
  }

  _resetCaptureBuffers() {
    this._ringWritePtr = 0;
    this._ringCount = 0;
    this._ringCycles.fill(0);
    for (const buf of this._ringData) buf.fill(0);

    this._capCount = 0;
    this._capCycles.fill(0);
    for (const buf of this._capData) buf.fill(0);
  }

  _rebuildChannelBuffers() {
    const channels = BUILTIN_CHANNELS.map((c) => ({ ...c }));
    const seen = new Set(channels.map((c) => c.name));

    // Ensure selected trigger channel is included if it's an internal probe
    if (this.ilaConfig.channel && !seen.has(this.ilaConfig.channel)) {
      const meta = this.availableInternalProbes.find((p) => p.name === this.ilaConfig.channel);
      if (meta) {
        channels.push({ name: meta.name, width: meta.width || 1, builtin: null });
        seen.add(meta.name);
      }
    }

    for (const probe of this.availableInternalProbes) {
      if (channels.length >= MAX_DISPLAY_CHANNELS) break;
      if (!seen.has(probe.name)) {
        channels.push({ name: probe.name, width: probe.width || 1, builtin: null });
        seen.add(probe.name);
      }
    }

    this.ilaChannels = channels;
    this._ringCycles = new Float64Array(ILA_DEPTH);
    this._ringData = channels.map(() => new Float64Array(ILA_DEPTH));
    this._capCycles = new Float64Array(ILA_DEPTH);
    this._capData = channels.map(() => new Float64Array(ILA_DEPTH));
    this._resetCaptureBuffers();
    this._populateIlaChannelDropdown();
  }

  _refreshInternalProbes() {
    const found = [];
    const seen = new Set(BUILTIN_CHANNELS.map((c) => c.name.toLowerCase()));
    const builtinBaseNames = new Set(['clk', 'sw', 'led', 'seg', 'an', 'dp', 'btnc', 'btnu', 'btnl', 'btnr', 'btnd']);

    const addCandidate = (name, width) => {
      if (!name || typeof name !== 'string') return;
      const base = name.replace(/\[.*\]$/, '').toLowerCase();
      if (seen.has(name.toLowerCase()) || builtinBaseNames.has(base)) return;
      seen.add(name.toLowerCase());
      found.push({ name, width: Math.max(1, Number(width) || 1) });
    };

    const vioList = this.sim?.getVioProbes?.();
    if (Array.isArray(vioList)) {
      for (const p of vioList) {
        if (p && p.name) addCandidate(p.name, p.width);
      }
    }
    const rawList = this.sim?.listProbes?.();
    if (Array.isArray(rawList)) {
      for (const item of rawList) {
        if (typeof item === 'string') addCandidate(item, 1);
        else if (item && item.name) addCandidate(item.name, item.width);
      }
    }

    this.availableInternalProbes = found;
  }

  _extractProbeMap(snapshot) {
    const map = Object.create(null);
    const raw = snapshot?.ilaSamples;
    if (Array.isArray(raw) && raw.length > 0) {
      const first = raw[0];
      if (first && typeof first === 'object' && typeof first.name === 'string') {
        for (const entry of raw) {
          const arr = entry.samples || entry.values;
          map[entry.name] = Array.isArray(arr) && arr.length > 0 ? arr[arr.length - 1] : (entry.value ?? 0);
        }
      } else if (first && typeof first === 'object' && !Array.isArray(first)) {
        const last = raw[raw.length - 1];
        const src = last.values || last;
        for (const [k, v] of Object.entries(src)) {
          if (k !== 'cycle') map[k] = v;
        }
      }
    } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      Object.assign(map, raw);
    }

    // Fallback to live VIO probe values from simulator if internal probe wasn't in snapshot.ilaSamples
    if (this.sim && typeof this.sim.getVioProbes === 'function') {
      const hasCustom = this.ilaChannels.some((c) => !c.builtin && !(c.name in map));
      if (hasCustom) {
        const vios = this.sim.getVioProbes();
        if (Array.isArray(vios)) {
          for (const p of vios) {
            if (p && p.name && !(p.name in map)) {
              map[p.name] = p.value ?? 0;
            }
          }
        }
      }
    }
    return map;
  }

  _extractChannelValues(snapshot) {
    const probeMap = this._extractProbeMap(snapshot);
    const ledVal = (snapshot?.ledMask ?? 0) & 0xffff;
    const swVal = (snapshot?.swMask ?? snapshot?.switchesWord ?? 0) & 0xffff;
    const btnVal = (snapshot?.btnMask ?? snapshot?.buttonsMask ?? 0) & 0x1f;
    const rawSeg = snapshot?.sevenSeg && typeof snapshot.sevenSeg.rawSeg === 'number'
      ? (snapshot.sevenSeg.rawSeg & 0x7f)
      : 0x7f;
    const rawAn = snapshot?.sevenSeg && typeof snapshot.sevenSeg.rawAn === 'number'
      ? (snapshot.sevenSeg.rawAn & 0x0f)
      : 0x0f;

    const vals = new Float64Array(this.ilaChannels.length);
    for (let c = 0; c < this.ilaChannels.length; c++) {
      const ch = this.ilaChannels[c];
      if (ch.builtin === 'led') vals[c] = ledVal;
      else if (ch.builtin === 'sw') vals[c] = swVal;
      else if (ch.builtin === 'btn') vals[c] = btnVal;
      else if (ch.builtin === 'seg') vals[c] = rawSeg;
      else if (ch.builtin === 'an') vals[c] = rawAn;
      else {
        const v = Number(probeMap[ch.name] ?? 0);
        vals[c] = Number.isFinite(v) ? v : 0;
      }
    }
    return vals;
  }

  _pushRingSample(cycleStamp, vals) {
    const idx = this._ringWritePtr;
    this._ringCycles[idx] = cycleStamp;
    for (let c = 0; c < this.ilaChannels.length; c++) {
      this._ringData[c][idx] = vals[c];
    }
    this._ringWritePtr = (idx + 1) % ILA_DEPTH;
    if (this._ringCount < ILA_DEPTH) this._ringCount++;
  }

  _ingestIlaSnapshot(snapshot) {
    const cycleStamp = typeof snapshot.cycles === 'number' ? snapshot.cycles : 0;
    const vals = this._extractChannelValues(snapshot);

    // Always maintain rolling ring buffer in IDLE so Trigger Immediate has instant history
    if (this.ilaState === 'IDLE') {
      this._pushRingSample(cycleStamp, vals);
      if (this.activeTab === 'ila') {
        this._drawIlaCanvas();
        this._syncIlaStatusDom();
      }
      return;
    }

    if (this.ilaState === 'TRIGGERED') {
      // Frozen capture — do not overwrite until re-armed or stopped
      return;
    }

    // State === 'WAITING'
    if (!this._pendingPostCapture) {
      const trigChIdx = Math.max(0, this.ilaChannels.findIndex((c) => c.name === this.ilaConfig.channel));
      const curVal = vals[trigChIdx] ?? 0;

      const fired = evaluateIlaTrigger(this._prevTriggerVal, curVal, {
        op: this.ilaConfig.op,
        targetVal: this.ilaConfig.targetVal,
      });
      this._prevTriggerVal = curVal;

      if (fired) {
        const preTarget = Math.max(
          1,
          Math.min(ILA_DEPTH - 2, Math.round((this.ilaConfig.triggerPositionPct / 100) * ILA_DEPTH))
        );
        const availPre = Math.min(this._ringCount, preTarget);
        const start = this._ringCount < ILA_DEPTH
          ? Math.max(0, this._ringCount - availPre)
          : (this._ringWritePtr - availPre + ILA_DEPTH) % ILA_DEPTH;

        for (let i = 0; i < availPre; i++) {
          const rIdx = (start + i) % ILA_DEPTH;
          this._capCycles[i] = this._ringCycles[rIdx];
          for (let c = 0; c < this.ilaChannels.length; c++) {
            this._capData[c][i] = this._ringData[c][rIdx];
          }
        }

        // Append the triggering sample itself at triggerIndex = availPre
        this._triggerIndex = availPre;
        this._capCycles[availPre] = cycleStamp;
        for (let c = 0; c < this.ilaChannels.length; c++) {
          this._capData[c][availPre] = vals[c];
        }
        this._capCount = availPre + 1;
        this._postRemaining = Math.max(0, ILA_DEPTH - this._capCount);

        if (this._postRemaining <= 0) {
          this.ilaState = 'TRIGGERED';
          this._pendingPostCapture = false;
        } else {
          this._pendingPostCapture = true;
        }
      } else {
        this._pushRingSample(cycleStamp, vals);
      }
    } else {
      // Collecting post-trigger window samples
      if (this._capCount < ILA_DEPTH) {
        const idx = this._capCount;
        this._capCycles[idx] = cycleStamp;
        for (let c = 0; c < this.ilaChannels.length; c++) {
          this._capData[c][idx] = vals[c];
        }
        this._capCount++;
      }
      this._postRemaining--;
      if (this._postRemaining <= 0 || this._capCount >= ILA_DEPTH) {
        this.ilaState = 'TRIGGERED';
        this._pendingPostCapture = false;
      }
    }

    this._syncIlaStatusDom();
    if (this.activeTab === 'ila') {
      this._drawIlaCanvas();
    }
  }

  _getExportSeries() {
    const useCapture = this.ilaState === 'TRIGGERED' || this._pendingPostCapture;
    const chCount = this.ilaChannels.length;

    if (useCapture) {
      const n = this._capCount;
      return {
        channels: this.ilaChannels.map((c) => ({ name: c.name, width: c.width })),
        samples: this._capData.map((buf) => Array.from(buf.subarray(0, n))),
        cycleStamps: Array.from(this._capCycles.subarray(0, n)),
      };
    }

    const n = this._ringCount;
    const start = n < ILA_DEPTH ? 0 : this._ringWritePtr;
    const cycleStamps = new Array(n);
    const samples = Array.from({ length: chCount }, () => new Array(n));
    for (let i = 0; i < n; i++) {
      const rIdx = (start + i) % ILA_DEPTH;
      cycleStamps[i] = this._ringCycles[rIdx];
      for (let c = 0; c < chCount; c++) {
        samples[c][i] = this._ringData[c][rIdx];
      }
    }
    return {
      channels: this.ilaChannels.map((c) => ({ name: c.name, width: c.width })),
      samples,
      cycleStamps,
    };
  }

  /* ==========================================================================
   * DOM Construction
   * ======================================================================== */

  _buildDom() {
    this.mountEl.innerHTML = '';

    const root = document.createElement('div');
    root.className = 'vhds-root';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Vivado Hardware Debug Studio');
    this.dom.root = root;

    // 1. Left Panel — Vivado Hardware Device Tree
    root.appendChild(this._buildDeviceTreePane());

    // 2. Right Panel — 5 Interactive Debug Dashboards
    const main = document.createElement('div');
    main.className = 'vhds-main-pane';
    main.appendChild(this._buildTabBar());

    this.dom.dashboards = {
      ila: this._buildIlaDashboard(),
      vio: this._buildVioDashboard(),
      xadc: this._buildXadcDashboard(),
      qspi: this._buildQspiDashboard(),
      ps2: this._buildPs2Dashboard(),
    };

    for (const pane of Object.values(this.dom.dashboards)) {
      main.appendChild(pane);
    }

    root.appendChild(main);
    this.mountEl.appendChild(root);
    this.setActiveTab(this.activeTab);
  }

  _svgIcon(kind) {
    const paths = {
      server: '<rect x="2" y="2" width="12" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="2" y="9" width="12" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="4.5" cy="4.5" r="0.8" fill="currentColor"/><circle cx="4.5" cy="11.5" r="0.8" fill="currentColor"/>',
      usb: '<path d="M8 2v12M8 2L6 5h4L8 2zM5 8v2.5L8 12M11 7v2.5L8 11" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
      fpga: '<rect x="4" y="4" width="8" height="8" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 1v3M10 1v3M6 12v3M10 12v3M1 6h3M1 10h3M12 6h3M12 10h3" stroke="currentColor" stroke-width="1.2"/>',
      ila: '<polyline points="1,11 4,11 4,5 8,5 8,11 11,11 11,4 15,4" fill="none" stroke="currentColor" stroke-width="1.4"/>',
      vio: '<circle cx="5" cy="5" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 5h6M2 11h6" stroke="currentColor" stroke-width="1.3"/><circle cx="11" cy="11" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/>',
      xadc: '<path d="M1 10 C3 4, 5 12, 7 7 C9 2, 11 11, 15 6" fill="none" stroke="currentColor" stroke-width="1.4"/>',
      qspi: '<rect x="3" y="2" width="10" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><line x1="6" y1="6" x2="10" y2="6" stroke="currentColor" stroke-width="1.3"/><line x1="6" y1="9.5" x2="10" y2="9.5" stroke="currentColor" stroke-width="1.3"/>',
      ps2: '<rect x="1.5" y="4" width="13" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M4 7h1M7 7h2M11 7h1M4.5 9.5h7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
    };
    return `<svg class="vhds-tree-icon" viewBox="0 0 16 16" aria-hidden="true">${paths[kind] || ''}</svg>`;
  }

  _buildDeviceTreePane() {
    const pane = document.createElement('aside');
    pane.className = 'vhds-tree-pane';

    const title = document.createElement('div');
    title.className = 'vhds-pane-title';
    title.innerHTML = '<span>Hardware Target Tree</span><span class="vhds-badge is-info">JTAG</span>';

    const scroll = document.createElement('div');
    scroll.className = 'vhds-tree-scroll';

    const mkNode = (lvl, icon, text, badgeText = '', badgeClass = '', tabKey = null) => {
      const node = document.createElement('div');
      node.className = `vhds-tree-node is-lvl-${lvl}`;
      if (tabKey) {
        node.dataset.tab = tabKey;
        node.setAttribute('role', 'button');
        node.tabIndex = 0;
      }
      const left = document.createElement('div');
      left.className = 'vhds-tree-left';
      left.innerHTML = this._svgIcon(icon);
      const lbl = document.createElement('span');
      lbl.className = 'vhds-tree-label';
      lbl.textContent = text;
      lbl.title = text;
      left.appendChild(lbl);
      node.appendChild(left);

      let badge = null;
      if (badgeText !== null) {
        badge = document.createElement('span');
        badge.className = `vhds-badge ${badgeClass}`.trim();
        badge.textContent = badgeText;
        node.appendChild(badge);
      }
      return { node, badge };
    };

    const srv = mkNode(0, 'server', 'localhost:3121', 'hw_srv', 'is-info');
    srv.node.title = 'localhost:3121 (Virtual/Local hw_server)';

    const target = mkNode(1, 'usb', 'Digilent Basys 3 (210183A)', null);
    target.node.title = 'xilinx_tcf / Digilent Basys 3 (210183A)';

    const fpga = mkNode(2, 'fpga', 'xc7a35t_0', 'Offline', 'is-warn');
    this.dom.fpgaBadge = fpga.badge;

    const ilaNode = mkNode(3, 'ila', 'hw_ila_1', 'IDLE', '', 'ila');
    this.dom.treeIlaBadge = ilaNode.badge;

    const vioNode = mkNode(3, 'vio', 'hw_vio_1', '0', '', 'vio');
    this.dom.treeVioBadge = vioNode.badge;

    const xadcNode = mkNode(3, 'xadc', 'XADC (SysMon)', '41.8°C', 'is-info', 'xadc');
    this.dom.treeXadcBadge = xadcNode.badge;

    const qspiNode = mkNode(3, 'qspi', 's25fl032p-spi-x1_x2_x4', 'Empty', '', 'qspi');
    this.dom.treeQspiBadge = qspiNode.badge;

    const ps2Node = mkNode(3, 'ps2', 'USB-HID / PS2 (J2)', 'J2', '', 'ps2');
    this.dom.treePs2Badge = ps2Node.badge;

    this.dom.treeItems = {
      ila: ilaNode.node,
      vio: vioNode.node,
      xadc: xadcNode.node,
      qspi: qspiNode.node,
      ps2: ps2Node.node,
    };

    scroll.append(
      srv.node,
      target.node,
      fpga.node,
      ilaNode.node,
      vioNode.node,
      xadcNode.node,
      qspiNode.node,
      ps2Node.node
    );

    // Bottom: Physical Basys 3 (Vivado CLI) Actions
    const cliFooter = document.createElement('div');
    cliFooter.className = 'vhds-cli-footer';

    const cliHead = document.createElement('div');
    cliHead.className = 'vhds-cli-header';
    const cliTitle = document.createElement('span');
    cliTitle.textContent = 'Physical Basys 3 (Vivado CLI)';
    const cliBadge = document.createElement('span');
    cliBadge.className = 'vhds-badge';
    cliBadge.textContent = 'CLI';
    this.dom.cliBadge = cliBadge;
    cliHead.append(cliTitle, cliBadge);

    const cliBtns = document.createElement('div');
    cliBtns.className = 'vhds-cli-btns';

    const buildBitBtn = document.createElement('button');
    buildBitBtn.type = 'button';
    buildBitBtn.className = 'vhds-btn vhds-btn-compact';
    buildBitBtn.textContent = 'Build Real .bit';
    buildBitBtn.title = 'Compile real Artix-7 .bit file via local Vivado CLI backend';
    this.dom.buildRealBitBtn = buildBitBtn;

    const flashRealBtn = document.createElement('button');
    flashRealBtn.type = 'button';
    flashRealBtn.className = 'vhds-btn vhds-btn-compact vhds-btn-primary';
    flashRealBtn.textContent = 'Flash Real Board';
    flashRealBtn.title = 'Program physical Digilent Basys 3 over JTAG via Vivado Hardware Server';
    this.dom.flashRealBoardBtn = flashRealBtn;

    cliBtns.append(buildBitBtn, flashRealBtn);
    cliFooter.append(cliHead, cliBtns);

    pane.append(title, scroll, cliFooter);
    return pane;
  }

  _buildTabBar() {
    const bar = document.createElement('div');
    bar.className = 'vhds-tab-bar';
    bar.setAttribute('role', 'tablist');

    const tabs = [
      { key: 'ila',  label: 'hw_ila_1 (Trigger ILA)' },
      { key: 'vio',  label: 'hw_vio_1 (VIO Probes)' },
      { key: 'xadc', label: 'XADC (System Monitor)' },
      { key: 'qspi', label: 'QSPI Flash (S25FL032P)' },
      { key: 'ps2',  label: 'PS/2 Keyboard (J2)' },
    ];

    this.dom.tabBtns = {};
    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vhds-tab-btn';
      btn.dataset.tab = t.key;
      btn.setAttribute('role', 'tab');
      btn.textContent = t.label;
      bar.appendChild(btn);
      this.dom.tabBtns[t.key] = btn;
    }
    return bar;
  }

  _buildIlaDashboard() {
    const dash = document.createElement('div');
    dash.className = 'vhds-dashboard';

    // Row 1: Trigger Setup Controls
    const setupBar = document.createElement('div');
    setupBar.className = 'vhds-toolbar';

    const chField = document.createElement('label');
    chField.className = 'vhds-field';
    chField.textContent = 'Trigger:';
    const chSelect = document.createElement('select');
    chSelect.className = 'vhds-select';
    chSelect.title = 'Trigger probe channel';
    this.dom.ilaChannelSelect = chSelect;
    chField.appendChild(chSelect);

    const opSelect = document.createElement('select');
    opSelect.className = 'vhds-select';
    opSelect.title = 'Trigger comparator operator';
    const ops = [
      ['==', '== (Equal)'],
      ['!=', '!= (Not Equal)'],
      ['>',  '> (Greater)'],
      ['<',  '< (Less)'],
      ['R',  'R (Rising)'],
      ['F',  'F (Falling)'],
      ['B',  'B (Both/Any)'],
    ];
    for (const [val, label] of ops) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      if (val === this.ilaConfig.op) opt.selected = true;
      opSelect.appendChild(opt);
    }
    this.dom.ilaOpSelect = opSelect;

    const valInput = document.createElement('input');
    valInput.type = 'text';
    valInput.className = 'vhds-input';
    valInput.style.width = '88px';
    valInput.value = '0x0001';
    valInput.placeholder = '0x0001';
    valInput.title = 'Trigger compare value (hex e.g. 0x0001, bin 0b101, or decimal)';
    this.dom.ilaValInput = valInput;

    const posField = document.createElement('label');
    posField.className = 'vhds-field';
    posField.style.marginLeft = '4px';
    const posLbl = document.createElement('span');
    posLbl.textContent = 'Trigger Pos:';
    const posRange = document.createElement('input');
    posRange.type = 'range';
    posRange.min = '10';
    posRange.max = '90';
    posRange.value = String(this.ilaConfig.triggerPositionPct);
    posRange.style.width = '78px';
    const posVal = document.createElement('span');
    posVal.className = 'vhds-mono';
    posVal.textContent = `${this.ilaConfig.triggerPositionPct}%`;
    this.dom.ilaPosRange = posRange;
    this.dom.ilaPosVal = posVal;
    posField.append(posLbl, posRange, posVal);

    setupBar.append(chField, opSelect, valInput, posField);

    // Row 2: Capture & Export Action Buttons
    const actionBar = document.createElement('div');
    actionBar.className = 'vhds-toolbar';

    const armBtn = document.createElement('button');
    armBtn.type = 'button';
    armBtn.className = 'vhds-btn vhds-btn-primary';
    armBtn.textContent = '▶ Run Trigger (Arm)';
    this.dom.ilaArmBtn = armBtn;

    const immBtn = document.createElement('button');
    immBtn.type = 'button';
    immBtn.className = 'vhds-btn vhds-btn-ok';
    immBtn.textContent = '⚡ Trigger Immediate';
    this.dom.ilaImmBtn = immBtn;

    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'vhds-btn';
    stopBtn.textContent = '■ Stop';
    this.dom.ilaStopBtn = stopBtn;

    const sep = document.createElement('span');
    sep.className = 'vhds-sep';

    const surferBtn = document.createElement('button');
    surferBtn.type = 'button';
    surferBtn.className = 'vhds-btn';
    surferBtn.textContent = '〰 Open in Surfer';
    surferBtn.title = 'Export captured ILA trace as IEEE-1364 VCD and open in Surfer Waveform Viewer';
    this.dom.ilaSurferBtn = surferBtn;

    const vcdBtn = document.createElement('button');
    vcdBtn.type = 'button';
    vcdBtn.className = 'vhds-btn';
    vcdBtn.textContent = '⬇ Download .vcd';
    this.dom.ilaVcdBtn = vcdBtn;

    const csvBtn = document.createElement('button');
    csvBtn.type = 'button';
    csvBtn.className = 'vhds-btn';
    csvBtn.textContent = '⬇ Download .csv';
    this.dom.ilaCsvBtn = csvBtn;

    actionBar.append(armBtn, immBtn, stopBtn, sep, surferBtn, vcdBtn, csvBtn);

    // Row 3: Status & Hover Readout
    const statusRow = document.createElement('div');
    statusRow.className = 'vhds-ila-status';

    const statusLeft = document.createElement('div');
    statusLeft.style.display = 'flex';
    statusLeft.style.alignItems = 'center';
    statusLeft.style.gap = '8px';

    const statePill = document.createElement('span');
    statePill.className = 'vhds-badge';
    statePill.textContent = 'IDLE';
    this.dom.ilaStatePill = statePill;

    const countSpan = document.createElement('span');
    countSpan.textContent = '0 / 256 samples';
    this.dom.ilaCountSpan = countSpan;

    statusLeft.append(statePill, countSpan);

    const hoverSpan = document.createElement('span');
    hoverSpan.textContent = 'Arm trigger or click Trigger Immediate to inspect waveform';
    this.dom.ilaHoverSpan = hoverSpan;

    statusRow.append(statusLeft, hoverSpan);

    // Row 4: Mini-Waveform Canvas with red T trigger line
    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'vhds-ila-canvas-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'vhds-ila-canvas';
    canvasWrap.appendChild(canvas);
    this.dom.ilaCanvasWrap = canvasWrap;
    this.dom.ilaCanvas = canvas;

    dash.append(setupBar, actionBar, statusRow, canvasWrap);
    this._populateIlaChannelDropdown();
    return dash;
  }

  _buildVioDashboard() {
    const dash = document.createElement('div');
    dash.className = 'vhds-dashboard';

    const toolbar = document.createElement('div');
    toolbar.className = 'vhds-toolbar';

    const filterInput = document.createElement('input');
    filterInput.type = 'text';
    filterInput.className = 'vhds-input';
    filterInput.placeholder = 'Filter VIO probes...';
    filterInput.style.flex = '1 1 160px';
    this.dom.vioFilterInput = filterInput;

    const radixField = document.createElement('label');
    radixField.className = 'vhds-field';
    radixField.textContent = 'Radix:';
    const radixSelect = document.createElement('select');
    radixSelect.className = 'vhds-select';
    for (const [v, lbl] of [['hex', 'Hex'], ['bin', 'Bin'], ['udec', 'UDec'], ['ascii', 'ASCII']]) {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = lbl;
      if (v === this._vioRadix) opt.selected = true;
      radixSelect.appendChild(opt);
    }
    this.dom.vioRadixSelect = radixSelect;
    radixField.appendChild(radixSelect);

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'vhds-btn';
    refreshBtn.textContent = '↻ Refresh Probes';
    this.dom.vioRefreshBtn = refreshBtn;

    toolbar.append(filterInput, radixField, refreshBtn);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'vhds-table-wrap';

    const table = document.createElement('table');
    table.className = 'vhds-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Probe Signal</th>
          <th>Width</th>
          <th>Type</th>
          <th>Live Value</th>
          <th>Force / Drive Input</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;
    this.dom.vioTbody = table.querySelector('tbody');
    tableWrap.appendChild(table);

    dash.append(toolbar, tableWrap);
    return dash;
  }

  _buildXadcDashboard() {
    const dash = document.createElement('div');
    dash.className = 'vhds-dashboard';

    const metricsGrid = document.createElement('div');
    metricsGrid.className = 'vhds-xadc-grid';

    const mkCard = (title, initVal, sub, color) => {
      const card = document.createElement('div');
      card.className = 'vhds-metric-card';
      const t = document.createElement('span');
      t.className = 'vhds-metric-title';
      t.textContent = title;
      const v = document.createElement('span');
      v.className = 'vhds-metric-val';
      v.style.color = color;
      v.textContent = initVal;
      const s = document.createElement('span');
      s.className = 'vhds-metric-sub';
      s.textContent = sub;
      card.append(t, v, s);
      return { card, valEl: v };
    };

    const tempCard = mkCard('Die Temp', '41.8 °C', 'XC7A35T On-Chip Sensor', '#fb923c');
    const vccIntCard = mkCard('VCCINT', '1.001 V', 'Nominal 1.00 V (±3%)', '#38bdf8');
    const vccAuxCard = mkCard('VCCAUX', '1.802 V', 'Nominal 1.80 V (±5%)', '#34d399');
    const vccBramCard = mkCard('VCCBRAM', '1.000 V', 'Nominal 1.00 V (±3%)', '#c084fc');

    this.dom.xadcTempVal = tempCard.valEl;
    this.dom.xadcVccIntVal = vccIntCard.valEl;
    this.dom.xadcVccAuxVal = vccAuxCard.valEl;
    this.dom.xadcVccBramVal = vccBramCard.valEl;

    metricsGrid.append(tempCard.card, vccIntCard.card, vccAuxCard.card, vccBramCard.card);

    const chartWrap = document.createElement('div');
    chartWrap.className = 'vhds-xadc-canvas-wrap';
    const chartCanvas = document.createElement('canvas');
    chartCanvas.className = 'vhds-xadc-canvas';
    chartWrap.appendChild(chartCanvas);
    this.dom.xadcCanvasWrap = chartWrap;
    this.dom.xadcCanvas = chartCanvas;

    const slidersTitle = document.createElement('div');
    slidersTitle.style.fontSize = '10.5px';
    slidersTitle.style.fontWeight = '700';
    slidersTitle.style.color = 'var(--vhds-text-sec)';
    slidersTitle.textContent = 'JXADC External Analog Inputs (0.000 V – 1.000 V Unipolar · 12-bit ADC 0x000–0xFFF)';

    const slidersGrid = document.createElement('div');
    slidersGrid.className = 'vhds-xadc-sliders';
    this.dom.xadcSliders = [];
    this.dom.xadcReadouts = [];

    for (const ch of JXADC_CHANNELS) {
      const row = document.createElement('div');
      row.className = 'vhds-slider-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'vhds-slider-name';
      nameEl.textContent = ch.label;
      nameEl.title = `JXADC ${ch.name} differential pair (${ch.pins})`;

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '1000';
      slider.step = '1';
      slider.value = '0';
      slider.dataset.xadcIdx = String(ch.idx);

      const readout = document.createElement('span');
      readout.className = 'vhds-slider-readout';
      readout.textContent = '0.000 V · 0x000';

      row.append(nameEl, slider, readout);
      slidersGrid.appendChild(row);
      this.dom.xadcSliders[ch.idx] = slider;
      this.dom.xadcReadouts[ch.idx] = readout;
    }

    dash.append(metricsGrid, chartWrap, slidersTitle, slidersGrid);
    return dash;
  }

  _buildQspiDashboard() {
    const dash = document.createElement('div');
    dash.className = 'vhds-dashboard';

    const card = document.createElement('div');
    card.className = 'vhds-qspi-card';

    const head = document.createElement('div');
    head.className = 'vhds-qspi-head';
    const titleWrap = document.createElement('div');
    titleWrap.innerHTML = `
      <div style="font-weight:700;font-size:13px;">Spansion S25FL032P — 32 Mb Quad-SPI Configuration Flash</div>
      <div class="vhds-mono" style="font-size:10.5px;color:var(--vhds-text-muted);">Device ID: s25fl032p-spi-x1_x2_x4 · 4 MB Non-Volatile Memory · JP1 QSPI Boot</div>
    `;
    const statusBadge = document.createElement('span');
    statusBadge.className = 'vhds-badge';
    statusBadge.textContent = 'Empty';
    this.dom.qspiStatusBadge = statusBadge;
    head.append(titleWrap, statusBadge);

    const meta = document.createElement('div');
    meta.className = 'vhds-qspi-meta';

    const imgKv = document.createElement('div');
    imgKv.className = 'vhds-qspi-kv';
    imgKv.innerHTML = '<div style="font-size:9.5px;color:var(--vhds-text-muted);">FLASH IMAGE (.mcs)</div>';
    const imgVal = document.createElement('div');
    imgVal.style.fontWeight = '700';
    imgVal.textContent = 'Empty (0xFFFFFFFF)';
    this.dom.qspiImageVal = imgVal;
    imgKv.appendChild(imgVal);

    const bootKv = document.createElement('div');
    bootKv.className = 'vhds-qspi-kv';
    bootKv.innerHTML = '<div style="font-size:9.5px;color:var(--vhds-text-muted);">POWER-ON AUTO-BOOT</div>';
    const bootVal = document.createElement('div');
    bootVal.style.fontWeight = '700';
    bootVal.textContent = 'Standby (JTAG Volatile)';
    this.dom.qspiBootVal = bootVal;
    bootKv.appendChild(bootVal);

    meta.append(imgKv, bootKv);

    const progBar = document.createElement('div');
    progBar.className = 'vhds-qspi-progress';
    const progFill = document.createElement('div');
    progFill.className = 'vhds-qspi-progress-fill';
    progBar.appendChild(progFill);
    this.dom.qspiProgBar = progBar;
    this.dom.qspiProgFill = progFill;

    const btnRow = document.createElement('div');
    btnRow.style.display = 'flex';
    btnRow.style.flexWrap = 'wrap';
    btnRow.style.gap = '8px';

    const programBtn = document.createElement('button');
    programBtn.type = 'button';
    programBtn.className = 'vhds-btn vhds-btn-primary';
    programBtn.textContent = '💾 Program QSPI Flash (.mcs)';
    this.dom.qspiProgramBtn = programBtn;

    const eraseBtn = document.createElement('button');
    eraseBtn.type = 'button';
    eraseBtn.className = 'vhds-btn vhds-btn-danger';
    eraseBtn.textContent = '🗑 Erase Flash';
    this.dom.qspiEraseBtn = eraseBtn;

    btnRow.append(programBtn, eraseBtn);

    const hint = document.createElement('div');
    hint.className = 'vhds-hint-box';
    hint.textContent =
      'Non-volatile Configuration Memory: Program the active design (.mcs) to QSPI Flash so unplugging and re-plugging Micro-USB (J4) automatically boots the Artix-7 FPGA from Flash and illuminates LD19 DONE.';

    card.append(head, meta, progBar, btnRow, hint);
    dash.appendChild(card);
    return dash;
  }

  _buildPs2Dashboard() {
    const dash = document.createElement('div');
    dash.className = 'vhds-dashboard';

    const topRow = document.createElement('div');
    topRow.className = 'vhds-ps2-top';

    const typeInput = document.createElement('input');
    typeInput.type = 'text';
    typeInput.className = 'vhds-input vhds-ps2-input';
    typeInput.placeholder = 'Type to send PS/2 Set-2 Scancodes (focus here & press keys)...';
    typeInput.title = 'Press keys here to inject PS/2 Set-2 Make + Break (0xF0) scancodes on C17/B17';
    this.dom.ps2Input = typeInput;

    const lastBox = document.createElement('div');
    lastBox.className = 'vhds-ps2-last';
    lastBox.textContent = 'Last TX: — (PS2Clk: C17 · PS2Data: B17)';
    this.dom.ps2LastBox = lastBox;

    topRow.append(typeInput, lastBox);

    const pad = document.createElement('div');
    pad.className = 'vhds-ps2-pad';

    const mkKeyRow = (groupLabel, keys) => {
      const row = document.createElement('div');
      row.className = 'vhds-ps2-row';
      const lbl = document.createElement('span');
      lbl.className = 'vhds-ps2-group-label';
      lbl.textContent = groupLabel;
      row.appendChild(lbl);

      for (const k of keys) {
        const code = PS2_SET2_MAP[k];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vhds-key-btn';
        btn.dataset.ps2Key = k;
        btn.textContent = k;
        btn.title = `${k} — Make: 0x${code.toString(16).toUpperCase().padStart(2, '0')} · Break: 0xF0 0x${code.toString(16).toUpperCase().padStart(2, '0')}`;
        row.appendChild(btn);
      }
      return row;
    };

    pad.append(
      mkKeyRow('Digits', PS2_KEYPAD_DIGITS),
      mkKeyRow('Hex A–F', PS2_KEYPAD_HEX),
      mkKeyRow('WASD', PS2_KEYPAD_WASD),
      mkKeyRow('Arrows', PS2_KEYPAD_NAV),
      mkKeyRow('Control', PS2_KEYPAD_CTRL)
    );
    this.dom.ps2Pad = pad;

    const logStrip = document.createElement('div');
    logStrip.className = 'vhds-ps2-log';
    logStrip.textContent = 'PS/2 TX Queue: Click any key or type above to transmit Set-2 Make + 0xF0 Break frames.';
    this.dom.ps2LogStrip = logStrip;

    dash.append(topRow, pad, logStrip);
    return dash;
  }

  /* ==========================================================================
   * Event Binding
   * ======================================================================== */

  _on(target, evt, handler, opts) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(evt, handler, opts);
    this._cleanupFns.push(() => target.removeEventListener(evt, handler, opts));
  }

  _scheduleTimer(fn, ms) {
    const id = setTimeout(() => {
      this._timers.delete(id);
      if (!this._destroyed) fn();
    }, ms);
    this._timers.add(id);
    return id;
  }

  _bindEvents() {
    // 1. Tree items & Top Tab Bar
    for (const [tabKey, el] of Object.entries(this.dom.treeItems)) {
      this._on(el, 'click', () => this.setActiveTab(tabKey));
      this._on(el, 'keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.setActiveTab(tabKey);
        }
      });
    }
    for (const [tabKey, btn] of Object.entries(this.dom.tabBtns)) {
      this._on(btn, 'click', () => this.setActiveTab(tabKey));
    }

    // 2. Physical Basys 3 (Vivado CLI) footer buttons
    this._on(this.dom.buildRealBitBtn, 'click', () => {
      this.callbacks.onBuildRealBit?.();
    });
    this._on(this.dom.flashRealBoardBtn, 'click', () => {
      this.callbacks.onFlashRealBoard?.();
    });

    // 3. ILA Controls
    this._on(this.dom.ilaChannelSelect, 'change', (e) => {
      this.ilaConfig.channel = e.target.value;
      if (!this.ilaChannels.some((c) => c.name === this.ilaConfig.channel)) {
        this._rebuildChannelBuffers();
      }
      this._drawIlaCanvas();
    });

    const syncValInputState = () => {
      const op = normalizeTriggerOp(this.dom.ilaOpSelect.value);
      this.ilaConfig.op = op;
      const isEdge = op === 'R' || op === 'F' || op === 'B';
      this.dom.ilaValInput.disabled = isEdge;
    };
    this._on(this.dom.ilaOpSelect, 'change', syncValInputState);
    syncValInputState();

    const commitIlaVal = () => {
      const parsed = parseNumericInput(this.dom.ilaValInput.value);
      if (parsed !== null) {
        this.ilaConfig.targetVal = parsed;
      }
    };
    this._on(this.dom.ilaValInput, 'input', commitIlaVal);
    this._on(this.dom.ilaValInput, 'keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') commitIlaVal();
    });

    this._on(this.dom.ilaPosRange, 'input', (e) => {
      const pct = Math.max(10, Math.min(90, Number(e.target.value) || 50));
      this.ilaConfig.triggerPositionPct = pct;
      this.dom.ilaPosVal.textContent = `${pct}%`;
    });

    this._on(this.dom.ilaArmBtn, 'click', () => {
      commitIlaVal();
      this.armIla();
    });
    this._on(this.dom.ilaImmBtn, 'click', () => this.triggerImmediate());
    this._on(this.dom.ilaStopBtn, 'click', () => this.stopIla());

    this._on(this.dom.ilaSurferBtn, 'click', () => {
      const vcd = this.exportIlaVcd();
      const name = `${this.conn.designName || 'basys3'}_hw_ila_1.vcd`;
      if (typeof this.callbacks.onOpenIlaInSurfer === 'function') {
        this.callbacks.onOpenIlaInSurfer(vcd, name);
      } else {
        triggerFileDownload(vcd, name, 'text/plain;charset=utf-8');
      }
    });

    this._on(this.dom.ilaVcdBtn, 'click', () => {
      const vcd = this.exportIlaVcd();
      const name = `${this.conn.designName || 'basys3'}_hw_ila_1.vcd`;
      triggerFileDownload(vcd, name, 'text/plain;charset=utf-8');
    });

    this._on(this.dom.ilaCsvBtn, 'click', () => {
      const csv = this.exportIlaCsv();
      const name = `${this.conn.designName || 'basys3'}_hw_ila_1.csv`;
      triggerFileDownload(csv, name, 'text/csv;charset=utf-8');
    });

    // ILA Canvas hover cursor
    this._on(this.dom.ilaCanvas, 'pointermove', (e) => {
      const rect = this.dom.ilaCanvas.getBoundingClientRect();
      const labelW = 104;
      const plotW = Math.max(1, rect.width - labelW - 10);
      const relX = e.clientX - rect.left - labelW;
      const n = this._getActiveIlaCount();
      if (relX < 0 || n === 0) {
        this._ilaHoverSample = -1;
      } else {
        const frac = Math.min(0.9999, Math.max(0, relX / plotW));
        this._ilaHoverSample = Math.floor(frac * n);
      }
      this._drawIlaCanvas();
    });

    this._on(this.dom.ilaCanvas, 'pointerleave', () => {
      this._ilaHoverSample = -1;
      this._syncIlaStatusDom();
      this._drawIlaCanvas();
    });

    // 4. VIO Controls
    this._on(this.dom.vioFilterInput, 'input', (e) => {
      this._vioFilter = String(e.target.value || '').trim().toLowerCase();
      this._renderVioTable(true);
    });
    this._on(this.dom.vioFilterInput, 'keydown', (e) => e.stopPropagation());

    this._on(this.dom.vioRadixSelect, 'change', (e) => {
      this._vioRadix = e.target.value || 'hex';
      this._renderVioTable(true);
    });
    this._on(this.dom.vioRefreshBtn, 'click', () => this._renderVioTable(true));

    // 5. XADC Sliders
    for (const ch of JXADC_CHANNELS) {
      const slider = this.dom.xadcSliders[ch.idx];
      this._on(slider, 'input', () => {
        const volts = Math.max(0, Math.min(1, Number(slider.value) / 1000));
        this._xadcVoltages[ch.idx] = volts;
        const adc12 = Math.min(0xfff, Math.round(volts * 4095));
        this.dom.xadcReadouts[ch.idx].textContent =
          `${volts.toFixed(3)} V · 0x${adc12.toString(16).toUpperCase().padStart(3, '0')}`;
        this.sim?.setXadcVoltage?.(ch.idx, volts);
        this.callbacks.onXadcChange?.(ch.idx, volts);
      });
    }

    // 6. QSPI Flash Buttons
    this._on(this.dom.qspiProgramBtn, 'click', () => {
      this._runQspiProgramAnimation();
      let ok = true;
      if (typeof this.callbacks.onProgramQspi === 'function') {
        const res = this.callbacks.onProgramQspi();
        if (res === false) ok = false;
      }
      if (ok) {
        this.conn.qspiFlashed = true;
        this.conn.qspiDesignName = this.conn.designName || this.conn.qspiDesignName || 'basys3_design';
        this._syncConnectionDom();
      }
    });

    this._on(this.dom.qspiEraseBtn, 'click', () => {
      this.callbacks.onEraseQspi?.();
      this.conn.qspiFlashed = false;
      this.conn.qspiDesignName = '';
      this._syncConnectionDom();
    });

    // 7. PS/2 Keyboard Pad & Text Input
    this._on(this.dom.ps2Pad, 'click', (e) => {
      const btn = e.target.closest('.vhds-key-btn');
      if (!btn) return;
      const keyName = btn.dataset.ps2Key;
      const code = PS2_SET2_MAP[keyName];
      if (code === undefined) return;
      btn.classList.add('is-flash');
      this._scheduleTimer(() => btn.classList.remove('is-flash'), 120);
      this._emitPs2Key(code, keyName);
    });

    this._on(this.dom.ps2Input, 'keydown', (e) => {
      e.stopPropagation();
      const rawKey = e.key === ' ' ? 'SPACE' : String(e.key || '').toUpperCase();
      const code = PS2_SET2_MAP[rawKey];
      if (code !== undefined) {
        e.preventDefault();
        const label = e.key === ' ' ? 'SPACE' : rawKey.replace(/^ARROW/, '');
        this._emitPs2Key(code, label);
        this.dom.ps2Input.value = `Sent: ${label} (0x${code.toString(16).toUpperCase().padStart(2, '0')})`;
      }
    });

    // 8. Responsive High-DPI Canvas ResizeObserver
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === this.dom.ilaCanvasWrap) this._drawIlaCanvas();
          else if (entry.target === this.dom.xadcCanvasWrap) this._drawXadcCanvas();
        }
      });
      if (this.dom.ilaCanvasWrap) this._resizeObserver.observe(this.dom.ilaCanvasWrap);
      if (this.dom.xadcCanvasWrap) this._resizeObserver.observe(this.dom.xadcCanvasWrap);
    }
  }

  /* ==========================================================================
   * Internal UI Synchronization & Renderers
   * ======================================================================== */

  _populateIlaChannelDropdown() {
    const sel = this.dom.ilaChannelSelect;
    if (!sel) return;
    const prev = this.ilaConfig.channel;
    sel.innerHTML = '';

    const all = [...BUILTIN_CHANNELS, ...this.availableInternalProbes];
    let hasPrev = false;
    for (const ch of all) {
      const opt = document.createElement('option');
      opt.value = ch.name;
      opt.textContent = ch.name;
      if (ch.name === prev) {
        opt.selected = true;
        hasPrev = true;
      }
      sel.appendChild(opt);
    }
    if (!hasPrev && all.length > 0) {
      this.ilaConfig.channel = all[0].name;
      sel.value = all[0].name;
    }
  }

  _syncConnectionDom() {
    if (!this.dom.root) return;

    // xc7a35t_0 status badge
    if (this.dom.fpgaBadge) {
      if (this.conn.usbConnected && this.conn.bitfileLoaded) {
        this.dom.fpgaBadge.textContent = 'Programmed';
        this.dom.fpgaBadge.className = 'vhds-badge is-ok';
      } else if (this.conn.usbConnected) {
        this.dom.fpgaBadge.textContent = 'Connected';
        this.dom.fpgaBadge.className = 'vhds-badge is-info';
      } else {
        this.dom.fpgaBadge.textContent = 'Offline';
        this.dom.fpgaBadge.className = 'vhds-badge is-warn';
      }
    }

    // QSPI Flash badges & dashboard
    if (this.dom.treeQspiBadge) {
      this.dom.treeQspiBadge.textContent = this.conn.qspiFlashed ? 'Flashed' : 'Empty';
      this.dom.treeQspiBadge.className = `vhds-badge ${this.conn.qspiFlashed ? 'is-ok' : ''}`.trim();
    }
    if (this.dom.qspiStatusBadge) {
      this.dom.qspiStatusBadge.textContent = this.conn.qspiFlashed ? 'Programmed' : 'Empty';
      this.dom.qspiStatusBadge.className = `vhds-badge ${this.conn.qspiFlashed ? 'is-ok' : 'is-warn'}`;
    }
    if (this.dom.qspiImageVal) {
      this.dom.qspiImageVal.textContent = this.conn.qspiFlashed
        ? `${this.conn.qspiDesignName || this.conn.designName || 'design'}.mcs`
        : 'Empty (0xFFFFFFFF — Erased)';
    }
    if (this.dom.qspiBootVal) {
      this.dom.qspiBootVal.textContent = this.conn.qspiFlashed
        ? 'Enabled (Auto-Boots on USB J4 Plug-in)'
        : 'Standby (Volatile JTAG SRAM)';
    }
    if (this.dom.qspiEraseBtn) {
      this.dom.qspiEraseBtn.disabled = !this.conn.qspiFlashed;
    }

    // Physical Vivado CLI footer badge
    if (this.dom.cliBadge) {
      this.dom.cliBadge.textContent = this.conn.vivadoCliAvailable ? 'Ready' : 'Local';
      this.dom.cliBadge.className = `vhds-badge ${this.conn.vivadoCliAvailable ? 'is-ok' : 'is-info'}`;
    }
  }

  _syncIlaStatusDom() {
    if (!this.dom.root) return;

    let treeText = 'IDLE';
    let badgeClass = '';
    let pillText = 'IDLE';

    if (this.ilaState === 'WAITING') {
      treeText = 'ARMED';
      badgeClass = 'is-warn';
      pillText = this._pendingPostCapture ? 'CAPTURING POST-TRIG...' : 'WAITING FOR TRIGGER';
    } else if (this.ilaState === 'TRIGGERED') {
      treeText = 'TRIG';
      badgeClass = 'is-err';
      pillText = 'TRIGGERED';
    }

    if (this.dom.treeIlaBadge) {
      this.dom.treeIlaBadge.textContent = treeText;
      this.dom.treeIlaBadge.className = `vhds-badge ${badgeClass}`.trim();
    }
    if (this.dom.ilaStatePill) {
      this.dom.ilaStatePill.textContent = pillText;
      this.dom.ilaStatePill.className = `vhds-badge ${badgeClass}`.trim();
    }

    const n = this._getActiveIlaCount();
    if (this.dom.ilaCountSpan) {
      const trigInfo = this.ilaState === 'TRIGGERED' && this._triggerIndex >= 0
        ? ` · T @ sample #${this._triggerIndex}`
        : '';
      this.dom.ilaCountSpan.textContent = `${n} / ${ILA_DEPTH} samples${trigInfo}`;
    }
  }

  _getActiveIlaCount() {
    return (this.ilaState === 'TRIGGERED' || this._pendingPostCapture)
      ? this._capCount
      : this._ringCount;
  }

  _getActiveIlaSample(chIdx, chronologicalIdx) {
    if (this.ilaState === 'TRIGGERED' || this._pendingPostCapture) {
      return this._capData[chIdx]?.[chronologicalIdx] ?? 0;
    }
    const start = this._ringCount < ILA_DEPTH ? 0 : this._ringWritePtr;
    const rIdx = (start + chronologicalIdx) % ILA_DEPTH;
    return this._ringData[chIdx]?.[rIdx] ?? 0;
  }

  _getActiveIlaCycle(chronologicalIdx) {
    if (this.ilaState === 'TRIGGERED' || this._pendingPostCapture) {
      return this._capCycles[chronologicalIdx] ?? 0;
    }
    const start = this._ringCount < ILA_DEPTH ? 0 : this._ringWritePtr;
    const rIdx = (start + chronologicalIdx) % ILA_DEPTH;
    return this._ringCycles[rIdx] ?? 0;
  }

  _drawIlaCanvas() {
    const canvas = this.dom.ilaCanvas;
    const wrap = this.dom.ilaCanvasWrap;
    if (!canvas || !wrap) return;

    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const cssW = Math.max(280, wrap.clientWidth || 620);
    const cssH = Math.max(150, wrap.clientHeight || 196);
    const targetW = Math.floor(cssW * dpr);
    const targetH = Math.floor(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Dark Vivado ILA plot surface
    ctx.fillStyle = '#0c1118';
    ctx.fillRect(0, 0, cssW, cssH);

    const labelW = 104;
    const plotX = labelW;
    const plotW = Math.max(40, cssW - labelW - 10);
    const chCount = Math.max(1, this.ilaChannels.length);
    const topMargin = 14;
    const laneH = (cssH - topMargin) / chCount;

    // Grid lines
    ctx.strokeStyle = 'rgba(84, 102, 130, 0.22)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 8; g++) {
      const gx = Math.round(plotX + (plotW * g) / 8) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, topMargin);
      ctx.lineTo(gx, cssH);
      ctx.stroke();
    }

    // Label gutter
    ctx.fillStyle = '#121822';
    ctx.fillRect(0, 0, labelW - 1, cssH);
    ctx.strokeStyle = '#273142';
    ctx.beginPath();
    ctx.moveTo(labelW - 0.5, 0);
    ctx.lineTo(labelW - 0.5, cssH);
    ctx.stroke();

    // Top ruler strip
    ctx.fillStyle = '#141c28';
    ctx.fillRect(plotX, 0, cssW - plotX, topMargin);
    ctx.strokeStyle = '#263042';
    ctx.beginPath();
    ctx.moveTo(0, topMargin - 0.5);
    ctx.lineTo(cssW, topMargin - 0.5);
    ctx.stroke();

    const n = this._getActiveIlaCount();
    const denom = Math.max(1, (this.ilaState === 'TRIGGERED' ? Math.max(n - 1, 1) : ILA_DEPTH - 1));
    const stepX = plotW / denom;

    for (let c = 0; c < this.ilaChannels.length; c++) {
      const ch = this.ilaChannels[c];
      const laneTop = topMargin + c * laneH;
      const laneMid = laneTop + laneH * 0.5;
      const highY = laneTop + 3;
      const lowY = laneTop + laneH - 3;

      ctx.strokeStyle = 'rgba(56, 68, 90, 0.42)';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(laneTop + laneH) + 0.5);
      ctx.lineTo(cssW, Math.round(laneTop + laneH) + 0.5);
      ctx.stroke();

      const isTrigCh = ch.name === this.ilaConfig.channel;
      ctx.fillStyle = isTrigCh ? '#fbbf24' : '#cbd5e1';
      ctx.font = `${isTrigCh ? '700' : '600'} 10px "Cascadia Mono", Consolas, monospace`;
      ctx.textBaseline = 'middle';
      ctx.fillText((isTrigCh ? '▸' : '') + ch.name.slice(0, 12), 5, laneMid);

      if (n === 0) continue;

      if (ch.width <= 1) {
        ctx.strokeStyle = '#34d399';
        ctx.fillStyle = 'rgba(52, 211, 153, 0.12)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let prevY = null;
        for (let i = 0; i < n; i++) {
          const bit = this._getActiveIlaSample(c, i) ? 1 : 0;
          const x = plotX + i * stepX;
          const y = bit ? highY : lowY;
          if (i === 0) ctx.moveTo(x, y);
          else {
            if (prevY !== y) ctx.lineTo(x, prevY);
            ctx.lineTo(x, y);
          }
          if (bit) ctx.fillRect(x, highY, Math.max(1, stepX), lowY - highY);
          prevY = y;
        }
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 1.2;
        let segStart = 0;
        let segVal = this._getActiveIlaSample(c, 0);

        for (let i = 1; i <= n; i++) {
          const curVal = i < n ? this._getActiveIlaSample(c, i) : null;
          if (i === n || curVal !== segVal) {
            const x0 = plotX + segStart * stepX;
            const x1 = plotX + (i - 1) * stepX + Math.max(stepX, 2);
            const bevel = Math.min(3, (x1 - x0) * 0.3);

            ctx.fillStyle = 'rgba(59, 130, 246, 0.13)';
            ctx.beginPath();
            ctx.moveTo(x0, laneMid);
            ctx.lineTo(x0 + bevel, highY);
            ctx.lineTo(x1 - bevel, highY);
            ctx.lineTo(x1, laneMid);
            ctx.lineTo(x1 - bevel, lowY);
            ctx.lineTo(x0 + bevel, lowY);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            if (x1 - x0 > 42) {
              ctx.fillStyle = '#e0f2fe';
              ctx.font = '9.5px "Cascadia Mono", Consolas, monospace';
              ctx.fillText(formatHex(segVal, ch.width), x0 + bevel + 4, laneMid + 0.5);
            }

            segStart = i;
            segVal = curVal;
          }
        }
      }
    }

    if (n === 0) {
      ctx.fillStyle = '#7c8ca6';
      ctx.font = '11px "Cascadia Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        this.ilaState === 'WAITING'
          ? `Armed: Waiting for ${this.ilaConfig.channel} ${this.ilaConfig.op} ${formatHex(this.ilaConfig.targetVal, 16)}...`
          : 'Run simulation and click "Run Trigger (Arm)" or "Trigger Immediate"...',
        plotX + 14,
        topMargin + (cssH - topMargin) / 2
      );
    }

    // Vertical red Trigger "T" Marker Line when TRIGGERED (or collecting post-trigger)
    if ((this.ilaState === 'TRIGGERED' || this._pendingPostCapture) && this._triggerIndex >= 0 && n > 0) {
      const tx = Math.round(plotX + this._triggerIndex * stepX) + 0.5;
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(tx, topMargin);
      ctx.lineTo(tx, cssH);
      ctx.stroke();
      ctx.restore();

      // Red "T" Flag Badge in top ruler
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(tx - 7, 1, 14, topMargin - 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9.5px "Cascadia Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('T', tx, topMargin / 2 + 0.5);
      ctx.textAlign = 'left';
    }

    // Hover crosshair cursor
    if (this._ilaHoverSample >= 0 && this._ilaHoverSample < n) {
      const sIdx = this._ilaHoverSample;
      const cx = Math.round(plotX + sIdx * stepX) + 0.5;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, topMargin);
      ctx.lineTo(cx, cssH);
      ctx.stroke();

      if (this.dom.ilaHoverSpan) {
        const cyc = Math.floor(this._getActiveIlaCycle(sIdx));
        const parts = [`#${sIdx} (clk ${cyc.toLocaleString('en-US')})`];
        for (let c = 0; c < Math.min(4, this.ilaChannels.length); c++) {
          const ch = this.ilaChannels[c];
          const v = this._getActiveIlaSample(c, sIdx);
          parts.push(`${ch.name}=${ch.width <= 1 ? (v ? '1' : '0') : formatHex(v, ch.width)}`);
        }
        this.dom.ilaHoverSpan.textContent = parts.join(' · ');
      }
    }

    ctx.restore();
  }

  /* ---------------- VIO Probes Table ---------------- */

  _collectVioProbes() {
    const fromSim = this.sim?.getVioProbes?.();
    if (Array.isArray(fromSim) && fromSim.length > 0) {
      return fromSim;
    }

    // Graceful fallback from latest snapshot so VIO always shows live board buses
    const snap = this._lastSnapshot;
    const ledVal = (snap?.ledMask ?? 0) & 0xffff;
    const swVal = (snap?.swMask ?? snap?.switchesWord ?? 0) & 0xffff;
    const btnVal = (snap?.btnMask ?? 0) & 0x1f;
    const segVal = snap?.sevenSeg?.rawSeg ?? 0x7f;
    const anVal = snap?.sevenSeg?.rawAn ?? 0x0f;

    return [
      { name: 'sw',  width: 16, value: swVal,  isPort: true, writable: true },
      { name: 'btn', width: 5,  value: btnVal, isPort: true, writable: true },
      { name: 'led', width: 16, value: ledVal, isPort: true, writable: false },
      { name: 'seg', width: 7,  value: segVal, isPort: true, writable: false },
      { name: 'an',  width: 4,  value: anVal,  isPort: true, writable: false },
    ];
  }

  _refreshVioCountBadge() {
    const probes = this._collectVioProbes();
    this._vioProbes = probes;
    if (this.dom.treeVioBadge) {
      this.dom.treeVioBadge.textContent = String(probes.length);
    }
  }

  _renderVioTable(rebuildDom = false) {
    if (!this.dom.vioTbody) return;
    const probes = this._collectVioProbes();
    this._vioProbes = probes;

    if (this.dom.treeVioBadge) {
      this.dom.treeVioBadge.textContent = String(probes.length);
    }

    const filtered = this._vioFilter
      ? probes.filter((p) => String(p.name || '').toLowerCase().includes(this._vioFilter))
      : probes;

    // Fast in-place value update when structure hasn't changed (preserves focused inputs!)
    const existingRows = this.dom.vioTbody.querySelectorAll('tr[data-probe]');
    if (!rebuildDom && existingRows.length === filtered.length) {
      let matchAll = true;
      for (let i = 0; i < filtered.length; i++) {
        if (existingRows[i].dataset.probe !== filtered[i].name) {
          matchAll = false;
          break;
        }
      }
      if (matchAll) {
        for (let i = 0; i < filtered.length; i++) {
          const p = filtered[i];
          const valCell = existingRows[i].querySelector('.vhds-vio-val');
          if (valCell) valCell.textContent = formatByRadix(p.value, p.width, this._vioRadix);
          const bitBtn = existingRows[i].querySelector('.vhds-vio-bit-btn');
          if (bitBtn) {
            const bit = (toUnsignedNumeric(p.value) & 1) ? 1 : 0;
            bitBtn.textContent = `Toggle (${bit} → ${bit ^ 1})`;
            bitBtn.dataset.curBit = String(bit);
          }
        }
        return;
      }
    }

    this.dom.vioTbody.innerHTML = '';

    if (filtered.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
      td.style.textAlign = 'center';
      td.style.padding = '14px';
      td.style.color = 'var(--vhds-text-muted)';
      td.textContent = 'No matching VIO probes found. Synthesize & program a design to inspect internal nets.';
      tr.appendChild(td);
      this.dom.vioTbody.appendChild(tr);
      return;
    }

    for (const probe of filtered.slice(0, 80)) {
      const tr = document.createElement('tr');
      tr.dataset.probe = probe.name;

      const tdName = document.createElement('td');
      tdName.className = 'vhds-mono';
      tdName.style.fontWeight = '600';
      tdName.textContent = probe.name;

      const tdWidth = document.createElement('td');
      tdWidth.className = 'vhds-mono';
      tdWidth.textContent = `${probe.width || 1}b`;

      const tdType = document.createElement('td');
      const kindBadge = document.createElement('span');
      kindBadge.className = `vhds-badge ${probe.writable ? 'is-ok' : ''}`.trim();
      kindBadge.textContent = `${probe.isPort ? 'Port' : 'Internal'} · ${probe.writable ? 'RW' : 'RO'}`;
      tdType.appendChild(kindBadge);

      const tdVal = document.createElement('td');
      tdVal.className = 'vhds-mono vhds-vio-val';
      tdVal.style.fontWeight = '700';
      tdVal.textContent = formatByRadix(probe.value, probe.width, this._vioRadix);

      const tdForce = document.createElement('td');
      if (probe.writable) {
        const wrap = document.createElement('div');
        wrap.className = 'vhds-vio-force-cell';

        if ((probe.width || 1) <= 1) {
          const curBit = (toUnsignedNumeric(probe.value) & 1) ? 1 : 0;
          const toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.className = 'vhds-btn vhds-btn-compact vhds-vio-bit-btn';
          toggleBtn.dataset.curBit = String(curBit);
          toggleBtn.textContent = `Toggle (${curBit} → ${curBit ^ 1})`;
          toggleBtn.addEventListener('click', () => {
            const nextBit = (Number(toggleBtn.dataset.curBit) || 0) ^ 1;
            this._driveVioProbe(probe.name, nextBit);
          });
          wrap.appendChild(toggleBtn);
        } else {
          const inp = document.createElement('input');
          inp.type = 'text';
          inp.className = 'vhds-input';
          inp.style.width = '92px';
          inp.style.height = '22px';
          inp.placeholder = formatHex(probe.value, probe.width);
          inp.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              const parsed = parseNumericInput(inp.value);
              if (parsed !== null) this._driveVioProbe(probe.name, parsed);
            }
          });

          const setBtn = document.createElement('button');
          setBtn.type = 'button';
          setBtn.className = 'vhds-btn vhds-btn-compact vhds-btn-primary';
          setBtn.textContent = 'Set';
          setBtn.addEventListener('click', () => {
            const parsed = parseNumericInput(inp.value);
            if (parsed !== null) this._driveVioProbe(probe.name, parsed);
          });
          wrap.append(inp, setBtn);
        }
        tdForce.appendChild(wrap);
      } else {
        const ro = document.createElement('span');
        ro.style.color = 'var(--vhds-text-muted)';
        ro.style.fontSize = '10.5px';
        ro.textContent = 'Monitor Only';
        tdForce.appendChild(ro);
      }

      tr.append(tdName, tdWidth, tdType, tdVal, tdForce);
      this.dom.vioTbody.appendChild(tr);
    }
  }

  _driveVioProbe(probeName, intVal) {
    this.sim?.setVioProbeValue?.(probeName, intVal);
    this.callbacks.onDriveVioProbe?.(probeName, intVal);
    this._renderVioTable(false);
  }

  /* ---------------- XADC System Monitor ---------------- */

  _updateXadcFromSnapshot(snapshot, shouldDraw) {
    this._xadcTick++;
    const ledMask = snapshot?.ledMask ?? 0;
    const toggles = popcount32((ledMask ^ this._prevLedMask) & 0xffff);
    this._prevLedMask = ledMask;

    const simXadc = this.sim?.getXadcState?.();
    const waveA = Math.sin(this._xadcTick * 0.27);
    const waveB = Math.cos(this._xadcTick * 0.19);
    const activityHeat = Math.min(3.8, toggles * 0.22 + (this.conn.bitfileLoaded ? 1.6 : 0));

    const baseTemp = typeof simXadc?.tempC === 'number' ? simXadc.tempC : 41.2;
    const baseVccInt = typeof simXadc?.vccint === 'number' ? simXadc.vccint : 1.000;
    const baseVccAux = typeof simXadc?.vccaux === 'number' ? simXadc.vccaux : 1.800;
    const baseVccBram = typeof simXadc?.vccbram === 'number' ? simXadc.vccbram : 1.000;

    // Smooth thermal inertia + realistic subtle millivolt ripple
    const targetTemp = baseTemp + activityHeat + waveA * 0.35;
    this._xadcCurrent.tempC = this._xadcCurrent.tempC * 0.78 + targetTemp * 0.22;
    this._xadcCurrent.vccint = baseVccInt - toggles * 0.0004 + waveB * 0.003;
    this._xadcCurrent.vccaux = baseVccAux + waveA * 0.004;
    this._xadcCurrent.vccbram = baseVccBram - toggles * 0.0002 + waveB * 0.002;

    const pushHist = (arr, v) => {
      arr.push(v);
      if (arr.length > XADC_HISTORY_LEN) arr.shift();
    };
    pushHist(this._xadcHistory.tempC, this._xadcCurrent.tempC);
    pushHist(this._xadcHistory.vccint, this._xadcCurrent.vccint);
    pushHist(this._xadcHistory.vccaux, this._xadcCurrent.vccaux);
    pushHist(this._xadcHistory.vccbram, this._xadcCurrent.vccbram);

    if (this.dom.treeXadcBadge) {
      this.dom.treeXadcBadge.textContent = `${this._xadcCurrent.tempC.toFixed(1)}°C`;
    }

    if (shouldDraw) {
      this._renderXadcReadouts();
      this._drawXadcCanvas();
    }
  }

  _renderXadcReadouts() {
    if (!this.dom.xadcTempVal) return;
    this.dom.xadcTempVal.textContent = `${this._xadcCurrent.tempC.toFixed(1)} °C`;
    this.dom.xadcVccIntVal.textContent = `${this._xadcCurrent.vccint.toFixed(3)} V`;
    this.dom.xadcVccAuxVal.textContent = `${this._xadcCurrent.vccaux.toFixed(3)} V`;
    this.dom.xadcVccBramVal.textContent = `${this._xadcCurrent.vccbram.toFixed(3)} V`;
  }

  _drawXadcCanvas() {
    const canvas = this.dom.xadcCanvas;
    const wrap = this.dom.xadcCanvasWrap;
    if (!canvas || !wrap) return;

    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const cssW = Math.max(240, wrap.clientWidth || 540);
    const cssH = Math.max(88, wrap.clientHeight || 106);
    const targetW = Math.floor(cssW * dpr);
    const targetH = Math.floor(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#0c1118';
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle horizontal grid
    ctx.strokeStyle = 'rgba(90, 108, 138, 0.22)';
    ctx.lineWidth = 1;
    for (let r = 1; r <= 3; r++) {
      const y = Math.round((cssH * r) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    }

    const plotSeries = (arr, minVal, maxVal, color) => {
      if (!arr || arr.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const padT = 18;
      const padB = 8;
      const plotH = Math.max(10, cssH - padT - padB);
      for (let i = 0; i < arr.length; i++) {
        const x = (i / (XADC_HISTORY_LEN - 1)) * (cssW - 12) + 6;
        const frac = Math.max(0, Math.min(1, (arr[i] - minVal) / (maxVal - minVal)));
        const y = padT + (1 - frac) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    plotSeries(this._xadcHistory.tempC, 30, 60, '#fb923c');
    plotSeries(this._xadcHistory.vccaux, 1.70, 1.90, '#34d399');
    plotSeries(this._xadcHistory.vccint, 0.94, 1.06, '#38bdf8');
    plotSeries(this._xadcHistory.vccbram, 0.94, 1.06, '#c084fc');

    // Legend bar
    const legend = [
      ['Temp', '#fb923c'],
      ['VCCINT', '#38bdf8'],
      ['VCCAUX', '#34d399'],
      ['VCCBRAM', '#c084fc'],
    ];
    let lx = 8;
    ctx.font = '600 9.5px "Cascadia Mono", Consolas, monospace';
    ctx.textBaseline = 'middle';
    for (const [lbl, col] of legend) {
      ctx.fillStyle = col;
      ctx.fillRect(lx, 7, 8, 3);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(lbl, lx + 11, 8.5);
      lx += 64;
    }

    ctx.restore();
  }

  /* ---------------- QSPI Flash Progress Animation ---------------- */

  _runQspiProgramAnimation() {
    if (!this.dom.qspiProgBar || !this.dom.qspiProgFill) return;
    this.dom.qspiProgBar.classList.add('is-visible');
    this.dom.qspiProgFill.style.width = '18%';
    this._scheduleTimer(() => {
      if (this.dom.qspiProgFill) this.dom.qspiProgFill.style.width = '68%';
    }, 140);
    this._scheduleTimer(() => {
      if (this.dom.qspiProgFill) this.dom.qspiProgFill.style.width = '100%';
    }, 320);
    this._scheduleTimer(() => {
      if (this.dom.qspiProgBar) this.dom.qspiProgBar.classList.remove('is-visible');
      if (this.dom.qspiProgFill) this.dom.qspiProgFill.style.width = '0%';
    }, 900);
  }

  /* ---------------- PS/2 Scancode Transmission ---------------- */

  _sendPs2Byte(byteVal, label) {
    const b = byteVal & 0xff;
    if (typeof this.callbacks.onSendPs2Key === 'function') {
      this.callbacks.onSendPs2Key(b, label);
    } else {
      this.sim?.sendPs2Scancode?.(b);
    }
  }

  _emitPs2Key(makeCode, label) {
    const hex = '0x' + (makeCode & 0xff).toString(16).toUpperCase().padStart(2, '0');
    this._sendPs2Byte(makeCode, label);

    // Automatic PS/2 Set-2 Break sequence (0xF0 + makeCode)
    this._scheduleTimer(() => {
      this._sendPs2Byte(0xf0, `${label} [Break Prefix]`);
    }, 35);
    this._scheduleTimer(() => {
      this._sendPs2Byte(makeCode, `${label} [Break]`);
    }, 70);

    this._ps2LastText = `Last Key: '${label}' · Make: ${hex} · Break: 0xF0 ${hex}`;
    this._ps2History.unshift(`${label}(${hex})`);
    if (this._ps2History.length > 8) this._ps2History.pop();

    if (this.dom.ps2LastBox) {
      this.dom.ps2LastBox.textContent = this._ps2LastText;
    }
    if (this.dom.treePs2Badge) {
      this.dom.treePs2Badge.textContent = hex;
      this.dom.treePs2Badge.className = 'vhds-badge is-info';
    }
    if (this.dom.ps2LogStrip) {
      this.dom.ps2LogStrip.innerHTML = '';
      const hdr = document.createElement('span');
      hdr.style.color = 'var(--vhds-text-muted)';
      hdr.textContent = 'Recent TX:';
      this.dom.ps2LogStrip.appendChild(hdr);
      for (const item of this._ps2History) {
        const chip = document.createElement('span');
        chip.className = 'vhds-badge is-info';
        chip.textContent = item;
        this.dom.ps2LogStrip.appendChild(chip);
      }
    }
  }
}

export default VivadoHardwareDebugStudio;
