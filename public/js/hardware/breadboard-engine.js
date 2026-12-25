/**
 * WEBverilog.FPGA — Virtual Breadboard Electrical Netlist, ERC Engine & Cycle-Exact Device Models
 * File: public/js/hardware/breadboard-engine.js
 *
 * Universal ES Module (Zero DOM dependency — runs identically in Browser & Node.js ESM).
 *
 * Powers:
 *  1. Tinkercad-style 830-point solderless breadboard internal copper strip topology
 *  2. Exact Digilent Basys 3 Pmod JA/JB/JC pinouts + 5V Lab PSU + INMP441 + MAX98357A + 8Ω Speaker + LCD1602 I2C
 *  3. Union-Find Electrical Net Solver + 7 Real-World Electrical Rule Checks (ERC) with culprit wire pathfinding
 *  4. Cycle-Exact Philips I2S 24-bit/32-bit Audio Runtime (INMP441 Mic + MAX98357A Amp) & PCF8574 LCD1602 I2C
 */

import { VirtualLcd1602I2c } from './pmod-peripherals.js';

/* ============================================================================
 * 1. Tinkercad Jumper Wire Palette & Component Pin Database
 * ========================================================================== */

export const BB_WIRE_COLORS = Object.freeze([
  Object.freeze({ id: 'red',    label: 'Red (+5V)',     name: 'Red (+5V)',     hex: '#ef4444' }),
  Object.freeze({ id: 'black',  label: 'Black (GND)',   name: 'Black (GND)',   hex: '#1f2937' }),
  Object.freeze({ id: 'orange', label: 'Orange (3.3V)', name: 'Orange (3.3V)', hex: '#f97316' }),
  Object.freeze({ id: 'yellow', label: 'Yellow (CLK)',  name: 'Yellow (CLK)',  hex: '#eab308' }),
  Object.freeze({ id: 'green',  label: 'Green (WS)',    name: 'Green (WS)',    hex: '#22c55e' }),
  Object.freeze({ id: 'blue',   label: 'Blue (DATA)',   name: 'Blue (DATA)',   hex: '#3b82f6' }),
  Object.freeze({ id: 'purple', label: 'Purple (CTRL)', name: 'Purple (CTRL)', hex: '#a855f7' }),
  Object.freeze({ id: 'white',  label: 'White (SIG)',   name: 'White (SIG)',   hex: '#e2e8f0' }),
]);

const WIRE_COLOR_BY_ID = new Map(BB_WIRE_COLORS.map((c) => [c.id, c.hex]));

function normalizeWireColor(color) {
  if (typeof color !== 'string' || !color.trim()) return '#3b82f6';
  const trimmed = color.trim();
  const byId = WIRE_COLOR_BY_ID.get(trimmed.toLowerCase());
  return byId || trimmed;
}

const SMART_WIRE_BLACK = '#1f2937';
const SMART_WIRE_RED   = '#ef4444';
const SMART_WIRE_WHITE = '#e2e8f0';

const SMART_SIGNAL_WIRE_COLORS = Object.freeze([
  '#eab308', // Yellow
  '#f97316', // Orange
  '#22c55e', // Green
  '#3b82f6', // Blue
  '#a855f7', // Purple
  '#06b6d4', // Cyan
  '#ec4899', // Pink
  '#e2e8f0', // White
]);

const SMART_GND_PIN_RE   = /(?:^|:)(?:GND|J[ABC](?:5|11)|(?:top|bot)_neg(?:_\d+)?)$/i;
const SMART_PWR_PIN_RE   = /(?:^|:)(?:V5|5V|3V3|3\.3V|VIN|VDD|VCC|J[ABC](?:6|12)|(?:top|bot)_pos(?:_\d+)?)$/i;
const SMART_SPK_NEG_RE   = /(?:^|:)(?:SPK_N|NEG)$/i;
const SMART_SPK_POS_RE   = /(?:^|:)(?:SPK_P|POS)$/i;

function classifySmartPinRole(pinId) {
  if (typeof pinId !== 'string') return null;
  const trimmed = pinId.trim();
  if (!trimmed) return null;
  if (SMART_GND_PIN_RE.test(trimmed)) return 'gnd';
  if (SMART_PWR_PIN_RE.test(trimmed)) return 'pwr';
  if (SMART_SPK_NEG_RE.test(trimmed)) return 'spk_neg';
  if (SMART_SPK_POS_RE.test(trimmed)) return 'spk_pos';
  return null;
}

/**
 * Deterministic, electronics-aware auto wire color picker.
 * Assigns standard power/ground/speaker colors automatically and rotates through a
 * vibrant non-red/non-black signal palette (least-used & distinct from the last wire)
 * so manual wiring stays legible.
 *
 * @param {string} fromPinId
 * @param {string} [toPinId='']
 * @param {Array<{ color?: string }|string>} [existingWires=[]]
 * @param {Array<{ hex?: string, color?: string }|string>} [palette=BB_WIRE_COLORS]
 * @returns {string}
 */
export function pickSmartWireColor(fromPinId, toPinId = '', existingWires = [], palette = BB_WIRE_COLORS) {
  const roles = [classifySmartPinRole(fromPinId), classifySmartPinRole(toPinId)];

  if (roles[0] === 'gnd' || roles[1] === 'gnd') return SMART_WIRE_BLACK;
  if (roles[0] === 'pwr' || roles[1] === 'pwr') return SMART_WIRE_RED;
  if (roles[0] === 'spk_neg' || roles[1] === 'spk_neg') return SMART_WIRE_WHITE;
  if (roles[0] === 'spk_pos' || roles[1] === 'spk_pos') return SMART_WIRE_RED;

  let signalPalette = SMART_SIGNAL_WIRE_COLORS;
  if (Array.isArray(palette) && palette.length > 0 && palette !== BB_WIRE_COLORS) {
    const custom = [];
    const seen = new Set();
    for (let i = 0; i < palette.length; i++) {
      const entry = palette[i];
      const raw = typeof entry === 'string' ? entry : (entry?.hex || entry?.color || '');
      if (typeof raw !== 'string' || !raw.trim()) continue;
      const hex = normalizeWireColor(raw);
      const lower = hex.toLowerCase();
      if (lower === SMART_WIRE_RED || lower === SMART_WIRE_BLACK || seen.has(lower)) continue;
      seen.add(lower);
      custom.push(hex);
    }
    if (custom.length > 0) signalPalette = custom;
  }

  const usageCounts = new Map();
  let lastColorLower = null;

  if (Array.isArray(existingWires)) {
    for (let i = 0; i < existingWires.length; i++) {
      const item = existingWires[i];
      const raw = typeof item === 'string' ? item : item?.color;
      if (typeof raw !== 'string' || !raw.trim()) continue;
      const lower = normalizeWireColor(raw).toLowerCase();
      usageCounts.set(lower, (usageCounts.get(lower) || 0) + 1);
      lastColorLower = lower;
    }
  }

  let bestColor = signalPalette[0];
  let bestCount = Infinity;

  for (let i = 0; i < signalPalette.length; i++) {
    const candidate = signalPalette[i];
    const lower = candidate.toLowerCase();
    if (signalPalette.length > 1 && lower === lastColorLower) continue;
    const count = usageCounts.get(lower) || 0;
    if (count < bestCount) {
      bestCount = count;
      bestColor = candidate;
    }
  }

  return bestColor;
}

function makePmodComponent(id, header, balls) {
  const topBalls = balls.slice(0, 4);
  const botBalls = balls.slice(4, 8);
  const rawPins = [
    // Top row (pins 1..6)
    { name: `${header}1`,  pinNumber: 1,  row: 0, col: 0, fpgaBall: topBalls[0], header, bit: 0,    dir: 'io',  rail: null },
    { name: `${header}2`,  pinNumber: 2,  row: 0, col: 1, fpgaBall: topBalls[1], header, bit: 1,    dir: 'io',  rail: null },
    { name: `${header}3`,  pinNumber: 3,  row: 0, col: 2, fpgaBall: topBalls[2], header, bit: 2,    dir: 'io',  rail: null },
    { name: `${header}4`,  pinNumber: 4,  row: 0, col: 3, fpgaBall: topBalls[3], header, bit: 3,    dir: 'io',  rail: null },
    { name: `${header}5`,  pinNumber: 5,  row: 0, col: 4, fpgaBall: 'GND',       header, bit: null, dir: 'pwr', rail: 'BASYS_GND' },
    { name: `${header}6`,  pinNumber: 6,  row: 0, col: 5, fpgaBall: '3V3',       header, bit: null, dir: 'pwr', rail: 'BASYS_3V3' },
    // Bottom row (pins 7..12)
    { name: `${header}7`,  pinNumber: 7,  row: 1, col: 0, fpgaBall: botBalls[0], header, bit: 4,    dir: 'io',  rail: null },
    { name: `${header}8`,  pinNumber: 8,  row: 1, col: 1, fpgaBall: botBalls[1], header, bit: 5,    dir: 'io',  rail: null },
    { name: `${header}9`,  pinNumber: 9,  row: 1, col: 2, fpgaBall: botBalls[2], header, bit: 6,    dir: 'io',  rail: null },
    { name: `${header}10`, pinNumber: 10, row: 1, col: 3, fpgaBall: botBalls[3], header, bit: 7,    dir: 'io',  rail: null },
    { name: `${header}11`, pinNumber: 11, row: 1, col: 4, fpgaBall: 'GND',       header, bit: null, dir: 'pwr', rail: 'BASYS_GND' },
    { name: `${header}12`, pinNumber: 12, row: 1, col: 5, fpgaBall: '3V3',       header, bit: null, dir: 'pwr', rail: 'BASYS_3V3' },
  ];

  const pins = rawPins.map((p) => Object.freeze({
    ...p,
    id: `${id}:${p.name}`,
    label: `${p.name} (${p.fpgaBall})`,
  }));
  const pinMap = {};
  for (const p of pins) pinMap[p.name] = p;

  return Object.freeze({
    id,
    name: `Basys 3 Pmod ${header}`,
    category: 'fpga_header',
    header,
    pins: Object.freeze(pins),
    pinMap: Object.freeze(pinMap),
  });
}

function makeDeviceComponent(id, name, category, rawPins) {
  const pins = rawPins.map((p, idx) => Object.freeze({
    pinNumber: idx + 1,
    rail: null,
    header: null,
    bit: null,
    expects: null,
    ...p,
    id: `${id}:${p.name}`,
    label: p.label || p.name,
  }));
  const pinMap = {};
  for (const p of pins) pinMap[p.name] = p;

  return Object.freeze({
    id,
    name,
    category,
    pins: Object.freeze(pins),
    pinMap: Object.freeze(pinMap),
  });
}

export const BB_COMPONENTS = Object.freeze({
  basys3_ja: makePmodComponent('basys3_ja', 'JA', ['J1', 'L2', 'J2', 'G2', 'H1', 'K2', 'H2', 'G3']),
  basys3_jb: makePmodComponent('basys3_jb', 'JB', ['A14', 'A16', 'B15', 'B16', 'A15', 'A17', 'C15', 'C16']),
  basys3_jc: makePmodComponent('basys3_jc', 'JC', ['K17', 'M18', 'N17', 'P18', 'L17', 'M19', 'P17', 'R18']),

  psu_5v: makeDeviceComponent('psu_5v', '5V Lab Bench PSU', 'power', [
    { name: 'V5',  dir: 'pwr', rail: 'PSU_5V',  voltage: 5.0, label: '+5V Out' },
    { name: 'GND', dir: 'pwr', rail: 'PSU_GND', voltage: 0.0, label: 'PSU GND' },
  ]),

  inmp441: makeDeviceComponent('inmp441', 'INMP441 I2S MEMS Mic', 'audio_in', [
    // Real dual-row footprint: top/left row (SCK, WS, LR) + bottom/right row (VDD, GND, SD)
    { name: 'SCK', dir: 'in',  label: 'SCK (Serial Clock)' },
    { name: 'WS',  dir: 'in',  label: 'WS (Word Select)' },
    { name: 'LR',  dir: 'in',  label: 'L/R (Channel Select)' },
    { name: 'VDD', dir: 'pwr', expects: '3.3V', voltage: 3.3, label: 'VDD (3.3V)' },
    { name: 'GND', dir: 'pwr', expects: 'GND',  label: 'GND' },
    { name: 'SD',  dir: 'out', label: 'SD (Serial Data)' },
  ]),

  max98357a: makeDeviceComponent('max98357a', 'MAX98357A I2S 3W Amp', 'audio_out', [
    // Real 18x19mm board bottom header left-to-right: LRC, BCLK, DIN, GAIN, SD, GND, VIN
    { name: 'LRC',   dir: 'in',  label: 'LRC (Word Select)' },
    { name: 'BCLK',  dir: 'in',  label: 'BCLK (Bit Clock)' },
    { name: 'DIN',   dir: 'in',  label: 'DIN (Serial Data)' },
    { name: 'GAIN',  dir: 'cfg', label: 'GAIN (9dB default)' },
    { name: 'SD',    dir: 'in',  optionalPullUp: true, label: 'SD (Shutdown/Mode)' },
    { name: 'GND',   dir: 'pwr', expects: 'GND', label: 'GND' },
    { name: 'VIN',   dir: 'pwr', expects: '5V',  voltage: 5.0, label: 'VIN (5V)' },
    // Top screw terminals: SPK_N (- left), SPK_P (+ right)
    { name: 'SPK_N', dir: 'out', label: 'SPK- (Loa-)' },
    { name: 'SPK_P', dir: 'out', label: 'SPK+ (Loa+)' },
  ]),

  speaker_8ohm: makeDeviceComponent('speaker_8ohm', '8Ω 3W Loudspeaker', 'actuator', [
    { name: 'POS', dir: 'in', label: 'SPK+ (Red)' },
    { name: 'NEG', dir: 'in', label: 'SPK- (White/Black)' },
  ]),

  lcd1602_i2c: makeDeviceComponent('lcd1602_i2c', 'LCD1602 I2C (PCF8574)', 'display', [
    { name: 'GND', dir: 'pwr', expects: 'GND',  label: 'GND' },
    { name: 'VCC', dir: 'pwr', expects: '3.3V', voltage: 3.3, label: 'VCC (3.3V)' },
    { name: 'SDA', dir: 'in',  label: 'SDA (I2C Data)' },
    { name: 'SCL', dir: 'in',  label: 'SCL (I2C Clock)' },
  ]),
});

// Fast lookup tables derived from BB_COMPONENTS
const PMOD_IO_PIN_BY_ENDPOINT = new Map();
const RAIL_ENDPOINTS = {
  BASYS_GND: [],
  BASYS_3V3: [],
  PSU_5V: [],
  PSU_GND: [],
};

for (const comp of Object.values(BB_COMPONENTS)) {
  for (const pin of comp.pins) {
    if (pin.header && pin.bit !== null) {
      PMOD_IO_PIN_BY_ENDPOINT.set(pin.id, {
        header: pin.header,
        bit: pin.bit,
        pinName: pin.name,
        fpgaBall: pin.fpgaBall,
        endpointId: pin.id,
      });
    }
    if (pin.rail && RAIL_ENDPOINTS[pin.rail]) {
      RAIL_ENDPOINTS[pin.rail].push(pin.id);
    }
  }
}

/* ============================================================================
 * 2. 830-Point Solderless Breadboard Copper Strip Topology
 * ========================================================================== */

const RAIL_RE = /^bb:(top_pos|top_neg|bot_pos|bot_neg)_(\d+)$/;
const TERM_RE = /^bb:c(\d+)_([a-j])$/;
const TOP_ROWS = ['a', 'b', 'c', 'd', 'e'];
const BOT_ROWS = ['f', 'g', 'h', 'i', 'j'];

const STRIP_HOLES_CACHE = new Map();

function buildRailHoles(railName) {
  const holes = [];
  for (let i = 1; i <= 50; i++) {
    holes.push(`bb:${railName}_${i}`);
  }
  return holes;
}

for (const railName of ['top_pos', 'top_neg', 'bot_pos', 'bot_neg']) {
  STRIP_HOLES_CACHE.set(`strip:${railName}`, buildRailHoles(railName));
}
for (let col = 1; col <= 63; col++) {
  STRIP_HOLES_CACHE.set(`strip:c${col}_top`, TOP_ROWS.map((r) => `bb:c${col}_${r}`));
  STRIP_HOLES_CACHE.set(`strip:c${col}_bot`, BOT_ROWS.map((r) => `bb:c${col}_${r}`));
}

