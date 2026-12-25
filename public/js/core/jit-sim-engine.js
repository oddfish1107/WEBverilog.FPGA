/**
 * WEBverilog.FPGA — Cycle-Accurate Netlist JIT Simulator Engine
 * File: public/js/core/jit-sim-engine.js
 *
 * Universal ES Module (Zero DOM dependency — runs identically in Browser, Web Worker, and Node.js).
 *
 * Compiles Yosys JSON netlists (`simJson`, `xc7Json`, or `rtlJson`) into topologically sorted
 * JIT-compiled JavaScript (`new Function`) evaluators operating over flat `Uint8Array` bit storage.
 *
 * Features:
 *  - Full Yosys `simplemap` 1-bit gate & sequential cell library (all polarity/reset/enable variants)
 *  - Full AMD/Xilinx Artix-7 primitive library (`LUT1..6`, `CARRY4`, `MUXF7/8`, `FDRE/SE/CE/PE`, `LDCE/PE`, `IBUF/OBUF/BUFG/INV`)
 *  - Full word-level Yosys RTL fallback (`$add/$sub/$mul/$div/$mod/$and/$or/$xor/$xnor/$not/$neg/$pos/$mux/$pmux/$eq/$ne/$lt/$le/$gt/$ge/$shl/$shr/$sshl/$sshr/$shift/$shiftx/$logic_* /$reduce_* /$dff* /$adff* /$sdff* /$dlatch* /$sr`)
 *  - Derived / divided clock edge propagation (`always @(posedge clk_div)`) up to 6 settle iterations
 *  - Safe combinational feedback loop relaxation (up to 4 passes, never throws)
 *  - Explicit (`pin -> portBit` OR `portBit -> { pin }` OR `portBit -> pin`) & automatic Basys 3 pin binding
 *  - Cycle-accurate Basys 3 hardware physics: PWM LED duty, active-low multiplexed 7-segment integration +
 *    persistence + scan-rate & ghosting detection, 2.5ms mechanical button bounce chatter, 25 MHz VGA pixel
 *    packing, 8N1 async UART RX/TX bit engine, PMOD I/O, Virtual ILA probes, and Smart Prescaler Turbo mode.
 */

import { BASYS3_PINS, PIN_BY_PACKAGE } from './basys3-db.js';

const DEFAULT_CLOCK_HZ = 100_000_000;
const NS_PER_CYCLE = 10; // 100 MHz = 10 ns period

const IGNORED_CELL_TYPES = new Set([
  '$scopeinfo',
  '$print',
  '$check',
  '$assert',
  '$assume',
  '$cover',
  '$fair',
  '$live',
  '$specify2',
  '$specify3',
  '$specrule',
]);

const BTN_ROLE_LIST = ['btnC', 'btnU', 'btnL', 'btnR', 'btnD'];
const PMOD_HEADERS = ['JA', 'JB', 'JC', 'JXADC'];

// Build fast canonical Basys 3 pin-to-slot table from basys3-db.js
const PIN_SLOT_BY_BALL = new Map();
for (const entry of BASYS3_PINS) {
  PIN_SLOT_BY_BALL.set(entry.pin.toUpperCase(), entry);
}

/* ============================================================================
 * Parameter & Yosys JSON Helpers
 * ========================================================================== */

function parseParamInt(val, defaultVal = 0) {
  if (val === undefined || val === null) return defaultVal;
  if (typeof val === 'number') return Number.isFinite(val) ? (val | 0) : defaultVal;
  const s = String(val).trim();
  if (!s) return defaultVal;
  if (/^[01xzXZ]+$/.test(s)) {
    const clean = s.replace(/[xzXZ]/g, '0');
    const tail = clean.length > 32 ? clean.slice(-32) : clean;
    return parseInt(tail, 2) >>> 0;
  }
  const hexMatch = s.match(/^(?:\d+'h|0x)([0-9a-fA-F_]+)$/i);
  if (hexMatch) {
    return parseInt(hexMatch[1].replace(/_/g, ''), 16) >>> 0;
  }
  const n = Number(s);
  return Number.isFinite(n) ? (n | 0) : defaultVal;
}

function parseParamBigInt(val, defaultVal = 0n) {
  if (val === undefined || val === null) return defaultVal;
  if (typeof val === 'bigint') return val;
  if (typeof val === 'number') return BigInt(Math.trunc(val));
  const s = String(val).trim();
  if (!s) return defaultVal;
  if (/^[01xzXZ]+$/.test(s)) {
    return BigInt('0b' + s.replace(/[xzXZ]/g, '0'));
  }
  const hexMatch = s.match(/^(?:\d+'h|0x)([0-9a-fA-F_]+)$/i);
  if (hexMatch) {
    return BigInt('0x' + hexMatch[1].replace(/_/g, ''));
  }
  const binMatch = s.match(/^\d+'b([01xzXZ_]+)$/i);
  if (binMatch) {
    return BigInt('0b' + binMatch[1].replace(/_/g, '').replace(/[xzXZ]/g, '0'));
  }
  try {
    return BigInt(s);
  } catch {
    return defaultVal;
  }
}

function parseInitBitString(initStr, width) {
  if (initStr === undefined || initStr === null) return null;
  if (typeof initStr === 'number') {
    const out = new Int8Array(width);
    for (let i = 0; i < width; i++) out[i] = (initStr >>> i) & 1;
    return out;
  }
  const s = String(initStr).trim();
  if (!/^[01xzXZ]+$/.test(s)) return null;
  const out = new Int8Array(width).fill(-1);
  for (let i = 0; i < width && i < s.length; i++) {
    const ch = s[s.length - 1 - i];
    if (ch === '0') out[i] = 0;
    else if (ch === '1') out[i] = 1;
  }
  return out;
}

function normalizeButtonRole(nameOrIndex) {
  if (typeof nameOrIndex === 'number') {
    return BTN_ROLE_LIST[nameOrIndex] || null;
  }
  const s = String(nameOrIndex || '').trim().toLowerCase();
  if (s === 'btnc' || s === 'btn_c' || s === 'c' || s === 'center' || s === '0') return 'btnC';
  if (s === 'btnu' || s === 'btn_u' || s === 'u' || s === 'up' || s === '1') return 'btnU';
  if (s === 'btnl' || s === 'btn_l' || s === 'l' || s === 'left' || s === '2') return 'btnL';
  if (s === 'btnr' || s === 'btn_r' || s === 'r' || s === 'right' || s === '3') return 'btnR';
  if (s === 'btnd' || s === 'btn_d' || s === 'd' || s === 'down' || s === '4') return 'btnD';
  return null;
}

function isInternalYosysName(rawName) {
  if (!rawName) return true;
  const n = rawName.startsWith('\\') ? rawName.slice(1) : rawName;
  if (!n) return true;
  if (n.startsWith('$') || n.includes('$auto$') || n.includes('$abc$') || n.includes('$techmap') || n.includes('$procdff')) {
    return true;
  }
  if (/^_\d+_$/.test(n)) return true;
  // Filter leaf segments that are anonymous Yosys wires like u_sub._012_
  const lastSeg = n.split('.').pop();
  if (!lastSeg || lastSeg.startsWith('$') || /^_\d+_$/.test(lastSeg)) return true;
  return false;
}

/* ============================================================================
 * Sequential Cell Classification (Simplemap + Xilinx + Word-Level Fallback)
 * ========================================================================== */

function parseSequentialCell(type, mapBits, params) {
  const get1 = (port, def = 0) => {
    const arr = mapBits(port);
    return arr && arr.length > 0 ? arr[0] : def;
  };
  const getVec = (port) => mapBits(port) || [];

  // 1. Generic 1-bit simplemap DFF / DFFE / SDFF / SDFFE / SDFFCE / DFFSR / DFFSRE / ALDFF / ALDFFE
  let m;
  if ((m = type.match(/^\$_DFF_([PN])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), d: get1('D'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
      }],
    };
  }
  if ((m = type.match(/^\$_DFFE_([PN])([PN])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), d: get1('D'), e: get1('E'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        enPol: m[2] === 'P' ? 1 : 0,
      }],
    };
  }
  if ((m = type.match(/^\$_DFF_([PN])([PN])([01])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), r: get1('R'), d: get1('D'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        arstPol: m[2] === 'P' ? 1 : 0,
        arstVal: m[3] === '1' ? 1 : 0,
      }],
    };
  }
  if ((m = type.match(/^\$_DFFE_([PN])([PN])([01])([PN])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), r: get1('R'), d: get1('D'), e: get1('E'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        arstPol: m[2] === 'P' ? 1 : 0,
        arstVal: m[3] === '1' ? 1 : 0,
        enPol: m[4] === 'P' ? 1 : 0,
      }],
    };
  }
  if ((m = type.match(/^\$_SDFF_([PN])([PN])([01])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), r: get1('R'), d: get1('D'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        srstPol: m[2] === 'P' ? 1 : 0,
        srstVal: m[3] === '1' ? 1 : 0,
        srstOverEn: true,
      }],
    };
  }
  if ((m = type.match(/^\$_SDFFE_([PN])([PN])([01])([PN])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), r: get1('R'), d: get1('D'), e: get1('E'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        srstPol: m[2] === 'P' ? 1 : 0,
        srstVal: m[3] === '1' ? 1 : 0,
        enPol: m[4] === 'P' ? 1 : 0,
        srstOverEn: true,
      }],
    };
  }
  if ((m = type.match(/^\$_SDFFCE_([PN])([PN])([01])([PN])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), r: get1('R'), d: get1('D'), e: get1('E'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        srstPol: m[2] === 'P' ? 1 : 0,
        srstVal: m[3] === '1' ? 1 : 0,
        enPol: m[4] === 'P' ? 1 : 0,
        srstOverEn: false,
      }],
    };
  }
  if ((m = type.match(/^\$_DFFSR_([PN])([PN])([PN])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), s: get1('S'), r: get1('R'), d: get1('D'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        setPol: m[2] === 'P' ? 1 : 0,
        clrPol: m[3] === 'P' ? 1 : 0,
      }],
    };
  }
  if ((m = type.match(/^\$_DFFSRE_([PN])([PN])([PN])([PN])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), s: get1('S'), r: get1('R'), d: get1('D'), e: get1('E'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        setPol: m[2] === 'P' ? 1 : 0,
        clrPol: m[3] === 'P' ? 1 : 0,
        enPol: m[4] === 'P' ? 1 : 0,
      }],
    };
  }
  if ((m = type.match(/^\$_ALDFF_([PN])([PN])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), l: get1('L'), ad: get1('AD'), d: get1('D'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        aloadPol: m[2] === 'P' ? 1 : 0,
      }],
    };
  }
  if ((m = type.match(/^\$_ALDFFE_([PN])([PN])([PN])_$/))) {
    return {
      kind: 'dff',
      bits: [{
        c: get1('C'), l: get1('L'), ad: get1('AD'), d: get1('D'), e: get1('E'), q: get1('Q'),
        clkPol: m[1] === 'P' ? 1 : 0,
        aloadPol: m[2] === 'P' ? 1 : 0,
        enPol: m[3] === 'P' ? 1 : 0,
      }],
    };
  }

  // 2. Generic 1-bit simplemap Latches & SR Latches
  if ((m = type.match(/^\$_DLATCH_([PN])_$/))) {
    return {
      kind: 'latch',
      bits: [{ e: get1('E'), d: get1('D'), q: get1('Q'), enPol: m[1] === 'P' ? 1 : 0 }],
    };
  }
  if ((m = type.match(/^\$_DLATCH_([PN])([PN])([01])_$/))) {
    return {
      kind: 'latch',
      bits: [{
        e: get1('E'), r: get1('R'), d: get1('D'), q: get1('Q'),
        enPol: m[1] === 'P' ? 1 : 0,
        arstPol: m[2] === 'P' ? 1 : 0,
        arstVal: m[3] === '1' ? 1 : 0,
      }],
    };
  }
  if ((m = type.match(/^\$_DLATCHSR_([PN])([PN])([PN])_$/))) {
    return {
      kind: 'latch',
      bits: [{
        e: get1('E'), s: get1('S'), r: get1('R'), d: get1('D'), q: get1('Q'),
        enPol: m[1] === 'P' ? 1 : 0,
        setPol: m[2] === 'P' ? 1 : 0,
        clrPol: m[3] === 'P' ? 1 : 0,
      }],
    };
  }
  if ((m = type.match(/^\$_SR_([PN])([PN])_$/))) {
    return {
      kind: 'latch',
      bits: [{
        s: get1('S'), r: get1('R'), q: get1('Q'),
        setPol: m[1] === 'P' ? 1 : 0,
        clrPol: m[2] === 'P' ? 1 : 0,
      }],
    };
  }

  // 3. Xilinx 7-Series Sequential Primitives
  if (type === 'FDRE' || type === 'FDSE' || type === 'FDCE' || type === 'FDPE') {
    const invC = parseParamInt(params.IS_C_INVERTED, 0) & 1;
    const invD = parseParamInt(params.IS_D_INVERTED, 0) & 1;
    const defaultInit = (type === 'FDSE' || type === 'FDPE') ? 1 : 0;
    const initVal = params.INIT !== undefined ? (parseParamInt(params.INIT, defaultInit) & 1) : defaultInit;
    const ff = {
      c: get1('C'),
      d: get1('D'),
      dInv: invD,
      e: get1('CE', 1),
      enPol: 1,
      q: get1('Q'),
      clkPol: invC ? 0 : 1,
      init: initVal,
    };
    if (type === 'FDRE') {
      ff.r = get1('R', 0);
      ff.srstPol = (parseParamInt(params.IS_R_INVERTED, 0) & 1) ? 0 : 1;
      ff.srstVal = 0;
      ff.srstOverEn = true;
    } else if (type === 'FDSE') {
      ff.r = get1('S', 0);
      ff.srstPol = (parseParamInt(params.IS_S_INVERTED, 0) & 1) ? 0 : 1;
      ff.srstVal = 1;
      ff.srstOverEn = true;
    } else if (type === 'FDCE') {
      ff.r = get1('CLR', 0);
      ff.arstPol = (parseParamInt(params.IS_CLR_INVERTED, 0) & 1) ? 0 : 1;
      ff.arstVal = 0;
    } else if (type === 'FDPE') {
      ff.r = get1('PRE', 0);
      ff.arstPol = (parseParamInt(params.IS_PRE_INVERTED, 0) & 1) ? 0 : 1;
      ff.arstVal = 1;
    }
    return { kind: 'dff', bits: [ff] };
  }

  if (type === 'ODDR') {
    const invC = parseParamInt(params.IS_C_INVERTED, 0) & 1;
    const invD1 = parseParamInt(params.IS_D1_INVERTED, 0) & 1;
    const initVal = parseParamInt(params.INIT, 0) & 1;
    const rNet = get1('R', 0);
    const sNet = get1('S', 0);
    const ff = {
      c: get1('C'),
      d: get1('D1'),
      dInv: invD1,
      e: get1('CE', 1),
      enPol: 1,
      q: get1('Q'),
      clkPol: invC ? 0 : 1,
      init: initVal,
    };
    if (rNet >= 2 || rNet === 1) {
      ff.r = rNet;
      ff.srstPol = 1;
      ff.srstVal = 0;
      ff.srstOverEn = true;
    } else if (sNet >= 2 || sNet === 1) {
      ff.r = sNet;
      ff.srstPol = 1;
      ff.srstVal = 1;
      ff.srstOverEn = true;
    }
    return { kind: 'dff', bits: [ff] };
  }

  if (type === 'IDDR') {
    const invC = parseParamInt(params.IS_C_INVERTED, 0) & 1;
    const invD = parseParamInt(params.IS_D_INVERTED, 0) & 1;
    const initQ1 = parseParamInt(params.INIT_Q1, 0) & 1;
    const initQ2 = parseParamInt(params.INIT_Q2, 0) & 1;
    const rNet = get1('R', 0);
    const sNet = get1('S', 0);
    const makeIddrFf = (qPort, clkPol, initVal) => {
      const ff = {
        c: get1('C'),
        d: get1('D'),
        dInv: invD,
        e: get1('CE', 1),
        enPol: 1,
        q: get1(qPort),
        clkPol,
        init: initVal,
      };
      if (rNet >= 2 || rNet === 1) {
        ff.r = rNet;
        ff.srstPol = 1;
        ff.srstVal = 0;
        ff.srstOverEn = true;
      } else if (sNet >= 2 || sNet === 1) {
        ff.r = sNet;
        ff.srstPol = 1;
        ff.srstVal = 1;
        ff.srstOverEn = true;
      }
      return ff;
    };
    return {
      kind: 'dff',
      bits: [
        makeIddrFf('Q1', invC ? 0 : 1, initQ1),
        makeIddrFf('Q2', invC ? 1 : 0, initQ2),
      ],
    };
  }

  if (type === 'LDCE' || type === 'LDPE') {
    const invG = parseParamInt(params.IS_G_INVERTED, 0) & 1;
    const defaultInit = type === 'LDPE' ? 1 : 0;
    const initVal = params.INIT !== undefined ? (parseParamInt(params.INIT, defaultInit) & 1) : defaultInit;
    const latch = {
      e: get1('G'),
      ge: get1('GE', 1),
      d: get1('D'),
      q: get1('Q'),
      enPol: invG ? 0 : 1,
      init: initVal,
    };
    if (type === 'LDCE') {
      latch.r = get1('CLR', 0);
      latch.arstPol = (parseParamInt(params.IS_CLR_INVERTED, 0) & 1) ? 0 : 1;
      latch.arstVal = 0;
    } else {
      latch.r = get1('PRE', 0);
      latch.arstPol = (parseParamInt(params.IS_PRE_INVERTED, 0) & 1) ? 0 : 1;
      latch.arstVal = 1;
    }
    return { kind: 'latch', bits: [latch] };
  }

  // 4. Word-level Yosys Sequential Fallback ($dff, $dffe, $adff, $adffe, $sdff, $sdffe, $sdffce, $dffsr, $dffsre, $aldff, $aldffe, $dlatch, $adlatch, $dlatchsr, $sr)
  if (
    type === '$dff' || type === '$dffe' ||
    type === '$adff' || type === '$adffe' ||
    type === '$sdff' || type === '$sdffe' || type === '$sdffce' ||
    type === '$dffsr' || type === '$dffsre' ||
    type === '$aldff' || type === '$aldffe'
  ) {
    const c = get1('CLK');
    const dVec = getVec('D');
    const qVec = getVec('Q');
    const w = qVec.length;
    const clkPol = parseParamInt(params.CLK_POLARITY, 1) & 1;
    const hasEn = type.endsWith('e');
    const e = hasEn ? get1('EN', 1) : undefined;
    const enPol = hasEn ? (parseParamInt(params.EN_POLARITY, 1) & 1) : undefined;

    const isArst = type === '$adff' || type === '$adffe';
    const isSrst = type === '$sdff' || type === '$sdffe' || type === '$sdffce';
    const isSr = type === '$dffsr' || type === '$dffsre';
    const isAload = type === '$aldff' || type === '$aldffe';

    const arstPol = isArst ? (parseParamInt(params.ARST_POLARITY, 1) & 1) : undefined;
    const arstValBig = isArst ? parseParamBigInt(params.ARST_VALUE, 0n) : 0n;
    const srstPol = isSrst ? (parseParamInt(params.SRST_POLARITY, 1) & 1) : undefined;
    const srstValBig = isSrst ? parseParamBigInt(params.SRST_VALUE, 0n) : 0n;
    const setPol = isSr ? (parseParamInt(params.SET_POLARITY, 1) & 1) : undefined;
    const clrPol = isSr ? (parseParamInt(params.CLR_POLARITY, 1) & 1) : undefined;
    const aloadPol = isAload ? (parseParamInt(params.ALOAD_POLARITY, 1) & 1) : undefined;

    const arstNet = isArst ? get1('ARST', 0) : undefined;
    const srstNet = isSrst ? get1('SRST', 0) : undefined;
    const setVec = isSr ? getVec('SET') : [];
    const clrVec = isSr ? getVec('CLR') : [];
    const aloadNet = isAload ? get1('ALOAD', 0) : undefined;
    const adVec = isAload ? getVec('AD') : [];

    const bits = [];
    for (let i = 0; i < w; i++) {
      const ff = { c, d: dVec[i] ?? 0, q: qVec[i], clkPol };
      if (hasEn) {
        ff.e = e;
        ff.enPol = enPol;
      }
      if (isArst) {
        ff.r = arstNet;
        ff.arstPol = arstPol;
        ff.arstVal = Number((arstValBig >> BigInt(i)) & 1n);
      }
      if (isSrst) {
        ff.r = srstNet;
        ff.srstPol = srstPol;
        ff.srstVal = Number((srstValBig >> BigInt(i)) & 1n);
        ff.srstOverEn = type !== '$sdffce';
      }
      if (isSr) {
        ff.s = setVec[i] ?? setVec[0] ?? 0;
        ff.r = clrVec[i] ?? clrVec[0] ?? 0;
        ff.setPol = setPol;
        ff.clrPol = clrPol;
      }
      if (isAload) {
        ff.l = aloadNet;
        ff.aloadPol = aloadPol;
        ff.ad = adVec[i] ?? 0;
      }
      bits.push(ff);
    }
    return { kind: 'dff', bits };
  }

  if (type === '$dlatch' || type === '$adlatch' || type === '$dlatchsr' || type === '$sr') {
    const qVec = getVec('Q');
    const w = qVec.length;
    const dVec = getVec('D');
    const hasEn = type !== '$sr';
    const e = hasEn ? get1('EN', 1) : undefined;
    const enPol = hasEn ? (parseParamInt(params.EN_POLARITY, 1) & 1) : undefined;
    const isArst = type === '$adlatch';
    const isSr = type === '$dlatchsr' || type === '$sr';
    const arstNet = isArst ? get1('ARST', 0) : undefined;
    const arstPol = isArst ? (parseParamInt(params.ARST_POLARITY, 1) & 1) : undefined;
    const arstValBig = isArst ? parseParamBigInt(params.ARST_VALUE, 0n) : 0n;
    const setVec = isSr ? getVec('SET') : [];
    const clrVec = isSr ? getVec('CLR') : [];
    const setPol = isSr ? (parseParamInt(params.SET_POLARITY, 1) & 1) : undefined;
    const clrPol = isSr ? (parseParamInt(params.CLR_POLARITY, 1) & 1) : undefined;

    const bits = [];
    for (let i = 0; i < w; i++) {
      const latch = { q: qVec[i] };
      if (hasEn) {
        latch.e = e;
        latch.enPol = enPol;
        latch.d = dVec[i] ?? 0;
      }
      if (isArst) {
        latch.r = arstNet;
        latch.arstPol = arstPol;
        latch.arstVal = Number((arstValBig >> BigInt(i)) & 1n);
      }
      if (isSr) {
        latch.s = setVec[i] ?? setVec[0] ?? 0;
        latch.r = clrVec[i] ?? clrVec[0] ?? 0;
        latch.setPol = setPol;
        latch.clrPol = clrPol;
      }
      bits.push(latch);
    }
    return { kind: 'latch', bits };
  }

  return null;
}

/* ============================================================================
 * Stateful Xilinx Artix-7 Primitives (SRL16E/C32E, RAM32/64X1S, RAMB18/36E1, Sync DSP48E1)
 * ========================================================================== */

function readBitsBigIntSigned(v, bits) {
  const w = bits.length;
  if (w === 0) return 0n;
  let acc = 0n;
  for (let i = 0; i < w; i++) {
    const b = bits[i];
    if (b === 1 || (b >= 2 && v[b])) acc |= (1n << BigInt(i));
  }
  const msb = bits[w - 1];
  if (msb === 1 || (msb >= 2 && v[msb])) {
    acc -= (1n << BigInt(w));
  }
  return acc;
}

function readBitsUint32(v, bits) {
  let acc = 0;
  const len = Math.min(32, bits.length);
  for (let i = 0; i < len; i++) {
    const b = bits[i];
    if (b === 1 || (b >= 2 && v[b])) acc |= (1 << i);
  }
  return acc >>> 0;
}

function writeBitsUint32(v, bits, val) {
  const len = Math.min(32, bits.length);
  for (let i = 0; i < len; i++) {
    const b = bits[i];
    if (b >= 2) v[b] = (val >>> i) & 1;
  }
}

function writeBitsBigInt(v, bits, val) {
  for (let i = 0; i < bits.length; i++) {
    const b = bits[i];
    if (b >= 2) v[b] = Number((val >> BigInt(i)) & 1n);
  }
}

