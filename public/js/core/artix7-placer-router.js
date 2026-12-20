/**
 * WEBverilog.FPGA — Authentic AMD Artix-7 (xc7a35tcpg236-1) 3-Stage Place & Route Engine
 * Target Device: Digilent Basys 3 — Artix-7 xc7a35tcpg236-1 (Speed Grade -1)
 *
 * Stages:
 *   1. opt_design   — Netlist extraction, hierarchy flattening, dead/constant cleanup
 *   2. place_design — Authentic Basys 3 I/O Bank IOB mapping (with non-blocking temporary
 *                     auto-placement for unconstrained ports), BUFG clock spine placement,
 *                     BRAM/DSP column placement, and force-clustered SLICE/BEL packing
 *   3. route_design — Manhattan orthogonal net router, Post-Route STA with critical path,
 *                     Clock Network & derived clock detection, Clock Interaction Matrix (CDC),
 *                     Vivado Methodology diagnostics, Artix-7 Utilization & Power analysis.
 *
 * Universal ES Module (Zero DOM dependency — runs identically in Browser & Node.js).
 */

import {
  BASYS3_PART,
  BASYS3_PINS,
  PIN_BY_PACKAGE,
  parseXdc,
  expandTopPortBits
} from './basys3-db.js';

// ============================================================================
// 1. AUTHENTIC ARTIX-7 xc7a35tcpg236-1 DIE ARCHITECTURE SPECIFICATION
// ============================================================================

const DIE_WIDTH = 1000;
const DIE_HEIGHT = 1200;
const DIE_MARGIN = { left: 28, right: 28, top: 28, bottom: 28 };

// Active interior geometry
const ACTIVE_LEFT = DIE_MARGIN.left;
const ACTIVE_RIGHT = DIE_WIDTH - DIE_MARGIN.right;
const ACTIVE_TOP = DIE_MARGIN.top;
const ACTIVE_BOTTOM = DIE_HEIGHT - DIE_MARGIN.bottom;
const ACTIVE_W = ACTIVE_RIGHT - ACTIVE_LEFT; // 944
const ACTIVE_H = ACTIVE_BOTTOM - ACTIVE_TOP; // 1144

const SPINE_X = DIE_WIDTH / 2; // 500
const SPINE_W = 32;            // x: 484..516
const IOB_COL_W = 34;          // left: 32..66, right: 934..968

const LEFT_IOB_X = ACTIVE_LEFT + 4;                // 32..66
const RIGHT_IOB_X = ACTIVE_RIGHT - 4 - IOB_COL_W;  // 934..968

const LEFT_FABRIC_X0 = LEFT_IOB_X + IOB_COL_W + 8;   // 74
const LEFT_FABRIC_X1 = SPINE_X - SPINE_W / 2 - 6;    // 478
const RIGHT_FABRIC_X0 = SPINE_X + SPINE_W / 2 + 6;   // 522
const RIGHT_FABRIC_X1 = RIGHT_IOB_X - 8;             // 926

const ROW_H = ACTIVE_H / 3;
const HALF_W = ACTIVE_W / 2;

export const ARTIX7_DIE_SPEC = {
  part: 'xc7a35tcpg236-1',
  device: 'xc7a35t',
  family: 'Artix-7',
  package: 'cpg236',
  speedGrade: '-1',
  width: DIE_WIDTH,
  height: DIE_HEIGHT,
  margin: DIE_MARGIN,
  activeBounds: {
    x: ACTIVE_LEFT,
    y: ACTIVE_TOP,
    w: ACTIVE_W,
    h: ACTIVE_H
  },
  sliceGrid: {
    cols: 66,  // SLICE_X0..65
    rows: 150, // SLICE_Y0..149
    leftCols: [0, 32],
    rightCols: [33, 65],
    leftFabric: { x0: LEFT_FABRIC_X0, x1: LEFT_FABRIC_X1 },
    rightFabric: { x0: RIGHT_FABRIC_X0, x1: RIGHT_FABRIC_X1 },
    yTop: ACTIVE_TOP + 8,
    yBottom: ACTIVE_BOTTOM - 8,
    lutBels: ['A6LUT', 'B6LUT', 'C6LUT', 'D6LUT'],
    ffBels: ['AFF', 'BFF', 'CFF', 'DFF'],
    muxBels: ['F7AMUX', 'F7BMUX', 'F8MUX']
  },
  // 2 cols x 3 rows Clock Regions (Y2 top, Y1 middle, Y0 bottom)
  clockRegions: [
    {
      name: 'X0Y2',
      col: 0,
      row: 2,
      color: '#60a5fa',
      x: ACTIVE_LEFT,
      y: ACTIVE_TOP,
      w: HALF_W,
      h: ROW_H,
      sliceX: [0, 32],
      sliceY: [100, 149],
      iobSide: 'left',
      banks: [16]
    },
    {
      name: 'X1Y2',
      col: 1,
      row: 2,
      color: '#a78bfa',
      x: ACTIVE_LEFT + HALF_W,
      y: ACTIVE_TOP,
      w: HALF_W,
      h: ROW_H,
      sliceX: [33, 65],
      sliceY: [100, 149],
      iobSide: 'right',
      banks: [34]
    },
    {
      name: 'X0Y1',
      col: 0,
      row: 1,
      color: '#3b82f6',
      x: ACTIVE_LEFT,
      y: ACTIVE_TOP + ROW_H,
      w: HALF_W,
      h: ROW_H,
      sliceX: [0, 32],
      sliceY: [50, 99],
      iobSide: 'left',
      banks: [14]
    },
    {
      name: 'X1Y1',
      col: 1,
      row: 1,
      color: '#d946ef',
      x: ACTIVE_LEFT + HALF_W,
      y: ACTIVE_TOP + ROW_H,
      w: HALF_W,
      h: ROW_H,
      sliceX: [33, 65],
      sliceY: [50, 99],
      iobSide: 'right',
      banks: [34]
    },
    {
      name: 'X0Y0',
      col: 0,
      row: 0,
      color: '#e5989b',
      x: ACTIVE_LEFT,
      y: ACTIVE_TOP + ROW_H * 2,
      w: HALF_W,
      h: ROW_H,
      sliceX: [0, 32],
      sliceY: [0, 49],
      iobSide: 'left',
      banks: [14]
    },
    {
      name: 'X1Y0',
      col: 1,
      row: 0,
      color: '#2dd4bf',
      x: ACTIVE_LEFT + HALF_W,
      y: ACTIVE_TOP + ROW_H * 2,
      w: HALF_W,
      h: ROW_H,
      sliceX: [33, 65],
      sliceY: [0, 49],
      iobSide: 'right',
      banks: [35]
    }
  ],
  ioBanks: [
    {
      bank: 14,
      side: 'left',
      iobX: 0,
      iobYMin: 0,
      iobYMax: 99,
      x: LEFT_IOB_X,
      y: ACTIVE_TOP + ROW_H,
      w: IOB_COL_W,
      h: ROW_H * 2,
      clockRegions: ['X0Y0', 'X0Y1'],
      label: 'BANK 14'
    },
    {
      bank: 16,
      side: 'left',
      iobX: 0,
      iobYMin: 100,
      iobYMax: 149,
      x: LEFT_IOB_X,
      y: ACTIVE_TOP,
      w: IOB_COL_W,
      h: ROW_H,
      clockRegions: ['X0Y2'],
      label: 'BANK 16'
    },
    {
      bank: 34,
      side: 'right',
      iobX: 1,
      iobYMin: 50,
      iobYMax: 149,
      x: RIGHT_IOB_X,
      y: ACTIVE_TOP,
      w: IOB_COL_W,
      h: ROW_H * 2,
      clockRegions: ['X1Y1', 'X1Y2'],
      label: 'BANK 34'
    },
    {
      bank: 35,
      side: 'right',
      iobX: 1,
      iobYMin: 0,
      iobYMax: 49,
      x: RIGHT_IOB_X,
      y: ACTIVE_TOP + ROW_H * 2,
      w: IOB_COL_W,
      h: ROW_H,
      clockRegions: ['X1Y0'],
      label: 'BANK 35'
    }
  ],
  clockSpine: {
    x: SPINE_X - SPINE_W / 2,
    y: ACTIVE_TOP,
    w: SPINE_W,
    h: ACTIVE_H,
    centerX: SPINE_X,
    bufgCount: 32,
    mmcmSites: [
      { loc: 'MMCME2_ADV_X0Y0', x: SPINE_X - 24, y: ACTIVE_TOP + ROW_H * 2.5, clockRegion: 'X0Y0' },
      { loc: 'MMCME2_ADV_X0Y1', x: SPINE_X - 24, y: ACTIVE_TOP + ROW_H * 1.5, clockRegion: 'X0Y1' },
      { loc: 'MMCME2_ADV_X0Y2', x: SPINE_X - 24, y: ACTIVE_TOP + ROW_H * 0.5, clockRegion: 'X0Y2' },
      { loc: 'MMCME2_ADV_X1Y0', x: SPINE_X + 24, y: ACTIVE_TOP + ROW_H * 2.5, clockRegion: 'X1Y0' },
      { loc: 'MMCME2_ADV_X1Y1', x: SPINE_X + 24, y: ACTIVE_TOP + ROW_H * 1.5, clockRegion: 'X1Y1' }
    ]
  },
  bramColumns: [
    { col: 0, x: 196, w: 18, rows: 30, sliceColGap: 10 },
    { col: 1, x: 374, w: 18, rows: 30, sliceColGap: 24 },
    { col: 2, x: 706, w: 18, rows: 30, sliceColGap: 47 }
  ],
  dspColumns: [
    { col: 0, x: 268, w: 16, rows: 30, sliceColGap: 16 },
    { col: 1, x: 618, w: 16, rows: 30, sliceColGap: 40 },
    { col: 2, x: 818, w: 16, rows: 30, sliceColGap: 56 }
  ],
  capacities: {
    sliceLuts: 20800,
    lutAsLogic: 20800,
    lutAsMemory: 9600,
    sliceRegisters: 41600,
    slices: 5200,
    f7Muxes: 16300,
    f8Muxes: 8150,
    carry4: 5200,
    bramTile: 50,
    bram18: 100,
    dsp: 90,
    bondedIob: 106,
    bufgctrl: 32,
    mmcm: 5
  }
};

// ============================================================================
// 2. COORDINATE MAPPING HELPERS
// ============================================================================

export function getClockRegionForSlice(sliceX, sliceY) {
  const col = sliceX <= 32 ? 0 : 1;
  const row = sliceY < 50 ? 0 : sliceY < 100 ? 1 : 2;
  return `X${col}Y${row}`;
}

export function getClockRegionForCoords(x, y) {
  const col = x < SPINE_X ? 0 : 1;
  const relY = Math.max(0, Math.min(ACTIVE_H - 0.001, y - ACTIVE_TOP));
  const rowFromTop = Math.min(2, Math.floor(relY / ROW_H));
  const row = 2 - rowFromTop;
  return `X${col}Y${row}`;
}

export function sliceToDieCoords(sliceX, sliceY) {
  const clampedX = Math.max(0, Math.min(65, Math.round(sliceX)));
  const clampedY = Math.max(0, Math.min(149, Math.round(sliceY)));
  let x;
  if (clampedX <= 32) {
    const t = clampedX / 32;
    x = LEFT_FABRIC_X0 + t * (LEFT_FABRIC_X1 - LEFT_FABRIC_X0);
  } else {
    const t = (clampedX - 33) / 32;
    x = RIGHT_FABRIC_X0 + t * (RIGHT_FABRIC_X1 - RIGHT_FABRIC_X0);
  }
  const yTop = ARTIX7_DIE_SPEC.sliceGrid.yTop;
  const yBot = ARTIX7_DIE_SPEC.sliceGrid.yBottom;
  const y = yBot - (clampedY / 149) * (yBot - yTop);
  return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
}

export function dieCoordsToSlice(x, y) {
  let sliceX;
  if (x < SPINE_X) {
    const t = Math.max(0, Math.min(1, (x - LEFT_FABRIC_X0) / (LEFT_FABRIC_X1 - LEFT_FABRIC_X0)));
    sliceX = Math.round(t * 32);
  } else {
    const t = Math.max(0, Math.min(1, (x - RIGHT_FABRIC_X0) / (RIGHT_FABRIC_X1 - RIGHT_FABRIC_X0)));
    sliceX = 33 + Math.round(t * 32);
  }
  const yTop = ARTIX7_DIE_SPEC.sliceGrid.yTop;
  const yBot = ARTIX7_DIE_SPEC.sliceGrid.yBottom;
  const ty = Math.max(0, Math.min(1, (yBot - y) / (yBot - yTop)));
  const sliceY = Math.round(ty * 149);
  return { sliceX, sliceY };
}

function iobToDieCoords(iobX, iobY) {
  const clampedY = Math.max(0, Math.min(149, Math.round(iobY)));
  const x = iobX === 0 ? LEFT_IOB_X + IOB_COL_W / 2 : RIGHT_IOB_X + IOB_COL_W / 2;
  const yTop = ARTIX7_DIE_SPEC.sliceGrid.yTop;
  const yBot = ARTIX7_DIE_SPEC.sliceGrid.yBottom;
  const y = yBot - (clampedY / 149) * (yBot - yTop);
  return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
}

function bufgToDieCoords(bufgY) {
  const clamped = Math.max(0, Math.min(31, bufgY));
  const yTop = ACTIVE_TOP + 24;
  const yBot = ACTIVE_BOTTOM - 24;
  const y = yBot - (clamped / 31) * (yBot - yTop);
  return { x: SPINE_X, y: Number(y.toFixed(2)) };
}

function bramToDieCoords(col, row) {
  const colSpec = ARTIX7_DIE_SPEC.bramColumns[col % ARTIX7_DIE_SPEC.bramColumns.length];
  const clampedRow = Math.max(0, Math.min(29, row));
  const yTop = ACTIVE_TOP + 20;
  const yBot = ACTIVE_BOTTOM - 20;
  const y = yBot - (clampedRow / 29) * (yBot - yTop);
  return { x: colSpec.x + colSpec.w / 2, y: Number(y.toFixed(2)) };
}

function dspToDieCoords(col, row) {
  const colSpec = ARTIX7_DIE_SPEC.dspColumns[col % ARTIX7_DIE_SPEC.dspColumns.length];
  const clampedRow = Math.max(0, Math.min(29, row));
  const yTop = ACTIVE_TOP + 20;
  const yBot = ACTIVE_BOTTOM - 20;
  const y = yBot - (clampedRow / 29) * (yBot - yTop);
  return { x: colSpec.x + colSpec.w / 2, y: Number(y.toFixed(2)) };
}

// ============================================================================
// 3. DETERMINISTIC BASYS 3 PIN -> ARTIX-7 IOB SITE MAP
// ============================================================================