/**
 * Maps a breadboard hole ID to its internal copper strip ID.
 * Examples:
 *  - 'bb:c14_a'      -> 'strip:c14_top'
 *  - 'bb:c14_h'      -> 'strip:c14_bot'
 *  - 'bb:top_neg_12' -> 'strip:top_neg'
 *  - 'basys3_ja:JA1' -> null
 *
 * @param {string} holeId
 * @returns {string|null}
 */
export function getBreadboardStripId(holeId) {
  if (typeof holeId !== 'string' || !holeId.startsWith('bb:')) return null;

  const railMatch = RAIL_RE.exec(holeId);
  if (railMatch) {
    const idx = Number(railMatch[2]);
    if (idx >= 1 && idx <= 50) {
      return `strip:${railMatch[1]}`;
    }
    return null;
  }

  const termMatch = TERM_RE.exec(holeId);
  if (termMatch) {
    const col = Number(termMatch[1]);
    if (col >= 1 && col <= 63) {
      const row = termMatch[2];
      const half = row <= 'e' ? 'top' : 'bot';
      return `strip:c${col}_${half}`;
    }
    return null;
  }

  return null;
}

/**
 * Returns an array of all breadboard hole IDs sharing the same internal copper strip
 * (5 holes for terminal strips, 50 holes for power rails).
 * Returns [] if holeId is not a valid breadboard hole.
 *
 * @param {string} holeId
 * @returns {string[]}
 */
export function getBreadboardStripHoles(holeId) {
  const stripId = getBreadboardStripId(holeId);
  if (!stripId) return [];
  const cached = STRIP_HOLES_CACHE.get(stripId);
  return cached ? cached.slice() : [];
}

/* ============================================================================
 * 2b. Snap-to-Breadboard Physical Mounting System
 * ========================================================================== */

const VALID_BB_ROWS = new Set([...TOP_ROWS, ...BOT_ROWS]);
const MAX98357A_HEADER_PINS = Object.freeze(['LRC', 'BCLK', 'DIN', 'GAIN', 'SD', 'GND', 'VIN']);
const INMP441_TOP_PINS = Object.freeze(['SCK', 'WS', 'LR']);
const INMP441_BOT_PINS = Object.freeze(['VDD', 'GND', 'SD']);

export const MOUNTABLE_COMPONENTS = Object.freeze({
  max98357a: Object.freeze({
    id: 'max98357a',
    spanCols: 7,
    minCol: 1,
    maxCol: 57,
    rows: Object.freeze([...TOP_ROWS, ...BOT_ROWS]),
    defaultMount: Object.freeze({ col: 36, row: 'f' }),
    headerPins: MAX98357A_HEADER_PINS,
    straddlesRavine: false,
  }),
  inmp441: Object.freeze({
    id: 'inmp441',
    spanCols: 3,
    minCol: 1,
    maxCol: 61,
    rows: Object.freeze(['e']),
    defaultMount: Object.freeze({ col: 14, row: 'e' }),
    topRow: 'e',
    bottomRow: 'f',
    topRowPins: INMP441_TOP_PINS,
    bottomRowPins: INMP441_BOT_PINS,
    straddlesRavine: true,
  }),
});

/**
 * Computes the breadboard hole mapping for a physically mounted breakout board.
 *
 * - `max98357a` (`col`: 1..57, `row`: 'a'..'j'): maps the 7 bottom header pins
 *   left-to-right onto `bb:c{col..col+6}_{row}` (screw terminals `SPK_N`/`SPK_P` stay unmounted).
 * - `inmp441` (`col`: 1..61, straddles center ravine rows `e` and `f`): maps
 *   top row (`SCK`, `WS`, `LR`) onto `bb:c{col..col+2}_e` and
 *   bottom row (`VDD`, `GND`, `SD`) onto `bb:c{col..col+2}_f`.
 *
 * Returns `{}` if `mountSpec` is null/undefined, component is unmountable, or out of bounds.
 *
 * @param {string} componentId
 * @param {{ col: number, row?: string }|null|undefined} mountSpec
 * @returns {Record<string, string>}
 */
export function computeMountedPinHoles(componentId, mountSpec) {
  if (!mountSpec || typeof mountSpec !== 'object') return {};
  const col = Number(mountSpec.col);
  if (!Number.isInteger(col)) return {};

  if (componentId === 'max98357a') {
    if (col < 1 || col > 57) return {};
    if (typeof mountSpec.row !== 'string') return {};
    const row = mountSpec.row.trim().toLowerCase();
    if (!VALID_BB_ROWS.has(row)) return {};
    const map = {};
    for (let i = 0; i < MAX98357A_HEADER_PINS.length; i++) {
      map[`max98357a:${MAX98357A_HEADER_PINS[i]}`] = `bb:c${col + i}_${row}`;
    }
    return map;
  }

  if (componentId === 'inmp441') {
    if (col < 1 || col > 61) return {};
    if (mountSpec.row !== undefined && mountSpec.row !== null) {
      if (typeof mountSpec.row !== 'string') return {};
      const row = mountSpec.row.trim().toLowerCase();
      if (!VALID_BB_ROWS.has(row)) return {};
    }
    // Always straddle center ravine (e = top row, f = bottom row) so the two rows never short
    const map = {};
    for (let i = 0; i < INMP441_TOP_PINS.length; i++) {
      map[`inmp441:${INMP441_TOP_PINS[i]}`] = `bb:c${col + i}_e`;
    }
    for (let i = 0; i < INMP441_BOT_PINS.length; i++) {
      map[`inmp441:${INMP441_BOT_PINS[i]}`] = `bb:c${col + i}_f`;
    }
    return map;
  }

  return {};
}

/* ============================================================================
 * 2c. Pure 90-Degree Orthogonal (Manhattan) Wire Router
 * ========================================================================== */

function simplifyOrthogonalPoints(rawPts) {
  const dedup = [];
  for (let i = 0; i < rawPts.length; i++) {
    const pt = rawPts[i];
    const prev = dedup[dedup.length - 1];
    if (!prev || prev.x !== pt.x || prev.y !== pt.y) {
      dedup.push({ x: pt.x, y: pt.y });
    }
  }
  if (dedup.length <= 2) return dedup;

  const out = [dedup[0]];
  for (let i = 1; i < dedup.length; i++) {
    const curr = dedup[i];
    while (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      if ((a.x === b.x && b.x === curr.x) || (a.y === b.y && b.y === curr.y)) {
        out.pop();
      } else {
        break;
      }
    }
    const last = out[out.length - 1];
    if (!last || last.x !== curr.x || last.y !== curr.y) {
      out.push(curr);
    }
  }
  return out;
}

/**
 * Pure 90-degree orthogonal (Manhattan) wire router.
 * Every consecutive segment in the returned polyline is strictly horizontal (`a.y === b.y`)
 * or strictly vertical (`a.x === b.x`).
 *
 * @param {{ x: number, y: number }} p0
 * @param {Array<{ x: number, y: number }>} [waypoints]
 * @param {{ x: number, y: number }} p1
 * @param {number} [laneIndex=0]
 * @returns {Array<{ x: number, y: number }>}
 */
export function buildOrthogonalWirePoints(p0, waypoints, p1, laneIndex = 0) {
  if (!p0 || !p1) return [];
  const start = { x: Number(p0.x) || 0, y: Number(p0.y) || 0 };
  const end = { x: Number(p1.x) || 0, y: Number(p1.y) || 0 };

  const validWaypoints = Array.isArray(waypoints)
    ? waypoints
        .filter((w) => w && Number.isFinite(Number(w.x)) && Number.isFinite(Number(w.y)))
        .map((w) => ({ x: Number(w.x), y: Number(w.y) }))
    : [];

  if (validWaypoints.length === 0) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (dx === 0 && dy === 0) {
      return [start, end];
    }
    if (dx === 0 || dy === 0) {
      return [start, end];
    }

    const idx = Math.trunc(Number(laneIndex) || 0);
    const laneSlot = ((idx % 9) + 9) % 9;
    const rawOffset = (laneSlot - 4) * 7;

    if (Math.abs(dy) >= Math.abs(dx)) {
      // Predominantly vertical: 2-bend Z-route with horizontal trunk at midY
      const halfSpan = Math.abs(dy) / 2;
      if (halfSpan <= 6) {
        return simplifyOrthogonalPoints([start, { x: end.x, y: start.y }, end]);
      }
      const maxShift = halfSpan - 4;
      const clampedOffset = Math.max(-maxShift, Math.min(maxShift, rawOffset));
      const midY = (start.y + end.y) / 2 + clampedOffset;
      return simplifyOrthogonalPoints([
        start,
        { x: start.x, y: midY },
        { x: end.x, y: midY },
        end,
      ]);
    }

    // Predominantly horizontal: 2-bend Z-route with vertical trunk at midX
    const halfSpan = Math.abs(dx) / 2;
    if (halfSpan <= 6) {
      return simplifyOrthogonalPoints([start, { x: end.x, y: start.y }, end]);
    }
    const maxShift = halfSpan - 4;
    const clampedOffset = Math.max(-maxShift, Math.min(maxShift, rawOffset));
    const midX = (start.x + end.x) / 2 + clampedOffset;
    return simplifyOrthogonalPoints([
      start,
      { x: midX, y: start.y },
      { x: midX, y: end.y },
      end,
    ]);
  }

  // With user waypoints: connect consecutive anchor pairs via orthogonal L-bends
  const anchors = [start, ...validWaypoints, end];
  const raw = [anchors[0]];
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (a.x !== b.x && a.y !== b.y) {
      raw.push({ x: b.x, y: a.y });
    }
    raw.push(b);
  }
  const simplified = simplifyOrthogonalPoints(raw);
  return simplified.length >= 2 ? simplified : [start, end];
}

/* ============================================================================
 * 2d. Pro EDA Multi-Wire Anti-Overlap Orthogonal Router & Crossing Detector
 * ========================================================================== */

function extractOrthogonalSegments(points) {
  const segments = [];
  if (!Array.isArray(points) || points.length < 2) return segments;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx === 0 && dy === 0) continue;
    const orientation = dy === 0 ? 'h' : 'v';
    segments.push({
      index: segments.length,
      orientation,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      length: Math.abs(dx) + Math.abs(dy),
    });
  }
  return segments;
}

function snapTrack(coord, step) {
  return Math.round(coord / step) * step;
}

function isTrackFree(map, coord, lo, hi, wireId, endMargin = 3, coordTol = 3.5) {
  const minVal = lo < hi ? lo : hi;
  const maxVal = lo < hi ? hi : lo;
  if (maxVal - minVal < 1e-6) return true;
  for (const [trackCoord, intervals] of map.entries()) {
    if (Math.abs(trackCoord - coord) > coordTol) continue;
    for (let i = 0; i < intervals.length; i++) {
      const iv = intervals[i];
      if (iv.wireId === wireId) continue;
      if (minVal <= iv.max + endMargin && maxVal >= iv.min - endMargin) {
        return false;
      }
    }
  }
  return true;
}

function recordTrack(map, coord, lo, hi, wireId, netId) {
  const minVal = lo < hi ? lo : hi;
  const maxVal = lo < hi ? hi : lo;
  if (maxVal - minVal < 1e-6) return;
  let list = map.get(coord);
  if (!list) {
    list = [];
    map.set(coord, list);
  }
  list.push({ min: minVal, max: maxVal, wireId, netId });
}

function isPinKeepoutFree(pinList, isHoriz, coord, lo, hi, wireId, endMargin, coordTol, ownP0, ownP1) {
  if (!pinList || pinList.length === 0) return true;
  const minVal = lo < hi ? lo : hi;
  const maxVal = lo < hi ? hi : lo;
  if (maxVal - minVal < 1e-6) return true;
  for (let i = 0; i < pinList.length; i++) {
    const pin = pinList[i];
    if (pin.wireId === wireId) continue;
    if (
      (ownP0 && pin.x === ownP0.x && pin.y === ownP0.y) ||
      (ownP1 && pin.x === ownP1.x && pin.y === ownP1.y)
    ) {
      continue;
    }
    const perpCoord = isHoriz ? pin.y : pin.x;
    if (Math.abs(perpCoord - coord) > coordTol) continue;
    const alongCoord = isHoriz ? pin.x : pin.y;
    if (alongCoord >= minVal - endMargin && alongCoord <= maxVal + endMargin) {
      return false;
    }
  }
  return true;
}

function isPolylineFree(points, occupiedH, occupiedV, wireId, endMargin, coordTol, pinList = null, ownP0 = null, ownP1 = null) {
  if (!Array.isArray(points) || points.length < 2) return false;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a.x !== b.x && a.y !== b.y) return false;
    if (a.x === b.x && a.y === b.y) continue;
    if (a.y === b.y) {
      if (!isTrackFree(occupiedH, a.y, a.x, b.x, wireId, endMargin, coordTol)) return false;
      if (pinList && !isPinKeepoutFree(pinList, true, a.y, a.x, b.x, wireId, endMargin, coordTol, ownP0, ownP1)) return false;
    } else {
      if (!isTrackFree(occupiedV, a.x, a.y, b.y, wireId, endMargin, coordTol)) return false;
      if (pinList && !isPinKeepoutFree(pinList, false, a.x, a.y, b.y, wireId, endMargin, coordTol, ownP0, ownP1)) return false;
    }
  }
  return true;
}

function registerPolyline(points, occupiedH, occupiedV, wireId, netId) {
  if (!Array.isArray(points) || points.length < 2) return;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a.x === b.x && a.y === b.y) continue;
    if (a.y === b.y) {
      recordTrack(occupiedH, a.y, a.x, b.x, wireId, netId);
    } else if (a.x === b.x) {
      recordTrack(occupiedV, a.x, a.y, b.y, wireId, netId);
    }
  }
}

function generateTrackCandidates(preferredCoord, step, maxSteps = 40, minSafe = null) {
  const base = snapTrack(preferredCoord, step);
  const inBounds = [];
  const outBounds = [];
  const push = (val) => {
    if (minSafe !== null && val < minSafe) {
      outBounds.push(val);
    } else {
      inBounds.push(val);
    }
  };
  push(base);
  for (let k = 1; k <= maxSteps; k++) {
    push(base + k * step);
    push(base - k * step);
  }
  return outBounds.length > 0 ? inBounds.concat(outBounds) : inBounds;
}

function allocateFreeTrack(map, preferredCoord, lo, hi, step, wireId, netId, opts = {}) {
  const {
    maxSteps = 40,
    endMargin = 3,
    coordTol = 3.5,
    minSafe = null,
    commit = true,
    validate = null,
  } = opts;
  const candidates = generateTrackCandidates(preferredCoord, step, maxSteps, minSafe);
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!isTrackFree(map, c, lo, hi, wireId, endMargin, coordTol)) continue;
    if (validate && !validate(c)) continue;
    if (commit) recordTrack(map, c, lo, hi, wireId, netId);
    return c;
  }
  return null;
}

function resolvePreferredCorridorY(y0, y1, corridorBands) {
  const loY = Math.min(y0, y1);
  const hiY = Math.max(y0, y1);
  if (Array.isArray(corridorBands)) {
    for (let i = 0; i < corridorBands.length; i++) {
      const band = corridorBands[i];
      if (!band || typeof band !== 'object') continue;
      const bMin = Number(band.minY ?? band.min);
      const bMax = Number(band.maxY ?? band.max);
      if (Number.isFinite(bMin) && Number.isFinite(bMax) && loY < bMin && hiY > bMax) {
        const pref = Number(band.preferredY ?? band.preferred);
        return Number.isFinite(pref) ? pref : (bMin + bMax) / 2;
      }
    }
  }
  // Open corridor between Basys 3 PCB bottom (~316) and Breadboard top (~396)
  if (loY < 320 && hiY > 390) {
    return 352;
  }
  return (y0 + y1) / 2;
}

/**
 * Pro EDA Multi-Wire Anti-Overlap Orthogonal Router.
 * Routes all wires in a circuit simultaneously while maintaining horizontal & vertical
 * interval occupancy tables so no two distinct wires overlap collinearly along shared
 * corridors, pin drops, or entry stubs.
 *
 * @param {Array<{ id: string, from?: string, to?: string, p0: {x:number,y:number}, p1: {x:number,y:number}, waypoints?: Array<{x:number,y:number}>, color?: string, netId?: string }>} wireSpecs
 * @param {{ trackStep?: number, stubLen?: number, corridorBands?: Array<object>|null }} [options]
 * @returns {Array<{ id: string, netId: string, color: string, points: Array<{x:number,y:number}>, segments: Array<{ index: number, orientation: 'h'|'v', x1: number, y1: number, x2: number, y2: number, length: number }> }>}
 */
