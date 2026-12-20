/**
 * WEBverilog.FPGA — Vivado 2025.2 `xsim` Interactive Canvas Waveform Viewer
 * File: public/js/ui/waveform-viewer.js (Agent 09)
 *
 * High-DPI HTML5 Canvas + Split Signal Hierarchy Table replicating AMD Vivado
 * Simulator (`xsim`) Waveform Viewer with O(log N) cursor evaluation, multi-radix
 * formatting (Hex, Bin, Unsigned, Signed, ASCII), inline expandable multi-bit bus
 * bit-lanes, dual measurement cursors (C1, C2, Δt, 1/Δt MHz), edge snapping,
 * mouse-anchored wheel zoom, horizontal pan, synced vertical scroll, and VCD export.
 */

const HEADER_HEIGHT = 30;
const ROW_HEIGHT = 26;
const MINIMAP_HEIGHT = 16;

export const RADIX_OPTIONS = [
  { value: 'hex', label: 'Hexadecimal', badge: 'Hex' },
  { value: 'bin', label: 'Binary', badge: 'Bin' },
  { value: 'udec', label: 'Unsigned Decimal', badge: 'UDec' },
  { value: 'sdec', label: 'Signed Decimal', badge: 'SDec' },
  { value: 'ascii', label: 'ASCII', badge: 'ASCII' }
];

const RADIX_BADGE_MAP = Object.fromEntries(RADIX_OPTIONS.map((r) => [r.value, r.badge]));

/**
 * Parse IEEE-1364 timescale string (e.g. '1ns', '100ps', '10us') into picoseconds.
 */
export function parseTimescaleToPs(timescale = '1ns') {
  if (typeof timescale === 'number' && Number.isFinite(timescale) && timescale > 0) {
    return timescale;
  }
  const str = String(timescale || '1ns').trim().toLowerCase();
  const match = str.match(/^([0-9]*\.?[0-9]+)\s*(fs|ps|ns|us|µs|ms|s)$/);
  if (!match) return 1000;
  const num = parseFloat(match[1]);
  const unit = match[2];
  const mult =
    unit === 'fs' ? 1e-3 :
    unit === 'ps' ? 1 :
    unit === 'ns' ? 1e3 :
    unit === 'us' || unit === 'µs' ? 1e6 :
    unit === 'ms' ? 1e9 :
    unit === 's' ? 1e12 : 1e3;
  return num * mult;
}

/**
 * Normalize a VCD bit string to exact `width` characters (MSB at index 0, LSB at width-1)
 * using IEEE-1364 left-extension rules ('0'/'1' -> pad '0', 'x' -> pad 'x', 'z' -> pad 'z').
 */
export function normalizeBitVector(rawVal, width = 1) {
  const w = Math.max(1, Number(width) || 1);
  let s = String(rawVal ?? 'x').trim().toLowerCase();
  if ((s.startsWith('b') || s.startsWith('r')) && s.length > 1) {
    s = s.slice(1).trim();
  }
  s = s.replace(/_/g, '');
  if (s.length === 0) s = 'x';

  // Map any non 0/1/x/z char (like 'u', 'w', 'h', 'l', '-') to 4-state equivalent
  let cleaned = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '0' || ch === '1' || ch === 'x' || ch === 'z') {
      cleaned += ch;
    } else if (ch === 'h') {
      cleaned += '1';
    } else if (ch === 'l') {
      cleaned += '0';
    } else {
      cleaned += 'x';
    }
  }

  if (w === 1) {
    return cleaned[cleaned.length - 1] || 'x';
  }
  if (cleaned.length === w) {
    return cleaned;
  }
  if (cleaned.length > w) {
    return cleaned.slice(cleaned.length - w);
  }
  const lead = cleaned[0];
  const padChar = lead === 'x' ? 'x' : lead === 'z' ? 'z' : '0';
  return padChar.repeat(w - cleaned.length) + cleaned;
}

/**
 * Inspect a normalized bit string for 4-state status: 'valid' | 'x' | 'z'.
 */
export function classifyBitVectorState(bits) {
  let hasX = false;
  let hasZ = false;
  for (let i = 0; i < bits.length; i++) {
    const c = bits[i];
    if (c === 'x') hasX = true;
    else if (c === 'z') hasZ = true;
  }
  if (hasX) return 'x';
  if (hasZ) return 'z';
  return 'valid';
}

/**
 * Parse signal base name and [msb:lsb] range cleanly.
 */
export function parseSignalBitRange(name = '', width = 1, explicitMsb, explicitLsb) {
  const w = Math.max(1, Number(width) || 1);
  const trimmed = String(name || 'sig').trim();
  const rangeMatch = trimmed.match(/^(.*?)\s*\[(-?\d+)\s*:\s*(-?\d+)\]\s*$/);
  if (rangeMatch) {
    const baseName = rangeMatch[1].trim() || trimmed;
    const msb = parseInt(rangeMatch[2], 10);
    const lsb = parseInt(rangeMatch[3], 10);
    return {
      baseName,
      msb,
      lsb,
      displayName: w > 1 ? `${baseName}[${msb}:${lsb}]` : baseName
    };
  }
  const msb = Number.isInteger(explicitMsb) ? explicitMsb : (w > 1 ? w - 1 : 0);
  const lsb = Number.isInteger(explicitLsb) ? explicitLsb : 0;
  return {
    baseName: trimmed,
    msb,
    lsb,
    displayName: w > 1 ? `${trimmed}[${msb}:${lsb}]` : trimmed
  };
}

/**
 * Format a normalized MSB-first bit string in the requested Vivado xsim radix.
 */
export function formatSignalValue(bits, width = 1, radix = 'hex', { verilogPrefix = false } = {}) {
  const norm = normalizeBitVector(bits, width);
  if (width <= 1) {
    return norm;
  }

  const state = classifyBitVectorState(norm);
  const allSame = (ch) => {
    for (let i = 0; i < norm.length; i++) {
      if (norm[i] !== ch) return false;
    }
    return true;
  };

  if (radix === 'bin') {
    let grouped = '';
    for (let i = 0; i < norm.length; i++) {
      if (i > 0 && (norm.length - i) % 4 === 0 && norm.length > 4) {
        grouped += '_';
      }
      grouped += norm[i];
    }
    return verilogPrefix ? `${width}'b${grouped}` : grouped;
  }

  if (radix === 'hex') {
    const rem = norm.length % 4;
    let padded = norm;
    if (rem !== 0) {
      const padCount = 4 - rem;
      const lead = norm[0];
      const padChar = (lead === 'x' || lead === 'z') && allSame(lead) ? lead : '0';
      padded = padChar.repeat(padCount) + norm;
    }
    let hex = '';
    for (let i = 0; i < padded.length; i += 4) {
      const nib = padded.slice(i, i + 4);
      if (nib === 'xxxx') {
        hex += 'x';
      } else if (nib === 'zzzz') {
        hex += 'z';
      } else if (nib.includes('x')) {
        hex += 'X';
      } else if (nib.includes('z')) {
        hex += 'Z';
      } else {
        hex += parseInt(nib, 2).toString(16).toUpperCase();
      }
    }
    return verilogPrefix ? `${width}'h${hex}` : hex;
  }

  if (radix === 'udec') {
    if (state === 'x') return allSame('x') ? 'x' : 'X';
    if (state === 'z') return allSame('z') ? 'z' : 'Z';
    return BigInt('0b' + norm).toString(10);
  }

  if (radix === 'sdec') {
    if (state === 'x') return allSame('x') ? 'x' : 'X';
    if (state === 'z') return allSame('z') ? 'z' : 'Z';
    let val = BigInt('0b' + norm);
    if (norm[0] === '1') {
      val -= (1n << BigInt(width));
    }
    return val.toString(10);
  }

  if (radix === 'ascii') {
    if (allSame('x')) return 'x';
    if (allSame('z')) return 'z';
    const rem = norm.length % 8;
    const padded = rem === 0 ? norm : '0'.repeat(8 - rem) + norm;
    let out = '';
    for (let i = 0; i < padded.length; i += 8) {
      const byteBits = padded.slice(i, i + 8);
      if (byteBits.includes('x') || byteBits.includes('z')) {
        out += '?';
      } else {
        const code = parseInt(byteBits, 2);
        if (code >= 32 && code <= 126) {
          out += String.fromCharCode(code);
        } else if (code === 0) {
          out += '\\0';
        } else if (code === 9) {
          out += '\\t';
        } else if (code === 10) {
          out += '\\n';
        } else if (code === 13) {
          out += '\\r';
        } else {
          out += `\\x${code.toString(16).toUpperCase().padStart(2, '0')}`;
        }
      }
    }
    return `'${out}'`;
  }

  return formatSignalValue(norm, width, 'hex', { verilogPrefix });
}

/**
 * O(log N) binary search returning the rightmost transition index with t <= queryTime.
 * Returns -1 if queryTime is strictly before transitions[0][0] or transitions is empty.
 */
export function findTransitionIndexAtTime(transitions, queryTime) {
  if (!transitions || transitions.length === 0) return -1;
  let lo = 0;
  let hi = transitions.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (transitions[mid][0] <= queryTime) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * O(log N) value lookup at queryTime (in VCD time units).
 */
export function getSignalBitsAtTime(transitions, queryTime, width = 1) {
  const idx = findTransitionIndexAtTime(transitions, queryTime);
  if (idx < 0) return 'x'.repeat(Math.max(1, width));
  return transitions[idx][1];
}

/**
 * O(log N) binary search for previous transition strictly before currentTime.
 */
export function findPrevTransitionTime(transitions, currentTime) {
  if (!transitions || transitions.length === 0) return null;
  const target = currentTime - 1e-9;
  let lo = 0;
  let hi = transitions.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (transitions[mid][0] < target) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans >= 0 ? transitions[ans][0] : null;
}

/**
 * O(log N) binary search for next transition strictly after currentTime.
 */
export function findNextTransitionTime(transitions, currentTime) {
  if (!transitions || transitions.length === 0) return null;
  const target = currentTime + 1e-9;
  let lo = 0;
  let hi = transitions.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (transitions[mid][0] > target) {
      ans = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return ans >= 0 ? transitions[ans][0] : null;
}

/**
 * Format picoseconds into crisp Vivado engineering time strings (ps, ns, µs, ms, s).
 */
export function formatTimePs(ps, decimals = 2) {
  if (!Number.isFinite(ps)) return '0.00 ns';
  const abs = Math.abs(ps);
  if (abs === 0) return `0.${'0'.repeat(decimals)} ns`;
  if (abs < 1e3) return `${ps.toFixed(Math.min(decimals, ps % 1 === 0 ? 0 : 2))} ps`;
  if (abs < 1e6) return `${(ps / 1e3).toFixed(decimals)} ns`;
  if (abs < 1e9) return `${(ps / 1e6).toFixed(decimals)} µs`;
  if (abs < 1e12) return `${(ps / 1e9).toFixed(decimals)} ms`;
  return `${(ps / 1e12).toFixed(decimals)} s`;
}

/**
 * Format 1 / Δt frequency from delta in picoseconds (e.g. 80,000 ps -> '12.500 MHz').
 */
export function formatFrequencyFromDeltaPs(deltaPs) {
  const abs = Math.abs(deltaPs);
  if (!Number.isFinite(abs) || abs <= 0) return '';
  const hz = 1e12 / abs;
  if (hz >= 1e9) return `${(hz / 1e9).toFixed(3)} GHz`;
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(3)} MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(3)} kHz`;
  return `${hz.toFixed(2)} Hz`;
}

/**
 * Lightweight IEEE-1364 VCD parser fallback if raw VCD string is passed directly to loadWaveform.
 */
function parseFallbackVcd(vcdText = '') {
  const signalsById = new Map();
  const signals = [];
  const scopeStack = [];
  let timescale = '1ns';
  let currentTime = 0;
  let endTime = 0;

  const tokens = String(vcdText).split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok === '$timescale') {
      const parts = [];
      i++;
      while (i < tokens.length && tokens[i] !== '$end') {
        parts.push(tokens[i++]);
      }
      timescale = parts.join('');
    } else if (tok === '$scope') {
      const scopeName = tokens[i + 2] && tokens[i + 2] !== '$end' ? tokens[i + 2] : '';
      if (scopeName) scopeStack.push(scopeName);
      while (i < tokens.length && tokens[i] !== '$end') i++;
    } else if (tok === '$upscope') {
      scopeStack.pop();
      while (i < tokens.length && tokens[i] !== '$end') i++;
    } else if (tok === '$var') {
      // $var wire 16 ! sw [15:0] $end
      const width = parseInt(tokens[i + 2], 10) || 1;
      const id = tokens[i + 3];
      const nameParts = [];
      i += 4;
      while (i < tokens.length && tokens[i] !== '$end') {
        nameParts.push(tokens[i++]);
      }
      const name = nameParts.join('');
      const scope = scopeStack.join('.');
      const fullName = scope ? `${scope}.${name}` : name;
      let entry = signalsById.get(id);
      if (!entry) {
        entry = { id, name, fullName, scope, width, transitions: [] };
        signalsById.set(id, entry);
      }
      signals.push({ ...entry, name, fullName, scope, transitions: entry.transitions });
    } else if (tok.startsWith('$')) {
      if (tok !== '$end') {
        while (i < tokens.length && tokens[i] !== '$end') i++;
      }
    } else if (tok.startsWith('#')) {
      const t = Number(tok.slice(1));
      if (Number.isFinite(t)) {
        currentTime = t;
        if (t > endTime) endTime = t;
      }
    } else if ((tok[0] === 'b' || tok[0] === 'B' || tok[0] === 'r' || tok[0] === 'R') && i + 1 < tokens.length) {
      const val = tok.slice(1);
      const id = tokens[++i];
      const sig = signalsById.get(id);
      if (sig) {
        sig.transitions.push([currentTime, val]);
      }
    } else if ('01xXzZ'.includes(tok[0]) && tok.length >= 2) {
      const val = tok[0].toLowerCase();
      const id = tok.slice(1);
      const sig = signalsById.get(id);
      if (sig) {
        sig.transitions.push([currentTime, val]);
      }
    }
    i++;
  }

  return {
    timescale,
    timescalePs: parseTimescaleToPs(timescale),
    endTime,
    signals
  };
}

/**
 * Reconstruct a valid IEEE-1364 .vcd text from parsed waveform data if rawVcdText was omitted.
 */
function synthesizeVcdFromParsed(waveform) {
  const ts = waveform.timescale || '1ns';
  const lines = [
    '$date',
    `  ${new Date().toISOString()}`,
    '$end',
    '$version',
    '  WEBverilog.FPGA Vivado 2025.2 xsim Waveform Viewer',
    '$end',
    `$timescale ${ts} $end`
  ];

  const sigs = waveform.signals || [];
  const idChars = [];
  for (let c = 33; c <= 126; c++) idChars.push(String.fromCharCode(c));
  const makeId = (idx) => {
    let n = idx;
    let out = '';
    do {
      out = idChars[n % idChars.length] + out;
      n = Math.floor(n / idChars.length) - 1;
    } while (n >= 0);
    return out;
  };

  const eventsByTime = new Map();
  lines.push('$scope module top $end');
  sigs.forEach((sig, idx) => {
    const id = sig.id || makeId(idx);
    const cleanName = (sig.fullName || sig.name || `sig_${idx}`).replace(/\s+/g, '');
    lines.push(`$var wire ${sig.width || 1} ${id} ${cleanName} $end`);
    for (const [t, val] of sig.transitions || []) {
      let bucket = eventsByTime.get(t);
      if (!bucket) {
        bucket = [];
        eventsByTime.set(t, bucket);
      }
      bucket.push({ id, width: sig.width || 1, val });
    }
  });
  lines.push('$upscope $end');
  lines.push('$enddefinitions $end');

  const sortedTimes = Array.from(eventsByTime.keys()).sort((a, b) => a - b);
  for (const t of sortedTimes) {
    lines.push(`#${t}`);
    for (const ev of eventsByTime.get(t)) {
      if (ev.width > 1) {
        lines.push(`b${ev.val} ${ev.id}`);
      } else {
        lines.push(`${ev.val[0] || 'x'}${ev.id}`);
      }
    }
  }
  if (waveform.endTime && (sortedTimes.length === 0 || waveform.endTime > sortedTimes[sortedTimes.length - 1])) {
    lines.push(`#${waveform.endTime}`);
  }
  return lines.join('\n') + '\n';
}