function createYosysMemoryPrimitive(type, conns, params) {
  const width = Math.max(1, parseParamInt(params.WIDTH, 8));
  const size = Math.max(1, parseParamInt(params.SIZE, 16));
  const abits = Math.max(1, parseParamInt(params.ABITS, Math.ceil(Math.log2(size + 1))));
  const offset = parseParamInt(params.OFFSET, 0);
  const rdPorts = Math.max(0, parseParamInt(params.RD_PORTS, 0));
  const wrPorts = Math.max(0, parseParamInt(params.WR_PORTS, 0));

  const rdClkEnBig = parseParamBigInt(params.RD_CLK_ENABLE, 0n);
  const rdClkPolBig = parseParamBigInt(params.RD_CLK_POLARITY, (1n << BigInt(rdPorts)) - 1n);
  const wrClkEnBig = parseParamBigInt(params.WR_CLK_ENABLE, (1n << BigInt(wrPorts)) - 1n);
  const wrClkPolBig = parseParamBigInt(params.WR_CLK_POLARITY, (1n << BigInt(wrPorts)) - 1n);
  const rdTransMaskBig = parseParamBigInt(params.RD_TRANSPARENCY_MASK, 0n);
  const rdInitStr = params.RD_INIT_VALUE !== undefined ? String(params.RD_INIT_VALUE).trim() : '';

  const rdClkAll = conns.RD_CLK || [];
  const rdEnAll = conns.RD_EN || [];
  const rdAddrAll = conns.RD_ADDR || [];
  const rdDataAll = conns.RD_DATA || [];
  const wrClkAll = conns.WR_CLK || [];
  const wrEnAll = conns.WR_EN || [];
  const wrAddrAll = conns.WR_ADDR || [];
  const wrDataAll = conns.WR_DATA || [];

  const useU32 = width <= 32;
  const initMem = useU32 ? new Uint32Array(size) : new Array(size).fill(0n);
  if (params.INIT !== undefined) {
    const rawInit = String(params.INIT).trim();
    if (/^[01xzXZ]+$/.test(rawInit)) {
      const clean = rawInit.replace(/[xzXZ]/g, '0');
      const total = clean.length;
      for (let wIdx = 0; wIdx < size; wIdx++) {
        const bitEnd = total - wIdx * width;
        if (bitEnd <= 0) break;
        const bitStart = Math.max(0, bitEnd - width);
        const slice = clean.slice(bitStart, bitEnd);
        if (useU32) {
          initMem[wIdx] = parseInt(slice, 2) >>> 0;
        } else {
          initMem[wIdx] = BigInt('0b' + slice);
        }
      }
    }
  }
  const mem = useU32 ? new Uint32Array(initMem) : initMem.slice();

  const rdList = [];
  const outputs = [];
  const clkNetsSet = new Set();
  for (let p = 0; p < rdPorts; p++) {
    const clkEnable = Boolean((rdClkEnBig >> BigInt(p)) & 1n);
    const clkPol = Number((rdClkPolBig >> BigInt(p)) & 1n);
    const clkNet = rdClkAll[p] ?? 0;
    const enNet = rdEnAll[p] ?? 1;
    const addrBits = rdAddrAll.slice(p * abits, (p + 1) * abits);
    const dataBits = rdDataAll.slice(p * width, (p + 1) * width);
    const transMask = Number((rdTransMaskBig >> BigInt(p * Math.max(1, wrPorts))) & ((1n << BigInt(Math.max(1, wrPorts))) - 1n));
    let initVal = 0n;
    if (rdInitStr && /^[01xzXZ]+$/.test(rdInitStr)) {
      const end = rdInitStr.length - p * width;
      if (end > 0) {
        const start = Math.max(0, end - width);
        initVal = BigInt('0b' + rdInitStr.slice(start, end).replace(/[xzXZ]/g, '0'));
      }
    }
    if (clkEnable && clkNet >= 2) clkNetsSet.add(clkNet);
    for (const d of dataBits) if (d >= 2) outputs.push(d);
    rdList.push({
      clkEnable,
      clkPol,
      clkNet,
      enNet,
      addrBits,
      dataBits,
      transMask,
      initVal: useU32 ? Number(initVal & 0xffffffffn) : initVal,
      qVal: useU32 ? Number(initVal & 0xffffffffn) : initVal,
      prevClk: 0,
    });
  }

  const wrList = [];
  for (let p = 0; p < wrPorts; p++) {
    const clkEnable = Boolean((wrClkEnBig >> BigInt(p)) & 1n);
    const clkPol = Number((wrClkPolBig >> BigInt(p)) & 1n);
    const clkNet = wrClkAll[p] ?? 0;
    const enBits = wrEnAll.slice(p * width, (p + 1) * width);
    const addrBits = wrAddrAll.slice(p * abits, (p + 1) * abits);
    const dataBits = wrDataAll.slice(p * width, (p + 1) * width);
    if (clkEnable && clkNet >= 2) clkNetsSet.add(clkNet);
    wrList.push({ clkEnable, clkPol, clkNet, enBits, addrBits, dataBits, prevClk: 0 });
  }

  const readAddr = (v, addrBits) => {
    let addr = 0;
    for (let i = 0; i < addrBits.length; i++) {
      const b = addrBits[i];
      if (b === 1 || (b >= 2 && v[b])) addr |= (1 << i);
    }
    return (addr >>> 0) - offset;
  };

  const writeDataBits = (v, dataBits, val) => {
    let changed = false;
    if (useU32) {
      const u = val >>> 0;
      for (let i = 0; i < dataBits.length; i++) {
        const b = dataBits[i];
        if (b >= 2) {
          const nb = (u >>> i) & 1;
          if (v[b] !== nb) { v[b] = nb; changed = true; }
        }
      }
    } else {
      for (let i = 0; i < dataBits.length; i++) {
        const b = dataBits[i];
        if (b >= 2) {
          const nb = Number((val >> BigInt(i)) & 1n);
          if (v[b] !== nb) { v[b] = nb; changed = true; }
        }
      }
    }
    return changed;
  };

  const readWordFromNets = (v, dataBits) => {
    if (useU32) {
      let val = 0;
      for (let i = 0; i < dataBits.length; i++) {
        const b = dataBits[i];
        if (b === 1 || (b >= 2 && v[b])) val |= (1 << i);
      }
      return val >>> 0;
    }
    let val = 0n;
    for (let i = 0; i < dataBits.length; i++) {
      const b = dataBits[i];
      if (b === 1 || (b >= 2 && v[b])) val |= (1n << BigInt(i));
    }
    return val;
  };

  const driveAsyncReads = (v, force = false) => {
    let changed = false;
    for (let i = 0; i < rdList.length; i++) {
      const rp = rdList[i];
      if (rp.clkEnable) continue;
      const addr = readAddr(v, rp.addrBits);
      if (!force && wrList.length === 0 && addr === rp.lastAsyncAddr) continue;
      rp.lastAsyncAddr = addr;
      const word = (addr >= 0 && addr < size) ? mem[addr] : (useU32 ? 0 : 0n);
      if (writeDataBits(v, rp.dataBits, word)) changed = true;
    }
    return changed;
  };

  return {
    type,
    clkNets: Array.from(clkNetsSet),
    outputs,
    reset(v) {
      if (useU32) mem.set(initMem);
      else for (let i = 0; i < size; i++) mem[i] = initMem[i];
      for (const rp of rdList) {
        rp.qVal = rp.initVal;
        rp.prevClk = rp.clkNet >= 2 ? v[rp.clkNet] : 0;
        rp.lastAsyncAddr = -1;
        if (rp.clkEnable) writeDataBits(v, rp.dataBits, rp.qVal);
      }
      for (const wp of wrList) {
        wp.prevClk = wp.clkNet >= 2 ? v[wp.clkNet] : 0;
      }
      driveAsyncReads(v, true);
    },
    evalComb(v) {
      driveAsyncReads(v);
    },
    isMainPosedgeOnly(mainClkNet) {
      if (mainClkNet < 2) return false;
      for (let i = 0; i < rdList.length; i++) {
        if (rdList[i].clkEnable && (rdList[i].clkNet !== mainClkNet || rdList[i].clkPol !== 1)) {
          return false;
        }
      }
      for (let i = 0; i < wrList.length; i++) {
        if (wrList[i].clkEnable && (wrList[i].clkNet !== mainClkNet || wrList[i].clkPol !== 1)) {
          return false;
        }
      }
      return true;
    },
    clockMainPosedge(v) {
      let changed = false;
      if (rdList.length === 0 && wrList.length === 0) return false;
      const pendingRd = [];
      for (let i = 0; i < rdList.length; i++) {
        const rp = rdList[i];
        if (!rp.clkEnable) continue;
        const en = rp.enNet === 1 ? 1 : (rp.enNet >= 2 ? v[rp.enNet] : 0);
        if (en) {
          const addr = readAddr(v, rp.addrBits);
          pendingRd.push({ rp, addr, preVal: (addr >= 0 && addr < size) ? mem[addr] : (useU32 ? 0 : 0n) });
        }
      }
      let anyWritten = false;
      for (let i = 0; i < wrList.length; i++) {
        const wp = wrList[i];
        if (!wp.clkEnable) continue;
        let anyEn = false;
        if (useU32) {
          let wmask = 0;
          for (let b = 0; b < width; b++) {
            const enNet = wp.enBits[b] ?? 0;
            if (enNet === 1 || (enNet >= 2 && v[enNet])) { wmask |= (1 << b); anyEn = true; }
          }
          if (!anyEn) continue;
          const addr = readAddr(v, wp.addrBits);
          if (addr >= 0 && addr < size) {
            const dval = readWordFromNets(v, wp.dataBits);
            mem[addr] = ((mem[addr] & ~wmask) | (dval & wmask)) >>> 0;
            anyWritten = true;
          }
        } else {
          let wmask = 0n;
          for (let b = 0; b < width; b++) {
            const enNet = wp.enBits[b] ?? 0;
            if (enNet === 1 || (enNet >= 2 && v[enNet])) { wmask |= (1n << BigInt(b)); anyEn = true; }
          }
          if (!anyEn) continue;
          const addr = readAddr(v, wp.addrBits);
          if (addr >= 0 && addr < size) {
            const dval = readWordFromNets(v, wp.dataBits);
            mem[addr] = (mem[addr] & ~wmask) | (dval & wmask);
            anyWritten = true;
          }
        }
      }
      for (let i = 0; i < pendingRd.length; i++) {
        const item = pendingRd[i];
        const val = item.rp.transMask && item.addr >= 0 && item.addr < size
          ? mem[item.addr]
          : item.preVal;
        item.rp.qVal = val;
        if (writeDataBits(v, item.rp.dataBits, val)) changed = true;
      }
      if (anyWritten && driveAsyncReads(v, true)) changed = true;
      return changed;
    },
    clockTick(v) {
      let changed = false;

      // Capture read-before-write sync reads first
      const pendingRd = [];
      for (let i = 0; i < rdList.length; i++) {
        const rp = rdList[i];
        if (!rp.clkEnable) continue;
        const curClk = rp.clkNet === 1 ? 1 : (rp.clkNet >= 2 ? v[rp.clkNet] : 0);
        const edge = rp.clkPol ? (rp.prevClk === 0 && curClk === 1) : (rp.prevClk === 1 && curClk === 0);
        rp.prevClk = curClk;
        if (edge) {
          const en = rp.enNet === 1 ? 1 : (rp.enNet >= 2 ? v[rp.enNet] : 0);
          if (en) {
            const addr = readAddr(v, rp.addrBits);
            pendingRd.push({ rp, addr, preVal: (addr >= 0 && addr < size) ? mem[addr] : (useU32 ? 0 : 0n) });
          }
        }
      }

      // Apply writes on matching clock edges
      for (let i = 0; i < wrList.length; i++) {
        const wp = wrList[i];
        if (!wp.clkEnable) continue;
        const curClk = wp.clkNet === 1 ? 1 : (wp.clkNet >= 2 ? v[wp.clkNet] : 0);
        const edge = wp.clkPol ? (wp.prevClk === 0 && curClk === 1) : (wp.prevClk === 1 && curClk === 0);
        wp.prevClk = curClk;
        if (!edge) continue;
        let anyEn = false;
        if (useU32) {
          let wmask = 0;
          for (let b = 0; b < width; b++) {
            const enNet = wp.enBits[b] ?? 0;
            if (enNet === 1 || (enNet >= 2 && v[enNet])) { wmask |= (1 << b); anyEn = true; }
          }
          if (!anyEn) continue;
          const addr = readAddr(v, wp.addrBits);
          if (addr >= 0 && addr < size) {
            const dval = readWordFromNets(v, wp.dataBits);
            mem[addr] = ((mem[addr] & ~wmask) | (dval & wmask)) >>> 0;
          }
        } else {
          let wmask = 0n;
          for (let b = 0; b < width; b++) {
            const enNet = wp.enBits[b] ?? 0;
            if (enNet === 1 || (enNet >= 2 && v[enNet])) { wmask |= (1n << BigInt(b)); anyEn = true; }
          }
          if (!anyEn) continue;
          const addr = readAddr(v, wp.addrBits);
          if (addr >= 0 && addr < size) {
            const dval = readWordFromNets(v, wp.dataBits);
            mem[addr] = (mem[addr] & ~wmask) | (dval & wmask);
          }
        }
      }

      // Commit sync read outputs (transparent reads see post-write value)
      for (const item of pendingRd) {
        const val = item.rp.transMask && item.addr >= 0 && item.addr < size
          ? mem[item.addr]
          : item.preVal;
        item.rp.qVal = val;
        if (writeDataBits(v, item.rp.dataBits, val)) changed = true;
      }

      // Refresh async read outputs
      if (driveAsyncReads(v)) changed = true;
      return changed;
    },
  };
}

function createStatefulPrimitive(type, conns, params) {
  if (type === '$mem_v2' || type === '$mem') {
    return createYosysMemoryPrimitive(type, conns, params);
  }
  const g1 = (p, def = 0) => (conns[p] && conns[p].length > 0 ? conns[p][0] : def);
  const gv = (p) => conns[p] || [];

  // SRL16E / SRLC32E (Shift Register LUTs)
  if (type === 'SRL16E' || type === 'SRLC32E') {
    const depth = type === 'SRLC32E' ? 32 : 16;
    const clk = g1('CLK');
    const ce = g1('CE', 1);
    const d = g1('D', 0);
    const q = g1('Q', 0);
    const q31 = type === 'SRLC32E' ? g1('Q31', 0) : 0;
    const addrBits = type === 'SRLC32E'
      ? (gv('A').length >= 5 ? gv('A').slice(0, 5) : [g1('A0'), g1('A1'), g1('A2'), g1('A3'), g1('A4')])
      : [g1('A0'), g1('A1'), g1('A2'), g1('A3')];
    const initBig = parseParamBigInt(params.INIT, 0n);
    const sr = new Uint8Array(depth);
    let prevClk = 0;
    const outputs = [];
    if (q >= 2) outputs.push(q);
    if (q31 >= 2) outputs.push(q31);

    const driveOut = (v) => {
      let addr = 0;
      for (let i = 0; i < addrBits.length; i++) {
        const b = addrBits[i];
        if (b === 1 || (b >= 2 && v[b])) addr |= (1 << i);
      }
      if (q >= 2) v[q] = sr[addr & (depth - 1)];
      if (q31 >= 2) v[q31] = sr[depth - 1];
    };

    return {
      type,
      clkNets: clk >= 2 ? [clk] : [],
      outputs,
      reset(v) {
        for (let i = 0; i < depth; i++) sr[i] = Number((initBig >> BigInt(i)) & 1n);
        prevClk = clk >= 2 ? v[clk] : 0;
        driveOut(v);
      },
      evalComb(v) {
        driveOut(v);
      },
      clockTick(v) {
        if (clk < 2) return false;
        const cur = v[clk];
        const rose = prevClk === 0 && cur === 1;
        prevClk = cur;
        if (!rose) return false;
        const ceVal = ce === 1 || (ce >= 2 && v[ce]);
        if (!ceVal) return false;
        const dVal = d === 1 ? 1 : (d >= 2 ? v[d] : 0);
        for (let i = depth - 1; i > 0; i--) sr[i] = sr[i - 1];
        sr[0] = dVal;
        driveOut(v);
        return true;
      },
    };
  }

  // RAM32X1S / RAM64X1S (Distributed LUTRAM)
  if (type === 'RAM32X1S' || type === 'RAM64X1S') {
    const depth = type === 'RAM64X1S' ? 64 : 32;
    const wclk = g1('WCLK');
    const we = g1('WE', 0);
    const d = g1('D', 0);
    const o = g1('O', 0);
    const addrBits = type === 'RAM64X1S'
      ? [g1('A0'), g1('A1'), g1('A2'), g1('A3'), g1('A4'), g1('A5')]
      : [g1('A0'), g1('A1'), g1('A2'), g1('A3'), g1('A4')];
    const initBig = parseParamBigInt(params.INIT, 0n);
    const mem = new Uint8Array(depth);
    let prevClk = 0;
    const outputs = o >= 2 ? [o] : [];

    const readAddr = (v) => {
      let addr = 0;
      for (let i = 0; i < addrBits.length; i++) {
        const b = addrBits[i];
        if (b === 1 || (b >= 2 && v[b])) addr |= (1 << i);
      }
      return addr & (depth - 1);
    };

    return {
      type,
      clkNets: wclk >= 2 ? [wclk] : [],
      outputs,
      reset(v) {
        for (let i = 0; i < depth; i++) mem[i] = Number((initBig >> BigInt(i)) & 1n);
        prevClk = wclk >= 2 ? v[wclk] : 0;
        if (o >= 2) v[o] = mem[readAddr(v)];
      },
      evalComb(v) {
        if (o >= 2) v[o] = mem[readAddr(v)];
      },
      clockTick(v) {
        if (wclk < 2) return false;
        const cur = v[wclk];
        const rose = prevClk === 0 && cur === 1;
        prevClk = cur;
        if (!rose) return false;
        const weVal = we === 1 || (we >= 2 && v[we]);
        if (!weVal) return false;
        const addr = readAddr(v);
        const dVal = d === 1 ? 1 : (d >= 2 ? v[d] : 0);
        mem[addr] = dVal;
        if (o >= 2) v[o] = mem[addr];
        return true;
      },
    };
  }

  // RAMB18E1 / RAMB36E1 (Safe Single/Dual-Port Block RAM)
  if (type === 'RAMB18E1' || type === 'RAMB36E1') {
    const words = 4096;
    const mask = words - 1;
    const mem = new Uint32Array(words);
    const initWords = new Uint32Array(words);
    // Load any INIT_00..INIT_7F parameters (each 256 bits = 8 x 32-bit words)
    for (let k = 0; k < 128; k++) {
      const key = `INIT_${k.toString(16).toUpperCase().padStart(2, '0')}`;
      if (params[key] !== undefined) {
        const rowBig = parseParamBigInt(params[key], 0n);
        for (let w = 0; w < 8; w++) {
          const idx = k * 8 + w;
          if (idx < words) {
            initWords[idx] = Number((rowBig >> BigInt(w * 32)) & 0xffffffffn) >>> 0;
          }
        }
      }
    }

    const clkA = g1('CLKARDCLK', g1('CLKA', 0));
    const enA = g1('ENARDEN', g1('ENA', 1));
    const rstA = g1('RSTRAMARSTRAM', g1('RSTA', 0));
    const weA = gv('WEA');
    const addrA = gv('ADDRARDADDR').length ? gv('ADDRARDADDR') : gv('ADDRA');
    const diA = gv('DIADI').length ? gv('DIADI') : gv('DIA');
    const doA = gv('DOADO').length ? gv('DOADO') : gv('DOA');

    const clkB = g1('CLKBWRCLK', g1('CLKB', 0));
    const enB = g1('ENBWREN', g1('ENB', 1));
    const rstB = g1('RSTRAMB', g1('RSTB', 0));
    const weB = gv('WEBWE').length ? gv('WEBWE') : gv('WEB');
    const addrB = gv('ADDRBWRADDR').length ? gv('ADDRBWRADDR') : gv('ADDRB');
    const diB = gv('DIBDI').length ? gv('DIBDI') : gv('DIB');
    const doB = gv('DOBDO').length ? gv('DOBDO') : gv('DOB');

    let prevClkA = 0;
    let prevClkB = 0;
    let outRegA = 0;
    let outRegB = 0;
    const outputs = [];
    for (const b of doA) if (b >= 2) outputs.push(b);
    for (const b of doB) if (b >= 2) outputs.push(b);
    const clkNets = [];
    if (clkA >= 2) clkNets.push(clkA);
    if (clkB >= 2 && clkB !== clkA) clkNets.push(clkB);

    const anyBitHigh = (v, bits) => {
      for (let i = 0; i < bits.length; i++) {
        const b = bits[i];
        if (b === 1 || (b >= 2 && v[b])) return true;
      }
      return false;
    };

    const addrShiftA = addrA.length >= 14 ? (addrA.length - 12) : 0;
    const addrShiftB = addrB.length >= 14 ? (addrB.length - 12) : 0;

    return {
      type,
      clkNets,
      outputs,
      reset(v) {
        mem.set(initWords);
        outRegA = 0;
        outRegB = 0;
        prevClkA = clkA >= 2 ? v[clkA] : 0;
        prevClkB = clkB >= 2 ? v[clkB] : 0;
        writeBitsUint32(v, doA, 0);
        writeBitsUint32(v, doB, 0);
      },
      evalComb(v) {
        writeBitsUint32(v, doA, outRegA);
        writeBitsUint32(v, doB, outRegB);
      },
      clockTick(v) {
        let changed = false;
        if (clkA >= 2) {
          const curA = v[clkA];
          const roseA = prevClkA === 0 && curA === 1;
          prevClkA = curA;
          if (roseA) {
            const en = enA === 1 || (enA >= 2 && v[enA]);
            const rst = rstA === 1 || (rstA >= 2 && v[rstA]);
            if (en) {
              const rawIdx = (readBitsUint32(v, addrA) >>> addrShiftA) & mask;
              if (anyBitHigh(v, weA)) {
                mem[rawIdx] = readBitsUint32(v, diA);
              }
              outRegA = rst ? 0 : mem[rawIdx];
              writeBitsUint32(v, doA, outRegA);
              changed = true;
            }
          }
        }
        if (clkB >= 2) {
          const curB = v[clkB];
          const roseB = prevClkB === 0 && curB === 1;
          prevClkB = curB;
          if (roseB) {
            const en = enB === 1 || (enB >= 2 && v[enB]);
            const rst = rstB === 1 || (rstB >= 2 && v[rstB]);
            if (en) {
              const rawIdx = (readBitsUint32(v, addrB) >>> addrShiftB) & mask;
              if (anyBitHigh(v, weB)) {
                mem[rawIdx] = readBitsUint32(v, diB);
              }
              outRegB = rst ? 0 : mem[rawIdx];
              writeBitsUint32(v, doB, outRegB);
              changed = true;
            }
          }
        }
        return changed;
      },
    };
  }

  // Synchronous registered DSP48E1 (when PREG > 0 and CLK is connected)
  if (type === 'DSP48E1') {
    const pReg = parseParamInt(params.PREG, 0);
    const clk = g1('CLK', 0);
    if (pReg > 0 && clk >= 2) {
      const aBits = gv('A');
      const bBits = gv('B');
      const cBits = gv('C');
      const pBits = gv('P');
      const pcoutBits = gv('PCOUT');
      const cep = g1('CEP', 1);
      const rstp = g1('RSTP', 0);
      let prevClk = 0;
      let pVal = 0n;
      const outputs = [];
      for (const b of pBits) if (b >= 2) outputs.push(b);
      for (const b of pcoutBits) if (b >= 2) outputs.push(b);

      return {
        type,
        clkNets: [clk],
        outputs,
        reset(v) {
          pVal = 0n;
          prevClk = v[clk];
          writeBitsBigInt(v, pBits, 0n);
          writeBitsBigInt(v, pcoutBits, 0n);
        },
        evalComb(v) {
          writeBitsBigInt(v, pBits, pVal);
          writeBitsBigInt(v, pcoutBits, pVal);
        },
        clockTick(v) {
          const cur = v[clk];
          const rose = prevClk === 0 && cur === 1;
          prevClk = cur;
          if (!rose) return false;
          const rst = rstp === 1 || (rstp >= 2 && v[rstp]);
          const en = cep === 1 || (cep >= 2 && v[cep]);
          if (rst) {
            pVal = 0n;
          } else if (en) {
            const aVal = readBitsBigIntSigned(v, aBits);
            const bVal = readBitsBigIntSigned(v, bBits);
            const cVal = readBitsBigIntSigned(v, cBits);
            pVal = aVal * bVal + cVal;
          }
          writeBitsBigInt(v, pBits, pVal);
          writeBitsBigInt(v, pcoutBits, pVal);
          return true;
        },
      };
    }
  }

  return null;
}

/* ============================================================================
 * Combinational Cell Code Generation Helpers
 * ========================================================================== */

function netExpr(idx) {
  if (idx === 0) return '0';
  if (idx === 1) return '1';
  return `v[${idx}]`;
}