export function routeAllWiresOrthogonal(wireSpecs, options = {}) {
  if (!Array.isArray(wireSpecs) || wireSpecs.length === 0) return [];

  const trackStep = Math.max(2, Number(options.trackStep) || 8);
  const stubLen = Math.max(trackStep, Number(options.stubLen) || 10);
  const corridorBands = options.corridorBands || null;
  const endMargin = 3;
  const coordTol = Math.min(3.5, Math.max(0.5, trackStep * 0.45));

  const occupiedH = new Map();
  const occupiedV = new Map();
  const routedPointsByIdx = new Array(wireSpecs.length);

  const normalized = wireSpecs.map((spec, idx) => {
    const p0 = { x: Number(spec?.p0?.x) || 0, y: Number(spec?.p0?.y) || 0 };
    const p1 = { x: Number(spec?.p1?.x) || 0, y: Number(spec?.p1?.y) || 0 };
    const waypoints = Array.isArray(spec?.waypoints)
      ? spec.waypoints
          .filter((w) => w && Number.isFinite(Number(w.x)) && Number.isFinite(Number(w.y)))
          .map((w) => ({ x: Number(w.x), y: Number(w.y) }))
      : [];
    return {
      idx,
      id: spec?.id || `w_${idx}`,
      netId: typeof spec?.netId === 'string' ? spec.netId : '',
      color: spec?.color || '#3b82f6',
      p0,
      p1,
      waypoints,
    };
  });

  // Collect all wire pin endpoints as keepout obstacles so early wires do not route
  // over/grazing unrouted neighbor pins (e.g. stacked dual-row Pmod JA1..6 vs JA7..12).
  const pinKeepouts = [];
  for (let i = 0; i < normalized.length; i++) {
    const w = normalized[i];
    pinKeepouts.push({ wireId: w.id, x: w.p0.x, y: w.p0.y });
    pinKeepouts.push({ wireId: w.id, x: w.p1.x, y: w.p1.y });
  }

  // Pass 1 — Case A: Respect explicit user waypoints first & register their segments
  for (let i = 0; i < normalized.length; i++) {
    const w = normalized[i];
    if (w.waypoints.length === 0) continue;
    const pts = buildOrthogonalWirePoints(w.p0, w.waypoints, w.p1, 0);
    routedPointsByIdx[i] = pts;
    registerPolyline(pts, occupiedH, occupiedV, w.id, w.netId);
  }

  // Pass 2 — Case B: Auto-route remaining wires with strict zero-overlap guarantee
  for (let i = 0; i < normalized.length; i++) {
    const w = normalized[i];
    if (w.waypoints.length > 0) continue;

    const { p0, p1, id: wireId, netId } = w;
    const x0 = p0.x;
    const y0 = p0.y;
    const x1 = p1.x;
    const y1 = p1.y;
    const absDx = Math.abs(x1 - x0);
    const absDy = Math.abs(y1 - y0);

    if (absDx === 0 && absDy === 0) {
      routedPointsByIdx[i] = [p0, p1];
      continue;
    }

    const minSafeX = Math.min(6, x0, x1);
    const minSafeY = Math.min(6, y0, y1);

    const isSegClear = (isHoriz, coord, lo, hi, tol, margin, usePins) => {
      const occ = isHoriz ? occupiedH : occupiedV;
      if (!isTrackFree(occ, coord, lo, hi, wireId, margin, tol)) return false;
      if (usePins && !isPinKeepoutFree(pinKeepouts, isHoriz, coord, lo, hi, wireId, margin, tol, p0, p1)) {
        return false;
      }
      return true;
    };

    const tryCandidate = (rawPts, tol = coordTol, margin = endMargin, usePins = true) => {
      const pts = simplifyOrthogonalPoints(rawPts);
      if (pts.length < 2) return null;
      return isPolylineFree(
        pts,
        occupiedH,
        occupiedV,
        wireId,
        margin,
        tol,
        usePins ? pinKeepouts : null,
        p0,
        p1
      ) ? pts : null;
    };

    const buildHorizontalTrunkRoute = (tol = coordTol, margin = endMargin, usePins = true) => {
      const preferredY = resolvePreferredCorridorY(y0, y1, corridorBands);
      const trunkCandidates = generateTrackCandidates(preferredY, trackStep, 45, minSafeY);

      for (let t = 0; t < trunkCandidates.length; t++) {
        const trunkY = trunkCandidates[t];
        if (!isSegClear(true, trunkY, x0, x1, tol, margin, usePins)) continue;

        // Clean 2-bend Z-route (no escape stubs needed)
        const directZ = tryCandidate([
          p0,
          { x: x0, y: trunkY },
          { x: x1, y: trunkY },
          p1,
        ], tol, margin, usePins);
        if (directZ) return directZ;

        // Escape stubs on start and/or end vertical drops when stacked pins share X
        let exitX = isSegClear(false, x0, y0, trunkY, tol, margin, usePins) ? x0 : null;
        if (exitX === null) {
          exitX = allocateFreeTrack(occupiedV, x0, y0, trunkY, trackStep, wireId, netId, {
            maxSteps: 30,
            endMargin: margin,
            coordTol: tol,
            minSafe: minSafeX,
            commit: false,
            validate: (cx) => (
              isSegClear(true, y0, x0, cx, tol, margin, usePins) &&
              (!usePins || isPinKeepoutFree(pinKeepouts, false, cx, y0, trunkY, wireId, margin, tol, p0, p1))
            ),
          });
        }

        let entryX = isSegClear(false, x1, trunkY, y1, tol, margin, usePins) ? x1 : null;
        if (entryX === null) {
          entryX = allocateFreeTrack(occupiedV, x1, trunkY, y1, trackStep, wireId, netId, {
            maxSteps: 30,
            endMargin: margin,
            coordTol: tol,
            minSafe: minSafeX,
            commit: false,
            validate: (cx) => (
              isSegClear(true, y1, cx, x1, tol, margin, usePins) &&
              (!usePins || isPinKeepoutFree(pinKeepouts, false, cx, trunkY, y1, wireId, margin, tol, p0, p1))
            ),
          });
        }

        if (exitX !== null && entryX !== null) {
          const fanned = tryCandidate([
            p0,
            { x: exitX, y: y0 },
            { x: exitX, y: trunkY },
            { x: entryX, y: trunkY },
            { x: entryX, y: y1 },
            p1,
          ], tol, margin, usePins);
          if (fanned) return fanned;
        }
      }
      return null;
    };

    const buildVerticalTrunkRoute = (tol = coordTol, margin = endMargin, usePins = true) => {
      const preferredX = (x0 + x1) / 2;
      const trunkCandidates = generateTrackCandidates(preferredX, trackStep, 45, minSafeX);

      for (let t = 0; t < trunkCandidates.length; t++) {
        const trunkX = trunkCandidates[t];
        if (!isSegClear(false, trunkX, y0, y1, tol, margin, usePins)) continue;

        // Clean 2-bend Z-route (no escape stubs needed)
        const directZ = tryCandidate([
          p0,
          { x: trunkX, y: y0 },
          { x: trunkX, y: y1 },
          p1,
        ], tol, margin, usePins);
        if (directZ) return directZ;

        // Vertical escape stubs on start and/or end horizontal legs when pins share Y
        let exitY = isSegClear(true, y0, x0, trunkX, tol, margin, usePins) ? y0 : null;
        if (exitY === null) {
          exitY = allocateFreeTrack(occupiedH, y0, x0, trunkX, trackStep, wireId, netId, {
            maxSteps: 30,
            endMargin: margin,
            coordTol: tol,
            minSafe: minSafeY,
            commit: false,
            validate: (cy) => (
              isSegClear(false, x0, y0, cy, tol, margin, usePins) &&
              (!usePins || isPinKeepoutFree(pinKeepouts, true, cy, x0, trunkX, wireId, margin, tol, p0, p1))
            ),
          });
        }

        let entryY = isSegClear(true, y1, trunkX, x1, tol, margin, usePins) ? y1 : null;
        if (entryY === null) {
          entryY = allocateFreeTrack(occupiedH, y1, trunkX, x1, trackStep, wireId, netId, {
            maxSteps: 30,
            endMargin: margin,
            coordTol: tol,
            minSafe: minSafeY,
            commit: false,
            validate: (cy) => (
              isSegClear(false, x1, cy, y1, tol, margin, usePins) &&
              (!usePins || isPinKeepoutFree(pinKeepouts, true, cy, trunkX, x1, wireId, margin, tol, p0, p1))
            ),
          });
        }

        if (exitY !== null && entryY !== null) {
          const fanned = tryCandidate([
            p0,
            { x: x0, y: exitY },
            { x: trunkX, y: exitY },
            { x: trunkX, y: entryY },
            { x: x1, y: entryY },
            p1,
          ], tol, margin, usePins);
          if (fanned) return fanned;
        }
      }
      return null;
    };

    const buildDetour7SegRoute = (tol = coordTol, margin = endMargin, usePins = true) => {
      const preferredY = resolvePreferredCorridorY(y0, y1, corridorBands);
      const stubY0Candidates = generateTrackCandidates(y0 + stubLen, trackStep, 12, minSafeY);
      const stubY1Candidates = generateTrackCandidates(y1 - stubLen, trackStep, 12, minSafeY);
      const trunkYCandidates = generateTrackCandidates(preferredY, trackStep, 45, minSafeY);

      for (let t = 0; t < trunkYCandidates.length; t++) {
        const trunkY = trunkYCandidates[t];
        for (let a = 0; a < stubY0Candidates.length; a++) {
          const sy0 = stubY0Candidates[a];
          if (!isSegClear(false, x0, y0, sy0, tol, margin, usePins)) continue;
          const exitX = allocateFreeTrack(occupiedV, x0, sy0, trunkY, trackStep, wireId, netId, {
            maxSteps: 30,
            endMargin: margin,
            coordTol: tol,
            minSafe: minSafeX,
            commit: false,
            validate: (cx) => (
              isSegClear(true, sy0, x0, cx, tol, margin, usePins) &&
              (!usePins || isPinKeepoutFree(pinKeepouts, false, cx, sy0, trunkY, wireId, margin, tol, p0, p1))
            ),
          });
          if (exitX === null) continue;
          for (let b = 0; b < stubY1Candidates.length; b++) {
            const sy1 = stubY1Candidates[b];
            if (!isSegClear(false, x1, sy1, y1, tol, margin, usePins)) continue;
            const entryX = allocateFreeTrack(occupiedV, x1, trunkY, sy1, trackStep, wireId, netId, {
              maxSteps: 30,
              endMargin: margin,
              coordTol: tol,
              minSafe: minSafeX,
              commit: false,
              validate: (cx) => (
                isSegClear(true, sy1, cx, x1, tol, margin, usePins) &&
                (!usePins || isPinKeepoutFree(pinKeepouts, false, cx, trunkY, sy1, wireId, margin, tol, p0, p1))
              ),
            });
            if (entryX === null) continue;
            const pts = tryCandidate([
              p0,
              { x: x0, y: sy0 },
              { x: exitX, y: sy0 },
              { x: exitX, y: trunkY },
              { x: entryX, y: trunkY },
              { x: entryX, y: sy1 },
              { x: x1, y: sy1 },
              p1,
            ], tol, margin, usePins);
            if (pts) return pts;
          }
        }
      }
      return null;
    };

    let chosen = null;

    // 1. Direct straight line if axis-aligned and completely unobstructed
    if (absDx === 0 || absDy === 0) {
      chosen = tryCandidate([p0, p1]);
    }

    // 2. Choose primary orientation (horizontal corridor trunk vs vertical bus trunk)
    if (!chosen) {
      const spansCorridor = Math.min(y0, y1) < 320 && Math.max(y0, y1) > 390;
      const preferHorizontalTrunk = spansCorridor
        ? true
        : (absDy >= 22 && absDx < absDy * 2.5)
          ? true
          : (absDy < 22 && absDx >= 22)
            ? false
            : (absDx >= absDy * 2.5 ? false : absDy >= absDx);

      if (preferHorizontalTrunk) {
        chosen = buildHorizontalTrunkRoute() || buildVerticalTrunkRoute();
      } else {
        chosen = buildVerticalTrunkRoute() || buildHorizontalTrunkRoute();
      }
    }

    // 3. 7-segment detour fallback for ultra-dense congestion
    if (!chosen) {
      chosen = buildDetour7SegRoute();
    }

    // 4. Tight-tolerance zero-overlap pass (guarantees zero collinear overlap even if grid is cramped)
    if (!chosen) {
      chosen = buildHorizontalTrunkRoute(coordTol, 0, false)
        || buildVerticalTrunkRoute(coordTol, 0, false)
        || buildHorizontalTrunkRoute(0.5, 0, false)
        || buildVerticalTrunkRoute(0.5, 0, false)
        || buildDetour7SegRoute(0.5, 0, false);
    }

    // 5. Absolute fallback
    if (!chosen) {
      chosen = buildOrthogonalWirePoints(p0, [], p1, i);
    }

    routedPointsByIdx[i] = chosen;
    registerPolyline(chosen, occupiedH, occupiedV, wireId, netId);
  }

  return normalized.map((w, idx) => {
    const points = routedPointsByIdx[idx] || [w.p0, w.p1];
    return {
      id: w.id,
      netId: w.netId,
      color: w.color,
      points,
      segments: extractOrthogonalSegments(points),
    };
  });
}

/**
 * Perpendicular Wire Crossing & Same-Net Junction Detector.
 * Inspects routed orthogonal wires in z-order (later wires visually above earlier wires):
 *  - Same non-empty `netId` crossing -> emits a solder junction dot (`junctions`).
 *  - Different (or empty) `netId` crossing -> emits a wire jump-arc bridge on the upper wire (`jumpsByWireId`).
 *
 * @param {Array<{ id: string, netId?: string, color?: string, points?: Array<{x:number,y:number}>, segments?: Array<object> }>} routedWires
 * @param {{ cornerMargin?: number }} [options]
 * @returns {{ jumpsByWireId: Record<string, Array<{ wireId: string, segIndex: number, orientation: 'h'|'v', x: number, y: number, crossedWireId: string }>>, junctions: Array<{ x: number, y: number, netId: string, color: string, wireIds: string[] }> }}
 */
