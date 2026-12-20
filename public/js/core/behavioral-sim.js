/**
 * WEBverilog.FPGA — IEEE-1364 Behavioral Verilog Simulator & VCD Engine
 * File: public/js/core/behavioral-sim.js
 *
 * Universal ES Module (zero DOM dependency — runs identically in Browser & Node.js):
 *  - parseVcd(vcdText): Full IEEE-1364 VCD parser for VivadoWaveformViewer
 *  - serializeVcd(simResult): Standards-compliant IEEE-1364 .vcd serializer
 *  - runBehavioralSimulation({ files, simTop, maxCycles, maxTimeNs, preferBackend, simEngine, onProgress }):
 *      3-tier engine selection:
 *        Tier 1: Backend `/api/simulate` when in Browser and native iverilog/xsim is available
 *        Tier 2: Real Icarus Verilog WebAssembly (`ivlpp.wasm` -> `ivl.wasm` -> `vvp.wasm`)
 *        Tier 3: Built-in 100% Pure-JS 4-state (0/1/x/z) IEEE-1364 Event-Driven Simulator fallback
 */

// ============================================================================
// 1. TIMESCALE, MASK CACHE & BIT-STRING UTILITIES
// ============================================================================

const MASK_CACHE = new Array(129);
MASK_CACHE[0] = 0n;
for (let i = 1; i <= 128; i++) {
  MASK_CACHE[i] = (1n << BigInt(i)) - 1n;
}

function bitMask(width) {
  const w = width | 0;
  if (w <= 0) return 0n;
  if (w <= 128) return MASK_CACHE[w];
  return (1n << BigInt(w)) - 1n;
}

function stripBom(str) {
  if (typeof str !== 'string') return '';
  return str.charCodeAt(0) === 0xfeff ? str.slice(1) : str;
}

function timescaleToPs(ts = '1ns') {
  if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) return ts;
  const m = String(ts || '1ns').trim().toLowerCase().match(/^([0-9]*\.?[0-9]+)\s*(fs|ps|ns|us|µs|ms|s)$/);
  if (!m) return 1000;
  const num = parseFloat(m[1]);
  const unit = m[2];
  const mult =
    unit === 'fs' ? 1e-3 :
    unit === 'ps' ? 1 :
    unit === 'ns' ? 1e3 :
    (unit === 'us' || unit === 'µs') ? 1e6 :
    unit === 'ms' ? 1e9 :
    unit === 's' ? 1e12 : 1e3;
  return num * mult;
}

function psToTimescaleStr(ps) {
  if (ps >= 1e12 && ps % 1e12 === 0) return `${ps / 1e12}s`;
  if (ps >= 1e9 && ps % 1e9 === 0) return `${ps / 1e9}ms`;
  if (ps >= 1e6 && ps % 1e6 === 0) return `${ps / 1e6}us`;
  if (ps >= 1e3 && ps % 1e3 === 0) return `${ps / 1e3}ns`;
  if (ps >= 1) return `${Math.round(ps)}ps`;
  return '1ps';
}

/**
 * Normalize a VCD value token to exact `width` chars (MSB-first, lowercase '0'|'1'|'x'|'z')
 * following IEEE-1364 left-extension rules ('0'/'1' -> pad '0', 'x' -> pad 'x', 'z' -> pad 'z').
 */
function normalizeVcdBits(raw, width = 1) {
  const w = Math.max(1, width | 0);
  let s = String(raw ?? 'x').trim().toLowerCase();
  if ((s.startsWith('b') || s.startsWith('r')) && s.length > 1) {
    s = s.slice(1).trim();
  }
  s = s.replace(/_/g, '');
  if (!s) s = 'x';

  let cleaned = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '0' || ch === '1' || ch === 'x' || ch === 'z') cleaned += ch;
    else if (ch === 'h') cleaned += '1';
    else if (ch === 'l') cleaned += '0';
    else cleaned += 'x';
  }

  if (w === 1) return cleaned[cleaned.length - 1] || 'x';
  if (cleaned.length === w) return cleaned;
  if (cleaned.length > w) return cleaned.slice(cleaned.length - w);
  const lead = cleaned[0];
  const pad = lead === 'x' ? 'x' : lead === 'z' ? 'z' : '0';
  return pad.repeat(w - cleaned.length) + cleaned;
}

const VCD_ID_CHARS = [];
for (let c = 33; c <= 126; c++) VCD_ID_CHARS.push(String.fromCharCode(c));

function indexToVcdId(index) {
  let n = index;
  let out = '';
  do {
    out = VCD_ID_CHARS[n % 94] + out;
    n = Math.floor(n / 94) - 1;
  } while (n >= 0);
  return out;
}

// ============================================================================
// 2. IEEE-1364 VCD PARSER & SERIALIZER
// ============================================================================

/**
 * Full IEEE-1364 Value Change Dump (VCD) parser.
 * Produces the exact data structure consumed by VivadoWaveformViewer.loadWaveform().
 */
export function parseVcd(vcdText = '') {
  const text = stripBom(String(vcdText || ''));
  if (!text.trim()) {
    return {
      timescale: '1ns',
      timescalePs: 1000,
      endTime: 0,
      scopes: [],
      signals: []
    };
  }

  let timescale = '1ns';
  let currentTime = 0;
  let endTime = 0;
  const scopeStack = [];
  const scopeSet = new Set();
  const idToSignals = new Map();
  const signals = [];

  // Tokenize efficiently without regex catastrophic backtracking on large VCDs
  const len = text.length;
  let pos = 0;

  function nextToken() {
    while (pos < len) {
      const ch = text.charCodeAt(pos);
      if (ch > 32) break;
      pos++;
    }
    if (pos >= len) return null;
    const start = pos;
    while (pos < len && text.charCodeAt(pos) > 32) pos++;
    return text.slice(start, pos);
  }

  function skipToEnd() {
    let tok;
    while ((tok = nextToken()) !== null) {
      if (tok === '$end') return;
    }
  }

  function pushTransition(sigList, t, rawVal) {
    for (let i = 0; i < sigList.length; i++) {
      const sig = sigList[i];
      const norm = normalizeVcdBits(rawVal, sig.width);
      const trans = sig.transitions;
      if (trans.length > 0 && trans[trans.length - 1][0] === t) {
        trans[trans.length - 1][1] = norm;
      } else if (trans.length === 0 || trans[trans.length - 1][1] !== norm) {
        trans.push([t, norm]);
      }
    }
  }

  let tok;
  while ((tok = nextToken()) !== null) {
    if (tok === '$timescale') {
      const parts = [];
      while ((tok = nextToken()) !== null && tok !== '$end') {
        parts.push(tok);
      }
      if (parts.length > 0) timescale = parts.join('');
    } else if (tok === '$scope') {
      const scopeType = nextToken();
      if (scopeType && scopeType !== '$end') {
        const scopeName = nextToken();
        if (scopeName && scopeName !== '$end') {
          scopeStack.push(scopeName);
          scopeSet.add(scopeStack.join('.'));
          skipToEnd();
        }
      }
    } else if (tok === '$upscope') {
      scopeStack.pop();
      skipToEnd();
    } else if (tok === '$var') {
      const varType = nextToken();
      if (!varType || varType === '$end') continue;
      const widthTok = nextToken();
      if (!widthTok || widthTok === '$end') continue;
      const id = nextToken();
      if (!id || id === '$end') continue;

      const nameTokens = [];
      let nt;
      while ((nt = nextToken()) !== null && nt !== '$end') {
        nameTokens.push(nt);
      }

      const width = Math.max(1, parseInt(widthTok, 10) || 1);
      let msb = width > 1 ? width - 1 : 0;
      let lsb = 0;
      let name = '';

      if (nameTokens.length >= 2) {
        const last = nameTokens[nameTokens.length - 1];
        const rangeMatch = last.match(/^\[(-?\d+)\s*:\s*(-?\d+)\]$/);
        if (rangeMatch) {
          msb = parseInt(rangeMatch[1], 10);
          lsb = parseInt(rangeMatch[2], 10);
          name = nameTokens.slice(0, -1).join('');
        } else {
          name = nameTokens.join('');
        }
      } else {
        name = nameTokens[0] || `sig_${signals.length}`;
        const inlineRange = name.match(/^(.*?)\[(-?\d+)\s*:\s*(-?\d+)\]$/);
        if (inlineRange && inlineRange[1]) {
          name = inlineRange[1];
          msb = parseInt(inlineRange[2], 10);
          lsb = parseInt(inlineRange[3], 10);
        }
      }

      const scope = scopeStack.join('.');
      if (scope) scopeSet.add(scope);
      const fullName = scope ? `${scope}.${name}` : name;

      const sigObj = {
        id,
        name,
        fullName,
        scope,
        width,
        msb,
        lsb,
        transitions: []
      };
      signals.push(sigObj);

      let list = idToSignals.get(id);
      if (!list) {
        list = [];
        idToSignals.set(id, list);
      }
      list.push(sigObj);
    } else if (
      tok === '$date' ||
      tok === '$version' ||
      tok === '$comment' ||
      tok === '$enddefinitions'
    ) {
      skipToEnd();
    } else if (
      tok === '$dumpvars' ||
      tok === '$dumpall' ||
      tok === '$dumpoff' ||
      tok === '$dumpon' ||
      tok === '$end'
    ) {
      // Value changes follow directly until $end
      continue;
    } else if (tok.charCodeAt(0) === 35 /* '#' */) {
      const t = Number(tok.slice(1));
      if (Number.isFinite(t) && t >= 0) {
        currentTime = t;
        if (t > endTime) endTime = t;
      }
    } else {
      const c0 = tok[0];
      if (c0 === 'b' || c0 === 'B') {
        const val = tok.slice(1);
        const id = nextToken();
        if (id) {
          const list = idToSignals.get(id);
          if (list) pushTransition(list, currentTime, val);
        }
      } else if (c0 === 'r' || c0 === 'R') {
        const val = tok.slice(1);
        const id = nextToken();
        if (id) {
          const list = idToSignals.get(id);
          if (list) {
            const num = Math.round(Number(val) || 0);
            const bin = (num >= 0 ? BigInt(num) : BigInt.asUintN(64, BigInt(num))).toString(2);
            pushTransition(list, currentTime, bin);
          }
        }
      } else if (c0 === '0' || c0 === '1' || c0 === 'x' || c0 === 'X' || c0 === 'z' || c0 === 'Z') {
        const id = tok.slice(1);
        const list = idToSignals.get(id);
        if (list) pushTransition(list, currentTime, c0.toLowerCase());
      }
    }
  }

  return {
    timescale,
    timescalePs: timescaleToPs(timescale),
    endTime,
    scopes: Array.from(scopeSet).sort(),
    signals
  };
}

/**
 * Serialize a simulation result or parsed waveform object into a valid IEEE-1364 .vcd string.
 */
export function serializeVcd(simResult) {
  const wf = (simResult && simResult.waveform && Array.isArray(simResult.waveform.signals))
    ? simResult.waveform
    : (simResult || { timescale: '1ns', endTime: 0, signals: [] });

  const timescale = wf.timescale || '1ns';
  const signals = Array.isArray(wf.signals) ? wf.signals : [];

  const lines = [
    '$date',
    `  ${new Date().toISOString()}`,
    '$end',
    '$version',
    '  WEBverilog.FPGA IEEE-1364 Behavioral Simulator',
    '$end',
    `$timescale ${timescale} $end`
  ];

  // Build hierarchical scope tree for authentic Vivado xsim scope browsing
  const rootNode = { name: '', children: new Map(), vars: [] };
  const assignedIds = new Map();
  let nextIdIdx = 0;

  function allocateId(preferred) {
    if (preferred && typeof preferred === 'string' && !assignedIds.has(preferred) && /^[\x21-\x7e]+$/.test(preferred)) {
      assignedIds.set(preferred, true);
      return preferred;
    }
    let id;
    do {
      id = indexToVcdId(nextIdIdx++);
    } while (assignedIds.has(id));
    assignedIds.set(id, true);
    return id;
  }

  const eventsByTime = new Map();
  let maxTime = Number(wf.endTime) || 0;

  for (let i = 0; i < signals.length; i++) {
    const sig = signals[i];
    const width = Math.max(1, Number(sig.width) || 1);
    const id = allocateId(sig.id);
    const scopeStr = typeof sig.scope === 'string' && sig.scope.length > 0
      ? sig.scope
      : (sig.fullName && sig.fullName.includes('.') ? sig.fullName.slice(0, sig.fullName.lastIndexOf('.')) : 'top');
    const baseName = (sig.name || (sig.fullName ? sig.fullName.split('.').pop() : `sig_${i}`)).replace(/\s+/g, '');
    const scopeParts = scopeStr.split('.').filter(Boolean);

    let cur = rootNode;
    for (const part of scopeParts) {
      let child = cur.children.get(part);
      if (!child) {
        child = { name: part, children: new Map(), vars: [] };
        cur.children.set(part, child);
      }
      cur = child;
    }

    const msb = Number.isInteger(sig.msb) ? sig.msb : (width > 1 ? width - 1 : 0);
    const lsb = Number.isInteger(sig.lsb) ? sig.lsb : 0;
    const varDeclName = width > 1 && !baseName.includes('[')
      ? `${baseName} [${msb}:${lsb}]`
      : baseName;

    cur.vars.push({ id, width, varDeclName, kind: sig.kind === 'reg' ? 'reg' : 'wire' });

    const trans = Array.isArray(sig.transitions) ? sig.transitions : [];
    for (let j = 0; j < trans.length; j++) {
      const t = Number(trans[j][0]) || 0;
      const val = normalizeVcdBits(trans[j][1], width);
      if (t > maxTime) maxTime = t;
      let bucket = eventsByTime.get(t);
      if (!bucket) {
        bucket = [];
        eventsByTime.set(t, bucket);
      }
      bucket.push({ id, width, val });
    }
  }

  function emitScope(node) {
    if (node.name) {
      lines.push(`$scope module ${node.name} $end`);
    }
    for (const v of node.vars) {
      lines.push(`$var ${v.kind} ${v.width} ${v.id} ${v.varDeclName} $end`);
    }
    for (const child of node.children.values()) {
      emitScope(child);
    }
    if (node.name) {
      lines.push('$upscope $end');
    }
  }

  emitScope(rootNode);
  lines.push('$enddefinitions $end');

  const sortedTimes = Array.from(eventsByTime.keys()).sort((a, b) => a - b);

  function formatVcdValue(ev) {
    if (ev.width === 1) {
      return `${ev.val[0] || 'x'}${ev.id}`;
    }
    // Compact leading identical bits if valid per IEEE-1364 or keep full width for clarity
    return `b${ev.val} ${ev.id}`;
  }

  for (let i = 0; i < sortedTimes.length; i++) {
    const t = sortedTimes[i];
    const evs = eventsByTime.get(t);
    if (t === 0 && i === 0) {
      lines.push('#0');
      lines.push('$dumpvars');
      for (const ev of evs) lines.push(formatVcdValue(ev));
      lines.push('$end');
    } else {
      lines.push(`#${t}`);
      for (const ev of evs) lines.push(formatVcdValue(ev));
    }
  }

  if (maxTime > 0 && (sortedTimes.length === 0 || maxTime > sortedTimes[sortedTimes.length - 1])) {
    lines.push(`#${maxTime}`);
  }

  return lines.join('\n') + '\n';
}

// ============================================================================
// 3. 4-STATE BIT-VECTOR RUNTIME (BigInt value + unknown mask)
// ============================================================================
// Per-bit encoding:
//   x=0, v=0 => '0'
//   x=0, v=1 => '1'
//   x=1, v=0 => 'x'
//   x=1, v=1 => 'z'

function bvMake(v, x, w, signed = false) {
  const width = Math.max(1, w | 0);
  const m = bitMask(width);
  return { v: v & m, x: x & m, w: width, signed: Boolean(signed) };
}

function bvZero(w = 1, signed = false) {
  return { v: 0n, x: 0n, w: Math.max(1, w | 0), signed: Boolean(signed) };
}

function bvOne(w = 1, signed = false) {
  return { v: 1n & bitMask(w), x: 0n, w: Math.max(1, w | 0), signed: Boolean(signed) };
}

function bvAllX(w = 1, signed = false) {
  const width = Math.max(1, w | 0);
  return { v: 0n, x: bitMask(width), w: width, signed: Boolean(signed) };
}

function bvAllZ(w = 1, signed = false) {
  const width = Math.max(1, w | 0);
  const m = bitMask(width);
  return { v: m, x: m, w: width, signed: Boolean(signed) };
}

function bvFromInt(num, w = 32, signed = true) {
  const width = Math.max(1, w | 0);
  const m = bitMask(width);
  const bi = typeof num === 'bigint' ? num : BigInt(Math.trunc(num || 0));
  return { v: bi & m, x: 0n, w: width, signed: Boolean(signed) };
}

/**
 * Resize a BitVec to target width `newW` using `useSigned` (defaults to bv.signed).
 * Follows IEEE-1364 rules: sign-extend if signed; otherwise zero-extend (or x/z extend for unsized literals).
 */
function bvResize(bv, newW, useSigned = bv.signed) {
  const w = Math.max(1, newW | 0);
  const m = bitMask(w);
  if (bv.w === w) {
    return { v: bv.v & m, x: bv.x & m, w, signed: Boolean(useSigned) };
  }
  if (w < bv.w) {
    return { v: bv.v & m, x: bv.x & m, w, signed: Boolean(useSigned) };
  }
  // Extending to wider width
  if (useSigned) {
    const msbPos = BigInt(bv.w - 1);
    const msbV = (bv.v >> msbPos) & 1n;
    const msbX = (bv.x >> msbPos) & 1n;
    const extMask = m ^ bitMask(bv.w);
    const v = bv.v | (msbV ? extMask : 0n);
    const x = bv.x | (msbX ? extMask : 0n);
    return { v: v & m, x: x & m, w, signed: true };
  }
  return { v: bv.v & m, x: bv.x & m, w, signed: false };
}

function bvToSignedBigInt(bv) {
  if (bv.x !== 0n) return null;
  const m = bitMask(bv.w);
  const val = bv.v & m;
  const signBit = 1n << BigInt(bv.w - 1);
  return (val & signBit) !== 0n ? val - (1n << BigInt(bv.w)) : val;
}

function bvToUnsignedBigInt(bv) {
  if (bv.x !== 0n) return null;
  return bv.v & bitMask(bv.w);
}

function bvToNumber(bv) {
  if (bv.x !== 0n) return NaN;
  return Number(bv.signed ? bvToSignedBigInt(bv) : bvToUnsignedBigInt(bv));
}

/**
 * Convert BitVec to MSB-first '0'/'1'/'x'/'z' string of exact length bv.w.
 */
function bvToBitString(bv) {
  const w = bv.w;
  if (bv.x === 0n) {
    return (bv.v & bitMask(w)).toString(2).padStart(w, '0');
  }
  let out = '';
  for (let i = w - 1; i >= 0; i--) {
    const shift = BigInt(i);
    const xBit = (bv.x >> shift) & 1n;
    const vBit = (bv.v >> shift) & 1n;
    if (xBit === 0n) out += vBit === 1n ? '1' : '0';
    else out += vBit === 1n ? 'z' : 'x';
  }
  return out;
}

/**
 * Truthiness per IEEE-1364:
 *  - 'true'  if at least one known '1' bit exists: (~x & v) != 0
 *  - 'false' if all bits are known '0': x == 0 && v == 0
 *  - 'x'     otherwise (no known '1', at least one 'x'/'z')
 */
function bvTruth(bv) {
  const m = bitMask(bv.w);
  const v = bv.v & m;
  const x = bv.x & m;
  if (((~x) & v) !== 0n) return 1;
  if (x === 0n && v === 0n) return 0;
  return -1; // unknown
}

function bvBitNot(a) {
  const m = bitMask(a.w);
  const x = a.x & m;
  const v = (~a.v) & (~x) & m;
  return { v, x, w: a.w, signed: a.signed };
}

function bvBitAnd(a, b, w, signed = false) {
  const m = bitMask(w);
  const a0 = (~a.x) & (~a.v) & m;
  const b0 = (~b.x) & (~b.v) & m;
  const a1 = (~a.x) & a.v & m;
  const b1 = (~b.x) & b.v & m;
  const out1 = a1 & b1;
  const out0 = a0 | b0;
  const outX = (~(out1 | out0)) & m;
  return { v: out1 & m, x: outX, w, signed };
}

function bvBitOr(a, b, w, signed = false) {
  const m = bitMask(w);
  const a0 = (~a.x) & (~a.v) & m;
  const b0 = (~b.x) & (~b.v) & m;
  const a1 = (~a.x) & a.v & m;
  const b1 = (~b.x) & b.v & m;
  const out1 = a1 | b1;
  const out0 = a0 & b0;
  const outX = (~(out1 | out0)) & m;
  return { v: out1 & m, x: outX, w, signed };
}

function bvBitXor(a, b, w, signed = false) {
  const m = bitMask(w);
  const outX = (a.x | b.x) & m;
  const outV = (a.v ^ b.v) & (~outX) & m;
  return { v: outV, x: outX, w, signed };
}

function bvBitXnor(a, b, w, signed = false) {
  const m = bitMask(w);
  const outX = (a.x | b.x) & m;
  const outV = (~(a.v ^ b.v)) & (~outX) & m;
  return { v: outV, x: outX, w, signed };
}

function bvReduce(op, a) {
  const m = bitMask(a.w);
  const v = a.v & m;
  const x = a.x & m;
  let res; // 0, 1, or -1 (x)
  if (op === '&' || op === '~&') {
    if (((~x) & (~v) & m) !== 0n) res = 0;
    else if (x !== 0n) res = -1;
    else res = 1;
    if (op === '~&' && res !== -1) res = 1 - res;
  } else if (op === '|' || op === '~|') {
    if (((~x) & v & m) !== 0n) res = 1;
    else if (x !== 0n) res = -1;
    else res = 0;
    if (op === '~|' && res !== -1) res = 1 - res;
  } else {
    // ^, ~^, ^~
    if (x !== 0n) {
      res = -1;
    } else {
      let parity = 0;
      let tmp = v;
      while (tmp !== 0n) {
        parity ^= Number(tmp & 1n);
        tmp >>= 1n;
      }
      res = (op === '^') ? parity : (1 - parity);
    }
  }
  if (res === -1) return bvAllX(1, false);
  return res === 1 ? bvOne(1, false) : bvZero(1, false);
}

/**
 * Parse a Verilog numeric literal token into a BitVec.
 * Supports: 16'h2000, 7'b100_0000, 4'sd5, 4'b10??, 'hFF, '0, '1, 'x, 'z, 123_456
 */
function parseVerilogNumber(rawToken) {
  const cleaned = rawToken.replace(/_/g, '');
  const tickIdx = cleaned.indexOf("'");
  if (tickIdx === -1) {
    // Unsized decimal integer (32-bit signed)
    const val = BigInt(cleaned);
    return bvMake(val, 0n, 32, true);
  }

  const sizeStr = cleaned.slice(0, tickIdx).trim();
  let rest = cleaned.slice(tickIdx + 1).trim();

  // SV fill literals: '0, '1, 'x, 'z
  if (sizeStr === '' && rest.length === 1 && '01xXzZ?'.includes(rest)) {
    const ch = rest.toLowerCase();
    if (ch === '0') return bvZero(32, false);
    if (ch === '1') return bvMake(bitMask(32), 0n, 32, false);
    if (ch === 'z' || ch === '?') return bvAllZ(32, false);
    return bvAllX(32, false);
  }

  let signed = false;
  if (rest[0] === 's' || rest[0] === 'S') {
    signed = true;
    rest = rest.slice(1);
  }
  const baseChar = (rest[0] || 'd').toLowerCase();
  const digits = rest.slice(1).toLowerCase();
  const explicitWidth = sizeStr ? Math.max(1, parseInt(sizeStr, 10)) : null;
  const width = explicitWidth || 32;
  const m = bitMask(width);

  if (baseChar === 'd') {
    if (digits === 'x') return bvAllX(width, signed);
    if (digits === 'z' || digits === '?') return bvAllZ(width, signed);
    const val = BigInt(digits || '0');
    return bvMake(val, 0n, width, signed);
  }

  const bitsPerDigit = baseChar === 'b' ? 1 : baseChar === 'o' ? 3 : 4;
  let v = 0n;
  let x = 0n;
  let leadChar = '0';

  for (let i = 0; i < digits.length; i++) {
    const ch = digits[i];
    if (i === 0) leadChar = ch;
    v <<= BigInt(bitsPerDigit);
    x <<= BigInt(bitsPerDigit);
    const dMask = bitMask(bitsPerDigit);

    if (ch === 'x') {
      x |= dMask;
    } else if (ch === 'z' || ch === '?') {
      x |= dMask;
      v |= dMask;
    } else {
      const n = parseInt(ch, baseChar === 'b' ? 2 : baseChar === 'o' ? 8 : 16);
      if (Number.isNaN(n)) {
        x |= dMask;
      } else {
        v |= BigInt(n);
      }
    }
  }

  // IEEE-1364 MSB x/z extension when explicit width > specified bits
  const specifiedBits = digits.length * bitsPerDigit;
  if (width > specifiedBits && (leadChar === 'x' || leadChar === 'z' || leadChar === '?')) {
    const extMask = m ^ bitMask(specifiedBits);
    x |= extMask;
    if (leadChar === 'z' || leadChar === '?') v |= extMask;
  }

  return bvMake(v, x, width, signed);
}