function emitReadWord32(bits, signed, varName) {
  const w = bits.length;
  if (w === 0) return `let ${varName} = 0;`;
  const terms = [];
  for (let i = 0; i < w; i++) {
    const b = bits[i];
    if (b === 0) continue;
    if (b === 1) {
      terms.push(i === 0 ? '1' : String((1 << i) >>> 0));
    } else {
      terms.push(i === 0 ? `v[${b}]` : `(v[${b}]<<${i})`);
    }
  }
  const raw = terms.length > 0 ? `(${terms.join('|')})` : '0';
  if (signed) {
    if (w < 32) {
      const sh = 32 - w;
      return `let ${varName} = ((${raw}<<${sh})>>${sh});`;
    }
    return `let ${varName} = (${raw}|0);`;
  }
  return `let ${varName} = (${raw}>>>0);`;
}

function emitReadWordBigInt(bits, signed, varName) {
  const w = bits.length;
  if (w === 0) return `let ${varName} = 0n;`;
  const lines = [`let ${varName} = 0n;`];
  // Group into 30-bit chunks for compact, fast BigInt assembly
  for (let base = 0; base < w; base += 30) {
    const chunkLen = Math.min(30, w - base);
    const terms = [];
    for (let i = 0; i < chunkLen; i++) {
      const b = bits[base + i];
      if (b === 0) continue;
      if (b === 1) terms.push(String(1 << i));
      else terms.push(i === 0 ? `v[${b}]` : `(v[${b}]<<${i})`);
    }
    if (terms.length > 0) {
      const chunkExpr = `BigInt(${terms.join('|')})`;
      lines.push(base === 0 ? `${varName} = ${chunkExpr};` : `${varName} |= (${chunkExpr} << ${base}n);`);
    }
  }
  if (signed && w > 0) {
    const msb = bits[w - 1];
    if (msb === 1) {
      lines.push(`${varName} -= (1n << ${w}n);`);
    } else if (msb >= 2) {
      lines.push(`if (v[${msb}]) ${varName} -= (1n << ${w}n);`);
    }
  }
  return lines.join(' ');
}

function emitWriteWord32(yBits, varName) {
  const lines = [];
  for (let i = 0; i < yBits.length; i++) {
    const y = yBits[i];
    if (y < 2) continue;
    lines.push(i === 0 ? `v[${y}] = ${varName}&1;` : `v[${y}] = (${varName}>>>${i})&1;`);
  }
  return lines.join(' ');
}

function emitWriteWordBigInt(yBits, varName) {
  const lines = [];
  for (let i = 0; i < yBits.length; i++) {
    const y = yBits[i];
    if (y < 2) continue;
    lines.push(i === 0 ? `v[${y}] = Number(${varName}&1n);` : `v[${y}] = Number((${varName}>>${i}n)&1n);`);
  }
  return lines.join(' ');
}

function emitWriteCondBit(yBits, condExpr) {
  const lines = [];
  if (yBits.length > 0 && yBits[0] >= 2) {
    lines.push(`v[${yBits[0]}] = (${condExpr}) ? 1 : 0;`);
  }
  for (let i = 1; i < yBits.length; i++) {
    if (yBits[i] >= 2) lines.push(`v[${yBits[i]}] = 0;`);
  }
  return lines.join(' ');
}

function emitLatchJs(latch) {
  const q = latch.q;
  if (q < 2) return '';
  const parts = [];

  if (latch.e !== undefined) {
    const enCond = latch.enPol ? `${netExpr(latch.e)}` : `(!${netExpr(latch.e)})`;
    const fullEn = latch.ge !== undefined ? `(${enCond} && ${netExpr(latch.ge)})` : enCond;
    parts.push(`if (${fullEn}) v[${q}] = ${netExpr(latch.d)};`);
  }
  if (latch.arstPol !== undefined) {
    const rCond = latch.arstPol ? `${netExpr(latch.r)}` : `(!${netExpr(latch.r)})`;
    parts.push(`if (${rCond}) v[${q}] = ${latch.arstVal};`);
  }
  if (latch.setPol !== undefined && latch.clrPol !== undefined) {
    const sCond = latch.setPol ? `${netExpr(latch.s)}` : `(!${netExpr(latch.s)})`;
    const rCond = latch.clrPol ? `${netExpr(latch.r)}` : `(!${netExpr(latch.r)})`;
    // Reset has priority over Set in Yosys simcells
    parts.push(`if (${rCond}) v[${q}] = 0; else if (${sCond}) v[${q}] = 1;`);
  }
  return parts.join(' ');
}

function emitSimpleGateExpr(node, exprOf, costOf) {
  if (node.isLatch) return null;
  const { type, conns } = node;
  const g1 = (p, def = 0) => (conns[p] && conns[p].length > 0 ? conns[p][0] : def);
  switch (type) {
    case '$_BUF_':
    case 'IBUF':
    case 'OBUF':
    case 'BUFG':
    case 'BUF': {
      const y = type === '$_BUF_' ? g1('Y') : g1('O');
      const a = type === '$_BUF_' ? g1('A') : g1('I');
      return y >= 2 ? { y, expr: exprOf(a), cost: costOf(a) } : null;
    }
    case 'VCC': {
      const y = g1('P', g1('Y'));
      return y >= 2 ? { y, expr: '1', cost: 0 } : null;
    }
    case 'GND': {
      const y = g1('G', g1('Y'));
      return y >= 2 ? { y, expr: '0', cost: 0 } : null;
    }
    case '$_NOT_':
    case 'INV': {
      const y = type === '$_NOT_' ? g1('Y') : g1('O');
      const a = type === '$_NOT_' ? g1('A') : g1('I');
      return y >= 2 ? { y, expr: `(${exprOf(a)}^1)`, cost: costOf(a) + 1 } : null;
    }
    case '$_AND_': {
      const y = g1('Y'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `(${exprOf(a)}&${exprOf(b)})`, cost: costOf(a) + costOf(b) + 1 } : null;
    }
    case '$_NAND_': {
      const y = g1('Y'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `((${exprOf(a)}&${exprOf(b)})^1)`, cost: costOf(a) + costOf(b) + 1 } : null;
    }
    case '$_OR_': {
      const y = g1('Y'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `(${exprOf(a)}|${exprOf(b)})`, cost: costOf(a) + costOf(b) + 1 } : null;
    }
    case '$_NOR_': {
      const y = g1('Y'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `((${exprOf(a)}|${exprOf(b)})^1)`, cost: costOf(a) + costOf(b) + 1 } : null;
    }
    case '$_XOR_': {
      const y = g1('Y'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `(${exprOf(a)}^${exprOf(b)})`, cost: costOf(a) + costOf(b) + 1 } : null;
    }
    case '$_XNOR_': {
      const y = g1('Y'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `((${exprOf(a)}^${exprOf(b)})^1)`, cost: costOf(a) + costOf(b) + 1 } : null;
    }
    case '$_ANDNOT_': {
      const y = g1('Y'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `(${exprOf(a)}&(${exprOf(b)}^1))`, cost: costOf(a) + costOf(b) + 1 } : null;
    }
    case '$_ORNOT_': {
      const y = g1('Y'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `(${exprOf(a)}|(${exprOf(b)}^1))`, cost: costOf(a) + costOf(b) + 1 } : null;
    }
    case '$_MUX_': {
      if (node.rawAZ || node.rawBZ) return null;
      const y = g1('Y'), s = g1('S'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `(${exprOf(s)}?${exprOf(b)}:${exprOf(a)})`, cost: costOf(s) + costOf(a) + costOf(b) + 2 } : null;
    }
    case '$_NMUX_': {
      const y = g1('Y'), s = g1('S'), a = g1('A'), b = g1('B');
      return y >= 2 ? { y, expr: `((${exprOf(s)}?${exprOf(b)}:${exprOf(a)})^1)`, cost: costOf(s) + costOf(a) + costOf(b) + 2 } : null;
    }
    case '$_AOI3_': {
      const y = g1('Y'), a = g1('A'), b = g1('B'), c = g1('C');
      return y >= 2 ? { y, expr: `(((${exprOf(a)}&${exprOf(b)})|${exprOf(c)})^1)`, cost: costOf(a) + costOf(b) + costOf(c) + 2 } : null;
    }
    case '$_OAI3_': {
      const y = g1('Y'), a = g1('A'), b = g1('B'), c = g1('C');
      return y >= 2 ? { y, expr: `(((${exprOf(a)}|${exprOf(b)})&${exprOf(c)})^1)`, cost: costOf(a) + costOf(b) + costOf(c) + 2 } : null;
    }
    case '$_AOI4_': {
      const y = g1('Y'), a = g1('A'), b = g1('B'), c = g1('C'), d = g1('D');
      return y >= 2 ? { y, expr: `(((${exprOf(a)}&${exprOf(b)})|(${exprOf(c)}&${exprOf(d)}))^1)`, cost: costOf(a) + costOf(b) + costOf(c) + costOf(d) + 3 } : null;
    }
    case '$_OAI4_': {
      const y = g1('Y'), a = g1('A'), b = g1('B'), c = g1('C'), d = g1('D');
      return y >= 2 ? { y, expr: `(((${exprOf(a)}|${exprOf(b)})&(${exprOf(c)}|${exprOf(d)}))^1)`, cost: costOf(a) + costOf(b) + costOf(c) + costOf(d) + 3 } : null;
    }
    default:
      return null;
  }
}

function emitCombNodeJs(node, id) {
  if (node.isLatch) {
    return emitLatchJs(node.latch);
  }
  const { type, conns, params } = node;
  const g1 = (p, def = 0) => (conns[p] && conns[p].length > 0 ? conns[p][0] : def);
  const gv = (p) => conns[p] || [];

  // 1-bit simplemap gates
  switch (type) {
    case '$_BUF_':
    case 'IBUF':
    case 'OBUF':
    case 'BUFG':
    case 'BUF': {
      const y = type === '$_BUF_' ? g1('Y') : g1('O');
      const a = type === '$_BUF_' ? g1('A') : g1('I');
      return y >= 2 ? `v[${y}] = ${netExpr(a)};` : '';
    }
    case 'BUFGCE': {
      const y = g1('O'), a = g1('I'), ce = g1('CE', 1);
      return y >= 2 ? `v[${y}] = ${netExpr(ce)} ? ${netExpr(a)} : 0;` : '';
    }
    case 'VCC': {
      const y = g1('P', g1('Y'));
      return y >= 2 ? `v[${y}] = 1;` : '';
    }
    case 'GND': {
      const y = g1('G', g1('Y'));
      return y >= 2 ? `v[${y}] = 0;` : '';
    }
    case '$_NOT_':
    case 'INV': {
      const y = type === '$_NOT_' ? g1('Y') : g1('O');
      const a = type === '$_NOT_' ? g1('A') : g1('I');
      return y >= 2 ? `v[${y}] = ${netExpr(a)} ^ 1;` : '';
    }
    case '$_AND_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ${netExpr(g1('A'))} & ${netExpr(g1('B'))};` : '';
    }
    case '$_NAND_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = (${netExpr(g1('A'))} & ${netExpr(g1('B'))}) ^ 1;` : '';
    }
    case '$_OR_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ${netExpr(g1('A'))} | ${netExpr(g1('B'))};` : '';
    }
    case '$_NOR_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = (${netExpr(g1('A'))} | ${netExpr(g1('B'))}) ^ 1;` : '';
    }
    case '$_XOR_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ${netExpr(g1('A'))} ^ ${netExpr(g1('B'))};` : '';
    }
    case '$_XNOR_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = (${netExpr(g1('A'))} ^ ${netExpr(g1('B'))}) ^ 1;` : '';
    }
    case '$_ANDNOT_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ${netExpr(g1('A'))} & (${netExpr(g1('B'))} ^ 1);` : '';
    }
    case '$_ORNOT_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ${netExpr(g1('A'))} | (${netExpr(g1('B'))} ^ 1);` : '';
    }
    case '$_MUX_': {
      const y = g1('Y');
      if (y < 2) return '';
      const aExpr = (node.rawAZ && node.rawAZ[0]) ? `(ext ? ext[${y}] : 1)` : netExpr(g1('A'));
      const bExpr = (node.rawBZ && node.rawBZ[0]) ? `(ext ? ext[${y}] : 1)` : netExpr(g1('B'));
      return `v[${y}] = ${netExpr(g1('S'))} ? ${bExpr} : ${aExpr};`;
    }
    case '$_NMUX_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = (${netExpr(g1('S'))} ? ${netExpr(g1('B'))} : ${netExpr(g1('A'))}) ^ 1;` : '';
    }
    case '$_MUX4_': {
      const y = g1('Y');
      if (y < 2) return '';
      return `v[${y}] = ${netExpr(g1('T'))} ? (${netExpr(g1('S'))} ? ${netExpr(g1('D'))} : ${netExpr(g1('C'))}) : (${netExpr(g1('S'))} ? ${netExpr(g1('B'))} : ${netExpr(g1('A'))});`;
    }
    case '$_MUX8_': {
      const y = g1('Y');
      if (y < 2) return '';
      const lo = `(${netExpr(g1('T'))} ? (${netExpr(g1('S'))} ? ${netExpr(g1('D'))} : ${netExpr(g1('C'))}) : (${netExpr(g1('S'))} ? ${netExpr(g1('B'))} : ${netExpr(g1('A'))}))`;
      const hi = `(${netExpr(g1('T'))} ? (${netExpr(g1('S'))} ? ${netExpr(g1('H'))} : ${netExpr(g1('G'))}) : (${netExpr(g1('S'))} ? ${netExpr(g1('F'))} : ${netExpr(g1('E'))}))`;
      return `v[${y}] = ${netExpr(g1('U'))} ? ${hi} : ${lo};`;
    }
    case '$_MUX16_': {
      const y = g1('Y');
      if (y < 2) return '';
      const ins = ['A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P'].map((p) => netExpr(g1(p)));
      const idx = `(${netExpr(g1('S'))}|(${netExpr(g1('T'))}<<1)|(${netExpr(g1('U'))}<<2)|(${netExpr(g1('V'))}<<3))`;
      return `v[${y}] = [${ins.join(',')}][${idx}];`;
    }
    case '$_AOI3_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ((${netExpr(g1('A'))} & ${netExpr(g1('B'))}) | ${netExpr(g1('C'))}) ^ 1;` : '';
    }
    case '$_OAI3_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ((${netExpr(g1('A'))} | ${netExpr(g1('B'))}) & ${netExpr(g1('C'))}) ^ 1;` : '';
    }
    case '$_AOI4_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ((${netExpr(g1('A'))} & ${netExpr(g1('B'))}) | (${netExpr(g1('C'))} & ${netExpr(g1('D'))})) ^ 1;` : '';
    }
    case '$_OAI4_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ((${netExpr(g1('A'))} | ${netExpr(g1('B'))}) & (${netExpr(g1('C'))} | ${netExpr(g1('D'))})) ^ 1;` : '';
    }
    case '$_TBUF_': {
      const y = g1('Y');
      return y >= 2 ? `v[${y}] = ${netExpr(g1('E'))} ? ${netExpr(g1('A'))} : (ext ? ext[${y}] : 1);` : '';
    }
    case 'OBUFT': {
      const y = g1('O');
      return y >= 2 ? `v[${y}] = (!${netExpr(g1('T'))}) ? ${netExpr(g1('I'))} : (ext ? ext[${y}] : 1);` : '';
    }
    case 'IOBUF': {
      const o = g1('O'), io = g1('IO'), i = g1('I'), t = g1('T');
      let s = '';
      if (io >= 2) s += `v[${io}] = (!${netExpr(t)}) ? ${netExpr(i)} : (ext ? ext[${io}] : 1); `;
      if (o >= 2) s += `v[${o}] = ${netExpr(io)};`;
      return s;
    }
    case 'MUXF7':
    case 'MUXF8': {
      const y = g1('O');
      return y >= 2 ? `v[${y}] = ${netExpr(g1('S'))} ? ${netExpr(g1('I1'))} : ${netExpr(g1('I0'))};` : '';
    }
    case 'LUT1':
    case 'LUT2':
    case 'LUT3':
    case 'LUT4':
    case 'LUT5':
    case 'LUT6': {
      const k = Number(type[3]);
      const y = g1('O');
      if (y < 2) return '';
      const initBig = parseParamBigInt(params.INIT, 0n);
      const terms = [];
      for (let i = 0; i < k; i++) {
        const inp = g1(`I${i}`);
        if (inp === 0) continue;
        if (inp === 1) terms.push(String(1 << i));
        else terms.push(i === 0 ? `v[${inp}]` : `(v[${inp}]<<${i})`);
      }
      const idxExpr = terms.length > 0 ? `(${terms.join('|')})` : '0';
      if (k <= 5) {
        const lo = Number(initBig & 0xffffffffn) >>> 0;
        return `v[${y}] = (${lo} >>> ${idxExpr}) & 1;`;
      }
      const lo = Number(initBig & 0xffffffffn) >>> 0;
      const hi = Number((initBig >> 32n) & 0xffffffffn) >>> 0;
      const iv = `_l${id}`;
      return `const ${iv} = ${idxExpr}; v[${y}] = (${iv} < 32 ? (${lo} >>> ${iv}) : (${hi} >>> (${iv} - 32))) & 1;`;
    }
    case '$lut': {
      const y = g1('Y');
      if (y < 2) return '';
      const aBits = gv('A');
      const k = aBits.length;
      const lutBig = parseParamBigInt(params.LUT, 0n);
      const terms = [];
      for (let i = 0; i < k; i++) {
        const inp = aBits[i];
        if (inp === 0) continue;
        if (inp === 1) terms.push(String(1 << i));
        else terms.push(i === 0 ? `v[${inp}]` : `(v[${inp}]<<${i})`);
      }
      const idxExpr = terms.length > 0 ? `(${terms.join('|')})` : '0';
      if (k <= 5) {
        const lo = Number(lutBig & 0xffffffffn) >>> 0;
        return `v[${y}] = (${lo} >>> ${idxExpr}) & 1;`;
      }
      if (k === 6) {
        const lo = Number(lutBig & 0xffffffffn) >>> 0;
        const hi = Number((lutBig >> 32n) & 0xffffffffn) >>> 0;
        const iv = `_l${id}`;
        return `const ${iv} = ${idxExpr}; v[${y}] = (${iv} < 32 ? (${lo} >>> ${iv}) : (${hi} >>> (${iv} - 32))) & 1;`;
      }
      return `v[${y}] = Number((${lutBig}n >> BigInt(${idxExpr})) & 1n);`;
    }
    case 'CARRY4': {
      const ci = g1('CI', 0);
      const cyinit = g1('CYINIT', 0);
      const di = gv('DI');
      const s = gv('S');
      const o = gv('O');
      const co = gv('CO');
      const cinExpr = ci === 0 ? netExpr(cyinit) : (cyinit === 0 ? netExpr(ci) : `(${netExpr(ci)}|${netExpr(cyinit)})`);
      const lines = [`let _c${id} = ${cinExpr};`];
      for (let i = 0; i < 4; i++) {
        const si = netExpr(s[i] ?? 0);
        const dii = netExpr(di[i] ?? 0);
        if (o[i] >= 2) lines.push(`v[${o[i]}] = ${si} ^ _c${id};`);
        lines.push(`_c${id} = ${si} ? _c${id} : ${dii};`);
        if (co[i] >= 2) lines.push(`v[${co[i]}] = _c${id};`);
      }
      return lines.join(' ');
    }
    case 'MMCME2_BASE':
    case 'MMCME2_ADV':
    case 'PLLE2_BASE':
    case 'PLLE2_ADV': {
      const clkIn = g1('CLKIN1', g1('CLKIN', 0));
      const rst = g1('RST', 0);
      const pwrdwn = g1('PWRDWN', 0);
      const clkExpr = netExpr(clkIn);
      const lines = [];
      const passPorts = ['CLKOUT0', 'CLKOUT1', 'CLKOUT2', 'CLKOUT3', 'CLKOUT4', 'CLKOUT5', 'CLKOUT6', 'CLKFBOUT'];
      const invPorts = ['CLKOUT0B', 'CLKOUT1B', 'CLKOUT2B', 'CLKOUT3B', 'CLKFBOUTB'];
      for (const pName of passPorts) {
        const y = g1(pName, 0);
        if (y >= 2) lines.push(`v[${y}] = ${clkExpr};`);
      }
      for (const pName of invPorts) {
        const y = g1(pName, 0);
        if (y >= 2) lines.push(`v[${y}] = ${clkExpr} ^ 1;`);
      }
      const locked = g1('LOCKED', 0);
      if (locked >= 2) {
        const notRst = `(${netExpr(rst)} ^ 1)`;
        lines.push(pwrdwn === 0 ? `v[${locked}] = ${notRst};` : `v[${locked}] = ${notRst} & (${netExpr(pwrdwn)} ^ 1);`);
      }
      return lines.join(' ');
    }
    case 'DSP48E1': {
      const dA = gv('A');
      const dB = gv('B');
      const dC = gv('C');
      const dP = gv('P');
      const dPcout = gv('PCOUT');
      if (dP.length === 0 && dPcout.length === 0) return '';
      const aVar = `_da${id}`, bVar = `_db${id}`, cVar = `_dc${id}`, pVar = `_dp${id}`;
      const stmts = [
        emitReadWordBigInt(dA, true, aVar),
        emitReadWordBigInt(dB, true, bVar),
        emitReadWordBigInt(dC, true, cVar),
        `const ${pVar} = (${aVar} * ${bVar}) + ${cVar};`,
      ];
      if (dP.length > 0) stmts.push(emitWriteWordBigInt(dP, pVar));
      if (dPcout.length > 0) stmts.push(emitWriteWordBigInt(dPcout, pVar));
      return stmts.join(' ');
    }
    default:
      break;
  }

  // Word-level Yosys Combinational Fallback Cells
  const aBits = gv('A');
  const bBits = gv('B');
  const yBits = gv('Y');
  const sBits = gv('S');
  const aSigned = (parseParamInt(params.A_SIGNED, 0) & 1) === 1;
  const bSigned = (parseParamInt(params.B_SIGNED, 0) & 1) === 1;
  const aW = aBits.length;
  const bW = bBits.length;
  const yW = yBits.length;

  switch (type) {
    case '$pos':
    case '$not': {
      const inv = type === '$not';
      const lines = [];
      for (let i = 0; i < yW; i++) {
        const y = yBits[i];
        if (y < 2) continue;
        const src = i < aW ? aBits[i] : (aSigned && aW > 0 ? aBits[aW - 1] : 0);
        lines.push(inv ? `v[${y}] = ${netExpr(src)} ^ 1;` : `v[${y}] = ${netExpr(src)};`);
      }
      return lines.join(' ');
    }
    case '$and':
    case '$or':
    case '$xor':
    case '$xnor': {
      const op = type === '$and' ? '&' : type === '$or' ? '|' : '^';
      const inv = type === '$xnor';
      const lines = [];
      for (let i = 0; i < yW; i++) {
        const y = yBits[i];
        if (y < 2) continue;
        const sa = i < aW ? aBits[i] : (aSigned && aW > 0 ? aBits[aW - 1] : 0);
        const sb = i < bW ? bBits[i] : (bSigned && bW > 0 ? bBits[bW - 1] : 0);
        const expr = `(${netExpr(sa)} ${op} ${netExpr(sb)})`;
        lines.push(inv ? `v[${y}] = ${expr} ^ 1;` : `v[${y}] = ${expr};`);
      }
      return lines.join(' ');
    }
    case '$tribuf': {
      const en = netExpr(g1('EN', 1));
      const lines = [];
      for (let i = 0; i < yW; i++) {
        if (yBits[i] >= 2) lines.push(`v[${yBits[i]}] = ${en} ? ${netExpr(aBits[i] ?? 0)} : (ext ? ext[${yBits[i]}] : 1);`);
      }
      return lines.join(' ');
    }
    case '$mux': {
      const s = netExpr(g1('S', 0));
      const lines = [];
      for (let i = 0; i < yW; i++) {
        const y = yBits[i];
        if (y < 2) continue;
        const aExpr = (node.rawAZ && node.rawAZ[i]) ? `(ext ? ext[${y}] : 1)` : netExpr(aBits[i] ?? 0);
        const bExpr = (node.rawBZ && node.rawBZ[i]) ? `(ext ? ext[${y}] : 1)` : netExpr(bBits[i] ?? 0);
        lines.push(`v[${y}] = ${s} ? ${bExpr} : ${aExpr};`);
      }
      return lines.join(' ');
    }
    case '$pmux': {
      const numSel = sBits.length;
      const lines = [];
      for (let i = 0; i < yW; i++) {
        if (yBits[i] >= 2) lines.push(`v[${yBits[i]}] = ${netExpr(aBits[i] ?? 0)};`);
      }
      for (let k = 0; k < numSel; k++) {
        const sk = netExpr(sBits[k]);
        const assigns = [];
        for (let i = 0; i < yW; i++) {
          if (yBits[i] >= 2) assigns.push(`v[${yBits[i]}] = ${netExpr(bBits[k * yW + i] ?? 0)};`);
        }
        if (assigns.length > 0) {
          lines.push(`if (${sk}) { ${assigns.join(' ')} }`);
        }
      }
      return lines.join(' ');
    }
    case '$reduce_and':
    case '$reduce_or':
    case '$reduce_bool':
    case '$reduce_xor':
    case '$reduce_xnor':
    case '$logic_not': {
      if (aW === 0) {
        const defVal = (type === '$reduce_and' || type === '$reduce_xnor' || type === '$logic_not') ? '1' : '0';
        return emitWriteCondBit(yBits, defVal);
      }
      if (type === '$reduce_and') {
        return emitWriteCondBit(yBits, aBits.map(netExpr).join(' & '));
      }
      if (type === '$reduce_or' || type === '$reduce_bool') {
        return emitWriteCondBit(yBits, aBits.map(netExpr).join(' | '));
      }
      if (type === '$logic_not') {
        return emitWriteCondBit(yBits, `!(${aBits.map(netExpr).join(' | ')})`);
      }
      if (type === '$reduce_xor') {
        return emitWriteCondBit(yBits, aBits.map(netExpr).join(' ^ '));
      }
      return emitWriteCondBit(yBits, `(${aBits.map(netExpr).join(' ^ ')}) ^ 1`);
    }
    case '$logic_and':
    case '$logic_or': {
      const aOr = aW > 0 ? `(${aBits.map(netExpr).join(' | ')})` : '0';
      const bOr = bW > 0 ? `(${bBits.map(netExpr).join(' | ')})` : '0';
      const op = type === '$logic_and' ? '&&' : '||';
      return emitWriteCondBit(yBits, `${aOr} ${op} ${bOr}`);
    }
    case '$neg': {
      const useBig = Math.max(aW, yW) > 31;
      const aVar = `_a${id}`, rVar = `_r${id}`;
      if (!useBig) {
        return `${emitReadWord32(aBits, aSigned, aVar)} const ${rVar} = (-${aVar}) >>> 0; ${emitWriteWord32(yBits, rVar)}`;
      }
      return `${emitReadWordBigInt(aBits, aSigned, aVar)} const ${rVar} = -${aVar}; ${emitWriteWordBigInt(yBits, rVar)}`;
    }
    case '$add':
    case '$sub':
    case '$mul':
    case '$div':
    case '$mod': {
      const maxW = Math.max(aW, bW, yW);
      const useBig = type === '$mul' ? (aW + bW > 31 || yW > 31) : (maxW > 31);
      const aVar = `_a${id}`, bVar = `_b${id}`, rVar = `_r${id}`;
      const op = type === '$add' ? '+' : type === '$sub' ? '-' : type === '$mul' ? '*' : type === '$div' ? '/' : '%';
      if (!useBig) {
        let calc;
        if (type === '$div' || type === '$mod') {
          calc = `const ${rVar} = ${bVar} === 0 ? 0 : ((${aVar} ${op} ${bVar}) | 0);`;
        } else {
          calc = `const ${rVar} = (${aVar} ${op} ${bVar}) >>> 0;`;
        }
        return `${emitReadWord32(aBits, aSigned, aVar)} ${emitReadWord32(bBits, bSigned, bVar)} ${calc} ${emitWriteWord32(yBits, rVar)}`;
      }
      const calc = (type === '$div' || type === '$mod')
        ? `const ${rVar} = ${bVar} === 0n ? 0n : (${aVar} ${op} ${bVar});`
        : `const ${rVar} = ${aVar} ${op} ${bVar};`;
      return `${emitReadWordBigInt(aBits, aSigned, aVar)} ${emitReadWordBigInt(bBits, bSigned, bVar)} ${calc} ${emitWriteWordBigInt(yBits, rVar)}`;
    }
    case '$eq':
    case '$ne':
    case '$eqx':
    case '$nex':
    case '$lt':
    case '$le':
    case '$gt':
    case '$ge': {
      const maxW = Math.max(aW, bW);
      const opMap = { $eq: '===', $eqx: '===', $ne: '!==', $nex: '!==', $lt: '<', $le: '<=', $gt: '>', $ge: '>=' };
      const op = opMap[type];
      const aVar = `_a${id}`, bVar = `_b${id}`;
      if (maxW <= 31 || (maxW === 32 && aSigned === bSigned)) {
        return `${emitReadWord32(aBits, aSigned, aVar)} ${emitReadWord32(bBits, bSigned, bVar)} ${emitWriteCondBit(yBits, `${aVar} ${op} ${bVar}`)}`;
      }
      return `${emitReadWordBigInt(aBits, aSigned, aVar)} ${emitReadWordBigInt(bBits, bSigned, bVar)} ${emitWriteCondBit(yBits, `${aVar} ${op} ${bVar}`)}`;
    }
    case '$shl':
    case '$sshl':
    case '$shr':
    case '$sshr': {
      const maxW = Math.max(aW, yW);
      const aVar = `_a${id}`, bVar = `_b${id}`, rVar = `_r${id}`;
      if (maxW <= 31 && bW <= 30) {
        const readA = emitReadWord32(aBits, aSigned, aVar);
        const readB = emitReadWord32(bBits, false, bVar);
        let calc;
        if (type === '$shl' || type === '$sshl') {
          calc = `const ${rVar} = (${bVar} >= ${yW} ? 0 : ((${aVar} << ${bVar}) >>> 0));`;
        } else if (type === '$shr') {
          const maskedA = aSigned ? `(${aVar} & ${(1 << aW) - 1})` : aVar;
          calc = `const ${rVar} = (${bVar} >= 32 ? 0 : (${maskedA} >>> ${bVar}));`;
        } else {
          // $sshr: arithmetic right shift when aSigned, else logical right shift
          if (aSigned) {
            calc = `const ${rVar} = (${bVar} >= 31 ? (${aVar} < 0 ? 0xffffffff : 0) : ((${aVar} >> ${bVar}) >>> 0));`;
          } else {
            calc = `const ${rVar} = (${bVar} >= 32 ? 0 : (${aVar} >>> ${bVar}));`;
          }
        }
        return `${readA} ${readB} ${calc} ${emitWriteWord32(yBits, rVar)}`;
      }
      const readA = emitReadWordBigInt(aBits, aSigned, aVar);
      const readB = emitReadWordBigInt(bBits, false, bVar);
      let calc;
      if (type === '$shl' || type === '$sshl') {
        calc = `const ${rVar} = (${bVar} >= ${yW}n ? 0n : (${aVar} << ${bVar}));`;
      } else if (type === '$shr') {
        const mask = aSigned ? `(${aVar} & ((1n << ${aW}n) - 1n))` : aVar;
        calc = `const ${rVar} = (${bVar} >= ${aW}n ? 0n : (${mask} >> ${bVar}));`;
      } else {
        if (aSigned) {
          calc = `const ${rVar} = (${bVar} >= ${aW}n ? (${aVar} < 0n ? -1n : 0n) : (${aVar} >> ${bVar}));`;
        } else {
          calc = `const ${rVar} = (${bVar} >= ${aW}n ? 0n : (${aVar} >> ${bVar}));`;
        }
      }
      return `${readA} ${readB} ${calc} ${emitWriteWordBigInt(yBits, rVar)}`;
    }
    case '$shift':
    case '$shiftx': {
      const aVar = `_a${id}`, bVar = `_b${id}`, rVar = `_r${id}`;
      const useBig = Math.max(aW, yW) > 31 || bW > 30;
      if (!useBig) {
        const readA = emitReadWord32(aBits, aSigned, aVar);
        const readB = emitReadWord32(bBits, bSigned, bVar);
        const calc = bSigned
          ? `const ${rVar} = (${bVar} < 0 ? (-${bVar} >= ${yW} ? 0 : ((${aVar} << (-${bVar})) >>> 0)) : (${bVar} >= 32 ? 0 : (${aVar} >>> ${bVar})));`
          : `const ${rVar} = (${bVar} >= 32 ? 0 : (${aVar} >>> ${bVar}));`;
        return `${readA} ${readB} ${calc} ${emitWriteWord32(yBits, rVar)}`;
      }
      const readA = emitReadWordBigInt(aBits, aSigned, aVar);
      const readB = emitReadWordBigInt(bBits, bSigned, bVar);
      const calc = bSigned
        ? `const ${rVar} = (${bVar} < 0n ? (-${bVar} >= ${yW}n ? 0n : (${aVar} << (-${bVar}))) : (${bVar} >= ${aW}n ? 0n : (${aVar} >> ${bVar})));`
        : `const ${rVar} = (${bVar} >= ${aW}n ? 0n : (${aVar} >> ${bVar}));`;
      return `${readA} ${readB} ${calc} ${emitWriteWordBigInt(yBits, rVar)}`;
    }
    default:
      return '';
  }
}