export function computeWireCrossings(routedWires, options = {}) {
  const cornerMargin = Number.isFinite(Number(options.cornerMargin))
    ? Math.max(0, Number(options.cornerMargin))
    : 7;

  const jumpsByWireId = {};
  const junctionByKey = new Map();
  const jumpDedupe = new Set();

  if (!Array.isArray(routedWires) || routedWires.length < 2) {
    return { jumpsByWireId, junctions: [] };
  }

  const wireSegs = routedWires.map((w) => (
    Array.isArray(w?.segments) ? w.segments : extractOrthogonalSegments(w?.points)
  ));

  for (let i = 0; i < routedWires.length; i++) {
    const wireI = routedWires[i];
    const segsI = wireSegs[i];
    if (!wireI || !segsI.length) continue;

    for (let j = i + 1; j < routedWires.length; j++) {
      const wireJ = routedWires[j];
      const segsJ = wireSegs[j];
      if (!wireJ || !segsJ.length) continue;

      const sameNet = Boolean(wireI.netId && wireJ.netId && wireI.netId === wireJ.netId);

      for (let a = 0; a < segsI.length; a++) {
        const sI = segsI[a];
        for (let b = 0; b < segsJ.length; b++) {
          const sJ = segsJ[b];
          if (sI.orientation === sJ.orientation) continue;

          const hSeg = sI.orientation === 'h' ? sI : sJ;
          const vSeg = sI.orientation === 'v' ? sI : sJ;

          const hY = hSeg.y1;
          const hMinX = Math.min(hSeg.x1, hSeg.x2);
          const hMaxX = Math.max(hSeg.x1, hSeg.x2);

          const vX = vSeg.x1;
          const vMinY = Math.min(vSeg.y1, vSeg.y2);
          const vMaxY = Math.max(vSeg.y1, vSeg.y2);

          if (
            vX > hMinX + cornerMargin &&
            vX < hMaxX - cornerMargin &&
            hY > vMinY + cornerMargin &&
            hY < vMaxY - cornerMargin
          ) {
            if (sameNet) {
              const jKey = `${Math.round(vX)},${Math.round(hY)}:${wireJ.netId}`;
              const existing = junctionByKey.get(jKey);
              if (existing) {
                if (!existing.wireIds.includes(wireI.id)) existing.wireIds.push(wireI.id);
                if (!existing.wireIds.includes(wireJ.id)) existing.wireIds.push(wireJ.id);
              } else {
                junctionByKey.set(jKey, {
                  x: vX,
                  y: hY,
                  netId: wireJ.netId,
                  color: wireJ.color || wireI.color || '#3b82f6',
                  wireIds: [wireI.id, wireJ.id],
                });
              }
            } else {
              const segIndex = sJ.index !== undefined ? sJ.index : b;
              const dKey = `${wireJ.id}:${segIndex}:${Math.round(vX)},${Math.round(hY)}`;
              if (!jumpDedupe.has(dKey)) {
                jumpDedupe.add(dKey);
                if (!jumpsByWireId[wireJ.id]) jumpsByWireId[wireJ.id] = [];
                jumpsByWireId[wireJ.id].push({
                  wireId: wireJ.id,
                  segIndex,
                  orientation: sJ.orientation,
                  x: vX,
                  y: hY,
                  crossedWireId: wireI.id,
                });
              }
            }
          }
        }
      }
    }
  }

  // Sort each wire's jumps strictly along segment traversal direction
  for (let i = 0; i < routedWires.length; i++) {
    const wire = routedWires[i];
    if (!wire) continue;
    const jumps = jumpsByWireId[wire.id];
    if (!jumps || jumps.length <= 1) continue;
    const segs = wireSegs[i];
    jumps.sort((a, b) => {
      if (a.segIndex !== b.segIndex) return a.segIndex - b.segIndex;
      const seg = segs[a.segIndex];
      if (!seg) return 0;
      if (seg.orientation === 'h') {
        return seg.x2 >= seg.x1 ? (a.x - b.x) : (b.x - a.x);
      }
      return seg.y2 >= seg.y1 ? (a.y - b.y) : (b.y - a.y);
    });
  }

  return {
    jumpsByWireId,
    junctions: Array.from(junctionByKey.values()),
  };
}

/* ============================================================================
 * 3. Built-in Wiring Presets
 * ========================================================================== */

const AUDIO_DUPLEX_MOUNTS = Object.freeze({
  inmp441: Object.freeze({ col: 14, row: 'e' }),
  max98357a: Object.freeze({ col: 36, row: 'f' }),
});

const AUDIO_DUPLEX_JA_WIRES = [
  // INMP441 mounted on c14..16 (row e = SCK, WS, LR; row f = VDD, GND, SD)
  { id: 'w_mic_sck',       from: 'basys3_ja:JA1',    to: 'bb:c14_b',         color: '#eab308' },
  { id: 'w_mic_ws',        from: 'basys3_ja:JA2',    to: 'bb:c15_b',         color: '#f97316' },
  { id: 'w_mic_sd',        from: 'basys3_ja:JA3',    to: 'bb:c16_i',         color: '#22c55e' },
  { id: 'w_mic_lr',        from: 'basys3_ja:JA4',    to: 'bb:c16_b',         color: '#3b82f6' },
  { id: 'w_mic_gnd',       from: 'basys3_ja:JA5',    to: 'bb:c15_i',         color: '#1f2937' },
  { id: 'w_mic_vdd',       from: 'basys3_ja:JA6',    to: 'bb:c14_i',         color: '#ef4444' },

  // MAX98357A mounted on c36..42 row f (LRC=36, BCLK=37, DIN=38, GAIN=39, SD=40, GND=41, VIN=42)
  { id: 'w_amp_bclk',      from: 'basys3_ja:JA7',    to: 'bb:c37_h',         color: '#eab308' },
  { id: 'w_amp_lrc',       from: 'basys3_ja:JA8',    to: 'bb:c36_h',         color: '#f97316' },
  { id: 'w_amp_din',       from: 'basys3_ja:JA9',    to: 'bb:c38_h',         color: '#a855f7' },
  { id: 'w_amp_sd',        from: 'basys3_ja:JA10',   to: 'bb:c40_h',         color: '#3b82f6' },

  // Common GND & Dedicated 5V Rail (bottom rails) — removing w_ja_common_gnd breaks Common GND
  { id: 'w_ja_common_gnd', from: 'basys3_ja:JA11',   to: 'bb:bot_neg_5',     color: '#1f2937' },
  { id: 'w_psu_v5',        from: 'psu_5v:V5',        to: 'bb:bot_pos_46',    color: '#ef4444' },
  { id: 'w_psu_gnd',       from: 'psu_5v:GND',       to: 'bb:bot_neg_46',    color: '#1f2937' },
  { id: 'w_amp_vin',       from: 'bb:c42_j',         to: 'bb:bot_pos_35',    color: '#ef4444' },
  { id: 'w_amp_gnd',       from: 'bb:c41_j',         to: 'bb:bot_neg_34',    color: '#1f2937' },

  // Speaker 8Ω Bridge-Tied Load (top screw terminals — never tie to GND)
  { id: 'w_spk_pos',       from: 'max98357a:SPK_P',  to: 'speaker_8ohm:POS', color: '#ef4444' },
  { id: 'w_spk_neg',       from: 'max98357a:SPK_N',  to: 'speaker_8ohm:NEG', color: '#e2e8f0' },
];

const LCD1602_JB_WIRES = [
  { id: 'w_lcd_scl', from: 'basys3_jb:JB1', to: 'lcd1602_i2c:SCL', color: '#eab308' },
  { id: 'w_lcd_sda', from: 'basys3_jb:JB2', to: 'lcd1602_i2c:SDA', color: '#3b82f6' },
  { id: 'w_lcd_gnd', from: 'basys3_jb:JB5', to: 'lcd1602_i2c:GND', color: '#1f2937' },
  { id: 'w_lcd_vcc', from: 'basys3_jb:JB6', to: 'lcd1602_i2c:VCC', color: '#f97316' },
];

// Exact 21-wire layout & color coding matching ducduyhsme/Voicebridge-Project (SO_DO_DAU_DAY.html & voicebridge_basys3.xdc)
// Red (#ef4444) = +5V, Orange (#f97316) = +3.3V, Dark/Black (#1f2937) = GND; JA12 & MAX98357A GAIN left floating.
const DUCDUY_VOICEBRIDGE_V1_WIRES = [
  // 1. INMP441 I2S Mic mounted @ c14e (row e = SCK/WS/LR, row f = VDD/GND/SD) — 6 wires on Pmod JA top row
  { id: 'w_mic_sck',       from: 'basys3_ja:JA1',    to: 'bb:c14_b',         color: '#eab308' }, // J1  - Yellow (SCK 3.125 MHz)
  { id: 'w_mic_ws',        from: 'basys3_ja:JA2',    to: 'bb:c15_b',         color: '#06b6d4' }, // L2  - Cyan   (WS 48.828 kHz)
  { id: 'w_mic_sd',        from: 'basys3_ja:JA3',    to: 'bb:c16_i',         color: '#22c55e' }, // J2  - Green  (SD mic data)
  { id: 'w_mic_lr',        from: 'basys3_ja:JA4',    to: 'bb:c16_b',         color: '#a855f7' }, // G2  - Purple (L/R channel via SW0)
  { id: 'w_mic_gnd',       from: 'basys3_ja:JA5',    to: 'bb:c15_i',         color: '#1f2937' }, // GND - Black
  { id: 'w_mic_vdd',       from: 'basys3_ja:JA6',    to: 'bb:c14_i',         color: '#f97316' }, // 3.3V - Orange (never 5V)

  // 2. MAX98357A I2S Amp mounted @ c36f (LRC=36, BCLK=37, DIN=38, GAIN=39 floating, SD=40, GND=41, VIN=42) — 4 signal wires on Pmod JA bottom row
  { id: 'w_amp_bclk',      from: 'basys3_ja:JA7',    to: 'bb:c37_h',         color: '#eab308' }, // H1  - Yellow (BCLK shared w/ SCK)
  { id: 'w_amp_lrc',       from: 'basys3_ja:JA8',    to: 'bb:c36_h',         color: '#06b6d4' }, // K2  - Cyan   (LRC shared w/ WS)
  { id: 'w_amp_din',       from: 'basys3_ja:JA9',    to: 'bb:c38_h',         color: '#3b82f6' }, // H2  - Blue   (DIN audio data)
  { id: 'w_amp_sd',        from: 'basys3_ja:JA10',   to: 'bb:c40_h',         color: '#ec4899' }, // G3  - Pink   (SD amp enable)

  // 3. Common GND rail (JA11 + MAX98357A GND + 5V PSU GND) & dedicated +5V rail (MAX98357A VIN only; JA12 floating) — 5 power/GND wires
  { id: 'w_ja_common_gnd', from: 'basys3_ja:JA11',   to: 'bb:bot_neg_5',     color: '#1f2937' }, // Common GND from Basys 3 JA11
  { id: 'w_psu_v5',        from: 'psu_5v:V5',        to: 'bb:bot_pos_46',    color: '#ef4444' }, // +5V from Lab PSU to dedicated +5V rail
  { id: 'w_psu_gnd',       from: 'psu_5v:GND',       to: 'bb:bot_neg_46',    color: '#1f2937' }, // GND from Lab PSU to Common GND rail
  { id: 'w_amp_vin',       from: 'bb:c42_j',         to: 'bb:bot_pos_35',    color: '#ef4444' }, // MAX98357A VIN -> +5V rail
  { id: 'w_amp_gnd',       from: 'bb:c41_j',         to: 'bb:bot_neg_34',    color: '#1f2937' }, // MAX98357A GND -> Common GND rail

  // 4. 8-Ohm Speaker BTL outputs (direct Class-D bridge-tied load, never tie to GND) — 2 wires
  { id: 'w_spk_pos',       from: 'max98357a:SPK_P',  to: 'speaker_8ohm:POS', color: '#fb7185' }, // Rose (SPK+)
  { id: 'w_spk_neg',       from: 'max98357a:SPK_N',  to: 'speaker_8ohm:NEG', color: '#14b8a6' }, // Teal (SPK-)

  // 5. LCD1602 3.3V I2C (PCF8574 auto-detect 0x27 / 0x3F) on Pmod JB top row — 4 wires
  { id: 'w_lcd_scl',       from: 'basys3_jb:JB1',    to: 'lcd1602_i2c:SCL',  color: '#f59e0b' }, // A14 - Amber   (I2C SCL)
  { id: 'w_lcd_sda',       from: 'basys3_jb:JB2',    to: 'lcd1602_i2c:SDA',  color: '#10b981' }, // A16 - Emerald (I2C SDA)
  { id: 'w_lcd_gnd',       from: 'basys3_jb:JB5',    to: 'lcd1602_i2c:GND',  color: '#1f2937' }, // GND - Black
  { id: 'w_lcd_vcc',       from: 'basys3_jb:JB6',    to: 'lcd1602_i2c:VCC',  color: '#f97316' }, // 3.3V - Orange
];

function cloneWires(list) {
  return list.map((w) => ({
    id: w.id,
    from: w.from,
    to: w.to,
    color: w.color,
    waypoints: Array.isArray(w.waypoints) ? w.waypoints.map((pt) => ({ ...pt })) : [],
  }));
}

function cloneMounts(mountsObj) {
  const out = {};
  if (!mountsObj || typeof mountsObj !== 'object') return out;
  for (const [compId, spec] of Object.entries(mountsObj)) {
    if (spec && typeof spec === 'object') {
      out[compId] = { col: spec.col, row: spec.row };
    }
  }
  return out;
}

/**
 * Returns a fresh preset circuit definition.
 * Supported IDs: 'empty' | 'audio_duplex_ja' | 'voicebridge_full' | 'ducduy_voicebridge_v1'
 *
 * @param {string} presetId
 * @returns {{ id: string, label: string, mounts: Record<string, {col: number, row: string}>, wires: Array<object>, psuEnabled: boolean, lcdBacklightJumper?: boolean, lcdContrast?: number, routingMode?: string }}
 */
export function getBreadboardPreset(presetId) {
  switch (presetId) {
    case 'empty':
      return {
        id: 'empty',
        label: 'Empty Breadboard',
        psuEnabled: true,
        mounts: {},
        wires: [],
      };
    case 'audio_duplex_ja':
      return {
        id: 'audio_duplex_ja',
        label: 'VoiceBridge I2S Audio Duplex (Pmod JA + 5V PSU)',
        psuEnabled: true,
        mounts: cloneMounts(AUDIO_DUPLEX_MOUNTS),
        wires: cloneWires(AUDIO_DUPLEX_JA_WIRES),
      };
    case 'voicebridge_full':
      return {
        id: 'voicebridge_full',
        label: 'VoiceBridge Full Kit (Audio JA + LCD1602 JB)',
        psuEnabled: true,
        mounts: cloneMounts(AUDIO_DUPLEX_MOUNTS),
        wires: cloneWires([...AUDIO_DUPLEX_JA_WIRES, ...LCD1602_JB_WIRES]),
      };
    case 'ducduy_voicebridge_v1':
      return {
        id: 'ducduy_voicebridge_v1',
        label: 'DucDuy VoiceBridge V1 (JA + JB LCD + 5V)',
        psuEnabled: true,
        lcdBacklightJumper: true,
        lcdContrast: 0.8,
        routingMode: 'orthogonal',
        mounts: cloneMounts(AUDIO_DUPLEX_MOUNTS),
        wires: cloneWires(DUCDUY_VOICEBRIDGE_V1_WIRES),
      };
    default:
      return {
        id: 'empty',
        label: 'Empty Breadboard',
        psuEnabled: true,
        mounts: {},
        wires: [],
      };
  }
}

/* ============================================================================
 * 4. Union-Find & Pathfinding Helpers for Electrical Net Solver
 * ========================================================================== */

class DisjointSet {
  constructor() {
    this.parent = new Map();
    this.rank = new Map();
  }

  add(x) {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.rank.set(x, 0);
    }
  }

  find(x) {
    if (!this.parent.has(x)) {
      this.parent.set(x, x);
      this.rank.set(x, 0);
      return x;
    }
    let root = x;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root);
    }
    // Path compression
    let cur = x;
    while (cur !== root) {
      const next = this.parent.get(cur);
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return ra;
    const rankA = this.rank.get(ra) || 0;
    const rankB = this.rank.get(rb) || 0;
    if (rankA < rankB) {
      this.parent.set(ra, rb);
      return rb;
    }
    if (rankA > rankB) {
      this.parent.set(rb, ra);
      return ra;
    }
    this.parent.set(rb, ra);
    this.rank.set(ra, rankA + 1);
    return ra;
  }

  connected(a, b) {
    return this.find(a) === this.find(b);
  }
}

/**
 * Shortest-path BFS over electrical connectivity graph to pinpoint exact culprit wires
 * connecting node `startNode` to node `targetNode` (ignoring zero-cost internal copper strips/planes).
 */
function findPathWireIds(adj, startNode, targetNode) {
  if (!startNode || !targetNode || startNode === targetNode) return [];
  if (!adj.has(startNode) || !adj.has(targetNode)) return [];

  const visited = new Set([startNode]);
  const prev = new Map(); // node -> { parent, wireId }
  const queue = [startNode];
  let head = 0;
  let found = false;

  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === targetNode) {
      found = true;
      break;
    }
    const edges = adj.get(cur);
    if (!edges) continue;
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        prev.set(edge.to, { parent: cur, wireId: edge.wireId });
        queue.push(edge.to);
      }
    }
  }

  if (!found) return [];
  const wireIds = [];
  let cur = targetNode;
  while (cur !== startNode) {
    const step = prev.get(cur);
    if (!step) break;
    if (step.wireId) wireIds.push(step.wireId);
    cur = step.parent;
  }
  return wireIds;
}

function addGraphEdge(adj, a, b, wireId = null) {
  let listA = adj.get(a);
  if (!listA) {
    listA = [];
    adj.set(a, listA);
  }
  listA.push({ to: b, wireId });

  let listB = adj.get(b);
  if (!listB) {
    listB = [];
    adj.set(b, listB);
  }
  listB.push({ to: a, wireId });
}