function parseVerilogStringToBv(strVal) {
  const bytes = strVal.length;
  const width = Math.max(8, bytes * 8);
  let v = 0n;
  for (let i = 0; i < bytes; i++) {
    v = (v << 8n) | BigInt(strVal.charCodeAt(i) & 0xff);
  }
  return bvMake(v, 0n, width, false);
}

function bvToAsciiString(bv) {
  const nBytes = Math.ceil(bv.w / 8);
  let out = '';
  let started = false;
  for (let i = nBytes - 1; i >= 0; i--) {
    const byteVal = Number((bv.v >> BigInt(i * 8)) & 0xffn);
    const byteX = Number((bv.x >> BigInt(i * 8)) & 0xffn);
    if (byteVal === 0 && byteX === 0 && !started) continue;
    started = true;
    out += byteX !== 0 ? '?' : String.fromCharCode(byteVal);
  }
  return out;
}

// ============================================================================
// 4. DIAGNOSTICS & PREPROCESSOR
// ============================================================================

class VerilogSyntaxError extends Error {
  constructor(message, file = '', line = 1, code = 'VRFC 10-2063') {
    super(message);
    this.name = 'VerilogSyntaxError';
    this.file = file;
    this.line = line;
    this.code = code;
  }
}

function normalizeFiles(files = []) {
  const list = [];
  if (Array.isArray(files)) {
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!f || typeof f !== 'object') continue;
      const p = String(f.path || f.name || f.filename || `source_${i}.v`).replace(/\\/g, '/');
      const ext = p.slice(p.lastIndexOf('.')).toLowerCase();
      let type = typeof f.type === 'string' ? f.type.toLowerCase() : '';
      if (!type) {
        if (ext === '.xdc') type = 'xdc';
        else if (ext === '.vh' || ext === '.svh') type = 'header';
        else if (/(^|\/)(sim|tb|testbench)\/|(^|[/_.-])(tb|testbench)([/_.-]|$)/i.test(p)) type = 'sim';
        else type = 'verilog';
      }
      list.push({ path: p, type, content: stripBom(String(f.content ?? f.code ?? f.text ?? '')) });
    }
  } else if (files && typeof files === 'object') {
    for (const [k, v] of Object.entries(files)) {
      const content = typeof v === 'string' ? v : (v?.content ?? v?.code ?? '');
      const p = String(k).replace(/\\/g, '/');
      const ext = p.slice(p.lastIndexOf('.')).toLowerCase();
      const type = ext === '.xdc' ? 'xdc' : (ext === '.vh' || ext === '.svh') ? 'header' : 'verilog';
      list.push({ path: p, type, content: stripBom(String(content)) });
    }
  }
  return list;
}