/* ============================================================================
 * FF Next-State Code Generation
 * ========================================================================== */

function emitFfCaptureJs(ff, tmpIdx) {
  const dExpr = ff.dInv ? `(${netExpr(ff.d)} ^ 1)` : netExpr(ff.d);
  let rhs = dExpr;

  // Enable gating
  if (ff.e !== undefined) {
    const enCond = ff.enPol ? netExpr(ff.e) : `(!${netExpr(ff.e)})`;
    if (ff.srstPol !== undefined && !ff.srstOverEn) {
      // SDFFCE: enable gates sync reset too
      const srCond = ff.srstPol ? netExpr(ff.r) : `(!${netExpr(ff.r)})`;
      rhs = `${enCond} ? (${srCond} ? ${ff.srstVal} : ${dExpr}) : v[${ff.q}]`;
    } else {
      rhs = `${enCond} ? ${dExpr} : v[${ff.q}]`;
    }
  }

  // Sync reset with priority over enable (SDFF / SDFFE / FDRE / FDSE)
  if (ff.srstPol !== undefined && ff.srstOverEn) {
    const srCond = ff.srstPol ? netExpr(ff.r) : `(!${netExpr(ff.r)})`;
    rhs = `${srCond} ? ${ff.srstVal} : (${rhs})`;
  }

  // Async load (ALDFF / ALDFFE)
  if (ff.aloadPol !== undefined) {
    const lCond = ff.aloadPol ? netExpr(ff.l) : `(!${netExpr(ff.l)})`;
    rhs = `${lCond} ? ${netExpr(ff.ad)} : (${rhs})`;
  }

  // Async reset (ADFF / FDCE / FDPE)
  if (ff.arstPol !== undefined) {
    const arCond = ff.arstPol ? netExpr(ff.r) : `(!${netExpr(ff.r)})`;
    rhs = `${arCond} ? ${ff.arstVal} : (${rhs})`;
  }

  // Async set/reset (DFFSR / DFFSRE) — R overrides S
  if (ff.setPol !== undefined && ff.clrPol !== undefined) {
    const sCond = ff.setPol ? netExpr(ff.s) : `(!${netExpr(ff.s)})`;
    const rCond = ff.clrPol ? netExpr(ff.r) : `(!${netExpr(ff.r)})`;
    rhs = `${rCond} ? 0 : (${sCond} ? 1 : (${rhs}))`;
  }

  return `tmp[${tmpIdx}] = ${rhs};`;
}

function emitFfAsyncOverrideJs(ff) {
  const q = ff.q;
  if (q < 2) return '';
  if (ff.arstPol !== undefined) {
    const cond = ff.arstPol ? netExpr(ff.r) : `(!${netExpr(ff.r)})`;
    return `if (${cond} && v[${q}] !== ${ff.arstVal}) { v[${q}] = ${ff.arstVal}; _achg = 1; }`;
  }
  if (ff.setPol !== undefined && ff.clrPol !== undefined) {
    const rCond = ff.clrPol ? netExpr(ff.r) : `(!${netExpr(ff.r)})`;
    const sCond = ff.setPol ? netExpr(ff.s) : `(!${netExpr(ff.s)})`;
    return `if (${rCond}) { if (v[${q}] !== 0) { v[${q}] = 0; _achg = 1; } } else if (${sCond}) { if (v[${q}] !== 1) { v[${q}] = 1; _achg = 1; } }`;
  }
  if (ff.aloadPol !== undefined) {
    const lCond = ff.aloadPol ? netExpr(ff.l) : `(!${netExpr(ff.l)})`;
    const ad = netExpr(ff.ad);
    return `if (${lCond} && v[${q}] !== ${ad}) { v[${q}] = ${ad}; _achg = 1; }`;
  }
  return '';
}

function compileChunkedFunction(argNames, statements, chunkSize = 350) {
  if (statements.length === 0) {
    return new Function(...argNames, '');
  }
  if (statements.length <= chunkSize) {
    return new Function(...argNames, statements.join('\n'));
  }
  const chunks = [];
  for (let i = 0; i < statements.length; i += chunkSize) {
    chunks.push(new Function(...argNames, statements.slice(i, i + chunkSize).join('\n')));
  }
  const len = chunks.length;
  if (argNames.length === 1) {
    return (a) => {
      for (let i = 0; i < len; i++) chunks[i](a);
    };
  }
  if (argNames.length === 2) {
    return (a, b) => {
      for (let i = 0; i < len; i++) chunks[i](a, b);
    };
  }
  if (argNames.length === 3) {
    return (a, b, c) => {
      for (let i = 0; i < len; i++) chunks[i](a, b, c);
    };
  }
  return (...args) => {
    for (let i = 0; i < len; i++) {
      chunks[i](...args);
    }
  };
}

/* ============================================================================
 * Basys3JitSimulator — Main Exported Class
 * ========================================================================== */

export class Basys3JitSimulator {
  constructor() {
    this.compiled = false;
    this.topModule = '';
    this.clockHz = DEFAULT_CLOCK_HZ;

    // Flat net storage (0 = const 0, 1 = const 1, 2..N-1 = circuit nets)
    this.numNets = 2;
    this.nets = new Uint8Array(2);
    this.initNets = new Uint8Array(2);
    this.tmpFf = new Uint8Array(1);

    // JIT evaluator functions
    this._evalStaticComb = () => {};
    this._evalDynamicComb = () => {};
    this._evalComb = () => {};
    this._evalPmodInputComb = () => {};
    this._evalAsyncControls = null;
    this._clockMainPos = () => {};
    this._clockMainNeg = null;
    this._stepFast = () => {};
    this._stepDerivedEdge = null;
    this._derivedClkNets = new Int32Array(0);
    this._prevDerivedClk = new Uint8Array(0);
    this._statefulPrims = [];
    this._fastPath = true;

    // Signal / port tables
    this.ports = new Map();       // portName -> { name, direction, bits: Int32Array, offset, upto }
    this.signals = new Map();     // signalName -> { name, bits: Int32Array, width, offset, upto, isPort, direction }
    this.portBitToNet = new Map();// 'sw[0]' / 'clk' -> { net, direction, portName, bitIndex }
    this.watchedProbes = [];      // Array<{ name, bits: Int32Array, width }>

    // Basys 3 physical peripheral net bindings (-1 = unconnected)
    this._resetBindings();

    // Board physical input state
    this.switchesWord = 0;
    this.buttons = { btnC: 0, btnU: 0, btnL: 0, btnR: 0, btnD: 0 };
    this.pmodInputs = { JA: 0, JB: 0, JC: 0, JXADC: 0 };

    // Cycle-exact Pmod hardware callback hook (Virtual Breadboard I2S/I2C peripherals)
    this._pmodCycleCallback = null;
    this._prevPmodOut = { JA: -1, JB: -1, JC: -1, JXADC: -1 };
    this._pmodFastNets = new Int32Array(32);
    this._pmodInputMutated = false;
    this._setPmodInputBitFast = (header, bit, val) => {
      const hdr = this.pmodNets[header] ? header : String(header || '').toUpperCase();
      const netsArr = this.pmodNets[hdr];
      if (!netsArr) return;
      const b = bit & 7;
      const bVal = val ? 1 : 0;
      if (bVal) this.pmodInputs[hdr] |= (1 << b);
      else this.pmodInputs[hdr] &= ~(1 << b);
      const netId = netsArr[b];
      if (netId >= 2) {
        const dir = this.pmodDirs[hdr][b];
        if (dir === 'input' || dir === 'inout') {
          if (this._extPull && netId < this._extPull.length) {
            this._extPull[netId] = bVal;
          }
          if (this.nets[netId] !== bVal) {
            this.nets[netId] = bVal;
            this._pmodInputMutated = true;
          }
          this._prevPmodOut[hdr] = bVal
            ? (this._prevPmodOut[hdr] | (1 << b))
            : (this._prevPmodOut[hdr] & ~(1 << b));
        }
      }
    };

    // Simulation counters & physics state
    this.totalCycles = 0;
    this._combDirty = true;
    this._lastBatchCycles = 0;

    // 7-segment persistence & scan telemetry
    this._segPersist = new Float32Array(32); // 4 digits * 8 segments (CA..CG, DP)
    this._sevenSegInitialized = false;
    this._prevAnVal = 0x0f;
    this._lastAnFallCycle = new Float64Array(4).fill(-1);
    this._lastScanActivityCycle = -1;
    this._measuredMultiplexHz = 0;
    this._activeDigitsRecent = 0;

    // UART TX/RX state
    this._lastRsTx = 1;
    this._uartRxEvents = [];
    this._uartRxHead = 0;
    this._uartRxTailCycle = 0;

    // PS/2 USB-HID (C17 = PS2Clk, B17 = PS2Data) frame event queue
    this._ps2Queue = [];
    this._ps2Head = 0;
    this._ps2TailCycle = 0;

    // XADC Analog Voltage & Die Telemetry State
    this._xadcState = {
      tempC: 36.4,
      vccint: 1.002,
      vccaux: 1.801,
      vccbram: 1.001,
      auxVoltages: [0.25, 0.5, 0.75, 0.1],
    };
    this._xadcActivityEma = 0;
    this._prevLedMaskForXadc = 0;

    // Mechanical button bounce state
    this._bounceEvents = [];
    this._bounceSeed = 0x5a17c3d1;

    // Smart Prescaler Turbo mode
    this.turboMode = false;
    this.turboFactor = 1000;
    this._turboCounters = [];

    // Public compilation summary
    this.info = null;
  }

  _resetBindings() {
    this.clkNet = -1;
    this.swNets = new Int32Array(16).fill(-1);
    this.ledNets = new Int32Array(16).fill(-1);
    this.segNets = new Int32Array(8).fill(-1); // 0..6 = CA..CG, 7 = DP
    this.anNets = new Int32Array(4).fill(-1);
    this.btnNets = { btnC: -1, btnU: -1, btnL: -1, btnR: -1, btnD: -1 };
    this.vgaRedNets = new Int32Array(4).fill(-1);
    this.vgaGreenNets = new Int32Array(4).fill(-1);
    this.vgaBlueNets = new Int32Array(4).fill(-1);
    this.vgaHsyncNet = -1;
    this.vgaVsyncNet = -1;
    this.vgaConnected = false;
    this.rsRxNet = -1;
    this.rsTxNet = -1;
    this.ps2ClkNet = -1;
    this.ps2DataNet = -1;
    this.pmodNets = {
      JA: new Int32Array(8).fill(-1),
      JB: new Int32Array(8).fill(-1),
      JC: new Int32Array(8).fill(-1),
      JXADC: new Int32Array(8).fill(-1),
    };
    this.pmodDirs = {
      JA: new Array(8).fill('output'),
      JB: new Array(8).fill('output'),
      JC: new Array(8).fill('output'),
      JXADC: new Array(8).fill('output'),
    };
    this.hasLed = false;
    this.hasSevenSeg = false;
    this.hasPmod = false;
  }

  /* ==========================================================================
   * Compilation: Yosys JSON -> Topological JIT Evaluator
   * ======================================================================== */