/* ============================================================================
 * 5. BreadboardCircuit — Netlist State, Serialization & ERC Solver
 * ========================================================================== */

const RAIL_BASYS_GND = 'rail:BASYS_GND';
const RAIL_BASYS_3V3 = 'rail:BASYS_3V3';
const RAIL_PSU_5V    = 'rail:PSU_5V';
const RAIL_PSU_GND   = 'rail:PSU_GND';

function clamp01(val, fallback = 0.8) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return n < 0 ? 0 : (n > 1 ? 1 : n);
}

export class BreadboardCircuit {
  /**
   * @param {{ preset?: string, wires?: Array<object>, mounts?: Record<string, object>, psuEnabled?: boolean, lcdBacklightJumper?: boolean, lcdContrast?: number, routingMode?: string }} [options]
   */
  constructor(options = {}) {
    this.wires = [];
    this.mounts = {};
    this.psuEnabled = options.psuEnabled !== undefined ? Boolean(options.psuEnabled) : true;
    this.lcdBacklightJumper = options.lcdBacklightJumper !== undefined ? Boolean(options.lcdBacklightJumper) : true;
    this.lcdContrast = options.lcdContrast !== undefined ? clamp01(options.lcdContrast, 0.8) : 0.8;
    this.routingMode = (options.routingMode === 'free' || options.routingMode === 'orthogonal')
      ? options.routingMode
      : 'orthogonal';
    this._nextWireSeq = 1;

    if (options.preset) {
      this.loadPreset(options.preset);
    } else {
      if (options.mounts && typeof options.mounts === 'object') {
        for (const [compId, spec] of Object.entries(options.mounts)) {
          this.mountComponent(compId, spec);
        }
      }
      if (Array.isArray(options.wires)) {
        for (const w of options.wires) {
          this.addWire(w);
        }
      }
    }
  }

  /**
   * Mounts a breakout board onto breadboard holes.
   * Validates via `computeMountedPinHoles`; deletes mount and returns `null` if invalid/out of bounds.
   *
   * @param {string} componentId
   * @param {{ col: number, row?: string }|null|undefined} mountSpec
   * @returns {Record<string, string>|null}
   */
  mountComponent(componentId, mountSpec) {
    const holeMap = computeMountedPinHoles(componentId, mountSpec);
    if (Object.keys(holeMap).length === 0) {
      delete this.mounts[componentId];
      return null;
    }
    const normalizedCol = Number(mountSpec.col);
    const normalizedRow = componentId === 'inmp441'
      ? 'e'
      : String(mountSpec.row).trim().toLowerCase();
    this.mounts[componentId] = { col: normalizedCol, row: normalizedRow };
    return holeMap;
  }

  /**
   * Unmounts a breakout board from the breadboard.
   * @param {string} componentId
   */
  unmountComponent(componentId) {
    delete this.mounts[componentId];
  }

  /**
   * Returns `{ [pinEndpoint]: holeId }` for a single mounted component (or `{}` if unmounted).
   * @param {string} componentId
   * @returns {Record<string, string>}
   */
  getMountedPinHoles(componentId) {
    return computeMountedPinHoles(componentId, this.mounts[componentId]);
  }

  /**
   * Returns merged `{ [pinEndpoint]: holeId }` for all mounted components.
   * @returns {Record<string, string>}
   */
  getAllMountedPinHoles() {
    const merged = {};
    for (const [compId, spec] of Object.entries(this.mounts)) {
      const map = computeMountedPinHoles(compId, spec);
      for (const [pinEp, holeId] of Object.entries(map)) {
        merged[pinEp] = holeId;
      }
    }
    return merged;
  }

  /**
   * Enables or disables the physical LCD1602 I2C backpack backlight jumper.
   * @param {boolean} enabled
   */
  setLcdBacklightJumper(enabled) {
    this.lcdBacklightJumper = Boolean(enabled);
  }

  /**
   * Sets LCD1602 contrast trimmer value clamped to `[0, 1]`.
   * @param {number} val
   */
  setLcdContrast(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return;
    this.lcdContrast = n < 0 ? 0 : (n > 1 ? 1 : n);
  }

  /**
   * Sets wire routing mode (`'orthogonal'` or `'free'`).
   * @param {'orthogonal'|'free'} mode
   */
  setRoutingMode(mode) {
    if (mode === 'orthogonal' || mode === 'free') {
      this.routingMode = mode;
    }
  }

  /**
   * Adds a jumper wire between two canonical endpoints (`from`, `to`).
   * @param {{ id?: string, from: string, to: string, color?: string, waypoints?: Array<object> }} wireSpec
   * @returns {object}
   */
  addWire({ id, from, to, color = '#3b82f6', waypoints = [] } = {}) {
    if (typeof from !== 'string' || !from.trim() || typeof to !== 'string' || !to.trim()) {
      throw new Error('BreadboardCircuit.addWire requires non-empty string endpoints `from` and `to`.');
    }
    const cleanFrom = from.trim();
    const cleanTo = to.trim();
    const wireId = (typeof id === 'string' && id.trim()) ? id.trim() : `w_${this._nextWireSeq++}`;

    // Keep sequence counter ahead of any numeric suffix in explicit IDs
    const seqMatch = /^w_(\d+)$/.exec(wireId);
    if (seqMatch) {
      const num = Number(seqMatch[1]);
      if (num >= this._nextWireSeq) this._nextWireSeq = num + 1;
    }

    const wireObj = {
      id: wireId,
      from: cleanFrom,
      to: cleanTo,
      color: normalizeWireColor(color),
      waypoints: Array.isArray(waypoints) ? waypoints.map((pt) => ({ ...pt })) : [],
    };

    const existingIdx = this.wires.findIndex((w) => w.id === wireId);
    if (existingIdx >= 0) {
      this.wires[existingIdx] = wireObj;
    } else {
      this.wires.push(wireObj);
    }
    return wireObj;
  }

  /**
   * Removes a wire by ID.
   * @param {string} id
   * @returns {boolean}
   */
  removeWire(id) {
    const idx = this.wires.findIndex((w) => w.id === id);
    if (idx < 0) return false;
    this.wires.splice(idx, 1);
    return true;
  }

  /**
   * Updates the color of a wire by ID.
   * @param {string} id
   * @param {string} color
   * @returns {boolean}
   */
  updateWireColor(id, color) {
    const wire = this.wires.find((w) => w.id === id);
    if (!wire) return false;
    wire.color = normalizeWireColor(color);
    return true;
  }

