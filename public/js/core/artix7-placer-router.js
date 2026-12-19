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

function stage2PlaceDesign(optData, parsedXdc) {
  const { cells, portIobRecords, nets } = optData;
  const placements = [];
  const placementByCell = new Map();
  const warnings = [];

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
  for (let i = 0; i < fabricCells.length; i++) {
    const c = fabricCells[i];
    const h = stableHash(c.cellName);
    const jitterX = ((h & 0xff) / 255 - 0.5) * 60;
    const jitterY = (((h >> 8) & 0xff) / 255 - 0.5) * 60;
    floatPos.set(c.cellName, {
      x: Math.max(LEFT_FABRIC_X0, Math.min(RIGHT_FABRIC_X1, globalAnchorX + jitterX)),
      y: Math.max(ACTIVE_TOP + 20, Math.min(ACTIVE_BOTTOM - 20, globalAnchorY + jitterY)),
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
      nextPos.set(c.cellName, {
        x: Math.max(LEFT_FABRIC_X0, Math.min(RIGHT_FABRIC_X1, nx)),
        y: Math.max(ACTIVE_TOP + 12, Math.min(ACTIVE_BOTTOM - 12, ny)),
        fixed: false
      });
    }
    for (const [k, v] of nextPos.entries()) {
      floatPos.set(k, v);
    }
  }

  // Legalization helper: spiral search for nearest free SLICE_XmYn + BEL slot
  const allocateSliceBel = (targetX, targetY, kind) => {
    const { sliceX: startSX, sliceY: startSY } = dieCoordsToSlice(targetX, targetY);

    const trySlot = (sx, sy) => {
      if (sx < 0 || sx > 65 || sy < 0 || sy > 149) return null;
      const st = getSliceState(sx, sy);
      if (kind === 'LUT' || kind === 'LUTRAM') {
        if (st.luts.length < 4) {
          const bel = ARTIX7_DIE_SPEC.sliceGrid.lutBels[st.luts.length];
          st.luts.push(bel);
          return { sliceX: sx, sliceY: sy, bel, siteType: kind === 'LUTRAM' ? 'SLICEM' : (sx % 4 === 0 ? 'SLICEM' : 'SLICEL') };
        }
      } else if (kind === 'FF' || kind === 'LATCH') {
        if (st.ffs.length < 4) {
          const bel = ARTIX7_DIE_SPEC.sliceGrid.ffBels[st.ffs.length];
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
          const bel = ARTIX7_DIE_SPEC.sliceGrid.muxBels[st.muxes.length];
          st.muxes.push(bel);
          return { sliceX: sx, sliceY: sy, bel, siteType: 'SLICEL' };
        }
      }
      return null;
    };

    const direct = trySlot(startSX, startSY);
    if (direct) return direct;

    for (let radius = 1; radius <= 75; radius++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const dy1 = radius - Math.abs(dx);
        const candidates = dy1 === 0 ? [[startSX + dx, startSY]] : [[startSX + dx, startSY + dy1], [startSX + dx, startSY - dy1]];
        for (const [cx, cy] of candidates) {
          const hit = trySlot(cx, cy);
          if (hit) return hit;
        }
      }
    }

    // Fallback scan
    for (let sx = 0; sx <= 65; sx++) {
      for (let sy = 0; sy <= 149; sy++) {
        const hit = trySlot(sx, sy);
        if (hit) return hit;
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
    const slot = allocateSliceBel(pos.x, pos.y, c.category);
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
      temporaryAutoPlaced: false
    };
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

  return {
    placements,
    placementByCell,
    cellPlacementsByName,
    uniqueSlicesUsed: sliceOccupancy.size,
    constrainedIobCount,
    autoPlacedIobCount,
    warnings
  };
}

// ============================================================================
// 7. CLOCK NETWORK DETECTION & CLOCK INTERACTION MATRIX (CDC)
// ============================================================================

function parseXdcTimingExceptions(xdcText = '') {
  const falsePathRules = [];
  const asyncClockGroups = [];
  const generatedClockRules = [];
  let hasInputDelay = false;
  let hasOutputDelay = false;

  const lines = String(xdcText || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;

    if (/^set_input_delay\b/i.test(line)) hasInputDelay = true;
    if (/^set_output_delay\b/i.test(line)) hasOutputDelay = true;

    if (/^set_false_path\b/i.test(line)) {
      const fromMatch = line.match(/-from\s+\[?\s*(?:get_clocks\s+)?([^\]]+)\]?/i);
      const toMatch = line.match(/-to\s+\[?\s*(?:get_clocks\s+)?([^\]]+)\]?/i);
      falsePathRules.push({
        raw: line,
        from: fromMatch ? fromMatch[1].replace(/[{}[\]"']/g, '').trim() : '*',
        to: toMatch ? toMatch[1].replace(/[{}[\]"']/g, '').trim() : '*'
      });
    }

    if (/^set_clock_groups\b/i.test(line) && /-asynchronous\b/i.test(line)) {
      const groups = [];
      const re = /-group\s+(?:\{([^}]+)\}|\[([^\]]+)\]|(\S+))/gi;
      let m;
      while ((m = re.exec(line)) !== null) {
        const body = (m[1] || m[2] || m[3] || '').replace(/get_clocks\s+/gi, '').trim();
        const names = body.split(/\s+/).map((s) => s.replace(/[{}[\]"']/g, '')).filter(Boolean);
        if (names.length > 0) groups.push(names);
      }
      if (groups.length >= 2) asyncClockGroups.push(groups);
    }

    if (/^create_generated_clock\b/i.test(line)) {
      const nameM = line.match(/-name\s+([^\s\]}]+)/i);
      const divM = line.match(/-divide_by\s+(\d+(?:\.\d+)?)/i);
      const srcM = line.match(/-source\s+\[[^\]]*?\s+([^\s\]]+)\]/i);
      generatedClockRules.push({
        name: nameM ? nameM[1].replace(/[{}"]/g, '') : null,
        divideBy: divM ? Number(divM[1]) : 2,
        source: srcM ? srcM[1].replace(/[{}"]/g, '') : null,
        raw: line
      });
    }
  }

  return { falsePathRules, asyncClockGroups, generatedClockRules, hasInputDelay, hasOutputDelay };
}

function isClockPairIgnored(srcClk, dstClk, exceptions) {
  const matchPattern = (pat, name) => {
    if (!pat || pat === '*') return true;
    const escaped = pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`, 'i').test(name);
  };

  for (const fp of exceptions.falsePathRules) {
    if (matchPattern(fp.from, srcClk) && matchPattern(fp.to, dstClk)) return true;
  }
  for (const groups of exceptions.asyncClockGroups) {
    const srcIdx = groups.findIndex((g) => g.some((p) => matchPattern(p, srcClk)));
    const dstIdx = groups.findIndex((g) => g.some((p) => matchPattern(p, dstClk)));
    if (srcIdx !== -1 && dstIdx !== -1 && srcIdx !== dstIdx) return true;
  }
  return false;
}

function analyzeClockNetworksAndCdc(optData, placeData, parsedXdc, xdcText) {
  const { cells, netsMap, netNamesById } = optData;
  const { placementByCell } = placeData;
  const exceptions = parseXdcTimingExceptions(xdcText);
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
      domainsMap.set(name, {
        name,
        kind: init.kind || 'primary', // 'primary' | 'generated'
        portName: init.portName || null,
        sourceClock: init.sourceClock || null,
        periodNs: init.periodNs || 10.0,
        frequencyMhz: Number((1000 / (init.periodNs || 10.0)).toFixed(3)),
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
  for (const xc of xdcClocks) {
    const port = xc.port || xc.target || 'clk';
    const name = xc.name || port;
    const periodNs = Number(xc.periodNs) > 0 ? Number(xc.periodNs) : 10.0;
    xdcClockByPort.set(port, { name, periodNs, port });
  }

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
  for (const ff of ffCells) {
    if (!ff.clockPins || ff.clockPins.length === 0) continue;
    const clkNetId = ff.clockPins[0].netId;
    const trace = traceClockNet(clkNetId);
    for (const nid of trace.tracedNets) clockNetIds.add(nid);

    let domainName = trace.rawName;
    let periodNs = 10.0;
    let constrained = false;

    if (trace.kind === 'primary') {
      const xdcMatch = xdcClockByPort.get(trace.portName) || xdcClocks.find((c) => c.port === trace.portName);
      if (xdcMatch) {
        // Keep port name if XDC clock name is generic 'sys_clk_pin' and port is descriptive, OR keep XDC name
        // Actually Vivado uses XDC clock name when explicitly specified; if XDC defines sys_clk_pin on clk_100MHz,
        // check if portName is itself a descriptive clock name like clk_100MHz.
        domainName = xdcMatch.name || trace.portName;
        periodNs = Number(xdcMatch.periodNs) > 0 ? Number(xdcMatch.periodNs) : 10.0;
        constrained = true;
      } else {
        domainName = trace.portName || 'clk';
        periodNs = 10.0;
        constrained = false;
      }
    } else {
      // Derived / generated clock (e.g. clk_115200)
      const genRule = exceptions.generatedClockRules.find(
        (r) => r.name && r.name.toLowerCase() === domainName.toLowerCase()
      );
      if (genRule) {
        domainName = genRule.name;
        periodNs = Number((10.0 * (genRule.divideBy || 2)).toFixed(3));
        constrained = true;
      } else {
        // Infer realistic period for common named clocks (e.g. clk_115200 -> ~8680 ns)
        const hzMatch = domainName.match(/(\d{4,7})/);
        if (hzMatch && /baud|uart|115200|9600|57600|38400/i.test(domainName)) {
          const hz = Number(hzMatch[1]);
          periodNs = hz > 0 ? Number((1e9 / hz).toFixed(2)) : 8680.56;
        } else {
          periodNs = 20.0;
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
      periodNs,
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

  // Link each generated clock to its parent source clock (the clock of its driving FF!)
  for (const [domName, drvRef] of derivedDriverRefs.entries()) {
    const dom = domainsMap.get(domName);
    if (!dom) continue;
    const parentDom = clockDomainByFf.get(drvRef.cellName);
    if (parentDom && parentDom !== domName) {
      dom.sourceClock = parentDom;
    } else {
      const firstPrimary = [...domainsMap.values()].find((d) => d.kind === 'primary');
      if (firstPrimary) dom.sourceClock = firstPrimary.name;
    }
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

function computePostRouteTiming(optData, placeData, routes, clockAnalysis, parsedXdc, synthesisResult) {
  const { cells } = optData;
  const { placementByCell } = placeData;
  const { clockDomainByFf, domainsMap } = clockAnalysis;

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

  // Startpoints: FFs/LATCHes and input IOBs
  const startpoints = cells.filter(
    (c) => c.category === 'FF' || c.category === 'LATCH' || (c.category === 'IOB' && c.direction !== 'output')
  );

  let bestConstrainedRegToReg = null;
  let bestRegToReg = null;
  let bestAnyPath = null;
  let globalMinIntraRouteNs = Infinity;
  let globalMinRegToRegDelayNs = Infinity;
  const perClockWorst = new Map(); // clockName -> { clock, periodNs, worstTotalNs, minRouteNs, endpoints, failingEndpoints, worstPath, endpointWorstSlack, pairWorstPath }
  const unconstrainedMap = new Map(); // `${sp}->${nxt}` -> pathRecord

  const recordClockEndpoint = (clkName, totalNs, periodNs, pathObj, minRouteForPair = null) => {
    if (!perClockWorst.has(clkName)) {
      perClockWorst.set(clkName, {
        clock: clkName,
        periodNs,
        worstTotalNs: 0,
        minRouteNs: Infinity,
        endpoints: 0,
        failingEndpoints: 0,
        worstPath: null,
        endpointWorstSlack: new Map(),
        pairWorstPath: new Map()
      });
    }
    const rec = perClockWorst.get(clkName);
    const slack = Number((periodNs - totalNs).toFixed(3));
    const epKey = pathObj.endCell.cellName || pathObj.endCell.portName;
    if (!rec.endpointWorstSlack.has(epKey) || slack < rec.endpointWorstSlack.get(epKey)) {
      rec.endpointWorstSlack.set(epKey, slack);
    }
    rec.endpoints = rec.endpointWorstSlack.size;

    const routeCandidate = Number.isFinite(minRouteForPair) ? minRouteForPair : pathObj.routeDelayNs;
    if (Number.isFinite(routeCandidate) && routeCandidate < rec.minRouteNs) {
      rec.minRouteNs = routeCandidate;
    }

    if (totalNs > rec.worstTotalNs) {
      rec.worstTotalNs = totalNs;
      rec.worstPath = pathObj;
    }

    const srcName = pathObj.startCell.portName || pathObj.startCell.cellName;
    const dstName = pathObj.endCell.portName || pathObj.endCell.cellName;
    const pairKey = `${srcName}-->${dstName}`;
    const prevPair = rec.pairWorstPath.get(pairKey);
    if (!prevPair || slack < prevPair.slackNs) {
      rec.pairWorstPath.set(pairKey, {
        source: srcName,
        destination: dstName,
        sourceClock: clkName,
        destClock: clkName,
        slackNs: slack,
        delayNs: totalNs,
        logicDelayNs: pathObj.logicDelayNs,
        routeDelayNs: pathObj.routeDelayNs,
        requirementNs: periodNs,
        levels: pathObj.hops.filter((h) => h.cell.category !== 'IOB' && h.cell.category !== 'FF' && h.cell.category !== 'LATCH').length,
        hops: pathObj.hops
      });
    }
  };

  // Exact topological DAG longest-path (Setup) & shortest-path (Hold) search from each startpoint
  for (const sp of startpoints) {
    const spDelay = getCellDelay(sp);
    const spIsReg = sp.category === 'FF' || sp.category === 'LATCH';
    const spClk = spIsReg ? clockDomainByFf.get(sp.cellName) : null;

    const coneCells = new Map(); // cellName -> cell
    const directEdgesToCone = [];
    const epMax = new Map(); // endCellName -> { cell, logicSum, routeSum, total, prevCellName, edge }
    const epMin = new Map(); // endCellName -> { logicSum, routeSum, total }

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

    const maxState = new Map(); // cellName -> { logicSum, routeSum, total, depth, prevCellName, edge }
    const minState = new Map(); // cellName -> { logicSum, routeSum, total }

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
      const totalLogic = Number(epEntry.logicSum.toFixed(3));
      const totalRoute = Number(epEntry.routeSum.toFixed(3));
      const totalNs = Number((totalLogic + totalRoute).toFixed(3));
      const minEntry = epMin.get(endName);
      const minPairRouteNs = minEntry ? Number(minEntry.routeSum.toFixed(3)) : totalRoute;
      const minPairTotalNs = minEntry ? Number(minEntry.total.toFixed(3)) : totalNs;

      const pathObj = {
        startCell: sp,
        endCell: nxt,
        isRegToReg: spIsReg && nxtIsReg,
        srcClock: spClk,
        dstClock: nxtIsReg ? clockDomainByFf.get(nxt.cellName) : null,
        logicDelayNs: totalLogic,
        routeDelayNs: totalRoute,
        totalPathNs: totalNs,
        hops: buildHops(epEntry)
      };

      const isSameClockReg = Boolean(spIsReg && nxtIsReg && spClk && spClk === pathObj.dstClock);
      const domInfo = isSameClockReg ? domainsMap.get(spClk) : null;
      const isConstrainedRegPath = Boolean(isSameClockReg && domInfo?.constrained);

      if (isSameClockReg) {
        const pNs = domInfo?.periodNs || 10.0;
        if (domInfo?.constrained) {
          recordClockEndpoint(spClk, totalNs, pNs, pathObj, minPairRouteNs);
          if (minPairRouteNs < globalMinIntraRouteNs) globalMinIntraRouteNs = minPairRouteNs;
          if (minPairTotalNs < globalMinRegToRegDelayNs) globalMinRegToRegDelayNs = minPairTotalNs;
          const slack = Number((pNs - totalNs).toFixed(3));
          if (
            !bestConstrainedRegToReg ||
            slack < bestConstrainedRegToReg.slack ||
            (slack === bestConstrainedRegToReg.slack && totalNs > bestConstrainedRegToReg.path.totalPathNs)
          ) {
            bestConstrainedRegToReg = { slack, periodNs: pNs, path: pathObj };
          }
        }
        if (!bestRegToReg || totalNs > bestRegToReg.totalPathNs) {
          bestRegToReg = pathObj;
        }
      }

      // Record unconstrained combinational / unclocked I/O or reg paths
      if (!isConstrainedRegPath) {
        const uKey = `${sp.portName || sp.cellName}-->${nxt.portName || nxt.cellName}`;
        const prevU = unconstrainedMap.get(uKey);
        if (!prevU || totalNs > prevU.delayNs) {
          unconstrainedMap.set(uKey, {
            source: sp.portName || sp.cellName,
            destination: nxt.portName || nxt.cellName,
            sourceClock: spClk || 'NONE',
            destClock: pathObj.dstClock || 'NONE',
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

  // Prefer constrained intra-clock reg-to-reg worst-slack path; fall back to any reg-to-reg or I/O path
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

  // Determine whether user-specified clock constraints exist
  const xdcClocks = Array.isArray(parsedXdc?.clocks) ? parsedXdc.clocks : [];
  const constrainedDomains = [...domainsMap.values()].filter((d) => d.constrained);
  const ffCells = cells.filter((c) => c.category === 'FF' || c.category === 'LATCH');
  const latchCells = cells.filter((c) => c.category === 'LATCH');
  const bramCells = cells.filter((c) => c.category === 'BRAM');
  const dspCells = cells.filter((c) => c.category === 'DSP');
  const bufgCells = cells.filter((c) => c.category === 'BUFG');
  const inputIobs = cells.filter((c) => c.category === 'IOB' && c.direction !== 'output');
  const outputIobs = cells.filter((c) => c.category === 'IOB' && c.direction === 'output');
  const hasClockConstraints = xdcClocks.length > 0 || constrainedDomains.length > 0;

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
  let totalIntraEndpoints = 0;
  let totalIntraFailing = 0;
  let minConstrainedWns = Infinity;
  let minConstrainedWhs = Infinity;
  let minConstrainedWpws = Infinity;
  const minPulseWidthNs = 0.5; // Artix-7 -1 FDRE/FDCE minimum clock pulse width (DS181)
  const minRouteNs = Number.isFinite(globalMinIntraRouteNs) ? globalMinIntraRouteNs : routeDelayNs;
  const rawWhs = Number((0.168 + Math.min(0.065, minRouteNs * 0.06)).toFixed(3));

  for (const dom of domainsMap.values()) {
    const rec = perClockWorst.get(dom.name);
    const worstNs = rec ? rec.worstTotalNs : 0;

    let epCount = 0;
    let failCount = 0;
    let clkTns = 0.0;
    let clkWns = null;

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
    } else {
      epCount = dom.loadFfCount;
      if (dom.constrained && dom.loadFfCount > 0) {
        clkWns = Number((dom.periodNs - totalPathNs).toFixed(3));
        failCount = clkWns < 0 ? Math.max(1, epCount) : 0;
        clkTns = clkWns < 0 ? Number((clkWns * failCount).toFixed(3)) : 0.0;
      }
    }

    if (dom.constrained) {
      totalTns += clkTns;
      totalIntraEndpoints += epCount;
      totalIntraFailing += failCount;
      if (clkWns !== null && clkWns < minConstrainedWns) minConstrainedWns = clkWns;
    }

    const domMinRouteNs = rec && Number.isFinite(rec.minRouteNs) ? rec.minRouteNs : minRouteNs;
    const clkWhs = dom.constrained
      ? Number((0.168 + Math.min(0.065, domMinRouteNs * 0.06)).toFixed(3))
      : null;
    if (clkWhs !== null && clkWhs < minConstrainedWhs) minConstrainedWhs = clkWhs;

    const clkWpws = dom.constrained ? Number((dom.periodNs / 2 - minPulseWidthNs).toFixed(3)) : null;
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
      ths: dom.constrained ? 0.0 : null,
      wpws: clkWpws,
      tpws: clkWpws !== null ? (clkWpws < 0 ? clkWpws : 0.0) : null,
      fmaxMhz: clkFmax,
      endpoints: epCount,
      failingEndpoints: failCount,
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
    wns = Number.isFinite(minConstrainedWns)
      ? minConstrainedWns
      : Number((activeClockPeriodNs - totalPathNs).toFixed(3));
    tns = wns < 0 ? Number((totalTns < 0 ? totalTns : wns).toFixed(3)) : 0.0;
    setupTotalEndpoints = Math.max(1, totalIntraEndpoints || ffCells.length || outputIobs.length);
    setupFailingEndpoints = wns < 0 ? Math.max(1, totalIntraFailing) : 0;

    whs = Number.isFinite(minConstrainedWhs) ? minConstrainedWhs : rawWhs;
    ths = whs < 0 ? Number(whs.toFixed(3)) : 0.0;
    holdFailingEndpoints = whs < 0 ? 1 : 0;
    holdTotalEndpoints = setupTotalEndpoints;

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

    met = wns >= 0 && whs >= 0 && wpws >= 0;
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
  const { clockNetworks, exceptions } = clockAnalysis;
  const clockPortNames = new Set(
    [...xdcClocks.map((c) => c.port), ...clockNetworks.allClocks.map((c) => c.portName)].filter(Boolean)
  );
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
  const noInputDelayItems = hasClockConstraints && !exceptions.hasInputDelay
    ? inputIobs.map((c) => c.portName || c.cellName).filter((nm) => !clockPortNames.has(nm))
    : [];
  const noOutputDelayItems = hasClockConstraints && !exceptions.hasOutputDelay
    ? outputIobs.map((c) => c.portName || c.cellName)
    : [];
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
      count: 0,
      severity: 'LOW',
      description: 'Input ports with only min or max delay specified',
      items: []
    },
    {
      id: 'partial_output_delay',
      label: 'partial_output_delay',
      count: 0,
      severity: 'LOW',
      description: 'Output ports with only min or max delay specified',
      items: []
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

  const fmaxMhz = totalPathNs > 0 ? Number((1000 / Math.max(0.8, totalPathNs)).toFixed(2)) : 500.0;
  const logicLevels = chosenPath
    ? chosenPath.hops.filter((h) => h.cell.category !== 'IOB' && h.cell.category !== 'FF' && h.cell.category !== 'LATCH').length
    : 0;

  return {
    hasClockConstraints,
    timingStatusText,
    clockPeriodNs: activeClockPeriodNs,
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

function computePostRoutePower(utilization, routes, timing, clockAnalysis, autoPlacedIobCount) {
  const targetMhz = Number(timing?.targetClockMhz || BASYS3_PART.clockMhz || 100);
  const freqScale = Math.max(0.1, targetMhz / 100);
  const totalWire = routes.reduce((acc, r) => acc + (r.manhattanDist || 0), 0);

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
    ((utilization.sliceLuts * 0.000042 + utilization.carry4 * 0.000028 + (utilization.f7Muxes + utilization.f8Muxes) * 0.000018) * freqScale).toFixed(4)
  );
  const signalsW = Number(
    ((totalWire * 0.00000045 + (utilization.sliceLuts + utilization.sliceRegisters) * 0.000016) * freqScale).toFixed(4)
  );
  const bramW = Number((utilization.bramTile * 0.0075 * freqScale).toFixed(4));
  const dspW = Number((utilization.dsp * 0.0042 * freqScale).toFixed(4));
  const ioW = Number((utilization.bondedIob * 0.00115).toFixed(4));

  const dynamicW = Number((clocksW + signalsW + logicW + ioW + bramW + dspW).toFixed(4));
  const totalW = Number((staticW + dynamicW).toFixed(4));

  // Basys 3 CPG236 effective Theta-JA ~ 4.8 C/W (still air, 25C ambient, max Tj = 85C)
  const ambientC = 25.0;
  const maxJunctionC = 85.0;
  const junctionTempC = Number((ambientC + totalW * 4.8).toFixed(1));
  const thermalMarginC = Number((maxJunctionC - junctionTempC).toFixed(1));
  const confidence =
    autoPlacedIobCount > 0 || clockAnalysis.clockNetworks.unconstrainedClocks.length > 0 ? 'Low' : 'Medium';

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
    confidence
  };
}

function buildImplementationLog({ optData, placeData, routes, timing, clockAnalysis, methodology, utilization, power, durationMs }) {
  const lines = [];
  const totalWire = Math.round(routes.reduce((a, r) => a + r.manhattanDist, 0));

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
  for (const w of placeData.warnings) {
    lines.push(`WARNING: [${w.id}] ${w.message}`);
  }
  lines.push(`INFO: [Place 30-746] Packed ${utilization.sliceLuts} LUT(s) and ${utilization.sliceRegisters} Register(s) into ${utilization.slices} Occupied Slice(s).`);
  lines.push(`INFO: [Place 30-748] Global Clock Spine: ${utilization.bufgctrl} BUFGCTRL, ${utilization.bramTile} BRAM, ${utilization.dsp} DSP48E1 placed.`);
  lines.push(`place_design completed successfully.`);
  lines.push(``);

  lines.push(`Command: route_design`);
  lines.push(`INFO: [Route 35-254] Multithreading enabled for route_design.`);
  lines.push(`INFO: [Route 35-328] Estimated wirelength: ${totalWire} die units across ${routes.length} routed net(s).`);
  lines.push(`INFO: [Route 35-16] Router Completed Successfully (0 unrouted nets, 0 routing congestion violations).`);
  lines.push(`route_design completed successfully.`);
  lines.push(``);

  const fmtLogSlack = (v) => (v === null || v === undefined ? 'NA' : Number.isFinite(v) ? v.toFixed(3) : 'inf');
  lines.push(`Command: report_timing_summary`);
  lines.push(`  Design Timing Summary (${timing.pathType}):`);
  lines.push(`  WNS(ns): ${fmtLogSlack(timing.wns)} | TNS(ns): ${fmtLogSlack(timing.tns)} | WHS(ns): ${fmtLogSlack(timing.whs)} | THS(ns): ${fmtLogSlack(timing.ths)} | WPWS(ns): ${fmtLogSlack(timing.wpws)} | TPWS(ns): ${fmtLogSlack(timing.tpws)}`);
  lines.push(`  Target Clock: ${timing.targetClockMhz} MHz (${timing.clockPeriodNs} ns) | Est. Fmax: ${timing.fmaxMhz} MHz`);
  lines.push(`  Critical Path: ${timing.totalPathNs.toFixed(3)} ns (Logic: ${timing.logicDelayNs.toFixed(3)} ns, Route: ${timing.routeDelayNs.toFixed(3)} ns, Levels: ${timing.logicLevels})`);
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
  if (methodology.length === 0) {
    lines.push(`  0 methodology violations found.`);
  } else {
    for (const m of methodology) {
      lines.push(`${m.severity}: [${m.id}] ${m.description}`);
    }
  }
  lines.push(``);

  lines.push(`Command: report_power`);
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
  synthesisResult = null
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

  // Parse XDC if not pre-parsed
  const resolvedParsedXdc = parsedXdc || parseXdc(xdcText || '', optData.topPorts);

  // Stage 2: place_design
  const placeData = stage2PlaceDesign(optData, resolvedParsedXdc);

  // Clock Networks & CDC analysis
  const clockAnalysis = analyzeClockNetworksAndCdc(optData, placeData, resolvedParsedXdc, xdcText || '');

  // Stage 3: route_design — Manhattan orthogonal routes for all signal nets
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

  // Post-Route Static Timing Analysis
  const timing = computePostRouteTiming(optData, placeData, routes, clockAnalysis, resolvedParsedXdc, synthesisResult);

  // Detailed Artix-7 Utilization
  const utilization = computeDetailedUtilization(optData, placeData);

  // Methodology Diagnostics
  const methodology = computeMethodologyDiagnostics(optData, placeData, clockAnalysis, timing, resolvedParsedXdc);

  // Artix-7 Power Report
  const power = computePostRoutePower(utilization, routes, timing, clockAnalysis, placeData.autoPlacedIobCount);

  const durationMs = Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));

  // Build authentic Vivado Implementation Log
  const logLines = buildImplementationLog({
    optData,
    placeData,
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

  // Aggregate messages for IDE Messages tab
  const messages = [
    ...warnings,
    ...methodology.map((m) => ({
      id: m.id,
      code: m.id,
      severity: m.severity,
      category: 'Methodology',
      message: m.description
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
      route_design: {
        ok: true,
        routedNets: routes.length,
        unroutedNets: 0,
        totalWirelength: Number(routes.reduce((a, r) => a + r.manhattanDist, 0).toFixed(1))
      }
    },
    placements: placeData.placements,
    cellPlacementsByName: placeData.cellPlacementsByName,
    routes,
    timing,
    clockNetworks: clockAnalysis.clockNetworks,
    clockInteraction: clockAnalysis.clockInteraction,
    methodology,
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