  compile(simJson, topModule = null, pinAssignments = {}) {
    const json = typeof simJson === 'string' ? JSON.parse(simJson) : simJson;
    if (!json || !json.modules || typeof json.modules !== 'object') {
      throw new Error('Basys3JitSimulator.compile: invalid Yosys JSON (missing modules object).');
    }

    // 1. Resolve top module
    const modNames = Object.keys(json.modules);
    if (modNames.length === 0) {
      throw new Error('Basys3JitSimulator.compile: Yosys JSON contains no modules.');
    }
    let resolvedTop = topModule && json.modules[topModule] ? topModule : null;
    if (!resolvedTop) {
      for (const name of modNames) {
        const topAttr = json.modules[name]?.attributes?.top;
        if (topAttr && (topAttr === 1 || String(topAttr).endsWith('1'))) {
          resolvedTop = name;
          break;
        }
      }
    }
    if (!resolvedTop) resolvedTop = modNames[0];

    const mod = json.modules[resolvedTop];
    this.topModule = resolvedTop;

    // 2. Compact net ID remapping (0 -> const 0, 1 -> const 1, 2..N-1 -> dense net indices)
    const rawIdToCompact = new Map();
    let nextNetIdx = 2;

    const mapBit = (b) => {
      if (b === '0' || b === 0 || b === 'x' || b === 'z' || b === 'X' || b === 'Z') return 0;
      if (b === '1' || b === 1) return 1;
      if (typeof b === 'number' && b >= 2) {
        let idx = rawIdToCompact.get(b);
        if (idx === undefined) {
          idx = nextNetIdx++;
          rawIdToCompact.set(b, idx);
        }
        return idx;
      }
      return 0;
    };

    const mapBitArray = (arr) => {
      if (!Array.isArray(arr)) return new Int32Array(0);
      const out = new Int32Array(arr.length);
      for (let i = 0; i < arr.length; i++) out[i] = mapBit(arr[i]);
      return out;
    };

    // Pre-scan ports, netnames, and cells to assign dense indices
    const portsObj = mod.ports || {};
    const netnamesObj = mod.netnames || {};
    const cellsObj = mod.cells || {};

    this.ports = new Map();
    this.signals = new Map();
    this.portBitToNet = new Map();

    for (const [pName, pInfo] of Object.entries(portsObj)) {
      const cleanName = pName.startsWith('\\') ? pName.slice(1) : pName;
      const bits = mapBitArray(pInfo.bits || []);
      const netMeta = netnamesObj[pName] || netnamesObj[cleanName] || {};
      const offset = Number(netMeta.offset || 0);
      const upto = Boolean(netMeta.upto);
      const direction = String(pInfo.direction || 'input').toLowerCase();

      const entry = { name: cleanName, direction, bits, width: bits.length, offset, upto, isPort: true };
      this.ports.set(cleanName, entry);
      this.signals.set(cleanName, entry);

      for (let k = 0; k < bits.length; k++) {
        const logicalIdx = upto ? (offset + bits.length - 1 - k) : (offset + k);
        const bitKey = `${cleanName}[${logicalIdx}]`;
        const info = { net: bits[k], direction, portName: cleanName, bitIndex: logicalIdx };
        this.portBitToNet.set(bitKey, info);
        this.portBitToNet.set(bitKey.toLowerCase(), info);
        if (bits.length === 1) {
          this.portBitToNet.set(cleanName, info);
          this.portBitToNet.set(cleanName.toLowerCase(), info);
        }
      }
    }

    // Collect netnames & extract power-on `init` attributes
    const initAssignments = new Map(); // compactNetIdx -> 0|1
    for (const [rawName, nInfo] of Object.entries(netnamesObj)) {
      const cleanName = rawName.startsWith('\\') ? rawName.slice(1) : rawName;
      const bits = mapBitArray(nInfo.bits || []);
      const offset = Number(nInfo.offset || 0);
      const upto = Boolean(nInfo.upto);

      // Extract power-on init values from net attributes (e.g., reg tx_pin = 1'b1;)
      const initAttr = nInfo.attributes?.init;
      if (initAttr !== undefined) {
        const initArr = parseInitBitString(initAttr, bits.length);
        if (initArr) {
          for (let i = 0; i < bits.length; i++) {
            if (bits[i] >= 2 && (initArr[i] === 0 || initArr[i] === 1)) {
              initAssignments.set(bits[i], initArr[i]);
            }
          }
        }
      }

      if (!this.signals.has(cleanName) && !isInternalYosysName(cleanName) && bits.length > 0) {
        this.signals.set(cleanName, {
          name: cleanName,
          bits,
          width: bits.length,
          offset,
          upto,
          isPort: false,
          direction: 'internal',
        });
      }
    }

    // 3. Parse all cells into combinational nodes vs sequential FFs vs stateful Xilinx primitives
    const combNodes = [];
    const allFfs = [];
    const statefulPrims = [];
    let numLatches = 0;
    const unsupportedTypes = new Set();

    for (const [cellName, cell] of Object.entries(cellsObj)) {
      const type = cell.type;
      if (!type || IGNORED_CELL_TYPES.has(type)) continue;

      const params = cell.parameters || {};
      const rawConns = cell.connections || {};
      const mappedConns = {};
      for (const [portKey, bitList] of Object.entries(rawConns)) {
        mappedConns[portKey] = Array.from(mapBitArray(bitList));
      }
      const getMapped = (p) => mappedConns[p];
      let rawAZ = null;
      let rawBZ = null;
      if (type === '$_MUX_' || type === '$mux') {
        if (Array.isArray(rawConns.A) && rawConns.A.some((b) => b === 'z' || b === 'Z')) {
          rawAZ = rawConns.A.map((b) => b === 'z' || b === 'Z');
        }
        if (Array.isArray(rawConns.B) && rawConns.B.some((b) => b === 'z' || b === 'Z')) {
          rawBZ = rawConns.B.map((b) => b === 'z' || b === 'Z');
        }
      }

      // Check sequential cells first
      const seq = parseSequentialCell(type, getMapped, params);
      if (seq) {
        if (seq.kind === 'dff') {
          for (const ff of seq.bits) {
            if (ff.q >= 2) {
              allFfs.push(ff);
              if (ff.init !== undefined && !initAssignments.has(ff.q)) {
                initAssignments.set(ff.q, ff.init & 1);
              }
            }
          }
        } else if (seq.kind === 'latch') {
          for (const latch of seq.bits) {
            if (latch.q >= 2) {
              numLatches++;
              if (latch.init !== undefined && !initAssignments.has(latch.q)) {
                initAssignments.set(latch.q, latch.init & 1);
              }
              const inputs = [];
              if (latch.e !== undefined && latch.e >= 2) inputs.push(latch.e);
              if (latch.ge !== undefined && latch.ge >= 2) inputs.push(latch.ge);
              if (latch.d !== undefined && latch.d >= 2) inputs.push(latch.d);
              if (latch.r !== undefined && latch.r >= 2) inputs.push(latch.r);
              if (latch.s !== undefined && latch.s >= 2) inputs.push(latch.s);
              combNodes.push({
                name: cellName,
                type,
                isLatch: true,
                latch,
                inputs,
                outputs: [latch.q],
              });
            }
          }
        }
        continue;
      }

      // Check stateful Artix-7 primitives (SRL16E/C32E, RAM32/64X1S, RAMB18/36E1, Sync DSP48E1)
      const stateful = createStatefulPrimitive(type, mappedConns, params);
      if (stateful) {
        const allNets = [];
        for (const bitIdxArr of Object.values(mappedConns)) {
          for (const b of bitIdxArr) if (b >= 2) allNets.push(b);
        }
        stateful._allNets = allNets;
        statefulPrims.push(stateful);
        continue;
      }

      // Combinational cell: determine inputs & outputs from port_directions or standard names
      const portDirs = cell.port_directions || {};
      const inputs = [];
      const outputs = [];
      for (const [pKey, bitIdxArr] of Object.entries(mappedConns)) {
        let dir = portDirs[pKey];
        if (!dir) {
          if (
            pKey === 'Y' || pKey === 'O' || pKey === 'CO' || pKey === 'P' || pKey === 'PCOUT' ||
            pKey === 'G' || pKey === 'Q' || pKey === 'Q1' || pKey === 'Q2' || pKey === 'Q31' ||
            pKey === 'LOCKED' || pKey === 'CLKFBOUT' || pKey === 'CLKFBOUTB' ||
            /^CLKOUT[0-6]B?$/.test(pKey) || pKey === 'DOADO' || pKey === 'DOBDO'
          ) {
            dir = 'output';
          } else if (pKey === 'IO') {
            dir = 'inout';
          } else {
            dir = 'input';
          }
        }
        if (dir === 'output') {
          for (const b of bitIdxArr) if (b >= 2) outputs.push(b);
        } else if (dir === 'inout') {
          for (const b of bitIdxArr) if (b >= 2) { inputs.push(b); outputs.push(b); }
        } else {
          for (const b of bitIdxArr) if (b >= 2) inputs.push(b);
        }
      }

      const nodeObj = {
        name: cellName,
        type,
        isLatch: false,
        conns: mappedConns,
        params,
        inputs,
        outputs,
        rawAZ,
        rawBZ,
      };
      const testJs = emitCombNodeJs(nodeObj, 0);
      if (testJs === '' && outputs.length > 0) {
        unsupportedTypes.add(type);
      }

      combNodes.push(nodeObj);
    }

    // 4. Allocate flat net arrays and populate power-on init values
    this.numNets = nextNetIdx;
    this.nets = new Uint8Array(this.numNets);
    this.initNets = new Uint8Array(this.numNets);
    this._extPull = new Uint8Array(this.numNets);
    this._extPull.fill(1); // default open-drain external pull-up HIGH (e.g. I2C SCL/SDA)
    this.initNets[0] = 0;
    this.initNets[1] = 1;
    this._extPull[0] = 0;
    this._extPull[1] = 1;
    for (const [netIdx, val] of initAssignments.entries()) {
      if (netIdx >= 2 && netIdx < this.numNets) {
        this.initNets[netIdx] = val & 1;
      }
    }

    // 5. Bind Basys 3 physical pins (explicit pinAssignments + automatic port name matching)
    this._bindBasys3Pins(pinAssignments);

    // 6. Topological sort of combinational nodes (Kahn's algorithm + safe cycle relaxation)
    const numComb = combNodes.length;
    const netProducers = new Map(); // netIdx -> Array<nodeIdx>
    for (let i = 0; i < numComb; i++) {
      for (const outNet of combNodes[i].outputs) {
        let list = netProducers.get(outNet);
        if (!list) {
          list = [];
          netProducers.set(outNet, list);
        }
        list.push(i);
      }
    }

    const adj = Array.from({ length: numComb }, () => []);
    const inDegree = new Int32Array(numComb);
    const combReadsMainClk = this.clkNet >= 2 && combNodes.some((n) => n.inputs.includes(this.clkNet));

    for (let i = 0; i < numComb; i++) {
      const seenProd = new Set();
      for (const inNet of combNodes[i].inputs) {
        const prods = netProducers.get(inNet);
        if (!prods) continue;
        for (const p of prods) {
          if (p !== i && !seenProd.has(p)) {
            seenProd.add(p);
            adj[p].push(i);
            inDegree[i]++;
          }
        }
      }
    }

    const queue = [];
    for (let i = 0; i < numComb; i++) {
      if (inDegree[i] === 0) queue.push(i);
    }

    const acyclicOrder = [];
    let qHead = 0;
    while (qHead < queue.length) {
      const u = queue[qHead++];
      acyclicOrder.push(u);
      const neighbors = adj[u];
      for (let j = 0; j < neighbors.length; j++) {
        const w = neighbors[j];
        if (--inDegree[w] === 0) queue.push(w);
      }
    }

    const cyclicNodes = [];
    const hasCycles = acyclicOrder.length < numComb;
    if (hasCycles) {
      const visited = new Uint8Array(numComb);
      for (const idx of acyclicOrder) visited[idx] = 1;
      for (let i = 0; i < numComb; i++) {
        if (!visited[i]) cyclicNodes.push(i);
      }
    }

    // 7. Partition acyclic combinational nodes into input-only static cone vs FF/clock-dependent dynamic cone,
    //    compute minimal PMOD-input fanout cone, and inline single-fanout unnamed simplemap temporaries
    //    (100% bit-exact: all ports, named RTL signals, FF/latch/memory/PMOD-cone/multi-driver nets remain pinned in v[]).
    this._statefulPrims = statefulPrims;
    const dynamicNets = new Uint8Array(this.numNets);
    for (const ff of allFfs) {
      if (ff.q >= 2) dynamicNets[ff.q] = 1;
    }
    for (const sp of statefulPrims) {
      for (const oNet of sp.outputs) {
        if (oNet >= 2) dynamicNets[oNet] = 1;
      }
    }
    if (this.clkNet >= 2) dynamicNets[this.clkNet] = 1;
    for (const [outNet, prods] of netProducers.entries()) {
      if (prods.length > 1 && outNet >= 2) dynamicNets[outNet] = 1;
    }

    // Build exact forward fanout cone for PMOD input/inout pins (typically 0..4 nodes vs thousands!)
    const pmodInNetSet = new Set();
    for (const hdr of PMOD_HEADERS) {
      const netsArr = this.pmodNets[hdr];
      const dirsArr = this.pmodDirs[hdr];
      for (let b = 0; b < 8; b++) {
        if (netsArr[b] >= 2 && (dirsArr[b] === 'input' || dirsArr[b] === 'inout')) {
          pmodInNetSet.add(netsArr[b]);
        }
      }
    }
    const pmodConeSet = new Set();
    let pmodConeUsesStateful = false;
    if (pmodInNetSet.size > 0) {
      const pQ = [];
      for (let i = 0; i < numComb; i++) {
        const nd = combNodes[i];
        let hit = false;
        for (let j = 0; j < nd.inputs.length; j++) {
          if (pmodInNetSet.has(nd.inputs[j])) { hit = true; break; }
        }
        if (!hit && (nd.type === '$_TBUF_' || nd.type === 'OBUFT' || nd.type === 'IOBUF' || nd.type === '$tribuf' || nd.rawAZ || nd.rawBZ)) {
          for (let j = 0; j < nd.outputs.length; j++) {
            if (pmodInNetSet.has(nd.outputs[j])) { hit = true; break; }
          }
        }
        if (hit) {
          pmodConeSet.add(i);
          pQ.push(i);
        }
      }
      for (let h = 0; h < pQ.length; h++) {
        const u = pQ[h];
        const nbrs = adj[u];
        for (let j = 0; j < nbrs.length; j++) {
          const w = nbrs[j];
          if (!pmodConeSet.has(w)) {
            pmodConeSet.add(w);
            pQ.push(w);
          }
        }
      }
      if (statefulPrims.length > 0 && pmodConeSet.size > 0) {
        const coneOutNets = new Set(pmodInNetSet);
        for (const idx of pmodConeSet) {
          for (const o of combNodes[idx].outputs) if (o >= 2) coneOutNets.add(o);
        }
        for (const sp of statefulPrims) {
          for (const n of (sp._allNets || [])) {
            if (coneOutNets.has(n)) { pmodConeUsesStateful = true; break; }
          }
          if (pmodConeUsesStateful) break;
        }
      }
    }

    // Mark all nets that must remain materialized in v[] (pinned)
    const pinnedNets = new Uint8Array(this.numNets);
    const pinNet = (n) => { if (n >= 2 && n < this.numNets) pinnedNets[n] = 1; };
    for (const sig of this.signals.values()) {
      for (let i = 0; i < sig.bits.length; i++) pinNet(sig.bits[i]);
    }
    pinNet(this.clkNet);
    pinNet(this.rsRxNet);
    pinNet(this.rsTxNet);
    pinNet(this.ps2ClkNet);
    pinNet(this.ps2DataNet);
    pinNet(this.vgaHsyncNet);
    pinNet(this.vgaVsyncNet);
    for (const n of this.swNets) pinNet(n);
    for (const n of this.ledNets) pinNet(n);
    for (const n of this.segNets) pinNet(n);
    for (const n of this.anNets) pinNet(n);
    for (const n of this.vgaRedNets) pinNet(n);
    for (const n of this.vgaGreenNets) pinNet(n);
    for (const n of this.vgaBlueNets) pinNet(n);
    for (const role of BTN_ROLE_LIST) pinNet(this.btnNets[role]);
    for (const hdr of PMOD_HEADERS) {
      for (const n of this.pmodNets[hdr]) pinNet(n);
    }
    for (const ff of allFfs) {
      pinNet(ff.c); pinNet(ff.d); pinNet(ff.e); pinNet(ff.r);
      pinNet(ff.s); pinNet(ff.l); pinNet(ff.ad); pinNet(ff.q);
    }
    for (const sp of statefulPrims) {
      for (const n of (sp._allNets || [])) pinNet(n);
      for (const n of (sp.outputs || [])) pinNet(n);
    }
    for (const idx of cyclicNodes) {
      const nd = combNodes[idx];
      for (const n of nd.inputs) pinNet(n);
      for (const n of nd.outputs) pinNet(n);
    }
    for (const [outNet, prods] of netProducers.entries()) {
      if (prods.length > 1) pinNet(outNet);
    }
    for (const idx of pmodConeSet) {
      const nd = combNodes[idx];
      for (const n of nd.inputs) pinNet(n);
      for (const n of nd.outputs) pinNet(n);
    }

    // Determine static/dynamic classification and fanout count for every combinational node
    const nodeIsDyn = new Uint8Array(numComb);
    const combFanout = new Int32Array(this.numNets);
    const netSingleConsumer = new Int32Array(this.numNets).fill(-1);
    const simpleGateEligible = new Uint8Array(numComb);

    for (let i = 0; i < numComb; i++) {
      const nd = combNodes[i];
      const isSimple = emitSimpleGateExpr(nd, netExpr, () => 0) !== null;
      if (isSimple) {
        simpleGateEligible[i] = 1;
      } else {
        for (let j = 0; j < nd.inputs.length; j++) pinNet(nd.inputs[j]);
        for (let j = 0; j < nd.outputs.length; j++) pinNet(nd.outputs[j]);
      }
      for (let j = 0; j < nd.inputs.length; j++) {
        const inp = nd.inputs[j];
        if (inp >= 2 && inp < this.numNets) {
          combFanout[inp]++;
          netSingleConsumer[inp] = i;
        }
      }
    }

    for (let k = 0; k < acyclicOrder.length; k++) {
      const idx = acyclicOrder[k];
      const node = combNodes[idx];
      let isDyn = node.isLatch || node.type === '$_TBUF_' || node.type === 'OBUFT' || node.type === 'IOBUF' || node.type === '$tribuf';
      if (!isDyn) {
        for (let j = 0; j < node.inputs.length; j++) {
          if (dynamicNets[node.inputs[j]]) { isDyn = true; break; }
        }
      }
      if (!isDyn) {
        for (let j = 0; j < node.outputs.length; j++) {
          if (dynamicNets[node.outputs[j]]) { isDyn = true; break; }
        }
      }
      if (isDyn) {
        nodeIsDyn[idx] = 1;
        for (let j = 0; j < node.outputs.length; j++) {
          if (node.outputs[j] >= 2) dynamicNets[node.outputs[j]] = 1;
        }
      }
    }

    // Emit static & dynamic statements with 100% bit-exact single-fanout expression inlining
    const inlineExpr = new Map();
    const inlineCost = new Map();
    const exprOf = (net) => {
      if (net === 0) return '0';
      if (net === 1) return '1';
      return inlineExpr.get(net) ?? `v[${net}]`;
    };
    const costOf = (net) => {
      if (net < 2) return 0;
      return inlineCost.get(net) ?? 0;
    };

    const staticCombStmts = [];
    const dynamicCombItems = [];
    const pmodConeStmts = [];

    for (let k = 0; k < acyclicOrder.length; k++) {
      const idx = acyclicOrder[k];
      const node = combNodes[idx];
      const isDyn = nodeIsDyn[idx] === 1;
      const inPmodCone = pmodConeSet.has(idx);

      let js = '';
      let assignY = -1;
      let assignExpr = '';
      if (simpleGateEligible[idx] && !inPmodCone) {
        const sg = emitSimpleGateExpr(node, exprOf, costOf);
        if (sg) {
          const y = sg.y;
          const fo = combFanout[y];
          if (!pinnedNets[y] && fo === 0) {
            continue;
          }
          const consumerIdx = netSingleConsumer[y];
          if (
            !pinnedNets[y] &&
            fo === 1 &&
            consumerIdx >= 0 &&
            simpleGateEligible[consumerIdx] &&
            nodeIsDyn[consumerIdx] === (isDyn ? 1 : 0) &&
            sg.cost <= 16
          ) {
            inlineExpr.set(y, sg.expr);
            inlineCost.set(y, sg.cost);
            continue;
          }
          assignY = y;
          assignExpr = sg.expr;
          js = `v[${y}] = ${sg.expr};`;
        }
      } else {
        js = emitCombNodeJs(node, idx);
      }

      if (js) {
        if (isDyn) {
          dynamicCombItems.push(assignY >= 2 ? { y: assignY, expr: assignExpr, js } : { y: -1, expr: '', js });
        } else {
          staticCombStmts.push(js);
        }
        if (inPmodCone) pmodConeStmts.push(js);
      }
    }

    if (cyclicNodes.length > 0) {
      const cycBody = [];
      const cycOutNets = new Set();
      let cycInPmodCone = false;
      for (const idx of cyclicNodes) {
        if (pmodConeSet.has(idx)) cycInPmodCone = true;
        for (const o of combNodes[idx].outputs) if (o >= 2) cycOutNets.add(o);
      }
      const cycOutArr = Array.from(cycOutNets);
      cycBody.push('for (let _pass = 0; _pass < 4; _pass++) {');
      cycBody.push('let _chg = 0;');
      for (let i = 0; i < cycOutArr.length; i++) {
        cycBody.push(`const _po${i} = v[${cycOutArr[i]}];`);
      }
      for (const idx of cyclicNodes) {
        const js = emitCombNodeJs(combNodes[idx], idx);
        if (js) cycBody.push(js);
      }
      for (let i = 0; i < cycOutArr.length; i++) {
        cycBody.push(`_chg |= (v[${cycOutArr[i]}] ^ _po${i});`);
      }
      cycBody.push('if (!_chg) break;');
      cycBody.push('}');
      const cycJs = cycBody.join('\n');
      dynamicCombItems.push({ y: -1, expr: '', js: cycJs });
      if (cycInPmodCone) pmodConeStmts.push(cycJs);
    }

    // Promote unpinned chunk-local nets into JS const registers (zero Uint8Array stores/loads/bounds checks)
    const DYN_CHUNK_SIZE = 350;
    const netDefChunk = new Int32Array(this.numNets).fill(-1);
    const netLastUseChunk = new Int32Array(this.numNets).fill(-1);
    const netRefRe = /\bv\[(\d+)\]/g;
    for (let i = 0; i < dynamicCombItems.length; i++) {
      const chunkIdx = Math.floor(i / DYN_CHUNK_SIZE);
      const it = dynamicCombItems[i];
      if (it.y >= 2 && !pinnedNets[it.y]) {
        netDefChunk[it.y] = chunkIdx;
      }
      const scanStr = it.y >= 2 ? it.expr : it.js;
      netRefRe.lastIndex = 0;
      let m;
      while ((m = netRefRe.exec(scanStr)) !== null) {
        const refNet = Number(m[1]);
        if (refNet >= 2 && refNet < this.numNets && chunkIdx > netLastUseChunk[refNet]) {
          netLastUseChunk[refNet] = chunkIdx;
        }
      }
    }

    const dynamicCombStmts = new Array(dynamicCombItems.length);
    for (let i = 0; i < dynamicCombItems.length; i++) {
      const chunkIdx = Math.floor(i / DYN_CHUNK_SIZE);
      const it = dynamicCombItems[i];
      if (it.y >= 2) {
        const rhs = it.expr.replace(netRefRe, (full, nStr) => {
          const rn = Number(nStr);
          if (rn >= 2 && rn < this.numNets && !pinnedNets[rn] && netDefChunk[rn] === chunkIdx && netLastUseChunk[rn] <= chunkIdx) {
            return `_r${rn}`;
          }
          return full;
        });
        if (!pinnedNets[it.y] && netDefChunk[it.y] === chunkIdx && netLastUseChunk[it.y] <= chunkIdx) {
          dynamicCombStmts[i] = `const _r${it.y} = ${rhs};`;
        } else {
          dynamicCombStmts[i] = `v[${it.y}] = ${rhs};`;
        }
      } else {
        dynamicCombStmts[i] = it.js;
      }
    }

    const staticCombRaw = compileChunkedFunction(['v', 'ext'], staticCombStmts);
    const dynamicCombRaw = compileChunkedFunction(['v', 'ext'], dynamicCombStmts, DYN_CHUNK_SIZE);
    const staticCombFn = (v) => staticCombRaw(v, this._extPull);
    const dynamicCombFn = (v) => dynamicCombRaw(v, this._extPull);
    this._evalStaticComb = staticCombFn;

    // Async FF control overrides (FDCE, FDPE, $_DFF_PP0_, $_DFFSR_*, $_ALDFF_*)
    const asyncStmts = [];
    for (const ff of allFfs) {
      const ajs = emitFfAsyncOverrideJs(ff);
      if (ajs) asyncStmts.push(ajs);
    }

    const evalStatefulComb = statefulPrims.length > 0
      ? (v) => {
          for (let i = 0; i < statefulPrims.length; i++) statefulPrims[i].evalComb(v);
        }
      : null;

    if (asyncStmts.length > 0) {
      const asyncFn = new Function('v', `let _achg = 0;\n${asyncStmts.join('\n')}\nreturn _achg;`);
      this._evalAsyncControls = asyncFn;
      this._evalDynamicComb = (v) => {
        if (evalStatefulComb) evalStatefulComb(v);
        dynamicCombFn(v);
        if (evalStatefulComb) evalStatefulComb(v);
        if (asyncFn(v)) {
          dynamicCombFn(v);
          if (evalStatefulComb) evalStatefulComb(v);
          asyncFn(v);
        }
      };
      this._evalComb = (v) => {
        staticCombFn(v);
        if (evalStatefulComb) evalStatefulComb(v);
        dynamicCombFn(v);
        if (evalStatefulComb) evalStatefulComb(v);
        if (asyncFn(v)) {
          dynamicCombFn(v);
          if (evalStatefulComb) evalStatefulComb(v);
          asyncFn(v);
        }
      };
    } else if (evalStatefulComb) {
      this._evalAsyncControls = null;
      this._evalDynamicComb = (v) => {
        dynamicCombFn(v);
        evalStatefulComb(v);
      };
      this._evalComb = (v) => {
        staticCombFn(v);
        dynamicCombFn(v);
        evalStatefulComb(v);
      };
    } else {
      this._evalAsyncControls = null;
      this._evalDynamicComb = dynamicCombFn;
      this._evalComb = staticCombStmts.length > 0
        ? (v) => { staticCombFn(v); dynamicCombFn(v); }
        : dynamicCombFn;
    }

    // Precompile minimal PMOD-input cone evaluator for zero-overhead per-bit I2S/I2C callbacks
    if (asyncStmts.length > 0 || pmodConeUsesStateful || pmodConeStmts.length > 256) {
      this._evalPmodInputComb = this._evalComb;
    } else if (pmodConeStmts.length > 0) {
      const pmodConeRaw = compileChunkedFunction(['v', 'ext'], pmodConeStmts);
      this._evalPmodInputComb = (v) => pmodConeRaw(v, this._extPull);
    } else {
      this._evalPmodInputComb = () => {};
    }

    // 8. Partition FFs by clock domain (Main Clock vs Derived / Divided Clocks)
    const mainPosedgeFfs = [];
    const mainNegedgeFfs = [];
    const derivedMap = new Map(); // clkNet -> { pos: [], neg: [] }

    // If no explicit clkNet was bound by Basys 3 pin/name, infer the most common FF / stateful primitive clock net
    if (this.clkNet < 2 && (allFfs.length > 0 || statefulPrims.length > 0)) {
      const freq = new Map();
      for (const ff of allFfs) {
        if (ff.c >= 2) freq.set(ff.c, (freq.get(ff.c) || 0) + 1);
      }
      for (const sp of statefulPrims) {
        for (const c of sp.clkNets) {
          if (c >= 2) freq.set(c, (freq.get(c) || 0) + 1);
        }
      }
      let bestNet = -1, bestCount = 0;
      for (const [net, cnt] of freq.entries()) {
        if (cnt > bestCount) { bestNet = net; bestCount = cnt; }
      }
      if (bestNet >= 2) this.clkNet = bestNet;
    }

    for (const ff of allFfs) {
      if (ff.c === this.clkNet && this.clkNet >= 2) {
        if (ff.clkPol === 1) mainPosedgeFfs.push(ff);
        else mainNegedgeFfs.push(ff);
      } else if (ff.c >= 2) {
        let grp = derivedMap.get(ff.c);
        if (!grp) {
          grp = { pos: [], neg: [] };
          derivedMap.set(ff.c, grp);
        }
        if (ff.clkPol === 1) grp.pos.push(ff);
        else grp.neg.push(ff);
      }
    }

    const maxFfGroup = Math.max(1, allFfs.length);
    this.tmpFf = new Uint8Array(maxFfGroup);

    const compileFfGroup = (ffList) => {
      if (ffList.length === 0) return () => {};
      const stmts = [];
      for (let i = 0; i < ffList.length; i++) {
        stmts.push(emitFfCaptureJs(ffList[i], i));
      }
      for (let i = 0; i < ffList.length; i++) {
        stmts.push(`v[${ffList[i].q}] = tmp[${i}];`);
      }
      return compileChunkedFunction(['v', 'tmp'], stmts);
    };

    this._clockMainPos = compileFfGroup(mainPosedgeFfs);
    this._clockMainNeg = mainNegedgeFfs.length > 0 ? compileFfGroup(mainNegedgeFfs) : null;

    const derivedNetsArr = Array.from(derivedMap.keys());
    this._derivedClkNets = Int32Array.from(derivedNetsArr);
    this._prevDerivedClk = new Uint8Array(derivedNetsArr.length);

    if (derivedNetsArr.length > 0) {
      const capStmts = ['let _trig = 0;'];
      const commitStmts = [];
      let tmpCursor = 0;
      for (let idx = 0; idx < derivedNetsArr.length; idx++) {
        const cNet = derivedNetsArr[idx];
        const grp = derivedMap.get(cNet);
        capStmts.push(`const _pc${idx} = prevClk[${idx}]; const _cc${idx} = v[${cNet}]; prevClk[${idx}] = _cc${idx};`);
        if (grp.pos.length > 0) {
          capStmts.push(`const _rp${idx} = (_pc${idx} === 0 && _cc${idx} === 1);`);
          capStmts.push(`if (_rp${idx}) { _trig = 1;`);
          commitStmts.push(`if (_rp${idx}) {`);
          for (const ff of grp.pos) {
            capStmts.push(emitFfCaptureJs(ff, tmpCursor));
            commitStmts.push(`v[${ff.q}] = tmp[${tmpCursor}];`);
            tmpCursor++;
          }
          capStmts.push('}');
          commitStmts.push('}');
        }
        if (grp.neg.length > 0) {
          capStmts.push(`const _rn${idx} = (_pc${idx} === 1 && _cc${idx} === 0);`);
          capStmts.push(`if (_rn${idx}) { _trig = 1;`);
          commitStmts.push(`if (_rn${idx}) {`);
          for (const ff of grp.neg) {
            capStmts.push(emitFfCaptureJs(ff, tmpCursor));
            commitStmts.push(`v[${ff.q}] = tmp[${tmpCursor}];`);
            tmpCursor++;
          }
          capStmts.push('}');
          commitStmts.push('}');
        }
      }
      capStmts.push('if (!_trig) return 0;');
      capStmts.push(...commitStmts);
      capStmts.push('return 1;');
      this._stepDerivedEdge = new Function('v', 'tmp', 'prevClk', capStmts.join('\n'));
    } else {
      this._stepDerivedEdge = null;
    }

    const allStatefulMainPos = statefulPrims.every(
      (sp) => typeof sp.isMainPosedgeOnly === 'function' && sp.isMainPosedgeOnly(this.clkNet)
    );
    this._fastPath = (
      derivedNetsArr.length === 0 &&
      mainNegedgeFfs.length === 0 &&
      !combReadsMainClk &&
      allStatefulMainPos
    );

    // Fuse main clock posedge FF update + dynamic combinational settle into a single zero-overhead JIT function
    if (this._fastPath && statefulPrims.length === 0 && asyncStmts.length === 0 && (mainPosedgeFfs.length * 2 + dynamicCombStmts.length) <= 600) {
      const fused = [];
      for (let i = 0; i < mainPosedgeFfs.length; i++) {
        fused.push(emitFfCaptureJs(mainPosedgeFfs[i], i));
      }
      for (let i = 0; i < mainPosedgeFfs.length; i++) {
        fused.push(`v[${mainPosedgeFfs[i].q}] = tmp[${i}];`);
      }
      for (let i = 0; i < dynamicCombStmts.length; i++) {
        fused.push(dynamicCombStmts[i]);
      }
      this._stepFast = new Function('v', 'tmp', fused.join('\n'));
    } else if (this._fastPath && statefulPrims.length > 0) {
      const clkPos = this._clockMainPos;
      const dynEval = this._evalDynamicComb;
      const sPrims = statefulPrims;
      this._stepFast = (v, tmp) => {
        clkPos(v, tmp);
        for (let i = 0; i < sPrims.length; i++) {
          sPrims[i].clockMainPosedge(v);
        }
        dynEval(v);
      };
    } else {
      const clkPos = this._clockMainPos;
      const dynEval = this._evalDynamicComb;
      this._stepFast = (v, tmp) => {
        clkPos(v, tmp);
        dynEval(v);
      };
    }

    // Track PMOD inout nets (e.g., I2C open-drain SCL/SDA) for 2-FF ACK/NACK settle cooldown
    const inoutNets = [];
    for (const hdr of PMOD_HEADERS) {
      const netsArr = this.pmodNets[hdr];
      const dirsArr = this.pmodDirs[hdr];
      for (let b = 0; b < 8; b++) {
        if (netsArr[b] >= 2 && dirsArr[b] === 'inout') inoutNets.push(netsArr[b]);
      }
    }
    this._pmodInoutNets = Int32Array.from(inoutNets);
    this._pmodInoutPrev = new Uint8Array(inoutNets.length);
    this._i2cSettleCooldown = 0;

    // 9. Detect wide prescaler counters for Smart Prescaler Turbo Mode
    this._detectTurboCounters(mainPosedgeFfs);

    // 10. Reset state & evaluate initial combinational settle
    this.compiled = true;
    this.watchedProbes = [];
    this.reset();

    this.info = {
      topModule: this.topModule,
      numNets: this.numNets,
      numCombCells: combNodes.length,
      numFfCells: allFfs.length,
      numLatches,
      hasCycles,
      hasDerivedClocks: derivedNetsArr.length > 0,
      derivedClockCount: derivedNetsArr.length,
      fastPath: this._fastPath,
      unsupportedCellTypes: Array.from(unsupportedTypes),
      ports: Array.from(this.ports.values()).map((p) => ({
        name: p.name,
        direction: p.direction,
        width: p.width,
      })),
      bindings: {
        clk: this.clkNet >= 2,
        swCount: this.swNets.filter((n) => n >= 2).length,
        ledCount: this.ledNets.filter((n) => n >= 2).length,
        sevenSeg: this.hasSevenSeg,
        vga: this.vgaConnected,
        uartRx: this.rsRxNet >= 2,
        uartTx: this.rsTxNet >= 2,
        ps2Clk: this.ps2ClkNet >= 2,
        ps2Data: this.ps2DataNet >= 2,
        pmod: this.hasPmod,
      },
      turboCounters: this._turboCounters.map((c) => ({ name: c.name, width: c.width })),
    };

    return this.info;
  }