  /**
   * Updates the manual waypoints of a wire by ID (rounded integer coordinates).
   * @param {string} id
   * @param {Array<{ x: number, y: number }>} waypoints
   * @returns {boolean}
   */
  updateWireWaypoints(id, waypoints) {
    const wire = this.wires.find((w) => w.id === id);
    if (!wire) return false;
    wire.waypoints = Array.isArray(waypoints)
      ? waypoints
          .filter((pt) => pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y)))
          .map((pt) => ({ x: Math.round(Number(pt.x)), y: Math.round(Number(pt.y)) }))
      : [];
    return true;
  }

  /**
   * Re-plugs one or both endpoints of an existing wire by ID (preserving its ID and color).
   * Rejects self-loops without mutating the wire.
   * @param {string} id
   * @param {{ from?: string, to?: string, waypoints?: Array<{ x: number, y: number }>|null }} [updates]
   * @returns {boolean}
   */
  updateWireEndpoints(id, { from, to, waypoints } = {}) {
    const wire = this.wires.find((w) => w.id === id);
    if (!wire) return false;

    const nextFrom = (typeof from === 'string' && from.trim()) ? from.trim() : wire.from;
    const nextTo = (typeof to === 'string' && to.trim()) ? to.trim() : wire.to;
    if (nextFrom === nextTo) return false;

    wire.from = nextFrom;
    wire.to = nextTo;

    if (Array.isArray(waypoints)) {
      wire.waypoints = waypoints
        .filter((pt) => pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y)))
        .map((pt) => ({ x: Math.round(Number(pt.x)), y: Math.round(Number(pt.y)) }));
    } else if (waypoints === null) {
      wire.waypoints = [];
    }

    return true;
  }

  /**
   * Removes all jumper wires.
   */
  clearWires() {
    this.wires = [];
  }

  /**
   * Toggles the 5V Lab Bench Power Supply output enable.
   * @param {boolean} enabled
   */
  setPsuEnabled(enabled) {
    this.psuEnabled = Boolean(enabled);
  }

  /**
   * Replaces current circuit with a built-in preset and returns the solved netlist.
   * @param {string} presetId
   */
  loadPreset(presetId) {
    const preset = getBreadboardPreset(presetId);
    this.wires = [];
    this.mounts = {};
    this.psuEnabled = Boolean(preset.psuEnabled);
    if (preset.lcdBacklightJumper !== undefined) {
      this.lcdBacklightJumper = Boolean(preset.lcdBacklightJumper);
    }
    if (preset.lcdContrast !== undefined) {
      this.lcdContrast = clamp01(preset.lcdContrast, 0.8);
    }
    if (preset.routingMode === 'free' || preset.routingMode === 'orthogonal') {
      this.routingMode = preset.routingMode;
    }
    if (preset.mounts && typeof preset.mounts === 'object') {
      for (const [compId, spec] of Object.entries(preset.mounts)) {
        this.mountComponent(compId, spec);
      }
    }
    for (const w of preset.wires) {
      this.addWire(w);
    }
    return this.solve();
  }

  /**
   * Serializes the circuit to a plain JSON-safe object.
   */
  serialize() {
    return {
      version: 1,
      psuEnabled: this.psuEnabled,
      mounts: cloneMounts(this.mounts),
      lcdBacklightJumper: this.lcdBacklightJumper,
      lcdContrast: this.lcdContrast,
      routingMode: this.routingMode,
      wires: cloneWires(this.wires),
    };
  }

  /**
   * Restores circuit state from a serialized object and returns the solved netlist.
   * @param {object} obj
   */
  deserialize(obj) {
    this.wires = [];
    this.mounts = {};
    this._nextWireSeq = 1;
    if (!obj || typeof obj !== 'object') {
      this.psuEnabled = true;
      this.lcdBacklightJumper = true;
      this.lcdContrast = 0.8;
      this.routingMode = 'orthogonal';
      return this.solve();
    }
    this.psuEnabled = obj.psuEnabled !== undefined ? Boolean(obj.psuEnabled) : true;
    this.lcdBacklightJumper = obj.lcdBacklightJumper !== undefined ? Boolean(obj.lcdBacklightJumper) : true;
    this.lcdContrast = obj.lcdContrast !== undefined ? clamp01(obj.lcdContrast, 0.8) : 0.8;
    this.routingMode = (obj.routingMode === 'free' || obj.routingMode === 'orthogonal')
      ? obj.routingMode
      : 'orthogonal';
    if (obj.mounts && typeof obj.mounts === 'object') {
      for (const [compId, spec] of Object.entries(obj.mounts)) {
        this.mountComponent(compId, spec);
      }
    }
    if (Array.isArray(obj.wires)) {
      for (const w of obj.wires) {
        if (w && typeof w.from === 'string' && typeof w.to === 'string') {
          this.addWire(w);
        }
      }
    }
    return this.solve();
  }

  /**
   * Solves electrical connectivity via Union-Find and runs all 7 Electrical Rule Checks (ERC).
   */
  solve() {
    const uf = new DisjointSet();
    const adj = new Map();
    const touchedEndpoints = new Set();

    // 1. Register internal PCB power/ground planes
    const bindRail = (railNode, endpoints) => {
      uf.add(railNode);
      for (const ep of endpoints) {
        uf.union(ep, railNode);
        addGraphEdge(adj, ep, railNode, null);
      }
    };
    bindRail(RAIL_BASYS_GND, RAIL_ENDPOINTS.BASYS_GND);
    bindRail(RAIL_BASYS_3V3, RAIL_ENDPOINTS.BASYS_3V3);
    bindRail(RAIL_PSU_5V,    RAIL_ENDPOINTS.PSU_5V);
    bindRail(RAIL_PSU_GND,   RAIL_ENDPOINTS.PSU_GND);

    // Register all component pins as nodes in Union-Find
    for (const comp of Object.values(BB_COMPONENTS)) {
      for (const pin of comp.pins) {
        uf.add(pin.id);
      }
    }

    // 1b. Connect physically mounted breakout pins to their breadboard copper strips
    const mountedPinHoles = this.getAllMountedPinHoles();
    for (const [pinEndpoint, holeId] of Object.entries(mountedPinHoles)) {
      const stripId = getBreadboardStripId(holeId);
      if (!stripId) continue;
      uf.union(pinEndpoint, stripId);
      uf.union(holeId, stripId);
      addGraphEdge(adj, pinEndpoint, stripId, null);
    }

    // 2. Connect jumper wires & breadboard internal copper strips
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      const a = w.from;
      const b = w.to;
      touchedEndpoints.add(a);
      touchedEndpoints.add(b);

      const stripA = getBreadboardStripId(a);
      if (stripA) {
        uf.union(a, stripA);
        addGraphEdge(adj, a, stripA, null);
      }
      const stripB = getBreadboardStripId(b);
      if (stripB) {
        uf.union(b, stripB);
        addGraphEdge(adj, b, stripB, null);
      }

      uf.union(a, b);
      addGraphEdge(adj, a, b, w.id);
    }

    // Build wire -> canonical net ID membership tables
    const wireNetIds = {};
    const netWires = {};
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      const netKey = uf.find(w.from);
      wireNetIds[w.id] = netKey;
      if (!netWires[netKey]) {
        netWires[netKey] = [];
      }
      netWires[netKey].push(w.id);
    }

    // Build root -> Pmod I/O pins lookup map
    const pmodIoByRoot = new Map();
    for (const [ep, info] of PMOD_IO_PIN_BY_ENDPOINT.entries()) {
      const root = uf.find(ep);
      let list = pmodIoByRoot.get(root);
      if (!list) {
        list = [];
        pmodIoByRoot.set(root, list);
      }
      list.push(info);
    }

    // Helper: resolve which Basys 3 Pmod I/O pin drives/reads a device pin
    const resolvePmodPin = (deviceEndpoint) => {
      const list = pmodIoByRoot.get(uf.find(deviceEndpoint));
      if (!list || list.length === 0) return null;
      const p = list[0];
      return { header: p.header, bit: p.bit, pinName: p.pinName, fpgaBall: p.fpgaBall };
    };

    const isEndpointConnected = (ep) => touchedEndpoints.has(ep);
    const sameNet = (a, b) => uf.connected(a, b);

    const errors = [];
    const warnings = [];
    const faultWireIds = new Set();

    const pushError = (code, component, wireIds, message) => {
      const uniqueIds = Array.from(new Set(wireIds));
      for (const wid of uniqueIds) faultWireIds.add(wid);
      errors.push({ code, severity: 'ERROR', component, wireIds: uniqueIds, message });
    };

    const pushWarning = (code, component, wireIds, message) => {
      const uniqueIds = Array.from(new Set(wireIds));
      for (const wid of uniqueIds) faultWireIds.add(wid);
      warnings.push({ code, severity: 'WARNING', component, wireIds: uniqueIds, message });
    };

    // 3. Common GND & Power Rail Short-Circuit Checks (Rule 1)
    const commonGndOk = sameNet(RAIL_PSU_GND, RAIL_BASYS_GND);

    const short5vPsuGnd   = sameNet(RAIL_PSU_5V, RAIL_PSU_GND);
    const short5vBasysGnd = sameNet(RAIL_PSU_5V, RAIL_BASYS_GND);
    const short3v3BasysGnd = sameNet(RAIL_BASYS_3V3, RAIL_BASYS_GND);
    const short3v3PsuGnd  = sameNet(RAIL_BASYS_3V3, RAIL_PSU_GND);
    const short5v3v3      = sameNet(RAIL_PSU_5V, RAIL_BASYS_3V3);

    const psu5vShorted = short5vPsuGnd || short5vBasysGnd || short5v3v3;
    const rail3v3Shorted = short3v3BasysGnd || short3v3PsuGnd || short5v3v3;

    if (short5vPsuGnd || short5vBasysGnd) {
      const targetGnd = short5vPsuGnd ? RAIL_PSU_GND : RAIL_BASYS_GND;
      const wIds = findPathWireIds(adj, RAIL_PSU_5V, targetGnd);
      pushError(
        'ERR_SHORT_CIRCUIT',
        'psu_5v',
        wIds,
        'Short Circuit! External +5V PSU rail is shorted directly to GND.'
      );
    }

    if (short3v3BasysGnd || short3v3PsuGnd) {
      const targetGnd = short3v3BasysGnd ? RAIL_BASYS_GND : RAIL_PSU_GND;
      const wIds = findPathWireIds(adj, RAIL_BASYS_3V3, targetGnd);
      pushError(
        'ERR_SHORT_CIRCUIT',
        'basys3_ja',
        wIds,
        'Short Circuit! Basys 3 Pmod 3.3V rail is shorted directly to GND.'
      );
    }

    if (short5v3v3) {
      const wIds = findPathWireIds(adj, RAIL_PSU_5V, RAIL_BASYS_3V3);
      pushError(
        'ERR_SHORT_CIRCUIT',
        'psu_5v',
        wIds,
        'Short Circuit! External +5V PSU rail is wired directly to Basys 3 3.3V rail (overvoltage hazard!).'
      );
    }

    // Check speaker H-bridge output short (SPK_P directly tied to SPK_N)
    const spkOutputsShorted = sameNet('max98357a:SPK_P', 'max98357a:SPK_N');
    if (spkOutputsShorted) {
      const wIds = findPathWireIds(adj, 'max98357a:SPK_P', 'max98357a:SPK_N');
      pushError(
        'ERR_SHORT_CIRCUIT',
        'max98357a',
        wIds,
        'Short Circuit! MAX98357A SPK+ and SPK- outputs are shorted together.'
      );
    }

    const hasShortCircuit = psu5vShorted || rail3v3Shorted || spkOutputsShorted;

    // 4. Rule 2: MAX98357A VIN wired to Basys 3 Pmod 3.3V
    const ampVinOn3v3 = sameNet('max98357a:VIN', RAIL_BASYS_3V3) && !sameNet('max98357a:VIN', RAIL_PSU_5V);
    if (ampVinOn3v3) {
      const wIds = findPathWireIds(adj, 'max98357a:VIN', RAIL_BASYS_3V3);
      pushError(
        'ERR_AMP_ON_PMOD_3V3',
        'max98357a',
        wIds,
        'MAX98357A VIN is wired to Pmod 3.3V! Use External 5V PSU to avoid Pmod overcurrent.'
      );
    }

    // 5. Rule 3: Missing Common GND between 5V PSU and Basys 3
    const ampVinOn5v = sameNet('max98357a:VIN', RAIL_PSU_5V);
    const ampGndOnPsu = sameNet('max98357a:GND', RAIL_PSU_GND);
    const ampGndOnBasys = sameNet('max98357a:GND', RAIL_BASYS_GND);
    const missingCommonGnd = Boolean(
      this.psuEnabled &&
      ampVinOn5v &&
      (ampGndOnPsu || ampGndOnBasys) &&
      !commonGndOk
    );
    if (missingCommonGnd) {
      const wIds = [
        ...findPathWireIds(adj, 'max98357a:VIN', RAIL_PSU_5V),
        ...(ampGndOnPsu ? findPathWireIds(adj, 'max98357a:GND', RAIL_PSU_GND) : []),
        ...(ampGndOnBasys ? findPathWireIds(adj, 'max98357a:GND', RAIL_BASYS_GND) : []),
      ];
      pushError(
        'ERR_NO_COMMON_GND',
        'max98357a',
        wIds,
        'Missing Common GND! Connect 5V PSU GND to Basys 3 GND (JA11/JA5) or I2S audio will fail.'
      );
    }

    // 6. Rule 4: Speaker / MAX98357A BTL outputs shorted to GND
    const spkTerminals = ['max98357a:SPK_P', 'max98357a:SPK_N', 'speaker_8ohm:POS', 'speaker_8ohm:NEG'];
    const spkGndWireIds = [];
    let speakerToGnd = false;
    for (const term of spkTerminals) {
      if (sameNet(term, RAIL_BASYS_GND)) {
        speakerToGnd = true;
        spkGndWireIds.push(...findPathWireIds(adj, term, RAIL_BASYS_GND));
      } else if (sameNet(term, RAIL_PSU_GND)) {
        speakerToGnd = true;
        spkGndWireIds.push(...findPathWireIds(adj, term, RAIL_PSU_GND));
      }
    }
    if (speakerToGnd) {
      pushError(
        'ERR_SPEAKER_TO_GND',
        'speaker_8ohm',
        spkGndWireIds,
        'Speaker wire shorted to GND! MAX98357A is a Bridge-Tied Load (H-bridge) amp — never tie Loa+/Loa- to GND.'
      );
    }

    // 7. Resolve Device Pin Bindings & Status
    // ---- INMP441 I2S Mic ----
    const micPins = {
      sck: resolvePmodPin('inmp441:SCK'),
      ws:  resolvePmodPin('inmp441:WS'),
      sd:  resolvePmodPin('inmp441:SD'),
      lr:  resolvePmodPin('inmp441:LR'),
    };
    const micLrConstant = micPins.lr
      ? null
      : (sameNet('inmp441:LR', RAIL_BASYS_3V3) ? 1 : (sameNet('inmp441:LR', RAIL_BASYS_GND) || sameNet('inmp441:LR', RAIL_PSU_GND) ? 0 : 0));

    const micWired = Boolean(
      micPins.sck || micPins.ws || micPins.sd || micPins.lr ||
      isEndpointConnected('inmp441:SCK') || isEndpointConnected('inmp441:WS') ||
      isEndpointConnected('inmp441:SD') || isEndpointConnected('inmp441:LR')
    );
    const micPowered = Boolean(
      !rail3v3Shorted &&
      sameNet('inmp441:VDD', RAIL_BASYS_3V3) &&
      sameNet('inmp441:GND', RAIL_BASYS_GND)
    );

    // Rule 5: WARN_I2S_SWAP (INMP441 SCK on JA2/bit1 and WS on JA1/bit0)
    const i2sSwapped = Boolean(
      micPins.sck &&
      micPins.ws &&
      micPins.sck.header === micPins.ws.header &&
      micPins.sck.bit === 1 &&
      micPins.ws.bit === 0
    );
    if (i2sSwapped) {
      const sckEp = `basys3_${micPins.sck.header.toLowerCase()}:${micPins.sck.pinName}`;
      const wsEp = `basys3_${micPins.ws.header.toLowerCase()}:${micPins.ws.pinName}`;
      const wIds = [
        ...findPathWireIds(adj, 'inmp441:SCK', sckEp),
        ...findPathWireIds(adj, 'inmp441:WS', wsEp),
      ];
      pushWarning(
        'WARN_I2S_SWAP',
        'inmp441',
        wIds,
        'INMP441 SCK (JA1) and WS (JA2) are swapped! LED0-6 will saturate.'
      );
    }

    const micDistinctSignals = Boolean(
      micPins.sck && micPins.ws && micPins.sd &&
      !sameNet('inmp441:SCK', 'inmp441:WS') &&
      !sameNet('inmp441:SCK', 'inmp441:SD') &&
      !sameNet('inmp441:WS', 'inmp441:SD')
    );
    const micOk = Boolean(micPowered && micDistinctSignals && !i2sSwapped && !hasShortCircuit);

    if (micWired && !micPowered && !rail3v3Shorted) {
      pushWarning(
        'WARN_UNPOWERED',
        'inmp441',
        [],
        'INMP441 microphone has signal pins wired but is missing 3.3V VDD or Basys 3 GND.'
      );
    }

    let micStatusText = 'Not Wired';
    if (rail3v3Shorted) {
      micStatusText = 'Fault — 3.3V Rail Shorted';
    } else if (!micWired && !micPowered) {
      micStatusText = 'Not Wired';
    } else if (!micPowered) {
      micStatusText = 'Unpowered (connect VDD=3.3V & GND)';
    } else if (i2sSwapped) {
      micStatusText = 'Warning — SCK/WS Swapped (LEDs saturated)';
    } else if (!micDistinctSignals) {
      micStatusText = 'Partial Wiring (need SCK, WS, SD)';
    } else {
      micStatusText = `OK — ${micPins.sck.pinName}/${micPins.ws.pinName}/${micPins.sd.pinName}`;
    }

    // ---- MAX98357A I2S Amp + 8Ω Speaker ----
    const ampPins = {
      bclk: resolvePmodPin('max98357a:BCLK'),
      lrc:  resolvePmodPin('max98357a:LRC'),
      din:  resolvePmodPin('max98357a:DIN'),
      sd:   resolvePmodPin('max98357a:SD'),
    };
    const ampWired = Boolean(
      ampPins.bclk || ampPins.lrc || ampPins.din || ampPins.sd ||
      isEndpointConnected('max98357a:BCLK') || isEndpointConnected('max98357a:LRC') ||
      isEndpointConnected('max98357a:DIN') || isEndpointConnected('max98357a:SD')
    );
    const ampPowered = Boolean(
      this.psuEnabled &&
      !psu5vShorted &&
      !ampVinOn3v3 &&
      ampVinOn5v &&
      ampGndOnPsu
    );

    // Rule 6: WARN_AMP_SHUTDOWN (MAX98357A SD pin tied directly to GND)
    const ampShutdownLow = Boolean(
      sameNet('max98357a:SD', RAIL_BASYS_GND) || sameNet('max98357a:SD', RAIL_PSU_GND)
    );
    if (ampShutdownLow) {
      const targetGnd = sameNet('max98357a:SD', RAIL_BASYS_GND) ? RAIL_BASYS_GND : RAIL_PSU_GND;
      const wIds = findPathWireIds(adj, 'max98357a:SD', targetGnd);
      pushWarning(
        'WARN_AMP_SHUTDOWN',
        'max98357a',
        wIds,
        'MAX98357A SD pin tied to GND (amplifier is shut down/muted).'
      );
    }

    // Speaker bridge-tied load polarity check (either direct or swapped polarity is valid BTL, never shorted)
    const spkDirect = sameNet('max98357a:SPK_P', 'speaker_8ohm:POS') && sameNet('max98357a:SPK_N', 'speaker_8ohm:NEG');
    const spkCross  = sameNet('max98357a:SPK_P', 'speaker_8ohm:NEG') && sameNet('max98357a:SPK_N', 'speaker_8ohm:POS');
    const speakerOk = Boolean((spkDirect || spkCross) && !spkOutputsShorted && !speakerToGnd);

    const ampDistinctSignals = Boolean(
      ampPins.bclk && ampPins.lrc && ampPins.din &&
      !sameNet('max98357a:BCLK', 'max98357a:LRC') &&
      !sameNet('max98357a:BCLK', 'max98357a:DIN') &&
      !sameNet('max98357a:LRC', 'max98357a:DIN')
    );
    const ampOk = Boolean(
      ampPowered &&
      commonGndOk &&
      speakerOk &&
      !ampShutdownLow &&
      ampDistinctSignals &&
      !hasShortCircuit
    );

    // Rule 7 (for MAX98357A): warn if wired but unpowered (skip if already flagged by ERR_AMP_ON_PMOD_3V3 or short)
    if (ampWired && !ampPowered && !ampVinOn3v3 && !psu5vShorted && !missingCommonGnd) {
      const reason = !this.psuEnabled
        ? '5V Lab PSU is turned OFF.'
        : 'missing External 5V VIN or PSU GND.';
      pushWarning(
        'WARN_UNPOWERED',
        'max98357a',
        [],
        `MAX98357A amplifier has signal pins wired but is unpowered (${reason})`
      );
    }

    let ampStatusText = 'Not Wired';
    if (psu5vShorted || spkOutputsShorted) {
      ampStatusText = 'Fault — Short Circuit';
    } else if (ampVinOn3v3) {
      ampStatusText = 'Error — Wired to Pmod 3.3V (use 5V PSU)';
    } else if (missingCommonGnd) {
      ampStatusText = 'Error — Missing Common GND';
    } else if (speakerToGnd) {
      ampStatusText = 'Error — Speaker Shorted to GND';
    } else if (!ampWired && !ampPowered) {
      ampStatusText = 'Not Wired';
    } else if (!ampPowered) {
      ampStatusText = this.psuEnabled ? 'Unpowered (connect 5V VIN & GND)' : '5V PSU OFF';
    } else if (ampShutdownLow) {
      ampStatusText = 'Muted — SD Pin Tied to GND';
    } else if (!ampDistinctSignals) {
      ampStatusText = 'Partial Wiring (need BCLK, LRC, DIN)';
    } else if (!speakerOk) {
      ampStatusText = 'No Speaker Connected (wire SPK+/SPK-)';
    } else {
      ampStatusText = `OK — 5V BTL Active (${ampPins.bclk.pinName}/${ampPins.lrc.pinName}/${ampPins.din.pinName})`;
    }

    // ---- LCD1602 I2C (PCF8574 @ 0x27) ----
    const lcdPins = {
      scl: resolvePmodPin('lcd1602_i2c:SCL'),
      sda: resolvePmodPin('lcd1602_i2c:SDA'),
    };
    const lcdWired = Boolean(
      lcdPins.scl || lcdPins.sda ||
      isEndpointConnected('lcd1602_i2c:SCL') || isEndpointConnected('lcd1602_i2c:SDA')
    );
    const lcdPowered = Boolean(
      !rail3v3Shorted &&
      sameNet('lcd1602_i2c:VCC', RAIL_BASYS_3V3) &&
      sameNet('lcd1602_i2c:GND', RAIL_BASYS_GND)
    );
    const lcdDistinctSignals = Boolean(
      lcdPins.scl && lcdPins.sda && !sameNet('lcd1602_i2c:SCL', 'lcd1602_i2c:SDA')
    );
    const lcdOk = Boolean(lcdPowered && lcdDistinctSignals && !hasShortCircuit);

    if (lcdWired && !lcdPowered && !rail3v3Shorted) {
      pushWarning(
        'WARN_UNPOWERED',
        'lcd1602_i2c',
        [],
        'LCD1602 I2C has SCL/SDA wired but is missing 3.3V VCC or Basys 3 GND.'
      );
    }

    let lcdStatusText = 'Not Wired';
    if (rail3v3Shorted) {
      lcdStatusText = 'Fault — 3.3V Rail Shorted';
    } else if (!lcdWired && !lcdPowered) {
      lcdStatusText = 'Not Wired';
    } else if (!lcdPowered) {
      lcdStatusText = 'Unpowered (connect VCC=3.3V & GND)';
    } else if (!lcdDistinctSignals) {
      lcdStatusText = 'Partial Wiring (need SCL & SDA)';
    } else {
      lcdStatusText = `OK — I2C ${lcdPins.scl.pinName}/${lcdPins.sda.pinName}`;
    }

    return {
      ok: errors.length === 0,
      hasShortCircuit,
      commonGndOk,
      psuEnabled: this.psuEnabled,
      errors,
      warnings,
      faultWireIds,
      devices: {
        inmp441: {
          wired: micWired,
          powered: micPowered,
          i2sSwapped,
          lrConstant: micLrConstant,
          ok: micOk,
          statusText: micStatusText,
          pins: micPins,
        },
        max98357a: {
          wired: ampWired,
          powered: ampPowered,
          commonGnd: commonGndOk,
          speakerOk,
          shutdownLow: ampShutdownLow,
          ok: ampOk,
          statusText: ampStatusText,
          pins: ampPins,
        },
        lcd1602: {
          wired: lcdWired,
          powered: lcdPowered,
          ok: lcdOk,
          statusText: lcdStatusText,
          pins: lcdPins,
        },
        psu5v: {
          enabled: this.psuEnabled,
          commonGnd: commonGndOk,
          shortCircuit: psu5vShorted,
        },
      },
      wireCount: this.wires.length,
      wireNetIds,
      netWires,
      mounts: cloneMounts(this.mounts),
      mountedPinHoles,
      lcdBacklightJumper: this.lcdBacklightJumper,
      lcdContrast: this.lcdContrast,
      routingMode: this.routingMode,
    };
  }
}

/* ============================================================================
 * 6. BreadboardDeviceRuntime — Cycle-Exact INMP441, MAX98357A & LCD1602 I2C
 * ========================================================================== */

const HEADER_TO_IDX = { JA: 0, JB: 1, JC: 2 };
const SPK_RING_CAPACITY = 8192;
const MIC_RING_CAPACITY = 65536;
const WAVEFORM_LEN = 128;
const AUDIO_SR = 48000;
const TWO_PI = Math.PI * 2;
const BLANK_LCD_LINES = ['                ', '                '];