function stripCommentsPreserveLines(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === '"') {
      out += ch;
      i++;
      while (i < n) {
        const c = src[i];
        out += c;
        i++;
        if (c === '\\' && i < n) {
          out += src[i];
          i++;
        } else if (c === '"') {
          break;
        }
      }
    } else if (ch === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
    } else if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function preprocessVerilogFiles(hdlFiles) {
  const fileByPath = new Map();
  const fileByBase = new Map();
  for (const f of hdlFiles) {
    fileByPath.set(f.path, f);
    const base = f.path.split('/').pop();
    if (!fileByBase.has(base)) fileByBase.set(base, f);
  }

  const macros = new Map(); // name -> { params: string[] | null, body: string }
  let detectedUnitStr = null;
  let detectedUnitPs = 1000;
  let detectedPrecPs = 1;

  function expandMacrosInLine(line, depth = 0) {
    if (depth > 16 || !line.includes('`')) return line;
    let out = '';
    let i = 0;
    let inStr = false;
    while (i < line.length) {
      const ch = line[i];
      if (ch === '"') {
        inStr = !inStr;
        out += ch;
        i++;
        continue;
      }
      if (inStr) {
        if (ch === '\\' && i + 1 < line.length) {
          out += ch + line[i + 1];
          i += 2;
          continue;
        }
        out += ch;
        i++;
        continue;
      }
      if (ch === '`') {
        const m = line.slice(i + 1).match(/^([A-Za-z_][A-Za-z0-9_$]*)/);
        if (m) {
          const name = m[1];
          const macro = macros.get(name);
          if (macro) {
            i += 1 + name.length;
            if (macro.params) {
              while (i < line.length && (line[i] === ' ' || line[i] === '\t')) i++;
              if (line[i] === '(') {
                i++;
                const args = [];
                let arg = '';
                let paren = 1;
                while (i < line.length && paren > 0) {
                  const c = line[i++];
                  if (c === '(') { paren++; arg += c; }
                  else if (c === ')') {
                    paren--;
                    if (paren === 0) args.push(arg.trim());
                    else arg += c;
                  } else if (c === ',' && paren === 1) {
                    args.push(arg.trim());
                    arg = '';
                  } else {
                    arg += c;
                  }
                }
                let body = macro.body;
                for (let pi = 0; pi < macro.params.length; pi++) {
                  const pName = macro.params[pi];
                  const val = args[pi] ?? '';
                  body = body.replace(new RegExp(`\\b${pName}\\b`, 'g'), val);
                }
                out += expandMacrosInLine(body, depth + 1);
                continue;
              }
            }
            out += expandMacrosInLine(macro.body, depth + 1);
            continue;
          }
        }
      }
      out += ch;
      i++;
    }
    return out;
  }

  function processSource(src, filePath, includeDepth = 0) {
    if (includeDepth > 16) return '';
    const noComments = stripCommentsPreserveLines(src);
    const rawLines = noComments.split(/\r?\n/);
    const outLines = [];
    const condStack = []; // { parentActive, thisBranchActive, anyBranchTaken }

    const isActive = () => condStack.length === 0 || condStack[condStack.length - 1].thisBranchActive;

    for (let idx = 0; idx < rawLines.length; idx++) {
      let line = rawLines[idx];
      // Join backslash continuations for directives
      const trimmed = line.trim();

      if (trimmed.startsWith('`')) {
        const dirMatch = trimmed.match(/^`([A-Za-z_][A-Za-z0-9_]*)\b([\s\S]*)$/);
        if (dirMatch) {
          const dir = dirMatch[1];
          let rest = dirMatch[2].trim();

          if (dir === 'ifdef' || dir === 'ifndef') {
            const sym = rest.split(/\s+/)[0];
            const defined = macros.has(sym);
            const cond = dir === 'ifdef' ? defined : !defined;
            const parentAct = isActive();
            condStack.push({
              parentActive: parentAct,
              thisBranchActive: parentAct && cond,
              anyBranchTaken: cond
            });
            outLines.push('');
            continue;
          }
          if (dir === 'elsif') {
            const top = condStack[condStack.length - 1];
            if (top) {
              const sym = rest.split(/\s+/)[0];
              const cond = !top.anyBranchTaken && macros.has(sym);
              top.thisBranchActive = top.parentActive && cond;
              if (cond) top.anyBranchTaken = true;
            }
            outLines.push('');
            continue;
          }
          if (dir === 'else') {
            const top = condStack[condStack.length - 1];
            if (top) {
              top.thisBranchActive = top.parentActive && !top.anyBranchTaken;
              top.anyBranchTaken = true;
            }
            outLines.push('');
            continue;
          }
          if (dir === 'endif') {
            condStack.pop();
            outLines.push('');
            continue;
          }

          if (!isActive()) {
            outLines.push('');
            continue;
          }

          if (dir === 'timescale') {
            const tsMatch = rest.match(/([0-9]+\s*(?:fs|ps|ns|us|ms|s))\s*\/\s*([0-9]+\s*(?:fs|ps|ns|us|ms|s))/i);
            if (tsMatch) {
              detectedUnitStr = tsMatch[1].replace(/\s+/g, '');
              detectedUnitPs = timescaleToPs(detectedUnitStr);
              detectedPrecPs = timescaleToPs(tsMatch[2].replace(/\s+/g, ''));
            }
            outLines.push('');
            continue;
          }
          if (dir === 'define') {
            let fullRest = rest;
            let extraLines = 0;
            while (fullRest.endsWith('\\') && idx + 1 < rawLines.length) {
              fullRest = fullRest.slice(0, -1) + ' ' + rawLines[++idx].trim();
              extraLines++;
            }
            const fnMatch = fullRest.match(/^([A-Za-z_][A-Za-z0-9_$]*)\(([^)]*)\)\s*([\s\S]*)$/);
            if (fnMatch) {
              macros.set(fnMatch[1], {
                params: fnMatch[2].split(',').map((s) => s.trim()).filter(Boolean),
                body: fnMatch[3] || ''
              });
            } else {
              const objMatch = fullRest.match(/^([A-Za-z_][A-Za-z0-9_$]*)(?:\s+([\s\S]*))?$/);
              if (objMatch) {
                macros.set(objMatch[1], { params: null, body: (objMatch[2] || '').trim() });
              }
            }
            outLines.push('');
            for (let e = 0; e < extraLines; e++) outLines.push('');
            continue;
          }
          if (dir === 'undef') {
            const sym = rest.split(/\s+/)[0];
            macros.delete(sym);
            outLines.push('');
            continue;
          }
          if (dir === 'include') {
            const incMatch = rest.match(/^["<]([^">]+)[">]/);
            if (incMatch) {
              const incName = incMatch[1].replace(/\\/g, '/');
              const incFile = fileByPath.get(incName) || fileByBase.get(incName.split('/').pop());
              if (incFile) {
                outLines.push(processSource(incFile.content, incFile.path, includeDepth + 1));
                continue;
              }
            }
            outLines.push('');
            continue;
          }
          if (
            dir === 'default_nettype' ||
            dir === 'celldefine' ||
            dir === 'endcelldefine' ||
            dir === 'resetall' ||
            dir === 'pragma' ||
            dir === 'line'
          ) {
            outLines.push('');
            continue;
          }
        }
      }

      if (!isActive()) {
        outLines.push('');
      } else {
        outLines.push(expandMacrosInLine(line));
      }
    }
    return outLines.join('\n');
  }

  const processed = [];
  for (const f of hdlFiles) {
    if (f.type === 'header') continue;
    processed.push({
      path: f.path,
      type: f.type,
      content: processSource(f.content, f.path, 0)
    });
  }

  return {
    files: processed,
    timescaleUnitStr: detectedUnitStr || '1ns',
    timescaleUnitPs: detectedUnitPs,
    timescalePrecPs: detectedPrecPs
  };
}

// ============================================================================
// 5. VERILOG LEXER
// ============================================================================

const KEYWORDS = new Set([
  'module', 'endmodule', 'macromodule',
  'input', 'output', 'inout', 'wire', 'reg', 'logic', 'bit', 'tri', 'supply0', 'supply1',
  'signed', 'unsigned', 'integer', 'int', 'real', 'realtime', 'time', 'genvar',
  'parameter', 'localparam', 'defparam',
  'assign', 'initial', 'always', 'always_comb', 'always_ff', 'always_latch',
  'begin', 'end', 'if', 'else', 'case', 'casez', 'casex', 'default', 'endcase',
  'for', 'while', 'repeat', 'forever', 'wait', 'disable',
  'posedge', 'negedge', 'or', 'edge',
  'function', 'endfunction', 'task', 'endtask', 'automatic', 'static', 'return',
  'generate', 'endgenerate',
  'and', 'nand', 'nor', 'xor', 'xnor', 'not', 'buf', 'bufif0', 'bufif1', 'notif0', 'notif1'
]);

const THREE_CHAR_OPS = new Set(['<<<', '>>>', '===', '!==', '==?', '!=?']);
const TWO_CHAR_OPS = new Set([
  '<=', '>=', '==', '!=', '<<', '>>', '&&', '||',
  '~&', '~|', '~^', '^~', '+:', '-:', '**', '->', '+=', '-=', '++', '--'
]);

function tokenizeVerilog(source, filePath = '') {
  const tokens = [];
  const n = source.length;
  let i = 0;
  let line = 1;

  while (i < n) {
    const ch = source[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f') {
      i++;
      continue;
    }
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    // Verilog attributes (* ... *) -> skip (do NOT confuse with `always @(*)`)
    if (
      ch === '(' &&
      source[i + 1] === '*' &&
      source[i + 2] !== ')' &&
      !(tokens.length > 0 && tokens[tokens.length - 1].type === 'OP' && tokens[tokens.length - 1].value === '@')
    ) {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === ')')) {
        if (source[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }

    // String literal
    if (ch === '"') {
      const startLine = line;
      i++;
      let val = '';
      while (i < n && source[i] !== '"') {
        if (source[i] === '\\' && i + 1 < n) {
          const esc = source[++i];
          if (esc === 'n') val += '\n';
          else if (esc === 'r') val += '\r';
          else if (esc === 't') val += '\t';
          else if (esc === '\\') val += '\\';
          else if (esc === '"') val += '"';
          else val += esc;
          i++;
        } else {
          if (source[i] === '\n') line++;
          val += source[i++];
        }
      }
      if (i >= n) throw new VerilogSyntaxError('Unterminated string literal', filePath, startLine);
      i++; // closing "
      tokens.push({ type: 'STRING', value: val, line: startLine, file: filePath });
      continue;
    }

    // Escaped identifier \foo<ws>
    if (ch === '\\') {
      const startLine = line;
      i++;
      let id = '';
      while (i < n && source.charCodeAt(i) > 32) {
        id += source[i++];
      }
      tokens.push({ type: 'IDENT', value: id, line: startLine, file: filePath });
      continue;
    }

    // System identifier $display, $finish, etc.
    if (ch === '$') {
      const startLine = line;
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_$]/.test(source[j])) j++;
      const name = source.slice(i, j);
      tokens.push({ type: 'SYSID', value: name, line: startLine, file: filePath });
      i = j;
      continue;
    }

    // Numbers: sized/unsized based literals or decimal/real numbers
    if ((ch >= '0' && ch <= '9') || (ch === "'" && i + 1 < n && /[sSbBoOdDhH01xXzZ?]/.test(source[i + 1]))) {
      const startLine = line;
      let j = i;
      if (ch !== "'") {
        while (j < n && /[0-9_]/.test(source[j])) j++;
        // Check for real number (digits.digits or digits[eE][+-]digits)
        if (source[j] === '.' && source[j + 1] >= '0' && source[j + 1] <= '9') {
          j++;
          while (j < n && /[0-9_]/.test(source[j])) j++;
          if (source[j] === 'e' || source[j] === 'E') {
            j++;
            if (source[j] === '+' || source[j] === '-') j++;
            while (j < n && /[0-9_]/.test(source[j])) j++;
          }
          tokens.push({ type: 'REAL', value: source.slice(i, j).replace(/_/g, ''), line: startLine, file: filePath });
          i = j;
          continue;
        }
      }
      // Optional whitespace before 'base
      let k = j;
      while (k < n && (source[k] === ' ' || source[k] === '\t')) k++;
      if (source[k] === "'") {
        k++;
        if (source[k] === 's' || source[k] === 'S') k++;
        if (k < n && /[bBoOdDhH]/.test(source[k])) {
          const baseCh = source[k++].toLowerCase();
          while (k < n && (source[k] === ' ' || source[k] === '\t')) k++;
          const digitRe = baseCh === 'h' ? /[0-9a-fA-FxXzZ?_]/ :
                          baseCh === 'o' ? /[0-7xXzZ?_]/ :
                          baseCh === 'b' ? /[01xXzZ?_]/ : /[0-9xXzZ?_]/;
          while (k < n && digitRe.test(source[k])) k++;
          const rawNum = source.slice(i, k).replace(/\s+/g, '');
          tokens.push({ type: 'NUMBER', value: rawNum, line: startLine, file: filePath });
          i = k;
          continue;
        } else if (j === i && k < n && /[01xXzZ?]/.test(source[k])) {
          // SV fill literal '0, '1, 'x, 'z
          k++;
          tokens.push({ type: 'NUMBER', value: source.slice(i, k), line: startLine, file: filePath });
          i = k;
          continue;
        }
      }
      tokens.push({ type: 'NUMBER', value: source.slice(i, j), line: startLine, file: filePath });
      i = j;
      continue;
    }

    // Identifiers and keywords
    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_') {
      const startLine = line;
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_$]/.test(source[j])) j++;
      const word = source.slice(i, j);
      tokens.push({
        type: KEYWORDS.has(word) ? 'KW' : 'IDENT',
        value: word,
        line: startLine,
        file: filePath
      });
      i = j;
      continue;
    }

    // 3-char, 2-char, 1-char operators / punctuation
    const s3 = source.slice(i, i + 3);
    if (THREE_CHAR_OPS.has(s3)) {
      tokens.push({ type: 'OP', value: s3, line, file: filePath });
      i += 3;
      continue;
    }
    const s2 = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(s2)) {
      tokens.push({ type: 'OP', value: s2, line, file: filePath });
      i += 2;
      continue;
    }

    if ('+-*/%&|^~!<>=?:()[]{},;.#@'.includes(ch)) {
      tokens.push({ type: 'OP', value: ch, line, file: filePath });
      i++;
      continue;
    }

    throw new VerilogSyntaxError(`Unexpected character '${ch}'`, filePath, line);
  }

  tokens.push({ type: 'EOF', value: '', line, file: filePath });
  return tokens;
}

// ============================================================================
// 6. VERILOG RECURSIVE-DESCENT PARSER
// ============================================================================

const PORT_DIRS = new Set(['input', 'output', 'inout']);
const NET_VAR_TYPES = new Set(['wire', 'reg', 'logic', 'bit', 'tri', 'supply0', 'supply1', 'integer', 'int', 'real', 'realtime', 'time']);
const GATE_PRIMITIVES = new Set(['and', 'nand', 'or', 'nor', 'xor', 'xnor', 'not', 'buf', 'bufif0', 'bufif1', 'notif0', 'notif1']);

class VerilogParser {
  constructor(tokens, filePath = '') {
    this.tokens = tokens;
    this.pos = 0;
    this.filePath = filePath;
  }

  peek(offset = 0) {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  next() {
    const t = this.tokens[this.pos];
    if (this.pos < this.tokens.length - 1) this.pos++;
    return t;
  }

  is(type, value) {
    const t = this.peek();
    return t.type === type && (value === undefined || t.value === value);
  }

  isKw(kw) {
    const t = this.peek();
    return t.type === 'KW' && t.value === kw;
  }

  isOp(op) {
    const t = this.peek();
    return t.type === 'OP' && t.value === op;
  }

  matchOp(op) {
    if (this.isOp(op)) { this.next(); return true; }
    return false;
  }

  matchKw(kw) {
    if (this.isKw(kw)) { this.next(); return true; }
    return false;
  }

  expectOp(op) {
    const t = this.peek();
    if (t.type !== 'OP' || t.value !== op) {
      throw new VerilogSyntaxError(`Expected '${op}' but found '${t.value || t.type}'`, t.file || this.filePath, t.line);
    }
    return this.next();
  }

  expectKw(kw) {
    const t = this.peek();
    if (t.type !== 'KW' || t.value !== kw) {
      throw new VerilogSyntaxError(`Expected '${kw}' but found '${t.value || t.type}'`, t.file || this.filePath, t.line);
    }
    return this.next();
  }

  expectIdent() {
    const t = this.peek();
    if (t.type !== 'IDENT') {
      throw new VerilogSyntaxError(`Expected identifier but found '${t.value || t.type}'`, t.file || this.filePath, t.line);
    }
    return this.next();
  }

  parseFile() {
    const modules = [];
    while (!this.is('EOF')) {
      if (this.isKw('module') || this.isKw('macromodule')) {
        modules.push(this.parseModule());
      } else {
        const t = this.peek();
        throw new VerilogSyntaxError(`Unexpected token '${t.value}' at top level (expected 'module')`, t.file || this.filePath, t.line);
      }
    }
    return modules;
  }

  parseRange() {
    if (!this.matchOp('[')) return null;
    const msb = this.parseExpr();
    this.expectOp(':');
    const lsb = this.parseExpr();
    this.expectOp(']');
    return { msb, lsb };
  }

  parseModule() {
    const startTok = this.next(); // module / macromodule
    if (this.isKw('automatic') || this.isKw('static')) this.next();
    const nameTok = this.expectIdent();
    const params = [];
    const ports = [];
    const items = [];

    // Optional #( parameter ... )
    if (this.matchOp('#')) {
      this.expectOp('(');
      while (!this.isOp(')') && !this.is('EOF')) {
        this.matchKw('parameter');
        this.matchKw('localparam');
        let isSigned = false;
        let dataType = null;
        if (this.isKw('integer') || this.isKw('int') || this.isKw('real') || this.isKw('logic') || this.isKw('bit')) {
          dataType = this.next().value;
          if (dataType === 'integer' || dataType === 'int') isSigned = true;
        }
        if (this.matchKw('signed')) isSigned = true;
        else this.matchKw('unsigned');
        const range = this.parseRange();
        do {
          const pName = this.expectIdent().value;
          let init = null;
          if (this.matchOp('=')) init = this.parseExpr();
          params.push({ name: pName, range, signed: isSigned, dataType, init, isLocal: false });
        } while (this.matchOp(',') && !this.isKw('parameter') && !this.isKw('localparam') && !this.isOp(')'));
        this.matchOp(',');
      }
      this.expectOp(')');
    }

    // Optional ( port list ) — supports both ANSI and Verilog-1995 non-ANSI styles
    let ansiPorts = false;
    if (this.matchOp('(')) {
      let curDir = null;
      let curKind = 'wire';
      let curSigned = false;
      let curRange = null;

      while (!this.isOp(')') && !this.is('EOF')) {
        const t = this.peek();
        if (t.type === 'KW' && PORT_DIRS.has(t.value)) {
          ansiPorts = true;
          curDir = this.next().value;
          curKind = 'wire';
          curSigned = false;
          curRange = null;
          if (this.peek().type === 'KW' && NET_VAR_TYPES.has(this.peek().value)) {
            curKind = this.next().value;
          }
          if (this.matchKw('signed')) curSigned = true;
          else this.matchKw('unsigned');
          if (this.isOp('[')) curRange = this.parseRange();
          const pName = this.expectIdent().value;
          let init = null;
          if (this.matchOp('=')) init = this.parseExpr();
          ports.push({ name: pName, dir: curDir, kind: curKind, signed: curSigned, range: curRange, init, ansi: true });
        } else if (ansiPorts && curDir && t.type === 'IDENT') {
          const pName = this.next().value;
          let init = null;
          if (this.matchOp('=')) init = this.parseExpr();
          ports.push({ name: pName, dir: curDir, kind: curKind, signed: curSigned, range: curRange, init, ansi: true });
        } else if (t.type === 'IDENT') {
          const pName = this.next().value;
          ports.push({ name: pName, dir: null, kind: 'wire', signed: false, range: null, init: null, ansi: false });
        } else {
          throw new VerilogSyntaxError(`Unexpected token '${t.value}' in port list`, t.file || this.filePath, t.line);
        }
        if (!this.matchOp(',')) break;
      }
      this.expectOp(')');
    }
    this.expectOp(';');

    // Module items until endmodule
    while (!this.isKw('endmodule') && !this.is('EOF')) {
      const parsed = this.parseModuleItem();
      if (Array.isArray(parsed)) items.push(...parsed);
      else if (parsed) items.push(parsed);
    }
    this.expectKw('endmodule');

    return {
      type: 'Module',
      name: nameTok.value,
      file: this.filePath,
      line: startTok.line,
      params,
      ports,
      items
    };
  }

  parseModuleItem() {
    const t = this.peek();

    // Empty semicolon
    if (this.matchOp(';')) return null;

    // Parameter / localparam
    if (this.isKw('parameter') || this.isKw('localparam')) {
      return this.parseParamDecl();
    }

    // Port direction declaration (non-ANSI Verilog-1995 style)
    if (t.type === 'KW' && PORT_DIRS.has(t.value)) {
      return this.parsePortDecl();
    }

    // Net / Reg / Integer / Real declarations
    if (t.type === 'KW' && NET_VAR_TYPES.has(t.value)) {
      return this.parseVarDecl();
    }

    // genvar declaration
    if (this.matchKw('genvar')) {
      const names = [];
      do { names.push(this.expectIdent().value); } while (this.matchOp(','));
      this.expectOp(';');
      return { type: 'GenvarDecl', names, line: t.line };
    }

    // Continuous assign
    if (this.isKw('assign')) {
      return this.parseAssign();
    }

    // initial block
    if (this.matchKw('initial')) {
      const body = this.parseStmt();
      return { type: 'Initial', body, line: t.line };
    }

    // always / always_comb / always_ff / always_latch
    if (this.isKw('always') || this.isKw('always_comb') || this.isKw('always_ff') || this.isKw('always_latch')) {
      const kw = this.next().value;
      const body = this.parseStmt();
      return { type: 'Always', kind: kw, body, line: t.line };
    }

    // function / task
    if (this.isKw('function')) return this.parseFunction();
    if (this.isKw('task')) return this.parseTask();

    // generate ... endgenerate
    if (this.matchKw('generate')) {
      const genItems = [];
      while (!this.isKw('endgenerate') && !this.is('EOF')) {
        const gi = this.parseModuleItem();
        if (Array.isArray(gi)) genItems.push(...gi);
        else if (gi) genItems.push(gi);
      }
      this.expectKw('endgenerate');
      return { type: 'GenerateBlock', items: genItems, line: t.line };
    }

    // generate for / generate if (also allowed without explicit generate keyword)
    if (this.isKw('for')) return this.parseGenerateFor();
    if (this.isKw('if')) return this.parseGenerateIf();

    // Gate primitives: and, or, nand, nor, xor, xnor, not, buf
    if (t.type === 'KW' && GATE_PRIMITIVES.has(t.value)) {
      return this.parseGatePrimitive();
    }

    // Module instantiation: mod_type [#(...)] inst_name (...);
    if (t.type === 'IDENT') {
      return this.parseModuleInst();
    }

    throw new VerilogSyntaxError(`Unexpected token '${t.value}' in module body`, t.file || this.filePath, t.line);
  }

  parseParamDecl() {
    const startTok = this.next();
    const isLocal = startTok.value === 'localparam';
    let signed = false;
    let dataType = null;
    if (this.isKw('integer') || this.isKw('int') || this.isKw('real') || this.isKw('logic') || this.isKw('bit')) {
      dataType = this.next().value;
      if (dataType === 'integer' || dataType === 'int') signed = true;
    }
    if (this.matchKw('signed')) signed = true;
    else this.matchKw('unsigned');
    const range = this.parseRange();
    const decls = [];
    do {
      const name = this.expectIdent().value;
      this.expectOp('=');
      const init = this.parseExpr();
      decls.push({ type: 'ParamDecl', name, range, signed, dataType, init, isLocal, line: startTok.line });
    } while (this.matchOp(','));
    this.expectOp(';');
    return decls;
  }

  parsePortDecl() {
    const dirTok = this.next();
    let kind = 'wire';
    let signed = false;
    if (this.peek().type === 'KW' && NET_VAR_TYPES.has(this.peek().value)) {
      kind = this.next().value;
    }
    if (this.matchKw('signed')) signed = true;
    else this.matchKw('unsigned');
    const range = this.parseRange();
    const decls = [];
    do {
      const name = this.expectIdent().value;
      let init = null;
      if (this.matchOp('=')) init = this.parseExpr();
      decls.push({ type: 'PortDecl', dir: dirTok.value, kind, signed, range, name, init, line: dirTok.line });
    } while (this.matchOp(','));
    this.expectOp(';');
    return decls;
  }

  parseVarDecl() {
    const typeTok = this.next();
    const rawKind = typeTok.value;
    let signed = (rawKind === 'integer' || rawKind === 'int');
    if (this.matchKw('signed')) signed = true;
    else if (this.matchKw('unsigned')) signed = false;
    const range = this.parseRange();
    const decls = [];
    do {
      const name = this.expectIdent().value;
      const arrayRange = this.parseRange(); // unpacked 1D array [0:N-1]
      let init = null;
      if (this.matchOp('=')) init = this.parseExpr();
      decls.push({
        type: 'VarDecl',
        kind: rawKind,
        signed,
        range,
        arrayRange,
        name,
        init,
        line: typeTok.line
      });
    } while (this.matchOp(','));
    this.expectOp(';');
    return decls;
  }

  parseAssign() {
    const startTok = this.expectKw('assign');
    // Optional #delay
    let delay = null;
    if (this.matchOp('#')) delay = this.parseDelayExpr();
    const assigns = [];
    do {
      const lhs = this.parseLhs();
      this.expectOp('=');
      const rhs = this.parseExpr();
      assigns.push({ type: 'Assign', lhs, rhs, delay, line: startTok.line });
    } while (this.matchOp(','));
    this.expectOp(';');
    return assigns;
  }

  parseGatePrimitive() {
    const gateTok = this.next();
    const gateType = gateTok.value;
    if (this.matchOp('#')) this.parseDelayExpr();
    if (this.peek().type === 'IDENT') this.next(); // optional instance name
    this.expectOp('(');
    const args = [];
    while (!this.isOp(')') && !this.is('EOF')) {
      args.push(this.parseExpr());
      if (!this.matchOp(',')) break;
    }
    this.expectOp(')');
    this.expectOp(';');
    return { type: 'GatePrim', gateType, args, line: gateTok.line };
  }

  parseModuleInst() {
    const modTypeTok = this.expectIdent();
    const paramOverrides = [];
    if (this.matchOp('#')) {
      this.expectOp('(');
      while (!this.isOp(')') && !this.is('EOF')) {
        if (this.matchOp('.')) {
          const pName = this.expectIdent().value;
          this.expectOp('(');
          const val = this.isOp(')') ? null : this.parseExpr();
          this.expectOp(')');
          paramOverrides.push({ name: pName, value: val });
        } else {
          paramOverrides.push({ name: null, value: this.parseExpr() });
        }
        if (!this.matchOp(',')) break;
      }
      this.expectOp(')');
    }

    const insts = [];
    do {
      const instName = this.expectIdent().value;
      const instRange = this.parseRange(); // optional instance array
      this.expectOp('(');
      const connections = [];
      while (!this.isOp(')') && !this.is('EOF')) {
        if (this.matchOp('.')) {
          const portName = this.expectIdent().value;
          this.expectOp('(');
          const expr = this.isOp(')') ? null : this.parseExpr();
          this.expectOp(')');
          connections.push({ portName, expr });
        } else {
          if (this.isOp(',')) {
            connections.push({ portName: null, expr: null });
          } else {
            connections.push({ portName: null, expr: this.parseExpr() });
          }
        }
        if (!this.matchOp(',')) break;
      }
      this.expectOp(')');
      insts.push({
        type: 'ModuleInst',
        moduleType: modTypeTok.value,
        instName,
        instRange,
        paramOverrides,
        connections,
        line: modTypeTok.line
      });
    } while (this.matchOp(','));
    this.expectOp(';');
    return insts;
  }

  parseGenerateFor() {
    const startTok = this.expectKw('for');
    this.expectOp('(');
    this.matchKw('genvar');
    const initVar = this.expectIdent().value;
    this.expectOp('=');
    const initExpr = this.parseExpr();
    this.expectOp(';');
    const cond = this.parseExpr();
    this.expectOp(';');
    const stepVar = this.expectIdent().value;
    let stepExpr;
    if (this.matchOp('++')) {
      stepExpr = { type: 'Binary', op: '+', left: { type: 'Ident', name: stepVar }, right: { type: 'Number', raw: '1' } };
    } else if (this.matchOp('--')) {
      stepExpr = { type: 'Binary', op: '-', left: { type: 'Ident', name: stepVar }, right: { type: 'Number', raw: '1' } };
    } else if (this.matchOp('+=')) {
      stepExpr = { type: 'Binary', op: '+', left: { type: 'Ident', name: stepVar }, right: this.parseExpr() };
    } else {
      this.expectOp('=');
      stepExpr = this.parseExpr();
    }
    this.expectOp(')');
    const body = this.parseGenerateBody();
    return { type: 'GenerateFor', initVar, initExpr, cond, stepVar, stepExpr, body, line: startTok.line };
  }

  parseGenerateIf() {
    const startTok = this.expectKw('if');
    this.expectOp('(');
    const cond = this.parseExpr();
    this.expectOp(')');
    const thenBody = this.parseGenerateBody();
    let elseBody = null;
    if (this.matchKw('else')) {
      elseBody = this.parseGenerateBody();
    }
    return { type: 'GenerateIf', cond, thenBody, elseBody, line: startTok.line };
  }

  parseGenerateBody() {
    if (this.matchKw('begin')) {
      let blockName = null;
      if (this.matchOp(':')) blockName = this.expectIdent().value;
      const items = [];
      while (!this.isKw('end') && !this.is('EOF')) {
        const it = this.parseModuleItem();
        if (Array.isArray(it)) items.push(...it);
        else if (it) items.push(it);
      }
      this.expectKw('end');
      return { type: 'GenerateBlock', blockName, items };
    }
    const single = this.parseModuleItem();
    return { type: 'GenerateBlock', blockName: null, items: Array.isArray(single) ? single : (single ? [single] : []) };
  }

  parseFunction() {
    const startTok = this.expectKw('function');
    if (this.isKw('automatic') || this.isKw('static')) this.next();
    let signed = false;
    if (this.isKw('integer') || this.isKw('int') || this.isKw('logic') || this.isKw('reg') || this.isKw('real')) {
      const k = this.next().value;
      if (k === 'integer' || k === 'int') signed = true;
    }
    if (this.matchKw('signed')) signed = true;
    else this.matchKw('unsigned');
    const range = this.parseRange();
    const name = this.expectIdent().value;
    const args = [];
    const locals = [];

    if (this.matchOp('(')) {
      let curDir = 'input';
      let curSigned = false;
      let curRange = null;
      while (!this.isOp(')') && !this.is('EOF')) {
        if (this.peek().type === 'KW' && PORT_DIRS.has(this.peek().value)) {
          curDir = this.next().value;
          curSigned = false;
          curRange = null;
        }
        if (this.peek().type === 'KW' && NET_VAR_TYPES.has(this.peek().value)) {
          const k = this.next().value;
          if (k === 'integer' || k === 'int') curSigned = true;
        }
        if (this.matchKw('signed')) curSigned = true;
        else this.matchKw('unsigned');
        if (this.isOp('[')) curRange = this.parseRange();
        const aName = this.expectIdent().value;
        args.push({ dir: curDir, name: aName, signed: curSigned, range: curRange });
        if (!this.matchOp(',')) break;
      }
      this.expectOp(')');
    }
    this.expectOp(';');

    const stmts = [];
    while (!this.isKw('endfunction') && !this.is('EOF')) {
      if (this.peek().type === 'KW' && PORT_DIRS.has(this.peek().value)) {
        for (const p of this.parsePortDecl()) args.push(p);
      } else if (this.peek().type === 'KW' && NET_VAR_TYPES.has(this.peek().value)) {
        locals.push(...this.parseVarDecl());
      } else if (this.isKw('parameter') || this.isKw('localparam')) {
        locals.push(...this.parseParamDecl());
      } else {
        stmts.push(this.parseStmt());
      }
    }
    this.expectKw('endfunction');
    return { type: 'FunctionDecl', name, signed, range, args, locals, body: { type: 'Block', stmts, locals: [] }, line: startTok.line };
  }

  parseTask() {
    const startTok = this.expectKw('task');
    if (this.isKw('automatic') || this.isKw('static')) this.next();
    const name = this.expectIdent().value;
    const args = [];
    const locals = [];

    if (this.matchOp('(')) {
      let curDir = 'input';
      let curSigned = false;
      let curRange = null;
      while (!this.isOp(')') && !this.is('EOF')) {
        if (this.peek().type === 'KW' && PORT_DIRS.has(this.peek().value)) {
          curDir = this.next().value;
          curSigned = false;
          curRange = null;
        }
        if (this.peek().type === 'KW' && NET_VAR_TYPES.has(this.peek().value)) {
          const k = this.next().value;
          if (k === 'integer' || k === 'int') curSigned = true;
        }
        if (this.matchKw('signed')) curSigned = true;
        else this.matchKw('unsigned');
        if (this.isOp('[')) curRange = this.parseRange();
        const aName = this.expectIdent().value;
        args.push({ dir: curDir, name: aName, signed: curSigned, range: curRange });
        if (!this.matchOp(',')) break;
      }
      this.expectOp(')');
    }
    this.expectOp(';');

    const stmts = [];
    while (!this.isKw('endtask') && !this.is('EOF')) {
      if (this.peek().type === 'KW' && PORT_DIRS.has(this.peek().value)) {
        for (const p of this.parsePortDecl()) args.push(p);
      } else if (this.peek().type === 'KW' && NET_VAR_TYPES.has(this.peek().value)) {
        locals.push(...this.parseVarDecl());
      } else if (this.isKw('parameter') || this.isKw('localparam')) {
        locals.push(...this.parseParamDecl());
      } else {
        stmts.push(this.parseStmt());
      }
    }
    this.expectKw('endtask');
    return { type: 'TaskDecl', name, args, locals, body: { type: 'Block', stmts, locals: [] }, line: startTok.line };
  }

  // ---- Statements ----

  parseDelayExpr() {
    if (this.matchOp('(')) {
      const expr = this.parseExpr();
      this.expectOp(')');
      return expr;
    }
    const t = this.peek();
    if (t.type === 'NUMBER' || t.type === 'REAL' || t.type === 'IDENT') {
      this.next();
      if (t.type === 'REAL') return { type: 'Real', value: parseFloat(t.value), line: t.line };
      if (t.type === 'NUMBER') return { type: 'Number', raw: t.value, line: t.line };
      return { type: 'Ident', name: t.value, line: t.line };
    }
    throw new VerilogSyntaxError(`Expected delay value after '#'`, t.file || this.filePath, t.line);
  }

  parseEventControl() {
    const startTok = this.expectOp('@');
    if (this.matchOp('*')) {
      return { type: 'EventControl', star: true, list: [], line: startTok.line };
    }
    if (this.matchOp('(')) {
      if (this.matchOp('*')) {
        this.expectOp(')');
        return { type: 'EventControl', star: true, list: [], line: startTok.line };
      }
      const list = [];
      while (!this.isOp(')') && !this.is('EOF')) {
        let edge = 'any';
        if (this.matchKw('posedge')) edge = 'posedge';
        else if (this.matchKw('negedge')) edge = 'negedge';
        const expr = this.parseExpr();
        list.push({ edge, expr });
        if (!this.matchKw('or') && !this.matchOp(',')) break;
      }
      this.expectOp(')');
      return { type: 'EventControl', star: false, list, line: startTok.line };
    }
    const expr = this.parsePrimary();
    return { type: 'EventControl', star: false, list: [{ edge: 'any', expr }], line: startTok.line };
  }

  parseStmt() {
    const t = this.peek();

    // Empty statement
    if (this.matchOp(';')) return { type: 'Empty', line: t.line };

    // #delay stmt
    if (this.matchOp('#')) {
      const delay = this.parseDelayExpr();
      const stmt = this.parseStmt();
      return { type: 'DelayStmt', delay, stmt, line: t.line };
    }

    // @(...) stmt
    if (this.isOp('@')) {
      const event = this.parseEventControl();
      const stmt = this.parseStmt();
      return { type: 'EventStmt', event, stmt, line: t.line };
    }

    // begin ... end
    if (this.matchKw('begin')) {
      let blockName = null;
      if (this.matchOp(':')) blockName = this.expectIdent().value;
      const locals = [];
      const stmts = [];
      while (!this.isKw('end') && !this.is('EOF')) {
        if (this.peek().type === 'KW' && NET_VAR_TYPES.has(this.peek().value)) {
          locals.push(...this.parseVarDecl());
        } else if (this.isKw('parameter') || this.isKw('localparam')) {
          locals.push(...this.parseParamDecl());
        } else {
          stmts.push(this.parseStmt());
        }
      }
      this.expectKw('end');
      return { type: 'Block', blockName, locals, stmts, line: t.line };
    }

    // if / else
    if (this.matchKw('if')) {
      this.expectOp('(');
      const cond = this.parseExpr();
      this.expectOp(')');
      const thenBranch = this.parseStmt();
      let elseBranch = null;
      if (this.matchKw('else')) {
        elseBranch = this.parseStmt();
      }
      return { type: 'If', cond, thenBranch, elseBranch, line: t.line };
    }

    // case / casez / casex
    if (this.isKw('case') || this.isKw('casez') || this.isKw('casex')) {
      const kind = this.next().value;
      this.expectOp('(');
      const expr = this.parseExpr();
      this.expectOp(')');
      const branches = [];
      let defaultBranch = null;
      while (!this.isKw('endcase') && !this.is('EOF')) {
        if (this.matchKw('default')) {
          this.matchOp(':');
          defaultBranch = this.parseStmt();
        } else {
          const items = [];
          do {
            items.push(this.parseExpr());
          } while (this.matchOp(','));
          this.expectOp(':');
          const stmt = this.parseStmt();
          branches.push({ items, stmt });
        }
      }
      this.expectKw('endcase');
      return { type: 'Case', kind, expr, branches, defaultBranch, line: t.line };
    }

    // for loop
    if (this.matchKw('for')) {
      this.expectOp('(');
      let init = null;
      if (!this.isOp(';')) {
        if (this.isKw('int') || this.isKw('integer')) this.next();
        init = this.parseInlineAssign();
      }
      this.expectOp(';');
      const cond = this.isOp(';') ? { type: 'Number', raw: "1'b1" } : this.parseExpr();
      this.expectOp(';');
      const step = this.isOp(')') ? null : this.parseInlineAssign();
      this.expectOp(')');
      const body = this.parseStmt();
      return { type: 'For', init, cond, step, body, line: t.line };
    }

    // while loop
    if (this.matchKw('while')) {
      this.expectOp('(');
      const cond = this.parseExpr();
      this.expectOp(')');
      const body = this.parseStmt();
      return { type: 'While', cond, body, line: t.line };
    }

    // repeat loop
    if (this.matchKw('repeat')) {
      this.expectOp('(');
      const count = this.parseExpr();
      this.expectOp(')');
      const body = this.parseStmt();
      return { type: 'Repeat', count, body, line: t.line };
    }

    // forever loop
    if (this.matchKw('forever')) {
      const body = this.parseStmt();
      return { type: 'Forever', body, line: t.line };
    }

    // wait(cond) stmt
    if (this.matchKw('wait')) {
      this.expectOp('(');
      const cond = this.parseExpr();
      this.expectOp(')');
      const body = this.parseStmt();
      return { type: 'Wait', cond, body, line: t.line };
    }

    // return (SV function)
    if (this.matchKw('return')) {
      const expr = this.isOp(';') ? null : this.parseExpr();
      this.expectOp(';');
      return { type: 'Return', expr, line: t.line };
    }

    // System task call ($display, $finish, $dumpvars, etc.)
    if (t.type === 'SYSID') {
      const name = this.next().value;
      const args = [];
      if (this.matchOp('(')) {
        while (!this.isOp(')') && !this.is('EOF')) {
          if (this.isOp(',')) args.push(null);
          else args.push(this.parseExpr());
          if (!this.matchOp(',')) break;
        }
        this.expectOp(')');
      }
      this.expectOp(';');
      return { type: 'SysCall', name, args, line: t.line };
    }

    // User task call or procedural assignment (blocking =, non-blocking <=, +=, -=, ++, --)
    if (t.type === 'IDENT' && (this.peek(1).type === 'OP' && (this.peek(1).value === '(' || this.peek(1).value === ';'))) {
      const name = this.next().value;
      const args = [];
      if (this.matchOp('(')) {
        while (!this.isOp(')') && !this.is('EOF')) {
          args.push(this.parseExpr());
          if (!this.matchOp(',')) break;
        }
        this.expectOp(')');
      }
      this.expectOp(';');
      return { type: 'TaskCall', name, args, line: t.line };
    }

    const assign = this.parseInlineAssign();
    this.expectOp(';');
    return assign;
  }

  parseInlineAssign() {
    const startLine = this.peek().line;
    const lhs = this.parseLhs();
    if (this.matchOp('=')) {
      let delay = null;
      if (this.matchOp('#')) delay = this.parseDelayExpr();
      const rhs = this.parseExpr();
      return { type: 'BlockingAssign', lhs, rhs, delay, line: startLine };
    }
    if (this.matchOp('<=')) {
      let delay = null;
      if (this.matchOp('#')) delay = this.parseDelayExpr();
      const rhs = this.parseExpr();
      return { type: 'NonBlockingAssign', lhs, rhs, delay, line: startLine };
    }
    if (this.matchOp('+=')) {
      const rhs = this.parseExpr();
      return { type: 'BlockingAssign', lhs, rhs: { type: 'Binary', op: '+', left: lhs, right: rhs }, delay: null, line: startLine };
    }
    if (this.matchOp('-=')) {
      const rhs = this.parseExpr();
      return { type: 'BlockingAssign', lhs, rhs: { type: 'Binary', op: '-', left: lhs, right: rhs }, delay: null, line: startLine };
    }
    if (this.matchOp('++')) {
      return { type: 'BlockingAssign', lhs, rhs: { type: 'Binary', op: '+', left: lhs, right: { type: 'Number', raw: '1' } }, delay: null, line: startLine };
    }
    if (this.matchOp('--')) {
      return { type: 'BlockingAssign', lhs, rhs: { type: 'Binary', op: '-', left: lhs, right: { type: 'Number', raw: '1' } }, delay: null, line: startLine };
    }
    const nt = this.peek();
    throw new VerilogSyntaxError(`Expected '=' or '<=' in assignment, found '${nt.value || nt.type}'`, nt.file || this.filePath, nt.line);
  }

  parseLhs() {
    if (this.matchOp('{')) {
      const parts = [];
      do {
        parts.push(this.parseLhs());
      } while (this.matchOp(','));
      this.expectOp('}');
      return { type: 'Concat', parts };
    }
    return this.parseSelectTarget();
  }

  parseSelectTarget() {
    const idTok = this.expectIdent();
    let node = { type: 'Ident', name: idTok.value, line: idTok.line };
    // Hierarchical dotted path (e.g. dut.u_core.result)
    while (this.matchOp('.')) {
      const nextId = this.expectIdent().value;
      node = { type: 'HierIdent', path: node.type === 'HierIdent' ? [...node.path, nextId] : [node.name, nextId], line: idTok.line };
    }
    // Zero, one, or two bracket selectors: mem[addr], bus[7:0], mem[addr][3:0], bus[i +: 4]
    while (this.matchOp('[')) {
      const idx1 = this.parseExpr();
      if (this.matchOp(':')) {
        const idx2 = this.parseExpr();
        this.expectOp(']');
        node = { type: 'PartSelect', target: node, msb: idx1, lsb: idx2, line: idTok.line };
      } else if (this.matchOp('+:')) {
        const widthExpr = this.parseExpr();
        this.expectOp(']');
        node = { type: 'IndexedPartSelect', target: node, base: idx1, widthExpr, dir: '+', line: idTok.line };
      } else if (this.matchOp('-:')) {
        const widthExpr = this.parseExpr();
        this.expectOp(']');
        node = { type: 'IndexedPartSelect', target: node, base: idx1, widthExpr, dir: '-', line: idTok.line };
      } else {
        this.expectOp(']');
        node = { type: 'BitSelect', target: node, index: idx1, line: idTok.line };
      }
    }
    return node;
  }

  // ---- Expressions (IEEE-1364 Operator Precedence) ----

  parseExpr() {
    return this.parseTernary();
  }

  parseTernary() {
    let expr = this.parseLogOr();
    if (this.matchOp('?')) {
      const thenExpr = this.parseExpr();
      this.expectOp(':');
      const elseExpr = this.parseTernary();
      return { type: 'Ternary', cond: expr, thenExpr, elseExpr, line: expr.line };
    }
    return expr;
  }

  parseLogOr() {
    let left = this.parseLogAnd();
    while (this.matchOp('||')) {
      left = { type: 'Binary', op: '||', left, right: this.parseLogAnd(), line: left.line };
    }
    return left;
  }

  parseLogAnd() {
    let left = this.parseBitOr();
    while (this.matchOp('&&')) {
      left = { type: 'Binary', op: '&&', left, right: this.parseBitOr(), line: left.line };
    }
    return left;
  }

  parseBitOr() {
    let left = this.parseBitXor();
    while (this.matchOp('|')) {
      left = { type: 'Binary', op: '|', left, right: this.parseBitXor(), line: left.line };
    }
    return left;
  }

  parseBitXor() {
    let left = this.parseBitAnd();
    while (this.isOp('^') || this.isOp('~^') || this.isOp('^~')) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parseBitAnd(), line: left.line };
    }
    return left;
  }

  parseBitAnd() {
    let left = this.parseEquality();
    while (this.matchOp('&')) {
      left = { type: 'Binary', op: '&', left, right: this.parseEquality(), line: left.line };
    }
    return left;
  }

  parseEquality() {
    let left = this.parseRelational();
    while (this.isOp('==') || this.isOp('!=') || this.isOp('===') || this.isOp('!==') || this.isOp('==?') || this.isOp('!=?')) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parseRelational(), line: left.line };
    }
    return left;
  }

  parseRelational() {
    let left = this.parseShift();
    while (this.isOp('<') || this.isOp('<=') || this.isOp('>') || this.isOp('>=')) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parseShift(), line: left.line };
    }
    return left;
  }

  parseShift() {
    let left = this.parseAdditive();
    while (this.isOp('<<') || this.isOp('>>') || this.isOp('<<<') || this.isOp('>>>')) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parseAdditive(), line: left.line };
    }
    return left;
  }

  parseAdditive() {
    let left = this.parseMultiplicative();
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parseMultiplicative(), line: left.line };
    }
    return left;
  }

  parseMultiplicative() {
    let left = this.parsePower();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
      const op = this.next().value;
      left = { type: 'Binary', op, left, right: this.parsePower(), line: left.line };
    }
    return left;
  }

  parsePower() {
    let left = this.parseUnary();
    if (this.matchOp('**')) {
      left = { type: 'Binary', op: '**', left, right: this.parsePower(), line: left.line };
    }
    return left;
  }

  parseUnary() {
    const t = this.peek();
    if (
      t.type === 'OP' &&
      (t.value === '+' || t.value === '-' || t.value === '!' || t.value === '~' ||
       t.value === '&' || t.value === '~&' || t.value === '|' || t.value === '~|' ||
       t.value === '^' || t.value === '~^' || t.value === '^~')
    ) {
      this.next();
      return { type: 'Unary', op: t.value, operand: this.parseUnary(), line: t.line };
    }
    return this.parsePrimary();
  }

  parsePrimary() {
    const t = this.peek();

    if (t.type === 'NUMBER') {
      this.next();
      return { type: 'Number', raw: t.value, line: t.line };
    }
    if (t.type === 'REAL') {
      this.next();
      return { type: 'Real', value: parseFloat(t.value), line: t.line };
    }
    if (t.type === 'STRING') {
      this.next();
      return { type: 'String', value: t.value, line: t.line };
    }

    // Parenthesized expression
    if (this.matchOp('(')) {
      const expr = this.parseExpr();
      this.expectOp(')');
      return expr;
    }

    // Concatenation {a, b} or Replication {N{a, b}}
    if (this.matchOp('{')) {
      const first = this.parseExpr();
      if (this.matchOp('{')) {
        // Replication {first { items... }}
        const inner = [];
        do {
          inner.push(this.parseExpr());
        } while (this.matchOp(','));
        this.expectOp('}');
        this.expectOp('}');
        return { type: 'Replicate', count: first, parts: inner, line: t.line };
      }
      const parts = [first];
      while (this.matchOp(',')) {
        parts.push(this.parseExpr());
      }
      this.expectOp('}');
      return { type: 'Concat', parts, line: t.line };
    }

    // System function call ($time, $signed, $clog2, $random, ...)
    if (t.type === 'SYSID') {
      const name = this.next().value;
      const args = [];
      if (this.matchOp('(')) {
        while (!this.isOp(')') && !this.is('EOF')) {
          args.push(this.parseExpr());
          if (!this.matchOp(',')) break;
        }
        this.expectOp(')');
      }
      return { type: 'SysFunc', name, args, line: t.line };
    }

    // Identifier, function call, hierarchical path, bit/part select
    if (t.type === 'IDENT') {
      if (this.peek(1).type === 'OP' && this.peek(1).value === '(') {
        const name = this.next().value;
        this.expectOp('(');
        const args = [];
        while (!this.isOp(')') && !this.is('EOF')) {
          args.push(this.parseExpr());
          if (!this.matchOp(',')) break;
        }
        this.expectOp(')');
        return { type: 'FuncCall', name, args, line: t.line };
      }
      return this.parseSelectTarget();
    }

    throw new VerilogSyntaxError(`Unexpected token '${t.value || t.type}' in expression`, t.file || this.filePath, t.line);
  }
}

// ============================================================================
// 7. AST HELPERS (Dependency Scanner & Async-Control Detector)
// ============================================================================

function stmtNeedsGenerator(stmt) {
  if (!stmt) return false;
  switch (stmt.type) {
    case 'DelayStmt':
    case 'EventStmt':
    case 'Forever':
    case 'Wait':
    case 'TaskCall':
      return true;
    case 'BlockingAssign':
    case 'NonBlockingAssign':
      return Boolean(stmt.delay);
    case 'Block':
      return stmt.stmts.some(stmtNeedsGenerator);
    case 'If':
      return stmtNeedsGenerator(stmt.thenBranch) || stmtNeedsGenerator(stmt.elseBranch);
    case 'Case':
      return stmt.branches.some((b) => stmtNeedsGenerator(b.stmt)) || stmtNeedsGenerator(stmt.defaultBranch);
    case 'For':
    case 'While':
    case 'Repeat':
      return stmtNeedsGenerator(stmt.body);
    default:
      return false;
  }
}

function collectExprReadNames(expr, outSet) {
  if (!expr) return;
  switch (expr.type) {
    case 'Ident':
      outSet.add(expr.name);
      return;
    case 'HierIdent':
      outSet.add(expr.path.join('.'));
      return;
    case 'BitSelect':
      collectExprReadNames(expr.target, outSet);
      collectExprReadNames(expr.index, outSet);
      return;
    case 'PartSelect':
      collectExprReadNames(expr.target, outSet);
      collectExprReadNames(expr.msb, outSet);
      collectExprReadNames(expr.lsb, outSet);
      return;
    case 'IndexedPartSelect':
      collectExprReadNames(expr.target, outSet);
      collectExprReadNames(expr.base, outSet);
      collectExprReadNames(expr.widthExpr, outSet);
      return;
    case 'Unary':
      collectExprReadNames(expr.operand, outSet);
      return;
    case 'Binary':
      collectExprReadNames(expr.left, outSet);
      collectExprReadNames(expr.right, outSet);
      return;
    case 'Ternary':
      collectExprReadNames(expr.cond, outSet);
      collectExprReadNames(expr.thenExpr, outSet);
      collectExprReadNames(expr.elseExpr, outSet);
      return;
    case 'Concat':
      for (const p of expr.parts) collectExprReadNames(p, outSet);
      return;
    case 'Replicate':
      collectExprReadNames(expr.count, outSet);
      for (const p of expr.parts) collectExprReadNames(p, outSet);
      return;
    case 'FuncCall':
    case 'SysFunc':
      for (const a of expr.args) collectExprReadNames(a, outSet);
      return;
    default:
      return;
  }
}

function collectLhsIndexReads(lhs, outSet) {
  if (!lhs) return;
  switch (lhs.type) {
    case 'BitSelect':
      collectLhsIndexReads(lhs.target, outSet);
      collectExprReadNames(lhs.index, outSet);
      return;
    case 'PartSelect':
      collectLhsIndexReads(lhs.target, outSet);
      collectExprReadNames(lhs.msb, outSet);
      collectExprReadNames(lhs.lsb, outSet);
      return;
    case 'IndexedPartSelect':
      collectLhsIndexReads(lhs.target, outSet);
      collectExprReadNames(lhs.base, outSet);
      collectExprReadNames(lhs.widthExpr, outSet);
      return;
    case 'Concat':
      for (const p of lhs.parts) collectLhsIndexReads(p, outSet);
      return;
    default:
      return;
  }
}

function collectStmtReadNames(stmt, outSet, funcMap = null) {
  if (!stmt) return;
  switch (stmt.type) {
    case 'Block':
      for (const s of stmt.stmts) collectStmtReadNames(s, outSet, funcMap);
      return;
    case 'If':
      collectExprReadNames(stmt.cond, outSet);
      collectStmtReadNames(stmt.thenBranch, outSet, funcMap);
      collectStmtReadNames(stmt.elseBranch, outSet, funcMap);
      return;
    case 'Case':
      collectExprReadNames(stmt.expr, outSet);
      for (const b of stmt.branches) {
        for (const it of b.items) collectExprReadNames(it, outSet);
        collectStmtReadNames(b.stmt, outSet, funcMap);
      }
      collectStmtReadNames(stmt.defaultBranch, outSet, funcMap);
      return;
    case 'For':
      if (stmt.init) collectStmtReadNames(stmt.init, outSet, funcMap);
      collectExprReadNames(stmt.cond, outSet);
      if (stmt.step) collectStmtReadNames(stmt.step, outSet, funcMap);
      collectStmtReadNames(stmt.body, outSet, funcMap);
      return;
    case 'While':
      collectExprReadNames(stmt.cond, outSet);
      collectStmtReadNames(stmt.body, outSet, funcMap);
      return;
    case 'Repeat':
      collectExprReadNames(stmt.count, outSet);
      collectStmtReadNames(stmt.body, outSet, funcMap);
      return;
    case 'Forever':
      collectStmtReadNames(stmt.body, outSet, funcMap);
      return;
    case 'BlockingAssign':
    case 'NonBlockingAssign':
      collectLhsIndexReads(stmt.lhs, outSet);
      collectExprReadNames(stmt.rhs, outSet);
      return;
    case 'DelayStmt':
    case 'EventStmt':
      collectStmtReadNames(stmt.stmt, outSet, funcMap);
      return;
    case 'SysCall':
    case 'TaskCall':
      for (const a of stmt.args || []) collectExprReadNames(a, outSet);
      return;
    case 'Return':
      collectExprReadNames(stmt.expr, outSet);
      return;
    default:
      return;
  }
}

function getRootIdentName(expr) {
  if (!expr) return null;
  if (expr.type === 'Ident') return expr.name;
  if (expr.type === 'HierIdent') return expr.path.join('.');
  if (expr.type === 'BitSelect' || expr.type === 'PartSelect' || expr.type === 'IndexedPartSelect') {
    return getRootIdentName(expr.target);
  }
  return null;
}

// ============================================================================
// 8. 4-STATE DISCRETE-EVENT IEEE-1364 SIMULATOR ENGINE
// ============================================================================

class VerilogSimulator {
  constructor(moduleDefs, { timescaleUnitStr = '1ns', timescaleUnitPs = 1000, timescalePrecPs = 1, rawFiles = [] } = {}) {
    this.moduleDefs = new Map();
    for (const m of moduleDefs) {
      this.moduleDefs.set(m.name, m);
    }
    this.rawFiles = rawFiles;
    this.timescaleUnitStr = timescaleUnitStr;
    this.timescaleUnitPs = timescaleUnitPs;
    this.timescalePrecPs = timescalePrecPs;
    this.stepPs = timescaleUnitPs; // Upgraded to precPs if fractional delays appear
    this.unitScale = 1;

    this.rootInstance = null;
    this.instancesByPath = new Map();
    this.allSignals = [];
    this.nextSignalId = 1;

    // Event scheduling state
    this.currentTime = 0;
    this.finished = false;
    this.stopReason = null;

    // Future time queue: Map<time, { active: fn[], nba: obj[] }>
    this.timeMap = new Map();
    this.pendingTimes = []; // sorted ascending

    // Current-timestamp stratified queues
    this.portQueue = [];      // High-priority port propagations (zero clock skew across hierarchy)
    this.activeQueue = [];    // Active region processes & resumes
    this.inactiveQueue = [];  // #0 delayed events
    this.nbaQueue = [];       // Non-blocking assignments (FIFO)
    this.strobeQueue = [];    // $strobe callbacks at end of timestamp
    this.monitorEntry = null; // Active $monitor spec
    this.monitorDirty = false;

    this.vcdDirtySignals = new Set();
    this.vcdDumpEnabled = false;
    this.vcdDumpFile = 'sim.vcd';
    this.vcdDumpExplicit = false;

    this.consoleOutput = [];
    this.writeLineBuf = '';
    this.messages = [];

    // Deterministic PRNG for $random
    this.prngState = 0x12345678;

    // Execution safety counters
    this.currentProcess = null;
    this.totalEvents = 0;
    this.maxEvents = 2_000_000;
    this.maxTimeTicks = 100_000;
  }

  // ---- Constant Evaluation during Elaboration ----

  evalConstExpr(expr, scopeParams) {
    const dummyInst = { params: scopeParams, signals: new Map(), functions: new Map(), parent: null, fullPath: '' };
    return this.evalExpr(expr, dummyInst, null, 0, null);
  }

  evalConstInt(expr, scopeParams, fallback = 0) {
    if (!expr) return fallback;
    const bv = this.evalConstExpr(expr, scopeParams);
    const n = bvToNumber(bv);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
  }

  // ---- Elaboration ----

  elaborate(topModuleName) {
    const topDef = this.moduleDefs.get(topModuleName);
    if (!topDef) {
      throw new VerilogSyntaxError(`Top simulation module '${topModuleName}' not found.`, '', 1, 'VRFC 10-2063');
    }

    // Detect if any fractional #delay exists -> scale to precision
    if (this.hasFractionalDelay(topDef)) {
      this.stepPs = Math.min(this.timescaleUnitPs, Math.max(1, this.timescalePrecPs));
      this.unitScale = Math.max(1, Math.round(this.timescaleUnitPs / this.stepPs));
    }

    this.rootInstance = this.elaborateInstance(topDef, topDef.name, topDef.name, [], null);
  }

  hasFractionalDelay(modDef, visited = new Set()) {
    if (!modDef || visited.has(modDef.name)) return false;
    visited.add(modDef.name);
    const scanStmt = (s) => {
      if (!s) return false;
      if (s.type === 'DelayStmt' && s.delay && s.delay.type === 'Real' && !Number.isInteger(s.delay.value)) return true;
      if ((s.type === 'BlockingAssign' || s.type === 'NonBlockingAssign') && s.delay && s.delay.type === 'Real' && !Number.isInteger(s.delay.value)) return true;
      if (s.type === 'Block') return s.stmts.some(scanStmt);
      if (s.type === 'If') return scanStmt(s.thenBranch) || scanStmt(s.elseBranch);
      if (s.type === 'Case') return s.branches.some((b) => scanStmt(b.stmt)) || scanStmt(s.defaultBranch);
      if (s.type === 'For' || s.type === 'While' || s.type === 'Repeat' || s.type === 'Forever') return scanStmt(s.body);
      if (s.type === 'DelayStmt' || s.type === 'EventStmt') return scanStmt(s.stmt);
      return false;
    };
    for (const it of modDef.items) {
      if ((it.type === 'Initial' || it.type === 'Always') && scanStmt(it.body)) return true;
      if (it.type === 'ModuleInst') {
        const sub = this.moduleDefs.get(it.moduleType);
        if (sub && this.hasFractionalDelay(sub, visited)) return true;
      }
    }
    return false;
  }

  createSignal(inst, { name, kind = 'wire', width = 1, msb = 0, lsb = 0, signed = false, arrayRange = null }) {
    const existing = inst.signals.get(name);
    if (existing) return existing;

    const w = Math.max(1, width | 0);
    let initV = 0n;
    let initX = bitMask(w);
    if (kind === 'supply0') { initV = 0n; initX = 0n; }
    else if (kind === 'supply1') { initV = bitMask(w); initX = 0n; }
    else if (kind === 'wire' || kind === 'tri') { initV = bitMask(w); initX = bitMask(w); } // z until driven

    const isArray = Boolean(arrayRange);
    let arrLo = 0;
    let arrHi = 0;
    let memV = null;
    let memX = null;
    if (isArray) {
      const a0 = arrayRange.lo;
      const a1 = arrayRange.hi;
      arrLo = Math.min(a0, a1);
      arrHi = Math.max(a0, a1);
      const len = Math.min(Math.max(1, arrHi - arrLo + 1), 65536);
      memV = new Array(len).fill(0n);
      memX = new Array(len).fill(bitMask(w));
    }

    const sig = {
      id: this.nextSignalId++,
      name,
      scope: inst.fullPath,
      fullName: `${inst.fullPath}.${name}`,
      kind: (kind === 'logic' || kind === 'bit' || kind === 'int') ? 'reg' : kind,
      width: w,
      msb,
      lsb,
      signed: Boolean(signed),
      v: initV,
      x: initX,
      isArray,
      arrLo,
      arrHi,
      memV,
      memX,
      portProcs: new Set(),
      combProcs: new Set(),
      posedgeProcs: new Set(),
      negedgeProcs: new Set(),
      anyedgeProcs: new Set(),
      vcdTracked: false,
      vcdTransitions: []
    };

    inst.signals.set(name, sig);
    this.allSignals.push(sig);
    return sig;
  }

  resolveRange(range, params) {
    if (!range) return { width: 1, msb: 0, lsb: 0 };
    const msb = this.evalConstInt(range.msb, params, 0);
    const lsb = this.evalConstInt(range.lsb, params, 0);
    return { width: Math.abs(msb - lsb) + 1, msb, lsb };
  }

  elaborateInstance(modDef, instName, fullPath, paramOverrides, parentInst) {
    const inst = {
      name: instName,
      fullPath,
      moduleDef: modDef,
      parent: parentInst,
      children: new Map(),
      params: new Map(),
      signals: new Map(),
      ports: [],
      functions: new Map(),
      tasks: new Map(),
      declInits: [],
      assigns: [],
      initials: [],
      alwaysBlocks: []
    };
    this.instancesByPath.set(fullPath, inst);

    // 1. Evaluate header parameters with parent overrides
    const namedOverrides = new Map();
    const posOverrides = [];
    for (const ov of paramOverrides || []) {
      const val = ov.value ? this.evalExpr(ov.value, parentInst, null, 0, null) : bvZero(32, true);
      if (ov.name) namedOverrides.set(ov.name, val);
      else posOverrides.push(val);
    }

    let posIdx = 0;
    for (const p of modDef.params) {
      let val;
      if (namedOverrides.has(p.name)) {
        val = namedOverrides.get(p.name);
      } else if (posIdx < posOverrides.length) {
        val = posOverrides[posIdx++];
      } else if (p.init) {
        val = this.evalConstExpr(p.init, inst.params);
      } else {
        val = bvZero(32, true);
      }
      if (p.range) {
        const { width } = this.resolveRange(p.range, inst.params);
        val = bvResize(val, width, p.signed);
      }
      inst.params.set(p.name, val);
    }

    // 2. Pre-pass body parameters so port widths using body parameters resolve cleanly
    for (const it of modDef.items) {
      if (it.type === 'ParamDecl') {
        let val;
        if (!it.isLocal && namedOverrides.has(it.name)) {
          val = namedOverrides.get(it.name);
        } else if (!it.isLocal && modDef.params.length === 0 && posIdx < posOverrides.length) {
          val = posOverrides[posIdx++];
        } else {
          val = this.evalConstExpr(it.init, inst.params);
        }
        if (it.range) {
          const { width } = this.resolveRange(it.range, inst.params);
          val = bvResize(val, width, it.signed);
        } else if (it.signed) {
          val = { ...val, signed: true };
        }
        inst.params.set(it.name, val);
      }
    }

    // 3. Create header port signals (ANSI ports have full info; non-ANSI updated by PortDecl items)
    const portMap = new Map();
    for (const p of modDef.ports) {
      const portMeta = { name: p.name, dir: p.dir || 'inout', kind: p.kind || 'wire', signed: p.signed, range: p.range, init: p.init, ansi: p.ansi };
      inst.ports.push(portMeta);
      portMap.set(p.name, portMeta);
      if (p.ansi) {
        const { width, msb, lsb } = this.resolveRange(p.range, inst.params);
        const sig = this.createSignal(inst, { name: p.name, kind: p.kind, width, msb, lsb, signed: p.signed });
        if (p.init) {
          inst.declInits.push({ lhs: { type: 'Ident', name: p.name }, rhs: p.init, isWire: p.kind === 'wire' });
        }
        portMeta.signal = sig;
      }
    }

    // 4. Elaborate module items (supporting generate blocks recursively)
    const elaborateItems = (items, extraParams = null) => {
      const savedParams = new Map();
      if (extraParams) {
        for (const [k, v] of extraParams) {
          if (inst.params.has(k)) savedParams.set(k, inst.params.get(k));
          inst.params.set(k, v);
        }
      }

      for (const it of items) {
        if (it.type === 'ParamDecl') {
          if (!inst.params.has(it.name)) {
            let val = this.evalConstExpr(it.init, inst.params);
            if (it.range) {
              const { width } = this.resolveRange(it.range, inst.params);
              val = bvResize(val, width, it.signed);
            }
            inst.params.set(it.name, val);
          }
        } else if (it.type === 'PortDecl') {
          const { width, msb, lsb } = this.resolveRange(it.range, inst.params);
          const pm = portMap.get(it.name);
          if (pm) {
            pm.dir = it.dir;
            pm.kind = it.kind;
            pm.signed = it.signed;
            pm.range = it.range;
          }
          const existing = inst.signals.get(it.name);
          if (existing) {
            existing.width = width; existing.msb = msb; existing.lsb = lsb; existing.signed = it.signed;
            if (it.kind === 'reg') existing.kind = 'reg';
          } else {
            const sig = this.createSignal(inst, { name: it.name, kind: it.kind, width, msb, lsb, signed: it.signed });
            if (pm) pm.signal = sig;
          }
          if (it.init) {
            inst.declInits.push({ lhs: { type: 'Ident', name: it.name }, rhs: it.init, isWire: it.kind === 'wire' });
          }
        } else if (it.type === 'VarDecl') {
          const isInt = it.kind === 'integer' || it.kind === 'int' || it.kind === 'time';
          const rangeInfo = it.range
            ? this.resolveRange(it.range, inst.params)
            : (isInt ? { width: 32, msb: 31, lsb: 0 } : { width: 1, msb: 0, lsb: 0 });
          const arrayInfo = it.arrayRange
            ? { lo: this.evalConstInt(it.arrayRange.lsb, inst.params, 0), hi: this.evalConstInt(it.arrayRange.msb, inst.params, 0) }
            : null;
          const existing = inst.signals.get(it.name);
          if (existing) {
            // e.g. non-ANSI `output y; reg [7:0] y;`
            existing.kind = (it.kind === 'reg' || it.kind === 'logic' || isInt) ? 'reg' : existing.kind;
            if (it.range) { existing.width = rangeInfo.width; existing.msb = rangeInfo.msb; existing.lsb = rangeInfo.lsb; }
            if (it.signed) existing.signed = true;
            if (existing.kind === 'reg') { existing.v = 0n; existing.x = bitMask(existing.width); }
          } else {
            this.createSignal(inst, {
              name: it.name,
              kind: it.kind,
              width: rangeInfo.width,
              msb: rangeInfo.msb,
              lsb: rangeInfo.lsb,
              signed: it.signed || it.kind === 'integer' || it.kind === 'int',
              arrayRange: arrayInfo
            });
          }
          if (it.init) {
            if (it.kind === 'wire' || it.kind === 'tri') {
              inst.assigns.push({ type: 'Assign', lhs: { type: 'Ident', name: it.name }, rhs: it.init, delay: null, line: it.line });
            } else {
              inst.declInits.push({ lhs: { type: 'Ident', name: it.name }, rhs: it.init, isWire: false });
            }
          }
        } else if (it.type === 'Assign') {
          inst.assigns.push(it);
        } else if (it.type === 'GatePrim') {
          this.desugarGatePrimitive(inst, it);
        } else if (it.type === 'Initial') {
          inst.initials.push(it);
        } else if (it.type === 'Always') {
          inst.alwaysBlocks.push(it);
        } else if (it.type === 'FunctionDecl') {
          inst.functions.set(it.name, it);
        } else if (it.type === 'TaskDecl') {
          inst.tasks.set(it.name, it);
        } else if (it.type === 'GenerateBlock') {
          elaborateItems(it.items, null);
        } else if (it.type === 'GenerateIf') {
          const condBv = this.evalConstExpr(it.cond, inst.params);
          if (bvTruth(condBv) === 1) {
            elaborateItems(it.thenBody.items, null);
          } else if (it.elseBody) {
            elaborateItems(it.elseBody.items, null);
          }
        } else if (it.type === 'GenerateFor') {
          const loopParams = new Map();
          let curVal = this.evalConstInt(it.initExpr, inst.params, 0);
          let guard = 0;
          while (guard++ < 4096) {
            const evalP = new Map(inst.params);
            evalP.set(it.initVar, bvFromInt(curVal, 32, true));
            if (bvTruth(this.evalConstExpr(it.cond, evalP)) !== 1) break;
            loopParams.set(it.initVar, bvFromInt(curVal, 32, true));
            // Instantiate body with unique suffix for sub-instances
            const suffixedItems = this.cloneGenForItems(it.body.items, it.initVar, curVal, it.body.blockName || 'gen');
            elaborateItems(suffixedItems, loopParams);
            curVal = this.evalConstInt(it.stepExpr, evalP, curVal + 1);
          }
        } else if (it.type === 'ModuleInst') {
          const subDef = this.moduleDefs.get(it.moduleType);
          if (!subDef) {
            throw new VerilogSyntaxError(`Unknown module '${it.moduleType}' instantiated as '${it.instName}'`, modDef.file, it.line, 'VRFC 10-2063');
          }
          const subPath = `${fullPath}.${it.instName}`;
          const child = this.elaborateInstance(subDef, it.instName, subPath, it.paramOverrides, inst);
          inst.children.set(it.instName, child);
          this.bindPorts(inst, child, it.connections, modDef.file, it.line);
        }
      }

      if (extraParams) {
        for (const [k] of extraParams) {
          if (savedParams.has(k)) inst.params.set(k, savedParams.get(k));
          else inst.params.delete(k);
        }
      }
    };

    elaborateItems(modDef.items, null);

    // Ensure all non-ANSI ports have signals created
    for (const pm of inst.ports) {
      if (!pm.signal) {
        pm.signal = inst.signals.get(pm.name) || this.createSignal(inst, { name: pm.name, kind: 'wire', width: 1 });
      }
    }

    // 5. Register continuous assigns & procedural blocks
    for (const asgn of inst.assigns) {
      this.registerAssignProcess(inst, asgn);
    }
    for (const initBlock of inst.initials) {
      this.registerInitialProcess(inst, initBlock);
    }
    for (const alw of inst.alwaysBlocks) {
      this.registerAlwaysProcess(inst, alw);
    }

    return inst;
  }

  /**
   * Substitute genvar constant values into module instantiations / assigns inside `generate for`.
   */
  cloneGenForItems(items, varName, val, blkName) {
    const valNode = { type: 'Number', raw: String(val) };
    const substExpr = (e) => {
      if (!e || typeof e !== 'object') return e;
      if (e.type === 'Ident' && e.name === varName) return valNode;
      const copy = Array.isArray(e) ? e.map(substExpr) : { ...e };
      if (!Array.isArray(e)) {
        for (const k of Object.keys(copy)) {
          if (k !== 'type' && typeof copy[k] === 'object' && copy[k] !== null) {
            copy[k] = substExpr(copy[k]);
          }
        }
      }
      return copy;
    };
    return items.map((it) => {
      const c = substExpr(it);
      if (c.type === 'ModuleInst') {
        c.instName = `${blkName}_${val}_${c.instName}`;
      }
      return c;
    });
  }

  desugarGatePrimitive(inst, gate) {
    if (!gate.args || gate.args.length < 2) return;
    const out = gate.args[0];
    const ins = gate.args.slice(1);
    let rhs;
    if (gate.gateType === 'buf') {
      rhs = ins[0];
    } else if (gate.gateType === 'not') {
      rhs = { type: 'Unary', op: '~', operand: ins[0] };
    } else {
      const binOp =
        (gate.gateType === 'and' || gate.gateType === 'nand') ? '&' :
        (gate.gateType === 'or' || gate.gateType === 'nor') ? '|' : '^';
      rhs = ins.reduce((acc, cur) => ({ type: 'Binary', op: binOp, left: acc, right: cur }));
      if (gate.gateType === 'nand' || gate.gateType === 'nor' || gate.gateType === 'xnor') {
        rhs = { type: 'Unary', op: '~', operand: rhs };
      }
    }
    inst.assigns.push({ type: 'Assign', lhs: out, rhs, delay: null, line: gate.line });
  }

  bindPorts(parentInst, childInst, connections, file, line) {
    const childPortsByName = new Map(childInst.ports.map((p) => [p.name, p]));

    for (let idx = 0; idx < connections.length; idx++) {
      const conn = connections[idx];
      let portMeta = null;
      if (conn.portName) {
        portMeta = childPortsByName.get(conn.portName);
        if (!portMeta) {
          throw new VerilogSyntaxError(`Port '.${conn.portName}' not found on module '${childInst.moduleDef.name}'`, file, line);
        }
      } else {
        portMeta = childInst.ports[idx];
      }
      if (!portMeta || !conn.expr) continue; // Unconnected port like `.btn_level ()`

      const childSig = portMeta.signal || childInst.signals.get(portMeta.name);
      if (!childSig) continue;

      if (portMeta.dir === 'input') {
        const proc = {
          kind: 'port',
          inQueue: false,
          run: () => {
            const val = this.evalExpr(conn.expr, parentInst, null, childSig.width, null);
            this.writeSignalWhole(childSig, val, proc);
          }
        };
        const reads = new Set();
        collectExprReadNames(conn.expr, reads);
        for (const rName of reads) {
          const pSig = this.lookupSignal(parentInst, rName);
          if (pSig) pSig.portProcs.add(proc);
        }
        this.enqueuePortProc(proc);
      } else if (portMeta.dir === 'output') {
        const proc = {
          kind: 'port',
          inQueue: false,
          run: () => {
            const val = bvMake(childSig.v, childSig.x, childSig.width, childSig.signed);
            this.writeLhs(conn.expr, val, parentInst, null, proc);
          }
        };
        childSig.portProcs.add(proc);
        this.enqueuePortProc(proc);
      } else {
        // inout: bidirectional propagation
        const p2c = {
          kind: 'port',
          inQueue: false,
          run: () => {
            const val = this.evalExpr(conn.expr, parentInst, null, childSig.width, null);
            this.writeSignalWhole(childSig, val, p2c);
          }
        };
        const c2p = {
          kind: 'port',
          inQueue: false,
          run: () => {
            const val = bvMake(childSig.v, childSig.x, childSig.width, childSig.signed);
            this.writeLhs(conn.expr, val, parentInst, null, c2p);
          }
        };
        const reads = new Set();
        collectExprReadNames(conn.expr, reads);
        for (const rName of reads) {
          const pSig = this.lookupSignal(parentInst, rName);
          if (pSig) pSig.portProcs.add(p2c);
        }
        childSig.portProcs.add(c2p);
        this.enqueuePortProc(p2c);
      }
    }
  }

  registerAssignProcess(inst, assignNode) {
    const proc = {
      kind: 'assign',
      inQueue: false,
      run: () => {
        const lhsW = this.getLhsWidth(assignNode.lhs, inst, null);
        const val = this.evalExpr(assignNode.rhs, inst, null, lhsW, null);
        if (assignNode.delay) {
          const dTicks = this.evalDelayTicks(assignNode.delay, inst, null);
          if (dTicks > 0) {
            this.scheduleAt(this.currentTime + dTicks, () => {
              this.writeLhs(assignNode.lhs, val, inst, null, proc);
            });
            return;
          }
        }
        this.writeLhs(assignNode.lhs, val, inst, null, proc);
      }
    };

    const reads = new Set();
    collectExprReadNames(assignNode.rhs, reads);
    collectLhsIndexReads(assignNode.lhs, reads);
    for (const rName of reads) {
      const sig = this.lookupSignal(inst, rName);
      if (sig) sig.combProcs.add(proc);
    }
    this.enqueueActiveProc(proc);
  }

  registerInitialProcess(inst, initNode) {
    const self = this;
    const proc = {
      kind: 'initial',
      inQueue: false,
      gen: null,
      run: () => {
        if (!proc.gen) {
          proc.gen = self.execStmtGen(initNode.body, inst, null);
        }
        self.stepGeneratorProcess(proc, inst);
      }
    };
    this.enqueueActiveProc(proc);
  }

  registerAlwaysProcess(inst, alwaysNode) {
    const body = alwaysNode.body;

    // Fast-path 1: always_comb / always @(*) / always @* with pure combinational body
    if (alwaysNode.kind === 'always_comb' || (body.type === 'EventStmt' && body.event.star && !stmtNeedsGenerator(body.stmt))) {
      const execBody = body.type === 'EventStmt' ? body.stmt : body;
      const proc = {
        kind: 'comb',
        inQueue: false,
        run: () => {
          this.execStmtSync(execBody, inst, null);
        }
      };
      const reads = new Set();
      collectStmtReadNames(execBody, reads, inst.functions);
      for (const rName of reads) {
        const sig = this.lookupSignal(inst, rName);
        if (sig) sig.combProcs.add(proc);
      }
      this.enqueueActiveProc(proc);
      return;
    }

    // Fast-path 2: always @(posedge clk [or posedge rst]) with synchronous body (99% of RTL FFs!)
    if (body.type === 'EventStmt' && !body.event.star && !stmtNeedsGenerator(body.stmt)) {
      const execBody = body.stmt;
      const proc = {
        kind: 'seq',
        inQueue: false,
        run: () => {
          this.execStmtSync(execBody, inst, null);
        }
      };
      for (const item of body.event.list) {
        const sigName = getRootIdentName(item.expr);
        const sig = sigName ? this.lookupSignal(inst, sigName) : null;
        if (sig) {
          if (item.edge === 'posedge') sig.posedgeProcs.add(proc);
          else if (item.edge === 'negedge') sig.negedgeProcs.add(proc);
          else sig.anyedgeProcs.add(proc);
        }
      }
      return;
    }

    // General path: always #5 clk = ~clk; or always block with inner #delay/@(...)
    const self = this;
    const proc = {
      kind: 'always_gen',
      inQueue: false,
      gen: null,
      run: () => {
        if (!proc.gen) {
          proc.gen = (function* () {
            while (!self.finished) {
              const startT = self.currentTime;
              yield* self.execStmtGen(body, inst, null);
              // Safety break if always body didn't yield or advance time
              if (self.currentTime === startT) {
                yield { type: 'delta_yield' };
              }
            }
          })();
        }
        self.stepGeneratorProcess(proc, inst);
      }
    };
    this.enqueueActiveProc(proc);
  }

  stepGeneratorProcess(proc, inst) {
    if (this.finished || !proc.gen) return;
    const res = proc.gen.next();
    if (res.done || this.finished) {
      proc.gen = null;
      return;
    }
    const req = res.value;
    if (!req) return;
    if (req.type === 'delay') {
      if (req.ticks <= 0) {
        this.inactiveQueue.push(proc);
      } else {
        this.scheduleAt(this.currentTime + req.ticks, proc);
      }
    } else if (req.type === 'event') {
      if (req.star) {
        this.inactiveQueue.push(proc);
        return;
      }
      // Register one-shot waiter across all listed sensitivity signals
      const waiter = {
        kind: 'waiter',
        inQueue: false,
        fired: false,
        cleanups: [],
        run: () => {
          if (waiter.fired) return;
          waiter.fired = true;
          for (const fn of waiter.cleanups) fn();
          waiter.cleanups.length = 0;
          this.stepGeneratorProcess(proc, inst);
        }
      };
      for (const spec of req.specs) {
        const sig = spec.sig;
        if (!sig) continue;
        const set =
          spec.edge === 'posedge' ? sig.posedgeProcs :
          spec.edge === 'negedge' ? sig.negedgeProcs :
          sig.anyedgeProcs;
        set.add(waiter);
        waiter.cleanups.push(() => set.delete(waiter));
      }
    } else if (req.type === 'delta_yield') {
      this.inactiveQueue.push(proc);
    }
  }

  // ---- Scheduling Primitives ----

  enqueuePortProc(proc) {
    if (!proc.inQueue) {
      proc.inQueue = true;
      this.portQueue.push(proc);
    }
  }

  enqueueActiveProc(proc) {
    if (!proc.inQueue) {
      proc.inQueue = true;
      this.activeQueue.push(proc);
    }
  }

  scheduleAt(time, procOrFn) {
    let bucket = this.timeMap.get(time);
    if (!bucket) {
      bucket = [];
      this.timeMap.set(time, bucket);
      // Insert `time` in ascending order into pendingTimes
      let lo = 0;
      let hi = this.pendingTimes.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (this.pendingTimes[mid] < time) lo = mid + 1;
        else hi = mid;
      }
      this.pendingTimes.splice(lo, 0, time);
    }
    bucket.push(procOrFn);
  }

  // ---- Signal Lookup & Write ----

  lookupSignal(inst, nameOrPath, localEnv = null) {
    if (localEnv && localEnv.has(nameOrPath)) return localEnv.get(nameOrPath);
    if (!nameOrPath.includes('.')) {
      return inst.signals.get(nameOrPath) || null;
    }
    // Hierarchical lookup: relative to inst or absolute from root
    const parts = nameOrPath.split('.');
    let cur = inst;
    if (parts[0] === this.rootInstance?.name) {
      cur = this.rootInstance;
      parts.shift();
    }
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur) return null;
      cur = cur.children.get(parts[i]) || null;
    }
    return cur ? (cur.signals.get(parts[parts.length - 1]) || null) : null;
  }

  lookupParam(inst, name, localEnv = null) {
    if (inst.params.has(name)) return inst.params.get(name);
    if (localEnv && localEnv.has(`__param_${name}`)) return localEnv.get(`__param_${name}`);
    return null;
  }

  notifySignalChange(sig, oldV, oldX, writerProc) {
    if (sig.v === oldV && sig.x === oldX) return;

    if (sig.vcdTracked) {
      this.vcdDirtySignals.add(sig);
    }
    if (this.monitorEntry && this.monitorEntry.watchedSignals.has(sig)) {
      this.monitorDirty = true;
    }

    // Port propagation (zero-skew)
    for (const p of sig.portProcs) {
      if (p !== writerProc) this.enqueuePortProc(p);
    }

    // Combinational fanout (prevent self-retriggering of always @(*) on its own scratch regs!)
    for (const p of sig.combProcs) {
      if (p !== writerProc) this.enqueueActiveProc(p);
    }

    // Any-edge sensitivity
    if (sig.anyedgeProcs.size > 0) {
      for (const p of Array.from(sig.anyedgeProcs)) {
        if (p !== writerProc) this.enqueueActiveProc(p);
      }
    }

    // IEEE-1364 posedge / negedge on LSB (bit 0)
    if (sig.posedgeProcs.size > 0 || sig.negedgeProcs.size > 0) {
      const oldBitX = Number(oldX & 1n);
      const oldBitV = Number(oldV & 1n);
      const newBitX = Number(sig.x & 1n);
      const newBitV = Number(sig.v & 1n);

      // Posedge: 0->1, 0->x, 0->z, x->1, z->1
      const isPos =
        (oldBitX === 0 && oldBitV === 0 && (newBitX === 1 || newBitV === 1)) ||
        (oldBitX === 1 && newBitX === 0 && newBitV === 1);
      // Negedge: 1->0, 1->x, 1->z, x->0, z->0
      const isNeg =
        (oldBitX === 0 && oldBitV === 1 && (newBitX === 1 || newBitV === 0)) ||
        (oldBitX === 1 && newBitX === 0 && newBitV === 0);

      if (isPos && sig.posedgeProcs.size > 0) {
        for (const p of Array.from(sig.posedgeProcs)) {
          if (p !== writerProc) this.enqueueActiveProc(p);
        }
      }
      if (isNeg && sig.negedgeProcs.size > 0) {
        for (const p of Array.from(sig.negedgeProcs)) {
          if (p !== writerProc) this.enqueueActiveProc(p);
        }
      }
    }
  }

  writeSignalWhole(sig, bv, writerProc) {
    const resized = bvResize(bv, sig.width, bv.signed);
    const oldV = sig.v;
    const oldX = sig.x;
    sig.v = resized.v;
    sig.x = resized.x;
    this.notifySignalChange(sig, oldV, oldX, writerProc);
  }

  writeSignalSlice(sig, loPos, sliceW, bv, writerProc) {
    if (loPos < 0 || sliceW <= 0) return;
    const resized = bvResize(bv, sliceW, false);
    const shift = BigInt(loPos);
    const sMask = (bitMask(sliceW) << shift) & bitMask(sig.width);
    const oldV = sig.v;
    const oldX = sig.x;
    sig.v = ((sig.v & ~sMask) | ((resized.v << shift) & sMask)) & bitMask(sig.width);
    sig.x = ((sig.x & ~sMask) | ((resized.x << shift) & sMask)) & bitMask(sig.width);
    this.notifySignalChange(sig, oldV, oldX, writerProc);
  }

  sigBitPos(sig, verilogIdx) {
    return sig.msb >= sig.lsb ? (verilogIdx - sig.lsb) : (sig.lsb - verilogIdx);
  }

  getLhsWidth(lhs, inst, localEnv) {
    if (!lhs) return 1;
    switch (lhs.type) {
      case 'Ident': {
        const s = this.lookupSignal(inst, lhs.name, localEnv);
        return s ? s.width : 1;
      }
      case 'HierIdent': {
        const s = this.lookupSignal(inst, lhs.path.join('.'), localEnv);
        return s ? s.width : 1;
      }
      case 'BitSelect': {
        const target = lhs.target;
        const name = target.type === 'Ident' ? target.name : target.type === 'HierIdent' ? target.path.join('.') : null;
        const s = name ? this.lookupSignal(inst, name, localEnv) : null;
        if (s && s.isArray) return s.width;
        return 1;
      }
      case 'PartSelect': {
        const m = this.evalConstInt(lhs.msb, inst.params, 0);
        const l = this.evalConstInt(lhs.lsb, inst.params, 0);
        return Math.abs(m - l) + 1;
      }
      case 'IndexedPartSelect': {
        return Math.max(1, this.evalConstInt(lhs.widthExpr, inst.params, 1));
      }
      case 'Concat': {
        let total = 0;
        for (const p of lhs.parts) total += this.getLhsWidth(p, inst, localEnv);
        return Math.max(1, total);
      }
      default:
        return 1;
    }
  }

  /**
   * Resolve an LHS AST node into a list of concrete write targets (with indices pre-evaluated!).
   * Used for BOTH blocking writes and NBA (where index must be captured in the Active region).
   */
  resolveLhsTargets(lhs, inst, localEnv) {
    if (lhs.type === 'Concat') {
      const targets = [];
      for (const p of lhs.parts) {
        targets.push(...this.resolveLhsTargets(p, inst, localEnv));
      }
      return targets;
    }
    if (lhs.type === 'Ident' || lhs.type === 'HierIdent') {
      const name = lhs.type === 'Ident' ? lhs.name : lhs.path.join('.');
      const sig = this.lookupSignal(inst, name, localEnv);
      if (!sig) return [{ kind: 'noop', width: 1 }];
      return [{ kind: 'whole', sig, width: sig.width }];
    }
    if (lhs.type === 'BitSelect') {
      // Could be mem[addr] OR vector[bit] OR mem[addr][bit]
      if (lhs.target.type === 'BitSelect') {
        const arrName = getRootIdentName(lhs.target.target);
        const sig = arrName ? this.lookupSignal(inst, arrName, localEnv) : null;
        const addrBv = this.evalExpr(lhs.target.index, inst, localEnv, 0, null);
        const bitBv = this.evalExpr(lhs.index, inst, localEnv, 0, null);
        if (!sig || !sig.isArray || addrBv.x !== 0n || bitBv.x !== 0n) return [{ kind: 'noop', width: 1 }];
        const addr = Number(bvToUnsignedBigInt(addrBv)) - sig.arrLo;
        const pos = this.sigBitPos(sig, bvToNumber(bitBv));
        return [{ kind: 'mem_slice', sig, addr, loPos: pos, width: 1 }];
      }
      const name = getRootIdentName(lhs.target);
      const sig = name ? this.lookupSignal(inst, name, localEnv) : null;
      const idxBv = this.evalExpr(lhs.index, inst, localEnv, 0, null);
      if (!sig) return [{ kind: 'noop', width: 1 }];
      if (sig.isArray) {
        if (idxBv.x !== 0n) return [{ kind: 'noop', width: sig.width }];
        const addr = bvToNumber(idxBv) - sig.arrLo;
        return [{ kind: 'mem', sig, addr, width: sig.width }];
      }
      if (idxBv.x !== 0n) return [{ kind: 'noop', width: 1 }];
      const pos = this.sigBitPos(sig, bvToNumber(idxBv));
      return [{ kind: 'slice', sig, loPos: pos, width: 1 }];
    }
    if (lhs.type === 'PartSelect') {
      const msbVal = this.evalConstInt(lhs.msb, inst.params, 0);
      const lsbVal = this.evalConstInt(lhs.lsb, inst.params, 0);
      const sliceW = Math.abs(msbVal - lsbVal) + 1;
      if (lhs.target.type === 'BitSelect') {
        const arrName = getRootIdentName(lhs.target.target);
        const sig = arrName ? this.lookupSignal(inst, arrName, localEnv) : null;
        const addrBv = this.evalExpr(lhs.target.index, inst, localEnv, 0, null);
        if (!sig || !sig.isArray || addrBv.x !== 0n) return [{ kind: 'noop', width: sliceW }];
        const addr = bvToNumber(addrBv) - sig.arrLo;
        const p1 = this.sigBitPos(sig, msbVal);
        const p2 = this.sigBitPos(sig, lsbVal);
        return [{ kind: 'mem_slice', sig, addr, loPos: Math.min(p1, p2), width: sliceW }];
      }
      const name = getRootIdentName(lhs.target);
      const sig = name ? this.lookupSignal(inst, name, localEnv) : null;
      if (!sig) return [{ kind: 'noop', width: sliceW }];
      const p1 = this.sigBitPos(sig, msbVal);
      const p2 = this.sigBitPos(sig, lsbVal);
      return [{ kind: 'slice', sig, loPos: Math.min(p1, p2), width: sliceW }];
    }
    if (lhs.type === 'IndexedPartSelect') {
      const name = getRootIdentName(lhs.target);
      const sig = name ? this.lookupSignal(inst, name, localEnv) : null;
      const sliceW = Math.max(1, this.evalConstInt(lhs.widthExpr, inst.params, 1));
      const baseBv = this.evalExpr(lhs.base, inst, localEnv, 0, null);
      if (!sig || baseBv.x !== 0n) return [{ kind: 'noop', width: sliceW }];
      const baseIdx = bvToNumber(baseBv);
      const loIdx = lhs.dir === '+' ? baseIdx : (baseIdx - sliceW + 1);
      const hiIdx = lhs.dir === '+' ? (baseIdx + sliceW - 1) : baseIdx;
      const p1 = this.sigBitPos(sig, hiIdx);
      const p2 = this.sigBitPos(sig, loIdx);
      return [{ kind: 'slice', sig, loPos: Math.min(p1, p2), width: sliceW }];
    }
    return [{ kind: 'noop', width: 1 }];
  }

  commitTargets(targets, bv, writerProc) {
    if (targets.length === 1) {
      this.commitSingleTarget(targets[0], bv, writerProc);
      return;
    }
    // Concatenation LHS: distribute from LSB (rightmost target) to MSB (leftmost target)
    let bitOffset = 0n;
    for (let i = targets.length - 1; i >= 0; i--) {
      const tgt = targets[i];
      const w = tgt.width;
      const m = bitMask(w);
      const sub = bvMake((bv.v >> bitOffset) & m, (bv.x >> bitOffset) & m, w, false);
      this.commitSingleTarget(tgt, sub, writerProc);
      bitOffset += BigInt(w);
    }
  }

  commitSingleTarget(tgt, bv, writerProc) {
    if (tgt.kind === 'noop') return;
    if (tgt.kind === 'whole') {
      this.writeSignalWhole(tgt.sig, bv, writerProc);
    } else if (tgt.kind === 'slice') {
      if (tgt.loPos >= 0 && tgt.loPos < tgt.sig.width) {
        this.writeSignalSlice(tgt.sig, tgt.loPos, tgt.width, bv, writerProc);
      }
    } else if (tgt.kind === 'mem') {
      const sig = tgt.sig;
      if (tgt.addr >= 0 && tgt.addr < sig.memV.length) {
        const r = bvResize(bv, sig.width, false);
        sig.memV[tgt.addr] = r.v;
        sig.memX[tgt.addr] = r.x;
        // Wake any comb process reading this memory
        for (const p of sig.combProcs) {
          if (p !== writerProc) this.enqueueActiveProc(p);
        }
      }
    } else if (tgt.kind === 'mem_slice') {
      const sig = tgt.sig;
      if (tgt.addr >= 0 && tgt.addr < sig.memV.length && tgt.loPos >= 0 && tgt.loPos < sig.width) {
        const r = bvResize(bv, tgt.width, false);
        const sh = BigInt(tgt.loPos);
        const sMask = (bitMask(tgt.width) << sh) & bitMask(sig.width);
        sig.memV[tgt.addr] = ((sig.memV[tgt.addr] & ~sMask) | ((r.v << sh) & sMask)) & bitMask(sig.width);
        sig.memX[tgt.addr] = ((sig.memX[tgt.addr] & ~sMask) | ((r.x << sh) & sMask)) & bitMask(sig.width);
        for (const p of sig.combProcs) {
          if (p !== writerProc) this.enqueueActiveProc(p);
        }
      }
    }
  }

  writeLhs(lhs, bv, inst, localEnv, writerProc) {
    const targets = this.resolveLhsTargets(lhs, inst, localEnv);
    this.commitTargets(targets, bv, writerProc);
  }

  // ---- IEEE-1364 Context-Determined Expression Evaluator ----

  selfWidth(expr, inst, localEnv) {
    if (!expr) return 1;
    switch (expr.type) {
      case 'Number': {
        const tick = expr.raw.indexOf("'");
        if (tick > 0) return Math.max(1, parseInt(expr.raw.slice(0, tick), 10) || 32);
        return 32;
      }
      case 'Real':
        return 64;
      case 'String':
        return Math.max(8, expr.value.length * 8);
      case 'Ident': {
        const p = this.lookupParam(inst, expr.name, localEnv);
        if (p) return p.w;
        const s = this.lookupSignal(inst, expr.name, localEnv);
        return s ? s.width : 32;
      }
      case 'HierIdent': {
        const s = this.lookupSignal(inst, expr.path.join('.'), localEnv);
        return s ? s.width : 32;
      }
      case 'BitSelect': {
        const name = getRootIdentName(expr.target);
        const s = name ? this.lookupSignal(inst, name, localEnv) : null;
        if (s && s.isArray && expr.target.type !== 'BitSelect') return s.width;
        return 1;
      }
      case 'PartSelect': {
        const m = this.evalConstInt(expr.msb, inst.params, 0);
        const l = this.evalConstInt(expr.lsb, inst.params, 0);
        return Math.abs(m - l) + 1;
      }
      case 'IndexedPartSelect':
        return Math.max(1, this.evalConstInt(expr.widthExpr, inst.params, 1));
      case 'Concat': {
        let w = 0;
        for (const p of expr.parts) w += this.selfWidth(p, inst, localEnv);
        return Math.max(1, w);
      }
      case 'Replicate': {
        const n = Math.max(0, this.evalConstInt(expr.count, inst.params, 1));
        let innerW = 0;
        for (const p of expr.parts) innerW += this.selfWidth(p, inst, localEnv);
        return Math.max(1, n * innerW);
      }
      case 'Unary':
        if (expr.op === '+' || expr.op === '-' || expr.op === '~') {
          return this.selfWidth(expr.operand, inst, localEnv);
        }
        return 1;
      case 'Binary':
        if (
          expr.op === '==' || expr.op === '!=' || expr.op === '===' || expr.op === '!==' ||
          expr.op === '==?' || expr.op === '!=?' ||
          expr.op === '<' || expr.op === '<=' || expr.op === '>' || expr.op === '>=' ||
          expr.op === '&&' || expr.op === '||'
        ) {
          return 1;
        }
        if (expr.op === '<<' || expr.op === '>>' || expr.op === '<<<' || expr.op === '>>>' || expr.op === '**') {
          return this.selfWidth(expr.left, inst, localEnv);
        }
        return Math.max(this.selfWidth(expr.left, inst, localEnv), this.selfWidth(expr.right, inst, localEnv));
      case 'Ternary':
        return Math.max(this.selfWidth(expr.thenExpr, inst, localEnv), this.selfWidth(expr.elseExpr, inst, localEnv));
      case 'SysFunc':
        if (expr.name === '$signed' || expr.name === '$unsigned') {
          return expr.args[0] ? this.selfWidth(expr.args[0], inst, localEnv) : 32;
        }
        if (expr.name === '$time') return 64;
        return 32;
      case 'FuncCall': {
        const fn = inst.functions.get(expr.name);
        if (fn && fn.range) return this.resolveRange(fn.range, inst.params).width;
        return fn ? 32 : 32;
      }
      default:
        return 32;
    }
  }

  isExprSigned(expr, inst, localEnv) {
    if (!expr) return false;
    switch (expr.type) {
      case 'Number': {
        const tick = expr.raw.indexOf("'");
        if (tick === -1) return true; // unsized decimal is signed
        const ch = expr.raw[tick + 1];
        return ch === 's' || ch === 'S';
      }
      case 'Ident': {
        const p = this.lookupParam(inst, expr.name, localEnv);
        if (p) return p.signed;
        const s = this.lookupSignal(inst, expr.name, localEnv);
        return s ? s.signed : false;
      }
      case 'HierIdent': {
        const s = this.lookupSignal(inst, expr.path.join('.'), localEnv);
        return s ? s.signed : false;
      }
      case 'BitSelect':
      case 'PartSelect':
      case 'IndexedPartSelect':
      case 'Concat':
      case 'Replicate':
        return false; // IEEE-1364: selects and concats are always unsigned
      case 'Unary':
        if (expr.op === '+' || expr.op === '-' || expr.op === '~') {
          return this.isExprSigned(expr.operand, inst, localEnv);
        }
        return false;
      case 'Binary':
        if (
          expr.op === '==' || expr.op === '!=' || expr.op === '===' || expr.op === '!==' ||
          expr.op === '<' || expr.op === '<=' || expr.op === '>' || expr.op === '>=' ||
          expr.op === '&&' || expr.op === '||'
        ) {
          return false;
        }
        if (expr.op === '<<' || expr.op === '>>' || expr.op === '<<<' || expr.op === '>>>' || expr.op === '**') {
          return this.isExprSigned(expr.left, inst, localEnv);
        }
        return this.isExprSigned(expr.left, inst, localEnv) && this.isExprSigned(expr.right, inst, localEnv);
      case 'Ternary':
        return this.isExprSigned(expr.thenExpr, inst, localEnv) && this.isExprSigned(expr.elseExpr, inst, localEnv);
      case 'SysFunc':
        if (expr.name === '$signed') return true;
        if (expr.name === '$unsigned') return false;
        if (expr.name === '$random' || expr.name === '$clog2') return true;
        return false;
      case 'FuncCall': {
        const fn = inst.functions.get(expr.name);
        return fn ? fn.signed : false;
      }
      default:
        return false;
    }
  }

  evalExpr(expr, inst, localEnv, ctxWidth = 0, ctxSigned = null) {
    if (!expr) return bvZero(1, false);

    switch (expr.type) {
      case 'Number': {
        const bv = parseVerilogNumber(expr.raw);
        if (ctxWidth > bv.w) {
          return bvResize(bv, ctxWidth, ctxSigned !== null ? ctxSigned : bv.signed);
        }
        return bv;
      }

      case 'Real':
        return bvFromInt(Math.round(expr.value), Math.max(32, ctxWidth), true);

      case 'String': {
        const bv = parseVerilogStringToBv(expr.value);
        return ctxWidth > bv.w ? bvResize(bv, ctxWidth, false) : bv;
      }

      case 'Ident': {
        const p = this.lookupParam(inst, expr.name, localEnv);
        if (p) {
          return ctxWidth > p.w ? bvResize(p, ctxWidth, ctxSigned !== null ? ctxSigned : p.signed) : p;
        }
        const s = this.lookupSignal(inst, expr.name, localEnv);
        if (!s) return bvAllX(Math.max(1, ctxWidth), false);
        const bv = bvMake(s.v, s.x, s.width, s.signed);
        return ctxWidth > bv.w ? bvResize(bv, ctxWidth, ctxSigned !== null ? ctxSigned : bv.signed) : bv;
      }

      case 'HierIdent': {
        const s = this.lookupSignal(inst, expr.path.join('.'), localEnv);
        if (!s) return bvAllX(Math.max(1, ctxWidth), false);
        const bv = bvMake(s.v, s.x, s.width, s.signed);
        return ctxWidth > bv.w ? bvResize(bv, ctxWidth, ctxSigned !== null ? ctxSigned : bv.signed) : bv;
      }

      case 'BitSelect': {
        // Handle mem[addr][bit]
        if (expr.target.type === 'BitSelect') {
          const elem = this.evalExpr(expr.target, inst, localEnv, 0, null);
          const idxBv = this.evalExpr(expr.index, inst, localEnv, 0, null);
          if (idxBv.x !== 0n) return bvAllX(Math.max(1, ctxWidth), false);
          const pos = bvToNumber(idxBv);
          if (pos < 0 || pos >= elem.w) return bvAllX(Math.max(1, ctxWidth), false);
          const sh = BigInt(pos);
          const bit = bvMake((elem.v >> sh) & 1n, (elem.x >> sh) & 1n, 1, false);
          return ctxWidth > 1 ? bvResize(bit, ctxWidth, false) : bit;
        }

        const name = getRootIdentName(expr.target);
        const sig = name ? this.lookupSignal(inst, name, localEnv) : null;
        const idxBv = this.evalExpr(expr.index, inst, localEnv, 0, null);

        if (sig && sig.isArray) {
          if (idxBv.x !== 0n) return bvAllX(Math.max(sig.width, ctxWidth), false);
          const addr = bvToNumber(idxBv) - sig.arrLo;
          if (addr < 0 || addr >= sig.memV.length) return bvAllX(Math.max(sig.width, ctxWidth), false);
          const elem = bvMake(sig.memV[addr], sig.memX[addr], sig.width, sig.signed);
          return ctxWidth > elem.w ? bvResize(elem, ctxWidth, ctxSigned !== null ? ctxSigned : elem.signed) : elem;
        }

        if (idxBv.x !== 0n) return bvAllX(Math.max(1, ctxWidth), false);
        const baseBv = this.evalExpr(expr.target, inst, localEnv, 0, null);
        const verilogIdx = bvToNumber(idxBv);
        const pos = sig ? this.sigBitPos(sig, verilogIdx) : verilogIdx;
        if (pos < 0 || pos >= baseBv.w) return bvAllX(Math.max(1, ctxWidth), false);
        const sh = BigInt(pos);
        const bit = bvMake((baseBv.v >> sh) & 1n, (baseBv.x >> sh) & 1n, 1, false);
        return ctxWidth > 1 ? bvResize(bit, ctxWidth, false) : bit;
      }

      case 'PartSelect': {
        const msbVal = this.evalConstInt(expr.msb, inst.params, 0);
        const lsbVal = this.evalConstInt(expr.lsb, inst.params, 0);
        const sliceW = Math.abs(msbVal - lsbVal) + 1;
        const baseBv = this.evalExpr(expr.target, inst, localEnv, 0, null);
        const name = (expr.target.type === 'Ident' || expr.target.type === 'HierIdent') ? getRootIdentName(expr.target) : null;
        const sig = name ? this.lookupSignal(inst, name, localEnv) : null;
        const p1 = sig ? this.sigBitPos(sig, msbVal) : msbVal;
        const p2 = sig ? this.sigBitPos(sig, lsbVal) : lsbVal;
        const lo = Math.min(p1, p2);
        const res = this.extractSlice(baseBv, lo, sliceW);
        return ctxWidth > sliceW ? bvResize(res, ctxWidth, false) : res;
      }

      case 'IndexedPartSelect': {
        const sliceW = Math.max(1, this.evalConstInt(expr.widthExpr, inst.params, 1));
        const baseIdxBv = this.evalExpr(expr.base, inst, localEnv, 0, null);
        if (baseIdxBv.x !== 0n) return bvAllX(Math.max(sliceW, ctxWidth), false);
        const baseIdx = bvToNumber(baseIdxBv);
        const loIdx = expr.dir === '+' ? baseIdx : (baseIdx - sliceW + 1);
        const hiIdx = expr.dir === '+' ? (baseIdx + sliceW - 1) : baseIdx;
        const baseBv = this.evalExpr(expr.target, inst, localEnv, 0, null);
        const name = (expr.target.type === 'Ident' || expr.target.type === 'HierIdent') ? getRootIdentName(expr.target) : null;
        const sig = name ? this.lookupSignal(inst, name, localEnv) : null;
        const p1 = sig ? this.sigBitPos(sig, hiIdx) : hiIdx;
        const p2 = sig ? this.sigBitPos(sig, loIdx) : loIdx;
        const res = this.extractSlice(baseBv, Math.min(p1, p2), sliceW);
        return ctxWidth > sliceW ? bvResize(res, ctxWidth, false) : res;
      }

      case 'Concat': {
        let totalW = 0;
        let v = 0n;
        let x = 0n;
        for (const p of expr.parts) {
          const pv = this.evalExpr(p, inst, localEnv, 0, null);
          const sh = BigInt(pv.w);
          v = (v << sh) | (pv.v & bitMask(pv.w));
          x = (x << sh) | (pv.x & bitMask(pv.w));
          totalW += pv.w;
        }
        const res = bvMake(v, x, Math.max(1, totalW), false);
        return ctxWidth > res.w ? bvResize(res, ctxWidth, false) : res;
      }

      case 'Replicate': {
        const count = Math.max(0, this.evalConstInt(expr.count, inst.params, 1));
        if (count === 0) return bvZero(Math.max(1, ctxWidth), false);
        let unitW = 0;
        let uv = 0n;
        let ux = 0n;
        for (const p of expr.parts) {
          const pv = this.evalExpr(p, inst, localEnv, 0, null);
          const sh = BigInt(pv.w);
          uv = (uv << sh) | (pv.v & bitMask(pv.w));
          ux = (ux << sh) | (pv.x & bitMask(pv.w));
          unitW += pv.w;
        }
        let v = 0n;
        let x = 0n;
        const uSh = BigInt(unitW);
        for (let i = 0; i < count; i++) {
          v = (v << uSh) | uv;
          x = (x << uSh) | ux;
        }
        const res = bvMake(v, x, Math.max(1, count * unitW), false);
        return ctxWidth > res.w ? bvResize(res, ctxWidth, false) : res;
      }

      case 'Unary': {
        const op = expr.op;
        if (op === '!') {
          const a = this.evalExpr(expr.operand, inst, localEnv, 0, null);
          const tr = bvTruth(a);
          const res = tr === -1 ? bvAllX(1, false) : tr === 0 ? bvOne(1, false) : bvZero(1, false);
          return ctxWidth > 1 ? bvResize(res, ctxWidth, false) : res;
        }
        if (op === '&' || op === '~&' || op === '|' || op === '~|' || op === '^' || op === '~^' || op === '^~') {
          const a = this.evalExpr(expr.operand, inst, localEnv, 0, null);
          const res = bvReduce(op, a);
          return ctxWidth > 1 ? bvResize(res, ctxWidth, false) : res;
        }
        const w = Math.max(ctxWidth, this.selfWidth(expr.operand, inst, localEnv));
        const isSigned = ctxSigned !== null ? ctxSigned : this.isExprSigned(expr.operand, inst, localEnv);
        const a = bvResize(this.evalExpr(expr.operand, inst, localEnv, w, isSigned), w, isSigned);
        if (op === '+') return a;
        if (op === '~') return bvBitNot(a);
        if (op === '-') {
          if (a.x !== 0n) return bvAllX(w, isSigned);
          return bvMake((-a.v) & bitMask(w), 0n, w, isSigned);
        }
        return a;
      }

      case 'Binary': {
        const op = expr.op;

        // Logical AND / OR
        if (op === '&&' || op === '||') {
          const lt = bvTruth(this.evalExpr(expr.left, inst, localEnv, 0, null));
          if (op === '&&' && lt === 0) return ctxWidth > 1 ? bvZero(ctxWidth, false) : bvZero(1, false);
          if (op === '||' && lt === 1) return ctxWidth > 1 ? bvOne(ctxWidth, false) : bvOne(1, false);
          const rt = bvTruth(this.evalExpr(expr.right, inst, localEnv, 0, null));
          let res;
          if (op === '&&') {
            res = (rt === 0) ? bvZero(1, false) : (lt === 1 && rt === 1) ? bvOne(1, false) : bvAllX(1, false);
          } else {
            res = (rt === 1) ? bvOne(1, false) : (lt === 0 && rt === 0) ? bvZero(1, false) : bvAllX(1, false);
          }
          return ctxWidth > 1 ? bvResize(res, ctxWidth, false) : res;
        }

        // Comparisons & Equality (create their own operand comparison context)
        if (
          op === '==' || op === '!=' || op === '===' || op === '!==' ||
          op === '==?' || op === '!=?' ||
          op === '<' || op === '<=' || op === '>' || op === '>='
        ) {
          const opW = Math.max(this.selfWidth(expr.left, inst, localEnv), this.selfWidth(expr.right, inst, localEnv));
          const opSigned = this.isExprSigned(expr.left, inst, localEnv) && this.isExprSigned(expr.right, inst, localEnv);
          const lv = bvResize(this.evalExpr(expr.left, inst, localEnv, opW, opSigned), opW, opSigned);
          const rv = bvResize(this.evalExpr(expr.right, inst, localEnv, opW, opSigned), opW, opSigned);

          let res;
          if (op === '===' || op === '!==') {
            const eq = (lv.v === rv.v && lv.x === rv.x);
            res = (op === '===' ? eq : !eq) ? bvOne(1, false) : bvZero(1, false);
          } else if (op === '==?' || op === '!=?') {
            // Wildcard equality: x or z in right operand is don't-care
            const careMask = (~rv.x) & bitMask(opW);
            if ((lv.x & careMask) !== 0n) {
              res = bvAllX(1, false);
            } else {
              const eq = ((lv.v & careMask) === (rv.v & careMask));
              res = (op === '==?' ? eq : !eq) ? bvOne(1, false) : bvZero(1, false);
            }
          } else if (lv.x !== 0n || rv.x !== 0n) {
            res = bvAllX(1, false);
          } else if (op === '==' || op === '!=') {
            const eq = lv.v === rv.v;
            res = (op === '==' ? eq : !eq) ? bvOne(1, false) : bvZero(1, false);
          } else {
            const aNum = opSigned ? bvToSignedBigInt(lv) : bvToUnsignedBigInt(lv);
            const bNum = opSigned ? bvToSignedBigInt(rv) : bvToUnsignedBigInt(rv);
            const ok =
              op === '<' ? aNum < bNum :
              op === '<=' ? aNum <= bNum :
              op === '>' ? aNum > bNum : aNum >= bNum;
            res = ok ? bvOne(1, false) : bvZero(1, false);
          }
          return ctxWidth > 1 ? bvResize(res, ctxWidth, false) : res;
        }

        // Shifts: LHS is context-determined, RHS is self-determined unsigned!
        if (op === '<<' || op === '>>' || op === '<<<' || op === '>>>') {
          const w = Math.max(ctxWidth, this.selfWidth(expr.left, inst, localEnv));
          const isSigned = ctxSigned !== null ? ctxSigned : this.isExprSigned(expr.left, inst, localEnv);
          const lv = bvResize(this.evalExpr(expr.left, inst, localEnv, w, isSigned), w, isSigned);
          const rv = this.evalExpr(expr.right, inst, localEnv, 0, false);
          if (rv.x !== 0n) return bvAllX(w, isSigned);
          const amt = Number(rv.v & bitMask(rv.w));
          const m = bitMask(w);
          if (amt <= 0) return lv;

          if (op === '<<' || op === '<<<') {
            if (amt >= w) return bvZero(w, isSigned);
            const sh = BigInt(amt);
            return bvMake((lv.v << sh) & m, (lv.x << sh) & m, w, isSigned);
          }
          if (op === '>>' || (op === '>>>' && !isSigned)) {
            if (amt >= w) return bvZero(w, isSigned);
            const sh = BigInt(amt);
            return bvMake((lv.v >> sh) & m, (lv.x >> sh) & m, w, isSigned);
          }
          // Signed arithmetic right shift (>>>)
          const msbSh = BigInt(w - 1);
          const msbV = (lv.v >> msbSh) & 1n;
          const msbX = (lv.x >> msbSh) & 1n;
          if (amt >= w) {
            return bvMake(msbV ? m : 0n, msbX ? m : 0n, w, true);
          }
          const sh = BigInt(amt);
          const fillMask = m ^ bitMask(w - amt);
          const newV = ((lv.v >> sh) | (msbV ? fillMask : 0n)) & m;
          const newX = ((lv.x >> sh) | (msbX ? fillMask : 0n)) & m;
          return bvMake(newV, newX, w, true);
        }

        // Power **
        if (op === '**') {
          const w = Math.max(ctxWidth, this.selfWidth(expr.left, inst, localEnv));
          const isSigned = ctxSigned !== null ? ctxSigned : this.isExprSigned(expr.left, inst, localEnv);
          const lv = bvResize(this.evalExpr(expr.left, inst, localEnv, w, isSigned), w, isSigned);
          const rv = this.evalExpr(expr.right, inst, localEnv, 0, null);
          if (lv.x !== 0n || rv.x !== 0n) return bvAllX(w, isSigned);
          const base = isSigned ? bvToSignedBigInt(lv) : bvToUnsignedBigInt(lv);
          const exp = rv.signed ? bvToSignedBigInt(rv) : bvToUnsignedBigInt(rv);
          if (exp < 0n) return bvZero(w, isSigned);
          if (exp === 0n) return bvOne(w, isSigned);
          if (exp > 1024n) return bvMake(0n, 0n, w, isSigned);
          return bvMake((base ** exp) & bitMask(w), 0n, w, isSigned);
        }

        // Arithmetic & Bitwise binary operators (context-determined width & signedness)
        const w = Math.max(ctxWidth, this.selfWidth(expr.left, inst, localEnv), this.selfWidth(expr.right, inst, localEnv));
        const isSigned = ctxSigned !== null
          ? ctxSigned
          : (this.isExprSigned(expr.left, inst, localEnv) && this.isExprSigned(expr.right, inst, localEnv));
        const lv = bvResize(this.evalExpr(expr.left, inst, localEnv, w, isSigned), w, isSigned);
        const rv = bvResize(this.evalExpr(expr.right, inst, localEnv, w, isSigned), w, isSigned);

        if (op === '&') return bvBitAnd(lv, rv, w, isSigned);
        if (op === '|') return bvBitOr(lv, rv, w, isSigned);
        if (op === '^') return bvBitXor(lv, rv, w, isSigned);
        if (op === '~^' || op === '^~') return bvBitXnor(lv, rv, w, isSigned);

        // Arithmetic (+, -, *, /, %): any X/Z in either operand -> whole result is all X!
        if (lv.x !== 0n || rv.x !== 0n) return bvAllX(w, isSigned);
        const m = bitMask(w);
        if (op === '+') return bvMake((lv.v + rv.v) & m, 0n, w, isSigned);
        if (op === '-') return bvMake((lv.v - rv.v) & m, 0n, w, isSigned);
        if (op === '*') return bvMake((lv.v * rv.v) & m, 0n, w, isSigned);
        if (op === '/' || op === '%') {
          const aNum = isSigned ? bvToSignedBigInt(lv) : bvToUnsignedBigInt(lv);
          const bNum = isSigned ? bvToSignedBigInt(rv) : bvToUnsignedBigInt(rv);
          if (bNum === 0n) return bvAllX(w, isSigned);
          const out = op === '/' ? (aNum / bNum) : (aNum % bNum);
          return bvMake(out & m, 0n, w, isSigned);
        }
        return bvAllX(w, isSigned);
      }

      case 'Ternary': {
        const condBv = this.evalExpr(expr.cond, inst, localEnv, 0, null);
        const tr = bvTruth(condBv);
        const w = Math.max(ctxWidth, this.selfWidth(expr.thenExpr, inst, localEnv), this.selfWidth(expr.elseExpr, inst, localEnv));
        const isSigned = ctxSigned !== null
          ? ctxSigned
          : (this.isExprSigned(expr.thenExpr, inst, localEnv) && this.isExprSigned(expr.elseExpr, inst, localEnv));

        if (tr === 1) {
          return bvResize(this.evalExpr(expr.thenExpr, inst, localEnv, w, isSigned), w, isSigned);
        }
        if (tr === 0) {
          return bvResize(this.evalExpr(expr.elseExpr, inst, localEnv, w, isSigned), w, isSigned);
        }
        // IEEE-1364 X-merging when selector is x/z
        const tv = bvResize(this.evalExpr(expr.thenExpr, inst, localEnv, w, isSigned), w, isSigned);
        const fv = bvResize(this.evalExpr(expr.elseExpr, inst, localEnv, w, isSigned), w, isSigned);
        const m = bitMask(w);
        const sameKnown = (~(tv.x ^ fv.x)) & (~(tv.v ^ fv.v)) & (~tv.x) & m;
        return bvMake(tv.v & sameKnown, (~sameKnown) & m, w, isSigned);
      }

      case 'SysFunc':
        return this.evalSysFunc(expr, inst, localEnv, ctxWidth);

      case 'FuncCall':
        return this.evalUserFunc(expr, inst, localEnv, ctxWidth);

      default:
        return bvZero(Math.max(1, ctxWidth), false);
    }
  }

  extractSlice(baseBv, loPos, sliceW) {
    if (loPos >= 0 && loPos + sliceW <= baseBv.w) {
      const sh = BigInt(loPos);
      const m = bitMask(sliceW);
      return bvMake((baseBv.v >> sh) & m, (baseBv.x >> sh) & m, sliceW, false);
    }
    // Partial out-of-bounds: fill out-of-bounds bits with 'x'
    let v = 0n;
    let x = 0n;
    for (let i = 0; i < sliceW; i++) {
      const p = loPos + i;
      if (p < 0 || p >= baseBv.w) {
        x |= (1n << BigInt(i));
      } else {
        const sh = BigInt(p);
        v |= (((baseBv.v >> sh) & 1n) << BigInt(i));
        x |= (((baseBv.x >> sh) & 1n) << BigInt(i));
      }
    }
    return bvMake(v, x, sliceW, false);
  }

  evalSysFunc(expr, inst, localEnv, ctxWidth) {
    const name = expr.name;
    if (name === '$time' || name === '$stime') {
      const t = Math.round(this.currentTime / this.unitScale);
      return bvFromInt(t, Math.max(name === '$stime' ? 32 : 64, ctxWidth), false);
    }
    if (name === '$realtime') {
      const t = Math.round(this.currentTime / this.unitScale);
      return bvFromInt(t, Math.max(64, ctxWidth), false);
    }
    if (name === '$signed') {
      const inner = this.evalExpr(expr.args[0], inst, localEnv, 0, null);
      const res = { ...inner, signed: true };
      return ctxWidth > res.w ? bvResize(res, ctxWidth, true) : res;
    }
    if (name === '$unsigned') {
      const inner = this.evalExpr(expr.args[0], inst, localEnv, 0, null);
      const res = { ...inner, signed: false };
      return ctxWidth > res.w ? bvResize(res, ctxWidth, false) : res;
    }
    if (name === '$clog2') {
      const arg = this.evalExpr(expr.args[0], inst, localEnv, 0, null);
      if (arg.x !== 0n) return bvAllX(Math.max(32, ctxWidth), true);
      const val = Number(bvToUnsignedBigInt(arg));
      const c2 = val <= 1 ? 0 : Math.ceil(Math.log2(val));
      return bvFromInt(c2, Math.max(32, ctxWidth), true);
    }
    if (name === '$random' || name === '$urandom' || name === '$urandom_range') {
      if (expr.args.length > 0 && name === '$random') {
        const seedBv = this.evalExpr(expr.args[0], inst, localEnv, 0, null);
        if (seedBv.x === 0n) this.prngState = Number(seedBv.v & 0xffffffffn) || 1;
      }
      // xorshift32
      let s = this.prngState | 0;
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      this.prngState = s || 0x9e3779b9;
      if (name === '$urandom_range' && expr.args.length >= 1) {
        const hi = Math.max(0, bvToNumber(this.evalExpr(expr.args[0], inst, localEnv, 0, null)) || 0);
        const lo = expr.args.length >= 2 ? Math.max(0, bvToNumber(this.evalExpr(expr.args[1], inst, localEnv, 0, null)) || 0) : 0;
        const mn = Math.min(lo, hi);
        const mx = Math.max(lo, hi);
        const span = mx - mn + 1;
        const val = mn + ((this.prngState >>> 0) % span);
        return bvFromInt(val, Math.max(32, ctxWidth), false);
      }
      return bvFromInt(name === '$urandom' ? (this.prngState >>> 0) : this.prngState, Math.max(32, ctxWidth), name === '$random');
    }
    if (name === '$bits') {
      const w = expr.args[0] ? this.selfWidth(expr.args[0], inst, localEnv) : 0;
      return bvFromInt(w, Math.max(32, ctxWidth), true);
    }
    return bvZero(Math.max(32, ctxWidth), true);
  }

  evalUserFunc(expr, inst, localEnv, ctxWidth) {
    const fn = inst.functions.get(expr.name);
    if (!fn) return bvAllX(Math.max(1, ctxWidth), false);
    const fnEnv = new Map(localEnv || []);
    const retRange = fn.range ? this.resolveRange(fn.range, inst.params) : { width: 1, msb: 0, lsb: 0 };
    const retSig = {
      id: -1, name: fn.name, scope: inst.fullPath, fullName: fn.name, kind: 'reg',
      width: retRange.width, msb: retRange.msb, lsb: retRange.lsb, signed: fn.signed,
      v: 0n, x: bitMask(retRange.width), isArray: false,
      portProcs: new Set(), combProcs: new Set(), posedgeProcs: new Set(), negedgeProcs: new Set(), anyedgeProcs: new Set(),
      vcdTracked: false
    };
    fnEnv.set(fn.name, retSig);

    // Bind formal args
    for (let i = 0; i < fn.args.length; i++) {
      const a = fn.args[i];
      const ar = a.range ? this.resolveRange(a.range, inst.params) : { width: 1, msb: 0, lsb: 0 };
      const argVal = expr.args[i] ? this.evalExpr(expr.args[i], inst, localEnv, ar.width, null) : bvAllX(ar.width, a.signed);
      const resized = bvResize(argVal, ar.width, a.signed);
      fnEnv.set(a.name, {
        id: -1, name: a.name, scope: inst.fullPath, fullName: a.name, kind: 'reg',
        width: ar.width, msb: ar.msb, lsb: ar.lsb, signed: a.signed,
        v: resized.v, x: resized.x, isArray: false,
        portProcs: new Set(), combProcs: new Set(), posedgeProcs: new Set(), negedgeProcs: new Set(), anyedgeProcs: new Set(),
        vcdTracked: false
      });
    }

    // Bind locals
    this.initLocalVars(fn.locals, inst, fnEnv);

    // Execute body synchronously
    const retCtrl = { returned: false, value: null };
    this.execStmtSync(fn.body, inst, fnEnv, retCtrl);
    const result = retCtrl.returned && retCtrl.value
      ? bvResize(retCtrl.value, retSig.width, fn.signed)
      : bvMake(retSig.v, retSig.x, retSig.width, fn.signed);
    return ctxWidth > result.w ? bvResize(result, ctxWidth, fn.signed) : result;
  }

  initLocalVars(decls, inst, env) {
    for (const d of decls || []) {
      if (d.type === 'ParamDecl') {
        let val = this.evalConstExpr(d.init, inst.params);
        if (d.range) val = bvResize(val, this.resolveRange(d.range, inst.params).width, d.signed);
        env.set(`__param_${d.name}`, val);
      } else if (d.type === 'VarDecl') {
        const isInt = d.kind === 'integer' || d.kind === 'int' || d.kind === 'time';
        const r = d.range ? this.resolveRange(d.range, inst.params) : (isInt ? { width: 32, msb: 31, lsb: 0 } : { width: 1, msb: 0, lsb: 0 });
        let v = 0n;
        let x = bitMask(r.width);
        if (d.init) {
          const iv = bvResize(this.evalExpr(d.init, inst, env, r.width, null), r.width, d.signed || isInt);
          v = iv.v; x = iv.x;
        }
        env.set(d.name, {
          id: -1, name: d.name, scope: inst.fullPath, fullName: d.name, kind: 'reg',
          width: r.width, msb: r.msb, lsb: r.lsb, signed: d.signed || isInt,
          v, x, isArray: false,
          portProcs: new Set(), combProcs: new Set(), posedgeProcs: new Set(), negedgeProcs: new Set(), anyedgeProcs: new Set(),
          vcdTracked: false
        });
      }
    }
  }

  evalDelayTicks(delayExpr, inst, localEnv) {
    if (!delayExpr) return 0;
    if (delayExpr.type === 'Real') {
      return Math.max(0, Math.round(delayExpr.value * this.unitScale));
    }
    const bv = this.evalExpr(delayExpr, inst, localEnv, 0, null);
    const n = bvToNumber(bv);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n * this.unitScale);
  }

  matchCaseBranch(kind, selBv, itemBv) {
    const w = Math.max(selBv.w, itemBv.w);
    const s = bvResize(selBv, w, false);
    const it = bvResize(itemBv, w, false);
    const m = bitMask(w);
    if (kind === 'case') {
      return s.v === it.v && s.x === it.x;
    }
    if (kind === 'casez') {
      // z bits (x=1, v=1) in either sel or item are don't-care
      const sZ = s.x & s.v;
      const iZ = it.x & it.v;
      const care = (~(sZ | iZ)) & m;
      return ((s.v & care) === (it.v & care)) && ((s.x & care) === (it.x & care));
    }
    // casex: x or z bits (x=1) in either sel or item are don't-care
    const care = (~(s.x | it.x)) & m;
    return ((s.v & care) === (it.v & care));
  }

  // ---- Fast Synchronous Statement Executor (for RTL always @(*) / always @(posedge clk) & functions) ----

  execStmtSync(stmt, inst, localEnv, retCtrl = null) {
    if (!stmt || this.finished || (retCtrl && retCtrl.returned)) return;

    switch (stmt.type) {
      case 'Empty':
        return;

      case 'Block': {
        let env = localEnv;
        if (stmt.locals && stmt.locals.length > 0) {
          env = new Map(localEnv || []);
          this.initLocalVars(stmt.locals, inst, env);
        }
        for (let i = 0; i < stmt.stmts.length; i++) {
          this.execStmtSync(stmt.stmts[i], inst, env, retCtrl);
          if (this.finished || (retCtrl && retCtrl.returned)) return;
        }
        return;
      }

      case 'If': {
        const cond = this.evalExpr(stmt.cond, inst, localEnv, 0, null);
        if (bvTruth(cond) === 1) {
          this.execStmtSync(stmt.thenBranch, inst, localEnv, retCtrl);
        } else if (stmt.elseBranch) {
          this.execStmtSync(stmt.elseBranch, inst, localEnv, retCtrl);
        }
        return;
      }

      case 'Case': {
        const sel = this.evalExpr(stmt.expr, inst, localEnv, 0, null);
        for (let i = 0; i < stmt.branches.length; i++) {
          const br = stmt.branches[i];
          for (let j = 0; j < br.items.length; j++) {
            const itemBv = this.evalExpr(br.items[j], inst, localEnv, 0, null);
            if (this.matchCaseBranch(stmt.kind, sel, itemBv)) {
              this.execStmtSync(br.stmt, inst, localEnv, retCtrl);
              return;
            }
          }
        }
        if (stmt.defaultBranch) {
          this.execStmtSync(stmt.defaultBranch, inst, localEnv, retCtrl);
        }
        return;
      }

      case 'BlockingAssign': {
        const lhsW = this.getLhsWidth(stmt.lhs, inst, localEnv);
        const val = this.evalExpr(stmt.rhs, inst, localEnv, lhsW, null);
        this.writeLhs(stmt.lhs, val, inst, localEnv, this.currentProcess);
        return;
      }

      case 'NonBlockingAssign': {
        const lhsW = this.getLhsWidth(stmt.lhs, inst, localEnv);
        const val = this.evalExpr(stmt.rhs, inst, localEnv, lhsW, null);
        const targets = this.resolveLhsTargets(stmt.lhs, inst, localEnv);
        this.nbaQueue.push({ targets, val });
        return;
      }

      case 'For': {
        if (stmt.init) this.execStmtSync(stmt.init, inst, localEnv, retCtrl);
        let guard = 0;
        while (!this.finished && !(retCtrl && retCtrl.returned) && guard++ < 65536) {
          if (bvTruth(this.evalExpr(stmt.cond, inst, localEnv, 0, null)) !== 1) break;
          this.execStmtSync(stmt.body, inst, localEnv, retCtrl);
          if (stmt.step) this.execStmtSync(stmt.step, inst, localEnv, retCtrl);
        }
        return;
      }

      case 'While': {
        let guard = 0;
        while (!this.finished && !(retCtrl && retCtrl.returned) && guard++ < 65536) {
          if (bvTruth(this.evalExpr(stmt.cond, inst, localEnv, 0, null)) !== 1) break;
          this.execStmtSync(stmt.body, inst, localEnv, retCtrl);
        }
        return;
      }

      case 'Repeat': {
        const cnt = Math.min(65536, Math.max(0, bvToNumber(this.evalExpr(stmt.count, inst, localEnv, 0, null)) || 0));
        for (let k = 0; k < cnt; k++) {
          if (this.finished || (retCtrl && retCtrl.returned)) break;
          this.execStmtSync(stmt.body, inst, localEnv, retCtrl);
        }
        return;
      }

      case 'SysCall':
        this.execSysCall(stmt, inst, localEnv);
        return;

      case 'Return':
        if (retCtrl) {
          retCtrl.returned = true;
          retCtrl.value = stmt.expr ? this.evalExpr(stmt.expr, inst, localEnv, 0, null) : bvZero(1, false);
        }
        return;

      default:
        return;
    }
  }

  // ---- Generator Statement Executor (for initial, always #delay, tasks, @events inside loops) ----

  *execStmtGen(stmt, inst, localEnv) {
    if (!stmt || this.finished) return;

    switch (stmt.type) {
      case 'Empty':
        return;

      case 'DelayStmt': {
        const ticks = this.evalDelayTicks(stmt.delay, inst, localEnv);
        yield { type: 'delay', ticks };
        if (this.finished) return;
        yield* this.execStmtGen(stmt.stmt, inst, localEnv);
        return;
      }

      case 'EventStmt': {
        if (stmt.event.star) {
          yield { type: 'event', star: true, specs: [] };
        } else {
          const specs = [];
          for (const item of stmt.event.list) {
            const name = getRootIdentName(item.expr);
            const sig = name ? this.lookupSignal(inst, name, localEnv) : null;
            if (sig) specs.push({ sig, edge: item.edge });
          }
          yield { type: 'event', star: false, specs };
        }
        if (this.finished) return;
        yield* this.execStmtGen(stmt.stmt, inst, localEnv);
        return;
      }

      case 'Wait': {
        let guard = 0;
        while (!this.finished && bvTruth(this.evalExpr(stmt.cond, inst, localEnv, 0, null)) !== 1 && guard++ < 10000) {
          const reads = new Set();
          collectExprReadNames(stmt.cond, reads);
          const specs = [];
          for (const rName of reads) {
            const sig = this.lookupSignal(inst, rName, localEnv);
            if (sig) specs.push({ sig, edge: 'any' });
          }
          if (specs.length === 0) break;
          yield { type: 'event', star: false, specs };
        }
        if (!this.finished) yield* this.execStmtGen(stmt.body, inst, localEnv);
        return;
      }

      case 'Block': {
        let env = localEnv;
        if (stmt.locals && stmt.locals.length > 0) {
          env = new Map(localEnv || []);
          this.initLocalVars(stmt.locals, inst, env);
        }
        for (let i = 0; i < stmt.stmts.length; i++) {
          yield* this.execStmtGen(stmt.stmts[i], inst, env);
          if (this.finished) return;
        }
        return;
      }

      case 'If': {
        const cond = this.evalExpr(stmt.cond, inst, localEnv, 0, null);
        if (bvTruth(cond) === 1) {
          yield* this.execStmtGen(stmt.thenBranch, inst, localEnv);
        } else if (stmt.elseBranch) {
          yield* this.execStmtGen(stmt.elseBranch, inst, localEnv);
        }
        return;
      }

      case 'Case': {
        const sel = this.evalExpr(stmt.expr, inst, localEnv, 0, null);
        for (let i = 0; i < stmt.branches.length; i++) {
          const br = stmt.branches[i];
          for (let j = 0; j < br.items.length; j++) {
            const itemBv = this.evalExpr(br.items[j], inst, localEnv, 0, null);
            if (this.matchCaseBranch(stmt.kind, sel, itemBv)) {
              yield* this.execStmtGen(br.stmt, inst, localEnv);
              return;
            }
          }
        }
        if (stmt.defaultBranch) {
          yield* this.execStmtGen(stmt.defaultBranch, inst, localEnv);
        }
        return;
      }

      case 'For': {
        if (stmt.init) yield* this.execStmtGen(stmt.init, inst, localEnv);
        let zeroTimeGuard = 0;
        let lastT = this.currentTime;
        while (!this.finished) {
          if (bvTruth(this.evalExpr(stmt.cond, inst, localEnv, 0, null)) !== 1) break;
          yield* this.execStmtGen(stmt.body, inst, localEnv);
          if (this.finished) break;
          if (stmt.step) yield* this.execStmtGen(stmt.step, inst, localEnv);
          if (this.currentTime === lastT) {
            if (++zeroTimeGuard > 65536) break;
          } else {
            lastT = this.currentTime;
            zeroTimeGuard = 0;
          }
        }
        return;
      }

      case 'While': {
        let zeroTimeGuard = 0;
        let lastT = this.currentTime;
        while (!this.finished) {
          if (bvTruth(this.evalExpr(stmt.cond, inst, localEnv, 0, null)) !== 1) break;
          yield* this.execStmtGen(stmt.body, inst, localEnv);
          if (this.currentTime === lastT) {
            if (++zeroTimeGuard > 65536) break;
          } else {
            lastT = this.currentTime;
            zeroTimeGuard = 0;
          }
        }
        return;
      }

      case 'Repeat': {
        const cnt = Math.max(0, bvToNumber(this.evalExpr(stmt.count, inst, localEnv, 0, null)) || 0);
        for (let k = 0; k < cnt && !this.finished; k++) {
          yield* this.execStmtGen(stmt.body, inst, localEnv);
        }
        return;
      }

      case 'Forever': {
        let zeroTimeGuard = 0;
        let lastT = this.currentTime;
        while (!this.finished) {
          yield* this.execStmtGen(stmt.body, inst, localEnv);
          if (this.currentTime === lastT) {
            if (++zeroTimeGuard > 10000) {
              this.messages.push({
                severity: 'WARNING',
                code: 'XSIM 43-3225',
                message: `Zero-delay 'forever' loop aborted safely in '${inst.fullPath}'.`
              });
              break;
            }
          } else {
            lastT = this.currentTime;
            zeroTimeGuard = 0;
          }
        }
        return;
      }

      case 'BlockingAssign': {
        const lhsW = this.getLhsWidth(stmt.lhs, inst, localEnv);
        const val = this.evalExpr(stmt.rhs, inst, localEnv, lhsW, null);
        if (stmt.delay) {
          const ticks = this.evalDelayTicks(stmt.delay, inst, localEnv);
          yield { type: 'delay', ticks };
          if (this.finished) return;
        }
        this.writeLhs(stmt.lhs, val, inst, localEnv, this.currentProcess);
        return;
      }

      case 'NonBlockingAssign': {
        const lhsW = this.getLhsWidth(stmt.lhs, inst, localEnv);
        const val = this.evalExpr(stmt.rhs, inst, localEnv, lhsW, null);
        const targets = this.resolveLhsTargets(stmt.lhs, inst, localEnv);
        if (stmt.delay) {
          const ticks = this.evalDelayTicks(stmt.delay, inst, localEnv);
          if (ticks > 0) {
            this.scheduleAt(this.currentTime + ticks, () => {
              this.nbaQueue.push({ targets, val });
            });
            return;
          }
        }
        this.nbaQueue.push({ targets, val });
        return;
      }

      case 'TaskCall': {
        const task = inst.tasks.get(stmt.name);
        if (!task) return;
        const taskEnv = new Map(localEnv || []);
        const outBindings = [];
        for (let i = 0; i < task.args.length; i++) {
          const a = task.args[i];
          const ar = a.range ? this.resolveRange(a.range, inst.params) : { width: 1, msb: 0, lsb: 0 };
          let v = 0n;
          let x = bitMask(ar.width);
          if ((a.dir === 'input' || a.dir === 'inout') && stmt.args[i]) {
            const av = bvResize(this.evalExpr(stmt.args[i], inst, localEnv, ar.width, null), ar.width, a.signed);
            v = av.v; x = av.x;
          }
          const localSig = {
            id: -1, name: a.name, scope: inst.fullPath, fullName: a.name, kind: 'reg',
            width: ar.width, msb: ar.msb, lsb: ar.lsb, signed: a.signed,
            v, x, isArray: false,
            portProcs: new Set(), combProcs: new Set(), posedgeProcs: new Set(), negedgeProcs: new Set(), anyedgeProcs: new Set(),
            vcdTracked: false
          };
          taskEnv.set(a.name, localSig);
          if ((a.dir === 'output' || a.dir === 'inout') && stmt.args[i]) {
            outBindings.push({ lhs: stmt.args[i], sig: localSig });
          }
        }
        this.initLocalVars(task.locals, inst, taskEnv);
        yield* this.execStmtGen(task.body, inst, taskEnv);
        for (const b of outBindings) {
          this.writeLhs(b.lhs, bvMake(b.sig.v, b.sig.x, b.sig.width, b.sig.signed), inst, localEnv, this.currentProcess);
        }
        return;
      }

      case 'SysCall':
        this.execSysCall(stmt, inst, localEnv);
        return;

      default:
        return;
    }
  }

  // ---- System Tasks ($display, $write, $monitor, $strobe, $dumpvars, $readmemh, $finish, ...) ----

  formatDisplayArgs(args, inst, localEnv) {
    let out = '';
    let i = 0;
    while (i < args.length) {
      const arg = args[i++];
      if (!arg) {
        out += ' ';
        continue;
      }
      if (arg.type === 'String') {
        const fmt = arg.value;
        let k = 0;
        while (k < fmt.length) {
          if (fmt[k] === '%' && k + 1 < fmt.length) {
            if (fmt[k + 1] === '%') {
              out += '%';
              k += 2;
              continue;
            }
            const specMatch = fmt.slice(k + 1).match(/^(-?0?)(\d*)(?:\.(\d+))?([dDhHxXbBoOsStTmMcCfFgGeE])/);
            if (specMatch) {
              const flag = specMatch[1];
              const minWidthStr = specMatch[2];
              const spec = specMatch[4].toLowerCase();
              k += 1 + specMatch[0].length;

              if (spec === 'm') {
                out += inst.fullPath;
                continue;
              }
              const valExpr = i < args.length ? args[i++] : null;
              if (!valExpr) {
                out += '';
                continue;
              }
              if (spec === 's' && valExpr.type === 'String') {
                out += valExpr.value;
                continue;
              }
              const bv = this.evalExpr(valExpr, inst, localEnv, 0, null);
              out += this.formatBitVecSpec(bv, spec, flag, minWidthStr, valExpr);
              continue;
            }
          }
          out += fmt[k++];
        }
      } else {
        const bv = this.evalExpr(arg, inst, localEnv, 0, null);
        out += this.formatBitVecSpec(bv, 'd', '', '', arg);
      }
    }
    return out;
  }

  formatBitVecSpec(bv, spec, flag, minWidthStr, exprNode) {
    const zeroStrip = (flag === '0' && minWidthStr === '');
    const zeroPad = flag.includes('0') && minWidthStr !== '';
    const minW = minWidthStr ? parseInt(minWidthStr, 10) : null;
    const m = bitMask(bv.w);

    if (spec === 't') {
      const tVal = (bv.x === 0n) ? Number(bvToUnsignedBigInt(bv)) : Math.round(this.currentTime / this.unitScale);
      const s = String(tVal);
      return minW ? s.padStart(minW, zeroPad ? '0' : ' ') : s;
    }
    if (spec === 'c') {
      const code = bv.x === 0n ? Number(bv.v & 0xffn) : 63;
      return String.fromCharCode(code);
    }
    if (spec === 's') {
      const s = bvToAsciiString(bv);
      return minW ? s.padStart(minW, ' ') : s;
    }
    if (spec === 'b') {
      let s = bvToBitString(bv);
      if (zeroStrip) s = s.replace(/^0+(?=.)/, '');
      else if (minW && s.length < minW) s = s.padStart(minW, zeroPad ? '0' : '0');
      return s;
    }
    if (spec === 'h' || spec === 'x') {
      const bits = bvToBitString(bv);
      const rem = bits.length % 4;
      const padded = rem === 0 ? bits : (bits[0] === 'x' || bits[0] === 'z' ? bits[0] : '0').repeat(4 - rem) + bits;
      let hex = '';
      for (let i = 0; i < padded.length; i += 4) {
        const nib = padded.slice(i, i + 4);
        if (nib === 'xxxx') hex += 'x';
        else if (nib === 'zzzz') hex += 'z';
        else if (nib.includes('x')) hex += 'X';
        else if (nib.includes('z')) hex += 'Z';
        else hex += parseInt(nib, 2).toString(16);
      }
      if (zeroStrip) {
        hex = hex.replace(/^0+(?=.)/, '');
      } else if (minW !== null) {
        if (hex.length > minW && /^0+/.test(hex)) {
          hex = hex.replace(/^0+/, '').padStart(minW, '0');
        } else if (hex.length < minW) {
          hex = hex.padStart(minW, zeroPad ? '0' : ' ');
        }
      }
      return hex;
    }
    if (spec === 'o') {
      const bits = bvToBitString(bv);
      const rem = bits.length % 3;
      const padded = rem === 0 ? bits : '0'.repeat(3 - rem) + bits;
      let oct = '';
      for (let i = 0; i < padded.length; i += 3) {
        const grp = padded.slice(i, i + 3);
        if (grp === 'xxx') oct += 'x';
        else if (grp === 'zzz') oct += 'z';
        else if (grp.includes('x')) oct += 'X';
        else if (grp.includes('z')) oct += 'Z';
        else oct += parseInt(grp, 2).toString(8);
      }
      if (zeroStrip) oct = oct.replace(/^0+(?=.)/, '');
      else if (minW !== null && oct.length < minW) oct = oct.padStart(minW, zeroPad ? '0' : ' ');
      return oct;
    }
    if (spec === 'f' || spec === 'g' || spec === 'e') {
      const n = bvToNumber(bv);
      return Number.isFinite(n) ? String(n) : 'x';
    }
    // Decimal (%d)
    if (bv.x !== 0n) {
      const allX = bv.x === m && bv.v === 0n;
      const allZ = bv.x === m && bv.v === m;
      const s = allX ? 'x' : allZ ? 'z' : (bv.v & bv.x) === bv.x ? 'Z' : 'X';
      return minW ? s.padStart(minW, ' ') : s;
    }
    const num = bv.signed ? bvToSignedBigInt(bv) : bvToUnsignedBigInt(bv);
    const s = num.toString(10);
    if (zeroStrip) return s;
    if (minW !== null && s.length < minW) {
      return s.padStart(minW, zeroPad ? '0' : ' ');
    }
    return s;
  }

  emitConsoleText(text, appendNewline) {
    const combined = this.writeLineBuf + text;
    if (appendNewline) {
      const parts = combined.split(/\r?\n/);
      for (const line of parts) this.consoleOutput.push(line);
      this.writeLineBuf = '';
    } else {
      const parts = combined.split(/\r?\n/);
      for (let i = 0; i < parts.length - 1; i++) {
        this.consoleOutput.push(parts[i]);
      }
      this.writeLineBuf = parts[parts.length - 1];
    }
  }

  execSysCall(stmt, inst, localEnv) {
    const name = stmt.name;
    const args = stmt.args || [];

    if (name === '$display' || name === '$displayb' || name === '$displayh' || name === '$displayo') {
      this.emitConsoleText(this.formatDisplayArgs(args, inst, localEnv), true);
      return;
    }
    if (name === '$write' || name === '$writeb' || name === '$writeh' || name === '$writeo') {
      this.emitConsoleText(this.formatDisplayArgs(args, inst, localEnv), false);
      return;
    }
    if (name === '$strobe') {
      this.strobeQueue.push(() => {
        this.emitConsoleText(this.formatDisplayArgs(args, inst, localEnv), true);
      });
      return;
    }
    if (name === '$monitor') {
      const watchedSignals = new Set();
      for (const a of args) {
        const names = new Set();
        collectExprReadNames(a, names);
        for (const n of names) {
          const sig = this.lookupSignal(inst, n, localEnv);
          if (sig) watchedSignals.add(sig);
        }
      }
      this.monitorEntry = { args, inst, localEnv, watchedSignals };
      this.monitorDirty = true;
      return;
    }
    if (name === '$monitoroff') {
      this.monitorEntry = null;
      return;
    }
    if (name === '$finish' || name === '$stop') {
      this.finished = true;
      this.stopReason = name;
      return;
    }
    if (name === '$dumpfile') {
      if (args[0] && args[0].type === 'String') {
        this.vcdDumpFile = args[0].value;
      }
      return;
    }
    if (name === '$dumpvars') {
      this.vcdDumpExplicit = true;
      this.vcdDumpEnabled = true;
      const depth = args.length > 0 && args[0] ? Math.max(0, bvToNumber(this.evalExpr(args[0], inst, localEnv, 0, null)) || 0) : 0;
      if (args.length <= 1) {
        this.enableVcdForInstance(this.rootInstance, depth);
      } else {
        for (let i = 1; i < args.length; i++) {
          const targetName = getRootIdentName(args[i]);
          if (!targetName) continue;
          const targetInst = this.instancesByPath.get(targetName) ||
            this.instancesByPath.get(`${inst.fullPath}.${targetName}`) ||
            (targetName === inst.name ? inst : null);
          if (targetInst) {
            this.enableVcdForInstance(targetInst, depth);
          } else {
            const sig = this.lookupSignal(inst, targetName, localEnv);
            if (sig && !sig.isArray) {
              sig.vcdTracked = true;
              this.vcdDirtySignals.add(sig);
            }
          }
        }
      }
      return;
    }
    if (name === '$readmemh' || name === '$readmemb') {
      this.execReadMem(name === '$readmemh' ? 16 : 2, args, inst, localEnv);
      return;
    }
  }

  enableVcdForInstance(inst, maxDepth = 0, curDepth = 1) {
    if (!inst) return;
    for (const sig of inst.signals.values()) {
      if (!sig.isArray) {
        sig.vcdTracked = true;
        this.vcdDirtySignals.add(sig);
      }
    }
    if (maxDepth === 0 || curDepth < maxDepth) {
      for (const child of inst.children.values()) {
        this.enableVcdForInstance(child, maxDepth, curDepth + 1);
      }
    }
  }

  execReadMem(radix, args, inst, localEnv) {
    if (args.length < 2 || !args[0] || args[0].type !== 'String') return;
    const filename = args[0].value.replace(/\\/g, '/');
    const memName = getRootIdentName(args[1]);
    const memSig = memName ? this.lookupSignal(inst, memName, localEnv) : null;
    if (!memSig || !memSig.isArray) return;

    const base = filename.split('/').pop();
    const fileObj = this.rawFiles.find((f) => f.path === filename || f.path.endsWith('/' + filename) || f.path.split('/').pop() === base);
    if (!fileObj) return;

    const startAddr = args[2] ? bvToNumber(this.evalExpr(args[2], inst, localEnv, 0, null)) : memSig.arrLo;
    const clean = stripCommentsPreserveLines(fileObj.content);
    const tokens = clean.split(/\s+/).filter(Boolean);
    let addr = Number.isFinite(startAddr) ? startAddr : memSig.arrLo;
    for (const tok of tokens) {
      if (tok.startsWith('@')) {
        addr = parseInt(tok.slice(1), 16);
        continue;
      }
      const idx = addr - memSig.arrLo;
      if (idx >= 0 && idx < memSig.memV.length) {
        const prefix = radix === 16 ? `${memSig.width}'h${tok}` : `${memSig.width}'b${tok}`;
        const bv = parseVerilogNumber(prefix);
        memSig.memV[idx] = bv.v;
        memSig.memX[idx] = bv.x;
      }
      addr++;
    }
  }

  // ---- Main Simulation Loop ----

  runDeclarationInitializers(inst) {
    for (const init of inst.declInits) {
      const lhsW = this.getLhsWidth(init.lhs, inst, null);
      const val = this.evalExpr(init.rhs, inst, null, lhsW, null);
      this.writeLhs(init.lhs, val, inst, null, null);
    }
    for (const child of inst.children.values()) {
      this.runDeclarationInitializers(child);
    }
  }

  flushVcdAt(time) {
    if (!this.vcdDumpEnabled || this.vcdDirtySignals.size === 0) return;
    for (const sig of this.vcdDirtySignals) {
      const bitStr = bvToBitString({ v: sig.v, x: sig.x, w: sig.width, signed: sig.signed });
      const trans = sig.vcdTransitions;
      if (trans.length > 0 && trans[trans.length - 1][0] === time) {
        trans[trans.length - 1][1] = bitStr;
      } else if (trans.length === 0 || trans[trans.length - 1][1] !== bitStr) {
        trans.push([time, bitStr]);
      }
    }
    this.vcdDirtySignals.clear();
  }

  run({ maxCycles = 50000, maxTimeNs = 100000 } = {}) {
    this.maxEvents = Math.max(200_000, Math.min((Number(maxCycles) || 50000) * 60, 15_000_000));
    const maxTimePs = Math.max(1000, (Number(maxTimeNs) || 100000) * 1000);
    this.maxTimeTicks = Math.max(1, Math.round(maxTimePs / this.stepPs));

    // Step 1: Run variable declaration initializers (e.g., `reg [14:0] scan_cnt = 15'd0;`) before t=0 processes
    this.runDeclarationInitializers(this.rootInstance);

    // Step 2: Execute time 0 (initial, continuous assigns, always @(*), port bindings)
    this.runCurrentTimestamp();

    // If user testbench did not call $dumpvars, auto-track top + direct child signals!
    if (!this.vcdDumpExplicit) {
      this.vcdDumpEnabled = true;
      this.enableVcdForInstance(this.rootInstance, 2);
      this.flushVcdAt(this.currentTime);
    }

    // Step 3: Discrete-Event Time Wheel Loop
    while (!this.finished && this.pendingTimes.length > 0) {
      const nextTime = this.pendingTimes[0];
      if (nextTime > this.maxTimeTicks) {
        this.stopReason = 'maxTimeNs';
        this.messages.push({
          severity: 'INFO',
          code: 'XSIM 43-3220',
          message: `Simulation reached maxTimeNs limit (${maxTimeNs} ns).`
        });
        break;
      }
      this.pendingTimes.shift();
      const bucket = this.timeMap.get(nextTime);
      this.timeMap.delete(nextTime);

      this.currentTime = nextTime;
      for (let i = 0; i < bucket.length; i++) {
        const item = bucket[i];
        if (typeof item === 'function') {
          this.activeQueue.push({ kind: 'cb', inQueue: true, run: item });
        } else {
          this.enqueueActiveProc(item);
        }
      }

      this.runCurrentTimestamp();

      if (this.totalEvents >= this.maxEvents) {
        this.stopReason = 'maxCycles';
        this.messages.push({
          severity: 'WARNING',
          code: 'XSIM 43-3225',
          message: `Simulation reached event budget (${this.maxEvents} events) and stopped safely.`
        });
        break;
      }
    }

    // Flush any remaining $write buffer
    if (this.writeLineBuf.length > 0) {
      this.consoleOutput.push(this.writeLineBuf);
      this.writeLineBuf = '';
    }

    return this.buildWaveform();
  }

  runCurrentTimestamp() {
    let deltaCycles = 0;
    const MAX_DELTAS = 2048;

    while (!this.finished) {
      // 1. Active Region (Port Propagation first -> Active processes)
      while (!this.finished && (this.portQueue.length > 0 || this.activeQueue.length > 0)) {
        if (++deltaCycles > MAX_DELTAS) {
          this.messages.push({
            severity: 'WARNING',
            code: 'XSIM 43-3226',
            message: `Combinational delta-cycle limit (${MAX_DELTAS}) reached at t=${this.currentTime}; possible zero-delay loop.`
          });
          this.portQueue.length = 0;
          this.activeQueue.length = 0;
          break;
        }

        // Drain zero-skew port propagations completely first
        while (this.portQueue.length > 0 && !this.finished) {
          const p = this.portQueue.shift();
          p.inQueue = false;
          this.currentProcess = p;
          p.run();
          this.totalEvents++;
        }

        if (this.activeQueue.length > 0 && !this.finished) {
          const p = this.activeQueue.shift();
          p.inQueue = false;
          this.currentProcess = p;
          p.run();
          this.totalEvents++;
        }
      }
      this.currentProcess = null;
      if (this.finished) break;

      // 2. Inactive Region (#0 delays)
      if (this.inactiveQueue.length > 0) {
        const batch = this.inactiveQueue.splice(0, this.inactiveQueue.length);
        for (const p of batch) this.enqueueActiveProc(p);
        continue;
      }

      // 3. NBA Region (Non-Blocking Assignments commit simultaneously in FIFO order!)
      if (this.nbaQueue.length > 0) {
        const batch = this.nbaQueue.splice(0, this.nbaQueue.length);
        for (let i = 0; i < batch.length; i++) {
          this.commitTargets(batch[i].targets, batch[i].val, null);
        }
        // NBA commits may have triggered combinational logic or derived clocks -> loop back to Active!
        if (this.portQueue.length > 0 || this.activeQueue.length > 0) {
          continue;
        }
      }

      break;
    }

    // 4. Postponed Region ($strobe -> $monitor -> VCD flush)
    if (this.strobeQueue.length > 0) {
      const strobes = this.strobeQueue.splice(0, this.strobeQueue.length);
      for (const fn of strobes) fn();
    }
    if (this.monitorEntry && this.monitorDirty) {
      this.monitorDirty = false;
      const m = this.monitorEntry;
      this.emitConsoleText(this.formatDisplayArgs(m.args, m.inst, m.localEnv), true);
    }
    this.flushVcdAt(this.currentTime);
  }

  buildWaveform() {
    const timescale = psToTimescaleStr(this.stepPs);
    const scopeSet = new Set();
    const signals = [];
    let vcdIdx = 0;

    for (let i = 0; i < this.allSignals.length; i++) {
      const sig = this.allSignals[i];
      if (!sig.vcdTracked || sig.isArray) continue;
      scopeSet.add(sig.scope);
      // Ensure at least a t=0 transition exists
      if (sig.vcdTransitions.length === 0) {
        sig.vcdTransitions.push([0, bvToBitString({ v: sig.v, x: sig.x, w: sig.width, signed: sig.signed })]);
      }
      signals.push({
        id: indexToVcdId(vcdIdx++),
        name: sig.name,
        fullName: sig.fullName,
        scope: sig.scope,
        width: sig.width,
        msb: sig.msb,
        lsb: sig.lsb,
        kind: sig.kind,
        transitions: sig.vcdTransitions
      });
    }

    return {
      timescale,
      timescalePs: this.stepPs,
      endTime: this.currentTime,
      scopes: Array.from(scopeSet).sort(),
      signals
    };
  }
}

// ============================================================================
// 9. TESTBENCH TOP DETECTION & PUBLIC API
// ============================================================================

function detectSimTopModule(parsedModules, fileTypeByModName, requestedSimTop) {
  if (requestedSimTop) {
    const exact = parsedModules.find((m) => m.name === requestedSimTop);
    if (exact) return exact.name;
    return null;
  }
  if (parsedModules.length === 0) return null;

  const instantiated = new Set();
  const scanInst = (items) => {
    for (const it of items) {
      if (it.type === 'ModuleInst') instantiated.add(it.moduleType);
      else if (it.type === 'GenerateBlock') scanInst(it.items);
      else if (it.type === 'GenerateFor') scanInst(it.body.items);
      else if (it.type === 'GenerateIf') {
        scanInst(it.thenBody.items);
        if (it.elseBody) scanInst(it.elseBody.items);
      }
    }
  };
  for (const m of parsedModules) scanInst(m.items);

  // 1. Zero-port module inside a sim/tb file
  const simZeroPort = parsedModules.find((m) => fileTypeByModName.get(m.name) === 'sim' && m.ports.length === 0);
  if (simZeroPort) return simZeroPort.name;

  // 2. Named tb_* / *_tb / *testbench*
  const tbNamed = parsedModules.find((m) => /(^tb_|_tb$|testbench)/i.test(m.name));
  if (tbNamed) return tbNamed.name;

  // 3. Any zero-port module
  const zeroPort = parsedModules.find((m) => m.ports.length === 0);
  if (zeroPort) return zeroPort.name;

  // 4. Root module (not instantiated by anything else)
  const root = parsedModules.find((m) => !instantiated.has(m.name));
  return root ? root.name : parsedModules[0].name;
}

// Cache browser backend health check briefly (15s) to avoid repeated network delays
let _backendHealthCache = null;
let _backendHealthTime = 0;

async function checkNativeSimBackend() {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return false;
  }
  const now = Date.now();
  if (_backendHealthCache !== null && now - _backendHealthTime < 15000) {
    return _backendHealthCache;
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 1500) : null;
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      signal: controller ? controller.signal : undefined
    });
    if (!res.ok) {
      _backendHealthCache = false;
      _backendHealthTime = now;
      return false;
    }
    const data = await res.json();
    const hasNative = Boolean(data?.engines?.iverilog);
    _backendHealthCache = hasNative;
    _backendHealthTime = now;
    return hasNative;
  } catch {
    _backendHealthCache = false;
    _backendHealthTime = now;
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let _icarusWasmModulePromise = null;

async function loadIcarusWasmModule() {
  if (!_icarusWasmModulePromise) {
    _icarusWasmModulePromise = import('./iverilog-sim.js').catch((err) => {
      _icarusWasmModulePromise = null;
      throw err;
    });
  }
  return _icarusWasmModulePromise;
}

function normalizeSimModeOption(rawMode = 'behavioral') {
  const s = String(rawMode || 'behavioral').trim().toLowerCase().replace(/_/g, '-');
  if (s === 'post-synth-func' || s === 'post-synthesis' || s === 'post-synth' || s === 'synth-func') {
    return 'post-synth-func';
  }
  if (s === 'post-impl-func' || s === 'post-implementation' || s === 'post-impl' || s === 'impl-func') {
    return 'post-impl-func';
  }
  if (s === 'post-impl-timing' || s === 'post-timing' || s === 'timing' || s === 'impl-timing') {
    return 'post-impl-timing';
  }
  return 'behavioral';
}

/**
 * Run IEEE-1364 / SystemVerilog-2012 Behavioral & Gate-Level Simulation (Browser + Node universal ES module).
 *
 * 3-Tier Engine Selection (`simEngine = 'auto'`):
 *   1. Tier 1: Backend `/api/simulate` when in Browser, `preferBackend !== false`, and native `iverilog` is online
 *   2. Tier 2: Real Icarus Verilog WebAssembly (`./iverilog-sim.js` -> `ivlpp.wasm` + `ivl.wasm` + `vvp.wasm`)
 *   3. Tier 3: Built-in Pure-JS 4-State IEEE-1364 Event-Driven Simulator (`builtin-behavioral-js`), used when
 *              `simEngine === 'builtin-js'` or if Icarus WASM fails to load/initialize.
 *
 * Supports multi-mode simulation (`simMode`: `'behavioral' | 'post-synth-func' | 'post-impl-func' | 'post-impl-timing'`),
 * structural `netlistVerilog`, interactive `runTimeNs` / `overrideFinishTime`, and `forcedSignals`.
 *
 * Note: Real Verilog syntax/compile errors reported by Icarus WASM are returned directly (never masked by JS fallback).
 */
export async function runBehavioralSimulation({
  files = [],
  simTop = '',
  maxCycles = 50000,
  maxTimeNs = 100000,
  simMode = 'behavioral',
  netlistVerilog = '',
  runTimeNs = 0,
  overrideFinishTime = false,
  forcedSignals = [],
  preferBackend = true,
  simEngine = 'auto',
  timeoutMs = 15000,
  onProgress = null
} = {}) {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsedMs = () => Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime);
  const resolvedSimMode = normalizeSimModeOption(simMode);
  const requestedEngine = String(simEngine || 'auto').trim().toLowerCase();
  const forceBuiltinJs = requestedEngine === 'builtin-js' || requestedEngine === 'builtin-behavioral-js' || requestedEngine === 'js';
  const forceIcarusWasm = requestedEngine === 'iverilog-wasm' || requestedEngine === 'wasm';

  // Tier 1: Optional Browser native backend fast-path (native iverilog)
  if (!forceBuiltinJs && !forceIcarusWasm && preferBackend !== false && typeof window !== 'undefined' && typeof fetch === 'function') {
    const backendHasNative = await checkNativeSimBackend();
    if (backendHasNative) {
      try {
        onProgress?.({ stage: 'simulate', engine: 'native-iverilog', simMode: resolvedSimMode, message: 'Running native backend simulator (/api/simulate)...' });
        const res = await fetch('/api/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files,
            simTop,
            maxCycles,
            maxTimeNs,
            simMode: resolvedSimMode,
            netlistVerilog,
            runTimeNs,
            overrideFinishTime,
            forcedSignals
          })
        });
        if (res.ok) {
          const payload = await res.json();
          if (payload && typeof payload.ok === 'boolean') {
            if (payload.vcdText && (!payload.waveform || !Array.isArray(payload.waveform.signals))) {
              payload.waveform = parseVcd(payload.vcdText);
            }
            if (!payload.simMode) payload.simMode = resolvedSimMode;
            if (payload.commandLine === undefined) payload.commandLine = '';
            return payload;
          }
        }
      } catch {
        // Fall through cleanly to Tier 2 (Icarus Verilog WASM)
      }
    }
  }

  // Tier 2: Real Icarus Verilog WebAssembly (ivlpp.wasm -> ivl.wasm -> vvp.wasm)
  if (!forceBuiltinJs) {
    try {
      const icarusMod = await loadIcarusWasmModule();
      if (icarusMod && typeof icarusMod.runIcarusWasmSimulation === 'function') {
        const wasmRes = await icarusMod.runIcarusWasmSimulation({
          files,
          simTop,
          maxTimeNs,
          simMode: resolvedSimMode,
          netlistVerilog,
          runTimeNs,
          overrideFinishTime,
          forcedSignals,
          timeoutMs,
          onProgress,
          parseVcd
        });
        if (wasmRes) {
          // Only fall back to Pure-JS if WASM itself failed to load/initialize AND caller is in 'auto' mode.
          // Real Verilog syntax/elaboration/runtime errors from Icarus MUST be surfaced directly!
          if (!wasmRes.wasmLoadFailed || forceIcarusWasm) {
            if (wasmRes.vcdText && (!wasmRes.waveform || !Array.isArray(wasmRes.waveform.signals))) {
              wasmRes.waveform = parseVcd(wasmRes.vcdText);
            }
            if (!wasmRes.simMode) wasmRes.simMode = resolvedSimMode;
            if (wasmRes.commandLine === undefined) wasmRes.commandLine = '';
            return wasmRes;
          }
        }
      } else if (forceIcarusWasm) {
        return {
          ok: false,
          engine: 'iverilog-wasm',
          simMode: resolvedSimMode,
          simTop: stripBom(simTop || '').trim(),
          vcdText: '',
          waveform: null,
          consoleOutput: [],
          messages: [{
            severity: 'ERROR',
            code: 'XSIM 43-3001',
            message: 'Icarus Verilog WASM engine module is unavailable.'
          }],
          durationMs: elapsedMs(),
          commandLine: ''
        };
      }
    } catch (wasmErr) {
      if (forceIcarusWasm) {
        return {
          ok: false,
          engine: 'iverilog-wasm',
          simMode: resolvedSimMode,
          simTop: stripBom(simTop || '').trim(),
          vcdText: '',
          waveform: null,
          consoleOutput: [],
          messages: [{
            severity: 'ERROR',
            code: 'XSIM 43-3001',
            message: `Icarus Verilog WASM failed to initialize: ${wasmErr?.message || String(wasmErr)}`
          }],
          durationMs: elapsedMs(),
          commandLine: ''
        };
      }
      // Fall through cleanly to Tier 3 (built-in Pure-JS IEEE-1364 simulator)
    }
  }

  // Tier 3: Built-in Pure-JS 4-State IEEE-1364 Event-Driven Simulator
  onProgress?.({ stage: 'simulate', engine: 'builtin-behavioral-js', simMode: resolvedSimMode, message: 'Running built-in IEEE-1364 Pure-JS behavioral simulator...' });
  try {
    const normalized = normalizeFiles(files);
    const hdlFiles = normalized.filter((f) => f.type !== 'xdc');
    if (hdlFiles.length === 0) {
      return {
        ok: false,
        engine: 'builtin-behavioral-js',
        simMode: resolvedSimMode,
        simTop: '',
        vcdText: '',
        waveform: null,
        consoleOutput: [],
        messages: [{ severity: 'ERROR', code: 'VRFC 10-100', message: 'No Verilog source or testbench files provided.' }],
        durationMs: elapsedMs(),
        commandLine: ''
      };
    }

    const prep = preprocessVerilogFiles(hdlFiles);
    const parsedModules = [];
    const fileTypeByModName = new Map();

    for (const file of prep.files) {
      const tokens = tokenizeVerilog(file.content, file.path);
      const parser = new VerilogParser(tokens, file.path);
      const mods = parser.parseFile();
      for (const m of mods) {
        parsedModules.push(m);
        fileTypeByModName.set(m.name, file.type);
      }
    }

    if (parsedModules.length === 0) {
      return {
        ok: false,
        engine: 'builtin-behavioral-js',
        simMode: resolvedSimMode,
        simTop: '',
        vcdText: '',
        waveform: null,
        consoleOutput: [],
        messages: [{ severity: 'ERROR', code: 'VRFC 10-101', message: 'No Verilog modules found in provided sources.' }],
        durationMs: elapsedMs(),
        commandLine: ''
      };
    }

    const cleanRequestedTop = stripBom(simTop || '').trim();
    const resolvedTop = detectSimTopModule(parsedModules, fileTypeByModName, cleanRequestedTop);
    if (!resolvedTop) {
      return {
        ok: false,
        engine: 'builtin-behavioral-js',
        simMode: resolvedSimMode,
        simTop: cleanRequestedTop,
        vcdText: '',
        waveform: null,
        consoleOutput: [],
        messages: [{
          severity: 'ERROR',
          code: 'VRFC 10-2063',
          message: `Requested simulation top module '${cleanRequestedTop}' not found in sources.`
        }],
        durationMs: elapsedMs(),
        commandLine: ''
      };
    }

    const sim = new VerilogSimulator(parsedModules, {
      timescaleUnitStr: prep.timescaleUnitStr,
      timescaleUnitPs: prep.timescaleUnitPs,
      timescalePrecPs: prep.timescalePrecPs,
      rawFiles: normalized
    });

    const effectiveMaxTimeNs = Number(runTimeNs) > 0 ? Number(runTimeNs) : maxTimeNs;
    sim.elaborate(resolvedTop);
    const waveform = sim.run({ maxCycles, maxTimeNs: effectiveMaxTimeNs });
    const vcdText = serializeVcd({ waveform });

    return {
      ok: true,
      engine: 'builtin-behavioral-js',
      simMode: resolvedSimMode,
      simTop: resolvedTop,
      vcdText,
      waveform,
      consoleOutput: sim.consoleOutput,
      messages: sim.messages,
      durationMs: elapsedMs(),
      commandLine: ''
    };
  } catch (err) {
    const isSyntax = err instanceof VerilogSyntaxError;
    return {
      ok: false,
      engine: 'builtin-behavioral-js',
      simMode: resolvedSimMode,
      simTop: stripBom(simTop || '').trim(),
      vcdText: '',
      waveform: null,
      consoleOutput: [],
      messages: [{
        severity: 'ERROR',
        code: isSyntax ? err.code : 'XSIM 43-3000',
        file: isSyntax ? err.file : undefined,
        line: isSyntax ? err.line : undefined,
        message: err?.message || String(err)
      }],
      durationMs: elapsedMs(),
      commandLine: ''
    };
  }
}