  /* ==========================================================================
   * Basys 3 Pin & Port Binding (Explicit XDC / Map + Auto Name Matching)
   * ======================================================================== */

  _bindBasys3Pins(pinAssignments = {}) {
    this._resetBindings();
    const assignedNets = new Set();

    const bindBallToPortBit = (rawBall, rawPortBit) => {
      const ball = String(rawBall || '').trim().toUpperCase();
      const pinInfo = PIN_SLOT_BY_BALL.get(ball);
      if (!pinInfo) return false;

      const portKey = String(rawPortBit || '').trim();
      const hit = this.portBitToNet.get(portKey) || this.portBitToNet.get(portKey.toLowerCase());
      const isPmodConstOut = hit && hit.net >= 0 && hit.direction === 'output' &&
        (pinInfo.group === 'JA' || pinInfo.group === 'JB' || pinInfo.group === 'JC' || pinInfo.group === 'JXADC');
      if (!hit || (hit.net < 2 && !isPmodConstOut)) return false;

      this._assignSlot(pinInfo, hit.net, hit.direction);
      if (hit.net >= 2) assignedNets.add(hit.net);
      return true;
    };

    // Unwrap parseXdc() result if passed directly
    const rawMap = (pinAssignments && typeof pinAssignments === 'object' && pinAssignments.ports && typeof pinAssignments.ports === 'object' && !(pinAssignments instanceof Map))
      ? pinAssignments.ports
      : pinAssignments;

    // 1. Apply explicit pinAssignments in ANY of the supported formats:
    //    - pin -> portBit          (e.g. { W5: 'clk', V17: 'sw[0]' })
    //    - portBit -> { pin }      (e.g. { clk: { pin: 'W5' }, 'sw[0]': { pin: 'V17' } })
    //    - portBit -> pin          (e.g. { clk: 'W5', 'sw[0]': 'V17' })
    const entries = rawMap instanceof Map
      ? Array.from(rawMap.entries())
      : (rawMap && typeof rawMap === 'object' ? Object.entries(rawMap) : []);

    for (const [k, val] of entries) {
      if (!k || val === undefined || val === null) continue;
      const kUpper = String(k).trim().toUpperCase();

      if (PIN_BY_PACKAGE.has(kUpper)) {
        // Format A: pin -> portBit (or pin -> { port })
        const portBit = typeof val === 'string' ? val : (val.port || val.signal || val.name);
        if (portBit) bindBallToPortBit(kUpper, portBit);
      } else if (typeof val === 'string') {
        const vUpper = val.trim().toUpperCase();
        if (PIN_BY_PACKAGE.has(vUpper)) {
          // Format B: portBit -> pin
          bindBallToPortBit(vUpper, k);
        }
      } else if (typeof val === 'object' && (val.pin || val.packagePin)) {
        // Format C: portBit -> { pin, ... }
        bindBallToPortBit(val.pin || val.packagePin, k);
      }
    }

    // 2. Automatic port name matching for any top port bits not yet bound
    const hasExplicitBtnC = this.btnNets.btnC >= 2 || Array.from(this.ports.keys()).some((n) => /^btn_?c$/i.test(n));

    for (const port of this.ports.values()) {
      const rawBase = port.name;
      const clean = rawBase.replace(/^(i_|o_|io_|in_|out_)/i, '');
      const lower = clean.toLowerCase();
      const isVec = port.width > 1;

      for (let k = 0; k < port.bits.length; k++) {
        const net = port.bits[k];
        if (net < 2 || assignedNets.has(net)) continue;

        const logicalIdx = isVec
          ? (port.upto ? (port.offset + port.bits.length - 1 - k) : (port.offset + k))
          : null;

        let stem = lower;
        let idx = logicalIdx;
        if (idx === null) {
          const m = lower.match(/^([a-z]+?)_?(\d+)$/);
          if (m && !['clk100', 'clk100mhz', 'ps2'].includes(lower)) {
            stem = m[1];
            idx = Number(m[2]);
          }
        }

        const matchedPin = this._autoMatchPortBit(clean, stem, idx, port.width, port.offset, hasExplicitBtnC);
        if (matchedPin) {
          this._assignSlot(matchedPin, net, port.direction, false);
          assignedNets.add(net);
        }
      }
    }

    this.hasLed = this.ledNets.some((n) => n >= 2);
    this.hasSevenSeg = this.anNets.some((n) => n >= 2) || this.segNets.some((n) => n >= 2);
    this.vgaConnected = (this.vgaHsyncNet >= 2 || this.vgaVsyncNet >= 2);
    this.hasPmod = PMOD_HEADERS.some((h) => this.pmodNets[h].some((n) => n >= 0));
    if (!this._pmodFastNets || this._pmodFastNets.length !== 32) {
      this._pmodFastNets = new Int32Array(32);
    }
    for (let h = 0; h < 4; h++) {
      const arr = this.pmodNets[PMOD_HEADERS[h]];
      const base = h * 8;
      for (let b = 0; b < 8; b++) {
        this._pmodFastNets[base + b] = arr[b] >= 1 ? arr[b] : 0;
      }
    }
  }

  _autoMatchPortBit(clean, stem, idx, width, minIndex, hasExplicitBtnC) {
    const byCanonical = (cp) => BASYS3_PINS.find((p) => p.canonicalPort === cp) || null;
    const pickIndexed = (prefix, maxCount) => {
      const i = idx === null ? 0 : (idx < maxCount ? idx : idx - (minIndex || 0));
      if (i < 0 || i >= maxCount) return null;
      return byCanonical(`${prefix}[${i}]`);
    };

    // Clock
    if (idx === null && /^(clk|clock|sys_?clk|clk_?100m(hz)?|gclk|mclk|clk_?in)$/i.test(clean)) {
      return byCanonical('clk');
    }

    // Buttons & Reset
    if (idx === null) {
      if (/^btn_?c$/i.test(clean)) return byCanonical('btnC');
      if (/^btn_?u$/i.test(clean)) return byCanonical('btnU');
      if (/^btn_?l$/i.test(clean)) return byCanonical('btnL');
      if (/^btn_?r$/i.test(clean)) return byCanonical('btnR');
      if (/^btn_?d$/i.test(clean)) return byCanonical('btnD');
      if (!hasExplicitBtnC && /^(rst|reset|sys_?rst|rst_?p|rst_?n|reset_?n)$/i.test(clean)) {
        return byCanonical('btnC');
      }
    }
    if (/^(btn|btns|button|buttons)$/.test(stem)) {
      const i = idx === null ? 0 : idx;
      if (i >= 0 && i < BTN_ROLE_LIST.length) return byCanonical(BTN_ROLE_LIST[i]);
    }

    // Switches & LEDs
    if (/^(sw|switch|switches|dip_?sw)$/.test(stem)) return pickIndexed('sw', 16);
    if (/^(led|leds|ld)$/.test(stem)) return pickIndexed('led', 16);

    // 7-Segment Cathodes & DP & Anodes
    if (idx === null && /^(dp|seg_?dp|decimal_?point|dot)$/i.test(clean)) return byCanonical('dp');
    if (idx === null && /^(ca|cb|cc|cd|ce|cf|cg|seg_?[a-g])$/i.test(clean)) {
      const chIdx = clean.slice(-1).toLowerCase().charCodeAt(0) - 97;
      return byCanonical(`seg[${chIdx}]`);
    }
    if (/^(seg|segs|segment|segments|cathode|cathodes|sseg|seven_?seg)$/.test(stem)) {
      if (idx === 7) return byCanonical('dp');
      return pickIndexed('seg', 7);
    }
    if (/^(an|anode|anodes|seg_?an|digit|digits)$/.test(stem)) return pickIndexed('an', 4);

    // VGA
    if (/^(vgared|vga_?red|vga_?r)$/.test(stem) || (stem === 'red' && width === 4)) return pickIndexed('vgaRed', 4);
    if (/^(vgagreen|vga_?green|vga_?g)$/.test(stem) || (stem === 'green' && width === 4)) return pickIndexed('vgaGreen', 4);
    if (/^(vgablue|vga_?blue|vga_?b)$/.test(stem) || (stem === 'blue' && width === 4)) return pickIndexed('vgaBlue', 4);
    if (idx === null && /^(hsync|vga_?hsync|vga_?hs|hs)$/i.test(clean)) return byCanonical('Hsync');
    if (idx === null && /^(vsync|vga_?vsync|vga_?vs|vs)$/i.test(clean)) return byCanonical('Vsync');

    // UART
    if (idx === null && /^(rsrx|rs_?rx|uart_?rxd?|rxd|rx|serial_?rx)$/i.test(clean)) return byCanonical('RsRx');
    if (idx === null && /^(rstx|rs_?tx|uart_?txd?|txd|tx|serial_?tx)$/i.test(clean)) return byCanonical('RsTx');

    // USB-HID PS/2 (C17 = PS2Clk, B17 = PS2Data)
    if (idx === null && /^(ps2_?clk|ps2c|ps2_?clock)$/i.test(clean)) return byCanonical('PS2Clk');
    if (idx === null && /^(ps2_?data|ps2d|ps2_?dat)$/i.test(clean)) return byCanonical('PS2Data');

    // PMODs
    if (/^(ja|pmod_?ja)$/.test(stem)) return pickIndexed('JA', 8);
    if (/^(jb|pmod_?jb)$/.test(stem)) return pickIndexed('JB', 8);
    if (/^(jc|pmod_?jc)$/.test(stem)) return pickIndexed('JC', 8);
    if (/^(jxadc|pmod_?jxadc|xadc)$/.test(stem)) return pickIndexed('JXADC', 8);

    return null;
  }

  _assignSlot(pinInfo, net, direction = 'inout', overwrite = true) {
    const g = pinInfo.group;
    const idx = pinInfo.index;
    const cp = pinInfo.canonicalPort;

    if (g === 'CLK') {
      if (overwrite || this.clkNet < 2) this.clkNet = net;
    } else if (g === 'SW' && idx !== null && idx >= 0 && idx < 16) {
      if (overwrite || this.swNets[idx] < 2) this.swNets[idx] = net;
    } else if (g === 'LED' && idx !== null && idx >= 0 && idx < 16) {
      if (overwrite || this.ledNets[idx] < 2) this.ledNets[idx] = net;
    } else if (g === 'SEG') {
      const sIdx = cp === 'dp' ? 7 : idx;
      if (sIdx !== null && sIdx >= 0 && sIdx < 8) {
        if (overwrite || this.segNets[sIdx] < 2) this.segNets[sIdx] = net;
      }
    } else if (g === 'AN' && idx !== null && idx >= 0 && idx < 4) {
      if (overwrite || this.anNets[idx] < 2) this.anNets[idx] = net;
    } else if (g === 'BTN' && cp in this.btnNets) {
      if (overwrite || this.btnNets[cp] < 2) this.btnNets[cp] = net;
    } else if (g === 'VGA') {
      if (cp === 'Hsync') { if (overwrite || this.vgaHsyncNet < 2) this.vgaHsyncNet = net; }
      else if (cp === 'Vsync') { if (overwrite || this.vgaVsyncNet < 2) this.vgaVsyncNet = net; }
      else if (cp.startsWith('vgaRed[') && idx >= 0 && idx < 4) { if (overwrite || this.vgaRedNets[idx] < 2) this.vgaRedNets[idx] = net; }
      else if (cp.startsWith('vgaGreen[') && idx >= 0 && idx < 4) { if (overwrite || this.vgaGreenNets[idx] < 2) this.vgaGreenNets[idx] = net; }
      else if (cp.startsWith('vgaBlue[') && idx >= 0 && idx < 4) { if (overwrite || this.vgaBlueNets[idx] < 2) this.vgaBlueNets[idx] = net; }
    } else if (g === 'UART') {
      if (cp === 'RsRx') { if (overwrite || this.rsRxNet < 2) this.rsRxNet = net; }
      else if (cp === 'RsTx') { if (overwrite || this.rsTxNet < 2) this.rsTxNet = net; }
    } else if (g === 'USB_HID') {
      if (cp === 'PS2Clk' || pinInfo.pin === 'C17') { if (overwrite || this.ps2ClkNet < 2) this.ps2ClkNet = net; }
      else if (cp === 'PS2Data' || pinInfo.pin === 'B17') { if (overwrite || this.ps2DataNet < 2) this.ps2DataNet = net; }
    } else if ((g === 'JA' || g === 'JB' || g === 'JC' || g === 'JXADC') && idx !== null && idx >= 0 && idx < 8) {
      if (overwrite || this.pmodNets[g][idx] < 0) {
        this.pmodNets[g][idx] = net;
        this.pmodDirs[g][idx] = direction;
      }
    }
  }

  _detectTurboCounters(mainPosedgeFfs) {
    this._turboCounters = [];
    const mainFfQSet = new Set(mainPosedgeFfs.map((ff) => ff.q));
    const seenSig = new Set();
    const excludeRe = /scan|mux|seg|vga|uart|baud|shreg|shift|rx|tx|pixel|hsync|vsync|led|sw|seg|an|data|sample|peak/i;
    const i2cDivLeafRe = /^(qcnt|clk_cnt|div_cnt|cnt)$/i;
    const scanCntLeafRe = /^(scan|mux|refresh)_?cnt$/i;
    const delayCntLeafRe = /^(dly|delay|wait)_?cnt$/i;

    for (const sig of this.signals.values()) {
      if (sig.isPort) continue;
      const leafName = sig.name.includes('.') ? sig.name.split('.').pop() : sig.name;
      const isWidePrescaler = sig.width >= 18 && sig.width <= 32 && !excludeRe.test(leafName);
      const isI2cDivider = sig.width >= 7 && sig.width <= 13 && /i2c/i.test(sig.name) && i2cDivLeafRe.test(leafName);
      const isScanCounter = this.hasSevenSeg && sig.width >= 16 && sig.width <= 32 && scanCntLeafRe.test(leafName);
      const isDelayCounter = sig.width >= 20 && sig.width <= 32 && delayCntLeafRe.test(leafName);
      if (!isWidePrescaler && !isI2cDivider && !isScanCounter && !isDelayCounter) continue;

      let allFf = true;
      for (let i = 0; i < sig.width; i++) {
        if (!mainFfQSet.has(sig.bits[i])) {
          allFf = false;
          break;
        }
      }
      if (!allFf) continue;

      const key = sig.bits.join(',');
      if (seenSig.has(key)) continue;
      seenSig.add(key);

      const maxVal = sig.width === 32 ? 0xffffffff : ((1 << sig.width) - 1) >>> 0;
      const customStep = isDelayCounter
        ? 10000
        : (isScanCounter ? 1024 : (isI2cDivider ? 10 : 0));
      this._turboCounters.push({
        name: sig.name,
        width: sig.width,
        qNets: sig.bits,
        maxVal,
        prevVal: 0,
        streak: 0,
        isI2cDivider,
        learnedPeriod: 0,
        customStep,
      });
    }
  }

  /* ==========================================================================
   * Hardware Control & Stimulus Methods
   * ======================================================================== */

  reset() {
    this.totalCycles = 0;
    this._lastBatchCycles = 0;
    this.nets.set(this.initNets);
    this.nets[0] = 0;
    this.nets[1] = 1;
    if (this._extPull) {
      this._extPull.fill(1);
      this._extPull[0] = 0;
    }
    if (Array.isArray(this._statefulPrims)) {
      for (let i = 0; i < this._statefulPrims.length; i++) {
        const sp = this._statefulPrims[i];
        if (sp && typeof sp.reset === 'function') sp.reset(this.nets);
      }
    }

    // Clear queued events
    this._bounceEvents.length = 0;
    this._uartRxEvents.length = 0;
    this._uartRxHead = 0;
    this._uartRxTailCycle = 0;
    this._ps2Queue.length = 0;
    this._ps2Head = 0;
    this._ps2TailCycle = 0;
    this._xadcActivityEma = 0;
    this._prevLedMaskForXadc = 0;

    // Reset 7-segment physics
    this._segPersist.fill(0);
    this._sevenSegInitialized = false;
    this._prevAnVal = 0x0f;
    this._lastAnFallCycle.fill(-1);
    this._lastScanActivityCycle = -1;
    this._measuredMultiplexHz = 0;
    this._activeDigitsRecent = 0;

    // Reset Pmod transition tracker so next cycle emits fresh initial masks
    this._prevPmodOut = { JA: -1, JB: -1, JC: -1, JXADC: -1 };

    // Reset turbo counter trackers
    for (const tc of this._turboCounters) {
      tc.prevVal = 0;
      tc.streak = 0;
      tc.learnedPeriod = 0;
    }
    if (this._pmodInoutPrev) this._pmodInoutPrev.fill(1);
    this._i2cSettleCooldown = 0;

    // Re-apply physical board inputs (switches, buttons, PMOD inputs, UART RsRx & PS/2 idle high)
    if (this.clkNet >= 2) this.nets[this.clkNet] = 0;
    if (this.rsRxNet >= 2) this.nets[this.rsRxNet] = 1; // UART idle HIGH
    if (this.ps2ClkNet >= 2) this.nets[this.ps2ClkNet] = 1; // PS/2 clock idle HIGH
    if (this.ps2DataNet >= 2) this.nets[this.ps2DataNet] = 1; // PS/2 data idle HIGH
    this._applyBoardInputsToNets();

    // Initial combinational settle
    if (this.compiled) {
      for (let i = 0; i < this._statefulPrims.length; i++) {
        this._statefulPrims[i].reset(this.nets);
      }
      this._evalComb(this.nets);
      for (let i = 0; i < this._derivedClkNets.length; i++) {
        this._prevDerivedClk[i] = this.nets[this._derivedClkNets[i]];
      }
      this._lastRsTx = this.rsTxNet >= 2 ? this.nets[this.rsTxNet] : 1;
      for (const tc of this._turboCounters) {
        tc.prevVal = this._readBitsUnsigned(tc.qNets);
      }
    } else {
      this._lastRsTx = 1;
    }
    this._combDirty = false;
  }

  _applyBoardInputsToNets() {
    const v = this.nets;
    for (let i = 0; i < 16; i++) {
      const n = this.swNets[i];
      if (n >= 2) v[n] = (this.switchesWord >>> i) & 1;
    }
    for (const role of BTN_ROLE_LIST) {
      const n = this.btnNets[role];
      if (n >= 2) v[n] = this.buttons[role] ? 1 : 0;
    }
    for (const hdr of PMOD_HEADERS) {
      const nets = this.pmodNets[hdr];
      const dirs = this.pmodDirs[hdr];
      const mask = this.pmodInputs[hdr];
      for (let b = 0; b < 8; b++) {
        if (nets[b] >= 2 && (dirs[b] === 'input' || dirs[b] === 'inout')) {
          v[nets[b]] = (mask >>> b) & 1;
        }
      }
    }
  }