function formatHex24(val24) {
  return '0x' + ((val24 & 0xffffff) >>> 0).toString(16).toUpperCase().padStart(6, '0');
}

export class BreadboardDeviceRuntime {
  /**
   * @param {BreadboardCircuit} circuit
   */
  constructor(circuit) {
    this.circuit = circuit || new BreadboardCircuit();
    this.lcd = new VirtualLcd1602I2c({ addresses: [0x27, 0x3f] });

    // Mic signal generator / external PCM state
    this._micSource = 'voice_burst'; // 'voice_burst' | 'sine440' | 'sine1k' | 'custom_pcm' | 'live_mic'
    this._micSampleIndex = 0;
    this._micRing = new Float32Array(MIC_RING_CAPACITY);
    this._micRingRead = 0;
    this._micRingWrite = 0;
    this._micRingCount = 0;
    this._customClip = null;
    this._customClipPos = 0;
    this._liveMicChunk = null;
    this._liveMicChunkPos = 0;
    this._liveMicPeak = 0;
    this._liveMicLastPushMs = 0;

    // Speaker audio output ring buffer (for Web Audio playback)
    this._spkRing = new Float32Array(SPK_RING_CAPACITY);
    this._spkRingRead = 0;
    this._spkRingWrite = 0;
    this._spkRingCount = 0;

    // Oscilloscope waveform ring (128 samples)
    this._spkWave = new Float32Array(WAVEFORM_LEN);
    this._spkWavePos = 0;

    // Cached fast circuit pin indices (populated by refreshCircuit)
    this.solution = null;
    this._initBindingsDefaults();
    this.reset();
  }

  _initBindingsDefaults() {
    this._psuEnabled = true;
    this._psuShortCircuit = false;

    // INMP441 fast bindings
    this._micOk = false;
    this._micSwapped = false;
    this._micPowered = false;
    this._micSckHdr = -1;
    this._micSckBit = 0;
    this._micWsHdr = -1;
    this._micWsBit = 0;
    this._micSdHeader = null;
    this._micSdBit = -1;
    this._micLrHdr = -1;
    this._micLrBit = 0;
    this._micLrConst = 0;

    // MAX98357A fast bindings
    this._ampOk = false;
    this._ampPowered = false;
    this._ampBclkHdr = -1;
    this._ampBclkBit = 0;
    this._ampLrcHdr = -1;
    this._ampLrcBit = 0;
    this._ampDinHdr = -1;
    this._ampDinBit = 0;
    this._ampSdHdr = -1;
    this._ampSdBit = 0;

    // LCD1602 fast bindings
    this._lcdOk = false;
    this._lcdPowered = false;
    this._lcdSclHdr = -1;
    this._lcdSclBit = 0;
    this._lcdSdaHdr = -1;
    this._lcdSdaBit = 0;
    this._lcdSdaHeader = null;
    this._lcdLastAckDrive = -1;
  }

  /**
   * Resets all runtime protocol shift registers, buffers, telemetry, and LCD state.
   */
  reset() {
    // INMP441 I2S TX state
    this._micPrevSck = -1;
    this._micPrevWs = -1;
    this._micBitIdx = 0;
    this._micActiveSlot = false;
    this._micShiftWord = 0;
    this._micLastDrivenBit = -1;
    this._micLevel = 0;
    this._micChannel = 'OFF';
    this._micSample24 = 0;
    this._micFrameCount = 0;
    this._micSampleIndex = 0;
    // Intentionally preserve this._customClip across Reset GSR / recompile; rewind playback head
    this._customClipPos = 0;
    this._liveMicChunkPos = 0;

    // MAX98357A I2S RX state
    this._ampPrevBclk = -1;
    this._ampPrevLrc = -1;
    this._ampBitIdx = 0;
    this._ampShiftReg = 0;
    this._ampMuted = false;
    this._spkLastLeft = 0;
    this._spkLastRight = 0;
    this._spkHasRight = false;
    this._spkLevel = 0;
    this._spkRmsSq = 0;
    this._spkSample24 = 0;
    this._spkFrameCount = 0;
    this._spkRingRead = 0;
    this._spkRingWrite = 0;
    this._spkRingCount = 0;
    this._spkWave.fill(0);
    this._spkWavePos = 0;

    // LCD I2C state
    this.lcd.reset();
    this._lcdPrevScl = -1;
    this._lcdPrevSda = -1;
    this._lcdLastAckDrive = -1;

    this.refreshCircuit();
  }

  /**
   * Re-solves the BreadboardCircuit and caches resolved pin bindings into flat
   * integer header/bit indices for zero-allocation execution inside `onPmodEdge`.
   */
  refreshCircuit() {
    const sol = this.circuit.solve();
    this.solution = sol;

    this._psuEnabled = sol.psuEnabled;
    this._psuShortCircuit = sol.devices.psu5v.shortCircuit;

    // INMP441 bindings
    const mic = sol.devices.inmp441;
    this._micOk = mic.ok;
    this._micSwapped = Boolean(mic.i2sSwapped);
    this._micPowered = mic.powered;
    this._micSckHdr = mic.pins.sck ? (HEADER_TO_IDX[mic.pins.sck.header] ?? -1) : -1;
    this._micSckBit = mic.pins.sck ? mic.pins.sck.bit : 0;
    this._micWsHdr  = mic.pins.ws  ? (HEADER_TO_IDX[mic.pins.ws.header]  ?? -1) : -1;
    this._micWsBit  = mic.pins.ws  ? mic.pins.ws.bit : 0;
    this._micSdHeader = mic.pins.sd ? mic.pins.sd.header : null;
    this._micSdBit    = mic.pins.sd ? mic.pins.sd.bit : -1;
    this._micLrHdr  = mic.pins.lr  ? (HEADER_TO_IDX[mic.pins.lr.header]  ?? -1) : -1;
    this._micLrBit  = mic.pins.lr  ? mic.pins.lr.bit : 0;
    this._micLrConst = mic.lrConstant ? 1 : 0;
    this._micLastDrivenBit = -1; // Force fresh drive on next cycle

    if (!this._micOk && !this._micSwapped) {
      this._micLevel = 0;
      this._micChannel = 'OFF';
    }

    // MAX98357A bindings
    const amp = sol.devices.max98357a;
    this._ampOk = amp.ok;
    this._ampPowered = amp.powered;
    this._ampBclkHdr = amp.pins.bclk ? (HEADER_TO_IDX[amp.pins.bclk.header] ?? -1) : -1;
    this._ampBclkBit = amp.pins.bclk ? amp.pins.bclk.bit : 0;
    this._ampLrcHdr  = amp.pins.lrc  ? (HEADER_TO_IDX[amp.pins.lrc.header]  ?? -1) : -1;
    this._ampLrcBit  = amp.pins.lrc  ? amp.pins.lrc.bit : 0;
    this._ampDinHdr  = amp.pins.din  ? (HEADER_TO_IDX[amp.pins.din.header]  ?? -1) : -1;
    this._ampDinBit  = amp.pins.din  ? amp.pins.din.bit : 0;
    this._ampSdHdr   = amp.pins.sd   ? (HEADER_TO_IDX[amp.pins.sd.header]   ?? -1) : -1;
    this._ampSdBit   = amp.pins.sd   ? amp.pins.sd.bit : 0;

    if (!this._ampOk) {
      this._spkLevel = 0;
      this._spkRmsSq = 0;
    }

    // LCD1602 bindings
    const lcdDev = sol.devices.lcd1602;
    this._lcdOk = lcdDev.ok;
    this._lcdPowered = lcdDev.powered;
    this._lcdSclHdr = lcdDev.pins.scl ? (HEADER_TO_IDX[lcdDev.pins.scl.header] ?? -1) : -1;
    this._lcdSclBit = lcdDev.pins.scl ? lcdDev.pins.scl.bit : 0;
    this._lcdSdaHdr = lcdDev.pins.sda ? (HEADER_TO_IDX[lcdDev.pins.sda.header] ?? -1) : -1;
    this._lcdSdaBit = lcdDev.pins.sda ? lcdDev.pins.sda.bit : 0;
    this._lcdSdaHeader = lcdDev.pins.sda ? lcdDev.pins.sda.header : null;
    this._lcdLastAckDrive = -1;
    if (!this._lcdOk) {
      this._lcdPrevScl = -1;
      this._lcdPrevSda = -1;
    }

    return sol;
  }

  /**
   * Selects virtual INMP441 microphone signal source.
   * @param {'voice_burst'|'sine440'|'sine1k'|'custom_pcm'|'live_mic'} mode
   */
  setMicSource(mode) {
    if (
      mode === 'voice_burst' ||
      mode === 'sine440' ||
      mode === 'sine1k' ||
      mode === 'custom_pcm' ||
      mode === 'live_mic'
    ) {
      this._micSource = mode;
      if (mode === 'custom_pcm') {
        this._customClipPos = 0;
      }
    }
  }

  /**
   * Pushes external normalized float PCM samples (`-1.0 .. +1.0`) from a live browser
   * microphone stream or decoded `.wav`/`.mp3` file.
   *
   * @param {Float32Array|number[]} samples
   * @param {'live_mic'|'custom_pcm'|null} [modeOverride=null]
   */
  pushExternalMicSamples(samples, modeOverride = null) {
    if (!samples || samples.length === 0) return;

    if (modeOverride === 'custom_pcm' || modeOverride === 'live_mic') {
      this._micSource = modeOverride;
    }

    if (this._micSource === 'custom_pcm') {
      // Store full uploaded audio clip for seamless looping
      const clip = new Float32Array(samples.length);
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        clip[i] = s > 1 ? 1 : (s < -1 ? -1 : s);
      }
      this._customClip = clip;
      this._customClipPos = 0;
      return;
    }

    if (this._micSource === 'live_mic') {
      // Low-latency real-time live microphone chunk with gentle soft-clipping preamp (tanh(2.4x))
      const len = samples.length;
      const chunk = new Float32Array(len);
      let blockPeak = 0;
      for (let i = 0; i < len; i++) {
        const raw = Number(samples[i]) || 0;
        const preamped = Math.tanh(raw * 2.4);
        chunk[i] = preamped;
        const absVal = preamped < 0 ? -preamped : preamped;
        if (absVal > blockPeak) blockPeak = absVal;
      }
      this._liveMicChunk = chunk;
      this._liveMicChunkPos = 0;
      this._liveMicPeak = blockPeak > this._liveMicPeak
        ? blockPeak
        : (this._liveMicPeak * 0.7 + blockPeak * 0.3);
      this._liveMicLastPushMs = Date.now();

      // Update _micLevel immediately so INMP441 VU responds even at lower simulation frame rates
      const smoothed = this._micLevel * 0.65 + blockPeak * 0.35;
      this._micLevel = blockPeak > smoothed ? blockPeak : smoothed;

      // Also feed FIFO ring as secondary fallback
      const ring = this._micRing;
      let w = this._micRingWrite;
      let count = this._micRingCount;
      for (let i = 0; i < len; i++) {
        ring[w] = chunk[i];
        w = (w + 1) & (MIC_RING_CAPACITY - 1);
        if (count < MIC_RING_CAPACITY) {
          count++;
        } else {
          this._micRingRead = (this._micRingRead + 1) & (MIC_RING_CAPACITY - 1);
        }
      }
      this._micRingWrite = w;
      this._micRingCount = count;
      return;
    }