function stableHash(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

const BANK_SPEC_MAP = new Map(ARTIX7_DIE_SPEC.ioBanks.map((b) => [b.bank, b]));

function buildCanonicalBasys3IobMap() {
  const map = new Map();
  const usedPerBank = new Map();

  // Anchor key Basys 3 pins to authentic MRCC/SRCC & physical IOB positions
  const pinnedAnchors = new Map([
    ['W5', { iobX: 1, iobY: 124, bank: 34 }],  // 100 MHz MRCC Bank 34 (X1Y2)
    ['B18', { iobX: 0, iobY: 122, bank: 16 }], // UART RX Bank 16 (X0Y2)
    ['A18', { iobX: 0, iobY: 124, bank: 16 }], // UART TX Bank 16 (X0Y2)
    ['V17', { iobX: 0, iobY: 18, bank: 14 }],  // SW0 Bank 14 (X0Y0)
    ['U16', { iobX: 0, iobY: 56, bank: 14 }],  // LD0 Bank 14 (X0Y1)
    ['U18', { iobX: 0, iobY: 74, bank: 14 }]   // BTNC Bank 14 (X0Y1)
  ]);

  const occupied = new Set();
  for (const [pin, site] of pinnedAnchors.entries()) {
    const key = `${site.iobX}_${site.iobY}`;
    occupied.add(key);
    map.set(pin, {
      ...site,
      loc: `IOB_X${site.iobX}Y${site.iobY}`,
      clockRegion: getClockRegionForSlice(site.iobX === 0 ? 0 : 65, site.iobY)
    });
  }

  for (const entry of BASYS3_PINS) {
    if (map.has(entry.pin)) continue;
    const bankSpec = BANK_SPEC_MAP.get(entry.bank) || BANK_SPEC_MAP.get(14);
    const span = bankSpec.iobYMax - bankSpec.iobYMin + 1;
    const cursor = usedPerBank.get(bankSpec.bank) || 0;
    let chosenY = bankSpec.iobYMin + ((cursor * 2 + 1) % span);
    let safety = 0;
    while (occupied.has(`${bankSpec.iobX}_${chosenY}`) && safety < span) {
      chosenY = bankSpec.iobYMin + ((chosenY - bankSpec.iobYMin + 1) % span);
      safety++;
    }
    occupied.add(`${bankSpec.iobX}_${chosenY}`);
    usedPerBank.set(bankSpec.bank, cursor + 1);
    map.set(entry.pin, {
      iobX: bankSpec.iobX,
      iobY: chosenY,
      bank: bankSpec.bank,
      loc: `IOB_X${bankSpec.iobX}Y${chosenY}`,
      clockRegion: getClockRegionForSlice(bankSpec.iobX === 0 ? 0 : 65, chosenY)
    });
  }

  return map;
}

const BASYS3_IOB_MAP = buildCanonicalBasys3IobMap();

// ============================================================================
// 4. CELL CLASSIFICATION & ARTIX-7 -1 DELAY TABLE
// ============================================================================

const CELL_DELAY_NS = {
  LUT1: 0.124,
  LUT2: 0.124,
  LUT3: 0.124,
  LUT4: 0.124,
  LUT5: 0.148,
  LUT6: 0.152,
  INV: 0.118,
  SRL16E: 0.340,
  SRLC32E: 0.380,
  RAM32X1S: 0.420,
  RAM64X1S: 0.450,
  FDRE: 0.456,
  FDCE: 0.456,
  FDSE: 0.456,
  FDPE: 0.456,
  FDRE_1: 0.456,
  FDCE_1: 0.456,
  FDSE_1: 0.456,
  FDPE_1: 0.456,
  LDCE: 0.512,
  LDPE: 0.512,
  CARRY4: 0.165,
  MUXF7: 0.217,
  MUXF8: 0.228,
  RAMB18E1: 1.850,
  RAMB36E1: 2.040,
  DSP48E1: 2.140,
  BUFG: 0.096,
  BUFGCTRL: 0.096,
  BUFH: 0.088,
  BUFMR: 0.092,
  MMCME2_ADV: 0.120,
  PLLE2_ADV: 0.120,
  IBUF: 0.945,
  OBUF: 2.580,
  IOBUF: 2.610,
  OBUFT: 2.590,
  IBUFDS: 0.980,
  OBUFDS: 2.640
};

function classifyCellType(rawType) {
  const t = String(rawType || '').replace(/^\\/, '');
  if (/^LUT[1-6]$/.test(t) || t === 'INV' || t === '$lut') return 'LUT';
  if (/^(SRL16|SRLC32|RAM32|RAM64|RAM128|RAM256)/.test(t)) return 'LUTRAM';
  if (/^FD(RE|CE|SE|PE)(_1)?$/.test(t) || /^\$_DFF/.test(t) || /^\$_SDFF/.test(t)) return 'FF';
  if (/^LD(CE|PE)(_1)?$/.test(t) || /^\$_DLATCH/.test(t)) return 'LATCH';
  if (t === 'CARRY4') return 'CARRY4';
  if (t === 'MUXF7' || t === 'MUXF8') return 'MUXF';
  if (/^RAMB(18|36)/.test(t)) return 'BRAM';
  if (/^DSP48/.test(t)) return 'DSP';
  if (/^(BUFG|BUFGCTRL|BUFH|BUFMR)$/.test(t)) return 'BUFG';
  if (/^(MMCME2|PLLE2)/.test(t)) return 'MMCM';
  if (/^(IBUF|OBUF|IOBUF|OBUFT|IBUFDS|OBUFDS)$/.test(t)) return 'IOB';
  if (t === 'GND' || t === 'VCC' || t === '$_BUF_') return 'CONST';
  return 'LUT';
}

function getCellInputOutputPins(cell) {
  const portDirs = cell.port_directions || {};
  const conns = cell.connections || {};
  const inputs = [];
  const outputs = [];
  const clockPins = [];

  for (const [pinName, bits] of Object.entries(conns)) {
    const bitArr = Array.isArray(bits) ? bits : [bits];
    const dir = portDirs[pinName];
    const upper = pinName.toUpperCase();

    if (upper === 'C' || upper === 'CLK' || upper === 'G' || upper === 'CLKA' || upper === 'CLKB' || upper === 'CLKIN1') {
      for (const b of bitArr) {
        if (typeof b === 'number') clockPins.push({ pin: pinName, netId: b });
      }
    }

    if (dir === 'output' || (!dir && /^(O|Q|Y|CO|DO|DOA|DOB|DOUT|P|CLKOUT\d*|LOCKED)$/.test(upper))) {
      for (const b of bitArr) {
        if (typeof b === 'number') outputs.push({ pin: pinName, netId: b });
      }
    } else {
      for (const b of bitArr) {
        if (typeof b === 'number') inputs.push({ pin: pinName, netId: b });
      }
    }
  }

  return { inputs, outputs, clockPins };
}

function cleanYosysName(name) {
  return String(name || '').replace(/^\\/, '').trim();
}

function isReadableSignalName(name) {
  if (!name) return false;
  const s = cleanYosysName(name);
  if (!s) return false;
  if (/^\$(auto|abc|techmap|flatten|procdff|procmux|\d+)/i.test(s)) return false;
  if (/^_\d+_/.test(s)) return false;
  return true;
}

// ============================================================================
// 5. STAGE 1: OPT_DESIGN — NETLIST EXTRACTION & HIERARCHY FLATTENING
// ============================================================================

function resolveTopModuleName(xc7Json, requestedTop) {
  const modules = xc7Json?.modules || {};
  const keys = Object.keys(modules);
  if (keys.length === 0) return requestedTop || 'top';
  if (requestedTop && modules[requestedTop]) return requestedTop;
  for (const k of keys) {
    const attrs = modules[k]?.attributes || {};
    if (attrs.top === 1 || attrs.top === '00000000000000000000000000000001' || Number(attrs.top) === 1) {
      return k;
    }
  }
  return keys[0];
}

function deriveTopPortsFromModule(modObj, providedTopPorts) {
  if (Array.isArray(providedTopPorts) && providedTopPorts.length > 0) {
    return providedTopPorts;
  }
  const ports = modObj?.ports || {};
  const list = [];
  for (const [name, p] of Object.entries(ports)) {
    const bits = Array.isArray(p.bits) ? p.bits : [];
    const width = Math.max(1, bits.length);
    list.push({
      name: cleanYosysName(name),
      direction: p.direction || 'input',
      width,
      msb: width - 1,
      lsb: 0
    });
  }
  return list;
}

function stage1OptDesign({ xc7Json, topModule, topPorts }) {
  const modules = xc7Json?.modules || {};
  const resolvedTop = resolveTopModuleName(xc7Json, topModule);
  const topMod = modules[resolvedTop] || null;
  const resolvedPorts = deriveTopPortsFromModule(topMod, topPorts);
  const expandedPortBits = expandTopPortBits(resolvedPorts);

  const cells = [];
  const netNamesById = new Map();
  const portBitByNetId = new Map();
  const portBitToNetId = new Map();
  let constCellsTrimmed = 0;

  if (topMod) {
    // Map top-level port bits to net IDs
    for (const [rawPortName, pDef] of Object.entries(topMod.ports || {})) {
      const baseName = cleanYosysName(rawPortName);
      const bits = Array.isArray(pDef.bits) ? pDef.bits : [];
      const dir = pDef.direction || 'input';
      const meta = resolvedPorts.find((tp) => tp.name === baseName);
      const lsb = meta && typeof meta.lsb === 'number' ? meta.lsb : 0;
      const isVector = bits.length > 1 || (meta && meta.width > 1);

      for (let i = 0; i < bits.length; i++) {
        const netId = bits[i];
        const bitName = isVector ? `${baseName}[${lsb + i}]` : baseName;
        if (typeof netId === 'number') {
          portBitToNetId.set(bitName, netId);
          if (!portBitByNetId.has(netId)) {
            portBitByNetId.set(netId, []);
          }
          portBitByNetId.get(netId).push({
            bitName,
            baseName,
            bitIndex: isVector ? lsb + i : null,
            direction: dir,
            netId
          });
          netNamesById.set(netId, bitName);
        }
      }
    }

    // Collect readable netnames from netnames table
    for (const [rawNetName, nDef] of Object.entries(topMod.netnames || {})) {
      const cleanName = cleanYosysName(rawNetName);
      const bits = Array.isArray(nDef.bits) ? nDef.bits : [];
      const isVec = bits.length > 1;
      for (let i = 0; i < bits.length; i++) {
        const netId = bits[i];
        if (typeof netId !== 'number') continue;
        const candidate = isVec ? `${cleanName}[${i}]` : cleanName;
        const existing = netNamesById.get(netId);
        if (!existing) {
          netNamesById.set(netId, candidate);
        } else if (!isReadableSignalName(existing) && isReadableSignalName(candidate)) {
          netNamesById.set(netId, candidate);
        } else if (
          isReadableSignalName(candidate) &&
          isReadableSignalName(existing) &&
          !portBitByNetId.has(netId) &&
          candidate.length < existing.length
        ) {
          // Prefer concise signal name (e.g. clk_115200 over internal sub-net)
          netNamesById.set(netId, candidate);
        }
      }
    }

    // Recursively extract cells (supporting both flattened and hierarchical xc7Json)
    let syntheticNetId = 1000000;
    const visitModule = (modName, modData, prefix, netRemap) => {
      const rawCells = modData?.cells || {};
      const cellKeys = Object.keys(rawCells).sort();
      for (const rawCellName of cellKeys) {
        const c = rawCells[rawCellName];
        const cellType = cleanYosysName(c.type);
        const fullName = prefix ? `${prefix}/${cleanYosysName(rawCellName)}` : cleanYosysName(rawCellName);

        // If cell instantiates another non-blackbox user module inside xc7Json, descend into it
        if (modules[cellType] && !modules[cellType]?.attributes?.blackbox) {
          const subMod = modules[cellType];
          const subRemap = new Map();
          for (const [pName, pBits] of Object.entries(c.connections || {})) {
            const subPortBits = subMod.ports?.[pName]?.bits || [];
            const parentBits = Array.isArray(pBits) ? pBits : [pBits];
            for (let bi = 0; bi < Math.min(subPortBits.length, parentBits.length); bi++) {
              const sb = subPortBits[bi];
              const pb = parentBits[bi];
              if (typeof sb === 'number') {
                const mappedParent = typeof pb === 'number' && netRemap ? (netRemap.get(pb) ?? pb) : pb;
                subRemap.set(sb, mappedParent);
              }
            }
          }
          // Allocate unique global net IDs for internal submodule nets
          for (const [subNetName, subNetDef] of Object.entries(subMod.netnames || {})) {
            const cSubNet = cleanYosysName(subNetName);
            const sBits = Array.isArray(subNetDef.bits) ? subNetDef.bits : [];
            for (let bi = 0; bi < sBits.length; bi++) {
              const sb = sBits[bi];
              if (typeof sb === 'number' && !subRemap.has(sb)) {
                const gid = syntheticNetId++;
                subRemap.set(sb, gid);
                const sig = sBits.length > 1 ? `${fullName}/${cSubNet}[${bi}]` : `${fullName}/${cSubNet}`;
                netNamesById.set(gid, sig);
              }
            }
          }
          visitModule(cellType, subMod, fullName, subRemap);
          continue;
        }

        const category = classifyCellType(cellType);
        if (category === 'CONST') {
          constCellsTrimmed++;
          continue;
        }

        // Remap connections if inside submodule
        const mappedConns = {};
        for (const [pName, pBits] of Object.entries(c.connections || {})) {
          const arr = Array.isArray(pBits) ? pBits : [pBits];
          mappedConns[pName] = arr.map((b) => {
            if (typeof b !== 'number') return b;
            if (!netRemap) return b;
            if (!netRemap.has(b)) {
              netRemap.set(b, syntheticNetId++);
            }
            return netRemap.get(b);
          });
        }

        const { inputs, outputs, clockPins } = getCellInputOutputPins({
          port_directions: c.port_directions,
          connections: mappedConns
        });

        // Infer hierarchical module ownership from prefix or Yosys `$flatten` cell naming
        let ownerMod = modName;
        if (prefix) {
          ownerMod = prefix.split('/')[0];
        } else {
          const dotIdx = fullName.indexOf('.');
          if (dotIdx > 0 && !fullName.startsWith('$') && !fullName.startsWith('_')) {
            ownerMod = fullName.slice(0, dotIdx);
          }
        }

        cells.push({
          cellName: fullName,
          cellType,
          category,
          moduleName: ownerMod,
          inputs,
          outputs,
          clockPins,
          connections: mappedConns,
          parameters: c.parameters || {}
        });
      }
    };

    visitModule(resolvedTop, topMod, '', null);
  }

  // Pair top-level ports with explicit IBUF/OBUF cells OR synthesize implicit IOB records
  const iobCells = cells.filter((c) => c.category === 'IOB');
  const pairedIobCellNames = new Set();
  const portIobRecords = [];

  for (const bit of expandedPortBits) {
    const bitDir = String(bit.dir || bit.direction || 'input').toLowerCase();
    const netId = portBitToNetId.get(bit.bitName);
    let matchedCell = null;
    if (typeof netId === 'number') {
      matchedCell = iobCells.find((c) => {
        if (pairedIobCellNames.has(c.cellName)) return false;
        const allNets = [...c.inputs, ...c.outputs].map((x) => x.netId);
        return allNets.includes(netId);
      });
    }
    if (matchedCell) {
      pairedIobCellNames.add(matchedCell.cellName);
      matchedCell.portName = bit.bitName;
      matchedCell.direction = bitDir;
      portIobRecords.push({
        cellName: matchedCell.cellName,
        portName: bit.bitName,
        baseName: bit.baseName,
        direction: bitDir,
        cellType: matchedCell.cellType,
        netId: typeof netId === 'number' ? netId : null,
        cellRef: matchedCell
      });
    } else {
      const synthCellName = `${bit.bitName}_${bitDir === 'output' ? 'OBUF' : 'IBUF'}_inst`;
      const synthType = bitDir === 'output' ? 'OBUF' : bitDir === 'inout' ? 'IOBUF' : 'IBUF';
      const synthCell = {
        cellName: synthCellName,
        cellType: synthType,
        category: 'IOB',
        moduleName: resolvedTop,
        portName: bit.bitName,
        direction: bitDir,
        inputs: bitDir === 'output' && typeof netId === 'number' ? [{ pin: 'I', netId }] : [],
        outputs: bitDir !== 'output' && typeof netId === 'number' ? [{ pin: 'O', netId }] : [],
        clockPins: [],
        connections: {},
        parameters: {},
        implicitIob: true
      };
      cells.push(synthCell);
      portIobRecords.push({
        cellName: synthCellName,
        portName: bit.bitName,
        baseName: bit.baseName,
        direction: bitDir,
        cellType: synthType,
        netId: typeof netId === 'number' ? netId : null,
        cellRef: synthCell
      });
    }
  }

  // Build net connectivity table: netId -> { netId, netName, driver, sinks }
  const netsMap = new Map();
  const ensureNet = (netId) => {
    if (!netsMap.has(netId)) {
      netsMap.set(netId, {
        netId,
        netName: netNamesById.get(netId) || `net_${netId}`,
        driver: null,
        sinks: []
      });
    }
    return netsMap.get(netId);
  };

  for (const cell of cells) {
    for (const out of cell.outputs) {
      const net = ensureNet(out.netId);
      // Prefer non-IOB or IBUF as driver
      if (!net.driver || cell.category === 'IOB') {
        net.driver = { cellName: cell.cellName, pin: out.pin, cell };
      }
    }
    for (const inp of cell.inputs) {
      const net = ensureNet(inp.netId);
      net.sinks.push({ cellName: cell.cellName, pin: inp.pin, cell });
    }
  }

  // Prune unloaded input buffers (IBUF whose output net has 0 sinks), matching Vivado [Synth 8-7129]
  const unloadedPorts = [];
  const prunedIobCellNames = new Set();
  for (const rec of portIobRecords) {
    if (rec.direction !== 'input') continue;
    const cell = rec.cellRef;
    if (!cell || cell.category !== 'IOB') continue;
    const outNetIds = (cell.outputs || []).map((o) => o.netId);
    const hasSink = outNetIds.some((nid) => {
      const n = netsMap.get(nid);
      return n && n.sinks.some((s) => s.cellName !== cell.cellName);
    });
    if (!hasSink) {
      prunedIobCellNames.add(cell.cellName);
      unloadedPorts.push(rec.portName);
    }
  }

  const prunedCells = prunedIobCellNames.size > 0
    ? cells.filter((c) => !prunedIobCellNames.has(c.cellName))
    : cells;
  const prunedPortIobRecords = prunedIobCellNames.size > 0
    ? portIobRecords.filter((r) => !prunedIobCellNames.has(r.cellName))
    : portIobRecords;

  // Refine net names: if a net has a driver portName or clean signal name, preserve it
  const nets = [];
  for (const net of netsMap.values()) {
    if (net.driver && !prunedIobCellNames.has(net.driver.cellName) && net.sinks.length > 0) {
      nets.push(net);
    }
  }

  return {
    topModule: resolvedTop,
    topPorts: resolvedPorts,
    expandedPortBits,
    cells: prunedCells,
    portIobRecords: prunedPortIobRecords,
    unloadedPorts,
    nets,
    netsMap,
    netNamesById,
    constCellsTrimmed
  };
}

// ============================================================================
// 6. STAGE 2: PLACE_DESIGN — AUTHENTIC BASYS 3 IOB + SLICE/BEL PLACER
// ============================================================================

function resolvePortXdcConstraint(portName, baseName, parsedXdc) {
  const ports = parsedXdc?.ports || {};
  const candidates = [portName];
  if (portName === baseName) {
    candidates.push(`${baseName}[0]`);
  }
  for (const c of candidates) {
    if (ports[c]) return ports[c];
  }
  return null;
}

function globToRegExp(pattern, caseInsensitive = false) {
  const pat = String(pattern || '');
  let re = '^';
  for (let i = 0; i < pat.length; i++) {
    const ch = pat[i];
    if (ch === '*') re += '.*';
    else if (ch === '?') re += '.';
    else if ('\\^$.|+()[]{}'.includes(ch)) re += '\\' + ch;
    else re += ch;
  }
  re += '$';
  return new RegExp(re, caseInsensitive ? 'i' : '');
}

function matchGlobPattern(pattern, text, caseInsensitive = false) {
  if (!pattern || !text) return false;
  if (pattern === '*') return true;
  const re = globToRegExp(pattern, caseInsensitive);
  if (re.test(text)) return true;
  // Handle Yosys hierarchical '.' vs Vivado '/' separator equivalence
  if (pattern.includes('/') && text.includes('.')) {
    if (globToRegExp(pattern.replace(/\//g, '.'), caseInsensitive).test(text)) return true;
  }
  if (pattern.includes('.') && text.includes('/')) {
    if (globToRegExp(pattern.replace(/\./g, '/'), caseInsensitive).test(text)) return true;
  }
  return false;
}

function parseInlinePblockRange(rawRange) {
  if (!rawRange) return null;
  if (typeof rawRange === 'object' && Number.isFinite(rawRange.x0) && Number.isFinite(rawRange.x1)) {
    return {
      type: rawRange.type || 'SLICE',
      x0: Math.max(0, Math.min(65, rawRange.x0)),
      y0: Math.max(0, Math.min(149, rawRange.y0)),
      x1: Math.max(0, Math.min(65, rawRange.x1)),
      y1: Math.max(0, Math.min(149, rawRange.y1)),
      raw: rawRange.raw || `SLICE_X${rawRange.x0}Y${rawRange.y0}:SLICE_X${rawRange.x1}Y${rawRange.y1}`
    };
  }
  const token = String(rawRange).trim().toUpperCase();
  const sM = token.match(/^SLICE_X(\d+)Y(\d+):SLICE_X(\d+)Y(\d+)$/);
  if (sM) {
    return {
      type: 'SLICE',
      x0: Math.max(0, Math.min(65, Math.min(Number(sM[1]), Number(sM[3])))),
      y0: Math.max(0, Math.min(149, Math.min(Number(sM[2]), Number(sM[4])))),
      x1: Math.max(0, Math.min(65, Math.max(Number(sM[1]), Number(sM[3])))),
      y1: Math.max(0, Math.min(149, Math.max(Number(sM[2]), Number(sM[4])))),
      raw: token
    };
  }
  const crM = token.match(/^CLOCKREGION_X(\d+)Y(\d+)(?::CLOCKREGION_X(\d+)Y(\d+))?$/);
  if (crM) {
    const crX0 = Math.min(Number(crM[1]), Number(crM[3] ?? crM[1]));
    const crX1 = Math.max(Number(crM[1]), Number(crM[3] ?? crM[1]));
    const crY0 = Math.min(Number(crM[2]), Number(crM[4] ?? crM[2]));
    const crY1 = Math.max(Number(crM[2]), Number(crM[4] ?? crM[2]));
    return {
      type: 'CLOCKREGION',
      x0: crX0 <= 0 ? 0 : 33,
      x1: crX1 <= 0 ? 32 : 65,
      y0: Math.max(0, Math.min(2, crY0)) * 50,
      y1: Math.min(149, Math.max(0, Math.min(2, crY1)) * 50 + 49),
      raw: token
    };
  }
  return null;
}

function normalizePblocks(parsedXdc, extraPblocks) {
  const byName = new Map();
  const rawList = [
    ...(Array.isArray(parsedXdc?.pblocks) ? parsedXdc.pblocks : []),
    ...(Array.isArray(extraPblocks) ? extraPblocks : [])
  ];
  for (const pb of rawList) {
    if (!pb || !pb.name) continue;
    const ranges = [];
    for (const r of pb.ranges || []) {
      const parsed = parseInlinePblockRange(r);
      if (parsed) ranges.push(parsed);
    }
    let sliceBounds = pb.sliceBounds && Number.isFinite(pb.sliceBounds.x0)
      ? {
          x0: Math.max(0, Math.min(65, Math.min(pb.sliceBounds.x0, pb.sliceBounds.x1))),
          y0: Math.max(0, Math.min(149, Math.min(pb.sliceBounds.y0, pb.sliceBounds.y1))),
          x1: Math.max(0, Math.min(65, Math.max(pb.sliceBounds.x0, pb.sliceBounds.x1))),
          y1: Math.max(0, Math.min(149, Math.max(pb.sliceBounds.y0, pb.sliceBounds.y1)))
        }
      : null;
    if (!sliceBounds && ranges.length > 0) {
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const r of ranges) {
        if (r.x0 < x0) x0 = r.x0;
        if (r.y0 < y0) y0 = r.y0;
        if (r.x1 > x1) x1 = r.x1;
        if (r.y1 > y1) y1 = r.y1;
      }
      if (Number.isFinite(x0)) sliceBounds = { x0, y0, x1, y1 };
    }
    const cells = Array.isArray(pb.cells) ? [...pb.cells] : [];
    const existing = byName.get(pb.name);
    if (existing) {
      existing.ranges.push(...ranges);
      for (const pat of cells) {
        if (!existing.cells.includes(pat)) existing.cells.push(pat);
      }
      if (sliceBounds) existing.sliceBounds = sliceBounds;
    } else {
      byName.set(pb.name, { name: pb.name, ranges, sliceBounds, cells });
    }
  }
  return [...byName.values()];
}

function findPblockForCell(cell, pblocks) {
  if (!pblocks || pblocks.length === 0) return null;
  for (const pb of pblocks) {
    if (!pb.sliceBounds || !pb.cells || pb.cells.length === 0) continue;
    for (const pat of pb.cells) {
      if (
        matchGlobPattern(pat, cell.cellName) ||
        (cell.moduleName && matchGlobPattern(pat, `${cell.moduleName}/${cell.cellName}`)) ||
        (cell.moduleName && matchGlobPattern(pat, cell.moduleName))
      ) {
        return pb;
      }
    }
  }
  return null;
}

function stage2PlaceDesign(optData, parsedXdc, extraPblocks = null) {
  const { cells, portIobRecords, nets } = optData;
  const placements = [];
  const placementByCell = new Map();
  const warnings = [];
  const normalizedPblocks = normalizePblocks(parsedXdc, extraPblocks);
  const pblockBoundsByCell = new Map();
  const pblockPlacedCells = new Map(normalizedPblocks.map((pb) => [pb.name, []]));

  const occupiedIobs = new Set();    // `${iobX}_${iobY}`
  const occupiedBufgs = new Set();   // bufgY
  const occupiedBrams = new Set();   // `${col}_${row}`
  const occupiedDsps = new Set();    // `${col}_${row}`
  const occupiedMmcms = new Set();   // loc

  // SLICE occupancy map: `${sliceX}_${sliceY}` -> { lutUsed: [], ffUsed: [], carry4: bool, muxUsed: [] }
  const sliceOccupancy = new Map();
  const getSliceState = (sx, sy) => {
    const key = `${sx}_${sy}`;
    if (!sliceOccupancy.has(key)) {
      sliceOccupancy.set(key, {
        luts: [],
        ffs: [],
        carry4: false,
        muxes: []
      });
    }
    return sliceOccupancy.get(key);
  };

  // Reserve columns near BRAM/DSP gaps lightly (still valid SLICEL/SLICEM coords)
  const allocFreeIobInBank = (preferredBank) => {
    const bankOrder = [
      BANK_SPEC_MAP.get(preferredBank),
      BANK_SPEC_MAP.get(14),
      BANK_SPEC_MAP.get(34),
      BANK_SPEC_MAP.get(35),
      BANK_SPEC_MAP.get(16)
    ].filter(Boolean);

    for (const bSpec of bankOrder) {
      const startY = bSpec.iobYMin + 4;
      for (let step = 0; step <= bSpec.iobYMax - bSpec.iobYMin; step++) {
        const y = bSpec.iobYMin + ((startY - bSpec.iobYMin + step * 2) % (bSpec.iobYMax - bSpec.iobYMin + 1));
        const key = `${bSpec.iobX}_${y}`;
        if (!occupiedIobs.has(key)) {
          occupiedIobs.add(key);
          return {
            iobX: bSpec.iobX,
            iobY: y,
            bank: bSpec.bank,
            loc: `IOB_X${bSpec.iobX}Y${y}`,
            clockRegion: getClockRegionForSlice(bSpec.iobX === 0 ? 0 : 65, y)
          };
        }
      }
    }
    // Extreme fallback (>300 IOs)
    const fallbackY = occupiedIobs.size % 150;
    return {
      iobX: 0,
      iobY: fallbackY,
      bank: 14,
      loc: `IOB_X0Y${fallbackY}`,
      clockRegion: getClockRegionForSlice(0, fallbackY)
    };
  };

  // 2A. Place constrained IOBs first so unconstrained ports never collide with them
  const unconstrainedIobQueue = [];
  let constrainedIobCount = 0;
  let autoPlacedIobCount = 0;

  for (const rec of portIobRecords) {
    const xdcEntry = resolvePortXdcConstraint(rec.portName, rec.baseName, parsedXdc);
    const rawPin = xdcEntry?.pin || xdcEntry?.PACKAGE_PIN || null;
    const pkgPin = rawPin ? String(rawPin).toUpperCase().trim() : null;
    const iostandard = xdcEntry?.iostandard || xdcEntry?.IOSTANDARD || 'LVCMOS33';

    if (pkgPin) {
      let site = BASYS3_IOB_MAP.get(pkgPin);
      if (site && !occupiedIobs.has(`${site.iobX}_${site.iobY}`)) {
        occupiedIobs.add(`${site.iobX}_${site.iobY}`);
      } else {
        const pinMeta = PIN_BY_PACKAGE.get(pkgPin);
        site = allocFreeIobInBank(pinMeta?.bank || 14);
      }
      const { x, y } = iobToDieCoords(site.iobX, site.iobY);
      const placement = {
        cellName: rec.cellName,
        cellType: rec.cellType,
        category: 'IOB',
        moduleName: rec.cellRef.moduleName,
        loc: site.loc,
        bel: rec.direction === 'output' ? 'OUTBUF' : 'INBUF_EN',
        clockRegion: site.clockRegion,
        pin: pkgPin,
        bank: site.bank,
        iostandard,
        portName: rec.portName,
        direction: rec.direction,
        x,
        y,
        iobX: site.iobX,
        iobY: site.iobY,
        siteType: 'IOB33',
        temporaryAutoPlaced: false
      };
      placements.push(placement);
      placementByCell.set(rec.cellName, placement);
      constrainedIobCount++;
    } else {
      unconstrainedIobQueue.push({ rec, iostandard });
    }
  }

  // 2B. Temporarily auto-place unconstrained ports (NEVER fails implementation!)
  for (const { rec, iostandard } of unconstrainedIobQueue) {
    const isClkLike = /clk|clock/i.test(rec.portName);
    const preferredBank = isClkLike ? 34 : rec.direction === 'output' ? 34 : 14;
    const site = allocFreeIobInBank(preferredBank);
    const { x, y } = iobToDieCoords(site.iobX, site.iobY);
    const placement = {
      cellName: rec.cellName,
      cellType: rec.cellType,
      category: 'IOB',
      moduleName: rec.cellRef.moduleName,
      loc: site.loc,
      bel: rec.direction === 'output' ? 'OUTBUF' : 'INBUF_EN',
      clockRegion: site.clockRegion,
      pin: null,
      bank: site.bank,
      iostandard,
      portName: rec.portName,
      direction: rec.direction,
      x,
      y,
      iobX: site.iobX,
      iobY: site.iobY,
      siteType: 'IOB33',
      temporaryAutoPlaced: true
    };
    placements.push(placement);
    placementByCell.set(rec.cellName, placement);
    autoPlacedIobCount++;
    warnings.push({
      id: 'Place 30-494',
      code: 'Place 30-494',
      severity: 'WARNING',
      category: 'Implementation',
      message: `Unconstrained logical port '${rec.portName}' has no PACKAGE_PIN in XDC; temporarily auto-placed at ${site.loc} (Bank ${site.bank}, ${site.clockRegion}). Assign a Basys 3 pin in I/O Planning before generating a bitstream.`
    });
  }

  // Also place any stray IOB cells not already paired to a top port
  for (const c of cells) {
    if (c.category === 'IOB' && !placementByCell.has(c.cellName)) {
      const site = allocFreeIobInBank(14);
      const { x, y } = iobToDieCoords(site.iobX, site.iobY);
      const placement = {
        cellName: c.cellName,
        cellType: c.cellType,
        category: 'IOB',
        moduleName: c.moduleName,
        loc: site.loc,
        bel: c.cellType.startsWith('O') ? 'OUTBUF' : 'INBUF_EN',
        clockRegion: site.clockRegion,
        pin: null,
        bank: site.bank,
        iostandard: 'LVCMOS33',
        portName: c.portName || null,
        direction: c.direction || 'input',
        x,
        y,
        iobX: site.iobX,
        iobY: site.iobY,
        siteType: 'IOB33',
        temporaryAutoPlaced: true
      };
      placements.push(placement);
      placementByCell.set(c.cellName, placement);
    }
  }

  // Build adjacency graph for force-directed attraction
  const neighborsByCell = new Map();
  const addNeighbor = (a, b) => {
    if (a === b) return;
    if (!neighborsByCell.has(a)) neighborsByCell.set(a, new Set());
    neighborsByCell.get(a).add(b);
  };
  for (const net of nets) {
    if (!net.driver) continue;
    const dName = net.driver.cellName;
    for (const s of net.sinks) {
      addNeighbor(dName, s.cellName);
      addNeighbor(s.cellName, dName);
    }
  }

  // 2C. Place BUFG / BUFGCTRL cells onto central Clock Spine
  const bufgCells = cells.filter((c) => c.category === 'BUFG');
  for (let i = 0; i < bufgCells.length; i++) {
    const c = bufgCells[i];
    // Prefer center of spine (BUFGCTRL_X0Y16 upward/downward) or near connected clock IOB
    let targetY = 16;
    const nbrs = neighborsByCell.get(c.cellName);
    if (nbrs) {
      for (const n of nbrs) {
        const p = placementByCell.get(n);
        if (p && p.category === 'IOB') {
          targetY = Math.round((p.iobY / 149) * 31);
          break;
        }
      }
    }
    let bufgY = Math.max(0, Math.min(31, targetY));
    for (let d = 0; d < 32; d++) {
      const c1 = bufgY + d;
      const c2 = bufgY - d;
      if (c1 <= 31 && !occupiedBufgs.has(c1)) { bufgY = c1; break; }
      if (c2 >= 0 && !occupiedBufgs.has(c2)) { bufgY = c2; break; }
    }
    occupiedBufgs.add(bufgY);
    const { x, y } = bufgToDieCoords(bufgY);
    const placement = {
      cellName: c.cellName,
      cellType: c.cellType,
      category: 'BUFG',
      moduleName: c.moduleName,
      loc: `BUFGCTRL_X0Y${bufgY}`,
      bel: 'BUFG',
      clockRegion: getClockRegionForCoords(x, y),
      pin: null,
      bank: null,
      x,
      y,
      siteType: 'BUFGCTRL',
      temporaryAutoPlaced: false
    };
    placements.push(placement);
    placementByCell.set(c.cellName, placement);
  }

  // 2D. Place MMCM / PLL cells onto CMT sites
  const mmcmCells = cells.filter((c) => c.category === 'MMCM');
  for (let i = 0; i < mmcmCells.length; i++) {
    const c = mmcmCells[i];
    const site =
      ARTIX7_DIE_SPEC.clockSpine.mmcmSites.find((s) => !occupiedMmcms.has(s.loc)) ||
      ARTIX7_DIE_SPEC.clockSpine.mmcmSites[i % ARTIX7_DIE_SPEC.clockSpine.mmcmSites.length];
    occupiedMmcms.add(site.loc);
    const placement = {
      cellName: c.cellName,
      cellType: c.cellType,
      category: 'MMCM',
      moduleName: c.moduleName,
      loc: site.loc,
      bel: c.cellType,
      clockRegion: site.clockRegion,
      pin: null,
      bank: null,
      x: site.x,
      y: site.y,
      siteType: 'MMCME2_ADV',
      temporaryAutoPlaced: false
    };
    placements.push(placement);
    placementByCell.set(c.cellName, placement);
  }

  // 2E. Place BRAM cells onto BRAM columns
  const bramCells = cells.filter((c) => c.category === 'BRAM');
  for (let i = 0; i < bramCells.length; i++) {
    const c = bramCells[i];
    const col = i % ARTIX7_DIE_SPEC.bramColumns.length;
    let row = Math.floor(i / ARTIX7_DIE_SPEC.bramColumns.length) % 30;
    while (occupiedBrams.has(`${col}_${row}`) && row < 29) row++;
    occupiedBrams.add(`${col}_${row}`);
    const { x, y } = bramToDieCoords(col, row);
    const isBram18 = c.cellType.includes('18');
    const placement = {
      cellName: c.cellName,
      cellType: c.cellType,
      category: 'BRAM',
      moduleName: c.moduleName,
      loc: `${isBram18 ? 'RAMB18' : 'RAMB36'}_X${col}Y${row}`,
      bel: c.cellType,
      clockRegion: getClockRegionForCoords(x, y),
      pin: null,
      bank: null,
      x,
      y,
      siteType: isBram18 ? 'RAMB18E1' : 'RAMB36E1',
      temporaryAutoPlaced: false
    };
    placements.push(placement);
    placementByCell.set(c.cellName, placement);
  }

  // 2F. Place DSP48E1 cells onto DSP columns
  const dspCells = cells.filter((c) => c.category === 'DSP');
  for (let i = 0; i < dspCells.length; i++) {
    const c = dspCells[i];
    const col = i % ARTIX7_DIE_SPEC.dspColumns.length;
    let row = Math.floor(i / ARTIX7_DIE_SPEC.dspColumns.length) % 30;
    while (occupiedDsps.has(`${col}_${row}`) && row < 29) row++;
    occupiedDsps.add(`${col}_${row}`);
    const { x, y } = dspToDieCoords(col, row);
    const placement = {
      cellName: c.cellName,
      cellType: c.cellType,
      category: 'DSP',
      moduleName: c.moduleName,
      loc: `DSP48_X${col}Y${row}`,
      bel: 'DSP48E1',
      clockRegion: getClockRegionForCoords(x, y),
      pin: null,
      bank: null,
      x,
      y,
      siteType: 'DSP48E1',
      temporaryAutoPlaced: false
    };
    placements.push(placement);
    placementByCell.set(c.cellName, placement);
  }

  // 2G. Analytical force-directed seed positions for fabric cells (LUT, FF, LATCH, CARRY4, MUXF, LUTRAM)
  const fabricCells = cells.filter((c) => !placementByCell.has(c.cellName));

  // Compute global IOB centroid so designs cluster cleanly near their actual Basys 3 pins
  const placedIobs = placements.filter((p) => p.category === 'IOB');
  let globalAnchorX = 320;
  let globalAnchorY = 620;
  if (placedIobs.length > 0) {
    let sx = 0;
    let sy = 0;
    for (const p of placedIobs) {
      sx += p.x;
      sy += p.y;
    }
    // Pull slightly inward from IOB ring toward nearest CLB fabric
    const avgX = sx / placedIobs.length;
    globalAnchorX = avgX < SPINE_X ? Math.max(LEFT_FABRIC_X0 + 40, Math.min(LEFT_FABRIC_X1 - 40, avgX + 110))
      : Math.max(RIGHT_FABRIC_X0 + 40, Math.min(RIGHT_FABRIC_X1 - 40, avgX - 110));
    globalAnchorY = Math.max(ACTIVE_TOP + 60, Math.min(ACTIVE_BOTTOM - 60, sy / placedIobs.length));
  }

  const floatPos = new Map();
  for (const p of placements) {
    floatPos.set(p.cellName, { x: p.x, y: p.y, fixed: true });
  }
  // Precompute Pblock bounding boxes for fabric cells
  const pblockDieBoundsByCell = new Map();
  for (const c of fabricCells) {
    const pb = findPblockForCell(c, normalizedPblocks);
    if (pb && pb.sliceBounds) {
      const b = pb.sliceBounds;
      const d0 = sliceToDieCoords(b.x0, b.y0);
      const d1 = sliceToDieCoords(b.x1, b.y1);
      pblockBoundsByCell.set(c.cellName, { pblockName: pb.name, ...b });
      pblockDieBoundsByCell.set(c.cellName, {
        minX: Math.min(d0.x, d1.x),
        maxX: Math.max(d0.x, d1.x),
        minY: Math.min(d0.y, d1.y),
        maxY: Math.max(d0.y, d1.y)
      });
    }
  }

  for (let i = 0; i < fabricCells.length; i++) {
    const c = fabricCells[i];
    const h = stableHash(c.cellName);
    const jitterX = ((h & 0xff) / 255 - 0.5) * 60;
    const jitterY = (((h >> 8) & 0xff) / 255 - 0.5) * 60;
    const pbDie = pblockDieBoundsByCell.get(c.cellName);
    let initX = Math.max(LEFT_FABRIC_X0, Math.min(RIGHT_FABRIC_X1, globalAnchorX + jitterX));
    let initY = Math.max(ACTIVE_TOP + 20, Math.min(ACTIVE_BOTTOM - 20, globalAnchorY + jitterY));
    if (pbDie) {
      const cx = (pbDie.minX + pbDie.maxX) / 2;
      const cy = (pbDie.minY + pbDie.maxY) / 2;
      initX = Math.max(pbDie.minX, Math.min(pbDie.maxX, cx + jitterX * 0.25));
      initY = Math.max(pbDie.minY, Math.min(pbDie.maxY, cy + jitterY * 0.25));
    }
    floatPos.set(c.cellName, {
      x: initX,
      y: initY,
      fixed: false
    });
  }

  // 4 iterations of damped barycenter relaxation (fast O(E), deterministic)
  for (let iter = 0; iter < 4; iter++) {
    const nextPos = new Map();
    for (const c of fabricCells) {
      const cur = floatPos.get(c.cellName);
      const nbrs = neighborsByCell.get(c.cellName);
      if (!nbrs || nbrs.size === 0) {
        nextPos.set(c.cellName, cur);
        continue;
      }
      let sumX = cur.x * 0.35;
      let sumY = cur.y * 0.35;
      let weight = 0.35;
      for (const nName of nbrs) {
        const np = floatPos.get(nName);
        if (!np) continue;
        // Skip high-fanout BUFG pull so FFs don't all pile onto center spine
        const nPlace = placementByCell.get(nName);
        const w = nPlace?.category === 'BUFG' ? 0.08 : nPlace?.category === 'IOB' ? 1.8 : 1.0;
        sumX += np.x * w;
        sumY += np.y * w;
        weight += w;
      }
      let nx = sumX / weight;
      let ny = sumY / weight;
      // Keep out of central clock spine gap
      if (nx > LEFT_FABRIC_X1 && nx < RIGHT_FABRIC_X0) {
        nx = nx < SPINE_X ? LEFT_FABRIC_X1 - 6 : RIGHT_FABRIC_X0 + 6;
      }
      const pbDie = pblockDieBoundsByCell.get(c.cellName);
      if (pbDie) {
        nx = Math.max(pbDie.minX, Math.min(pbDie.maxX, nx));
        ny = Math.max(pbDie.minY, Math.min(pbDie.maxY, ny));
      } else {
        nx = Math.max(LEFT_FABRIC_X0, Math.min(RIGHT_FABRIC_X1, nx));
        ny = Math.max(ACTIVE_TOP + 12, Math.min(ACTIVE_BOTTOM - 12, ny));
      }
      nextPos.set(c.cellName, {
        x: nx,
        y: ny,
        fixed: false
      });
    }
    for (const [k, v] of nextPos.entries()) {
      floatPos.set(k, v);
    }
  }

  // Legalization helper: spiral search for nearest free SLICE_XmYn + BEL slot (respecting optional Pblock bounds)
  const allocateSliceBel = (targetX, targetY, kind, bounds = null) => {
    const rawSlice = dieCoordsToSlice(targetX, targetY);
    const minX = bounds ? bounds.x0 : 0;
    const maxX = bounds ? bounds.x1 : 65;
    const minY = bounds ? bounds.y0 : 0;
    const maxY = bounds ? bounds.y1 : 149;
    const startSX = Math.max(minX, Math.min(maxX, rawSlice.sliceX));
    const startSY = Math.max(minY, Math.min(maxY, rawSlice.sliceY));

    const trySlot = (sx, sy, ignoreBounds = false) => {
      if (sx < 0 || sx > 65 || sy < 0 || sy > 149) return null;
      if (!ignoreBounds && (sx < minX || sx > maxX || sy < minY || sy > maxY)) return null;
      const st = getSliceState(sx, sy);
      if (kind === 'LUT' || kind === 'LUTRAM') {
        if (st.luts.length < 4) {
          const bel = ARTIX7_DIE_SPEC.sliceGrid.lutBels.find((b) => !st.luts.includes(b)) || ARTIX7_DIE_SPEC.sliceGrid.lutBels[st.luts.length];
          st.luts.push(bel);
          return { sliceX: sx, sliceY: sy, bel, siteType: kind === 'LUTRAM' ? 'SLICEM' : (sx % 4 === 0 ? 'SLICEM' : 'SLICEL') };
        }
      } else if (kind === 'FF' || kind === 'LATCH') {
        if (st.ffs.length < 4) {
          const bel = ARTIX7_DIE_SPEC.sliceGrid.ffBels.find((b) => !st.ffs.includes(b)) || ARTIX7_DIE_SPEC.sliceGrid.ffBels[st.ffs.length];
          st.ffs.push(bel);
          return { sliceX: sx, sliceY: sy, bel, siteType: sx % 4 === 0 ? 'SLICEM' : 'SLICEL' };
        }
      } else if (kind === 'CARRY4') {
        if (!st.carry4) {
          st.carry4 = true;
          return { sliceX: sx, sliceY: sy, bel: 'CARRY4', siteType: 'SLICEL' };
        }
      } else if (kind === 'MUXF') {
        if (st.muxes.length < 3) {
          const bel = ARTIX7_DIE_SPEC.sliceGrid.muxBels.find((b) => !st.muxes.includes(b)) || ARTIX7_DIE_SPEC.sliceGrid.muxBels[st.muxes.length];
          st.muxes.push(bel);
          return { sliceX: sx, sliceY: sy, bel, siteType: 'SLICEL' };
        }
      }
      return null;
    };

    const direct = trySlot(startSX, startSY);
    if (direct) return direct;

    const maxRadius = bounds ? Math.max(1, (maxX - minX) + (maxY - minY)) : 75;
    for (let radius = 1; radius <= maxRadius; radius++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const dy1 = radius - Math.abs(dx);
        const candidates = dy1 === 0 ? [[startSX + dx, startSY]] : [[startSX + dx, startSY + dy1], [startSX + dx, startSY - dy1]];
        for (const [cx, cy] of candidates) {
          const hit = trySlot(cx, cy);
          if (hit) return hit;
        }
      }
    }

    // Fallback scan inside bounds first
    for (let sx = minX; sx <= maxX; sx++) {
      for (let sy = minY; sy <= maxY; sy++) {
        const hit = trySlot(sx, sy);
        if (hit) return hit;
      }
    }

    // Extreme fallback outside bounds if pblock is completely full
    if (bounds) {
      warnings.push({
        id: 'Place 30-188',
        code: 'Place 30-188',
        severity: 'WARNING',
        category: 'Implementation',
        message: `Pblock '${bounds.pblockName}' (SLICE_X${minX}Y${minY}:SLICE_X${maxX}Y${maxY}) is full; spilling cell outside requested range.`
      });
      for (let sx = 0; sx <= 65; sx++) {
        for (let sy = 0; sy <= 149; sy++) {
          const hit = trySlot(sx, sy, true);
          if (hit) return hit;
        }
      }
    }
    return { sliceX: 0, sliceY: 0, bel: 'A6LUT', siteType: 'SLICEL' };
  };

  // Place CARRY4 first (so carry chains align vertically), then LUTs, MUXFs, FFs/LATCHes
  const priorityOrder = { CARRY4: 0, LUTRAM: 1, LUT: 2, MUXF: 3, FF: 4, LATCH: 5 };
  const sortedFabric = [...fabricCells].sort((a, b) => {
    const pa = priorityOrder[a.category] ?? 9;
    const pb = priorityOrder[b.category] ?? 9;
    if (pa !== pb) return pa - pb;
    return a.cellName.localeCompare(b.cellName);
  });

  for (const c of sortedFabric) {
    const pos = floatPos.get(c.cellName) || { x: globalAnchorX, y: globalAnchorY };
    const pbBounds = pblockBoundsByCell.get(c.cellName) || null;
    const slot = allocateSliceBel(pos.x, pos.y, c.category, pbBounds);
    const coords = sliceToDieCoords(slot.sliceX, slot.sliceY);
    const placement = {
      cellName: c.cellName,
      cellType: c.cellType,
      category: c.category,
      moduleName: c.moduleName,
      loc: `SLICE_X${slot.sliceX}Y${slot.sliceY}`,
      bel: slot.bel,
      clockRegion: getClockRegionForSlice(slot.sliceX, slot.sliceY),
      pin: null,
      bank: null,
      x: coords.x,
      y: coords.y,
      sliceX: slot.sliceX,
      sliceY: slot.sliceY,
      siteType: slot.siteType,
      pblock: pbBounds ? pbBounds.pblockName : null,
      temporaryAutoPlaced: false
    };
    if (pbBounds && pblockPlacedCells.has(pbBounds.pblockName)) {
      pblockPlacedCells.get(pbBounds.pblockName).push(c.cellName);
    }
    placements.push(placement);
    placementByCell.set(c.cellName, placement);
  }

  // Build cellPlacementsByName dictionary
  const cellPlacementsByName = {};
  for (const p of placements) {
    const entry = {
      loc: p.loc,
      bel: p.bel,
      clockRegion: p.clockRegion,
      pin: p.pin,
      bank: p.bank,
      x: p.x,
      y: p.y,
      siteType: p.siteType,
      pblock: p.pblock || null,
      temporaryAutoPlaced: p.temporaryAutoPlaced,
      cellType: p.cellType,
      category: p.category,
      portName: p.portName || null
    };
    cellPlacementsByName[p.cellName] = entry;
    if (p.portName && !cellPlacementsByName[p.portName]) {
      cellPlacementsByName[p.portName] = entry;
    }
  }

  const pblocks = normalizedPblocks.map((pb) => {
    let dieBounds = null;
    if (pb.sliceBounds) {
      const c0 = sliceToDieCoords(pb.sliceBounds.x0, pb.sliceBounds.y0);
      const c1 = sliceToDieCoords(pb.sliceBounds.x1, pb.sliceBounds.y1);
      const minX = Math.min(c0.x, c1.x);
      const minY = Math.min(c0.y, c1.y);
      const maxX = Math.max(c0.x, c1.x);
      const maxY = Math.max(c0.y, c1.y);
      dieBounds = {
        x: Number(minX.toFixed(2)),
        y: Number(minY.toFixed(2)),
        w: Number(Math.max(8, maxX - minX).toFixed(2)),
        h: Number(Math.max(8, maxY - minY).toFixed(2))
      };
    }
    const placedList = pblockPlacedCells.get(pb.name) || [];
    return {
      name: pb.name,
      ranges: pb.ranges,
      sliceBounds: pb.sliceBounds,
      dieBounds,
      cellPatterns: pb.cells,
      placedCellCount: placedList.length,
      placedCells: placedList
    };
  });

  return {
    placements,
    placementByCell,
    cellPlacementsByName,
    sliceOccupancy,
    pblockBoundsByCell,
    pblocks,
    uniqueSlicesUsed: sliceOccupancy.size,
    constrainedIobCount,
    autoPlacedIobCount,
    warnings
  };
}

// ============================================================================
// 7. CLOCK NETWORK DETECTION & CLOCK INTERACTION MATRIX (CDC)
// ============================================================================

function parseXdcTimingExceptions(xdcText = '', parsedXdc = null) {
  const xdc =
    parsedXdc && Array.isArray(parsedXdc.generatedClocks)
      ? parsedXdc
      : parseXdc(xdcText || '');

  const falsePaths = Array.isArray(xdc.falsePaths) ? xdc.falsePaths : [];
  const clockGroups = Array.isArray(xdc.clockGroups) ? xdc.clockGroups : [];
  const generatedClockRules = Array.isArray(xdc.generatedClocks) ? xdc.generatedClocks : [];
  const inputDelays = Array.isArray(xdc.inputDelays) ? xdc.inputDelays : [];
  const outputDelays = Array.isArray(xdc.outputDelays) ? xdc.outputDelays : [];
  const multicyclePaths = Array.isArray(xdc.multicyclePaths) ? xdc.multicyclePaths : [];
  const maxDelays = Array.isArray(xdc.maxDelays) ? xdc.maxDelays : [];
  const minDelays = Array.isArray(xdc.minDelays) ? xdc.minDelays : [];
  const clockUncertainties = Array.isArray(xdc.clockUncertainties) ? xdc.clockUncertainties : [];

  const falsePathRules = falsePaths.map((fp) => ({
    raw: fp.raw || '',
    from: fp.from?.patterns?.[0] || '*',
    to: fp.to?.patterns?.[0] || '*',
    rule: fp
  }));
  const asyncClockGroups = clockGroups.map((cg) => cg.groups).filter((g) => Array.isArray(g) && g.length >= 2);

  return {
    falsePathRules,
    falsePaths,
    asyncClockGroups,
    clockGroups,
    generatedClockRules,
    inputDelays,
    outputDelays,
    multicyclePaths,
    maxDelays,
    minDelays,
    clockUncertainties,
    hasInputDelay: inputDelays.length > 0,
    hasOutputDelay: outputDelays.length > 0
  };
}

function isClockPairIgnored(srcClk, dstClk, exceptions) {
  const matchPattern = (pat, name) => {
    if (!pat || pat === '*') return true;
    return matchGlobPattern(pat, name, true);
  };

  for (const fp of exceptions.falsePaths || []) {
    // Only apply pure clock-to-clock false paths at the clock interaction matrix level
    const fromIsClock = !fp.from || fp.from.kind === 'clocks' || fp.from.kind === 'generic';
    const toIsClock = !fp.to || fp.to.kind === 'clocks' || fp.to.kind === 'generic';
    if (!fromIsClock || !toIsClock || (!fp.from && !fp.to)) continue;
    if (fp.through && fp.through.length > 0) continue;
    const fromMatch = !fp.from || fp.from.patterns.some((p) => matchPattern(p, srcClk));
    const toMatch = !fp.to || fp.to.patterns.some((p) => matchPattern(p, dstClk));
    if (fromMatch && toMatch) return true;
  }
  for (const groups of exceptions.asyncClockGroups || []) {
    const srcIdx = groups.findIndex((g) => g.some((p) => matchPattern(p, srcClk)));
    const dstIdx = groups.findIndex((g) => g.some((p) => matchPattern(p, dstClk)));
    if (srcIdx !== -1 && dstIdx !== -1 && srcIdx !== dstIdx) return true;
  }
  return false;
}

function analyzeClockNetworksAndCdc(optData, placeData, parsedXdc, xdcText) {
  const { cells, netsMap, netNamesById } = optData;
  const { placementByCell } = placeData;
  const exceptions = parseXdcTimingExceptions(xdcText, parsedXdc);
  const xdcClocks = Array.isArray(parsedXdc?.clocks) ? parsedXdc.clocks : [];

  // Map netId -> driver cell
  const driverByNet = new Map();
  for (const cell of cells) {
    for (const out of cell.outputs) {
      if (!driverByNet.has(out.netId) || cell.category !== 'IOB') {
        driverByNet.set(out.netId, cell);
      }
    }
  }
  // Ensure IBUF drives its output net
  for (const cell of cells) {
    if (cell.category === 'IOB' && cell.direction !== 'output') {
      for (const out of cell.outputs) {
        driverByNet.set(out.netId, cell);
      }
    }
  }

  const ffCells = cells.filter((c) => c.category === 'FF' || c.category === 'LATCH');
  const clockNetIds = new Set();
  const clockDomainByFf = new Map(); // cellName -> domainName
  const domainsMap = new Map();      // domainName -> metadata

  const ensureDomain = (name, init) => {
    if (!domainsMap.has(name)) {
      const pNs = Number(init.periodNs) > 0 ? Number(init.periodNs) : 10.0;
      domainsMap.set(name, {
        name,
        kind: init.kind || 'primary', // 'primary' | 'generated'
        portName: init.portName || null,
        sourceClock: init.sourceClock || null,
        periodNs: pNs,
        frequencyMhz: Number((1000 / pNs).toFixed(3)),
        divideBy: init.divideBy ?? null,
        multiplyBy: init.multiplyBy ?? null,
        constrained: Boolean(init.constrained),
        bufferedByBufg: Boolean(init.bufferedByBufg),
        bufgLoc: init.bufgLoc || null,
        driverCell: init.driverCell || null,
        netIds: new Set(init.netIds || []),
        loadFfCount: 0
      });
    } else {
      const d = domainsMap.get(name);
      if (init.bufferedByBufg) {
        d.bufferedByBufg = true;
        if (init.bufgLoc) d.bufgLoc = init.bufgLoc;
      }
      for (const nid of init.netIds || []) d.netIds.add(nid);
    }
    return domainsMap.get(name);
  };

  // Seed XDC create_clock definitions first
  const xdcClockByPort = new Map();
  const xdcClockByName = new Map();
  for (const xc of xdcClocks) {
    const port = xc.port || xc.target || 'clk';
    const name = xc.name || port;
    const periodNs = Number(xc.periodNs) > 0 ? Number(xc.periodNs) : 10.0;
    const rec = { name, periodNs, port };
    xdcClockByPort.set(port, rec);
    xdcClockByName.set(name.toLowerCase(), rec);
  }

  const resolveMasterClockForGenRule = (genRule, fallbackParentDomName = null) => {
    // 1. Explicit -master_clock
    if (genRule?.masterClock) {
      const mcLower = genRule.masterClock.toLowerCase();
      for (const d of domainsMap.values()) {
        if (d.name.toLowerCase() === mcLower || (d.portName && d.portName.toLowerCase() === mcLower)) {
          return { name: d.name, periodNs: d.periodNs };
        }
      }
      const xdcM = xdcClockByName.get(mcLower) || xdcClockByPort.get(genRule.masterClock);
      if (xdcM) return { name: xdcM.name, periodNs: xdcM.periodNs };
    }
    // 2. Explicit -source (port, pin, or clock name)
    if (genRule?.source) {
      const srcClean = String(genRule.source).replace(/\/[^/]+$/, '');
      const srcLower = srcClean.toLowerCase();
      const xdcByPort = xdcClockByPort.get(srcClean) || xdcClockByName.get(srcLower);
      if (xdcByPort) return { name: xdcByPort.name, periodNs: xdcByPort.periodNs };
      for (const d of domainsMap.values()) {
        if (
          d.name.toLowerCase() === srcLower ||
          (d.portName && d.portName.toLowerCase() === srcLower) ||
          (d.driverCell && d.driverCell.toLowerCase() === srcLower)
        ) {
          return { name: d.name, periodNs: d.periodNs };
        }
      }
    }
    // 3. Driving FF's parent clock domain
    if (fallbackParentDomName && domainsMap.has(fallbackParentDomName)) {
      const pd = domainsMap.get(fallbackParentDomName);
      return { name: pd.name, periodNs: pd.periodNs };
    }
    // 4. First declared primary XDC clock or primary domain
    if (xdcClocks.length > 0 && Number(xdcClocks[0].periodNs) > 0) {
      return { name: xdcClocks[0].name || xdcClocks[0].port, periodNs: Number(xdcClocks[0].periodNs) };
    }
    const firstPrimary = [...domainsMap.values()].find((d) => d.kind === 'primary');
    if (firstPrimary) return { name: firstPrimary.name, periodNs: firstPrimary.periodNs };
    return { name: null, periodNs: 10.0 };
  };

  const computeGenClockPeriodNs = (masterPeriodNs, genRule) => {
    const div = Number(genRule?.divideBy) > 0 ? Number(genRule.divideBy) : 1;
    const mul = Number(genRule?.multiplyBy) > 0 ? Number(genRule.multiplyBy) : 1;
    return Number(((masterPeriodNs * div) / mul).toFixed(3));
  };

  const matchGeneratedClockRule = (domainName, trace) => {
    const tracedNames = (trace.tracedNets || []).map((nid) => netNamesById.get(nid)).filter(Boolean);
    const driverBase = trace.driverCell ? cleanYosysName(trace.driverCell) : '';
    return exceptions.generatedClockRules.find((r) => {
      if (r.name && r.name.toLowerCase() === String(domainName || '').toLowerCase()) return true;
      for (const pat of r.targetPatterns || (r.target ? [r.target] : [])) {
        const patClean = String(pat).replace(/\/(Q|O|CLKOUT\d*)$/i, '');
        if (matchGlobPattern(pat, domainName, true) || matchGlobPattern(patClean, domainName, true)) return true;
        if (driverBase && (matchGlobPattern(pat, driverBase, true) || matchGlobPattern(patClean, driverBase, true))) return true;
        if (tracedNames.some((nm) => matchGlobPattern(pat, nm, true) || matchGlobPattern(patClean, nm, true))) return true;
      }
      return false;
    });
  };

  // Helper to trace a clock pin's net backward to determine primary vs derived clock
  const traceClockNet = (startNetId) => {
    const visited = new Set();
    const tracedNets = [startNetId];
    let curNetId = startNetId;
    let bufferedByBufg = false;
    let bufgLoc = null;

    for (let depth = 0; depth < 12; depth++) {
      if (visited.has(curNetId)) break;
      visited.add(curNetId);
      const drv = driverByNet.get(curNetId);
      if (!drv) {
        // Direct primary port net without explicit IBUF
        const netName = netNamesById.get(curNetId) || `clk_${curNetId}`;
        return {
          kind: 'primary',
          portName: netName,
          rawName: netName,
          driverCell: null,
          bufferedByBufg,
          bufgLoc,
          tracedNets
        };
      }
      if (drv.category === 'BUFG') {
        bufferedByBufg = true;
        bufgLoc = placementByCell.get(drv.cellName)?.loc || null;
        if (drv.inputs.length > 0) {
          curNetId = drv.inputs[0].netId;
          tracedNets.push(curNetId);
          continue;
        }
        break;
      }
      if (drv.category === 'MMCM') {
        const netName = netNamesById.get(startNetId) || drv.cellName;
        return {
          kind: 'generated',
          portName: null,
          rawName: netName,
          driverCell: drv.cellName,
          driverRef: drv,
          bufferedByBufg: true,
          bufgLoc: placementByCell.get(drv.cellName)?.loc || null,
          tracedNets
        };
      }
      if (drv.category === 'IOB') {
        const portName = drv.portName || netNamesById.get(curNetId) || drv.cellName;
        return {
          kind: 'primary',
          portName,
          rawName: portName,
          driverCell: drv.cellName,
          bufferedByBufg,
          bufgLoc,
          tracedNets
        };
      }
      if (drv.category === 'FF' || drv.category === 'LATCH') {
        // Flip-flop Q output driving another FF's C pin -> Divided / Derived clock!
        const candidateName =
          tracedNets.map((nid) => netNamesById.get(nid)).find((nm) => isReadableSignalName(nm)) ||
          netNamesById.get(startNetId) ||
          drv.cellName;
        return {
          kind: 'generated',
          portName: null,
          rawName: cleanYosysName(candidateName),
          driverCell: drv.cellName,
          driverRef: drv,
          bufferedByBufg,
          bufgLoc,
          tracedNets
        };
      }
      if (drv.category === 'LUT' && drv.inputs.length === 1) {
        // Single-input buffer/inverter in clock path; keep tracing
        curNetId = drv.inputs[0].netId;
        tracedNets.push(curNetId);
        continue;
      }
      // Combinational gated/derived clock from LUT
      const candidateName =
        tracedNets.map((nid) => netNamesById.get(nid)).find((nm) => isReadableSignalName(nm)) ||
        netNamesById.get(startNetId) ||
        `gen_clk_${startNetId}`;
      return {
        kind: 'generated',
        portName: null,
        rawName: cleanYosysName(candidateName),
        driverCell: drv.cellName,
        driverRef: drv,
        bufferedByBufg,
        bufgLoc,
        tracedNets
      };
    }

    const fallbackName = netNamesById.get(startNetId) || `clk_${startNetId}`;
    return {
      kind: 'primary',
      portName: fallbackName,
      rawName: fallbackName,
      driverCell: null,
      bufferedByBufg,
      bufgLoc,
      tracedNets
    };
  };

  // Resolve clock domain for every sequential cell
  const derivedDriverRefs = new Map();
  const derivedGenRules = new Map();
  for (const ff of ffCells) {
    if (!ff.clockPins || ff.clockPins.length === 0) continue;
    const clkNetId = ff.clockPins[0].netId;
    const trace = traceClockNet(clkNetId);
    for (const nid of trace.tracedNets) clockNetIds.add(nid);

    let domainName = trace.rawName;
    let periodNs = 10.0;
    let constrained = false;
    let sourceClock = null;
    let divideBy = null;
    let multiplyBy = null;

    if (trace.kind === 'primary') {
      const xdcMatch = xdcClockByPort.get(trace.portName) || xdcClocks.find((c) => c.port === trace.portName);
      if (xdcMatch) {
        domainName = xdcMatch.name || trace.portName;
        periodNs = Number(xdcMatch.periodNs) > 0 ? Number(xdcMatch.periodNs) : 10.0;
        constrained = true;
      } else {
        domainName = trace.portName || 'clk';
        periodNs = 10.0;
        constrained = false;
      }
    } else {
      // Derived / generated clock (e.g. clk_115200 or clk_div2)
      const genRule = matchGeneratedClockRule(domainName, trace);
      if (genRule) {
        domainName = genRule.name || domainName;
        const master = resolveMasterClockForGenRule(genRule);
        periodNs = computeGenClockPeriodNs(master.periodNs, genRule);
        sourceClock = master.name;
        divideBy = genRule.divideBy ?? 1;
        multiplyBy = genRule.multiplyBy ?? 1;
        constrained = true;
        derivedGenRules.set(domainName, genRule);
      } else {
        // Infer realistic period for common named clocks (e.g. clk_115200 -> ~8680 ns)
        const hzMatch = domainName.match(/(\d{4,7})/);
        if (hzMatch && /baud|uart|115200|9600|57600|38400/i.test(domainName)) {
          const hz = Number(hzMatch[1]);
          periodNs = hz > 0 ? Number((1e9 / hz).toFixed(2)) : 8680.56;
        } else {
          const basePrimaryPeriod = xdcClocks[0]?.periodNs || 10.0;
          periodNs = Number((basePrimaryPeriod * 2).toFixed(3));
        }
        constrained = false;
      }
      if (trace.driverRef) {
        derivedDriverRefs.set(domainName, trace.driverRef);
      }
    }

    const dom = ensureDomain(domainName, {
      kind: trace.kind,
      portName: trace.portName,
      sourceClock,
      periodNs,
      divideBy,
      multiplyBy,
      constrained,
      bufferedByBufg: trace.bufferedByBufg,
      bufgLoc: trace.bufgLoc,
      driverCell: trace.driverCell,
      netIds: trace.tracedNets
    });
    dom.loadFfCount++;
    clockDomainByFf.set(ff.cellName, domainName);
    const pl = placementByCell.get(ff.cellName);
    if (pl) pl.clockDomain = domainName;
  }

  // Also ensure any XDC create_clock not yet listed (e.g. combinational design with XDC clock) appears
  for (const xc of xdcClocks) {
    const name = xc.name || xc.port || 'sys_clk_pin';
    if (!domainsMap.has(name)) {
      ensureDomain(name, {
        kind: 'primary',
        portName: xc.port || null,
        periodNs: Number(xc.periodNs) > 0 ? Number(xc.periodNs) : 10.0,
        constrained: true,
        bufferedByBufg: false
      });
    }
  }

  // Link each generated clock to its parent source clock and recompute exact master-scaled period
  for (const [domName, drvRef] of derivedDriverRefs.entries()) {
    const dom = domainsMap.get(domName);
    if (!dom) continue;
    const parentDom = clockDomainByFf.get(drvRef.cellName);
    const genRule = derivedGenRules.get(domName);
    if (genRule) {
      const master = resolveMasterClockForGenRule(genRule, parentDom && parentDom !== domName ? parentDom : null);
      dom.sourceClock = master.name || dom.sourceClock;
      dom.periodNs = computeGenClockPeriodNs(master.periodNs, genRule);
      dom.frequencyMhz = Number((1000 / dom.periodNs).toFixed(3));
    } else if (parentDom && parentDom !== domName) {
      dom.sourceClock = parentDom;
    } else {
      const firstPrimary = [...domainsMap.values()].find((d) => d.kind === 'primary');
      if (firstPrimary) dom.sourceClock = firstPrimary.name;
    }
  }

  // Ensure any XDC create_generated_clock not yet listed appears with exact master-scaled period
  for (const genRule of exceptions.generatedClockRules) {
    const gName = genRule.name || genRule.target;
    if (!gName || domainsMap.has(gName)) continue;
    const master = resolveMasterClockForGenRule(genRule);
    const pNs = computeGenClockPeriodNs(master.periodNs, genRule);
    ensureDomain(gName, {
      kind: 'generated',
      portName: genRule.target || null,
      sourceClock: master.name,
      periodNs: pNs,
      divideBy: genRule.divideBy ?? 1,
      multiplyBy: genRule.multiplyBy ?? 1,
      constrained: true,
      bufferedByBufg: false
    });
  }

  // Categorize clock networks
  const allClocks = [...domainsMap.values()].map((d) => ({
    name: d.name,
    kind: d.kind,
    portName: d.portName,
    sourceClock: d.sourceClock,
    periodNs: d.periodNs,
    frequencyMhz: d.frequencyMhz,
    constrained: d.constrained,
    bufferedByBufg: d.bufferedByBufg,
    bufgLoc: d.bufgLoc,
    driverCell: d.driverCell,
    loadFfCount: d.loadFfCount
  }));

  const primaryClocks = allClocks.filter((c) => c.kind === 'primary');
  const generatedClocks = allClocks.filter((c) => c.kind === 'generated');
  const unconstrainedClocks = allClocks.filter((c) => !c.constrained && c.loadFfCount > 0);

  // Trace register-to-register clock domain crossings across combinational logic
  const sinksByNet = new Map();
  for (const cell of cells) {
    for (const inp of cell.inputs) {
      // Exclude clock pins when tracing data paths
      if (cell.clockPins.some((cp) => cp.pin === inp.pin && cp.netId === inp.netId)) continue;
      if (!sinksByNet.has(inp.netId)) sinksByNet.set(inp.netId, []);
      sinksByNet.get(inp.netId).push(cell);
    }
  }

  const pairCounts = new Map(); // `${src}|||${dst}` -> { count, samples: [] }
  const incPair = (src, dst, srcCell, dstCell) => {
    const key = `${src}|||${dst}`;
    if (!pairCounts.has(key)) pairCounts.set(key, { count: 0, samples: [] });
    const entry = pairCounts.get(key);
    entry.count++;
    if (entry.samples.length < 4) {
      entry.samples.push(`${srcCell} -> ${dstCell}`);
    }
  };

  for (const srcFf of ffCells) {
    const srcDomain = clockDomainByFf.get(srcFf.cellName);
    if (!srcDomain) continue;
    // BFS through combinational cells from srcFf outputs to reachable dst FFs
    const visitedCells = new Set([srcFf.cellName]);
    const queue = [];
    for (const out of srcFf.outputs) {
      for (const sink of sinksByNet.get(out.netId) || []) {
        queue.push(sink);
      }
    }
    let steps = 0;
    while (queue.length > 0 && steps < 400) {
      steps++;
      const cur = queue.shift();
      if (visitedCells.has(cur.cellName)) continue;
      visitedCells.add(cur.cellName);

      if (cur.category === 'FF' || cur.category === 'LATCH') {
        const dstDomain = clockDomainByFf.get(cur.cellName);
        if (dstDomain) {
          incPair(srcDomain, dstDomain, srcFf.cellName, cur.cellName);
        }
        continue;
      }
      if (cur.category === 'IOB' || cur.category === 'BUFG') continue;
      for (const out of cur.outputs) {
        for (const sink of sinksByNet.get(out.netId) || []) {
          if (!visitedCells.has(sink.cellName)) queue.push(sink);
        }
      }
    }
  }

  // Build Clock Interaction Matrix
  const clockNames = allClocks.map((c) => c.name);
  const cdcFindings = [];
  const matrix = clockNames.map((srcName) => {
    const srcDom = domainsMap.get(srcName);
    return clockNames.map((dstName) => {
      const dstDom = domainsMap.get(dstName);
      const info = pairCounts.get(`${srcName}|||${dstName}`) || { count: 0, samples: [] };
      const pathCount = info.count;

      if (srcName === dstName) {
        if (pathCount === 0) {
          return {
            src: srcName,
            dst: dstName,
            status: 'no-common',
            wns: null,
            pathCount: 0,
            summary: 'No intra-clock register paths'
          };
        }
        return {
          src: srcName,
          dst: dstName,
          status: 'safe',
          wns: null, // Populated after Post-Route STA
          pathCount,
          summary: `Timed (same clock: ${srcName})`
        };
      }

      if (pathCount === 0) {
        return {
          src: srcName,
          dst: dstName,
          status: 'no-common',
          wns: null,
          pathCount: 0,
          summary: 'No paths between domains'
        };
      }

      if (isClockPairIgnored(srcName, dstName, exceptions)) {
        return {
          src: srcName,
          dst: dstName,
          status: 'ignored',
          wns: null,
          pathCount,
          summary: 'User Ignored (set_false_path / async clock group)'
        };
      }

      // Cross-clock transfer not exempted by set_false_path -> Unsafe CDC
      const isFabricDerived = srcDom?.kind === 'generated' || dstDom?.kind === 'generated';
      const reason = isFabricDerived
        ? `Unsafe CDC (fabric-derived clock transfer ${srcName} -> ${dstName}, no set_false_path)`
        : `Unsafe CDC (asynchronous clock domains ${srcName} -> ${dstName}, no set_false_path)`;

      cdcFindings.push({
        src: srcName,
        dst: dstName,
        pathCount,
        samples: info.samples,
        reason
      });

      return {
        src: srcName,
        dst: dstName,
        status: 'unsafe',
        wns: null,
        pathCount,
        summary: reason
      };
    });
  });

  return {
    clockNetIds,
    clockDomainByFf,
    domainsMap,
    clockNetworks: {
      primaryClocks,
      generatedClocks,
      unconstrainedClocks,
      allClocks
    },
    clockInteraction: {
      clocks: clockNames,
      matrix
    },
    cdcFindings,
    exceptions
  };
}

// ============================================================================
// 8. STAGE 3: ROUTE_DESIGN — MANHATTAN ROUTER, POST-ROUTE STA, METHODOLOGY & POWER
// ============================================================================

function routeManhattanNet(driverPlace, sinkPlaces, netId, isClock) {
  const segments = [];
  let totalDist = 0;

  if (sinkPlaces.length === 0) {
    return { segments, manhattanDist: 0, routeDelayNs: 0 };
  }

  // Deterministic track offset (-3..+3) so parallel routes separate cleanly on canvas
  const trackOffset = ((stableHash(`net_${netId}`) % 7) - 3) * 1.6;

  if (isClock) {
    // Authentic H-tree / Clock Spine routing for clock nets
    const spineX = SPINE_X + trackOffset * 0.5;
    let minY = driverPlace.y;
    let maxY = driverPlace.y;
    for (const s of sinkPlaces) {
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }

    // Driver to spine
    if (Math.abs(driverPlace.x - spineX) > 0.5) {
      segments.push({ x1: driverPlace.x, y1: driverPlace.y, x2: spineX, y2: driverPlace.y });
      totalDist += Math.abs(driverPlace.x - spineX);
    }
    // Spine trunk
    if (Math.abs(maxY - minY) > 0.5) {
      segments.push({ x1: spineX, y1: minY, x2: spineX, y2: maxY });
      totalDist += Math.abs(maxY - minY);
    }
    // Group sinks into horizontal clock-row branches (every 30 die units)
    const rowBuckets = new Map();
    for (const s of sinkPlaces) {
      const rKey = Math.round(s.y / 28) * 28;
      if (!rowBuckets.has(rKey)) rowBuckets.set(rKey, []);
      rowBuckets.get(rKey).push(s);
    }
    for (const [rowY, bucket] of rowBuckets.entries()) {
      let minX = spineX;
      let maxX = spineX;
      for (const s of bucket) {
        if (s.x < minX) minX = s.x;
        if (s.x > maxX) maxX = s.x;
      }
      if (Math.abs(maxX - minX) > 0.5) {
        segments.push({ x1: minX, y1: rowY, x2: maxX, y2: rowY });
        totalDist += Math.abs(maxX - minX);
      }
      for (const s of bucket) {
        if (Math.abs(s.y - rowY) > 0.5) {
          segments.push({ x1: s.x, y1: rowY, x2: s.x, y2: s.y });
          totalDist += Math.abs(s.y - rowY);
        }
      }
    }
    const routeDelayNs = Number((0.085 + Math.min(0.45, totalDist * 0.00018)).toFixed(3));
    return {
      segments,
      manhattanDist: Number(totalDist.toFixed(1)),
      routeDelayNs
    };
  }

  // Data net: rectilinear trunk-and-branch (Z-route for single sink, Steiner-trunk for fanout)
  if (sinkPlaces.length === 1) {
    const s = sinkPlaces[0];
    const midX = Number(((driverPlace.x + s.x) / 2 + trackOffset).toFixed(2));
    if (Math.abs(driverPlace.y - s.y) < 1.0) {
      segments.push({ x1: driverPlace.x, y1: driverPlace.y, x2: s.x, y2: s.y });
    } else if (Math.abs(driverPlace.x - s.x) < 1.0) {
      segments.push({ x1: driverPlace.x, y1: driverPlace.y, x2: s.x, y2: s.y });
    } else {
      segments.push({ x1: driverPlace.x, y1: driverPlace.y, x2: midX, y2: driverPlace.y });
      segments.push({ x1: midX, y1: driverPlace.y, x2: midX, y2: s.y });
      segments.push({ x1: midX, y1: s.y, x2: s.x, y2: s.y });
    }
    totalDist = Math.abs(s.x - driverPlace.x) + Math.abs(s.y - driverPlace.y);
  } else {
    // Trunk at driver's X (shifted by trackOffset), branching horizontally to each sink
    const trunkX = Number((driverPlace.x + trackOffset).toFixed(2));
    let minY = driverPlace.y;
    let maxY = driverPlace.y;
    for (const s of sinkPlaces) {
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }
    if (Math.abs(trunkX - driverPlace.x) > 0.4) {
      segments.push({ x1: driverPlace.x, y1: driverPlace.y, x2: trunkX, y2: driverPlace.y });
      totalDist += Math.abs(trunkX - driverPlace.x);
    }
    if (Math.abs(maxY - minY) > 0.4) {
      segments.push({ x1: trunkX, y1: minY, x2: trunkX, y2: maxY });
      totalDist += Math.abs(maxY - minY);
    }
    for (const s of sinkPlaces) {
      if (Math.abs(s.x - trunkX) > 0.4) {
        segments.push({ x1: trunkX, y1: s.y, x2: s.x, y2: s.y });
        totalDist += Math.abs(s.x - trunkX);
      }
    }
  }

  // Artix-7 speed grade -1 interconnect delay model (base switchbox + RC distance + fanout load)
  const fanoutPenalty = Math.log2(Math.max(1, sinkPlaces.length)) * 0.042;
  const distDelay = (totalDist / 1000) * 1.18;
  const routeDelayNs = Number((0.145 + distDelay + fanoutPenalty).toFixed(3));

  return {
    segments,
    manhattanDist: Number(totalDist.toFixed(1)),
    routeDelayNs
  };
}

function routeAllNets(optData, placeData, clockAnalysis) {
  const routes = [];
  for (const net of optData.nets) {
    if (!net.driver) continue;
    const drvPlace = placeData.placementByCell.get(net.driver.cellName);
    if (!drvPlace) continue;

    const sinkPlaces = [];
    const sinkCellNames = [];
    for (const s of net.sinks) {
      const sp = placeData.placementByCell.get(s.cellName);
      if (sp && s.cellName !== net.driver.cellName) {
        sinkPlaces.push(sp);
        sinkCellNames.push(s.cellName);
      }
    }
    if (sinkPlaces.length === 0) continue;

    const isClock = clockAnalysis.clockNetIds.has(net.netId) || drvPlace.category === 'BUFG';
    const routed = routeManhattanNet(drvPlace, sinkPlaces, net.netId, isClock);
    routes.push({
      netName: net.netName,
      netId: net.netId,
      isClock,
      isCritical: false,
      driverCell: net.driver.cellName,
      driverLoc: drvPlace.loc,
      sinkCells: sinkCellNames,
      sinkCount: sinkCellNames.length,
      manhattanDist: routed.manhattanDist,
      routeDelayNs: routed.routeDelayNs,
      segments: routed.segments
    });
  }
  return routes;
}

function runPhysOptDesign(optData, placeData, clockAnalysis, parsedXdc, synthesisResult, { strategy = 'Performance_Explore', isPostRoute = false } = {}) {
  const baselineRoutes = routeAllNets(optData, placeData, clockAnalysis);
  const baselineTiming = computePostRouteTiming(optData, placeData, baselineRoutes, clockAnalysis, parsedXdc, synthesisResult);
  const wnsBefore = baselineTiming.wns;

  const { cells, nets } = optData;
  const { placementByCell, cellPlacementsByName, sliceOccupancy, pblockBoundsByCell } = placeData;

  const cellByName = new Map(cells.map((c) => [c.cellName, c]));
  const neighborsByCell = new Map();
  const addNbr = (a, b, isCrit = false) => {
    if (a === b) return;
    if (!neighborsByCell.has(a)) neighborsByCell.set(a, []);
    neighborsByCell.get(a).push({ cellName: b, weight: isCrit ? 2.5 : 1.0 });
  };
  const critSet = new Set(baselineTiming.criticalCellNames || []);
  for (const net of nets) {
    if (!net.driver || clockAnalysis.clockNetIds.has(net.netId)) continue;
    const dName = net.driver.cellName;
    for (const s of net.sinks) {
      if (s.cellName === dName) continue;
      const bothCrit = critSet.has(dName) && critSet.has(s.cellName);
      addNbr(dName, s.cellName, bothCrit);
      addNbr(s.cellName, dName, bothCrit);
    }
  }

  // Identify high-fanout non-clock nets (>= 16 sinks, or >= 6 sinks on smaller designs)
  const highFanoutNets = baselineRoutes.filter((r) => !r.isClock && r.sinkCount >= 6);
  const highFanoutDrivers = new Set(highFanoutNets.map((r) => r.driverCell));

  const getSliceState = (sx, sy) => {
    const key = `${sx}_${sy}`;
    if (!sliceOccupancy.has(key)) {
      sliceOccupancy.set(key, { luts: [], ffs: [], carry4: false, muxes: [] });
    }
    return sliceOccupancy.get(key);
  };

  const freeSliceBel = (pl) => {
    const st = sliceOccupancy.get(`${pl.sliceX}_${pl.sliceY}`);
    if (!st) return;
    if (pl.category === 'LUT' || pl.category === 'LUTRAM') {
      st.luts = st.luts.filter((b) => b !== pl.bel);
    } else if (pl.category === 'FF' || pl.category === 'LATCH') {
      st.ffs = st.ffs.filter((b) => b !== pl.bel);
    } else if (pl.category === 'MUXF') {
      st.muxes = st.muxes.filter((b) => b !== pl.bel);
    } else if (pl.category === 'CARRY4') {
      st.carry4 = false;
    }
  };

  const tryAllocSliceBelAt = (sx, sy, kind) => {
    if (sx < 0 || sx > 65 || sy < 0 || sy > 149) return null;
    const st = getSliceState(sx, sy);
    if (kind === 'LUT' || kind === 'LUTRAM') {
      if (st.luts.length < 4) {
        const bel = ARTIX7_DIE_SPEC.sliceGrid.lutBels.find((b) => !st.luts.includes(b));
        if (!bel) return null;
        st.luts.push(bel);
        return { sliceX: sx, sliceY: sy, bel, siteType: kind === 'LUTRAM' ? 'SLICEM' : (sx % 4 === 0 ? 'SLICEM' : 'SLICEL') };
      }
    } else if (kind === 'FF' || kind === 'LATCH') {
      if (st.ffs.length < 4) {
        const bel = ARTIX7_DIE_SPEC.sliceGrid.ffBels.find((b) => !st.ffs.includes(b));
        if (!bel) return null;
        st.ffs.push(bel);
        return { sliceX: sx, sliceY: sy, bel, siteType: sx % 4 === 0 ? 'SLICEM' : 'SLICEL' };
      }
    } else if (kind === 'MUXF') {
      if (st.muxes.length < 3) {
        const bel = ARTIX7_DIE_SPEC.sliceGrid.muxBels.find((b) => !st.muxes.includes(b));
        if (!bel) return null;
        st.muxes.push(bel);
        return { sliceX: sx, sliceY: sy, bel, siteType: 'SLICEL' };
      }
    }
    return null;
  };

  const computeWeightedDist = (cellName, candX, candY) => {
    const nbrs = neighborsByCell.get(cellName) || [];
    let total = 0;
    for (const n of nbrs) {
      const np = placementByCell.get(n.cellName);
      if (!np) continue;
      total += (Math.abs(np.x - candX) + Math.abs(np.y - candY)) * n.weight;
    }
    return total;
  };

  // Candidate fabric cells: critical-path LUTs/MUXFs first, then high-fanout drivers, then critical FFs
  const movableCategories = new Set(['LUT', 'LUTRAM', 'MUXF', 'FF']);
  const candidateNames = [];
  const seenCand = new Set();
  for (const name of [...critSet, ...highFanoutDrivers]) {
    if (seenCand.has(name)) continue;
    const pl = placementByCell.get(name);
    if (pl && movableCategories.has(pl.category) && Number.isFinite(pl.sliceX)) {
      seenCand.add(name);
      candidateNames.push(name);
    }
  }
  // Sort so LUTs/MUXFs optimize before FFs
  const catRank = { LUT: 0, LUTRAM: 0, MUXF: 1, FF: 2 };
  candidateNames.sort((a, b) => {
    const ra = catRank[placementByCell.get(a)?.category] ?? 9;
    const rb = catRank[placementByCell.get(b)?.category] ?? 9;
    return ra !== rb ? ra - rb : a.localeCompare(b);
  });

  let cellsMoved = 0;
  for (const cName of candidateNames) {
    const pl = placementByCell.get(cName);
    const nbrs = neighborsByCell.get(cName);
    if (!pl || !nbrs || nbrs.length === 0) continue;

    let sumX = 0;
    let sumY = 0;
    let sumW = 0;
    for (const n of nbrs) {
      const np = placementByCell.get(n.cellName);
      if (!np) continue;
      sumX += np.x * n.weight;
      sumY += np.y * n.weight;
      sumW += n.weight;
    }
    if (sumW <= 0) continue;

    let midX = sumX / sumW;
    let midY = sumY / sumW;
    if (midX > LEFT_FABRIC_X1 && midX < RIGHT_FABRIC_X0) {
      midX = midX < SPINE_X ? LEFT_FABRIC_X1 - 6 : RIGHT_FABRIC_X0 + 6;
    }
    const pbBounds = pblockBoundsByCell ? pblockBoundsByCell.get(cName) : null;
    const minSX = pbBounds ? pbBounds.x0 : 0;
    const maxSX = pbBounds ? pbBounds.x1 : 65;
    const minSY = pbBounds ? pbBounds.y0 : 0;
    const maxSY = pbBounds ? pbBounds.y1 : 149;

    const targetSlice = dieCoordsToSlice(midX, midY);
    const targetSX = Math.max(minSX, Math.min(maxSX, targetSlice.sliceX));
    const targetSY = Math.max(minSY, Math.min(maxSY, targetSlice.sliceY));

    const curCost = computeWeightedDist(cName, pl.x, pl.y);
    let bestCandidate = null;
    let bestCost = curCost - 1.5; // require genuine wirelength reduction

    for (let radius = 0; radius <= 6; radius++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const dy1 = radius - Math.abs(dx);
        const pts = dy1 === 0 ? [[targetSX + dx, targetSY]] : [[targetSX + dx, targetSY + dy1], [targetSX + dx, targetSY - dy1]];
        for (const [cx, cy] of pts) {
          if (cx < minSX || cx > maxSX || cy < minSY || cy > maxSY) continue;
          if (cx === pl.sliceX && cy === pl.sliceY) continue;
          const st = sliceOccupancy.get(`${cx}_${cy}`);
          const hasFree =
            !st ||
            ((pl.category === 'LUT' || pl.category === 'LUTRAM') && st.luts.length < 4) ||
            ((pl.category === 'FF' || pl.category === 'LATCH') && st.ffs.length < 4) ||
            (pl.category === 'MUXF' && st.muxes.length < 3);
          if (!hasFree) continue;
          const coords = sliceToDieCoords(cx, cy);
          const cost = computeWeightedDist(cName, coords.x, coords.y);
          if (cost < bestCost) {
            bestCost = cost;
            bestCandidate = { sx: cx, sy: cy, coords };
          }
        }
      }
      if (bestCandidate && radius >= 2) break;
    }

    if (bestCandidate) {
      freeSliceBel(pl);
      const newSlot = tryAllocSliceBelAt(bestCandidate.sx, bestCandidate.sy, pl.category);
      if (newSlot) {
        pl.sliceX = newSlot.sliceX;
        pl.sliceY = newSlot.sliceY;
        pl.loc = `SLICE_X${newSlot.sliceX}Y${newSlot.sliceY}`;
        pl.bel = newSlot.bel;
        pl.siteType = newSlot.siteType;
        pl.clockRegion = getClockRegionForSlice(newSlot.sliceX, newSlot.sliceY);
        pl.x = bestCandidate.coords.x;
        pl.y = bestCandidate.coords.y;
        if (cellPlacementsByName[cName]) {
          cellPlacementsByName[cName].loc = pl.loc;
          cellPlacementsByName[cName].bel = pl.bel;
          cellPlacementsByName[cName].clockRegion = pl.clockRegion;
          cellPlacementsByName[cName].x = pl.x;
          cellPlacementsByName[cName].y = pl.y;
          cellPlacementsByName[cName].siteType = pl.siteType;
        }
        cellsMoved++;
      } else {
        // Restore original slot on unlikely failure
        tryAllocSliceBelAt(pl.sliceX, pl.sliceY, pl.category);
      }
    }
  }

  // Recompute occupied slices
  let occupiedSlices = 0;
  for (const st of sliceOccupancy.values()) {
    if (st.luts.length > 0 || st.ffs.length > 0 || st.carry4 || st.muxes.length > 0) {
      occupiedSlices++;
    }
  }
  placeData.uniqueSlicesUsed = occupiedSlices;

  return {
    ran: true,
    strategy,
    isPostRoute,
    cellsMoved,
    highFanoutNetsFound: highFanoutNets.length,
    criticalCellsAnalyzed: critSet.size,
    wnsBefore
  };
}

function computePostRouteTiming(optData, placeData, routes, clockAnalysis, parsedXdc, synthesisResult) {
  const { cells } = optData;
  const { placementByCell } = placeData;
  const { clockDomainByFf, domainsMap, clockNetworks, exceptions } = clockAnalysis;

  const corners = {
    slow: { process: 'Slow', voltage: 0.95, tempC: 85 },
    fast: { process: 'Fast', voltage: 1.05, tempC: 0 }
  };
  const FAST_CORNER_SCALE = 0.38;
  const HOLD_CLOCK_SKEW_NS = 0.085;
  const HOLD_CRPR_NS = 0.025;

  const routeByNetId = new Map(routes.map((r) => [r.netId, r]));

  // Build forward combinational adjacency (excluding clock pins)
  const outEdgesByCell = new Map();
  const sinksByNet = new Map();
  for (const cell of cells) {
    for (const inp of cell.inputs) {
      if (cell.clockPins.some((cp) => cp.pin === inp.pin && cp.netId === inp.netId)) continue;
      if (!sinksByNet.has(inp.netId)) sinksByNet.set(inp.netId, []);
      sinksByNet.get(inp.netId).push({ cell, pin: inp.pin, netId: inp.netId });
    }
  }
  for (const cell of cells) {
    const edges = [];
    for (const out of cell.outputs) {
      const route = routeByNetId.get(out.netId);
      const rDelay = route ? route.routeDelayNs : 0.16;
      const netName = route ? route.netName : `net_${out.netId}`;
      for (const sink of sinksByNet.get(out.netId) || []) {
        if (sink.cell.cellName === cell.cellName && cell.category !== 'FF' && cell.category !== 'LATCH') continue;
        edges.push({
          to: sink.cell,
          netId: out.netId,
          netName,
          routeDelayNs: rDelay
        });
      }
    }
    outEdgesByCell.set(cell.cellName, edges);
  }

  const getCellDelay = (c) => CELL_DELAY_NS[c.cellType] ?? 0.145;

  // XDC Timing Constraint lookup helpers
  const xdcClocks = Array.isArray(parsedXdc?.clocks) ? parsedXdc.clocks : [];
  const inputDelayRules = exceptions.inputDelays || [];
  const outputDelayRules = exceptions.outputDelays || [];
  const falsePathRules = exceptions.falsePaths || [];
  const multicycleRules = exceptions.multicyclePaths || [];
  const maxDelayRules = exceptions.maxDelays || [];
  const minDelayRules = exceptions.minDelays || [];
  const clockGroupRules = exceptions.clockGroups || [];
  const clockUncertaintyRules = exceptions.clockUncertainties || [];

  const clockPortNames = new Set(
    [...xdcClocks.map((c) => c.port), ...clockNetworks.allClocks.map((c) => c.portName)].filter(Boolean)
  );

  const resolveClockDomainName = (rawName) => {
    if (!rawName) return null;
    if (domainsMap.has(rawName)) return rawName;
    const lower = String(rawName).toLowerCase();
    for (const d of domainsMap.values()) {
      if (d.name.toLowerCase() === lower || (d.portName && d.portName.toLowerCase() === lower)) {
        return d.name;
      }
    }
    return null;
  };

  const matchPortPattern = (pat, portName) => {
    if (!pat || !portName) return false;
    if (pat === '*') return true;
    if (matchGlobPattern(pat, portName)) return true;
    // Match vector base name e.g. `sw` matches `sw[0]`
    if (!pat.includes('[') && portName.startsWith(`${pat}[`)) return true;
    return false;
  };

  const resolvePortDelayByClock = (rules, portName, isClockPort = false) => {
    const byClock = new Map();
    for (const r of rules) {
      const matched = (r.ports || []).some((pat) => {
        if (isClockPort && (pat === '*' || r.targetKind === 'all_inputs' || r.targetKind === 'all_outputs')) {
          return false;
        }
        return matchPortPattern(pat, portName);
      });
      if (!matched) continue;
      const resolvedClk = resolveClockDomainName(r.clock);
      if (!resolvedClk) continue;
      if (!byClock.has(resolvedClk)) {
        byClock.set(resolvedClk, { clockName: resolvedClk, hasMax: false, hasMin: false, maxNs: null, minNs: null });
      }
      const entry = byClock.get(resolvedClk);
      if (r.isMax && Number.isFinite(r.valueNs)) {
        entry.hasMax = true;
        entry.maxNs = entry.maxNs === null ? r.valueNs : Math.max(entry.maxNs, r.valueNs);
      }
      if (r.isMin && Number.isFinite(r.valueNs)) {
        entry.hasMin = true;
        entry.minNs = entry.minNs === null ? r.valueNs : Math.min(entry.minNs, r.valueNs);
      }
    }
    return byClock;
  };

  const matchEndpointSpec = (spec, { cell, portName, clockName }) => {
    if (!spec || !Array.isArray(spec.patterns) || spec.patterns.length === 0) return true;
    if (spec.kind === 'all_inputs') return cell.category === 'IOB' && cell.direction !== 'output';
    if (spec.kind === 'all_outputs') return cell.category === 'IOB' && cell.direction === 'output';
    if (spec.kind === 'all_registers') return cell.category === 'FF' || cell.category === 'LATCH';

    for (const pat of spec.patterns) {
      if (pat === '*') return true;
      if (spec.kind === 'clocks') {
        if (clockName && matchGlobPattern(pat, clockName, true)) return true;
        const dom = clockName ? domainsMap.get(clockName) : null;
        if (dom?.portName && matchGlobPattern(pat, dom.portName, true)) return true;
      } else if (spec.kind === 'ports') {
        if (portName && matchPortPattern(pat, portName)) return true;
      } else if (spec.kind === 'cells' || spec.kind === 'pins' || spec.kind === 'nets') {
        const patNoPin = pat.replace(/\/[^/]+$/, '');
        if (
          matchGlobPattern(pat, cell.cellName) ||
          matchGlobPattern(patNoPin, cell.cellName) ||
          (cell.moduleName && matchGlobPattern(pat, `${cell.moduleName}/${cell.cellName}`)) ||
          (portName && matchPortPattern(pat, portName))
        ) {
          return true;
        }
      } else {
        // generic bare token
        if (
          (clockName && matchGlobPattern(pat, clockName, true)) ||
          (portName && matchPortPattern(pat, portName)) ||
          matchGlobPattern(pat, cell.cellName)
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const matchThroughSpecs = (throughList, hops) => {
    if (!Array.isArray(throughList) || throughList.length === 0) return true;
    for (const spec of throughList) {
      const hit = (hops || []).some((h) => {
        const nm = h.cell?.cellName || '';
        const net = h.netName || '';
        return (spec.patterns || []).some(
          (pat) => matchGlobPattern(pat, nm) || matchGlobPattern(pat.replace(/\/[^/]+$/, ''), nm) || matchGlobPattern(pat, net)
        );
      });
      if (!hit) return false;
    }
    return true;
  };

  const matchPathRule = (rule, { sp, nxt, spClk, dstClk, hops }) => {
    const hasFilter = Boolean(rule.from || rule.to || (rule.through && rule.through.length > 0));
    if (!hasFilter) return false;
    if (rule.from && !matchEndpointSpec(rule.from, { cell: sp, portName: sp.portName, clockName: spClk })) {
      return false;
    }
    if (rule.to && !matchEndpointSpec(rule.to, { cell: nxt, portName: nxt.portName, clockName: dstClk })) {
      return false;
    }
    if (rule.through && rule.through.length > 0 && !matchThroughSpecs(rule.through, hops)) {
      return false;
    }
    return true;
  };

  const getClockUncertaintyForPath = (spClk, dstClk) => {
    let setupUncNs = 0;
    let holdUncNs = 0;
    for (const u of clockUncertaintyRules) {
      let matches = false;
      const hasTargets = Array.isArray(u.targets) && u.targets.length > 0;
      const hasFromTo = Boolean(u.from || u.to);
      if (!hasTargets && !hasFromTo) {
        matches = true;
      } else if (hasTargets) {
        matches = u.targets.some(
          (pat) =>
            (dstClk && matchGlobPattern(pat, dstClk, true)) ||
            (spClk && matchGlobPattern(pat, spClk, true)) ||
            (dstClk && domainsMap.get(dstClk)?.portName && matchGlobPattern(pat, domainsMap.get(dstClk).portName, true))
        );
      } else if (hasFromTo) {
        const fm = !u.from || (spClk && u.from.patterns.some((p) => matchGlobPattern(p, spClk, true)));
        const tm = !u.to || (dstClk && u.to.patterns.some((p) => matchGlobPattern(p, dstClk, true)));
        matches = Boolean(fm && tm);
      }
      if (matches) {
        if (u.setup) setupUncNs = u.valueNs;
        if (u.hold) holdUncNs = u.valueNs;
      }
    }
    return { setupUncNs, holdUncNs };
  };

  // Startpoints: FFs/LATCHes and input IOBs
  const startpoints = cells.filter(
    (c) => c.category === 'FF' || c.category === 'LATCH' || (c.category === 'IOB' && c.direction !== 'output')
  );

  let bestConstrainedRegToReg = null;
  let bestRegToReg = null;
  let bestAnyPath = null;
  let globalMinIntraRouteNs = Infinity;
  let globalMinRegToRegDelayNs = Infinity;
  let globalMinHoldSlackNs = Infinity;
  let hasMaxDelayConstrainedPath = false;
  const perClockWorst = new Map();
  const unconstrainedMap = new Map();
  const userIgnoredPathsMap = new Map();
  const matchedFalsePathIndices = new Set();
  const matchedClockGroupIndices = new Set();

  const recordClockEndpoint = (
    clkName,
    setupArrivalNs,
    setupReqNs,
    pathObj,
    minRouteForPair = null,
    opts = {}
  ) => {
    const {
      setupSlackNs = Number((setupReqNs - setupArrivalNs).toFixed(3)),
      holdSlackNs = null,
      ignoreSetup = false,
      ignoreHold = false,
      basePeriodNs = setupReqNs
    } = opts;

    if (!perClockWorst.has(clkName)) {
      perClockWorst.set(clkName, {
        clock: clkName,
        periodNs: basePeriodNs,
        worstTotalNs: 0,
        minRouteNs: Infinity,
        endpoints: 0,
        failingEndpoints: 0,
        holdEndpoints: 0,
        holdFailingEndpoints: 0,
        worstPath: null,
        endpointWorstSlack: new Map(),
        endpointWorstHoldSlack: new Map(),
        pairWorstPath: new Map()
      });
    }
    const rec = perClockWorst.get(clkName);
    const epKey =
      pathObj.endCell.category === 'IOB'
        ? (pathObj.endCell.portName || pathObj.endCell.cellName)
        : (pathObj.endCell.cellName || pathObj.endCell.portName);

    if (!ignoreSetup) {
      if (!rec.endpointWorstSlack.has(epKey) || setupSlackNs < rec.endpointWorstSlack.get(epKey)) {
        rec.endpointWorstSlack.set(epKey, setupSlackNs);
      }
      rec.endpoints = rec.endpointWorstSlack.size;
    }

    if (!ignoreHold && Number.isFinite(holdSlackNs)) {
      if (!rec.endpointWorstHoldSlack.has(epKey) || holdSlackNs < rec.endpointWorstHoldSlack.get(epKey)) {
        rec.endpointWorstHoldSlack.set(epKey, holdSlackNs);
      }
      rec.holdEndpoints = rec.endpointWorstHoldSlack.size;
      if (holdSlackNs < globalMinHoldSlackNs) globalMinHoldSlackNs = holdSlackNs;
    }

    const routeCandidate = Number.isFinite(minRouteForPair) ? minRouteForPair : pathObj.routeDelayNs;
    if (Number.isFinite(routeCandidate) && routeCandidate < rec.minRouteNs) {
      rec.minRouteNs = routeCandidate;
    }

    if (!ignoreSetup && setupArrivalNs > rec.worstTotalNs) {
      rec.worstTotalNs = setupArrivalNs;
      rec.worstPath = pathObj;
    }

    if (!ignoreSetup) {
      const srcName = pathObj.startCell.portName || pathObj.startCell.cellName;
      const dstName = pathObj.endCell.portName || pathObj.endCell.cellName;
      const pairKey = `${srcName}-->${dstName}`;
      const prevPair = rec.pairWorstPath.get(pairKey);
      if (!prevPair || setupSlackNs < prevPair.slackNs) {
        rec.pairWorstPath.set(pairKey, {
          source: srcName,
          destination: dstName,
          sourceClock: pathObj.srcClock || clkName,
          destClock: pathObj.dstClock || clkName,
          slackNs: setupSlackNs,
          holdSlackNs: Number.isFinite(holdSlackNs) ? holdSlackNs : null,
          delayNs: setupArrivalNs,
          logicDelayNs: pathObj.logicDelayNs,
          routeDelayNs: pathObj.routeDelayNs,
          requirementNs: setupReqNs,
          levels: pathObj.hops.filter((h) => h.cell.category !== 'IOB' && h.cell.category !== 'FF' && h.cell.category !== 'LATCH').length,
          hops: pathObj.hops
        });
      }
    }
  };

  // Exact topological DAG longest-path (Setup) & shortest-path (Hold) search from each startpoint
  for (const sp of startpoints) {
    const spDelay = getCellDelay(sp);
    const spIsReg = sp.category === 'FF' || sp.category === 'LATCH';
    const spIsInIob = sp.category === 'IOB' && sp.direction !== 'output';
    const spClk = spIsReg ? clockDomainByFf.get(sp.cellName) : null;
    const spInDelays =
      spIsInIob && inputDelayRules.length > 0
        ? resolvePortDelayByClock(inputDelayRules, sp.portName, clockPortNames.has(sp.portName))
        : null;

    const coneCells = new Map();
    const directEdgesToCone = [];
    const epMax = new Map();
    const epMin = new Map();

    const recordEndpointCandidate = (nxt, prevCellName, edge, maxLogic, maxRoute, minLogic, minRoute) => {
      const nxtIsReg = nxt.category === 'FF' || nxt.category === 'LATCH';
      const setupOrBufDelay = nxtIsReg ? 0.095 : getCellDelay(nxt);

      const totalMaxLogic = maxLogic + setupOrBufDelay;
      const totalMaxRoute = maxRoute + edge.routeDelayNs;
      const totalMax = totalMaxLogic + totalMaxRoute;
      const prevMax = epMax.get(nxt.cellName);
      if (!prevMax || totalMax > prevMax.total) {
        epMax.set(nxt.cellName, {
          cell: nxt,
          logicSum: totalMaxLogic,
          routeSum: totalMaxRoute,
          total: totalMax,
          prevCellName,
          edge
        });
      }

      const totalMinLogic = minLogic + setupOrBufDelay;
      const totalMinRoute = minRoute + edge.routeDelayNs;
      const totalMin = totalMinLogic + totalMinRoute;
      const prevMin = epMin.get(nxt.cellName);
      if (!prevMin || totalMin < prevMin.total) {
        epMin.set(nxt.cellName, {
          logicSum: totalMinLogic,
          routeSum: totalMinRoute,
          total: totalMin
        });
      }
    };

    // Step 1: Collect reachable combinational cone from `sp` via BFS (stops at FF/LATCH/IOB/BUFG)
    const bfsQueue = [];
    for (const edge of outEdgesByCell.get(sp.cellName) || []) {
      const nxt = edge.to;
      const nxtIsReg = nxt.category === 'FF' || nxt.category === 'LATCH';
      const nxtIsOutIob = nxt.category === 'IOB' && nxt.direction === 'output';
      if (nxtIsReg || nxtIsOutIob) {
        recordEndpointCandidate(nxt, null, edge, spDelay, 0, spDelay, 0);
      } else if (nxt.category !== 'BUFG' && nxt.category !== 'IOB') {
        directEdgesToCone.push(edge);
        if (!coneCells.has(nxt.cellName) && coneCells.size < 4000) {
          coneCells.set(nxt.cellName, nxt);
          bfsQueue.push(nxt);
        }
      }
    }

    let qIdx = 0;
    while (qIdx < bfsQueue.length) {
      const cur = bfsQueue[qIdx++];
      for (const edge of outEdgesByCell.get(cur.cellName) || []) {
        const nxt = edge.to;
        if (nxt.category === 'FF' || nxt.category === 'LATCH' || nxt.category === 'BUFG' || nxt.category === 'IOB') {
          continue;
        }
        if (!coneCells.has(nxt.cellName) && coneCells.size < 4000) {
          coneCells.set(nxt.cellName, nxt);
          bfsQueue.push(nxt);
        }
      }
    }

    // Step 2: Topological relaxation (Kahn's algorithm) across the combinational cone
    const inDeg = new Map();
    for (const cname of coneCells.keys()) inDeg.set(cname, 0);
    for (const cur of coneCells.values()) {
      for (const edge of outEdgesByCell.get(cur.cellName) || []) {
        if (coneCells.has(edge.to.cellName)) {
          inDeg.set(edge.to.cellName, inDeg.get(edge.to.cellName) + 1);
        }
      }
    }

    const maxState = new Map();
    const minState = new Map();

    for (const edge of directEdgesToCone) {
      const nxt = edge.to;
      if (!coneCells.has(nxt.cellName)) continue;
      const nxtLogic = getCellDelay(nxt);
      const logicSum = spDelay + nxtLogic;
      const routeSum = edge.routeDelayNs;
      const total = logicSum + routeSum;

      const prevMax = maxState.get(nxt.cellName);
      if (!prevMax || total > prevMax.total) {
        maxState.set(nxt.cellName, { logicSum, routeSum, total, depth: 1, prevCellName: null, edge });
      }
      const prevMin = minState.get(nxt.cellName);
      if (!prevMin || total < prevMin.total) {
        minState.set(nxt.cellName, { logicSum, routeSum, total });
      }
    }

    const topoQueue = [];
    for (const [cname, deg] of inDeg.entries()) {
      if (deg === 0) topoQueue.push(cname);
    }

    let tIdx = 0;
    while (tIdx < topoQueue.length) {
      const curName = topoQueue[tIdx++];
      const curMax = maxState.get(curName);
      const curMin = minState.get(curName);

      for (const edge of outEdgesByCell.get(curName) || []) {
        const nxt = edge.to;
        const nxtIsReg = nxt.category === 'FF' || nxt.category === 'LATCH';
        const nxtIsOutIob = nxt.category === 'IOB' && nxt.direction === 'output';

        if (nxtIsReg || nxtIsOutIob) {
          if (curMax && curMin) {
            recordEndpointCandidate(
              nxt,
              curName,
              edge,
              curMax.logicSum,
              curMax.routeSum,
              curMin.logicSum,
              curMin.routeSum
            );
          }
          continue;
        }

        if (!coneCells.has(nxt.cellName)) continue;

        if (curMax && curMax.depth < 64) {
          const nxtLogic = getCellDelay(nxt);
          const candMaxLogic = curMax.logicSum + nxtLogic;
          const candMaxRoute = curMax.routeSum + edge.routeDelayNs;
          const candMaxTotal = candMaxLogic + candMaxRoute;
          const prevMax = maxState.get(nxt.cellName);
          if (!prevMax || candMaxTotal > prevMax.total) {
            maxState.set(nxt.cellName, {
              logicSum: candMaxLogic,
              routeSum: candMaxRoute,
              total: candMaxTotal,
              depth: curMax.depth + 1,
              prevCellName: curName,
              edge
            });
          }
        }
        if (curMin) {
          const nxtLogic = getCellDelay(nxt);
          const candMinLogic = curMin.logicSum + nxtLogic;
          const candMinRoute = curMin.routeSum + edge.routeDelayNs;
          const candMinTotal = candMinLogic + candMinRoute;
          const prevMin = minState.get(nxt.cellName);
          if (!prevMin || candMinTotal < prevMin.total) {
            minState.set(nxt.cellName, {
              logicSum: candMinLogic,
              routeSum: candMinRoute,
              total: candMinTotal
            });
          }
        }

        const nextDeg = inDeg.get(nxt.cellName) - 1;
        inDeg.set(nxt.cellName, nextDeg);
        if (nextDeg === 0) topoQueue.push(nxt.cellName);
      }
    }

    const buildHops = (epEntry) => {
      const rev = [];
      const nxt = epEntry.cell;
      const nxtIsReg = nxt.category === 'FF' || nxt.category === 'LATCH';
      const setupOrBufDelay = nxtIsReg ? 0.095 : getCellDelay(nxt);
      rev.push({
        cell: nxt,
        netId: epEntry.edge.netId,
        netName: epEntry.edge.netName,
        logicNs: setupOrBufDelay,
        routeNs: epEntry.edge.routeDelayNs
      });
      let cursor = epEntry.prevCellName;
      const seen = new Set();
      while (cursor && !seen.has(cursor)) {
        seen.add(cursor);
        const st = maxState.get(cursor);
        const cObj = coneCells.get(cursor);
        if (!st || !cObj) break;
        rev.push({
          cell: cObj,
          netId: st.edge.netId,
          netName: st.edge.netName,
          logicNs: getCellDelay(cObj),
          routeNs: st.edge.routeDelayNs
        });
        cursor = st.prevCellName;
      }
      rev.push({ cell: sp, netId: null, netName: null, logicNs: spDelay, routeNs: 0 });
      rev.reverse();
      return rev;
    };

    for (const [endName, epEntry] of epMax.entries()) {
      const nxt = epEntry.cell;
      const nxtIsReg = nxt.category === 'FF' || nxt.category === 'LATCH';
      const nxtIsOutIob = nxt.category === 'IOB' && nxt.direction === 'output';
      const totalLogic = Number(epEntry.logicSum.toFixed(3));
      const totalRoute = Number(epEntry.routeSum.toFixed(3));
      const totalNs = Number((totalLogic + totalRoute).toFixed(3));
      const minEntry = epMin.get(endName);
      const minPairRouteNs = minEntry ? Number(minEntry.routeSum.toFixed(3)) : totalRoute;
      const minPairTotalNs = minEntry ? Number(minEntry.total.toFixed(3)) : totalNs;
      // Fast-corner pure data path delay (excludes destination FF setup time 0.095 ns)
      const rawMinDataDelayNs = minEntry
        ? Math.max(0.05, minEntry.logicSum - (nxtIsReg ? 0.095 : 0) + minEntry.routeSum)
        : Math.max(0.05, totalLogic - (nxtIsReg ? 0.095 : 0) + totalRoute);
      const fastMinDataDelayNs = Number((rawMinDataDelayNs * FAST_CORNER_SCALE).toFixed(3));

      const dstClk = nxtIsReg ? clockDomainByFf.get(nxt.cellName) : null;
      const nxtOutDelays =
        nxtIsOutIob && outputDelayRules.length > 0
          ? resolvePortDelayByClock(outputDelayRules, nxt.portName, false)
          : null;

      // Determine matching input/output delay clock
      let matchedInDelay = null;
      if (spIsInIob && nxtIsReg && dstClk && spInDelays) {
        matchedInDelay = spInDelays.get(dstClk) || null;
      }
      let matchedOutDelay = null;
      if (spIsReg && spClk && nxtIsOutIob && nxtOutDelays) {
        matchedOutDelay = nxtOutDelays.get(spClk) || null;
      }
      let matchedIoBoth = null;
      if (spIsInIob && nxtIsOutIob && spInDelays && nxtOutDelays) {
        for (const [cName, inSpec] of spInDelays.entries()) {
          if (nxtOutDelays.has(cName) && domainsMap.get(cName)?.constrained) {
            matchedIoBoth = { clockName: cName, inSpec, outSpec: nxtOutDelays.get(cName) };
            break;
          }
        }
      }

      const effSrcClk = spClk || matchedInDelay?.clockName || matchedIoBoth?.clockName || null;
      const effDstClk = dstClk || matchedOutDelay?.clockName || matchedIoBoth?.clockName || null;

      const pathObj = {
        startCell: sp,
        endCell: nxt,
        isRegToReg: spIsReg && nxtIsReg,
        srcClock: effSrcClk,
        dstClock: effDstClk,
        logicDelayNs: totalLogic,
        routeDelayNs: totalRoute,
        totalPathNs: totalNs,
        hops: buildHops(epEntry)
      };

      // Check set_false_path & set_clock_groups exclusions
      let ignoreSetup = false;
      let ignoreHold = false;
      let ignoreExceptionLabel = null;
      let ignoreRuleFrom = null;
      let ignoreRuleThrough = null;
      let ignoreRuleTo = null;

      for (let fpIdx = 0; fpIdx < falsePathRules.length; fpIdx++) {
        const fp = falsePathRules[fpIdx];
        if (matchPathRule(fp, { sp, nxt, spClk: effSrcClk, dstClk: effDstClk, hops: pathObj.hops })) {
          matchedFalsePathIndices.add(fpIdx);
          if (fp.setup) ignoreSetup = true;
          if (fp.hold) ignoreHold = true;
          ignoreExceptionLabel = 'set_false_path';
          ignoreRuleFrom = fp.from?.raw || (sp.portName || sp.cellName);
          ignoreRuleThrough = fp.through?.length ? fp.through.map((t) => t.raw).join(' -> ') : '--';
          ignoreRuleTo = fp.to?.raw || (nxt.portName || nxt.cellName);
        }
      }

      if (!ignoreSetup && effSrcClk && effDstClk && effSrcClk !== effDstClk) {
        for (let cgIdx = 0; cgIdx < clockGroupRules.length; cgIdx++) {
          const cg = clockGroupRules[cgIdx];
          const srcGrp = cg.groups.findIndex((g) => g.some((p) => matchGlobPattern(p, effSrcClk, true)));
          const dstGrp = cg.groups.findIndex((g) => g.some((p) => matchGlobPattern(p, effDstClk, true)));
          if (srcGrp !== -1 && dstGrp !== -1 && srcGrp !== dstGrp) {
            matchedClockGroupIndices.add(cgIdx);
            ignoreSetup = true;
            ignoreHold = true;
            ignoreExceptionLabel = `set_clock_groups -${cg.relation}`;
            ignoreRuleFrom = effSrcClk;
            ignoreRuleThrough = '--';
            ignoreRuleTo = effDstClk;
            break;
          }
        }
      }

      if (ignoreSetup || ignoreHold) {
        const srcNm = sp.portName || sp.cellName;
        const dstNm = nxt.portName || nxt.cellName;
        const igKey = `${srcNm}-->${dstNm}`;
        if (!userIgnoredPathsMap.has(igKey) && userIgnoredPathsMap.size < 128) {
          userIgnoredPathsMap.set(igKey, {
            name: `Ignored Path ${userIgnoredPathsMap.size + 1}`,
            source: srcNm,
            destination: dstNm,
            from: srcNm,
            through: ignoreRuleThrough || '--',
            to: dstNm,
            sourceClock: effSrcClk || 'NONE',
            destClock: effDstClk || 'NONE',
            delayNs: totalNs,
            exception: ignoreExceptionLabel || 'set_false_path',
            ruleFrom: ignoreRuleFrom,
            ruleTo: ignoreRuleTo
          });
        }
      }

      const fullyIgnored = ignoreSetup && ignoreHold;
      if (fullyIgnored) {
        continue;
      }

      // Check set_multicycle_path, set_max_delay, set_min_delay, set_clock_uncertainty
      let matchedMulticycle = null;
      for (const mc of multicycleRules) {
        if (mc.setup && matchPathRule(mc, { sp, nxt, spClk: effSrcClk, dstClk: effDstClk, hops: pathObj.hops })) {
          matchedMulticycle = mc;
        }
      }
      let matchedMaxDelay = null;
      for (const md of maxDelayRules) {
        if (matchPathRule(md, { sp, nxt, spClk: effSrcClk, dstClk: effDstClk, hops: pathObj.hops })) {
          matchedMaxDelay = md;
        }
      }
      let matchedMinDelay = null;
      for (const md of minDelayRules) {
        if (matchPathRule(md, { sp, nxt, spClk: effSrcClk, dstClk: effDstClk, hops: pathObj.hops })) {
          matchedMinDelay = md;
        }
      }
      const { setupUncNs, holdUncNs } = getClockUncertaintyForPath(effSrcClk, effDstClk);

      const isSameClockReg = Boolean(spIsReg && nxtIsReg && spClk && spClk === dstClk);
      const sameDomInfo = isSameClockReg ? domainsMap.get(spClk) : null;
      const isConstrainedSameClkReg = Boolean(isSameClockReg && sameDomInfo?.constrained);
      const isConstrainedInputToReg = Boolean(matchedInDelay && dstClk && domainsMap.get(dstClk)?.constrained);
      const isConstrainedRegToOutput = Boolean(matchedOutDelay && spClk && domainsMap.get(spClk)?.constrained);
      const isConstrainedIoBoth = Boolean(matchedIoBoth);
      const isConstrainedMaxDelay = Boolean(matchedMaxDelay);

      const isConstrainedPath =
        isConstrainedSameClkReg ||
        isConstrainedInputToReg ||
        isConstrainedRegToOutput ||
        isConstrainedIoBoth ||
        isConstrainedMaxDelay;

      if (isConstrainedPath) {
        let targetClk = null;
        let basePeriodNs = 10.0;
        let inMax = 0;
        let inMin = 0;
        let outMax = 0;
        let outMin = 0;

        if (isConstrainedSameClkReg) {
          targetClk = spClk;
          basePeriodNs = sameDomInfo.periodNs || 10.0;
        } else if (isConstrainedInputToReg) {
          targetClk = dstClk;
          basePeriodNs = domainsMap.get(dstClk)?.periodNs || 10.0;
          inMax = matchedInDelay.maxNs ?? matchedInDelay.minNs ?? 0;
          inMin = matchedInDelay.minNs ?? matchedInDelay.maxNs ?? 0;
        } else if (isConstrainedRegToOutput) {
          targetClk = spClk;
          basePeriodNs = domainsMap.get(spClk)?.periodNs || 10.0;
          outMax = matchedOutDelay.maxNs ?? matchedOutDelay.minNs ?? 0;
          outMin = matchedOutDelay.minNs ?? matchedOutDelay.maxNs ?? 0;
        } else if (isConstrainedIoBoth) {
          targetClk = matchedIoBoth.clockName;
          basePeriodNs = domainsMap.get(targetClk)?.periodNs || 10.0;
          inMax = matchedIoBoth.inSpec.maxNs ?? matchedIoBoth.inSpec.minNs ?? 0;
          inMin = matchedIoBoth.inSpec.minNs ?? matchedIoBoth.inSpec.maxNs ?? 0;
          outMax = matchedIoBoth.outSpec.maxNs ?? matchedIoBoth.outSpec.minNs ?? 0;
          outMin = matchedIoBoth.outSpec.minNs ?? matchedIoBoth.outSpec.maxNs ?? 0;
        } else if (isConstrainedMaxDelay) {
          hasMaxDelayConstrainedPath = true;
          targetClk = effDstClk || effSrcClk || 'MaxDelay';
          basePeriodNs = domainsMap.get(targetClk)?.periodNs || matchedMaxDelay.valueNs;
        }

        let setupReqNs = basePeriodNs;
        if (matchedMulticycle) {
          setupReqNs = Number((basePeriodNs * matchedMulticycle.multiplier).toFixed(3));
        }
        if (matchedMaxDelay) {
          setupReqNs = matchedMaxDelay.valueNs;
        }

        const setupArrivalNs = Number((totalNs + inMax + outMax).toFixed(3));
        const setupSlackNs = Number((setupReqNs - setupArrivalNs - setupUncNs).toFixed(3));

        const holdReqNs = matchedMinDelay ? matchedMinDelay.valueNs : 0.0;
        const fastHoldArrivalNs = Number((fastMinDataDelayNs + inMin + outMin).toFixed(3));
        const holdSlackNs = Number(
          (fastHoldArrivalNs - holdReqNs - HOLD_CLOCK_SKEW_NS + HOLD_CRPR_NS - holdUncNs).toFixed(3)
        );

        recordClockEndpoint(targetClk, setupArrivalNs, setupReqNs, pathObj, minPairRouteNs, {
          setupSlackNs,
          holdSlackNs,
          ignoreSetup,
          ignoreHold,
          basePeriodNs
        });

        if (minPairRouteNs < globalMinIntraRouteNs) globalMinIntraRouteNs = minPairRouteNs;
        if (minPairTotalNs < globalMinRegToRegDelayNs) globalMinRegToRegDelayNs = minPairTotalNs;

        if (!ignoreSetup) {
          if (
            !bestConstrainedRegToReg ||
            setupSlackNs < bestConstrainedRegToReg.slack ||
            (setupSlackNs === bestConstrainedRegToReg.slack && setupArrivalNs > bestConstrainedRegToReg.arrivalNs)
          ) {
            bestConstrainedRegToReg = {
              slack: setupSlackNs,
              periodNs: basePeriodNs,
              requirementNs: setupReqNs,
              arrivalNs: setupArrivalNs,
              path: pathObj
            };
          }
        }
      }

      if (isSameClockReg && (!bestRegToReg || totalNs > bestRegToReg.totalPathNs)) {
        bestRegToReg = pathObj;
      }

      // Record unconstrained combinational / unclocked I/O or reg paths
      if (!isConstrainedPath) {
        const uKey = `${sp.portName || sp.cellName}-->${nxt.portName || nxt.cellName}`;
        const prevU = unconstrainedMap.get(uKey);
        if (!prevU || totalNs > prevU.delayNs) {
          unconstrainedMap.set(uKey, {
            source: sp.portName || sp.cellName,
            destination: nxt.portName || nxt.cellName,
            sourceClock: spClk || 'NONE',
            destClock: dstClk || 'NONE',
            delayNs: totalNs,
            logicDelayNs: totalLogic,
            routeDelayNs: totalRoute,
            levels: pathObj.hops.filter((h) => h.cell.category !== 'IOB' && h.cell.category !== 'FF' && h.cell.category !== 'LATCH').length,
            hops: pathObj.hops
          });
        }
      }
      if (!bestAnyPath || totalNs > bestAnyPath.totalPathNs) {
        bestAnyPath = pathObj;
      }
    }
  }

  // Ensure any XDC set_false_path / set_clock_groups rules that matched 0 data edges (e.g. async reset CLR) still appear in userIgnoredPaths
  for (let i = 0; i < falsePathRules.length; i++) {
    if (matchedFalsePathIndices.has(i)) continue;
    const fp = falsePathRules[i];
    const fromLabel = fp.from?.raw || '*';
    const toLabel = fp.to?.raw || '*';
    const throughLabel = fp.through?.length ? fp.through.map((t) => t.raw).join(' -> ') : '--';
    const key = `rule_fp_${i}`;
    userIgnoredPathsMap.set(key, {
      name: `False Path ${userIgnoredPathsMap.size + 1}`,
      source: fromLabel,
      destination: toLabel,
      from: fromLabel,
      through: throughLabel,
      to: toLabel,
      sourceClock: '*',
      destClock: '*',
      delayNs: null,
      exception: 'set_false_path'
    });
  }
  for (let i = 0; i < clockGroupRules.length; i++) {
    if (matchedClockGroupIndices.has(i)) continue;
    const cg = clockGroupRules[i];
    const fromLabel = cg.groups[0]?.join(' ') || '*';
    const toLabel = cg.groups.slice(1).map((g) => g.join(' ')).join(' | ') || '*';
    userIgnoredPathsMap.set(`rule_cg_${i}`, {
      name: `Clock Group ${userIgnoredPathsMap.size + 1}`,
      source: fromLabel,
      destination: toLabel,
      from: fromLabel,
      through: '--',
      to: toLabel,
      sourceClock: fromLabel,
      destClock: toLabel,
      delayNs: null,
      exception: `set_clock_groups -${cg.relation}`
    });
  }

  // Prefer constrained worst-slack path; fall back to any reg-to-reg or I/O path
  const chosenPath = bestConstrainedRegToReg?.path || bestRegToReg || bestAnyPath;
  const primaryClkPeriod =
    Number(parsedXdc?.clocks?.[0]?.periodNs) > 0
      ? Number(parsedXdc.clocks[0].periodNs)
      : Number(synthesisResult?.timing?.clockPeriodNs) > 0
        ? Number(synthesisResult.timing.clockPeriodNs)
        : 10.0;

  const activeClockPeriodNs = bestConstrainedRegToReg?.periodNs
    ? bestConstrainedRegToReg.periodNs
    : chosenPath?.srcClock && domainsMap.get(chosenPath.srcClock)?.constrained && domainsMap.get(chosenPath.srcClock)?.periodNs
      ? domainsMap.get(chosenPath.srcClock).periodNs
      : primaryClkPeriod;

  let logicDelayNs = chosenPath ? chosenPath.logicDelayNs : 0.45;
  let routeDelayNs = chosenPath ? chosenPath.routeDelayNs : 0.35;
  let totalPathNs = chosenPath ? chosenPath.totalPathNs : Number((logicDelayNs + routeDelayNs).toFixed(3));
  const criticalPath = [];
  const criticalNetIds = new Set();
  const criticalCellNames = new Set();

  if (chosenPath) {
    let cum = 0;
    for (let i = 0; i < chosenPath.hops.length; i++) {
      const h = chosenPath.hops[i];
      const pl = placementByCell.get(h.cell.cellName);
      if (h.netId !== null) criticalNetIds.add(h.netId);
      criticalCellNames.add(h.cell.cellName);
      const incrTotal = Number((h.logicNs + h.routeNs).toFixed(3));
      cum = Number((cum + incrTotal).toFixed(3));
      criticalPath.push({
        step: i + 1,
        cellName: h.cell.cellName,
        cellType: h.cell.cellType,
        loc: pl?.loc || 'SLICE_X0Y0',
        bel: pl?.bel || h.cell.cellType,
        clockRegion: pl?.clockRegion || 'X0Y0',
        netName: h.netName || '(startpoint)',
        incrLogicNs: Number(h.logicNs.toFixed(3)),
        routeDelayNs: Number(h.routeNs.toFixed(3)),
        incrTotalNs: incrTotal,
        cumulativeNs: cum
      });
    }
  }

  // Flag critical nets on routes
  for (const r of routes) {
    r.isCritical = criticalNetIds.has(r.netId);
  }

  // Determine whether user-specified clock / timing constraints exist
  const constrainedDomains = [...domainsMap.values()].filter((d) => d.constrained);
  const ffCells = cells.filter((c) => c.category === 'FF' || c.category === 'LATCH');
  const latchCells = cells.filter((c) => c.category === 'LATCH');
  const bramCells = cells.filter((c) => c.category === 'BRAM');
  const dspCells = cells.filter((c) => c.category === 'DSP');
  const bufgCells = cells.filter((c) => c.category === 'BUFG');
  const inputIobs = cells.filter((c) => c.category === 'IOB' && c.direction !== 'output');
  const outputIobs = cells.filter((c) => c.category === 'IOB' && c.direction === 'output');
  const hasClockConstraints = xdcClocks.length > 0 || constrainedDomains.length > 0 || hasMaxDelayConstrainedPath;

  const formatHops = (hops) => {
    let cumH = 0;
    return (hops || []).map((h, i) => {
      const pl = placementByCell.get(h.cell.cellName);
      const incrTotal = Number((h.logicNs + h.routeNs).toFixed(3));
      cumH = Number((cumH + incrTotal).toFixed(3));
      return {
        step: i + 1,
        cellName: h.cell.cellName,
        cellType: h.cell.cellType,
        loc: pl?.loc || 'SLICE_X0Y0',
        bel: pl?.bel || h.cell.cellType,
        clockRegion: pl?.clockRegion || 'X0Y0',
        netName: h.netName || '(startpoint)',
        incrLogicNs: Number(h.logicNs.toFixed(3)),
        routeDelayNs: Number(h.routeNs.toFixed(3)),
        incrTotalNs: incrTotal,
        cumulativeNs: cumH
      };
    });
  };

  // Build intra-clock summary rows & populate diagonal of Clock Interaction Matrix
  const intraClockPaths = [];
  const constrainedEndpointSet = new Set();
  let totalTns = 0;
  let totalThs = 0;
  let totalIntraEndpoints = 0;
  let totalIntraFailing = 0;
  let totalHoldEndpoints = 0;
  let totalHoldFailing = 0;
  let minConstrainedWns = Infinity;
  let minConstrainedWhs = Infinity;
  let minConstrainedWpws = Infinity;
  const minPulseWidthNs = 0.5; // Artix-7 -1 FDRE/FDCE minimum clock pulse width (DS181)
  const fallbackFastWhs = Number(
    (Math.max(0.456 + 0.145, globalMinRegToRegDelayNs < Infinity ? globalMinRegToRegDelayNs - 0.095 : 0.61) * FAST_CORNER_SCALE - HOLD_CLOCK_SKEW_NS + HOLD_CRPR_NS).toFixed(3)
  );

  // Include both declared clock domains and any synthetic 'MaxDelay' group
  const summaryDomains = [...domainsMap.values()];
  if (perClockWorst.has('MaxDelay') && !domainsMap.has('MaxDelay')) {
    summaryDomains.push({
      name: 'MaxDelay',
      periodNs: perClockWorst.get('MaxDelay').periodNs,
      frequencyMhz: Number((1000 / Math.max(0.01, perClockWorst.get('MaxDelay').periodNs)).toFixed(3)),
      constrained: true,
      loadFfCount: 0,
      isVirtualMaxDelay: true
    });
  }

  for (const dom of summaryDomains) {
    const rec = perClockWorst.get(dom.name);
    const worstNs = rec ? rec.worstTotalNs : 0;

    let epCount = 0;
    let failCount = 0;
    let clkTns = 0.0;
    let clkWns = null;

    let holdEpCount = 0;
    let holdFailCount = 0;
    let clkThs = 0.0;
    let clkWhs = null;

    if (rec && rec.endpointWorstSlack.size > 0) {
      epCount = rec.endpointWorstSlack.size;
      let domMinSlack = Infinity;
      let negSlackSum = 0;
      for (const [epKey, epSlack] of rec.endpointWorstSlack.entries()) {
        if (dom.constrained) constrainedEndpointSet.add(epKey);
        if (epSlack < domMinSlack) domMinSlack = epSlack;
        if (epSlack < 0) {
          failCount++;
          negSlackSum += epSlack;
        }
      }
      rec.endpoints = epCount;
      rec.failingEndpoints = failCount;
      if (dom.constrained) {
        clkWns = Number(domMinSlack.toFixed(3));
        clkTns = negSlackSum < 0 ? Number(negSlackSum.toFixed(3)) : 0.0;
      }
    } else if (!dom.isVirtualMaxDelay && dom.loadFfCount > 0 && falsePathRules.length === 0) {
      epCount = dom.loadFfCount;
      if (dom.constrained) {
        const { setupUncNs } = getClockUncertaintyForPath(dom.name, dom.name);
        clkWns = Number((dom.periodNs - totalPathNs - setupUncNs).toFixed(3));
        failCount = clkWns < 0 ? Math.max(1, epCount) : 0;
        clkTns = clkWns < 0 ? Number((clkWns * failCount).toFixed(3)) : 0.0;
      }
    }

    if (rec && rec.endpointWorstHoldSlack.size > 0) {
      holdEpCount = rec.endpointWorstHoldSlack.size;
      let domMinHold = Infinity;
      let negHoldSum = 0;
      for (const epHold of rec.endpointWorstHoldSlack.values()) {
        if (epHold < domMinHold) domMinHold = epHold;
        if (epHold < 0) {
          holdFailCount++;
          negHoldSum += epHold;
        }
      }
      rec.holdEndpoints = holdEpCount;
      rec.holdFailingEndpoints = holdFailCount;
      if (dom.constrained) {
        clkWhs = Number(domMinHold.toFixed(3));
        clkThs = negHoldSum < 0 ? Number(negHoldSum.toFixed(3)) : 0.0;
      }
    } else if (dom.constrained && !dom.isVirtualMaxDelay && dom.loadFfCount > 0 && falsePathRules.length === 0) {
      holdEpCount = epCount;
      const { holdUncNs } = getClockUncertaintyForPath(dom.name, dom.name);
      clkWhs = Number((fallbackFastWhs - holdUncNs).toFixed(3));
      holdFailCount = clkWhs < 0 ? Math.max(1, holdEpCount) : 0;
      clkThs = clkWhs < 0 ? Number((clkWhs * holdFailCount).toFixed(3)) : 0.0;
    }

    if (dom.constrained) {
      totalTns += clkTns;
      totalThs += clkThs;
      totalIntraEndpoints += epCount;
      totalIntraFailing += failCount;
      totalHoldEndpoints += holdEpCount;
      totalHoldFailing += holdFailCount;
      if (clkWns !== null && clkWns < minConstrainedWns) minConstrainedWns = clkWns;
      if (clkWhs !== null && clkWhs < minConstrainedWhs) minConstrainedWhs = clkWhs;
    }

    const clkWpws =
      dom.constrained && !dom.isVirtualMaxDelay
        ? Number((dom.periodNs / 2 - minPulseWidthNs).toFixed(3))
        : null;
    if (clkWpws !== null && clkWpws < minConstrainedWpws) minConstrainedWpws = clkWpws;

    const clkFmax = worstNs > 0 ? Number((1000 / worstNs).toFixed(2)) : Number((1000 / dom.periodNs).toFixed(2));
    const sortedPaths = [...(rec?.pairWorstPath?.values() || [])]
      .sort((a, b) => a.slackNs - b.slackNs)
      .slice(0, 12)
      .map((p, idx) => ({
        name: `Path ${idx + 1}`,
        source: p.source,
        destination: p.destination,
        sourceClock: p.sourceClock,
        destClock: p.destClock,
        slackNs: p.slackNs,
        holdSlackNs: p.holdSlackNs,
        delayNs: p.delayNs,
        logicDelayNs: p.logicDelayNs,
        routeDelayNs: p.routeDelayNs,
        requirementNs: p.requirementNs,
        levels: p.levels,
        steps: formatHops(p.hops)
      }));

    intraClockPaths.push({
      clock: dom.name,
      periodNs: dom.periodNs,
      frequencyMhz: dom.frequencyMhz,
      constrained: dom.constrained,
      wns: clkWns,
      tns: clkTns,
      whs: clkWhs,
      ths: clkWhs !== null ? clkThs : null,
      wpws: clkWpws,
      tpws: clkWpws !== null ? (clkWpws < 0 ? clkWpws : 0.0) : null,
      fmaxMhz: clkFmax,
      endpoints: epCount,
      failingEndpoints: failCount,
      holdEndpoints: holdEpCount,
      holdFailingEndpoints: holdFailCount,
      setupPaths: sortedPaths
    });
  }

  // Update Clock Interaction Matrix diagonal WNS
  const mat = clockAnalysis.clockInteraction.matrix;
  const clkList = clockAnalysis.clockInteraction.clocks;
  for (let i = 0; i < clkList.length; i++) {
    const intra = intraClockPaths.find((p) => p.clock === clkList[i]);
    if (intra && mat[i] && mat[i][i] && mat[i][i].status === 'safe') {
      mat[i][i].wns = intra.wns;
    }
  }

  // Setup / Hold / Pulse Width summary matching AMD Vivado Desktop
  let wns;
  let tns;
  let setupFailingEndpoints;
  let setupTotalEndpoints;
  let whs;
  let ths;
  let holdFailingEndpoints;
  let holdTotalEndpoints;
  let wpws;
  let tpws;
  let pulseWidthFailingEndpoints;
  let pulseWidthTotalEndpoints;
  let met;
  let timingStatusText;

  if (hasClockConstraints) {
    const allExcludedByFalsePath =
      !Number.isFinite(minConstrainedWns) && totalIntraEndpoints === 0 && userIgnoredPathsMap.size > 0;

    if (allExcludedByFalsePath) {
      wns = Infinity;
      tns = 0.0;
      setupTotalEndpoints = 0;
      setupFailingEndpoints = 0;
      whs = Infinity;
      ths = 0.0;
      holdTotalEndpoints = 0;
      holdFailingEndpoints = 0;
    } else {
      wns = Number.isFinite(minConstrainedWns)
        ? minConstrainedWns
        : Number((activeClockPeriodNs - totalPathNs).toFixed(3));
      tns = wns < 0 ? Number((totalTns < 0 ? totalTns : wns).toFixed(3)) : 0.0;
      setupTotalEndpoints = Math.max(1, totalIntraEndpoints || ffCells.length || outputIobs.length);
      setupFailingEndpoints = wns < 0 ? Math.max(1, totalIntraFailing) : 0;

      whs = Number.isFinite(minConstrainedWhs) ? minConstrainedWhs : fallbackFastWhs;
      ths = whs < 0 ? Number((totalThs < 0 ? totalThs : whs).toFixed(3)) : 0.0;
      holdFailingEndpoints = whs < 0 ? Math.max(1, totalHoldFailing) : 0;
      holdTotalEndpoints = totalHoldEndpoints > 0 ? totalHoldEndpoints : setupTotalEndpoints;
    }

    if (xdcClocks.length > 0 || constrainedDomains.length > 0) {
      wpws = Number.isFinite(minConstrainedWpws)
        ? minConstrainedWpws
        : Number((activeClockPeriodNs / 2 - minPulseWidthNs).toFixed(3));
      tpws = wpws < 0 ? Number(wpws.toFixed(3)) : 0.0;
      pulseWidthFailingEndpoints = wpws < 0 ? 1 : 0;
      const clockBufferOrRootCount = bufgCells.length > 0 ? bufgCells.length : Math.max(1, xdcClocks.length);
      pulseWidthTotalEndpoints = Math.max(
        1,
        ffCells.length + bramCells.length + dspCells.length + clockBufferOrRootCount
      );
    } else {
      wpws = null;
      tpws = null;
      pulseWidthFailingEndpoints = null;
      pulseWidthTotalEndpoints = null;
    }

    met = (wns === Infinity || wns >= 0) && (whs === Infinity || whs >= 0) && (wpws === null || wpws >= 0);
    timingStatusText = met
      ? 'All user specified timing constraints are met.'
      : 'Timing constraints are NOT met.';
  } else {
    // Pure Combinational / Unconstrained Design — exact Vivado Desktop semantics
    wns = Infinity;
    tns = 0.0;
    setupFailingEndpoints = 0;
    setupTotalEndpoints = Math.max(1, outputIobs.length);

    whs = Infinity;
    ths = 0.0;
    holdFailingEndpoints = 0;
    holdTotalEndpoints = Math.max(1, outputIobs.length);

    wpws = null;
    tpws = null;
    pulseWidthFailingEndpoints = null;
    pulseWidthTotalEndpoints = null;

    met = true;
    timingStatusText = 'There are no user specified timing constraints.';
  }

  // Build Vivado check_timing structured categories
  const unclockedFfItems = [];
  const unconstrainedInternalEndpointItems = [];
  for (const ff of ffCells) {
    const domName = clockDomainByFf.get(ff.cellName);
    const dom = domName ? domainsMap.get(domName) : null;
    if (!dom || !dom.constrained) {
      unclockedFfItems.push(`${ff.cellName}/C`);
      unconstrainedInternalEndpointItems.push(`${ff.cellName}/D`);
    } else if (!constrainedEndpointSet.has(ff.cellName) && !exceptions.hasInputDelay) {
      unconstrainedInternalEndpointItems.push(`${ff.cellName}/D`);
    }
  }

  const noInputDelayItems = [];
  const partialInputDelayItems = [];
  if (hasClockConstraints) {
    for (const c of inputIobs) {
      const nm = c.portName || c.cellName;
      if (clockPortNames.has(nm)) continue;
      if (inputDelayRules.length === 0) {
        noInputDelayItems.push(nm);
      } else {
        const byClk = resolvePortDelayByClock(inputDelayRules, nm, false);
        if (byClk.size === 0) {
          noInputDelayItems.push(nm);
        } else {
          const vals = [...byClk.values()];
          const hasMax = vals.some((v) => v.hasMax);
          const hasMin = vals.some((v) => v.hasMin);
          if (hasMax !== hasMin) partialInputDelayItems.push(nm);
        }
      }
    }
  }

  const noOutputDelayItems = [];
  const partialOutputDelayItems = [];
  if (hasClockConstraints) {
    for (const c of outputIobs) {
      const nm = c.portName || c.cellName;
      if (outputDelayRules.length === 0) {
        noOutputDelayItems.push(nm);
      } else {
        const byClk = resolvePortDelayByClock(outputDelayRules, nm, false);
        if (byClk.size === 0) {
          noOutputDelayItems.push(nm);
        } else {
          const vals = [...byClk.values()];
          const hasMax = vals.some((v) => v.hasMax);
          const hasMin = vals.some((v) => v.hasMin);
          if (hasMax !== hasMin) partialOutputDelayItems.push(nm);
        }
      }
    }
  }

  const unconstrainedGenClks = clockNetworks.generatedClocks
    .filter((c) => !c.constrained)
    .map((c) => c.name);
  const latchItems = latchCells.map((c) => c.cellName);

  const checkTiming = [
    {
      id: 'no_clock',
      label: 'no_clock',
      count: unclockedFfItems.length,
      severity: unclockedFfItems.length > 0 ? 'HIGH' : 'LOW',
      description: 'Register/latch pins with no clock driven by root clock pin',
      items: unclockedFfItems.slice(0, 64)
    },
    {
      id: 'constant_clock',
      label: 'constant_clock',
      count: 0,
      severity: 'LOW',
      description: 'Register/latch pins with constant_clock',
      items: []
    },
    {
      id: 'pulse_width_clock',
      label: 'pulse_width_clock',
      count: 0,
      severity: 'LOW',
      description: 'Register/latch pins with no pulse_width_clock',
      items: []
    },
    {
      id: 'unconstrained_internal_endpoints',
      label: 'unconstrained_internal_endpoints',
      count: unconstrainedInternalEndpointItems.length,
      severity: unclockedFfItems.length > 0 ? 'HIGH' : unconstrainedInternalEndpointItems.length > 0 ? 'MEDIUM' : 'LOW',
      description: 'Maximum number of unconstrained internal endpoints',
      items: unconstrainedInternalEndpointItems.slice(0, 64)
    },
    {
      id: 'no_input_delay',
      label: 'no_input_delay',
      count: noInputDelayItems.length,
      severity: noInputDelayItems.length > 0 ? 'MEDIUM' : 'LOW',
      description: 'Input ports without set_input_delay constraint',
      items: noInputDelayItems.slice(0, 64)
    },
    {
      id: 'no_output_delay',
      label: 'no_output_delay',
      count: noOutputDelayItems.length,
      severity: noOutputDelayItems.length > 0 ? 'MEDIUM' : 'LOW',
      description: 'Output ports without set_output_delay constraint',
      items: noOutputDelayItems.slice(0, 64)
    },
    {
      id: 'multiple_clock',
      label: 'multiple_clock',
      count: 0,
      severity: 'LOW',
      description: 'Register/latch pins with multiple clocks',
      items: []
    },
    {
      id: 'generated_clocks',
      label: 'generated_clocks',
      count: unconstrainedGenClks.length,
      severity: unconstrainedGenClks.length > 0 ? 'MEDIUM' : 'LOW',
      description: 'Generated clocks without explicit create_generated_clock',
      items: unconstrainedGenClks.slice(0, 32)
    },
    {
      id: 'loops',
      label: 'loops',
      count: 0,
      severity: 'LOW',
      description: 'Combinational timing loops detected',
      items: []
    },
    {
      id: 'partial_input_delay',
      label: 'partial_input_delay',
      count: partialInputDelayItems.length,
      severity: partialInputDelayItems.length > 0 ? 'MEDIUM' : 'LOW',
      description: 'Input ports with only min or max delay specified',
      items: partialInputDelayItems.slice(0, 64)
    },
    {
      id: 'partial_output_delay',
      label: 'partial_output_delay',
      count: partialOutputDelayItems.length,
      severity: partialOutputDelayItems.length > 0 ? 'MEDIUM' : 'LOW',
      description: 'Output ports with only min or max delay specified',
      items: partialOutputDelayItems.slice(0, 64)
    },
    {
      id: 'latch_loops',
      label: 'latch_loops',
      count: latchItems.length,
      severity: latchItems.length > 0 ? 'HIGH' : 'LOW',
      description: 'Transparent latches or latch loops in combinational paths',
      items: latchItems.slice(0, 32)
    }
  ];

  const unconstrainedPaths = [...unconstrainedMap.values()]
    .sort((a, b) => b.delayNs - a.delayNs)
    .slice(0, 24)
    .map((p, idx) => ({
      name: `Path ${idx + 1}`,
      group: 'NONE to NONE',
      source: p.source,
      destination: p.destination,
      sourceClock: p.sourceClock,
      destClock: p.destClock,
      delayNs: p.delayNs,
      logicDelayNs: p.logicDelayNs,
      routeDelayNs: p.routeDelayNs,
      levels: p.levels,
      steps: formatHops(p.hops)
    }));

  const userIgnoredPaths = [...userIgnoredPathsMap.values()];
  const otherPathGroups = [
    ...multicycleRules.map((mc, idx) => ({
      name: `Multicycle ${idx + 1}`,
      group: `multicycle (${mc.multiplier}x ${mc.mode})`,
      from: mc.from?.raw || '*',
      to: mc.to?.raw || '*',
      cycles: mc.multiplier
    })),
    ...maxDelayRules.map((md, idx) => ({
      name: `MaxDelay ${idx + 1}`,
      group: `set_max_delay (${md.valueNs} ns${md.datapathOnly ? ' -datapath_only' : ''})`,
      from: md.from?.raw || '*',
      to: md.to?.raw || '*',
      valueNs: md.valueNs
    }))
  ];

  const fmaxMhz = totalPathNs > 0 ? Number((1000 / Math.max(0.8, totalPathNs)).toFixed(2)) : 500.0;
  const logicLevels = chosenPath
    ? chosenPath.hops.filter((h) => h.cell.category !== 'IOB' && h.cell.category !== 'FF' && h.cell.category !== 'LATCH').length
    : 0;

  return {
    hasClockConstraints,
    timingStatusText,
    corners,
    clockPeriodNs: activeClockPeriodNs,
    requirementNs: bestConstrainedRegToReg?.requirementNs ?? activeClockPeriodNs,
    targetClockMhz: Number((1000 / activeClockPeriodNs).toFixed(3)),
    wns,
    tns,
    setupFailingEndpoints,
    setupTotalEndpoints,
    whs,
    ths,
    holdFailingEndpoints,
    holdTotalEndpoints,
    wpws,
    tpws,
    pulseWidthFailingEndpoints,
    pulseWidthTotalEndpoints,
    totalEndpoints: setupTotalEndpoints,
    failingEndpoints: setupFailingEndpoints,
    fmaxMhz,
    logicDelayNs,
    routeDelayNs,
    totalPathNs,
    logicLevels,
    met,
    pathType: chosenPath?.isRegToReg ? 'Register-to-Register' : 'Combinational I/O',
    intraClockPaths,
    checkTiming,
    unconstrainedPaths,
    userIgnoredPaths,
    otherPathGroups,
    criticalPath,
    criticalCellNames: [...criticalCellNames],
    criticalNetIds: [...criticalNetIds]
  };
}

function computeMethodologyDiagnostics(optData, placeData, clockAnalysis, timing, parsedXdc) {
  const { cells } = optData;
  const { autoPlacedIobCount, placements } = placeData;
  const { clockNetworks, cdcFindings, exceptions } = clockAnalysis;
  const diagnostics = [];

  // TIMING-17: Non-clocked sequential cells
  const unclkedFfs = clockNetworks.unconstrainedClocks.reduce((acc, c) => acc + c.loadFfCount, 0);
  if (unclkedFfs > 0) {
    diagnostics.push({
      id: 'TIMING-17',
      rule: 'TIMING-17',
      severity: 'CRITICAL WARNING',
      count: unclkedFfs,
      description: `Non-clocked sequential cell: ${unclkedFfs} flip-flop(s) driven by unconstrained clock(s) (${clockNetworks.unconstrainedClocks.map((c) => c.name).join(', ')}). Add create_clock / create_generated_clock in XDC.`,
      objects: clockNetworks.unconstrainedClocks.map((c) => c.name)
    });
  }

  // TIMING-18: Missing input or output delay
  const hasSeq = cells.some((c) => c.category === 'FF');
  const ioCount = placements.filter((p) => p.category === 'IOB').length;
  if (hasSeq && ioCount > 0 && (!exceptions.hasInputDelay || !exceptions.hasOutputDelay)) {
    diagnostics.push({
      id: 'TIMING-18',
      rule: 'TIMING-18',
      severity: 'WARNING',
      count: ioCount,
      description: `Missing input or output delay constraint (set_input_delay / set_output_delay) relative to primary clock on ${ioCount} I/O port(s).`,
      objects: placements.filter((p) => p.category === 'IOB').slice(0, 8).map((p) => p.portName || p.cellName)
    });
  }

  // CDC-1: Unsafe Clock Domain Crossings
  if (cdcFindings.length > 0) {
    const totalPaths = cdcFindings.reduce((acc, f) => acc + f.pathCount, 0);
    diagnostics.push({
      id: 'CDC-1',
      rule: 'CDC-1',
      severity: 'CRITICAL WARNING',
      count: totalPaths,
      description: `Unsafe clock domain crossing detected across ${cdcFindings.length} domain pair(s): ${cdcFindings.map((f) => `${f.src} -> ${f.dst} (${f.pathCount} paths)`).join('; ')}. Add a 2-FF synchronizer and set_false_path / set_max_delay -datapath_only.`,
      objects: cdcFindings.flatMap((f) => f.samples).slice(0, 8)
    });
  }

  // CKLD-2: Clock net not driven by global BUFG
  const unbufferedClks = clockNetworks.allClocks.filter((c) => c.loadFfCount > 0 && !c.bufferedByBufg);
  if (unbufferedClks.length > 0) {
    diagnostics.push({
      id: 'CKLD-2',
      rule: 'CKLD-2',
      severity: 'WARNING',
      count: unbufferedClks.length,
      description: `Clock net(s) [${unbufferedClks.map((c) => c.name).join(', ')}] drive sequential loads via local fabric routing without a global BUFG buffer, increasing clock skew.`,
      objects: unbufferedClks.map((c) => c.name)
    });
  }

  // LATCH-1: Inferred latches
  const latches = cells.filter((c) => c.category === 'LATCH');
  if (latches.length > 0) {
    diagnostics.push({
      id: 'LATCH-1',
      rule: 'LATCH-1',
      severity: 'WARNING',
      count: latches.length,
      description: `Inferred transparent latch(es) detected (${latches.length} cell(s)). Assign defaults to all branches in combinational always blocks.`,
      objects: latches.slice(0, 8).map((c) => c.cellName)
    });
  }

  // SYNTH-6: Sub-optimal RAM/DSP or high logic depth
  const bramDsp = cells.filter((c) => c.category === 'BRAM' || c.category === 'DSP');
  if (bramDsp.length > 0) {
    diagnostics.push({
      id: 'SYNTH-6',
      rule: 'SYNTH-6',
      severity: 'INFO',
      count: bramDsp.length,
      description: `Verify dedicated output pipeline registers (DOA_REG / PREG) are enabled on ${bramDsp.length} BRAM/DSP primitive(s) for maximum Fmax.`,
      objects: bramDsp.slice(0, 6).map((c) => c.cellName)
    });
  }

  // XDCC-1: Unconstrained I/O ports auto-placed
  if (autoPlacedIobCount > 0) {
    const autoPorts = placements.filter((p) => p.temporaryAutoPlaced).map((p) => p.portName || p.cellName);
    diagnostics.push({
      id: 'XDCC-1',
      rule: 'XDCC-1',
      severity: 'WARNING',
      count: autoPlacedIobCount,
      description: `${autoPlacedIobCount} top-level port(s) lack PACKAGE_PIN constraints in XDC and were temporarily auto-placed during place_design (${autoPorts.slice(0, 6).join(', ')}${autoPorts.length > 6 ? ', ...' : ''}).`,
      objects: autoPorts.slice(0, 12)
    });
  }

  // Apply XDC create_waiver rules so waived methodology findings no longer count as active violations
  const waivers = Array.isArray(parsedXdc?.waivers) ? parsedXdc.waivers : [];
  if (waivers.length > 0) {
    for (const diag of diagnostics) {
      const diagIdUpper = String(diag.id || diag.rule || '').trim().toUpperCase();
      const matchedWaiver = waivers.find((w) => {
        const wIdUpper = String(w.id || '').trim().toUpperCase();
        if (!wIdUpper) return false;
        const idMatches =
          diagIdUpper === wIdUpper ||
          diagIdUpper.endsWith(` ${wIdUpper}`) ||
          diagIdUpper.endsWith(wIdUpper);
        if (!idMatches) return false;
        if (Array.isArray(w.objects) && w.objects.length > 0) {
          const objs = Array.isArray(diag.objects) ? diag.objects : [];
          return w.objects.some((pat) => {
            if (pat === '*') return true;
            if (objs.some((o) => matchGlobPattern(pat, String(o), true))) return true;
            return String(diag.description || '').includes(pat);
          });
        }
        return true;
      });
      if (matchedWaiver) {
        diag.waived = true;
        diag.waiverDesc = matchedWaiver.description || `Waived via create_waiver -id ${matchedWaiver.id}`;
        diag.originalSeverity = diag.severity;
        diag.severity = 'WAIVED';
      }
    }
  }

  return diagnostics;
}

function computeDetailedUtilization(optData, placeData) {
  const { cells, topModule } = optData;
  const { uniqueSlicesUsed, constrainedIobCount, autoPlacedIobCount, placements } = placeData;
  const caps = ARTIX7_DIE_SPEC.capacities;

  let lutAsLogic = 0;
  let lutAsMemory = 0;
  let flipFlops = 0;
  let latches = 0;
  let carry4 = 0;
  let f7Muxes = 0;
  let f8Muxes = 0;
  let ramb18 = 0;
  let ramb36 = 0;
  let dsp = 0;
  let bufgctrl = 0;
  let mmcm = 0;

  const byModMap = new Map();
  const ensureMod = (mName) => {
    const key = mName || topModule;
    if (!byModMap.has(key)) {
      byModMap.set(key, {
        module: key,
        luts: 0,
        ffs: 0,
        latches: 0,
        carry4: 0,
        muxf: 0,
        bram: 0,
        dsp: 0,
        cells: 0,
        sliceSet: new Set()
      });
    }
    return byModMap.get(key);
  };

  for (const c of cells) {
    const mod = ensureMod(c.moduleName);
    const pl = placeData.placementByCell.get(c.cellName);
    if (pl && pl.loc && pl.loc.startsWith('SLICE_')) {
      mod.sliceSet.add(pl.loc);
    }

    if (c.category === 'LUT') {
      lutAsLogic++;
      mod.luts++;
      mod.cells++;
    } else if (c.category === 'LUTRAM') {
      lutAsMemory++;
      mod.luts++;
      mod.cells++;
    } else if (c.category === 'FF') {
      flipFlops++;
      mod.ffs++;
      mod.cells++;
    } else if (c.category === 'LATCH') {
      latches++;
      mod.latches++;
      mod.cells++;
    } else if (c.category === 'CARRY4') {
      carry4++;
      mod.carry4++;
      mod.cells++;
    } else if (c.category === 'MUXF') {
      if (c.cellType === 'MUXF8') f8Muxes++;
      else f7Muxes++;
      mod.muxf++;
      mod.cells++;
    } else if (c.category === 'BRAM') {
      if (c.cellType.includes('18')) ramb18++;
      else ramb36++;
      mod.bram += c.cellType.includes('18') ? 0.5 : 1;
      mod.cells++;
    } else if (c.category === 'DSP') {
      dsp++;
      mod.dsp++;
      mod.cells++;
    } else if (c.category === 'BUFG') {
      bufgctrl++;
      mod.cells++;
    } else if (c.category === 'MMCM') {
      mmcm++;
      mod.cells++;
    }
  }

  const sliceLuts = lutAsLogic + lutAsMemory;
  const sliceRegisters = flipFlops + latches;
  const bramTile = Number((ramb36 + ramb18 * 0.5).toFixed(1));
  const bondedIob = placements.filter((p) => p.category === 'IOB').length;
  const slices = uniqueSlicesUsed;

  const pct = (used, avail) => (avail > 0 ? Number(((used / avail) * 100).toFixed(2)) : 0);

  const rows = [
    { resource: 'Slice LUTs', used: sliceLuts, available: caps.sliceLuts, utilPct: pct(sliceLuts, caps.sliceLuts) },
    { resource: '  LUT as Logic', used: lutAsLogic, available: caps.lutAsLogic, utilPct: pct(lutAsLogic, caps.lutAsLogic) },
    { resource: '  LUT as Memory', used: lutAsMemory, available: caps.lutAsMemory, utilPct: pct(lutAsMemory, caps.lutAsMemory) },
    { resource: 'Slice Registers', used: sliceRegisters, available: caps.sliceRegisters, utilPct: pct(sliceRegisters, caps.sliceRegisters) },
    { resource: '  Register as Flip Flop', used: flipFlops, available: caps.sliceRegisters, utilPct: pct(flipFlops, caps.sliceRegisters) },
    { resource: '  Register as Latch', used: latches, available: caps.sliceRegisters, utilPct: pct(latches, caps.sliceRegisters) },
    { resource: 'Occupied Slices', used: slices, available: caps.slices, utilPct: pct(slices, caps.slices) },
    { resource: 'F7 Muxes', used: f7Muxes, available: caps.f7Muxes, utilPct: pct(f7Muxes, caps.f7Muxes) },
    { resource: 'F8 Muxes', used: f8Muxes, available: caps.f8Muxes, utilPct: pct(f8Muxes, caps.f8Muxes) },
    { resource: 'CARRY4', used: carry4, available: caps.carry4, utilPct: pct(carry4, caps.carry4) },
    { resource: 'Block RAM Tile', used: bramTile, available: caps.bramTile, utilPct: pct(bramTile, caps.bramTile) },
    { resource: 'DSP48E1', used: dsp, available: caps.dsp, utilPct: pct(dsp, caps.dsp) },
    { resource: 'Bonded IOB', used: bondedIob, available: caps.bondedIob, utilPct: pct(bondedIob, caps.bondedIob) },
    { resource: 'BUFGCTRL', used: bufgctrl, available: caps.bufgctrl, utilPct: pct(bufgctrl, caps.bufgctrl) }
  ];

  const byModule = [...byModMap.values()].map((m) => ({
    module: m.module,
    luts: m.luts,
    ffs: m.ffs,
    latches: m.latches,
    carry4: m.carry4,
    muxf: m.muxf,
    bram: m.bram,
    dsp: m.dsp,
    slices: m.sliceSet.size,
    cells: m.cells
  }));

  return {
    // Detailed Artix-7 utilization fields
    sliceLuts,
    lutAsLogic,
    lutAsMemory,
    sliceRegisters,
    flipFlops,
    latches,
    slices,
    f7Muxes,
    f8Muxes,
    carry4,
    bramTile,
    ramb36,
    ramb18,
    dsp,
    bondedIob,
    constrainedIob: constrainedIobCount,
    autoPlacedIob: autoPlacedIobCount,
    bufgctrl,
    mmcm,
    rows,
    byModule,
    // Convenience aliases matching synthesisResult.utilization
    lut: sliceLuts,
    ff: sliceRegisters,
    bram: bramTile,
    io: bondedIob,
    bufg: bufgctrl,
    maxLut: caps.sliceLuts,
    maxFf: caps.sliceRegisters,
    maxSlices: caps.slices,
    maxBram: caps.bramTile,
    maxDsp: caps.dsp,
    maxIo: caps.bondedIob,
    maxBufg: caps.bufgctrl,
    lutPct: pct(sliceLuts, caps.sliceLuts),
    ffPct: pct(sliceRegisters, caps.sliceRegisters),
    slicesPct: pct(slices, caps.slices),
    bramPct: pct(bramTile, caps.bramTile),
    dspPct: pct(dsp, caps.dsp),
    ioPct: pct(bondedIob, caps.bondedIob),
    bufgPct: pct(bufgctrl, caps.bufgctrl)
  };
}

export function computeVcdSwitchingActivity(vcdText = '', clockPeriodNs = 10.0) {
  const raw = String(vcdText || '');
  if (!raw.trim()) return null;

  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const varsById = new Map(); // id -> { id, name, width, isClock }
  const prevValById = new Map();
  const transitionsById = new Map();

  let inDefs = true;
  let currentTime = null;
  let firstTime = null;
  let lastTime = null;
  let timeSteps = 0;

  const countBitFlips = (prev, next, width) => {
    if (prev === undefined) return 0;
    if (prev === next) return 0;
    if (width <= 1) {
      return (prev === '0' && next === '1') || (prev === '1' && next === '0') ? 1 : 0;
    }
    const maxLen = Math.max(prev.length, next.length, width);
    const pPad = prev.padStart(maxLen, prev[0] === '1' ? '0' : (prev[0] || '0'));
    const nPad = next.padStart(maxLen, next[0] === '1' ? '0' : (next[0] || '0'));
    let flips = 0;
    for (let i = 0; i < maxLen; i++) {
      if ((pPad[i] === '0' && nPad[i] === '1') || (pPad[i] === '1' && nPad[i] === '0')) {
        flips++;
      }
    }
    return flips;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (inDefs) {
      if (line.startsWith('$var')) {
        const m = line.match(/^\$var\s+\S+\s+(\d+)\s+(\S+)\s+(\S+)/);
        if (m) {
          const width = Math.max(1, Number(m[1]) || 1);
          const id = m[2];
          const name = m[3];
          if (!varsById.has(id)) {
            varsById.set(id, {
              id,
              name,
              width,
              isClock: width === 1 && /(^|_)clk($|_|\d)|clock/i.test(name)
            });
            transitionsById.set(id, 0);
          }
        }
      } else if (line.includes('$enddefinitions')) {
        inDefs = false;
      }
      continue;
    }

    if (line.startsWith('$')) continue;
    if (line.startsWith('#')) {
      const t = Number(line.slice(1));
      if (Number.isFinite(t)) {
        currentTime = t;
        if (firstTime === null) firstTime = t;
        lastTime = t;
        timeSteps++;
      }
      continue;
    }

    if (line[0] === 'b' || line[0] === 'B') {
      const spaceIdx = line.search(/\s+/);
      if (spaceIdx > 1) {
        const val = line.slice(1, spaceIdx).toLowerCase();
        const id = line.slice(spaceIdx).trim();
        const meta = varsById.get(id);
        if (meta) {
          const flips = countBitFlips(prevValById.get(id), val, meta.width);
          if (flips > 0) transitionsById.set(id, (transitionsById.get(id) || 0) + flips);
          prevValById.set(id, val);
        }
      }
    } else if (line[0] === '0' || line[0] === '1' || line[0] === 'x' || line[0] === 'X' || line[0] === 'z' || line[0] === 'Z') {
      const val = line[0].toLowerCase();
      const id = line.slice(1).trim();
      const meta = varsById.get(id);
      if (meta) {
        const flips = countBitFlips(prevValById.get(id), val, 1);
        if (flips > 0) transitionsById.set(id, (transitionsById.get(id) || 0) + flips);
        prevValById.set(id, val);
      }
    }
  }

  if (varsById.size === 0) return null;

  let maxClkTransitions = 0;
  let totalTransitions = 0;
  let nonClockTransitions = 0;
  let totalBits = 0;
  let nonClockBits = 0;

  for (const [id, meta] of varsById.entries()) {
    const tr = transitionsById.get(id) || 0;
    totalTransitions += tr;
    totalBits += meta.width;
    if (meta.isClock) {
      if (tr > maxClkTransitions) maxClkTransitions = tr;
    } else {
      nonClockTransitions += tr;
      nonClockBits += meta.width;
    }
  }

  let cycles = 1;
  if (maxClkTransitions >= 2) {
    cycles = Math.max(1, maxClkTransitions / 2);
  } else if (firstTime !== null && lastTime !== null && lastTime > firstTime) {
    cycles = Math.max(1, (lastTime - firstTime) / Math.max(1, clockPeriodNs));
  } else {
    cycles = Math.max(1, timeSteps - 1);
  }

  const effectiveBits = nonClockBits > 0 ? nonClockBits : Math.max(1, totalBits);
  const effectiveTransitions = nonClockBits > 0 ? nonClockTransitions : totalTransitions;
  const rawToggleRatePct = (effectiveTransitions / (effectiveBits * cycles)) * 100;
  const measuredToggleRatePct = Number(Math.max(0.1, Math.min(100.0, rawToggleRatePct)).toFixed(2));
  const activityFactor = Number(Math.max(0.1, Math.min(6.0, measuredToggleRatePct / 12.5)).toFixed(3));

  return {
    signalCount: varsById.size,
    totalBits,
    totalTransitions,
    cycles: Number(cycles.toFixed(2)),
    measuredToggleRatePct,
    activityFactor
  };
}

function computePostRoutePower(utilization, routes, timing, clockAnalysis, autoPlacedIobCount, vcdText = '') {
  const targetMhz = Number(timing?.targetClockMhz || BASYS3_PART.clockMhz || 100);
  const freqScale = Math.max(0.1, targetMhz / 100);
  const totalWire = routes.reduce((acc, r) => acc + (r.manhattanDist || 0), 0);

  const vcdStats = vcdText && String(vcdText).trim()
    ? computeVcdSwitchingActivity(vcdText, Number(timing?.clockPeriodNs || 10.0))
    : null;
  const activityFactor = vcdStats ? vcdStats.activityFactor : 1.0;
  const activitySource = vcdStats
    ? 'Simulation VCD Switching Activity'
    : 'Vectorless Default (12.5%)';
  const measuredToggleRatePct = vcdStats ? vcdStats.measuredToggleRatePct : 12.5;

  // Authentic Artix-7 xc7a35t-1 quiescent + dynamic power model (Watts)
  const staticW = 0.072;
  const activeClocks = Math.max(0, clockAnalysis.clockNetworks.allClocks.filter((c) => c.loadFfCount > 0).length);
  const clocksW = Number(
    (
      ((utilization.sliceRegisters > 0 ? 0.0028 * Math.max(1, activeClocks) : 0.0004) +
        utilization.sliceRegisters * 0.000028 +
        utilization.bufgctrl * 0.0012) *
      freqScale
    ).toFixed(4)
  );
  const logicW = Number(
    (
      (utilization.sliceLuts * 0.000042 +
        utilization.carry4 * 0.000028 +
        (utilization.f7Muxes + utilization.f8Muxes) * 0.000018) *
      freqScale *
      activityFactor
    ).toFixed(4)
  );
  const signalsW = Number(
    (
      (totalWire * 0.00000045 + (utilization.sliceLuts + utilization.sliceRegisters) * 0.000016) *
      freqScale *
      activityFactor
    ).toFixed(4)
  );
  const bramW = Number((utilization.bramTile * 0.0075 * freqScale * (vcdStats ? Math.max(0.5, activityFactor * 0.6 + 0.4) : 1.0)).toFixed(4));
  const dspW = Number((utilization.dsp * 0.0042 * freqScale * (vcdStats ? Math.max(0.5, activityFactor * 0.6 + 0.4) : 1.0)).toFixed(4));
  const ioW = Number((utilization.bondedIob * 0.00115 * activityFactor).toFixed(4));

  const dynamicW = Number((clocksW + signalsW + logicW + ioW + bramW + dspW).toFixed(4));
  const totalW = Number((staticW + dynamicW).toFixed(4));

  // Basys 3 CPG236 effective Theta-JA ~ 4.8 C/W (still air, 25C ambient, max Tj = 85C)
  const ambientC = 25.0;
  const maxJunctionC = 85.0;
  const junctionTempC = Number((ambientC + totalW * 4.8).toFixed(1));
  const thermalMarginC = Number((maxJunctionC - junctionTempC).toFixed(1));
  const confidence = vcdStats
    ? 'High'
    : autoPlacedIobCount > 0 || clockAnalysis.clockNetworks.unconstrainedClocks.length > 0
      ? 'Low'
      : 'Medium';

  return {
    totalW,
    dynamicW,
    staticW,
    clocksW,
    signalsW,
    logicW,
    ioW,
    bramW,
    dspW,
    junctionTempC,
    thermalMarginC,
    ambientTempC: ambientC,
    maxJunctionTempC: maxJunctionC,
    confidence,
    activitySource,
    measuredToggleRatePct,
    ...(vcdStats ? { vcdStats } : {})
  };
}

function buildImplementationLog({ optData, placeData, physOpt, routes, timing, clockAnalysis, methodology, utilization, power, durationMs }) {
  const lines = [];
  const totalWire = Math.round(routes.reduce((a, r) => a + r.manhattanDist, 0));
  const fmtLogSlack = (v) => (v === null || v === undefined ? 'NA' : Number.isFinite(v) ? v.toFixed(3) : 'inf');

  lines.push(`#-----------------------------------------------------------`);
  lines.push(`# Vivado v2025.2 (WEBverilog.FPGA Artix-7 Implementation Engine)`);
  lines.push(`# Part: ${ARTIX7_DIE_SPEC.part} | Top Module: ${optData.topModule}`);
  lines.push(`#-----------------------------------------------------------`);
  lines.push(``);
  lines.push(`Command: opt_design`);
  lines.push(`INFO: [Opt 31-138] Pushed 0 inverter(s) to 0 load pin(s).`);
  lines.push(`INFO: [Opt 31-49] Retargeted ${optData.constCellsTrimmed} constant/buffer cell(s).`);
  lines.push(`INFO: [Opt 31-1021] Netlist ready: ${optData.cells.length} leaf cells, ${optData.nets.length} signal nets.`);
  lines.push(`opt_design completed successfully.`);
  lines.push(``);

  lines.push(`Command: place_design`);
  lines.push(`INFO: [Place 30-611] Multithreading enabled for place_design using Artix-7 xc7a35t die model.`);
  lines.push(`INFO: [Place 30-101] I/O Placement: ${placeData.constrainedIobCount} constrained Basys 3 pin(s), ${placeData.autoPlacedIobCount} temporarily auto-placed port(s).`);
  if (placeData.pblocks && placeData.pblocks.length > 0) {
    for (const pb of placeData.pblocks) {
      const bStr = pb.sliceBounds
        ? `SLICE_X${pb.sliceBounds.x0}Y${pb.sliceBounds.y0}:SLICE_X${pb.sliceBounds.x1}Y${pb.sliceBounds.y1}`
        : 'unbounded';
      lines.push(`INFO: [Place 30-420] Pblock '${pb.name}' constrained ${pb.placedCellCount} cell(s) within ${bStr}.`);
    }
  }
  for (const w of placeData.warnings) {
    lines.push(`WARNING: [${w.id}] ${w.message}`);
  }
  lines.push(`INFO: [Place 30-746] Packed ${utilization.sliceLuts} LUT(s) and ${utilization.sliceRegisters} Register(s) into ${utilization.slices} Occupied Slice(s).`);
  lines.push(`INFO: [Place 30-748] Global Clock Spine: ${utilization.bufgctrl} BUFGCTRL, ${utilization.bramTile} BRAM, ${utilization.dsp} DSP48E1 placed.`);
  lines.push(`place_design completed successfully.`);
  lines.push(``);

  if (physOpt && physOpt.ran) {
    lines.push(`Command: phys_opt_design`);
    lines.push(`INFO: [Physopt 32-619] Strategy '${physOpt.strategy}' | Pre-Physopt Estimated WNS=${fmtLogSlack(physOpt.wnsBefore)} ns.`);
    lines.push(`INFO: [Physopt 32-662] Analyzed ${physOpt.highFanoutNetsFound} high-fanout net(s) and ${physOpt.criticalCellsAnalyzed} critical-path cell(s); relocated ${physOpt.cellsMoved} fabric cell(s) to reduce Manhattan wirelength.`);
    lines.push(`INFO: [Physopt 32-702] Post-Physopt Timing Summary | WNS=${fmtLogSlack(physOpt.wnsAfter)} ns (delta: ${physOpt.deltaWnsNs >= 0 ? '+' : ''}${physOpt.deltaWnsNs.toFixed(3)} ns).`);
    if (physOpt.postRouteRan) {
      lines.push(`INFO: [Physopt 32-775] Post-route phys_opt_design refinement pass completed.`);
    }
    lines.push(`phys_opt_design completed successfully.`);
    lines.push(``);
  }

  lines.push(`Command: route_design`);
  lines.push(`INFO: [Route 35-254] Multithreading enabled for route_design.`);
  lines.push(`INFO: [Route 35-328] Estimated wirelength: ${totalWire} die units across ${routes.length} routed net(s).`);
  lines.push(`INFO: [Route 35-16] Router Completed Successfully (0 unrouted nets, 0 routing congestion violations).`);
  lines.push(`route_design completed successfully.`);
  lines.push(``);

  lines.push(`Command: report_timing_summary`);
  lines.push(`  Design Timing Summary (${timing.pathType} | Multi-Corner: Slow 0.95V/85C Setup, Fast 1.05V/0C Hold):`);
  lines.push(`  WNS(ns): ${fmtLogSlack(timing.wns)} | TNS(ns): ${fmtLogSlack(timing.tns)} | WHS(ns): ${fmtLogSlack(timing.whs)} | THS(ns): ${fmtLogSlack(timing.ths)} | WPWS(ns): ${fmtLogSlack(timing.wpws)} | TPWS(ns): ${fmtLogSlack(timing.tpws)}`);
  lines.push(`  Target Clock: ${timing.targetClockMhz} MHz (${timing.clockPeriodNs} ns) | Est. Fmax: ${timing.fmaxMhz} MHz`);
  lines.push(`  Critical Path: ${timing.totalPathNs.toFixed(3)} ns (Logic: ${timing.logicDelayNs.toFixed(3)} ns, Route: ${timing.routeDelayNs.toFixed(3)} ns, Levels: ${timing.logicLevels})`);
  if (timing.userIgnoredPaths && timing.userIgnoredPaths.length > 0) {
    lines.push(`  User Ignored Paths: ${timing.userIgnoredPaths.length} path(s) excluded via set_false_path / set_clock_groups.`);
  }
  lines.push(`  Status: ${timing.timingStatusText || (timing.met ? 'All user specified timing constraints are met.' : 'Timing constraints are NOT met.')}`);
  lines.push(``);

  lines.push(`Command: report_clock_interaction`);
  lines.push(`  Detected Clock Domains (${clockAnalysis.clockNetworks.allClocks.length}): ${clockAnalysis.clockNetworks.allClocks.map((c) => `${c.name} [${c.kind}, ${c.loadFfCount} FFs]`).join(', ') || 'None (pure combinational)'}`);
  if (clockAnalysis.cdcFindings.length > 0) {
    for (const f of clockAnalysis.cdcFindings) {
      lines.push(`CRITICAL WARNING: [CDC-1] ${f.reason} (${f.pathCount} paths)`);
    }
  } else {
    lines.push(`  No unsafe clock domain crossings detected.`);
  }
  lines.push(``);

  lines.push(`Command: report_methodology`);
  const activeMeth = methodology.filter((m) => !m.waived);
  const waivedMeth = methodology.filter((m) => m.waived);
  if (activeMeth.length === 0 && waivedMeth.length === 0) {
    lines.push(`  0 methodology violations found.`);
  } else {
    for (const m of activeMeth) {
      lines.push(`${m.severity}: [${m.id}] ${m.description}`);
    }
    for (const m of waivedMeth) {
      lines.push(`INFO: [WAIVED ${m.id}] ${m.description} (Waiver: ${m.waiverDesc})`);
    }
  }
  lines.push(``);

  lines.push(`Command: report_power`);
  lines.push(`  Activity Source: ${power.activitySource} (Toggle Rate: ${power.measuredToggleRatePct}%)`);
  lines.push(`  Total On-Chip Power: ${power.totalW.toFixed(4)} W (Dynamic: ${power.dynamicW.toFixed(4)} W, Static: ${power.staticW.toFixed(4)} W)`);
  lines.push(`  Breakdown: Clocks=${power.clocksW}W, Signals=${power.signalsW}W, Logic=${power.logicW}W, IO=${power.ioW}W, BRAM=${power.bramW}W, DSP=${power.dspW}W`);
  lines.push(`  Junction Temp: ${power.junctionTempC} C | Thermal Margin: ${power.thermalMarginC} C | Confidence: ${power.confidence}`);
  lines.push(`Implementation completed in ${durationMs} ms.`);

  return lines;
}

// ============================================================================
// 9. PUBLIC ENTRY POINT: runArtix7Implementation
// ============================================================================

export function runArtix7Implementation({
  xc7Json = null,
  rtlJson = null,
  topModule = '',
  topPorts = null,
  xdcText = '',
  parsedXdc = null,
  synthesisResult = null,
  settings = null,
  pblocks = null,
  vcdText = ''
} = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const resolvedXc7 = xc7Json || synthesisResult?.xc7Json || rtlJson || synthesisResult?.rtlJson || { modules: {} };
  const resolvedTop = topModule || synthesisResult?.topModule || '';
  const resolvedPorts = topPorts || synthesisResult?.topPorts || null;

  // Stage 1: opt_design
  const optData = stage1OptDesign({
    xc7Json: resolvedXc7,
    topModule: resolvedTop,
    topPorts: resolvedPorts
  });

  // Parse XDC if not pre-parsed (or if caller passed an older parsedXdc without v2025.5 fields)
  const resolvedParsedXdc =
    parsedXdc && Array.isArray(parsedXdc.generatedClocks)
      ? parsedXdc
      : xdcText
        ? parseXdc(xdcText, optData.topPorts)
        : parsedXdc || parseXdc('', optData.topPorts);

  // Stage 2: place_design (with optional Pblock floorplan constraints)
  const placeData = stage2PlaceDesign(optData, resolvedParsedXdc, pblocks);

  // Clock Networks & CDC analysis
  const clockAnalysis = analyzeClockNetworksAndCdc(optData, placeData, resolvedParsedXdc, xdcText || '');

  // Optional Stage 2.5: phys_opt_design (triggered by settings.implementation.physOpt or Performance_/Flow_RunPhysOpt strategy)
  const implSettings = settings?.implementation || settings || {};
  const implStrategy = String(implSettings.strategy || 'Vivado Implementation Defaults');
  const shouldRunPhysOpt =
    Boolean(implSettings.physOpt) ||
    /^(Performance_|Flow_RunPhysOpt)/i.test(implStrategy);
  const shouldRunPostRoutePhysOpt =
    Boolean(implSettings.postRoutePhysOpt) ||
    /PostRoutePhysOpt/i.test(implStrategy);

  let physOpt = {
    ran: false,
    strategy: implStrategy,
    cellsMoved: 0,
    highFanoutNetsFound: 0,
    criticalCellsAnalyzed: 0,
    wnsBefore: null,
    wnsAfter: null,
    deltaWnsNs: 0,
    postRouteRan: false
  };

  if (shouldRunPhysOpt) {
    const preOpt = runPhysOptDesign(optData, placeData, clockAnalysis, resolvedParsedXdc, synthesisResult, {
      strategy: implStrategy,
      isPostRoute: false
    });
    physOpt = {
      ...physOpt,
      ...preOpt,
      wnsAfter: null,
      deltaWnsNs: 0
    };
  }

  // Stage 3: route_design — Manhattan orthogonal routes for all signal nets
  let routes = routeAllNets(optData, placeData, clockAnalysis);

  // Post-Route Static Timing Analysis (Multi-Corner: Slow Setup + Fast Hold)
  let timing = computePostRouteTiming(optData, placeData, routes, clockAnalysis, resolvedParsedXdc, synthesisResult);

  if (physOpt.ran) {
    if (shouldRunPostRoutePhysOpt) {
      const postOpt = runPhysOptDesign(optData, placeData, clockAnalysis, resolvedParsedXdc, synthesisResult, {
        strategy: implStrategy,
        isPostRoute: true
      });
      physOpt.cellsMoved += postOpt.cellsMoved;
      physOpt.postRouteRan = true;
      if (postOpt.cellsMoved > 0) {
        routes = routeAllNets(optData, placeData, clockAnalysis);
        timing = computePostRouteTiming(optData, placeData, routes, clockAnalysis, resolvedParsedXdc, synthesisResult);
      }
    }
    physOpt.wnsAfter = timing.wns;
    physOpt.deltaWnsNs =
      Number.isFinite(physOpt.wnsBefore) && Number.isFinite(physOpt.wnsAfter)
        ? Number((physOpt.wnsAfter - physOpt.wnsBefore).toFixed(3))
        : 0;
  }

  // Detailed Artix-7 Utilization
  const utilization = computeDetailedUtilization(optData, placeData);

  // Methodology Diagnostics (with create_waiver support)
  const methodology = computeMethodologyDiagnostics(optData, placeData, clockAnalysis, timing, resolvedParsedXdc);

  // Artix-7 Power Report (with optional VCD switching activity)
  const power = computePostRoutePower(
    utilization,
    routes,
    timing,
    clockAnalysis,
    placeData.autoPlacedIobCount,
    vcdText
  );

  const durationMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));

  // Build authentic Vivado Implementation Log
  const logLines = buildImplementationLog({
    optData,
    placeData,
    physOpt,
    routes,
    timing,
    clockAnalysis,
    methodology,
    utilization,
    power,
    durationMs
  });

  const unloadedPortWarnings = (optData.unloadedPorts || []).map((portBit) => ({
    id: 'Synth 8-7129',
    code: 'Synth 8-7129',
    severity: 'WARNING',
    category: 'Synthesis',
    message: `Port ${portBit} in module ${optData.topModule} is either unconnected or has no load`
  }));

  const warnings = [...unloadedPortWarnings, ...(placeData.warnings || [])];

  // Aggregate messages for IDE Messages tab (waived methodology items reported as INFO so they don't count as active violations)
  const messages = [
    ...warnings,
    ...methodology.map((m) => ({
      id: m.id,
      code: m.id,
      severity: m.waived ? 'INFO' : m.severity,
      waived: Boolean(m.waived),
      waiverDesc: m.waiverDesc || undefined,
      category: 'Methodology',
      message: m.waived ? `[WAIVED] ${m.description} (${m.waiverDesc})` : m.description
    }))
  ];

  return {
    ok: true,
    part: ARTIX7_DIE_SPEC.part,
    device: ARTIX7_DIE_SPEC.device,
    topModule: optData.topModule,
    topPorts: optData.topPorts,
    dieSpec: ARTIX7_DIE_SPEC,
    stages: {
      opt_design: {
        ok: true,
        cellsExtracted: optData.cells.length,
        netsExtracted: optData.nets.length,
        constCellsTrimmed: optData.constCellsTrimmed,
        unloadedIbufsPruned: (optData.unloadedPorts || []).length
      },
      place_design: {
        ok: true,
        placedCells: placeData.placements.length,
        occupiedSlices: placeData.uniqueSlicesUsed,
        constrainedIobs: placeData.constrainedIobCount,
        autoPlacedIobs: placeData.autoPlacedIobCount
      },
      ...(physOpt.ran
        ? {
            phys_opt_design: {
              ok: true,
              strategy: physOpt.strategy,
              cellsMoved: physOpt.cellsMoved,
              wnsBefore: physOpt.wnsBefore,
              wnsAfter: physOpt.wnsAfter,
              deltaWnsNs: physOpt.deltaWnsNs
            }
          }
        : {}),
      route_design: {
        ok: true,
        routedNets: routes.length,
        unroutedNets: 0,
        totalWirelength: Number(routes.reduce((a, r) => a + r.manhattanDist, 0).toFixed(1))
      }
    },
    physOpt,
    pblocks: placeData.pblocks || [],
    placements: placeData.placements,
    cellPlacementsByName: placeData.cellPlacementsByName,
    routes,
    timing,
    clockNetworks: clockAnalysis.clockNetworks,
    clockInteraction: clockAnalysis.clockInteraction,
    methodology,
    activeMethodologyCount: methodology.filter((m) => !m.waived).length,
    waivedMethodologyCount: methodology.filter((m) => m.waived).length,
    utilization,
    power,
    warnings,
    unloadedPorts: optData.unloadedPorts || [],
    messages,
    logLines,
    log: logLines.join('\n'),
    durationMs
  };
}