  setSwitch(index, on) {
    const idx = Number(index);
    if (!Number.isInteger(idx) || idx < 0 || idx > 15) return;
    const bitVal = on ? 1 : 0;
    if (bitVal) this.switchesWord |= (1 << idx);
    else this.switchesWord &= ~(1 << idx);
    this.switchesWord &= 0xffff;

    const net = this.swNets[idx];
    if (net >= 2) {
      this.nets[net] = bitVal;
      this._combDirty = true;
    }
  }

  setSwitchesWord(uint16) {
    this.switchesWord = (Number(uint16) || 0) & 0xffff;
    for (let i = 0; i < 16; i++) {
      const net = this.swNets[i];
      if (net >= 2) this.nets[net] = (this.switchesWord >>> i) & 1;
    }
    this._combDirty = true;
  }

  getSwitchesWord() {
    return this.switchesWord & 0xffff;
  }

  setButton(nameOrIndex, pressed, { bounce = false, durationCycles = null } = {}) {
    const role = normalizeButtonRole(nameOrIndex);
    if (!role) return;
    const target = pressed ? 1 : 0;
    this.buttons[role] = target;

    const net = this.btnNets[role];
    // Cancel any existing bounce events for this button
    if (this._bounceEvents.length > 0) {
      this._bounceEvents = this._bounceEvents.filter((ev) => ev.role !== role);
    }

    if (!bounce) {
      if (net >= 2) {
        this.nets[net] = target;
        this._combDirty = true;
      }
      return;
    }

    // Generate realistic ~2.5ms mechanical switch chatter burst (~9 toggles)
    // Default 250,000 cycles @ 100 MHz; scales cleanly if running in slow 1 kHz mode
    let totalDur = Number(durationCycles);
    if (!Number.isFinite(totalDur) || totalDur <= 0) {
      if (this._lastBatchCycles > 0 && this._lastBatchCycles < 500) {
        totalDur = Math.max(24, Math.round(this._lastBatchCycles * 8));
      } else {
        totalDur = Math.round(this.clockHz * 0.0025); // 250,000 cycles @ 100 MHz
      }
    }

    const baseFractions = [0.0, 0.07, 0.16, 0.27, 0.41, 0.55, 0.69, 0.84, 1.0];
    const startCycle = this.totalCycles;
    let curVal = target;
    let prevCycle = startCycle - 1;

    for (let i = 0; i < baseFractions.length; i++) {
      let jitter = 0;
      if (i > 0 && i < baseFractions.length - 1) {
        // Deterministic xorshift32 micro-jitter (±2.5%)
        this._bounceSeed ^= (this._bounceSeed << 13);
        this._bounceSeed ^= (this._bounceSeed >>> 17);
        this._bounceSeed ^= (this._bounceSeed << 5);
        jitter = (((this._bounceSeed >>> 0) / 0xffffffff) - 0.5) * 0.05;
      }
      const frac = Math.min(1.0, Math.max(0.0, baseFractions[i] + jitter));
      let evCycle = startCycle + Math.round(frac * totalDur);
      if (evCycle <= prevCycle) evCycle = prevCycle + 1;
      prevCycle = evCycle;

      if (i === 0) {
        if (net >= 2) {
          this.nets[net] = curVal;
          this._combDirty = true;
        }
      } else {
        this._bounceEvents.push({ cycle: evCycle, net, val: curVal, role });
      }
      curVal ^= 1;
    }

    // Keep bounce queue sorted by cycle
    this._bounceEvents.sort((a, b) => a.cycle - b.cycle);
  }

  setPmodInput(header, bitIndex, val) {
    const hdr = String(header || '').toUpperCase();
    if (!(hdr in this.pmodInputs)) return;
    const bit = Number(bitIndex);
    if (!Number.isInteger(bit) || bit < 0 || bit > 7) return;
    const bVal = val ? 1 : 0;

    if (bVal) this.pmodInputs[hdr] |= (1 << bit);
    else this.pmodInputs[hdr] &= ~(1 << bit);

    const net = this.pmodNets[hdr][bit];
    const dir = this.pmodDirs[hdr][bit];
    if (net >= 2 && (dir === 'input' || dir === 'inout')) {
      this.nets[net] = bVal;
      this._combDirty = true;
    }
  }

  setPmodInputMask(header, mask) {
    const hdr = String(header || '').toUpperCase();
    if (!(hdr in this.pmodInputs)) return;
    const cleanMask = (Number(mask) || 0) & 0xff;
    this.pmodInputs[hdr] = cleanMask;

    const nets = this.pmodNets[hdr];
    const dirs = this.pmodDirs[hdr];
    for (let b = 0; b < 8; b++) {
      const net = nets[b];
      if (net >= 2 && (dirs[b] === 'input' || dirs[b] === 'inout')) {
        this.nets[net] = (cleanMask >>> b) & 1;
      }
    }
    this._combDirty = true;
  }

  setPmodCycleCallback(cb) {
    this._pmodCycleCallback = typeof cb === 'function' ? cb : null;
    this._prevPmodOut = { JA: -1, JB: -1, JC: -1, JXADC: -1 };
  }

  _stepPmodCycleHook(pmodCb, curCycle) {
    const v = this.nets;
    const pn = this._pmodFastNets;
    const ja = v[pn[0]]  | (v[pn[1]]  << 1) | (v[pn[2]]  << 2) | (v[pn[3]]  << 3) | (v[pn[4]]  << 4) | (v[pn[5]]  << 5) | (v[pn[6]]  << 6) | (v[pn[7]]  << 7);
    const jb = v[pn[8]]  | (v[pn[9]]  << 1) | (v[pn[10]] << 2) | (v[pn[11]] << 3) | (v[pn[12]] << 4) | (v[pn[13]] << 5) | (v[pn[14]] << 6) | (v[pn[15]] << 7);
    const jc = v[pn[16]] | (v[pn[17]] << 1) | (v[pn[18]] << 2) | (v[pn[19]] << 3) | (v[pn[20]] << 4) | (v[pn[21]] << 5) | (v[pn[22]] << 6) | (v[pn[23]] << 7);
    const jx = v[pn[24]] | (v[pn[25]] << 1) | (v[pn[26]] << 2) | (v[pn[27]] << 3) | (v[pn[28]] << 4) | (v[pn[29]] << 5) | (v[pn[30]] << 6) | (v[pn[31]] << 7);
    const prev = this._prevPmodOut;
    if (ja !== prev.JA || jb !== prev.JB || jc !== prev.JC || jx !== prev.JXADC) {
      prev.JA = ja;
      prev.JB = jb;
      prev.JC = jc;
      prev.JXADC = jx;
      this._pmodInputMutated = false;
      pmodCb({ JA: ja, JB: jb, JC: jc, JXADC: jx }, this._setPmodInputBitFast, curCycle);
      if (this._pmodInputMutated) {
        this._evalPmodInputComb(v);
      }
    }
  }

  getPmodOutputMask(header) {
    const hdr = String(header || '').toUpperCase();
    if (!(hdr in this.pmodNets)) return 0;
    if (this.compiled && this._combDirty) {
      this._evalComb(this.nets);
      this._combDirty = false;
    }
    const v = this.nets;
    const nets = this.pmodNets[hdr];
    let mask = 0;
    for (let b = 0; b < 8; b++) {
      if (nets[b] >= 1 && v[nets[b]]) mask |= (1 << b);
    }
    return mask & 0xff;
  }

  /**
   * Queues an authentic 11-bit PS/2 frame on C17 (PS2Clk) and B17 (PS2Data):
   *   start=0, 8 LSB-first data bits, odd parity bit, stop=1
   * Data is driven valid while PS2Clk=1, then PS2Clk falls to 0 (receiver samples on falling edge).
   */
  sendPs2Scancode(byteVal, halfBitCycles = 128) {
    const bytes = Array.isArray(byteVal) || byteVal instanceof Uint8Array
      ? Array.from(byteVal, (x) => Number(x) & 0xff)
      : [Number(byteVal) & 0xff];
    if (bytes.length === 0) return 0;

    const half = Math.max(4, Math.floor(Number(halfBitCycles) || 128));

    if (this._ps2Head > 256 && this._ps2Head >= this._ps2Queue.length) {
      this._ps2Queue.length = 0;
      this._ps2Head = 0;
    }

    let cursor = Math.max(this.totalCycles + 1, this._ps2TailCycle);
    let queuedFrames = 0;

    for (let k = 0; k < bytes.length; k++) {
      const b = bytes[k] & 0xff;
      let ones = 0;
      const frameBits = [0]; // start bit = 0
      for (let i = 0; i < 8; i++) {
        const bit = (b >>> i) & 1;
        frameBits.push(bit);
        ones += bit;
      }
      const oddParity = (ones & 1) === 0 ? 1 : 0; // total 1s across 8 data + parity is odd
      frameBits.push(oddParity);
      frameBits.push(1); // stop bit = 1

      for (let bitIdx = 0; bitIdx < 11; bitIdx++) {
        const bitVal = frameBits[bitIdx];
        // Data setup while PS2Clk HIGH
        this._ps2Queue.push({ cycle: cursor, clk: 1, data: bitVal });
        // PS2Clk falling edge (receiver samples PS2Data)
        this._ps2Queue.push({ cycle: cursor + half, clk: 0, data: bitVal });
        cursor += half * 2;
      }

      // Return both lines to idle HIGH with inter-frame gap
      this._ps2Queue.push({ cycle: cursor, clk: 1, data: 1 });
      cursor += half * 2;
      queuedFrames++;
    }

    this._ps2TailCycle = cursor;
    return queuedFrames;
  }