    // Stream into FIFO ring buffer (for pre-buffered custom samples)
    const ring = this._micRing;
    let w = this._micRingWrite;
    let count = this._micRingCount;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      ring[w] = s > 1 ? 1 : (s < -1 ? -1 : s);
      w = (w + 1) & (MIC_RING_CAPACITY - 1);
      if (count < MIC_RING_CAPACITY) {
        count++;
      } else {
        this._micRingRead = (this._micRingRead + 1) & (MIC_RING_CAPACITY - 1);
      }
    }
    this._micRingWrite = w;
    this._micRingCount = count;
  }

  /**
   * Generates the next 24-bit two's-complement PCM sample for INMP441.
   */
  _nextMicSample24() {
    const n = this._micSampleIndex++;
    let sampleFloat = 0;

    if (this._micSource === 'sine440') {
      // Slight non-zero initial phase offset so sample 0 is immediately non-zero
      sampleFloat = 0.78 * Math.sin(TWO_PI * (440 / AUDIO_SR) * (n + 4));
    } else if (this._micSource === 'sine1k') {
      sampleFloat = 0.78 * Math.sin(TWO_PI * (1000 / AUDIO_SR) * (n + 2));
    } else if (this._micSource === 'custom_pcm') {
      if (this._customClip && this._customClip.length > 0) {
        sampleFloat = this._customClip[this._customClipPos];
        this._customClipPos++;
        if (this._customClipPos >= this._customClip.length) this._customClipPos = 0;
      } else if (this._micRingCount > 0) {
        sampleFloat = this._micRing[this._micRingRead];
        this._micRingRead = (this._micRingRead + 1) & (MIC_RING_CAPACITY - 1);
        this._micRingCount--;
      } else {
        sampleFloat = 0;
      }
    } else if (this._micSource === 'live_mic') {
      if (
        this._liveMicChunk &&
        this._liveMicChunk.length > 0 &&
        (Date.now() - this._liveMicLastPushMs) < 350
      ) {
        sampleFloat = this._liveMicChunk[this._liveMicChunkPos % this._liveMicChunk.length];
        this._liveMicChunkPos = (this._liveMicChunkPos + 1) % this._liveMicChunk.length;
      } else if (this._micRingCount > 0) {
        sampleFloat = this._micRing[this._micRingRead];
        this._micRingRead = (this._micRingRead + 1) & (MIC_RING_CAPACITY - 1);
        this._micRingCount--;
        this._liveMicPeak *= 0.92;
      } else {
        sampleFloat = 0;
        this._liveMicPeak *= 0.85;
      }
    } else {
      // 'voice_burst': lively speech-formant harmonic burst (active immediately at n=0)
      const t = (n + 8) / AUDIO_SR;
      // 1.2s cadence: 0.85s active speech syllable bursts + 0.35s quiet breath
      const cyclePos = t % 1.2;
      let env = 0.04;
      if (cyclePos < 0.85) {
        const syllable = 0.62 + 0.38 * Math.sin(TWO_PI * 3.5 * cyclePos + 0.6);
        env = 0.78 * syllable;
      }
      const f0 = 195 + 28 * Math.sin(TWO_PI * 1.8 * t);
      const carrier =
        0.58 * Math.sin(TWO_PI * f0 * t) +
        0.28 * Math.sin(TWO_PI * (f0 * 2.0) * t + 0.4) +
        0.14 * Math.sin(TWO_PI * (f0 * 3.0) * t + 1.1);
      sampleFloat = env * carrier;
    }

    if (sampleFloat > 1) sampleFloat = 1;
    else if (sampleFloat < -1) sampleFloat = -1;

    const absVal = sampleFloat < 0 ? -sampleFloat : sampleFloat;
    this._micLevel = this._micLevel * 0.85 + absVal * 0.15;
    if (absVal > this._micLevel) this._micLevel = absVal;

    const int24 = (Math.round(sampleFloat * 8388607) & 0xffffff) >>> 0;
    this._micSample24 = int24;
    return int24;
  }

  /**
   * Pushes one normalized mono audio sample (`-1.0 .. +1.0`) to the speaker playback
   * ring buffer and oscilloscope waveform buffer.
   */
  _pushSpeakerSample(sampleFloat) {
    const clamped = sampleFloat > 1 ? 1 : (sampleFloat < -1 ? -1 : sampleFloat);

    // Playback FIFO ring (capacity 8192)
    this._spkRing[this._spkRingWrite] = clamped;
    this._spkRingWrite = (this._spkRingWrite + 1) & (SPK_RING_CAPACITY - 1);
    if (this._spkRingCount < SPK_RING_CAPACITY) {
      this._spkRingCount++;
    } else {
      this._spkRingRead = (this._spkRingRead + 1) & (SPK_RING_CAPACITY - 1);
    }

    // 128-sample oscilloscope ring
    this._spkWave[this._spkWavePos] = clamped;
    this._spkWavePos = (this._spkWavePos + 1) & (WAVEFORM_LEN - 1);

    // Fast RMS envelope tracker
    const sq = clamped * clamped;
    this._spkRmsSq = this._spkRmsSq * 0.88 + sq * 0.12;
    const rms = Math.sqrt(this._spkRmsSq);
    const absVal = clamped < 0 ? -clamped : clamped;
    // Blend RMS with instant response so even 1-frame bursts register clearly
    const level = rms > absVal * 0.707 ? rms : absVal * 0.707;
    this._spkLevel = level > 1 ? 1 : level;
  }

  /**
   * Ultra-fast zero-allocation cycle callback invoked by `Basys3JitSimulator`
   * whenever any Pmod output pin changes.
   *
   * @param {{ JA?: number, JB?: number, JC?: number }} pmodOutMasks
   * @param {(header: string, bit: number, val: number) => void} setPmodInputBit
   * @param {number} [cycle]
   */
  onPmodEdge(pmodOutMasks, setPmodInputBit, cycle = 0) {
    if (!pmodOutMasks) return;
    const m0 = (pmodOutMasks.JA | 0) & 0xff;
    const m1 = (pmodOutMasks.JB | 0) & 0xff;
    const m2 = (pmodOutMasks.JC | 0) & 0xff;

    // ------------------------------------------------------------------------
    // 1. INMP441 I2S MEMS Microphone (Philips 24-bit in 32-bit slot)
    // ------------------------------------------------------------------------
    if (this._micSdHeader !== null && setPmodInputBit) {
      if (this._micSwapped && this._micPowered && !this._psuShortCircuit) {
        // Real hardware symptom from guide Section 8: SCK/WS swapped -> SD stuck HIGH (saturates LED0..6)
        if (this._micLastDrivenBit !== 1) {
          this._micLastDrivenBit = 1;
          setPmodInputBit(this._micSdHeader, this._micSdBit, 1);
        }
        this._micSample24 = 0xffffff;
        this._micLevel = 1.0;
        this._micChannel = 'ERR';
      } else if (!this._micOk) {
        // Unpowered / disconnected -> FPGA internal pull-down keeps SD = 0 (LED0..6 off)
        if (this._micLastDrivenBit !== 0) {
          this._micLastDrivenBit = 0;
          setPmodInputBit(this._micSdHeader, this._micSdBit, 0);
        }
      } else {
        const sckMask = this._micSckHdr === 0 ? m0 : (this._micSckHdr === 1 ? m1 : m2);
        const wsMask  = this._micWsHdr  === 0 ? m0 : (this._micWsHdr  === 1 ? m1 : m2);
        const sck = (sckMask >>> this._micSckBit) & 1;
        const ws  = (wsMask  >>> this._micWsBit)  & 1;

        let lrVal = this._micLrConst;
        if (this._micLrHdr >= 0) {
          const lrMask = this._micLrHdr === 0 ? m0 : (this._micLrHdr === 1 ? m1 : m2);
          lrVal = (lrMask >>> this._micLrBit) & 1;
        }
        this._micChannel = lrVal ? 'R' : 'L';

        // Initial startup edge: latch first slot immediately
        if (this._micPrevWs === -1) {
          this._micPrevWs = ws;
          this._micPrevSck = sck;
          this._micActiveSlot = (ws === lrVal);
          if (this._micActiveSlot) {
            this._micShiftWord = this._nextMicSample24();
            this._micFrameCount++;
          } else {
            this._micShiftWord = 0;
          }
          // If starting in SCK low phase, delay bit (0) is already presented on SD
          this._micBitIdx = sck === 0 ? 1 : 0;
          if (this._micLastDrivenBit !== 0) {
            this._micLastDrivenBit = 0;
            setPmodInputBit(this._micSdHeader, this._micSdBit, 0);
          }
        } else {
          const sckFalling = (this._micPrevSck === 1 && sck === 0);
          const wsChanged  = (ws !== this._micPrevWs);

          if (wsChanged) {
            this._micActiveSlot = (ws === lrVal);
            if (this._micActiveSlot) {
              this._micShiftWord = this._nextMicSample24();
              this._micFrameCount++;
            } else {
              this._micShiftWord = 0;
            }
            if (sckFalling) {
              // Simultaneous WS edge + SCK falling edge -> handled right below as bitIdx=0
              this._micBitIdx = 0;
            } else if (sck === 0) {
              // WS changed while SCK already LOW -> present Philips 1-SCK delay bit (0) now
              this._micBitIdx = 1;
              if (this._micLastDrivenBit !== 0) {
                this._micLastDrivenBit = 0;
                setPmodInputBit(this._micSdHeader, this._micSdBit, 0);
              }
            } else {
              // WS changed while SCK HIGH -> next falling edge outputs delay bit (0)
              this._micBitIdx = 0;
              if (this._micLastDrivenBit !== 0) {
                this._micLastDrivenBit = 0;
                setPmodInputBit(this._micSdHeader, this._micSdBit, 0);
              }
            }
          }

          if (sckFalling) {
            let outBit = 0;
            const idx = this._micBitIdx;
            if (idx === 0) {
              // 1-SCK Philips I2S MSB delay slot
              outBit = 0;
            } else if (idx >= 1 && idx <= 24) {
              outBit = this._micActiveSlot ? ((this._micShiftWord >>> (24 - idx)) & 1) : 0;
            } else {
              outBit = 0;
            }
            this._micBitIdx = idx + 1;

            if (outBit !== this._micLastDrivenBit) {
              this._micLastDrivenBit = outBit;
              setPmodInputBit(this._micSdHeader, this._micSdBit, outBit);
            }
          }

          this._micPrevSck = sck;
          this._micPrevWs = ws;
        }
      }
    }

    // ------------------------------------------------------------------------
    // 2. MAX98357A Class-D I2S Amplifier + 8Ω Speaker
    // ------------------------------------------------------------------------
    if (this._ampOk) {
      const bclkMask = this._ampBclkHdr === 0 ? m0 : (this._ampBclkHdr === 1 ? m1 : m2);
      const lrcMask  = this._ampLrcHdr  === 0 ? m0 : (this._ampLrcHdr  === 1 ? m1 : m2);
      const dinMask  = this._ampDinHdr  === 0 ? m0 : (this._ampDinHdr  === 1 ? m1 : m2);

      const bclk = (bclkMask >>> this._ampBclkBit) & 1;
      const lrc  = (lrcMask  >>> this._ampLrcBit)  & 1;
      const din  = (dinMask  >>> this._ampDinBit)  & 1;

      let sdMuted = false;
      if (this._ampSdHdr >= 0) {
        const sdMask = this._ampSdHdr === 0 ? m0 : (this._ampSdHdr === 1 ? m1 : m2);
        sdMuted = ((sdMask >>> this._ampSdBit) & 1) === 0;
      }
      this._ampMuted = sdMuted;

      if (this._ampPrevLrc === -1) {
        this._ampPrevLrc = lrc;
        this._ampPrevBclk = bclk;
        this._ampBitIdx = 0;
        this._ampShiftReg = 0;
      } else {
        const lrcChanged = (lrc !== this._ampPrevLrc);
        const bclkRising = (this._ampPrevBclk === 0 && bclk === 1);

        if (lrcChanged) {
          // Finalize completed slot
          if (this._ampBitIdx > 1) {
            // Align word to 24 bits if fewer than 24 data bits were clocked (e.g. 16-bit I2S)
            const dataBits = this._ampBitIdx - 1;
            let word24 = this._ampShiftReg & 0xffffff;
            if (dataBits < 24) {
              word24 = (word24 << (24 - dataBits)) & 0xffffff;
            }
            if (sdMuted) {
              this._spkLevel *= 0.7;
              this._spkRmsSq *= 0.5;
            } else {
              const signed24 = (word24 & 0x800000) ? (word24 | ~0xffffff) : word24;
              const fSample = signed24 / 8388608.0;

              if (this._ampPrevLrc === 0) {
                // Left slot finished
                this._spkLastLeft = fSample;
                this._spkSample24 = word24;
                this._spkFrameCount++;
                const mono = this._spkHasRight ? (fSample + this._spkLastRight) * 0.5 : fSample;
                this._pushSpeakerSample(mono);
              } else {
                // Right slot finished
                this._spkLastRight = fSample;
                if (word24 !== 0) {
                  this._spkHasRight = true;
                  this._spkSample24 = word24;
                  this._spkFrameCount++;
                  const mono = (this._spkLastLeft !== 0) ? (this._spkLastLeft + fSample) * 0.5 : fSample;
                  this._pushSpeakerSample(mono);
                } else {
                  this._spkHasRight = false;
                }
              }
            }
          }
          this._ampBitIdx = 0;
          this._ampShiftReg = 0;
        }

        if (bclkRising) {
          const idx = this._ampBitIdx;
          if (idx === 0) {
            // Skip 1-BCLK Philips I2S delay bit
          } else if (idx >= 1 && idx <= 24) {
            this._ampShiftReg = ((this._ampShiftReg << 1) | din) & 0xffffff;
          }
          this._ampBitIdx = idx + 1;
        }

        this._ampPrevLrc = lrc;
        this._ampPrevBclk = bclk;
      }
    }

    // ------------------------------------------------------------------------
    // 3. LCD1602 I2C (PCF8574 @ 0x27 / 0x3F) with real open-drain ACK drive
    // ------------------------------------------------------------------------
    if (this._lcdOk) {
      const sclMask = this._lcdSclHdr === 0 ? m0 : (this._lcdSclHdr === 1 ? m1 : m2);
      const sdaMask = this._lcdSdaHdr === 0 ? m0 : (this._lcdSdaHdr === 1 ? m1 : m2);
      const scl = (sclMask >>> this._lcdSclBit) & 1;
      const sda = (sdaMask >>> this._lcdSdaBit) & 1;
      if (scl !== this._lcdPrevScl || sda !== this._lcdPrevSda) {
        this._lcdPrevScl = scl;
        this._lcdPrevSda = sda;
        this.lcd.feedI2cPins(scl, sda);
      }
      if (this._lcdSdaHeader && setPmodInputBit) {
        const wantSda = this.lcd.sdaAckLow ? 0 : 1;
        if (wantSda !== this._lcdLastAckDrive) {
          this._lcdLastAckDrive = wantSda;
          setPmodInputBit(this._lcdSdaHeader, this._lcdSdaBit, wantSda);
        }
      }
    } else if (this._lcdSdaHeader && setPmodInputBit) {
      // Disconnected/unpowered LCD1602 leaves open-drain pull-up HIGH (NACK)
      if (this._lcdLastAckDrive !== 1) {
        this._lcdLastAckDrive = 1;
        setPmodInputBit(this._lcdSdaHeader, this._lcdSdaBit, 1);
      }
    }

    void cycle;
  }

  /**
   * Streams two 16-character ASCII rows into the Breadboard LCD1602 over genuine
   * bit-banged I2C (PCF8574 @ 0x27, HD44780 4-bit nibbles).
   *
   * Strictly hardware-gated: returns `false` unless LCD1602 has valid 3.3V power,
   * Basys 3 GND, distinct SCL/SDA wires, and zero short circuits (`this._lcdOk`).
   *
   * @param {string} line0
   * @param {string} line1
   * @returns {boolean}
   */
  writeHostLcdText(line0 = '', line1 = '') {
    if (!this._lcdOk || !this.lcd) return false;

    const sendI2cByte = (byteVal) => {
      const b = byteVal & 0xff;
      for (let bit = 7; bit >= 0; bit--) {
        const d = (b >>> bit) & 1;
        this.lcd.feedI2cPins(0, d);
        this.lcd.feedI2cPins(1, d);
        this.lcd.feedI2cPins(0, d);
      }
      // 9th clock ACK cycle
      this.lcd.feedI2cPins(0, 0);
      this.lcd.feedI2cPins(1, 0);
      this.lcd.feedI2cPins(0, 0);
    };

    const sendHd44780 = (val, rs) => {
      const bl = this.circuit.lcdBacklightJumper ? 0x08 : 0x00;
      const hi = val & 0xf0;
      const lo = (val << 4) & 0xf0;
      sendI2cByte(hi | bl | 0x04 | (rs ? 1 : 0));
      sendI2cByte(hi | bl | (rs ? 1 : 0));
      sendI2cByte(lo | bl | 0x04 | (rs ? 1 : 0));
      sendI2cByte(lo | bl | (rs ? 1 : 0));
    };

    const r0 = String(line0 ?? '').slice(0, 16).padEnd(16, ' ');
    const r1 = String(line1 ?? '').slice(0, 16).padEnd(16, ' ');

    // Align nibble phase cleanly & generate genuine I2C START -> 0x4E (0x27 write)
    this.lcd._expectLowNibble = false;
    this.lcd.feedI2cPins(1, 1);
    this.lcd.feedI2cPins(1, 0); // START
    this.lcd.feedI2cPins(0, 0);

    sendI2cByte(0x27 << 1); // 0x4E = PCF8574 @ 0x27 Write
    sendHd44780(0x0c, 0);   // Display ON, cursor OFF
    sendHd44780(0x01, 0);   // Clear Display
    sendHd44780(0x80, 0);   // DDRAM Row 0, Col 0
    for (let i = 0; i < 16; i++) {
      const code = r0.charCodeAt(i);
      sendHd44780((code >= 0x20 && code <= 0x7e) ? code : 0x20, 1);
    }
    sendHd44780(0xc0, 0);   // DDRAM Row 1, Col 0
    for (let i = 0; i < 16; i++) {
      const code = r1.charCodeAt(i);
      sendHd44780((code >= 0x20 && code <= 0x7e) ? code : 0x20, 1);
    }

    // I2C STOP: SDA rises 0 -> 1 while SCL HIGH
    this.lcd.feedI2cPins(0, 0);
    this.lcd.feedI2cPins(1, 0);
    this.lcd.feedI2cPins(1, 1);
    return true;
  }

  /**
   * Pops up to `maxSamples` decoded speaker PCM float samples (`-1.0 .. +1.0`)
   * for Web Audio playback.
   *
   * @param {number} [maxSamples=2048]
   * @returns {Float32Array}
   */
  popSpeakerAudioBuffer(maxSamples = 2048) {
    const n = Math.min(this._spkRingCount, Math.max(0, maxSamples | 0));
    const out = new Float32Array(n);
    if (n === 0) return out;

    const ring = this._spkRing;
    let r = this._spkRingRead;
    for (let i = 0; i < n; i++) {
      out[i] = ring[r];
      r = (r + 1) & (SPK_RING_CAPACITY - 1);
    }
    this._spkRingRead = r;
    this._spkRingCount -= n;
    return out;
  }

  /**
   * Returns a live telemetry snapshot for the breadboard UI, oscilloscope,
   * 5V PSU ammeter, and virtual LCD1602 bezel.
   */
  getTelemetry() {
    // Reconstruct chronological 128-sample waveform (oldest -> newest)
    const wave = new Float32Array(WAVEFORM_LEN);
    const pos = this._spkWavePos;
    for (let i = 0; i < WAVEFORM_LEN; i++) {
      wave[i] = this._spkWave[(pos + i) & (WAVEFORM_LEN - 1)];
    }

    let psuCurrentMa = 0;
    if (this._psuEnabled) {
      if (this._psuShortCircuit) {
        psuCurrentMa = 2500; // Over-current protection tripped
      } else if (this._ampPowered) {
        if (this._ampMuted || !this._ampOk) {
          psuCurrentMa = 12; // Quiescent / standby draw
        } else {
          psuCurrentMa = 12 + Math.min(1, this._spkLevel) * 280;
        }
      }
    }

    return {
      micSource: this._micSource,
      liveMicActive:
        this._micSource === 'live_mic' &&
        Boolean(this._liveMicChunk) &&
        (Date.now() - this._liveMicLastPushMs) < 400,
      liveMicPeak: this._liveMicPeak,
      micLevel: this._micLevel,
      micChannel: this._micChannel,
      micSampleHex: formatHex24(this._micSample24),
      micFrameCount: this._micFrameCount,
      spkLevel: this._spkLevel,
      spkSampleHex: formatHex24(this._spkSample24),
      spkFrameCount: this._spkFrameCount,
      spkBufferedSamples: this._spkRingCount,
      sampleRate: AUDIO_SR,
      spkWaveform: wave,
      psuCurrentMa: Math.round(psuCurrentMa * 10) / 10,
      lcdLines: this._lcdPowered ? this.lcd.getLines() : BLANK_LCD_LINES.slice(),
      lcdFrames: this.lcd.frameCount,
      lcdBacklight: Boolean(this.circuit.lcdBacklightJumper && this._lcdPowered),
      lcdContrast: this.circuit.lcdContrast,
    };
  }
}