// ============================================================================
// Vivado `.wcfg` Waveform Configuration XML Serializer & Parser
// ============================================================================

const WCFG_RADIX_TO_VIVADO = Object.freeze({
  hex: 'HEXRADIX',
  bin: 'BINARYRADIX',
  udec: 'UNSIGNEDDECRADIX',
  sdec: 'SIGNEDDECRADIX',
  ascii: 'ASCIIRADIX'
});

const VIVADO_RADIX_TO_VIEWER = Object.freeze({
  HEXRADIX: 'hex',
  BINARYRADIX: 'bin',
  UNSIGNEDDECRADIX: 'udec',
  SIGNEDDECRADIX: 'sdec',
  ASCIIRADIX: 'ascii',
  OCTALRADIX: 'hex',
  hex: 'hex',
  bin: 'bin',
  udec: 'udec',
  sdec: 'sdec',
  ascii: 'ascii'
});

function escapeXmlText(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXmlText(raw) {
  return String(raw ?? '')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function toVivadoFpName(sigPath) {
  const s = String(sigPath || '').trim();
  if (!s) return '/';
  if (s.startsWith('/')) return s;
  return '/' + s.replace(/\./g, '/');
}

function fromVivadoFpName(fpName) {
  const cleaned = unescapeXmlText(String(fpName || '')).trim().replace(/^\/+/, '');
  if (!cleaned) return '';
  return cleaned.replace(/\//g, '.');
}

function formatWcfgTimePs(ps) {
  const val = Number(ps);
  if (!Number.isFinite(val)) return '0 ps';
  const rounded = Math.abs(val - Math.round(val)) < 1e-6 ? Math.round(val) : Number(val.toFixed(3));
  return `${rounded} ps`;
}

function parseWcfgTimeToPs(rawTime) {
  if (rawTime === null || rawTime === undefined) return null;
  const str = unescapeXmlText(String(rawTime)).trim();
  if (!str) return null;
  if (/^-?[0-9]*\.?[0-9]+$/.test(str)) {
    const n = Number(str);
    return Number.isFinite(n) ? n : null;
  }
  const match = str.toLowerCase().match(/^(-?[0-9]*\.?[0-9]+)\s*(fs|ps|ns|us|µs|ms|s)$/);
  if (!match) return null;
  const num = parseFloat(match[1]);
  const unit = match[2];
  const mult =
    unit === 'fs' ? 1e-3 :
    unit === 'ps' ? 1 :
    unit === 'ns' ? 1e3 :
    unit === 'us' || unit === 'µs' ? 1e6 :
    unit === 'ms' ? 1e9 :
    unit === 's' ? 1e12 : 1;
  return Number.isFinite(num) ? num * mult : null;
}

/**
 * Serialize waveform viewer configuration into authentic AMD Vivado `.wcfg` (`<wave_config>`) XML.
 */
export function serializeWcfgXml({
  name = 'waveform.wcfg',
  signals = [],
  radices = {},
  expanded = [],
  cursor1Ps = null,
  cursor2Ps = null,
  viewStartPs = 0,
  viewEndPs = 1000
} = {}) {
  const cfgName = String(name || 'waveform.wcfg').trim() || 'waveform.wcfg';
  const wdbPath = cfgName.replace(/\.wcfg$/i, '') + '.wdb';

  const radixLookup = new Map();
  if (radices instanceof Map) {
    for (const [k, v] of radices.entries()) radixLookup.set(String(k), String(v));
  } else if (radices && typeof radices === 'object') {
    for (const [k, v] of Object.entries(radices)) radixLookup.set(String(k), String(v));
  }

  const expandedSet = new Set(
    (expanded instanceof Set ? Array.from(expanded) : Array.isArray(expanded) ? expanded : [])
      .map((item) => String(item || '').trim())
      .filter(Boolean)
  );

  const normalizedEntries = (Array.isArray(signals) ? signals : [])
    .map((entry) => {
      if (typeof entry === 'string') {
        const dotName = entry.startsWith('/') ? fromVivadoFpName(entry) : entry.trim();
        if (!dotName) return null;
        const shortName = dotName.includes('.') ? dotName.slice(dotName.lastIndexOf('.') + 1) : dotName;
        const isBus = /\[\s*-?\d+\s*:\s*-?\d+\s*\]$/.test(shortName);
        const rawRadix = radixLookup.get(dotName) || radixLookup.get(entry) || radixLookup.get(shortName) || '';
        const isExpanded = expandedSet.has(dotName) || expandedSet.has(entry) || expandedSet.has(shortName);
        return {
          dotName,
          fpName: toVivadoFpName(dotName),
          shortName,
          type: isBus ? 'array' : 'logic',
          radix: rawRadix,
          isExpanded
        };
      }
      if (entry && typeof entry === 'object') {
        const dotName = String(entry.fullName || entry.key || entry.name || '').trim();
        if (!dotName) return null;
        const shortName = String(
          entry.displayName || (dotName.includes('.') ? dotName.slice(dotName.lastIndexOf('.') + 1) : dotName)
        );
        const width = Math.max(1, Number(entry.width) || 1);
        const isBus = width > 1 || /\[\s*-?\d+\s*:\s*-?\d+\s*\]$/.test(shortName);
        const rawRadix =
          radixLookup.get(entry.key) ||
          radixLookup.get(dotName) ||
          radixLookup.get(entry.name) ||
          entry.radix ||
          '';
        const isExpanded = Boolean(
          entry.expanded ||
          expandedSet.has(entry.key) ||
          expandedSet.has(dotName) ||
          expandedSet.has(entry.name)
        );
        return {
          dotName,
          fpName: toVivadoFpName(dotName),
          shortName,
          type: isBus ? 'array' : 'logic',
          radix: rawRadix,
          isExpanded
        };
      }
      return null;
    })
    .filter(Boolean);

  // Infer top module name from first hierarchical signal path
  let topModName = 'top';
  for (const e of normalizedEntries) {
    if (e.dotName.includes('.')) {
      topModName = e.dotName.split('.')[0];
      break;
    }
  }

  const hasC1 = cursor1Ps !== null && cursor1Ps !== undefined && Number.isFinite(Number(cursor1Ps));
  const hasC2 = cursor2Ps !== null && cursor2Ps !== undefined && Number.isFinite(Number(cursor2Ps));

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<wave_config name="${escapeXmlText(cfgName)}">`,
    '   <wave_state>',
    '   </wave_state>',
    '   <db_ref_list>',
    `      <db_ref path="${escapeXmlText(wdbPath)}" id="1">`,
    '         <top_modules>',
    `            <top_module name="${escapeXmlText(topModName)}" />`,
    '         </top_modules>',
    '      </db_ref>',
    '   </db_ref_list>',
    '   <zoom_setting>',
    `      <ZoomStartTime time="${escapeXmlText(formatWcfgTimePs(viewStartPs))}"></ZoomStartTime>`,
    `      <ZoomEndTime time="${escapeXmlText(formatWcfgTimePs(viewEndPs))}"></ZoomEndTime>`,
    ...(hasC1 ? [`      <Cursor1Time time="${escapeXmlText(formatWcfgTimePs(cursor1Ps))}"></Cursor1Time>`] : []),
    ...(hasC2 ? [`      <Cursor2Time time="${escapeXmlText(formatWcfgTimePs(cursor2Ps))}"></Cursor2Time>`] : []),
    '   </zoom_setting>',
    ...(hasC2
      ? [
          '   <wave_markers>',
          `      <marker time="${escapeXmlText(formatWcfgTimePs(cursor2Ps))}" label="C2" />`,
          '   </wave_markers>'
        ]
      : []),
    '   <column_width_setting>',
    '      <NameColumnWidth column_width="220"></NameColumnWidth>',
    '      <ValueColumnWidth column_width="104"></ValueColumnWidth>',
    '   </column_width_setting>',
    `   <WVObjectSize size="${normalizedEntries.length}" />`
  ];

  for (const entry of normalizedEntries) {
    lines.push(`   <wvobject fp_name="${escapeXmlText(entry.fpName)}" type="${entry.type}">`);
    lines.push(`      <obj_property name="ElementShortName">${escapeXmlText(entry.shortName)}</obj_property>`);
    lines.push(`      <obj_property name="ObjectShortName">${escapeXmlText(entry.shortName)}</obj_property>`);
    const vivadoRadix = entry.radix
      ? (WCFG_RADIX_TO_VIVADO[String(entry.radix).toLowerCase()] || String(entry.radix).toUpperCase())
      : '';
    if (vivadoRadix) {
      lines.push(`      <obj_property name="Radix">${escapeXmlText(vivadoRadix)}</obj_property>`);
    }
    if (entry.isExpanded) {
      lines.push('      <obj_property name="isExpanded"></obj_property>');
    }
    lines.push('   </wvobject>');
  }

  lines.push('</wave_config>');
  return lines.join('\n') + '\n';
}

/**
 * Parse an AMD Vivado `.wcfg` (`<wave_config>`) XML document into structured viewer settings.
 * Works identically in Browser and Node.js with zero DOM dependency.
 */
export function parseWcfgXml(xmlText = '') {
  const text = String(xmlText || '');
  let name = 'waveform.wcfg';

  const rootNameMatch = text.match(/<wave_config\b[^>]*\bname\s*=\s*["']([^"']+)["']/i);
  if (rootNameMatch) {
    name = unescapeXmlText(rootNameMatch[1]).trim() || name;
  } else {
    const dbRefMatch = text.match(/<db_ref\b[^>]*\bpath\s*=\s*["']([^"']+)["']/i);
    if (dbRefMatch) {
      const p = unescapeXmlText(dbRefMatch[1]).trim();
      if (p) name = p.replace(/\.wdb$/i, '.wcfg');
    }
  }

  const readTimeAttr = (tagName) => {
    const re = new RegExp(`<${tagName}\\b[^>]*\\btime\\s*=\\s*["']([^"']+)["']`, 'i');
    const m = text.match(re);
    return m ? parseWcfgTimeToPs(m[1]) : null;
  };

  const parsedStart = readTimeAttr('ZoomStartTime');
  const parsedEnd = readTimeAttr('ZoomEndTime');
  const cursor1Ps = readTimeAttr('Cursor1Time');
  let cursor2Ps = readTimeAttr('Cursor2Time');

  if (cursor2Ps === null) {
    // Fall back to Vivado <wave_markers><marker time="..." label="C2" /></wave_markers>
    const c2Marker =
      text.match(/<marker\b[^>]*\blabel\s*=\s*["']C2["'][^>]*\btime\s*=\s*["']([^"']+)["']/i) ||
      text.match(/<marker\b[^>]*\btime\s*=\s*["']([^"']+)["'][^>]*\blabel\s*=\s*["']C2["']/i) ||
      text.match(/<marker\b[^>]*\btime\s*=\s*["']([^"']+)["']/i);
    if (c2Marker) {
      cursor2Ps = parseWcfgTimeToPs(c2Marker[1]);
    }
  }

  const signalOrder = [];
  const radices = {};
  const expanded = [];

  const objRe = /<wvobject\b([^>]*)>([\s\S]*?)<\/wvobject>/gi;
  let objMatch;
  while ((objMatch = objRe.exec(text)) !== null) {
    const attrs = objMatch[1] || '';
    const body = objMatch[2] || '';
    const fpMatch = attrs.match(/\bfp_name\s*=\s*["']([^"']+)["']/i);
    if (!fpMatch) continue;

    const sigName = fromVivadoFpName(fpMatch[1]);
    if (!sigName) continue;
    signalOrder.push(sigName);

    const propRe = /<obj_property\b[^>]*\bname\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/obj_property>|<obj_property\b[^>]*\bname\s*=\s*["']([^"']+)["'][^>]*\/>/gi;
    let pm;
    while ((pm = propRe.exec(body)) !== null) {
      const propName = unescapeXmlText(pm[1] || pm[3] || '').trim();
      const propVal = unescapeXmlText(pm[2] || '').trim();
      if (propName === 'Radix' && propVal) {
        const mapped = VIVADO_RADIX_TO_VIEWER[propVal] || VIVADO_RADIX_TO_VIEWER[propVal.toUpperCase()] || VIVADO_RADIX_TO_VIEWER[propVal.toLowerCase()];
        if (mapped) {
          radices[sigName] = mapped;
        }
      } else if (propName === 'isExpanded') {
        const lowerVal = propVal.toLowerCase();
        if (lowerVal !== 'false' && lowerVal !== '0') {
          if (!expanded.includes(sigName)) expanded.push(sigName);
        }
      }
    }
  }

  return {
    name,
    signalOrder,
    radices,
    expanded,
    cursor1Ps,
    cursor2Ps,
    viewStartPs: parsedStart !== null ? parsedStart : 0,
    viewEndPs: parsedEnd !== null ? parsedEnd : 1000
  };
}

let stylesInjected = false;
function ensureWaveformStyles() {
  if (stylesInjected || typeof document === 'undefined') return;
  if (document.getElementById('vivado-xsim-waveform-styles')) {
    stylesInjected = true;
    return;
  }
  const style = document.createElement('style');
  style.id = 'vivado-xsim-waveform-styles';
  style.textContent = `
    .vxw-root {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 320px;
      background: #0f172a;
      color: #f1f5f9;
      color-scheme: dark;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Inter, Roboto, sans-serif;
      font-size: 12px;
      user-select: none;
      position: relative;
      overflow: hidden;
      outline: none;
    }
    .vxw-toolbar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      padding: 5px 8px;
      background: #1e293b;
      border-bottom: 1px solid #334155;
      flex-shrink: 0;
      z-index: 10;
    }
    .vxw-btn-group {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding-right: 6px;
      margin-right: 2px;
      border-right: 1px solid #334155;
    }
    .vxw-btn-group:last-child {
      border-right: none;
      padding-right: 0;
    }
    .vxw-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 25px;
      padding: 0 7px;
      background: #0f172a;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 3px;
      font-size: 11.5px;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.12s, border-color 0.12s, color 0.12s;
    }
    .vxw-btn:hover:not(:disabled) {
      background: #273549;
      border-color: #475569;
      color: #ffffff;
    }
    .vxw-btn:active:not(:disabled) {
      background: #334155;
    }
    .vxw-btn.vxw-active {
      background: #1d4ed8;
      border-color: #3b82f6;
      color: #ffffff;
    }
    .vxw-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .vxw-btn-download {
      background: #064e3b;
      border-color: #059669;
      color: #a7f3d0;
      margin-left: auto;
    }
    .vxw-btn-download:hover:not(:disabled) {
      background: #047857;
      border-color: #10b981;
      color: #ffffff;
    }
    .vxw-select, .vxw-input {
      height: 25px;
      padding: 0 6px;
      background-color: #0f172a;
      color: #f8fafc;
      border: 1px solid #475569;
      border-radius: 3px;
      font-size: 11.5px;
      font-family: inherit;
      outline: none;
      color-scheme: dark;
    }
    .vxw-select option,
    .vxw-select optgroup {
      background-color: #0f172a;
      color: #f8fafc;
    }
    .vxw-input::placeholder {
      color: #94a3b8;
    }
    .vxw-select:focus, .vxw-input:focus {
      border-color: #60a5fa;
    }
    .vxw-select:disabled {
      color: #94a3b8;
      opacity: 0.72;
    }
    .vxw-input {
      width: 135px;
    }
    .vxw-readout {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 25px;
      padding: 0 9px;
      background: #090d16;
      border: 1px solid #475569;
      border-radius: 3px;
      font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
      font-size: 11px;
      color: #e2e8f0;
      white-space: nowrap;
    }
    .vxw-c1-text { color: #fde047; font-weight: 600; }
    .vxw-c2-text { color: #22d3ee; font-weight: 600; }
    .vxw-dt-text { color: #a7f3d0; font-weight: 600; }
    .vxw-sep { color: #64748b; }

    .vxw-workspace {
      display: flex;
      flex: 1;
      min-height: 0;
      width: 100%;
      position: relative;
      overflow: hidden;
    }
    .vxw-left-pane {
      display: flex;
      flex-direction: column;
      width: 340px;
      min-width: 210px;
      max-width: 68%;
      background: #111827;
      border-right: 1px solid #1e293b;
      flex-shrink: 0;
      overflow: hidden;
    }
    .vxw-table-header {
      display: grid;
      grid-template-columns: minmax(120px, 1fr) 104px 50px;
      align-items: center;
      height: ${HEADER_HEIGHT}px;
      box-sizing: border-box;
      padding: 0 6px;
      background: #1e293b;
      border-bottom: 1px solid #334155;
      font-size: 11px;
      font-weight: 600;
      color: #cbd5e1;
      letter-spacing: 0.02em;
      flex-shrink: 0;
    }
    .vxw-th-val {
      text-align: right;
      padding-right: 8px;
      color: #fde047;
    }
    .vxw-th-radix {
      text-align: center;
    }
    .vxw-table-body {
      flex: 1;
      overflow-y: auto;
      overflow-x: hidden;
      scrollbar-width: thin;
      scrollbar-color: #334155 #0f172a;
    }
    .vxw-table-body::-webkit-scrollbar {
      width: 7px;
    }
    .vxw-table-body::-webkit-scrollbar-track {
      background: #0f172a;
    }
    .vxw-table-body::-webkit-scrollbar-thumb {
      background: #334155;
      border-radius: 3px;
    }
    .vxw-row {
      display: grid;
      grid-template-columns: minmax(120px, 1fr) 104px 50px;
      align-items: center;
      height: ${ROW_HEIGHT}px;
      box-sizing: border-box;
      padding: 0 6px;
      border-bottom: 1px solid rgba(51, 65, 85, 0.38);
      cursor: pointer;
      font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
      font-size: 11.5px;
    }
    .vxw-row:nth-child(even) {
      background: rgba(30, 41, 59, 0.28);
    }
    .vxw-row:hover {
      background: rgba(59, 130, 246, 0.14);
    }
    .vxw-row.vxw-selected {
      background: rgba(37, 99, 235, 0.28) !important;
      box-shadow: inset 3px 0 0 #3b82f6;
    }
    .vxw-row.vxw-bit-child {
      font-size: 11px;
    }
    .vxw-cell-name {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vxw-bit-child .vxw-cell-name {
      padding-left: 18px;
    }
    .vxw-chevron {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 16px;
      font-size: 11px;
      color: #94a3b8;
      border-radius: 2px;
      flex-shrink: 0;
    }
    .vxw-chevron.vxw-expandable:hover {
      background: #334155;
      color: #ffffff;
    }
    .vxw-sig-icon {
      display: inline-block;
      width: 10px;
      height: 8px;
      flex-shrink: 0;
      border-radius: 1px;
    }
    .vxw-sig-icon.vxw-icon-bit {
      border-bottom: 2px solid #22c55e;
      border-left: 2px solid #22c55e;
      height: 6px;
    }
    .vxw-sig-icon.vxw-icon-bus {
      border: 1.5px solid #2dd4bf;
      background: rgba(20, 184, 166, 0.22);
    }
    .vxw-scope-prefix {
      color: #94a3b8;
    }
    .vxw-sig-label {
      color: #f8fafc;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .vxw-sig-range {
      color: #7dd3fc;
      margin-left: 1px;
    }
    .vxw-cell-val {
      text-align: right;
      padding-right: 8px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #86efac;
      font-weight: 600;
    }
    .vxw-cell-val.vxw-val-x {
      color: #fca5a5;
      font-weight: 700;
    }
    .vxw-cell-val.vxw-val-z {
      color: #fde047;
      font-weight: 600;
    }
    .vxw-cell-radix {
      text-align: center;
    }
    .vxw-radix-pill {
      display: inline-block;
      padding: 1px 5px;
      border-radius: 3px;
      background: #1e293b;
      border: 1px solid #475569;
      color: #cbd5e1;
      font-size: 10px;
      font-weight: 600;
    }
    .vxw-row:hover .vxw-radix-pill {
      border-color: #475569;
      color: #e2e8f0;
    }
    .vxw-bottom-spacer {
      height: ${MINIMAP_HEIGHT}px;
      flex-shrink: 0;
    }

    .vxw-splitter {
      width: 5px;
      background: #1e293b;
      cursor: col-resize;
      flex-shrink: 0;
      transition: background 0.12s;
      z-index: 5;
    }
    .vxw-splitter:hover, .vxw-splitter.vxw-dragging {
      background: #3b82f6;
    }

    .vxw-right-pane {
      flex: 1;
      min-width: 160px;
      position: relative;
      background: #0f172a;
      overflow: hidden;
    }
    .vxw-canvas {
      display: block;
      width: 100%;
      height: 100%;
    }
    .vxw-empty-overlay {
      position: absolute;
      inset: ${HEADER_HEIGHT}px 0 0 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      color: #94a3b8;
      pointer-events: none;
      text-align: center;
      padding: 16px;
    }
    .vxw-empty-title {
      font-size: 13px;
      font-weight: 600;
      color: #e2e8f0;
    }

    .vxw-popover, .vxw-ctx-menu {
      position: absolute;
      background: #1e293b;
      border: 1px solid #475569;
      border-radius: 4px;
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.55);
      z-index: 40;
      min-width: 195px;
      max-height: 310px;
      overflow-y: auto;
      padding: 4px 0;
      font-size: 11.5px;
      color: #f1f5f9;
    }
    .vxw-menu-header {
      padding: 4px 10px;
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #cbd5e1;
      border-bottom: 1px solid #334155;
      margin-bottom: 2px;
    }
    .vxw-menu-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 10px;
      color: #e2e8f0;
      cursor: pointer;
    }
    .vxw-menu-item:hover {
      background: #2563eb;
      color: #ffffff;
    }
    .vxw-menu-item.vxw-checked::before {
      content: "✓ ";
      color: #4ade80;
      font-weight: 700;
    }
    .vxw-menu-divider {
      height: 1px;
      background: #334155;
      margin: 4px 0;
    }
  `;
  document.head.appendChild(style);
  stylesInjected = true;
}

/**
 * Vivado 2025.2 `xsim` Interactive Canvas Waveform Viewer.
 */
export class VivadoWaveformViewer {
  constructor(containerEl, { onSelectSignal } = {}) {
    this.containerEl = containerEl || null;
    this.onSelectSignal = typeof onSelectSignal === 'function' ? onSelectSignal : null;

    // Waveform state
    this.timescale = '1ns';
    this.timescalePs = 1000;
    this.endTime = 100;
    this.rawVcdText = '';
    this.signals = [];        // Normalized root signals
    this.scopes = [];         // Unique scope paths
    this.visibleRows = [];    // Flattened visible rows (including expanded bit lanes)

    // UI Filter / Expand / Selection state
    this.selectedKey = null;
    this.expandedBuses = new Set();
    this.hiddenSignals = new Set();
    this.activeScopeFilter = '__ALL__';
    this.searchQuery = '';
    this.radixByKey = new Map();

    // Viewport & Cursor state (in VCD time units)
    this.viewStart = 0;
    this.viewEnd = 100;
    this.cursor1 = 0;
    this.cursor2 = null;
    this.scrollTop = 0;
    this.dragMode = 'cursor'; // 'cursor' | 'pan' toolbar default

    // Pointer / Render state
    this._rafId = null;
    this._pointerDrag = null;
    this._resizeObserver = null;
    this._boundGlobalClick = null;
    this._boundKeyDown = null;
    this._rowDomByKey = new Map();

    if (this.containerEl && typeof document !== 'undefined' && typeof this.containerEl.appendChild === 'function') {
      ensureWaveformStyles();
      this._buildDom();
      this._attachEvents();
      this.scheduleRender();
    }
  }

  /**
   * Load parsed VCD object (from `parseVcd`) and optional raw `.vcd` string.
   */
  loadWaveform(parsedVcd, rawVcdText = '') {
    let data = parsedVcd;
    if (typeof parsedVcd === 'string') {
      this.rawVcdText = parsedVcd;
      data = parseFallbackVcd(parsedVcd);
    } else {
      if (parsedVcd && parsedVcd.waveform && Array.isArray(parsedVcd.waveform.signals)) {
        data = parsedVcd.waveform;
        if (!rawVcdText && typeof parsedVcd.vcdText === 'string') {
          rawVcdText = parsedVcd.vcdText;
        }
      }
      this.rawVcdText = typeof rawVcdText === 'string' ? rawVcdText : '';
    }

    if (!data || !Array.isArray(data.signals)) {
      this.clear();
      return;
    }

    this.timescale = data.timescale || '1ns';
    this.timescalePs =
      typeof data.timescalePs === 'number' && data.timescalePs > 0
        ? data.timescalePs
        : parseTimescaleToPs(this.timescale);

    let maxTransTime = 0;
    const scopeSet = new Set();
    const seenKeys = new Map();

    this.signals = data.signals.map((sig, idx) => {
      const width = Math.max(1, Number(sig.width) || 1);
      const rawFull = sig.fullName || (sig.scope ? `${sig.scope}.${sig.name}` : sig.name) || `sig_${idx}`;
      const rawName = sig.name || rawFull.split('.').pop() || `sig_${idx}`;
      const inferredScope =
        typeof sig.scope === 'string' && sig.scope.length > 0
          ? sig.scope
          : rawFull.includes('.')
            ? rawFull.slice(0, rawFull.lastIndexOf('.'))
            : '';

      if (inferredScope) scopeSet.add(inferredScope);

      const { baseName, msb, lsb, displayName } = parseSignalBitRange(rawName, width, sig.msb, sig.lsb);
      const baseKey = inferredScope ? `${inferredScope}.${displayName}` : displayName;
      const dupCount = seenKeys.get(baseKey) || 0;
      seenKeys.set(baseKey, dupCount + 1);
      const key = dupCount === 0 ? baseKey : `${baseKey}#${dupCount}`;

      // Sort & deduplicate same-timestamp transitions, normalizing each bit vector
      const rawTrans = Array.isArray(sig.transitions) ? sig.transitions : [];
      const sorted = rawTrans
        .map((pair) => [Number(pair[0]) || 0, normalizeBitVector(pair[1], width)])
        .sort((a, b) => a[0] - b[0]);

      const merged = [];
      for (let i = 0; i < sorted.length; i++) {
        const [t, bits] = sorted[i];
        if (t > maxTransTime) maxTransTime = t;
        if (merged.length > 0 && merged[merged.length - 1][0] === t) {
          merged[merged.length - 1][1] = bits;
        } else if (merged.length === 0 || merged[merged.length - 1][1] !== bits || i === 0) {
          merged.push([t, bits]);
        }
      }

      if (!this.radixByKey.has(key)) {
        const lower = baseName.toLowerCase();
        const defaultRadix =
          width === 1 ? 'bin' :
          (width % 8 === 0 && (lower.includes('ascii') || lower.includes('char'))) ? 'ascii' :
          'hex';
        this.radixByKey.set(key, defaultRadix);
      }

      return {
        key,
        id: sig.id || String(idx),
        name: rawName,
        baseName,
        displayName,
        fullName: inferredScope ? `${inferredScope}.${displayName}` : displayName,
        scope: inferredScope,
        width,
        msb,
        lsb,
        isBitSlice: false,
        parentKey: null,
        transitions: merged,
        _bitChildrenCache: null
      };
    });

    this.scopes = Array.from(scopeSet).sort();
    this.hiddenSignals.clear();
    if (this.activeScopeFilter !== '__ALL__' && !scopeSet.has(this.activeScopeFilter)) {
      this.activeScopeFilter = '__ALL__';
    }

    const rawEnd = Number(data.endTime) || 0;
    this.endTime = Math.max(rawEnd, maxTransTime > 0 ? maxTransTime * 1.05 : 100, 1);

    // Viewport fits full simulation span cleanly
    this.viewStart = 0;
    this.viewEnd = this.endTime;

    // Place initial cursors C1 and C2 on real transitions when available for instant measurement readout
    const refSig = this.signals.find((s) => s.transitions.length >= 3) || this.signals[0];
    if (refSig && refSig.transitions.length >= 2) {
      const midIdx = Math.max(0, Math.min(refSig.transitions.length - 2, Math.floor(refSig.transitions.length * 0.25)));
      const nextIdx = Math.min(refSig.transitions.length - 1, midIdx + Math.max(1, Math.floor(refSig.transitions.length * 0.15)));
      this.cursor1 = refSig.transitions[midIdx][0];
      this.cursor2 = refSig.transitions[nextIdx][0] > this.cursor1
        ? refSig.transitions[nextIdx][0]
        : Math.min(this.endTime, this.cursor1 + this.endTime * 0.2);
    } else {
      this.cursor1 = Math.round(this.endTime * 0.25 * 100) / 100;
      this.cursor2 = Math.round(this.endTime * 0.50 * 100) / 100;
    }

    if (!this.selectedKey || !this.signals.some((s) => s.key === this.selectedKey)) {
      this.selectedKey = this.signals[0] ? this.signals[0].key : null;
    }

    this._rebuildVisibleRows();
    this._syncToolbarState();
    this._updateCursorReadoutAndValues();
    this.scheduleRender();
  }

  /**
   * Clear loaded waveform data.
   */
  clear() {
    this.signals = [];
    this.scopes = [];
    this.visibleRows = [];
    this.rawVcdText = '';
    this.selectedKey = null;
    this.expandedBuses.clear();
    this.hiddenSignals.clear();
    this.viewStart = 0;
    this.viewEnd = 100;
    this.cursor1 = 0;
    this.cursor2 = null;
    this._rebuildVisibleRows();
    this._syncToolbarState();
    this._updateCursorReadoutAndValues();
    this.scheduleRender();
  }

  /**
   * Zoom viewport to fit [0 .. endTime].
   */
  zoomFit() {
    this.viewStart = 0;
    this.viewEnd = Math.max(1e-6, this.endTime);
    this.scheduleRender();
  }

  /**
   * Zoom in (factor < 1), anchored at anchorTime (defaults to Cursor 1 if visible, else viewport center).
   */
  zoomIn(anchorTime) {
    const center =
      typeof anchorTime === 'number'
        ? anchorTime
        : (this.cursor1 >= this.viewStart && this.cursor1 <= this.viewEnd)
          ? this.cursor1
          : (this.viewStart + this.viewEnd) * 0.5;
    this._zoomAround(center, 0.65);
  }

  /**
   * Zoom out (factor > 1), anchored at anchorTime.
   */
  zoomOut(anchorTime) {
    const center =
      typeof anchorTime === 'number'
        ? anchorTime
        : (this.cursor1 >= this.viewStart && this.cursor1 <= this.viewEnd)
          ? this.cursor1
          : (this.viewStart + this.viewEnd) * 0.5;
    this._zoomAround(center, 1 / 0.65);
  }

  /**
   * Jump Cursor 1 and viewport start to Time 0.
   */
  goToTimeZero() {
    const span = Math.max(1e-6, this.viewEnd - this.viewStart);
    this.viewStart = 0;
    this.viewEnd = Math.min(this.endTime * 1.25, span);
    this.setCursor1(0);
  }

  /**
   * Snap Primary Cursor C1 to the previous edge on the currently selected signal.
   */
  snapToPrevEdge() {
    const row = this._ensureSelectedRow();
    if (!row) return null;
    const prevT = findPrevTransitionTime(row.transitions, this.cursor1);
    if (prevT !== null) {
      this.setCursor1(prevT, { ensureVisible: true });
      return prevT;
    }
    return null;
  }

  /**
   * Snap Primary Cursor C1 to the next edge on the currently selected signal.
   */
  snapToNextEdge() {
    const row = this._ensureSelectedRow();
    if (!row) return null;
    const nextT = findNextTransitionTime(row.transitions, this.cursor1);
    if (nextT !== null) {
      this.setCursor1(nextT, { ensureVisible: true });
      return nextT;
    }
    return null;
  }

  /**
   * Set Primary Cursor C1 timestamp (in VCD time units) and update live values.
   */
  setCursor1(timeUnits, { ensureVisible = false } = {}) {
    this.cursor1 = Math.max(0, Math.min(this.endTime, Number(timeUnits) || 0));
    if (ensureVisible) {
      this._ensureTimeVisible(this.cursor1);
    }
    this._updateCursorReadoutAndValues();
    this.scheduleRender();
  }

  /**
   * Set Secondary Cursor C2 timestamp (or null to clear C2).
   */
  setCursor2(timeUnits) {
    if (timeUnits === null || timeUnits === undefined) {
      this.cursor2 = null;
    } else {
      this.cursor2 = Math.max(0, Math.min(this.endTime, Number(timeUnits) || 0));
    }
    this._updateCursorReadoutAndValues();
    this.scheduleRender();
  }

  /**
   * Change display radix ('hex' | 'bin' | 'udec' | 'sdec' | 'ascii') for target or selected signal.
   */
  setRadix(radix, signalKey = this.selectedKey) {
    if (!RADIX_BADGE_MAP[radix] || !signalKey) return;
    this.radixByKey.set(signalKey, radix);
    const domEntry = this._rowDomByKey.get(signalKey);
    const row = this.visibleRows.find((r) => r.key === signalKey);
    if (domEntry && row && row.width > 1) {
      domEntry.radixPill.textContent = RADIX_BADGE_MAP[radix];
    }
    this._syncToolbarState();
    this._updateCursorReadoutAndValues();
    if (signalKey === this.selectedKey && row) {
      this._emitSelectedSignal(row);
    }
    this.scheduleRender();
  }

  /**
   * Toggle inline expansion of a multi-bit bus into individual bit lanes [msb..lsb].
   */
  toggleBusExpand(signalKey) {
    const sig = this.signals.find((s) => s.key === signalKey);
    if (!sig || sig.width <= 1) return false;
    if (this.expandedBuses.has(signalKey)) {
      this.expandedBuses.delete(signalKey);
    } else {
      this.expandedBuses.add(signalKey);
    }
    this._rebuildVisibleRows();
    this._updateCursorReadoutAndValues();
    this.scheduleRender();
    return this.expandedBuses.has(signalKey);
  }

  /**
   * Return current visible row descriptors (useful for inspection & tests).
   */
  getVisibleRows() {
    return this.visibleRows.slice();
  }

  /**
   * Return formatted measurement summary string shown in the toolbar readout.
   */
  getMeasurementSummary() {
    const c1Ps = this.cursor1 * this.timescalePs;
    const c1Str = formatTimePs(c1Ps, 2);
    if (this.cursor2 === null) {
      return `C1: ${c1Str}`;
    }
    const c2Ps = this.cursor2 * this.timescalePs;
    const dtPs = Math.abs(c2Ps - c1Ps);
    const c2Str = formatTimePs(c2Ps, 2);
    const dtStr = formatTimePs(dtPs, 2);
    const freqStr = formatFrequencyFromDeltaPs(dtPs);
    return freqStr
      ? `C1: ${c1Str} | C2: ${c2Str} | Δt: ${dtStr} (${freqStr})`
      : `C1: ${c1Str} | C2: ${c2Str} | Δt: ${dtStr}`;
  }

  /**
   * Trigger browser download of `.vcd` waveform file.
   */
  downloadVcd(filename = 'xsim_waveform.vcd') {
    const vcdContent =
      this.rawVcdText && this.rawVcdText.trim().length > 0
        ? this.rawVcdText
        : synthesizeVcdFromParsed({
            timescale: this.timescale,
            endTime: this.endTime,
            signals: this.signals
          });

    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      return vcdContent;
    }

    const blob = new Blob([vcdContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return vcdContent;
  }

  /**
   * Export current displayed signals, per-signal radices, expanded buses, cursor C1/C2
   * positions, and viewport zoom range into an authentic AMD Vivado `.wcfg` XML string.
   */
  exportWcfgXml(name = 'waveform.wcfg') {
    const displayedSignals = this.signals.filter((s) => !this.hiddenSignals.has(s.key));
    const radices = {};
    const expanded = [];

    for (const sig of displayedSignals) {
      if (this.radixByKey.has(sig.key)) {
        radices[sig.fullName] = this.radixByKey.get(sig.key);
      }
      if (this.expandedBuses.has(sig.key)) {
        expanded.push(sig.fullName);
      }
    }

    const scale = Math.max(1e-9, Number(this.timescalePs) || 1000);
    return serializeWcfgXml({
      name,
      signals: displayedSignals,
      radices,
      expanded,
      cursor1Ps: this.cursor1 * scale,
      cursor2Ps: this.cursor2 !== null ? this.cursor2 * scale : null,
      viewStartPs: this.viewStart * scale,
      viewEndPs: this.viewEnd * scale
    });
  }

  /**
   * Import an AMD Vivado `.wcfg` XML configuration and immediately apply signal order,
   * radices, expanded bus states, cursors C1/C2, and viewport zoom window.
   */
  importWcfgXml(xmlText = '') {
    const cfg = parseWcfgXml(xmlText);
    const scale = Math.max(1e-9, Number(this.timescalePs) || 1000);

    // Resolve a WCFG signal identifier against currently loaded waveform signals
    const resolveSignal = (rawTarget) => {
      const target = String(rawTarget || '').trim();
      if (!target) return null;
      const dotTarget = target.startsWith('/') ? fromVivadoFpName(target) : target;
      const strippedTarget = dotTarget.replace(/\[\s*-?\d+\s*:\s*-?\d+\s*\]$/, '');

      let found = this.signals.find((s) => s.key === dotTarget || s.fullName === dotTarget);
      if (found) return found;

      found = this.signals.find((s) => {
        const noRange = s.scope ? `${s.scope}.${s.baseName}` : s.baseName;
        return noRange === strippedTarget || s.fullName.replace(/\[\s*-?\d+\s*:\s*-?\d+\s*\]$/, '') === strippedTarget;
      });
      if (found) return found;

      const leafMatches = this.signals.filter(
        (s) => s.displayName === dotTarget || s.name === dotTarget || s.baseName === strippedTarget
      );
      return leafMatches.length === 1 ? leafMatches[0] : null;
    };

    // 1. Reorder signals to match .wcfg signalOrder (keeping any unlisted signals afterward)
    if (Array.isArray(cfg.signalOrder) && cfg.signalOrder.length > 0 && this.signals.length > 0) {
      const ordered = [];
      const seenKeys = new Set();
      for (const sigName of cfg.signalOrder) {
        const sig = resolveSignal(sigName);
        if (sig && !seenKeys.has(sig.key)) {
          seenKeys.add(sig.key);
          ordered.push(sig);
        }
      }
      for (const sig of this.signals) {
        if (!seenKeys.has(sig.key)) {
          ordered.push(sig);
        }
      }
      this.signals = ordered;
    }

    // 2. Apply per-signal radices
    if (cfg.radices && typeof cfg.radices === 'object') {
      for (const [sigName, radix] of Object.entries(cfg.radices)) {
        if (!RADIX_BADGE_MAP[radix]) continue;
        const sig = resolveSignal(sigName);
        if (sig) {
          this.radixByKey.set(sig.key, radix);
        }
      }
    }

    // 3. Apply expanded bus states
    this.expandedBuses.clear();
    if (Array.isArray(cfg.expanded)) {
      for (const expName of cfg.expanded) {
        const sig = resolveSignal(expName);
        if (sig && sig.width > 1) {
          this.expandedBuses.add(sig.key);
        }
      }
    }

    // 4. Apply Cursors C1 & C2
    if (cfg.cursor1Ps !== null && Number.isFinite(cfg.cursor1Ps)) {
      const c1 = cfg.cursor1Ps / scale;
      this.cursor1 = this.endTime > 0 ? Math.max(0, Math.min(this.endTime, c1)) : Math.max(0, c1);
    }
    if (cfg.cursor2Ps !== null && Number.isFinite(cfg.cursor2Ps)) {
      const c2 = cfg.cursor2Ps / scale;
      this.cursor2 = this.endTime > 0 ? Math.max(0, Math.min(this.endTime, c2)) : Math.max(0, c2);
    } else {
      this.cursor2 = null;
    }

    // 5. Apply Viewport Zoom Window
    if (
      Number.isFinite(cfg.viewStartPs) &&
      Number.isFinite(cfg.viewEndPs) &&
      cfg.viewEndPs > cfg.viewStartPs
    ) {
      const s = Math.max(0, cfg.viewStartPs / scale);
      const e = Math.max(s + 1e-6, cfg.viewEndPs / scale);
      this.viewStart = s;
      this.viewEnd = e;
    }

    this._rebuildVisibleRows();
    this._syncToolbarState();
    this._updateCursorReadoutAndValues();
    this.scheduleRender();
    return cfg;
  }

  /**
   * Force canvas DPI resize & redraw (e.g. when Vivado tab switches to Waveform).
   */
  resize() {
    this.scheduleRender();
  }

  /**
   * Schedule a coalesced 60fps redraw of the canvas.
   */
  scheduleRender() {
    if (!this.canvasEl) return;
    if (this._rafId !== null) return;
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
    this._rafId = raf(() => {
      this._rafId = null;
      this._renderCanvas();
    });
  }

  /**
   * Clean up event listeners and observers.
   */
  destroy() {
    if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (typeof window !== 'undefined') {
      if (this._boundGlobalClick) window.removeEventListener('mousedown', this._boundGlobalClick);
      if (this._boundPointerMove) window.removeEventListener('mousemove', this._boundPointerMove);
      if (this._boundPointerUp) window.removeEventListener('mouseup', this._boundPointerUp);
    }
    if (this.rootEl && this._boundKeyDown) {
      this.rootEl.removeEventListener('keydown', this._boundKeyDown);
    }
    if (this.containerEl) {
      this.containerEl.innerHTML = '';
    }
  }

  /* ======================================================================== *
   * Private DOM Construction & UI Synchronization
   * ======================================================================== */

  _buildDom() {
    this.containerEl.innerHTML = '';

    const root = document.createElement('div');
    root.className = 'vxw-root';
    root.tabIndex = 0;
    this.rootEl = root;

    // 1. Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'vxw-toolbar';

    // Zoom & Time 0 group
    const zoomGroup = document.createElement('div');
    zoomGroup.className = 'vxw-btn-group';
    this.btnZoomFit = this._makeBtn('🔍 Zoom Fit', 'Zoom Fit entire simulation span (F)', () => this.zoomFit());
    this.btnZoomIn = this._makeBtn('➕ Zoom In', 'Zoom In (+)', () => this.zoomIn());
    this.btnZoomOut = this._makeBtn('➖ Zoom Out', 'Zoom Out (-)', () => this.zoomOut());
    this.btnTimeZero = this._makeBtn('⏮ Time 0', 'Jump Cursor 1 to Time 0 (Home)', () => this.goToTimeZero());
    zoomGroup.append(this.btnZoomFit, this.btnZoomIn, this.btnZoomOut, this.btnTimeZero);

    // Edge Snap & Drag Mode group
    const edgeGroup = document.createElement('div');
    edgeGroup.className = 'vxw-btn-group';
    this.btnPrevEdge = this._makeBtn('◀ Prev Edge', 'Snap Cursor 1 to previous transition on selected signal (←)', () => this.snapToPrevEdge());
    this.btnNextEdge = this._makeBtn('▶ Next Edge', 'Snap Cursor 1 to next transition on selected signal (→)', () => this.snapToNextEdge());
    this.btnPanToggle = this._makeBtn('✋ Pan', 'Toggle Left-Drag between Cursor Scrub and Horizontal Pan (Right/Middle-drag always pans)', () => {
      this.dragMode = this.dragMode === 'pan' ? 'cursor' : 'pan';
      this.btnPanToggle.classList.toggle('vxw-active', this.dragMode === 'pan');
      this._updateCanvasCursorStyle();
    });
    edgeGroup.append(this.btnPrevEdge, this.btnNextEdge, this.btnPanToggle);

    // Radix selector group
    const radixGroup = document.createElement('div');
    radixGroup.className = 'vxw-btn-group';
    this.radixSelect = document.createElement('select');
    this.radixSelect.className = 'vxw-select';
    this.radixSelect.title = 'Display Radix for selected signal';
    for (const opt of RADIX_OPTIONS) {
      const o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      this.radixSelect.appendChild(o);
    }
    this.radixSelect.addEventListener('change', () => {
      this.setRadix(this.radixSelect.value, this.selectedKey);
    });
    radixGroup.appendChild(this.radixSelect);

    // Search + Add/Filter Scope group
    const filterGroup = document.createElement('div');
    filterGroup.className = 'vxw-btn-group';
    this.searchInput = document.createElement('input');
    this.searchInput.type = 'search';
    this.searchInput.className = 'vxw-input';
    this.searchInput.placeholder = 'Filter signals...';
    this.searchInput.title = 'Filter displayed signals by name or scope';
    this.searchInput.addEventListener('input', () => {
      this.searchQuery = this.searchInput.value.trim().toLowerCase();
      this._rebuildVisibleRows();
      this._updateCursorReadoutAndValues();
      this.scheduleRender();
    });

    this.btnScopeMenu = this._makeBtn('+ Add/Filter Scope ▾', 'Filter by hierarchical scope or toggle hidden signals', (e) => {
      e.stopPropagation();
      this._toggleScopePopover();
    });
    filterGroup.append(this.searchInput, this.btnScopeMenu);

    // Live Measurement Readout
    this.readoutEl = document.createElement('div');
    this.readoutEl.className = 'vxw-readout';
    this.readoutEl.title = 'Left-click/drag: Cursor 1 | Shift+Click or Right-Click: Cursor 2';

    // Download .VCD button
    this.btnDownloadVcd = this._makeBtn('⬇ Download .VCD', 'Download IEEE-1364 Value Change Dump (.vcd)', () => {
      this.downloadVcd('xsim_waveform.vcd');
    });
    this.btnDownloadVcd.classList.add('vxw-btn-download');

    toolbar.append(zoomGroup, edgeGroup, radixGroup, filterGroup, this.readoutEl, this.btnDownloadVcd);

    // 2. Split Workspace
    const workspace = document.createElement('div');
    workspace.className = 'vxw-workspace';

    // Left Signal Table
    const leftPane = document.createElement('div');
    leftPane.className = 'vxw-left-pane';
    this.leftPaneEl = leftPane;

    const tableHeader = document.createElement('div');
    tableHeader.className = 'vxw-table-header';
    tableHeader.innerHTML = `
      <div>Name</div>
      <div class="vxw-th-val">Value @ C1</div>
      <div class="vxw-th-radix">Radix</div>
    `;

    const tableBody = document.createElement('div');
    tableBody.className = 'vxw-table-body';
    this.tableBodyEl = tableBody;

    leftPane.append(tableHeader, tableBody);

    // Draggable Vertical Splitter
    const splitter = document.createElement('div');
    splitter.className = 'vxw-splitter';
    this.splitterEl = splitter;

    // Right High-DPI Canvas
    const rightPane = document.createElement('div');
    rightPane.className = 'vxw-right-pane';
    this.rightPaneEl = rightPane;

    const canvas = document.createElement('canvas');
    canvas.className = 'vxw-canvas';
    this.canvasEl = canvas;

    const emptyOverlay = document.createElement('div');
    emptyOverlay.className = 'vxw-empty-overlay';
    emptyOverlay.innerHTML = `
      <div class="vxw-empty-title">Vivado Simulator (xsim) — No Waveform Loaded</div>
      <div>Run Behavioral Simulation from Flow Navigator to inspect signals, buses, and timing cursors.</div>
    `;
    this.emptyOverlayEl = emptyOverlay;

    rightPane.append(canvas, emptyOverlay);
    workspace.append(leftPane, splitter, rightPane);

    // Floating Popover & Context Menu containers
    this.popoverEl = document.createElement('div');
    this.popoverEl.className = 'vxw-popover';
    this.popoverEl.style.display = 'none';

    this.ctxMenuEl = document.createElement('div');
    this.ctxMenuEl.className = 'vxw-ctx-menu';
    this.ctxMenuEl.style.display = 'none';

    root.append(toolbar, workspace, this.popoverEl, this.ctxMenuEl);
    this.containerEl.appendChild(root);

    this._updateCursorReadoutAndValues();
    this._syncToolbarState();
  }

  _makeBtn(label, title, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vxw-btn';
    btn.textContent = label;
    btn.title = title;
    btn.addEventListener('click', onClick);
    return btn;
  }

  _attachEvents() {
    // Sync vertical scroll from Left Signal Table to Right Canvas
    this.tableBodyEl.addEventListener('scroll', () => {
      this.scrollTop = this.tableBodyEl.scrollTop;
      this.scheduleRender();
    });

    // Splitter resize
    this.splitterEl.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = this.leftPaneEl.getBoundingClientRect().width;
      this.splitterEl.classList.add('vxw-dragging');
      this._pointerDrag = { type: 'splitter', startX, startWidth };
    });

    // Canvas mouse interactions (Cursors C1/C2, Pan, Minimap scrub, Tooltip cursor style)
    this.canvasEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    this.canvasEl.addEventListener('mousedown', (e) => {
      this.rootEl.focus({ preventScroll: true });
      this._closeMenus();
      if (this.signals.length === 0) return;

      const rect = this.canvasEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);

      // Bottom minimap scrollbar click/drag
      if (y >= h - MINIMAP_HEIGHT) {
        this._scrubMinimapAtX(x, w);
        this._pointerDrag = { type: 'minimap' };
        return;
      }

      // Clicking a trace row also selects that signal
      if (y > HEADER_HEIGHT && y < h - MINIMAP_HEIGHT && e.button === 0 && !e.shiftKey) {
        const rowIdx = Math.floor((y - HEADER_HEIGHT + this.scrollTop) / ROW_HEIGHT);
        if (rowIdx >= 0 && rowIdx < this.visibleRows.length) {
          this._selectRow(this.visibleRows[rowIdx], { focusOnly: true });
        }
      }

      const c1X = this._timeToX(this.cursor1, w);
      const c2X = this.cursor2 !== null ? this._timeToX(this.cursor2, w) : -999;

      // Middle button or Alt+Left -> Horizontal Pan immediately
      if (e.button === 1 || (e.button === 0 && e.altKey)) {
        e.preventDefault();
        this._pointerDrag = {
          type: 'pan',
          startX: e.clientX,
          origStart: this.viewStart,
          origEnd: this.viewEnd
        };
        return;
      }

      // Right button: click sets C2, drag (>5px) pans horizontally!
      if (e.button === 2) {
        e.preventDefault();
        this._pointerDrag = {
          type: 'right-pan-or-c2',
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
          origStart: this.viewStart,
          origEnd: this.viewEnd
        };
        return;
      }

      // Shift + Left-Click / Drag -> Secondary Cursor C2
      if (e.button === 0 && e.shiftKey) {
        const t = this._xToTime(x, w);
        this.setCursor2(t);
        this._pointerDrag = { type: 'c2' };
        return;
      }

      // Grabbing near C2 hairline on ruler/canvas drags C2 directly
      if (e.button === 0 && this.cursor2 !== null && Math.abs(x - c2X) <= 6 && Math.abs(x - c1X) > 6) {
        this._pointerDrag = { type: 'c2' };
        return;
      }

      // Ruler drag OR Pan-mode off -> Left-click & drag scrubs Primary Cursor C1!
      if (e.button === 0) {
        if (this.dragMode === 'pan' && y > HEADER_HEIGHT && Math.abs(x - c1X) > 6) {
          this._pointerDrag = {
            type: 'left-pan-or-c1',
            startX: e.clientX,
            moved: false,
            origStart: this.viewStart,
            origEnd: this.viewEnd
          };
        } else {
          const t = this._xToTime(x, w);
          this.setCursor1(t);
          this._pointerDrag = { type: 'c1' };
        }
      }
    });

    // Double-click on trace snaps C1 to nearest transition on that row
    this.canvasEl.addEventListener('dblclick', (e) => {
      if (this.signals.length === 0) return;
      const rect = this.canvasEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (y <= HEADER_HEIGHT || y >= rect.height - MINIMAP_HEIGHT) return;
      const rowIdx = Math.floor((y - HEADER_HEIGHT + this.scrollTop) / ROW_HEIGHT);
      const row = this.visibleRows[rowIdx];
      if (!row || row.transitions.length === 0) return;

      const clickT = this._xToTime(x, Math.max(1, rect.width));
      const prevT = findPrevTransitionTime(row.transitions, clickT);
      const nextT = findNextTransitionTime(row.transitions, clickT);
      const idxAt = findTransitionIndexAtTime(row.transitions, clickT);
      const atT = idxAt >= 0 ? row.transitions[idxAt][0] : null;

      const candidates = [prevT, atT, nextT].filter((v) => v !== null);
      if (candidates.length > 0) {
        candidates.sort((a, b) => Math.abs(a - clickT) - Math.abs(b - clickT));
        this.setCursor1(candidates[0]);
      }
    });

    // Wheel on Canvas: Zoom anchored at Mouse X (Shift+Wheel pans horizontally; Alt+Wheel scrolls vertically)
    this.canvasEl.addEventListener(
      'wheel',
      (e) => {
        if (this.signals.length === 0) return;
        e.preventDefault();
        const rect = this.canvasEl.getBoundingClientRect();
        const w = Math.max(1, rect.width);
        const x = Math.max(0, Math.min(w, e.clientX - rect.left));

        if (e.altKey) {
          this.tableBodyEl.scrollTop += e.deltaY;
          this.scrollTop = this.tableBodyEl.scrollTop;
          this.scheduleRender();
          return;
        }

        if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 0)) {
          const deltaPx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          const span = this.viewEnd - this.viewStart;
          const dt = (deltaPx / w) * span;
          this._panByTime(dt);
          return;
        }

        const anchorTime = this._xToTime(x, w);
        const zoomFactor = e.deltaY < 0 ? 0.8 : 1.25;
        this._zoomAround(anchorTime, zoomFactor, x / w);
      },
      { passive: false }
    );

    // Window-level drag tracking
    this._boundPointerMove = (e) => {
      if (!this._pointerDrag) {
        this._updateHoverCursor(e);
        return;
      }
      const drag = this._pointerDrag;

      if (drag.type === 'splitter') {
        const wsWidth = this.rootEl.getBoundingClientRect().width;
        const nextW = Math.max(210, Math.min(wsWidth * 0.68, drag.startWidth + (e.clientX - drag.startX)));
        this.leftPaneEl.style.width = `${Math.round(nextW)}px`;
        this.scheduleRender();
        return;
      }

      const rect = this.canvasEl.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const x = Math.max(0, Math.min(w, e.clientX - rect.left));

      if (drag.type === 'minimap') {
        this._scrubMinimapAtX(x, w);
      } else if (drag.type === 'c1') {
        this.setCursor1(this._xToTime(x, w));
      } else if (drag.type === 'c2') {
        this.setCursor2(this._xToTime(x, w));
      } else if (drag.type === 'pan') {
        const dx = e.clientX - drag.startX;
        const span = drag.origEnd - drag.origStart;
        this._setViewport(drag.origStart - (dx / w) * span, drag.origEnd - (dx / w) * span);
      } else if (drag.type === 'right-pan-or-c2') {
        const dx = e.clientX - drag.startX;
        if (!drag.moved && Math.abs(dx) > 5) drag.moved = true;
        if (drag.moved) {
          const span = drag.origEnd - drag.origStart;
          this._setViewport(drag.origStart - (dx / w) * span, drag.origEnd - (dx / w) * span);
        }
      } else if (drag.type === 'left-pan-or-c1') {
        const dx = e.clientX - drag.startX;
        if (!drag.moved && Math.abs(dx) > 4) drag.moved = true;
        if (drag.moved) {
          const span = drag.origEnd - drag.origStart;
          this._setViewport(drag.origStart - (dx / w) * span, drag.origEnd - (dx / w) * span);
        }
      }
    };

    this._boundPointerUp = (e) => {
      if (!this._pointerDrag) return;
      const drag = this._pointerDrag;
      this._pointerDrag = null;
      this.splitterEl.classList.remove('vxw-dragging');

      if (drag.type === 'right-pan-or-c2' && !drag.moved) {
        const rect = this.canvasEl.getBoundingClientRect();
        const w = Math.max(1, rect.width);
        const x = Math.max(0, Math.min(w, e.clientX - rect.left));
        this.setCursor2(this._xToTime(x, w));
      } else if (drag.type === 'left-pan-or-c1' && !drag.moved) {
        const rect = this.canvasEl.getBoundingClientRect();
        const w = Math.max(1, rect.width);
        const x = Math.max(0, Math.min(w, e.clientX - rect.left));
        this.setCursor1(this._xToTime(x, w));
      }
    };

    this._boundGlobalClick = (e) => {
      if (this.popoverEl && !this.popoverEl.contains(e.target) && e.target !== this.btnScopeMenu) {
        this.popoverEl.style.display = 'none';
      }
      if (this.ctxMenuEl && !this.ctxMenuEl.contains(e.target)) {
        this.ctxMenuEl.style.display = 'none';
      }
    };

    this._boundKeyDown = (e) => {
      if (e.target === this.searchInput || e.target === this.radixSelect) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.snapToPrevEdge();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.snapToNextEdge();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        this.zoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        this.zoomOut();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        this.zoomFit();
      } else if (e.key === 'Home' || e.key === '0') {
        e.preventDefault();
        this.goToTimeZero();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        this._moveRowSelection(e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.key === 'Enter' && this.selectedKey) {
        this.toggleBusExpand(this.selectedKey);
      } else if (e.key === 'Escape') {
        this._closeMenus();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('mousemove', this._boundPointerMove);
      window.addEventListener('mouseup', this._boundPointerUp);
      window.addEventListener('mousedown', this._boundGlobalClick);
    }
    this.rootEl.addEventListener('keydown', this._boundKeyDown);

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        this.scheduleRender();
      });
      this._resizeObserver.observe(this.rightPaneEl);
    }
  }

  _updateCanvasCursorStyle() {
    if (!this.canvasEl) return;
    this.canvasEl.style.cursor = this.dragMode === 'pan' ? 'grab' : 'crosshair';
  }

  _updateHoverCursor(e) {
    if (!this.canvasEl || e.target !== this.canvasEl) return;
    const rect = this.canvasEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (y >= rect.height - MINIMAP_HEIGHT) {
      this.canvasEl.style.cursor = 'pointer';
      return;
    }
    const c1X = this._timeToX(this.cursor1, Math.max(1, rect.width));
    const c2X = this.cursor2 !== null ? this._timeToX(this.cursor2, Math.max(1, rect.width)) : -999;
    if (Math.abs(x - c1X) <= 6 || Math.abs(x - c2X) <= 6) {
      this.canvasEl.style.cursor = 'ew-resize';
    } else {
      this._updateCanvasCursorStyle();
    }
  }

  /* ======================================================================== *
   * Signal Hierarchy, Inline Bus Bit-Lanes & Context Menus
   * ======================================================================== */

  _getBitChildren(busSig) {
    if (busSig._bitChildrenCache) return busSig._bitChildrenCache;
    const step = busSig.msb >= busSig.lsb ? -1 : 1;
    const children = [];
    for (let k = 0; k < busSig.width; k++) {
      const bitIndex = busSig.msb + k * step;
      const bitDisplay = `${busSig.baseName}[${bitIndex}]`;
      const childKey = `${busSig.key}::bit_${bitIndex}`;

      // Build deduplicated 1-bit transition stream for exact per-bit edge snapping
      const bitTransitions = [];
      let prevVal = null;
      for (let i = 0; i < busSig.transitions.length; i++) {
        const [t, vec] = busSig.transitions[i];
        const bitVal = vec[k] || 'x';
        if (bitVal !== prevVal) {
          bitTransitions.push([t, bitVal]);
          prevVal = bitVal;
        }
      }

      children.push({
        key: childKey,
        id: `${busSig.id}[${bitIndex}]`,
        name: bitDisplay,
        baseName: bitDisplay,
        displayName: bitDisplay,
        fullName: busSig.scope ? `${busSig.scope}.${bitDisplay}` : bitDisplay,
        scope: busSig.scope,
        width: 1,
        msb: bitIndex,
        lsb: bitIndex,
        isBitSlice: true,
        parentKey: busSig.key,
        parentName: busSig.fullName,
        transitions: bitTransitions
      });
    }
    busSig._bitChildrenCache = children;
    return children;
  }

  _rebuildVisibleRows() {
    const rows = [];
    for (const sig of this.signals) {
      if (this.hiddenSignals.has(sig.key)) continue;
      if (this.activeScopeFilter !== '__ALL__' && sig.scope !== this.activeScopeFilter) continue;
      if (this.searchQuery) {
        const hay = `${sig.fullName} ${sig.name}`.toLowerCase();
        if (!hay.includes(this.searchQuery)) continue;
      }
      rows.push(sig);
      if (sig.width > 1 && this.expandedBuses.has(sig.key)) {
        const children = this._getBitChildren(sig);
        for (const child of children) {
          rows.push(child);
        }
      }
    }
    this.visibleRows = rows;
    this._renderSignalTableDom();
  }

  _renderSignalTableDom() {
    if (!this.tableBodyEl) return;
    this._rowDomByKey.clear();
    this.tableBodyEl.innerHTML = '';

    if (this.emptyOverlayEl) {
      this.emptyOverlayEl.style.display = this.signals.length === 0 ? 'flex' : 'none';
    }

    const frag = document.createDocumentFragment();
    for (const row of this.visibleRows) {
      const rowEl = document.createElement('div');
      rowEl.className = 'vxw-row';
      if (row.isBitSlice) rowEl.classList.add('vxw-bit-child');
      if (row.key === this.selectedKey) rowEl.classList.add('vxw-selected');
      rowEl.dataset.key = row.key;

      // Name column
      const nameCell = document.createElement('div');
      nameCell.className = 'vxw-cell-name';
      nameCell.title = row.fullName;

      const chevron = document.createElement('span');
      chevron.className = 'vxw-chevron';
      if (row.width > 1 && !row.isBitSlice) {
        chevron.classList.add('vxw-expandable');
        chevron.textContent = this.expandedBuses.has(row.key) ? '▾' : '▸';
        chevron.title = 'Expand / Collapse multi-bit bus lanes';
        chevron.addEventListener('click', (e) => {
          e.stopPropagation();
          this.toggleBusExpand(row.key);
        });
      } else {
        chevron.textContent = '';
      }

      const icon = document.createElement('span');
      icon.className = `vxw-sig-icon ${row.width > 1 ? 'vxw-icon-bus' : 'vxw-icon-bit'}`;

      const labelWrap = document.createElement('span');
      labelWrap.className = 'vxw-sig-label';

      if (!row.isBitSlice && row.scope) {
        const scopeSpan = document.createElement('span');
        scopeSpan.className = 'vxw-scope-prefix';
        scopeSpan.textContent = `${row.scope}.`;
        labelWrap.appendChild(scopeSpan);
      }

      const baseSpan = document.createElement('span');
      baseSpan.textContent = row.baseName;
      labelWrap.appendChild(baseSpan);

      if (row.width > 1 && !row.isBitSlice) {
        const rangeSpan = document.createElement('span');
        rangeSpan.className = 'vxw-sig-range';
        rangeSpan.textContent = `[${row.msb}:${row.lsb}]`;
        labelWrap.appendChild(rangeSpan);
      }

      nameCell.append(chevron, icon, labelWrap);

      // Value @ C1 column
      const valCell = document.createElement('div');
      valCell.className = 'vxw-cell-val';

      // Radix column
      const radixCell = document.createElement('div');
      radixCell.className = 'vxw-cell-radix';
      const radixPill = document.createElement('span');
      radixPill.className = 'vxw-radix-pill';
      const radix = this._getRowRadix(row);
      radixPill.textContent = row.width === 1 ? 'Bit' : (RADIX_BADGE_MAP[radix] || 'Hex');
      radixCell.appendChild(radixPill);

      rowEl.append(nameCell, valCell, radixCell);

      rowEl.addEventListener('click', () => {
        this._closeMenus();
        this._selectRow(row);
      });

      rowEl.addEventListener('dblclick', () => {
        if (row.width > 1 && !row.isBitSlice) {
          this.toggleBusExpand(row.key);
        }
      });

      rowEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._selectRow(row);
        this._openRowContextMenu(row, e.clientX, e.clientY);
      });

      this._rowDomByKey.set(row.key, { rowEl, valCell, radixPill });
      frag.appendChild(rowEl);
    }

    const spacer = document.createElement('div');
    spacer.className = 'vxw-bottom-spacer';
    frag.appendChild(spacer);

    this.tableBodyEl.appendChild(frag);
  }

  _getRowRadix(row) {
    if (row.width <= 1) return 'bin';
    return this.radixByKey.get(row.key) || 'hex';
  }

  _selectRow(row, { focusOnly = false } = {}) {
    if (!row) return;
    const prevEntry = this._rowDomByKey.get(this.selectedKey);
    if (prevEntry) prevEntry.rowEl.classList.remove('vxw-selected');

    this.selectedKey = row.key;
    const nextEntry = this._rowDomByKey.get(row.key);
    if (nextEntry) {
      nextEntry.rowEl.classList.add('vxw-selected');
      if (!focusOnly && typeof nextEntry.rowEl.scrollIntoView === 'function') {
        nextEntry.rowEl.scrollIntoView({ block: 'nearest' });
      }
    }

    this._syncToolbarState();
    this._emitSelectedSignal(row);
    this.scheduleRender();
  }

  _ensureSelectedRow() {
    let row = this.visibleRows.find((r) => r.key === this.selectedKey);
    if (!row && this.visibleRows.length > 0) {
      row = this.visibleRows[0];
      this._selectRow(row);
    }
    return row || null;
  }

  _moveRowSelection(delta) {
    if (this.visibleRows.length === 0) return;
    const idx = this.visibleRows.findIndex((r) => r.key === this.selectedKey);
    const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(this.visibleRows.length - 1, idx + delta));
    this._selectRow(this.visibleRows[nextIdx]);
  }

  _emitSelectedSignal(row) {
    if (!this.onSelectSignal || !row) return;
    const rawBits = getSignalBitsAtTime(row.transitions, this.cursor1, row.width);
    const radix = this._getRowRadix(row);
    const formatted = formatSignalValue(rawBits, row.width, radix, { verilogPrefix: row.width > 1 && (radix === 'hex' || radix === 'bin') });
    this.onSelectSignal({
      type: 'waveform_signal',
      id: row.id,
      key: row.key,
      name: row.displayName,
      fullName: row.fullName,
      scope: row.scope || '(top)',
      width: row.width,
      msb: row.msb,
      lsb: row.lsb,
      isBitSlice: Boolean(row.isBitSlice),
      parentName: row.parentName || null,
      radix,
      valueAtC1: formatted,
      rawBitsAtC1: rawBits,
      cursor1TimeFormatted: formatTimePs(this.cursor1 * this.timescalePs, 2),
      transitionCount: row.transitions.length
    });
  }

  _syncToolbarState() {
    if (!this.radixSelect) return;
    const hasSignals = this.signals.length > 0;
    const selectedRow = this.visibleRows.find((r) => r.key === this.selectedKey);
    this.btnZoomFit.disabled = !hasSignals;
    this.btnZoomIn.disabled = !hasSignals;
    this.btnZoomOut.disabled = !hasSignals;
    this.btnTimeZero.disabled = !hasSignals;
    this.btnPrevEdge.disabled = !hasSignals;
    this.btnNextEdge.disabled = !hasSignals;
    this.btnDownloadVcd.disabled = !hasSignals && !this.rawVcdText;

    if (selectedRow && selectedRow.width > 1) {
      this.radixSelect.disabled = false;
      this.radixSelect.value = this._getRowRadix(selectedRow);
    } else {
      this.radixSelect.disabled = true;
      this.radixSelect.value = 'bin';
    }
  }

  _updateCursorReadoutAndValues() {
    // 1. Update toolbar C1 | C2 | Δt (MHz) live readout
    if (this.readoutEl) {
      const c1Ps = this.cursor1 * this.timescalePs;
      const c1Str = formatTimePs(c1Ps, 2);
      if (this.cursor2 === null) {
        this.readoutEl.innerHTML = `<span class="vxw-c1-text">C1: ${c1Str}</span> <span class="vxw-sep">|</span> <span>Shift+Click / Right-Click for C2</span>`;
      } else {
        const c2Ps = this.cursor2 * this.timescalePs;
        const dtPs = Math.abs(c2Ps - c1Ps);
        const c2Str = formatTimePs(c2Ps, 2);
        const dtStr = formatTimePs(dtPs, 2);
        const freqStr = formatFrequencyFromDeltaPs(dtPs);
        const freqSuffix = freqStr ? ` (${freqStr})` : '';
        this.readoutEl.innerHTML =
          `<span class="vxw-c1-text">C1: ${c1Str}</span>` +
          `<span class="vxw-sep">|</span>` +
          `<span class="vxw-c2-text">C2: ${c2Str}</span>` +
          `<span class="vxw-sep">|</span>` +
          `<span class="vxw-dt-text">Δt: ${dtStr}${freqSuffix}</span>`;
      }
    }

    // 2. Update every visible row's Value @ C1 cell via O(log N) binary search
    if (this._rowDomByKey.size === 0) return;
    for (let i = 0; i < this.visibleRows.length; i++) {
      const row = this.visibleRows[i];
      const entry = this._rowDomByKey.get(row.key);
      if (!entry) continue;
      const bits = getSignalBitsAtTime(row.transitions, this.cursor1, row.width);
      const state = classifyBitVectorState(bits);
      const radix = this._getRowRadix(row);
      const text = formatSignalValue(bits, row.width, radix, { verilogPrefix: false });
      entry.valCell.textContent = text;
      entry.valCell.title = row.width > 1
        ? formatSignalValue(bits, row.width, radix, { verilogPrefix: radix === 'hex' || radix === 'bin' })
        : text;
      entry.valCell.classList.toggle('vxw-val-x', state === 'x');
      entry.valCell.classList.toggle('vxw-val-z', state === 'z');
    }
  }

  _openRowContextMenu(row, clientX, clientY) {
    if (!this.ctxMenuEl || !this.rootEl) return;
    this.popoverEl.style.display = 'none';
    this.ctxMenuEl.innerHTML = '';

    const rootRect = this.rootEl.getBoundingClientRect();
    const header = document.createElement('div');
    header.className = 'vxw-menu-header';
    header.textContent = row.fullName;
    this.ctxMenuEl.appendChild(header);

    if (row.width > 1) {
      const curRadix = this._getRowRadix(row);
      for (const opt of RADIX_OPTIONS) {
        const item = document.createElement('div');
        item.className = 'vxw-menu-item';
        if (opt.value === curRadix) item.classList.add('vxw-checked');
        item.textContent = `Radix: ${opt.label}`;
        item.addEventListener('click', () => {
          this._closeMenus();
          this.setRadix(opt.value, row.key);
        });
        this.ctxMenuEl.appendChild(item);
      }

      const div = document.createElement('div');
      div.className = 'vxw-menu-divider';
      this.ctxMenuEl.appendChild(div);

      if (!row.isBitSlice) {
        const expItem = document.createElement('div');
        expItem.className = 'vxw-menu-item';
        expItem.textContent = this.expandedBuses.has(row.key) ? '▾ Collapse Bus Bits' : '▸ Expand Bus into Bit Lanes';
        expItem.addEventListener('click', () => {
          this._closeMenus();
          this.toggleBusExpand(row.key);
        });
        this.ctxMenuEl.appendChild(expItem);
      }
    }

    const prevItem = document.createElement('div');
    prevItem.className = 'vxw-menu-item';
    prevItem.textContent = '◀ Snap C1 to Previous Edge';
    prevItem.addEventListener('click', () => {
      this._closeMenus();
      this.snapToPrevEdge();
    });

    const nextItem = document.createElement('div');
    nextItem.className = 'vxw-menu-item';
    nextItem.textContent = '▶ Snap C1 to Next Edge';
    nextItem.addEventListener('click', () => {
      this._closeMenus();
      this.snapToNextEdge();
    });
    this.ctxMenuEl.append(prevItem, nextItem);

    if (!row.isBitSlice) {
      const div2 = document.createElement('div');
      div2.className = 'vxw-menu-divider';
      const hideItem = document.createElement('div');
      hideItem.className = 'vxw-menu-item';
      hideItem.textContent = 'Hide Signal (Restore via + Scope)';
      hideItem.addEventListener('click', () => {
        this._closeMenus();
        this.hiddenSignals.add(row.key);
        this._rebuildVisibleRows();
        this._updateCursorReadoutAndValues();
        this.scheduleRender();
      });
      this.ctxMenuEl.append(div2, hideItem);
    }

    this.ctxMenuEl.style.display = 'block';
    const left = Math.min(rootRect.width - 210, Math.max(4, clientX - rootRect.left));
    const top = Math.min(rootRect.height - 230, Math.max(4, clientY - rootRect.top));
    this.ctxMenuEl.style.left = `${left}px`;
    this.ctxMenuEl.style.top = `${top}px`;
  }

  _toggleScopePopover() {
    if (!this.popoverEl || !this.btnScopeMenu) return;
    if (this.popoverEl.style.display === 'block') {
      this.popoverEl.style.display = 'none';
      return;
    }
    this.ctxMenuEl.style.display = 'none';
    this.popoverEl.innerHTML = '';

    const scopeHdr = document.createElement('div');
    scopeHdr.className = 'vxw-menu-header';
    scopeHdr.textContent = 'Filter Scope Hierarchy';
    this.popoverEl.appendChild(scopeHdr);

    const addScopeOption = (scopeVal, label) => {
      const item = document.createElement('div');
      item.className = 'vxw-menu-item';
      if (this.activeScopeFilter === scopeVal) item.classList.add('vxw-checked');
      item.textContent = label;
      item.addEventListener('click', () => {
        this.activeScopeFilter = scopeVal;
        this.popoverEl.style.display = 'none';
        this._rebuildVisibleRows();
        this._updateCursorReadoutAndValues();
        this.scheduleRender();
      });
      this.popoverEl.appendChild(item);
    };

    addScopeOption('__ALL__', `All Scopes (${this.signals.length})`);
    for (const sc of this.scopes) {
      const count = this.signals.filter((s) => s.scope === sc).length;
      addScopeOption(sc, `${sc} (${count})`);
    }

    if (this.signals.length > 0) {
      const div = document.createElement('div');
      div.className = 'vxw-menu-divider';
      this.popoverEl.appendChild(div);

      const sigHdr = document.createElement('div');
      sigHdr.className = 'vxw-menu-header';
      sigHdr.textContent = 'Add / Toggle Signals';
      this.popoverEl.appendChild(sigHdr);

      if (this.hiddenSignals.size > 0) {
        const showAllItem = document.createElement('div');
        showAllItem.className = 'vxw-menu-item';
        showAllItem.textContent = `+ Restore All Hidden Signals (${this.hiddenSignals.size})`;
        showAllItem.addEventListener('click', () => {
          this.hiddenSignals.clear();
          this.popoverEl.style.display = 'none';
          this._rebuildVisibleRows();
          this._updateCursorReadoutAndValues();
          this.scheduleRender();
        });
        this.popoverEl.appendChild(showAllItem);
      }

      for (const sig of this.signals) {
        const item = document.createElement('div');
        item.className = 'vxw-menu-item';
        if (!this.hiddenSignals.has(sig.key)) item.classList.add('vxw-checked');
        item.textContent = sig.fullName;
        item.addEventListener('click', () => {
          if (this.hiddenSignals.has(sig.key)) {
            this.hiddenSignals.delete(sig.key);
          } else {
            this.hiddenSignals.add(sig.key);
          }
          this._rebuildVisibleRows();
          this._updateCursorReadoutAndValues();
          this.scheduleRender();
          this._toggleScopePopover();
          this._toggleScopePopover();
        });
        this.popoverEl.appendChild(item);
      }
    }

    const btnRect = this.btnScopeMenu.getBoundingClientRect();
    const rootRect = this.rootEl.getBoundingClientRect();
    this.popoverEl.style.display = 'block';
    this.popoverEl.style.left = `${Math.max(4, Math.min(rootRect.width - 220, btnRect.left - rootRect.left))}px`;
    this.popoverEl.style.top = `${btnRect.bottom - rootRect.top + 3}px`;
  }

  _closeMenus() {
    if (this.popoverEl) this.popoverEl.style.display = 'none';
    if (this.ctxMenuEl) this.ctxMenuEl.style.display = 'none';
  }

  /* ======================================================================== *
   * Viewport Math (Zoom, Pan, Coordinate Projection)
   * ======================================================================== */

  _timeToX(timeUnits, widthPx) {
    const span = Math.max(1e-9, this.viewEnd - this.viewStart);
    return ((timeUnits - this.viewStart) / span) * widthPx;
  }

  _xToTime(xPx, widthPx) {
    const span = Math.max(1e-9, this.viewEnd - this.viewStart);
    const t = this.viewStart + (xPx / Math.max(1, widthPx)) * span;
    return Math.max(0, Math.min(this.endTime, t));
  }

  _zoomAround(anchorTime, factor, ratio = null) {
    const curSpan = Math.max(1e-9, this.viewEnd - this.viewStart);
    const minSpan = Math.max(1e-6, (1 / Math.max(1, this.timescalePs)) * 5); // down to ~5 ps
    const maxSpan = Math.max(1, this.endTime * 1.25);
    const nextSpan = Math.max(minSpan, Math.min(maxSpan, curSpan * factor));

    const r = ratio !== null ? ratio : Math.max(0, Math.min(1, (anchorTime - this.viewStart) / curSpan));
    let nextStart = anchorTime - r * nextSpan;
    let nextEnd = nextStart + nextSpan;
    this._setViewport(nextStart, nextEnd);
  }

  _panByTime(deltaTime) {
    this._setViewport(this.viewStart + deltaTime, this.viewEnd + deltaTime);
  }

  _setViewport(start, end) {
    const span = Math.max(1e-9, end - start);
    const maxBound = Math.max(span, this.endTime * 1.15);
    let s = start;
    let e = end;
    if (s < 0) {
      s = 0;
      e = span;
    } else if (e > maxBound) {
      e = maxBound;
      s = Math.max(0, e - span);
    }
    this.viewStart = s;
    this.viewEnd = e;
    this.scheduleRender();
  }

  _ensureTimeVisible(timeUnits) {
    const span = Math.max(1e-9, this.viewEnd - this.viewStart);
    const margin = span * 0.08;
    if (timeUnits < this.viewStart + margin || timeUnits > this.viewEnd - margin) {
      this._setViewport(timeUnits - span * 0.5, timeUnits + span * 0.5);
    }
  }

  _scrubMinimapAtX(xPx, widthPx) {
    const span = Math.max(1e-9, this.viewEnd - this.viewStart);
    const centerTime = (xPx / Math.max(1, widthPx)) * Math.max(1e-6, this.endTime);
    this._setViewport(centerTime - span * 0.5, centerTime + span * 0.5);
  }

  /* ======================================================================== *
   * High-DPI HTML5 Canvas Rendering (Ruler, 1-Bit Traces, Buses, Cursors)
   * ======================================================================== */

  _renderCanvas() {
    if (!this.canvasEl || !this.rightPaneEl) return;
    const rect = this.rightPaneEl.getBoundingClientRect();
    const cssW = Math.max(1, Math.floor(rect.width));
    const cssH = Math.max(1, Math.floor(rect.height));
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;

    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (this.canvasEl.width !== targetW || this.canvasEl.height !== targetH) {
      this.canvasEl.width = targetW;
      this.canvasEl.height = targetH;
    }

    const ctx = this.canvasEl.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Background (#0f172a high-contrast Vivado dark slate)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, cssW, cssH);

    const traceBottom = Math.max(HEADER_HEIGHT, cssH - MINIMAP_HEIGHT);

    // 2. Alternating Row Bands & Selected Row Highlight (clipped to trace region)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HEADER_HEIGHT, cssW, traceBottom - HEADER_HEIGHT);
    ctx.clip();

    const firstRow = Math.max(0, Math.floor(this.scrollTop / ROW_HEIGHT));
    const lastRow = Math.min(
      this.visibleRows.length - 1,
      Math.ceil((this.scrollTop + (traceBottom - HEADER_HEIGHT)) / ROW_HEIGHT)
    );

    for (let i = firstRow; i <= lastRow; i++) {
      const y = HEADER_HEIGHT + i * ROW_HEIGHT - this.scrollTop;
      const row = this.visibleRows[i];
      if (row.key === this.selectedKey) {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.18)';
        ctx.fillRect(0, y, cssW, ROW_HEIGHT);
      } else if (i % 2 === 1) {
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, y, cssW, ROW_HEIGHT);
      }
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.floor(y + ROW_HEIGHT) + 0.5);
      ctx.lineTo(cssW, Math.floor(y + ROW_HEIGHT) + 0.5);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Time Ruler & Vertical Gridlines
    this._drawRulerAndGrid(ctx, cssW, traceBottom);

    // 4. Signal Traces (1-Bit Square Waves & Multi-Bit Hexagonal Buses)
    if (this.signals.length > 0 && this.visibleRows.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, HEADER_HEIGHT, cssW, traceBottom - HEADER_HEIGHT);
      ctx.clip();

      ctx.font = '11px "JetBrains Mono", "Cascadia Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';

      for (let i = firstRow; i <= lastRow; i++) {
        const row = this.visibleRows[i];
        const rowTop = HEADER_HEIGHT + i * ROW_HEIGHT - this.scrollTop;
        if (row.width <= 1) {
          this._drawSingleBitTrace(ctx, row, rowTop, cssW);
        } else {
          this._drawBusTrace(ctx, row, rowTop, cssW);
        }
      }
      ctx.restore();

      // 5. Dual Interactive Cursors (C1, C2, Δt + MHz span banner)
      this._drawCursorsOverlay(ctx, cssW, traceBottom);

      // 6. Bottom Interactive Timeline Overview / Scrollbar
      this._drawMinimap(ctx, cssW, cssH);
    }

    ctx.restore();
  }

  _drawRulerAndGrid(ctx, cssW, traceBottom) {
    // Ruler header background
    ctx.fillStyle = '#182234';
    ctx.fillRect(0, 0, cssW, HEADER_HEIGHT);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HEADER_HEIGHT - 0.5);
    ctx.lineTo(cssW, HEADER_HEIGHT - 0.5);
    ctx.stroke();

    const startPs = this.viewStart * this.timescalePs;
    const endPs = this.viewEnd * this.timescalePs;
    const spanPs = Math.max(1e-3, endPs - startPs);

    const targetTicks = Math.max(2, Math.floor(cssW / 95));
    const rawStep = spanPs / targetTicks;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    const mult = norm > 5 ? 10 : norm > 2 ? 5 : norm > 1 ? 2 : 1;
    const majorStepPs = mult * mag;
    const minorStepPs = majorStepPs / 5;

    // Determine best unit for ruler labels
    const refPs = Math.max(Math.abs(endPs), majorStepPs);
    let unitDiv = 1e3;
    let unitName = 'ns';
    if (refPs < 1e3) {
      unitDiv = 1;
      unitName = 'ps';
    } else if (refPs < 1e6) {
      unitDiv = 1e3;
      unitName = 'ns';
    } else if (refPs < 1e9) {
      unitDiv = 1e6;
      unitName = 'µs';
    } else if (refPs < 1e12) {
      unitDiv = 1e9;
      unitName = 'ms';
    } else {
      unitDiv = 1e12;
      unitName = 's';
    }

    const stepInUnit = majorStepPs / unitDiv;
    const decimals = stepInUnit >= 1 ? 0 : Math.min(4, Math.max(1, -Math.floor(Math.log10(stepInUnit))));

    // Minor ticks
    const firstMinor = Math.floor(startPs / minorStepPs) * minorStepPs;
    ctx.strokeStyle = '#475569';
    ctx.beginPath();
    for (let tPs = firstMinor; tPs <= endPs + minorStepPs * 0.5; tPs += minorStepPs) {
      if (tPs < startPs) continue;
      const x = Math.round(((tPs - startPs) / spanPs) * cssW) + 0.5;
      ctx.moveTo(x, HEADER_HEIGHT - 5);
      ctx.lineTo(x, HEADER_HEIGHT - 1);
    }
    ctx.stroke();

    // Major ticks, labels & vertical gridlines
    const firstMajor = Math.floor(startPs / majorStepPs) * majorStepPs;
    ctx.font = '10.5px "JetBrains Mono", "Cascadia Mono", Consolas, monospace';
    ctx.textBaseline = 'top';

    for (let tPs = firstMajor; tPs <= endPs + majorStepPs * 0.5; tPs += majorStepPs) {
      if (tPs < startPs - majorStepPs * 0.01) continue;
      const x = Math.round(((tPs - startPs) / spanPs) * cssW) + 0.5;

      // Gridline
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.42)';
      ctx.beginPath();
      ctx.moveTo(x, HEADER_HEIGHT);
      ctx.lineTo(x, traceBottom);
      ctx.stroke();

      // Ruler tick
      ctx.strokeStyle = '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(x, HEADER_HEIGHT - 10);
      ctx.lineTo(x, HEADER_HEIGHT - 1);
      ctx.stroke();

      // Label
      const valStr = (Math.abs(tPs) < 1e-9 ? 0 : tPs / unitDiv).toFixed(decimals);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`${valStr} ${unitName}`, x + 4, 5);
    }
  }

  _drawSingleBitTrace(ctx, row, rowTop, cssW) {
    const trans = row.transitions;
    const yHigh = Math.round(rowTop + 5) + 0.5;
    const yLow = Math.round(rowTop + ROW_HEIGHT - 5) + 0.5;
    const yMid = Math.round(rowTop + ROW_HEIGHT * 0.5) + 0.5;
    const hBox = yLow - yHigh;

    const maxDrawEnd = Math.min(this.viewEnd, this.endTime);
    const drawEndX = Math.min(cssW, this._timeToX(maxDrawEnd, cssW));
    if (drawEndX <= 0) return;

    if (!trans || trans.length === 0) {
      // Uninitialized X bar
      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      ctx.fillRect(0, yHigh, drawEndX, hBox);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(0, yHigh, drawEndX, hBox);
      return;
    }

    let idx = findTransitionIndexAtTime(trans, this.viewStart);
    if (idx < 0) {
      // Leading X region before first transition
      const firstT = trans[0][0];
      const firstX = Math.max(0, Math.min(drawEndX, this._timeToX(firstT, cssW)));
      if (firstX > 0) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
        ctx.fillRect(0, yHigh, firstX, hBox);
        ctx.strokeStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(0, yHigh);
        ctx.lineTo(firstX, yHigh);
        ctx.moveTo(0, yLow);
        ctx.lineTo(firstX, yLow);
        ctx.stroke();
      }
      idx = 0;
    }

    ctx.lineWidth = 1.5;
    let prevBit = null;

    while (idx < trans.length) {
      const [t0, bit] = trans[idx];
      if (t0 > maxDrawEnd) break;
      const t1 = idx + 1 < trans.length ? Math.min(trans[idx + 1][0], maxDrawEnd) : maxDrawEnd;
      const x0 = Math.max(0, this._timeToX(t0, cssW));
      const x1 = Math.min(drawEndX, this._timeToX(t1, cssW));
      const segW = x1 - x0;

      // High-density sub-pixel compression when zoomed out over fast clocks
      if (segW < 0.75 && idx + 2 < trans.length) {
        let clusterEndIdx = idx;
        let clusterEndX = x1;
        let hasX = bit === 'x';
        while (clusterEndIdx + 1 < trans.length) {
          const nextT = trans[clusterEndIdx + 1][0];
          if (nextT > maxDrawEnd) break;
          const nextEndT = clusterEndIdx + 2 < trans.length ? Math.min(trans[clusterEndIdx + 2][0], maxDrawEnd) : maxDrawEnd;
          const nx = this._timeToX(nextEndT, cssW);
          if (nx - clusterEndX > 1.2) break;
          if (trans[clusterEndIdx + 1][1] === 'x') hasX = true;
          clusterEndX = nx;
          clusterEndIdx++;
        }
        if (clusterEndIdx > idx) {
          const bandW = Math.max(1.2, clusterEndX - x0);
          ctx.fillStyle = hasX ? 'rgba(239, 68, 68, 0.5)' : 'rgba(34, 197, 94, 0.55)';
          ctx.fillRect(x0, yHigh, bandW, hBox);
          prevBit = trans[clusterEndIdx][1];
          idx = clusterEndIdx + 1;
          continue;
        }
      }

      if (x1 > x0) {
        if (bit === '1') {
          // Subtle emerald fill under '1' pulse
          ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
          ctx.fillRect(x0, yHigh, x1 - x0, hBox);

          ctx.strokeStyle = '#22c55e';
          ctx.beginPath();
          if (prevBit === '0') {
            ctx.moveTo(x0, yLow);
            ctx.lineTo(x0, yHigh);
          } else if (prevBit === 'z' || prevBit === 'x') {
            ctx.moveTo(x0, yMid);
            ctx.lineTo(x0, yHigh);
          } else {
            ctx.moveTo(x0, yHigh);
          }
          ctx.lineTo(x1, yHigh);
          ctx.stroke();
        } else if (bit === '0') {
          ctx.strokeStyle = '#22c55e';
          ctx.beginPath();
          if (prevBit === '1') {
            ctx.moveTo(x0, yHigh);
            ctx.lineTo(x0, yLow);
          } else if (prevBit === 'z' || prevBit === 'x') {
            ctx.moveTo(x0, yMid);
            ctx.lineTo(x0, yLow);
          } else {
            ctx.moveTo(x0, yLow);
          }
          ctx.lineTo(x1, yLow);
          ctx.stroke();
        } else if (bit === 'z') {
          ctx.strokeStyle = '#f59e0b';
          ctx.beginPath();
          if (prevBit === '1') {
            ctx.moveTo(x0, yHigh);
            ctx.lineTo(x0, yMid);
          } else if (prevBit === '0') {
            ctx.moveTo(x0, yLow);
            ctx.lineTo(x0, yMid);
          } else {
            ctx.moveTo(x0, yMid);
          }
          ctx.lineTo(x1, yMid);
          ctx.stroke();
        } else {
          // Unknown 'x' -> red shaded box
          ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
          ctx.fillRect(x0, yHigh, x1 - x0, hBox);
          ctx.strokeStyle = '#ef4444';
          ctx.beginPath();
          ctx.moveTo(x0, yHigh);
          ctx.lineTo(x1, yHigh);
          ctx.moveTo(x0, yLow);
          ctx.lineTo(x1, yLow);
          ctx.moveTo(x0, yHigh);
          ctx.lineTo(x0, yLow);
          ctx.stroke();
        }
      }

      prevBit = bit;
      idx++;
    }
  }

  _drawBusTrace(ctx, row, rowTop, cssW) {
    const trans = row.transitions;
    const yTop = Math.round(rowTop + 4) + 0.5;
    const yBot = Math.round(rowTop + ROW_HEIGHT - 4) + 0.5;
    const yMid = Math.round(rowTop + ROW_HEIGHT * 0.5);
    const radix = this._getRowRadix(row);

    const maxDrawEnd = Math.min(this.viewEnd, this.endTime);
    const drawEndX = Math.min(cssW, this._timeToX(maxDrawEnd, cssW));
    if (drawEndX <= 0) return;

    if (!trans || trans.length === 0) {
      this._drawBusHexagon(ctx, 0, drawEndX, yTop, yMid, yBot, 'x', 'x', false, false);
      return;
    }

    let idx = findTransitionIndexAtTime(trans, this.viewStart);
    if (idx < 0) {
      const firstX = Math.max(0, Math.min(drawEndX, this._timeToX(trans[0][0], cssW)));
      if (firstX > 0) {
        this._drawBusHexagon(ctx, 0, firstX, yTop, yMid, yBot, 'x', 'x', false, true);
      }
      idx = 0;
    }

    while (idx < trans.length) {
      const [t0, bits] = trans[idx];
      if (t0 > maxDrawEnd) break;
      const hasRightEdge = idx + 1 < trans.length && trans[idx + 1][0] <= maxDrawEnd;
      const t1 = idx + 1 < trans.length ? Math.min(trans[idx + 1][0], maxDrawEnd) : maxDrawEnd;

      const rawX0 = this._timeToX(t0, cssW);
      const rawX1 = this._timeToX(t1, cssW);
      const hasLeftEdge = idx > 0 && rawX0 >= -4;
      const x0 = Math.max(-4, rawX0);
      const x1 = Math.min(drawEndX + 4, rawX1);
      const segW = x1 - x0;

      // Compress dense bus bursts into high-activity vertical band
      if (segW < 1.5 && idx + 2 < trans.length) {
        let endIdx = idx;
        let endX = x1;
        let anyX = classifyBitVectorState(bits) === 'x';
        while (endIdx + 1 < trans.length) {
          const nt = trans[endIdx + 1][0];
          if (nt > maxDrawEnd) break;
          const nEndT = endIdx + 2 < trans.length ? Math.min(trans[endIdx + 2][0], maxDrawEnd) : maxDrawEnd;
          const nx = this._timeToX(nEndT, cssW);
          if (nx - endX > 2.0) break;
          if (classifyBitVectorState(trans[endIdx + 1][1]) === 'x') anyX = true;
          endX = nx;
          endIdx++;
        }
        if (endIdx > idx) {
          ctx.fillStyle = anyX ? 'rgba(239, 68, 68, 0.45)' : 'rgba(45, 212, 191, 0.42)';
          ctx.fillRect(Math.max(0, x0), yTop, Math.max(1.5, endX - Math.max(0, x0)), yBot - yTop);
          idx = endIdx + 1;
          continue;
        }
      }

      if (x1 > x0) {
        const state = classifyBitVectorState(bits);
        let label = '';
        const visibleX0 = Math.max(0, x0);
        const visibleX1 = Math.min(drawEndX, x1);
        const availW = visibleX1 - visibleX0 - 10;

        if (availW >= 18) {
          const fullLabel = formatSignalValue(bits, row.width, radix, {
            verilogPrefix: radix === 'hex' || radix === 'bin'
          });
          if (availW >= fullLabel.length * 6.8) {
            label = fullLabel;
          } else {
            const compact = formatSignalValue(bits, row.width, radix, { verilogPrefix: false });
            if (availW >= compact.length * 6.8) {
              label = compact;
            } else {
              const maxChars = Math.max(1, Math.floor(availW / 6.8) - 1);
              label = maxChars >= 1 ? `${compact.slice(0, maxChars)}…` : '';
            }
          }
        }

        this._drawBusHexagon(ctx, x0, x1, yTop, yMid, yBot, state, label, hasLeftEdge, hasRightEdge, visibleX0, visibleX1);
      }

      idx++;
    }
  }

  _drawBusHexagon(ctx, x0, x1, yTop, yMid, yBot, state, label, hasLeftCross, hasRightCross, visX0 = x0, visX1 = x1) {
    const w = x1 - x0;
    const slantL = hasLeftCross ? Math.min(4, w * 0.35) : 0;
    const slantR = hasRightCross ? Math.min(4, w * 0.35) : 0;

    ctx.beginPath();
    ctx.moveTo(x0, hasLeftCross ? yMid : yTop);
    if (hasLeftCross) {
      ctx.lineTo(x0 + slantL, yTop);
    }
    ctx.lineTo(x1 - slantR, yTop);
    if (hasRightCross) {
      ctx.lineTo(x1, yMid);
      ctx.lineTo(x1 - slantR, yBot);
    } else {
      ctx.lineTo(x1, yBot);
    }
    ctx.lineTo(x0 + slantL, yBot);
    if (hasLeftCross) {
      ctx.lineTo(x0, yMid);
    } else {
      ctx.lineTo(x0, yTop);
    }
    ctx.closePath();

    if (state === 'x') {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.26)';
      ctx.strokeStyle = '#ef4444';
    } else if (state === 'z') {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.20)';
      ctx.strokeStyle = '#f59e0b';
    } else {
      ctx.fillStyle = 'rgba(15, 118, 110, 0.32)';
      ctx.strokeStyle = '#22c55e';
    }

    ctx.lineWidth = 1.35;
    ctx.fill();
    ctx.stroke();

    if (label) {
      ctx.fillStyle = state === 'x' ? '#fecaca' : state === 'z' ? '#fde68a' : '#f8fafc';
      const centerX = (visX0 + visX1) * 0.5;
      const textW = ctx.measureText(label).width;
      if (textW <= (visX1 - visX0 - 6)) {
        ctx.fillText(label, centerX - textW * 0.5, yMid + 0.5);
      }
    }
  }

  _drawCursorsOverlay(ctx, cssW, traceBottom) {
    const c1X = Math.round(this._timeToX(this.cursor1, cssW)) + 0.5;
    const hasC2 = this.cursor2 !== null;
    const c2X = hasC2 ? Math.round(this._timeToX(this.cursor2, cssW)) + 0.5 : null;

    // 1. Shaded Δt + Frequency measurement span between C1 and C2
    if (hasC2) {
      const leftX = Math.max(0, Math.min(c1X, c2X));
      const rightX = Math.min(cssW, Math.max(c1X, c2X));
      if (rightX > leftX) {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.07)';
        ctx.fillRect(leftX, HEADER_HEIGHT, rightX - leftX, traceBottom - HEADER_HEIGHT);

        // Measurement banner near top of trace viewport
        const dtPs = Math.abs(this.cursor2 - this.cursor1) * this.timescalePs;
        const dtStr = formatTimePs(dtPs, 2);
        const freqStr = formatFrequencyFromDeltaPs(dtPs);
        const bannerText = freqStr ? `Δt = ${dtStr} (${freqStr})` : `Δt = ${dtStr}`;

        const bannerY = HEADER_HEIGHT + 13;
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.7)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(leftX, bannerY);
        ctx.lineTo(rightX, bannerY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = '600 10.5px "JetBrains Mono", "Cascadia Mono", Consolas, monospace';
        const pillW = ctx.measureText(bannerText).width + 12;
        const midX = Math.max(pillW * 0.5 + 4, Math.min(cssW - pillW * 0.5 - 4, (leftX + rightX) * 0.5));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = '#22d3ee';
        ctx.fillRect(midX - pillW * 0.5, bannerY - 8, pillW, 16);
        ctx.strokeRect(midX - pillW * 0.5, bannerY - 8, pillW, 16);
        ctx.fillStyle = '#a7f3d0';
        ctx.textBaseline = 'middle';
        ctx.fillText(bannerText, midX - pillW * 0.5 + 6, bannerY);
      }

      // 2. Secondary Cursor C2 (Cyan Hairline + Ruler Flag)
      if (c2X >= -2 && c2X <= cssW + 2) {
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(c2X, 0);
        ctx.lineTo(c2X, traceBottom);
        ctx.stroke();

        const c2Label = `C2: ${formatTimePs(this.cursor2 * this.timescalePs, 2)}`;
        this._drawRulerFlag(ctx, c2X, c2Label, '#0891b2', '#ecfeff', cssW, 14);
      }
    }

    // 3. Primary Cursor C1 (Bright Yellow Hairline + Ruler Flag)
    if (c1X >= -2 && c1X <= cssW + 2) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(c1X, 0);
      ctx.lineTo(c1X, traceBottom);
      ctx.stroke();

      const c1Label = `C1: ${formatTimePs(this.cursor1 * this.timescalePs, 2)}`;
      this._drawRulerFlag(ctx, c1X, c1Label, '#eab308', '#0f172a', cssW, 2);
    }
  }

  _drawRulerFlag(ctx, x, text, bgColor, fgColor, cssW, yOffset) {
    ctx.font = '700 10px "JetBrains Mono", "Cascadia Mono", Consolas, monospace';
    const w = ctx.measureText(text).width + 10;
    const h = 14;
    const drawX = x + w + 4 > cssW ? Math.max(2, x - w - 1) : Math.max(0, x + 1);
    ctx.fillStyle = bgColor;
    ctx.fillRect(drawX, yOffset, w, h);
    ctx.fillStyle = fgColor;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, drawX + 5, yOffset + h * 0.5 + 0.5);
  }

  _drawMinimap(ctx, cssW, cssH) {
    const y0 = cssH - MINIMAP_HEIGHT;
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, y0, cssW, MINIMAP_HEIGHT);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y0 + 0.5);
    ctx.lineTo(cssW, y0 + 0.5);
    ctx.stroke();

    const total = Math.max(1e-6, this.endTime);
    const thumbX0 = Math.max(0, (this.viewStart / total) * cssW);
    const thumbX1 = Math.min(cssW, (this.viewEnd / total) * cssW);
    const thumbW = Math.max(14, thumbX1 - thumbX0);

    ctx.fillStyle = 'rgba(59, 130, 246, 0.32)';
    ctx.strokeStyle = '#3b82f6';
    ctx.fillRect(Math.min(cssW - thumbW, thumbX0), y0 + 2, thumbW, MINIMAP_HEIGHT - 4);
    ctx.strokeRect(Math.min(cssW - thumbW, thumbX0) + 0.5, y0 + 2.5, Math.max(1, thumbW - 1), MINIMAP_HEIGHT - 5);

    // Cursor tick marks on minimap
    const c1MiniX = Math.max(0, Math.min(cssW, (this.cursor1 / total) * cssW));
    ctx.strokeStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(c1MiniX, y0 + 1);
    ctx.lineTo(c1MiniX, cssH - 1);
    ctx.stroke();

    if (this.cursor2 !== null) {
      const c2MiniX = Math.max(0, Math.min(cssW, (this.cursor2 / total) * cssW));
      ctx.strokeStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(c2MiniX, y0 + 1);
      ctx.lineTo(c2MiniX, cssH - 1);
      ctx.stroke();
    }
  }
}