  /**
   * Sets simulated XADC auxiliary analog input channel voltage (channels 0..3, clamped 0.0..1.0 V).
   */
  setXadcVoltage(channelIdx, volts) {
    const ch = Number(channelIdx);
    if (!Number.isInteger(ch) || ch < 0 || ch >= this._xadcState.auxVoltages.length) return 0;
    const raw = Number(volts);
    const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(1.0, raw)) : 0;
    this._xadcState.auxVoltages[ch] = Number(clamped.toFixed(4));
    return this._xadcState.auxVoltages[ch];
  }

  /**
   * Returns current XADC die temperature & rail voltages with subtle switching-activity variation.
   */
  getXadcState() {
    const ffLoad = Math.min(1, ((this.info?.numFfCells || 0) / 4096));
    const act = Math.max(0, Math.min(1, this._xadcActivityEma || 0));
    const ripple = Math.sin((this.totalCycles || 0) * 0.00017) * 0.14;
    const auxAvg = this._xadcState.auxVoltages.reduce((a, b) => a + b, 0) / this._xadcState.auxVoltages.length;

    const tempC = Number((36.4 + ffLoad * 3.2 + act * 4.8 + auxAvg * 0.4 + ripple).toFixed(2));
    const vccint = Number((1.002 - act * 0.004 - ffLoad * 0.002 + ripple * 0.003).toFixed(4));
    const vccaux = Number((1.801 - act * 0.003 + ripple * 0.002).toFixed(4));
    const vccbram = Number((1.001 - act * 0.002 + ripple * 0.002).toFixed(4));

    this._xadcState.tempC = tempC;
    this._xadcState.vccint = vccint;
    this._xadcState.vccaux = vccaux;
    this._xadcState.vccbram = vccbram;

    return {
      tempC,
      vccint,
      vccaux,
      vccbram,
      auxVoltages: [...this._xadcState.auxVoltages],
    };
  }

  /**
   * Returns up to 24 named VIO probes (ports + clean internal signals) with live values from `this.nets`.
   */
  getVioProbes(limit = 24) {
    if (!this.compiled) return [];
    if (this._combDirty) {
      this._evalComb(this.nets);
      this._combDirty = false;
    }
    const maxProbes = Math.max(1, Math.min(64, Number(limit) || 24));
    const portsList = [];
    const internalList = [];

    for (const sig of this.signals.values()) {
      if (!sig || !sig.bits || sig.bits.length === 0) continue;
      if (!sig.isPort && isInternalYosysName(sig.name)) continue;

      let writable = false;
      for (let i = 0; i < sig.bits.length; i++) {
        if (sig.bits[i] >= 2) {
          writable = true;
          break;
        }
      }
      const rawVal = this._readBitsUnsigned(sig.bits);
      const value = typeof rawVal === 'bigint' ? Number(rawVal & 0xffffffffn) : rawVal;
      const entry = {
        name: sig.name,
        width: sig.width,
        value,
        isPort: Boolean(sig.isPort),
        writable,
      };
      if (sig.isPort) portsList.push(entry);
      else internalList.push(entry);
    }

    return [...portsList, ...internalList].slice(0, maxProbes);
  }

  /**
   * Writes an integer value directly into `this.nets` for a VIO probe signal,
   * safely skipping constant nets 0 and 1, and marks combinational logic dirty.
   */
  setVioProbeValue(signalName, intVal) {
    if (!this.compiled || !signalName) return false;
    const spec = this._resolveSignalSpec(String(signalName).trim());
    if (!spec || !spec.bits || spec.bits.length === 0) return false;

    const bits = spec.bits;
    let bigVal = 0n;
    if (typeof intVal === 'bigint') {
      bigVal = intVal;
    } else if (typeof intVal === 'string') {
      const s = intVal.trim();
      try {
        bigVal = s ? BigInt(s) : 0n;
      } catch {
        bigVal = BigInt(Math.trunc(Number(s) || 0));
      }
    } else {
      bigVal = BigInt(Math.trunc(Number(intVal) || 0));
    }

    let wroteAny = false;
    for (let i = 0; i < bits.length; i++) {
      const netIdx = bits[i];
      if (netIdx >= 2 && netIdx < this.nets.length) {
        this.nets[netIdx] = Number((bigVal >> BigInt(i)) & 1n);
        wroteAny = true;
      }
    }
    // Enforce constant net invariants
    this.nets[0] = 0;
    this.nets[1] = 1;

    if (wroteAny) {
      this._combDirty = true;
    }
    return wroteAny;
  }

  enqueueUartRxBytes(bytesOrStr, baudRate = 115200, clockHz = DEFAULT_CLOCK_HZ) {
    let bytes;
    if (typeof bytesOrStr === 'string') {
      bytes = new Uint8Array(bytesOrStr.length);
      for (let i = 0; i < bytesOrStr.length; i++) bytes[i] = bytesOrStr.charCodeAt(i) & 0xff;
    } else if (typeof bytesOrStr === 'number') {
      bytes = new Uint8Array([bytesOrStr & 0xff]);
    } else if (bytesOrStr instanceof Uint8Array) {
      bytes = bytesOrStr;
    } else if (Array.isArray(bytesOrStr)) {
      bytes = Uint8Array.from(bytesOrStr, (x) => Number(x) & 0xff);
    } else {
      return;
    }
    if (bytes.length === 0) return;

    const effBaud = Number(baudRate) > 0 ? Number(baudRate) : 115200;
    const effClk = Number(clockHz) > 0 ? Number(clockHz) : this.clockHz;
    const bitCycles = effClk / effBaud;

    // Compact consumed prefix periodically
    if (this._uartRxHead > 256 && this._uartRxHead >= this._uartRxEvents.length) {
      this._uartRxEvents.length = 0;
      this._uartRxHead = 0;
    }

    let frameStart = Math.max(this.totalCycles + 1, this._uartRxTailCycle);

    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      // Start bit = 0
      this._uartRxEvents.push({ cycle: Math.round(frameStart), val: 0 });
      // 8 Data bits, LSB first
      let prevBit = 0;
      for (let bitIdx = 0; bitIdx < 8; bitIdx++) {
        const bitVal = (b >>> bitIdx) & 1;
        if (bitVal !== prevBit) {
          this._uartRxEvents.push({ cycle: Math.round(frameStart + (bitIdx + 1) * bitCycles), val: bitVal });
          prevBit = bitVal;
        }
      }
      // Stop bit = 1
      if (prevBit !== 1) {
        this._uartRxEvents.push({ cycle: Math.round(frameStart + 9 * bitCycles), val: 1 });
      }
      frameStart += 10 * bitCycles;
    }

    this._uartRxTailCycle = Math.ceil(frameStart);
  }

  setTurboMode(enabled, prescaleFactor = 1000) {
    this.turboMode = Boolean(enabled);
    const f = Number(prescaleFactor);
    if (Number.isFinite(f) && f >= 2) {
      this.turboFactor = Math.min(100_000, Math.max(2, Math.floor(f)));
    }
    // Resync counter streaks
    for (const tc of this._turboCounters) {
      tc.prevVal = this._readBitsUnsigned(tc.qNets);
      tc.streak = 0;
    }
  }

  /**
   * Directly drive any top-level input port by name (useful for non-Basys-3 test modules).
   */
  setPort(name, value) {
    const port = this.ports.get(name);
    if (!port) return false;
    const bits = port.bits;
    const isBig = typeof value === 'bigint';
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] >= 2) {
        this.nets[bits[i]] = isBig
          ? Number((value >> BigInt(i)) & 1n)
          : ((Number(value) >>> i) & 1);
      }
    }
    this._combDirty = true;
    return true;
  }

  /* ==========================================================================
   * Signal Probing & Virtual ILA API
   * ======================================================================== */

  getPortNames() {
    return Array.from(this.ports.keys());
  }

  listProbes() {
    const out = [];
    for (const sig of this.signals.values()) {
      out.push({
        name: sig.name,
        width: sig.width,
        isPort: sig.isPort,
        direction: sig.direction,
      });
    }
    return out;
  }

  setWatchedProbes(signalNames = []) {
    const list = [];
    if (Array.isArray(signalNames)) {
      for (const raw of signalNames) {
        const name = String(raw || '').trim();
        const sig = this._resolveSignalSpec(name);
        if (sig) list.push(sig);
      }
    }
    this.watchedProbes = list;
  }

  _resolveSignalSpec(rawName) {
    if (!rawName) return null;
    const name = rawName.startsWith('\\') ? rawName.slice(1) : rawName;

    // Exact signal name
    const exact = this.signals.get(name);
    if (exact) return { name, bits: exact.bits, width: exact.width };

    // Slice: sig[msb:lsb]
    const sliceMatch = name.match(/^(.+)\[\s*(\d+)\s*:\s*(\d+)\s*\]$/);
    if (sliceMatch) {
      const base = this.signals.get(sliceMatch[1]);
      if (base) {
        const hi = Number(sliceMatch[2]);
        const lo = Number(sliceMatch[3]);
        const minI = Math.min(hi, lo);
        const maxI = Math.max(hi, lo);
        const sub = [];
        for (let idx = minI; idx <= maxI; idx++) {
          const k = base.upto ? (base.offset + base.width - 1 - idx) : (idx - base.offset);
          if (k >= 0 && k < base.width) sub.push(base.bits[k]);
        }
        if (sub.length > 0) return { name, bits: Int32Array.from(sub), width: sub.length };
      }
    }

    // Single bit: sig[idx]
    const bitMatch = name.match(/^(.+)\[\s*(\d+)\s*\]$/);
    if (bitMatch) {
      const base = this.signals.get(bitMatch[1]);
      if (base) {
        const idx = Number(bitMatch[2]);
        const k = base.upto ? (base.offset + base.width - 1 - idx) : (idx - base.offset);
        if (k >= 0 && k < base.width) {
          return { name, bits: Int32Array.from([base.bits[k]]), width: 1 };
        }
      }
    }

    return null;
  }

  _readBitsUnsigned(bits) {
    const v = this.nets;
    const w = bits.length;
    if (w === 0) return 0;
    if (w <= 32) {
      let acc = 0;
      for (let i = 0; i < w; i++) {
        if (v[bits[i]]) acc |= (1 << i);
      }
      return acc >>> 0;
    }
    if (w <= 53) {
      let acc = 0;
      let pow = 1;
      for (let i = 0; i < w; i++) {
        if (v[bits[i]]) acc += pow;
        pow *= 2;
      }
      return acc;
    }
    let acc = 0n;
    for (let i = 0; i < w; i++) {
      if (v[bits[i]]) acc |= (1n << BigInt(i));
    }
    return acc;
  }

  getSignal(name) {
    if (!this.compiled) return 0;
    if (this._combDirty) {
      this._evalComb(this.nets);
      this._combDirty = false;
    }
    const spec = this._resolveSignalSpec(name);
    if (!spec) return undefined;
    return this._readBitsUnsigned(spec.bits);
  }

  /* ==========================================================================
   * Event Queue Stepping (Button Bounce + UART RX)
   * ======================================================================== */

  _peekNextEventCycle() {
    let next = Infinity;
    if (this._bounceEvents.length > 0 && this._bounceEvents[0].cycle < next) {
      next = this._bounceEvents[0].cycle;
    }
    if (this._uartRxHead < this._uartRxEvents.length && this._uartRxEvents[this._uartRxHead].cycle < next) {
      next = this._uartRxEvents[this._uartRxHead].cycle;
    }
    if (this._ps2Head < this._ps2Queue.length && this._ps2Queue[this._ps2Head].cycle < next) {
      next = this._ps2Queue[this._ps2Head].cycle;
    }
    return next;
  }

  _applyPendingEvents(curCycle) {
    const v = this.nets;
    let changed = false;

    while (this._bounceEvents.length > 0 && this._bounceEvents[0].cycle <= curCycle) {
      const ev = this._bounceEvents.shift();
      if (ev.net >= 2 && v[ev.net] !== ev.val) {
        v[ev.net] = ev.val;
        changed = true;
      }
    }

    while (this._uartRxHead < this._uartRxEvents.length && this._uartRxEvents[this._uartRxHead].cycle <= curCycle) {
      const ev = this._uartRxEvents[this._uartRxHead++];
      if (this.rsRxNet >= 2 && v[this.rsRxNet] !== ev.val) {
        v[this.rsRxNet] = ev.val;
        changed = true;
      }
    }

    while (this._ps2Head < this._ps2Queue.length && this._ps2Queue[this._ps2Head].cycle <= curCycle) {
      const ev = this._ps2Queue[this._ps2Head++];
      if (this.ps2DataNet >= 2 && ev.data !== undefined && v[this.ps2DataNet] !== ev.data) {
        v[this.ps2DataNet] = ev.data;
        changed = true;
      }
      if (this.ps2ClkNet >= 2 && ev.clk !== undefined && v[this.ps2ClkNet] !== ev.clk) {
        v[this.ps2ClkNet] = ev.clk;
        changed = true;
      }
    }

    if (this._uartRxHead > 256 && this._uartRxHead >= this._uartRxEvents.length) {
      this._uartRxEvents.length = 0;
      this._uartRxHead = 0;
    }

    if (this._ps2Head > 256 && this._ps2Head >= this._ps2Queue.length) {
      this._ps2Queue.length = 0;
      this._ps2Head = 0;
    }

    return changed;
  }

  /* ==========================================================================
   * Core Clock Stepping & Hardware Physics Integration
   * ======================================================================== */

  _clockStatefulPrims(v) {
    const prims = this._statefulPrims;
    if (prims.length === 0) return false;
    let changed = false;
    for (let i = 0; i < prims.length; i++) {
      if (prims[i].clockTick(v)) changed = true;
    }
    return changed;
  }

  _stepOneCycleGeneral() {
    const v = this.nets;
    const tmp = this.tmpFf;
    const prevClk = this._prevDerivedClk;
    const evalDyn = this._evalDynamicComb;
    const hasStateful = this._statefulPrims.length > 0;

    // 1. Falling half (clk = 0)
    if (this.clkNet >= 2) v[this.clkNet] = 0;
    if (this._clockMainNeg) this._clockMainNeg(v, tmp);
    if (hasStateful) this._clockStatefulPrims(v);
    evalDyn(v);

    if (this._stepDerivedEdge || hasStateful) {
      for (let iter = 0; iter < 6; iter++) {
        const dTrig = this._stepDerivedEdge ? this._stepDerivedEdge(v, tmp, prevClk) : 0;
        const sTrig = hasStateful ? this._clockStatefulPrims(v) : false;
        if (!dTrig && !sTrig) break;
        evalDyn(v);
      }
    }

    // 2. Rising half (clk = 1)
    if (this.clkNet >= 2) v[this.clkNet] = 1;
    this._clockMainPos(v, tmp);
    if (hasStateful) this._clockStatefulPrims(v);
    evalDyn(v);

    if (this._stepDerivedEdge || hasStateful) {
      for (let iter = 0; iter < 6; iter++) {
        const dTrig = this._stepDerivedEdge ? this._stepDerivedEdge(v, tmp, prevClk) : 0;
        const sTrig = hasStateful ? this._clockStatefulPrims(v) : false;
        if (!dTrig && !sTrig) break;
        evalDyn(v);
      }
    }
  }

  _applyTurboAcceleration(skipCombEval = false) {
    const v = this.nets;
    const counters = this._turboCounters;
    const baseStep = Math.max(10, Math.min(this.turboFactor, 10000));
    let anyJumped = false;

    // Detect 0 -> 1 rising release on any open-drain PMOD inout line (e.g. I2C SDA release for NACK)
    // and hold 1-cycle I2C quarter-bit jumps for 2 clocks so 2-FF synchronizers always latch true NACK.
    const inoutNets = this._pmodInoutNets;
    if (inoutNets && inoutNets.length > 0) {
      const prevInout = this._pmodInoutPrev;
      let released = false;
      for (let i = 0; i < inoutNets.length; i++) {
        const curBit = v[inoutNets[i]];
        if (prevInout[i] === 0 && curBit === 1) released = true;
        prevInout[i] = curBit;
      }
      if (released) {
        this._i2cSettleCooldown = 2;
      } else if (this._i2cSettleCooldown > 0) {
        this._i2cSettleCooldown--;
      }
    }

    for (let i = 0; i < counters.length; i++) {
      const tc = counters[i];
      const qNets = tc.qNets;
      const w = tc.width;
      let cur = 0;
      for (let b = 0; b < w; b++) {
        if (v[qNets[b]]) cur |= (1 << b);
      }
      cur = cur >>> 0;

      // Self-learning period for I2C quarter-bit dividers: learn exact reload value on first wrap,
      // then jump directly to learnedPeriod (1 sim cycle/quarter-bit while active; pauses 2 clocks
      // on any open-drain inout release so 2-FF sda_sync always samples authentic ACK & NACK).
      if (tc.isI2cDivider) {
        if (cur === 0 && tc.prevVal >= 20 && tc.learnedPeriod === 0) {
          tc.learnedPeriod = tc.prevVal;
        }
        if (tc.learnedPeriod >= 20) {
          if (this._i2cSettleCooldown > 0) {
            tc.prevVal = cur;
            continue;
          }
          if (
            (cur === 0 && tc.prevVal === tc.learnedPeriod) ||
            (cur === ((tc.prevVal + 1) >>> 0) && cur >= 1 && cur < tc.learnedPeriod)
          ) {
            const jumped = tc.learnedPeriod;
            for (let b = 0; b < w; b++) {
              v[qNets[b]] = (jumped >>> b) & 1;
            }
            tc.prevVal = jumped;
            tc.streak++;
            anyJumped = true;
            continue;
          }
          tc.streak = 0;
          tc.prevVal = cur;
          continue;
        }
        if (cur === ((tc.prevVal + 1) >>> 0)) {
          tc.streak++;
          if (tc.streak >= 2 && (cur % 10) === 2) {
            const jumped = Math.min(cur + 7, tc.maxVal) >>> 0;
            if (jumped > cur) {
              for (let b = 0; b < w; b++) {
                v[qNets[b]] = (jumped >>> b) & 1;
              }
              tc.prevVal = jumped;
              anyJumped = true;
              continue;
            }
          }
          tc.prevVal = cur;
        } else {
          tc.streak = 0;
          tc.prevVal = cur;
        }
        continue;
      }

      const step = tc.customStep ? Math.min(tc.customStep, 10000) : baseStep;
      if (cur === ((tc.prevVal + 1) >>> 0)) {
        tc.streak++;
        if (tc.streak >= 2 && (cur % step) === 2) {
          const jumped = Math.min(cur + step - 3, tc.maxVal) >>> 0;
          if (jumped > cur) {
            for (let b = 0; b < w; b++) {
              v[qNets[b]] = (jumped >>> b) & 1;
            }
            tc.prevVal = jumped;
            anyJumped = true;
            continue;
          }
        }
        tc.prevVal = cur;
      } else {
        tc.streak = 0;
        tc.prevVal = cur;
      }
    }

    if (anyJumped && !skipCombEval) {
      this._evalDynamicComb(v);
    }
  }

  /**
   * Non-clocking combinational evaluation returning an instantaneous hardware snapshot
   * (called by VirtualBasys3Board when flipping switches while paused).
   */
  evalCombinational() {
    return this.peekSnapshot();
  }

  peekSnapshot() {
    if (!this.compiled) {
      return this._emptySnapshot();
    }
    this._evalComb(this.nets);
    this._combDirty = false;

    const v = this.nets;
    const ledDuty = new Float32Array(16);
    let ledMask = 0;
    for (let i = 0; i < 16; i++) {
      const n = this.ledNets[i];
      const bit = n >= 2 ? v[n] : 0;
      ledDuty[i] = bit;
      if (bit) ledMask |= (1 << i);
    }

    const rawAn = this._readAnMask();
    const rawSeg = this._readSegMask();
    const digits = [
      new Float32Array(8),
      new Float32Array(8),
      new Float32Array(8),
      new Float32Array(8),
    ];

    let activeAnCount = 0;
    for (let d = 0; d < 4; d++) {
      if (((rawAn >>> d) & 1) === 0) {
        activeAnCount++;
        for (let s = 0; s < 8; s++) {
          digits[d][s] = ((rawSeg >>> s) & 1) === 0 ? 1 : 0;
        }
      }
    }

    const segOnMask = (~rawSeg) & 0xff;
    const ghostingWarning = activeAnCount > 1 && segOnMask !== 0;

    let ilaSamples = null;
    if (this.watchedProbes.length > 0) {
      const values = {};
      for (const p of this.watchedProbes) {
        const val = this._readBitsUnsigned(p.bits);
        values[p.name] = typeof val === 'bigint' ? Number(val & 0xffffffffn) : val;
      }
      ilaSamples = [{ cycle: this.totalCycles, values }];
    }

    return {
      cycles: this.totalCycles,
      simTimeNs: this.totalCycles * NS_PER_CYCLE,
      ledDuty,
      ledMask,
      sevenSeg: {
        digits,
        rawAn,
        rawSeg,
        multiplexHz: this._measuredMultiplexHz,
        ghostingWarning,
      },
      vgaSamples: null,
      uartTxTransitions: [],
      pmod: this._readPmodSnapshot(),
      xadc: this.getXadcState(),
      ilaSamples,
    };
  }

  _readAnMask() {
    const v = this.nets;
    const a = this.anNets;
    const b0 = a[0] >= 2 ? v[a[0]] : 1;
    const b1 = a[1] >= 2 ? v[a[1]] : 1;
    const b2 = a[2] >= 2 ? v[a[2]] : 1;
    const b3 = a[3] >= 2 ? v[a[3]] : 1;
    return b0 | (b1 << 1) | (b2 << 2) | (b3 << 3);
  }

  _readSegMask() {
    const v = this.nets;
    const s = this.segNets;
    let m = 0;
    for (let i = 0; i < 8; i++) {
      const bit = s[i] >= 2 ? v[s[i]] : 1;
      if (bit) m |= (1 << i);
    }
    return m;
  }

  _readPmodSnapshot() {
    const v = this.nets;
    const out = { JA: 0, JB: 0, JC: 0, JXADC: 0 };
    for (const hdr of PMOD_HEADERS) {
      const nets = this.pmodNets[hdr];
      let mask = 0;
      for (let b = 0; b < 8; b++) {
        if (nets[b] >= 1 && v[nets[b]]) mask |= (1 << b);
      }
      out[hdr] = mask;
    }
    return out;
  }

  _emptySnapshot() {
    return {
      cycles: this.totalCycles,
      simTimeNs: this.totalCycles * NS_PER_CYCLE,
      ledDuty: new Float32Array(16),
      ledMask: 0,
      sevenSeg: {
        digits: [new Float32Array(8), new Float32Array(8), new Float32Array(8), new Float32Array(8)],
        rawAn: 0x0f,
        rawSeg: 0xff,
        multiplexHz: 0,
        ghostingWarning: false,
      },
      vgaSamples: null,
      uartTxTransitions: [],
      pmod: { JA: 0, JB: 0, JC: 0, JXADC: 0 },
      xadc: this.getXadcState(),
      ilaSamples: null,
    };
  }

  /**
   * Advances the FPGA clock by `count` full cycles and integrates hardware physics.
   *
   * @param {number} [count=1]
   * @param {object} [options]
   * @returns {object} Hardware physics snapshot
   */
  stepCycles(count = 1, options = {}) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (!this.compiled) return this._emptySnapshot();
    if (n === 0) return this.peekSnapshot();

    this._lastBatchCycles = n;

    const v = this.nets;
    const tmp = this.tmpFf;
    const evalComb = this._evalComb;
    const evalDyn = this._evalDynamicComb;
    const clkMainPos = this._clockMainPos;
    const statefulPrims = this._statefulPrims;
    const numStateful = statefulPrims.length;
    const hasAsync = this._evalAsyncControls !== null;
    const stepFast = this._stepFast;
    const fastPath = this._fastPath;
    const turboActive = this.turboMode && this._turboCounters.length > 0 && !options.disableTurbo;

    // Ensure combinational logic (including static cone) reflects any external input changes before first clock edge
    if (this._combDirty) {
      evalComb(v);
      this._combDirty = false;
    }

    // Branchless pre-bound net indices (0 = const 0, 1 = const 1) for maximum V8 hot-loop throughput
    const hasLed = this.hasLed;
    const l0 = this.ledNets[0] >= 2 ? this.ledNets[0] : 0;
    const l1 = this.ledNets[1] >= 2 ? this.ledNets[1] : 0;
    const l2 = this.ledNets[2] >= 2 ? this.ledNets[2] : 0;
    const l3 = this.ledNets[3] >= 2 ? this.ledNets[3] : 0;
    const l4 = this.ledNets[4] >= 2 ? this.ledNets[4] : 0;
    const l5 = this.ledNets[5] >= 2 ? this.ledNets[5] : 0;
    const l6 = this.ledNets[6] >= 2 ? this.ledNets[6] : 0;
    const l7 = this.ledNets[7] >= 2 ? this.ledNets[7] : 0;
    const l8 = this.ledNets[8] >= 2 ? this.ledNets[8] : 0;
    const l9 = this.ledNets[9] >= 2 ? this.ledNets[9] : 0;
    const l10 = this.ledNets[10] >= 2 ? this.ledNets[10] : 0;
    const l11 = this.ledNets[11] >= 2 ? this.ledNets[11] : 0;
    const l12 = this.ledNets[12] >= 2 ? this.ledNets[12] : 0;
    const l13 = this.ledNets[13] >= 2 ? this.ledNets[13] : 0;
    const l14 = this.ledNets[14] >= 2 ? this.ledNets[14] : 0;
    const l15 = this.ledNets[15] >= 2 ? this.ledNets[15] : 0;
    const ledAccum = new Float64Array(16);

    const hasSevenSeg = this.hasSevenSeg;
    const an0Net = this.anNets[0] >= 2 ? this.anNets[0] : 1;
    const an1Net = this.anNets[1] >= 2 ? this.anNets[1] : 1;
    const an2Net = this.anNets[2] >= 2 ? this.anNets[2] : 1;
    const an3Net = this.anNets[3] >= 2 ? this.anNets[3] : 1;
    const s0Net = this.segNets[0] >= 2 ? this.segNets[0] : 1;
    const s1Net = this.segNets[1] >= 2 ? this.segNets[1] : 1;
    const s2Net = this.segNets[2] >= 2 ? this.segNets[2] : 1;
    const s3Net = this.segNets[3] >= 2 ? this.segNets[3] : 1;
    const s4Net = this.segNets[4] >= 2 ? this.segNets[4] : 1;
    const s5Net = this.segNets[5] >= 2 ? this.segNets[5] : 1;
    const s6Net = this.segNets[6] >= 2 ? this.segNets[6] : 1;
    const dpNet = this.segNets[7] >= 2 ? this.segNets[7] : 1;
    const segAccum = new Float64Array(32);
    const digitActiveCount = new Float64Array(4);
    let prevAnVal = this._prevAnVal;
    const lastAnFall = this._lastAnFallCycle;
    let multiAnOverlapCycles = 0;

    const vgaConnected = this.vgaConnected;
    const vgaBuf = vgaConnected ? new Uint32Array(((n + 3) >>> 2) + 1) : null;
    let vgaIdx = 0;
    const vhNet = this.vgaHsyncNet >= 2 ? this.vgaHsyncNet : 1;
    const vvNet = this.vgaVsyncNet >= 2 ? this.vgaVsyncNet : 1;
    const vr0 = this.vgaRedNets[0] >= 2 ? this.vgaRedNets[0] : 0;
    const vr1 = this.vgaRedNets[1] >= 2 ? this.vgaRedNets[1] : 0;
    const vr2 = this.vgaRedNets[2] >= 2 ? this.vgaRedNets[2] : 0;
    const vr3 = this.vgaRedNets[3] >= 2 ? this.vgaRedNets[3] : 0;
    const vg0 = this.vgaGreenNets[0] >= 2 ? this.vgaGreenNets[0] : 0;
    const vg1 = this.vgaGreenNets[1] >= 2 ? this.vgaGreenNets[1] : 0;
    const vg2 = this.vgaGreenNets[2] >= 2 ? this.vgaGreenNets[2] : 0;
    const vg3 = this.vgaGreenNets[3] >= 2 ? this.vgaGreenNets[3] : 0;
    const vb0 = this.vgaBlueNets[0] >= 2 ? this.vgaBlueNets[0] : 0;
    const vb1 = this.vgaBlueNets[1] >= 2 ? this.vgaBlueNets[1] : 0;
    const vb2 = this.vgaBlueNets[2] >= 2 ? this.vgaBlueNets[2] : 0;
    const vb3 = this.vgaBlueNets[3] >= 2 ? this.vgaBlueNets[3] : 0;

    const rsTxNet = this.rsTxNet;
    const hasRsTx = rsTxNet >= 2;
    let lastRsTx = this._lastRsTx;
    const uartTxTransitions = [];

    // ILA decimated sampling (up to 16 evenly spaced samples per batch)
    const probes = this.watchedProbes;
    const hasProbes = probes.length > 0;
    const ilaSamples = hasProbes ? [] : null;
    const ilaStride = hasProbes ? Math.max(1, Math.floor(n / 16)) : 0;

    // Checked ONCE before hot loop -> zero overhead & zero closure capture when null
    const pmodCb = this.hasPmod ? this._pmodCycleCallback : null;

    let nextEventCycle = this._peekNextEventCycle();
    let curCycle = this.totalCycles;
    const ledNets = this.ledNets;

    for (let c = 0; c < n; c++) {
      // 1. Apply any scheduled bounce or UART RX bit transitions before clock edge
      if (curCycle >= nextEventCycle) {
        if (this._applyPendingEvents(curCycle)) {
          evalComb(v);
        }
        nextEventCycle = this._peekNextEventCycle();
      }

      // 2. Execute 1 full clock cycle (fuse turbo jump BEFORE single evalDyn when no async overrides)
      if (fastPath) {
        if (turboActive && !hasAsync) {
          clkMainPos(v, tmp);
          for (let sp = 0; sp < numStateful; sp++) statefulPrims[sp].clockMainPosedge(v);
          this._applyTurboAcceleration(true);
          evalDyn(v);
        } else {
          stepFast(v, tmp);
          if (turboActive) {
            this._applyTurboAcceleration(false);
          }
        }
      } else {
        this._stepOneCycleGeneral();
        if (turboActive) {
          this._applyTurboAcceleration(false);
        }
      }

      curCycle++;

      // 3. Integrate LED PWM duty (branchless unrolled)
      if (hasLed) {
        ledAccum[0] += v[l0];   ledAccum[1] += v[l1];   ledAccum[2] += v[l2];   ledAccum[3] += v[l3];
        ledAccum[4] += v[l4];   ledAccum[5] += v[l5];   ledAccum[6] += v[l6];   ledAccum[7] += v[l7];
        ledAccum[8] += v[l8];   ledAccum[9] += v[l9];   ledAccum[10] += v[l10]; ledAccum[11] += v[l11];
        ledAccum[12] += v[l12]; ledAccum[13] += v[l13]; ledAccum[14] += v[l14]; ledAccum[15] += v[l15];
      }

      // 4. Integrate Active-Low 7-Segment Display + Scan Frequency + Ghosting Detection
      if (hasSevenSeg) {
        const a0 = v[an0Net];
        const a1 = v[an1Net];
        const a2 = v[an2Net];
        const a3 = v[an3Net];
        const anVal = a0 | (a1 << 1) | (a2 << 2) | (a3 << 3);

        if (anVal !== 0x0f) {
          const activeCnt = (a0 ^ 1) + (a1 ^ 1) + (a2 ^ 1) + (a3 ^ 1);
          const on0 = v[s0Net] ^ 1;
          const on1 = v[s1Net] ^ 1;
          const on2 = v[s2Net] ^ 1;
          const on3 = v[s3Net] ^ 1;
          const on4 = v[s4Net] ^ 1;
          const on5 = v[s5Net] ^ 1;
          const on6 = v[s6Net] ^ 1;
          const on7 = v[dpNet] ^ 1;

          if (activeCnt > 1 && (on0 | on1 | on2 | on3 | on4 | on5 | on6 | on7)) {
            multiAnOverlapCycles++;
          }

          if (a0 === 0) {
            digitActiveCount[0]++;
            segAccum[0] += on0; segAccum[1] += on1; segAccum[2] += on2; segAccum[3] += on3;
            segAccum[4] += on4; segAccum[5] += on5; segAccum[6] += on6; segAccum[7] += on7;
          }
          if (a1 === 0) {
            digitActiveCount[1]++;
            segAccum[8]  += on0; segAccum[9]  += on1; segAccum[10] += on2; segAccum[11] += on3;
            segAccum[12] += on4; segAccum[13] += on5; segAccum[14] += on6; segAccum[15] += on7;
          }
          if (a2 === 0) {
            digitActiveCount[2]++;
            segAccum[16] += on0; segAccum[17] += on1; segAccum[18] += on2; segAccum[19] += on3;
            segAccum[20] += on4; segAccum[21] += on5; segAccum[22] += on6; segAccum[23] += on7;
          }
          if (a3 === 0) {
            digitActiveCount[3]++;
            segAccum[24] += on0; segAccum[25] += on1; segAccum[26] += on2; segAccum[27] += on3;
            segAccum[28] += on4; segAccum[29] += on5; segAccum[30] += on6; segAccum[31] += on7;
          }
        }

        if (anVal !== prevAnVal) {
          // Detect 1 -> 0 falling edges on each AN line to measure true multiplex refresh Hz
          const fell = prevAnVal & (~anVal) & 0x0f;
          if (fell) {
            this._lastScanActivityCycle = curCycle;
            for (let d = 0; d < 4; d++) {
              if ((fell >>> d) & 1) {
                const prevFall = lastAnFall[d];
                if (prevFall >= 0) {
                  const period = curCycle - prevFall;
                  if (period > 0) {
                    const instHz = this.clockHz / period;
                    this._measuredMultiplexHz = this._measuredMultiplexHz > 0
                      ? (this._measuredMultiplexHz * 0.65 + instHz * 0.35)
                      : instHz;
                  }
                }
                lastAnFall[d] = curCycle;
              }
            }
          }
          prevAnVal = anVal;
        }
      }

      // 5. VGA 25 MHz pixel sampling (every 4th 100 MHz system clock, branchless)
      if (vgaConnected && ((curCycle & 3) === 0)) {
        const r4 = v[vr0] | (v[vr1] << 1) | (v[vr2] << 2) | (v[vr3] << 3);
        const g4 = v[vg0] | (v[vg1] << 1) | (v[vg2] << 2) | (v[vg3] << 3);
        const b4 = v[vb0] | (v[vb1] << 1) | (v[vb2] << 2) | (v[vb3] << 3);
        vgaBuf[vgaIdx++] = ((v[vhNet] << 13) | (v[vvNet] << 12) | (r4 << 8) | (g4 << 4) | b4) >>> 0;
      }

      // 6. UART RsTx edge capture
      if (hasRsTx) {
        const txNow = v[rsTxNet];
        if (txNow !== lastRsTx) {
          uartTxTransitions.push([curCycle, txNow]);
          lastRsTx = txNow;
        }
      }

      // 7. Virtual ILA decimated probe capture
      if (hasProbes && (c % ilaStride === 0 || c === n - 1)) {
        const values = {};
        for (let p = 0; p < probes.length; p++) {
          const pr = probes[p];
          const val = this._readBitsUnsigned(pr.bits);
          values[pr.name] = typeof val === 'bigint' ? Number(val & 0xffffffffn) : val;
        }
        ilaSamples.push({ cycle: curCycle, values });
      }

      // 8. Cycle-exact Pmod hardware callback hook (zero overhead when pmodCb === null)
      if (pmodCb !== null) {
        this._stepPmodCycleHook(pmodCb, curCycle);
      }
    }

    this.totalCycles = curCycle;
    this._prevAnVal = prevAnVal;
    this._lastRsTx = lastRsTx;

    // Finalize LED duty & instantaneous mask
    const ledDuty = new Float32Array(16);
    let ledMask = 0;
    if (hasLed) {
      const invN = 1 / n;
      for (let i = 0; i < 16; i++) {
        const ln = ledNets[i];
        if (ln >= 2) {
          ledDuty[i] = ledAccum[i] * invN;
          if (v[ln]) ledMask |= (1 << i);
        }
      }
    }

    // Finalize 7-segment display brightness + smooth persistence EMA
    const rawAn = hasSevenSeg ? this._readAnMask() : 0x0f;
    const rawSeg = hasSevenSeg ? this._readSegMask() : 0xff;

    // Decay multiplexHz to 0 if no AN switching occurred for > 20 ms (2,000,000 cycles)
    if (this._lastScanActivityCycle >= 0 && (curCycle - this._lastScanActivityCycle) > 2_000_000) {
      this._measuredMultiplexHz = 0;
    }

    let digitsActiveInBatch = 0;
    for (let d = 0; d < 4; d++) {
      if (digitActiveCount[d] > 0) digitsActiveInBatch++;
    }
    if (digitsActiveInBatch >= 2) {
      this._activeDigitsRecent = Math.max(digitsActiveInBatch, this._activeDigitsRecent);
    } else if (this._measuredMultiplexHz === 0) {
      this._activeDigitsRecent = digitsActiveInBatch;
    }

    // Multiplexed LED perception boost (4-digit 25% duty appears full brightness to human eye)
    let muxBoost = 1;
    if (digitsActiveInBatch >= 2) {
      muxBoost = Math.min(4, digitsActiveInBatch);
    } else if (this._measuredMultiplexHz > 0 && this._activeDigitsRecent >= 2) {
      muxBoost = Math.min(4, this._activeDigitsRecent);
    }

    const persist = this._segPersist;
    const invN = 1 / n;

    // Instant update for first batch after reset or single-stepping (n <= 16); smooth EMA for running batches
    const alpha = (!this._sevenSegInitialized || n <= 16)
      ? 1.0
      : Math.min(0.85, Math.max(0.28, 1 - Math.exp(-n / 65536)));

    if (hasSevenSeg) {
      for (let i = 0; i < 32; i++) {
        const target = Math.min(1, segAccum[i] * invN * muxBoost);
        const nextVal = alpha >= 1.0 ? target : (persist[i] * (1 - alpha) + target * alpha);
        persist[i] = nextVal < 0.004 ? 0 : nextVal;
      }
      this._sevenSegInitialized = true;
    }

    const digits = [
      persist.slice(0, 8),
      persist.slice(8, 16),
      persist.slice(16, 24),
      persist.slice(24, 32),
    ];

    // Update XADC thermal/switching activity EMA from LED toggle rate & active cycles
    let ledToggles = 0;
    let diffMask = (ledMask ^ this._prevLedMaskForXadc) & 0xffff;
    this._prevLedMaskForXadc = ledMask;
    while (diffMask) {
      diffMask &= (diffMask - 1);
      ledToggles++;
    }
    const batchActivity = Math.min(1, 0.12 + (ledToggles / 16) * 0.55 + (uartTxTransitions.length > 0 ? 0.15 : 0) + (vgaConnected ? 0.18 : 0));
    this._xadcActivityEma = this._xadcActivityEma * 0.85 + batchActivity * 0.15;

    return {
      cycles: this.totalCycles,
      simTimeNs: this.totalCycles * NS_PER_CYCLE,
      ledDuty,
      ledMask,
      sevenSeg: {
        digits,
        rawAn,
        rawSeg,
        multiplexHz: this._measuredMultiplexHz,
        ghostingWarning: multiAnOverlapCycles > 0,
      },
      vgaSamples: vgaConnected ? vgaBuf.subarray(0, vgaIdx) : null,
      uartTxTransitions,
      pmod: this._readPmodSnapshot(),
      xadc: this.getXadcState(),
      ilaSamples,
    };
  }
}
