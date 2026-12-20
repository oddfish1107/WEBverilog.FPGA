/**
 * WEBverilog.FPGA — Vivado 2025.2 Web IDE + Virtual Digilent Basys 3
 * Module: public/js/ui/pin-planner-tcl.js (Agent 10)
 *
 * Provides:
 *   1. VivadoPinPlanner       — Artix-7 xc7a35tcpg236-1 19x19 BGA Package View + I/O Ports Table + XDC Sync & DRC
 *   2. VivadoTclConsole       — Interactive Vivado% Tcl Console with history, autocomplete, ASCII reports & XDC mutation
 *   3. renderReportsPanel     — Tabbed Vivado Engineering Reports (Utilization, STA Timing, DRC/Methodology, Power)
 *   4. openTemplatesModal     — Vivado Language Templates Modal (10 synthesizable Basys 3 Verilog & Master XDC templates)
 *   5. openIpCatalogModal     — Vivado IP Catalog Wizard (5 customizable, 100%-synthesizable Verilog IP generators)
 */

import {
  BASYS3_PART,
  BASYS3_PINS,
  PIN_BY_PACKAGE,
  CPG236_ROWS,
  CPG236_COLS,
  getCpg236Grid,
  parseXdc,
  generateXdc,
  autoAssignBasys3Pins,
  runVivadoDrc,
} from '../core/basys3-db.js';
import {
  VivadoTclInterpreter,
  parseTclList,
  tclGlobToRegExp,
} from '../core/tcl-interpreter.js';

/* ============================================================================
 * Shared Helpers & Scoped Vivado 2025.2 Styles
 * ============================================================================ */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function lookupBasys3Pin(pinName) {
  if (!pinName) return null;
  const key = String(pinName).trim().toUpperCase();
  if (!key) return null;
  if (PIN_BY_PACKAGE instanceof Map) {
    return PIN_BY_PACKAGE.get(key) || null;
  }
  if (PIN_BY_PACKAGE && typeof PIN_BY_PACKAGE === 'object' && PIN_BY_PACKAGE[key]) {
    return PIN_BY_PACKAGE[key];
  }
  if (Array.isArray(BASYS3_PINS)) {
    return BASYS3_PINS.find((p) => String(p.pin).toUpperCase() === key) || null;
  }
  return null;
}

function formatSchematicConnection(b3Pin, ballInfo = null) {
  if (b3Pin) {
    const bankLabel = b3Pin.bank != null ? `Bank ${b3Pin.bank} (VCCO 3.3V)` : '3.3V I/O Bank';
    const polarity = b3Pin.activeLow ? 'Active-Low (0 = ON / Asserted)' : 'Active-High (1 = ON / Asserted)';
    const groupNotes = {
      CLK: '100.000 MHz CMOS Crystal Oscillator (IC2) -> Global Clock MRCC/SRCC input',
      SW: 'SPDT Slide Switch between 3.3V and GND via 10 kΩ series protection resistor',
      LED: 'Discrete Green SMD LED via 330 Ω current-limiting resistor to GND (Anode driven by FPGA)',
      SEG: '4-Digit Common-Anode 7-Segment Display Cathode via 100 Ω resistor (Drive 0 to illuminate segment)',
      AN: 'PNP High-Side Digit Anode Transistor Driver (Drive 0 to enable digit 3.3V supply)',
      BTN: 'Momentary Tactile Pushbutton (Normally Low via 10 kΩ pull-down; High 3.3V when pressed)',
      VGA: '12-Bit R-2R / Weighted Resistor DAC Network -> DB15 HD VGA Connector',
      UART: 'FTDI FT2232HQ USB-UART Bridge Channel B (RsTx = FPGA->PC, RsRx = PC->FPGA)',
      JA: 'Standard 12-Pin Pmod Header JA (200 Ω series protection, 3.3V LVCMOS33)',
      JB: 'Standard 12-Pin Pmod Header JB (200 Ω series protection, 3.3V LVCMOS33)',
      JC: 'Standard 12-Pin Pmod Header JC (200 Ω series protection, 3.3V LVCMOS33)',
      JXADC: 'Dual Analog/Digital XADC Pmod Header JXADC (1 MSPS 12-bit ADC differential pairs / Digital I/O)',
      USB_HID: 'PIC24FJ128 USB HID Host Controller PS/2 Emulation Bus (Mouse / Keyboard)',
      QSPI: 'Spansion S25FL032P 32-Mbit Quad-SPI Configuration Flash Memory',
    };
    const circuitDetail = groupNotes[b3Pin.group] || 'Digilent Basys 3 Board Peripheral I/O';
    return `${b3Pin.canonicalPort || b3Pin.role} — ${b3Pin.desc || b3Pin.role} | ${bankLabel} | ${b3Pin.iostandard || 'LVCMOS33'} | ${polarity} | ${circuitDetail}`;
  }
  const type = normalizeBallType(ballInfo?.type || ballInfo?.kind || ballInfo?.category);
  if (type === 'vcc') return 'Power Supply Rail Ball (VCCINT 1.0V / VCCAUX 1.8V / VCCO 3.3V Decoupled Plane)';
  if (type === 'gnd') return 'Ground Reference Return Ball (Solid PCB GND Plane)';
  if (type === 'config') return 'Artix-7 Dedicated Configuration / JTAG / Mode Pin (CCLK, DONE, PROGRAM_B, INIT_B, TCK/TMS/TDI/TDO)';
  if (type === 'user-io') return 'Artix-7 Bonded User I/O Ball (Not routed to primary Basys 3 user peripheral header)';
  return 'Unbonded / No-Connect (NC) Package Ball on xc7a35tcpg236-1';
}

function normalizeBallType(rawType) {
  const t = String(rawType || '').toLowerCase().trim();
  if (t === 'user-io' || t === 'user_io' || t === 'io' || t === 'userio' || t === 'iob') return 'user-io';
  if (t === 'vcc' || t === 'pwr' || t === 'power' || t.startsWith('vcc')) return 'vcc';
  if (t === 'gnd' || t === 'ground' || t === 'vss') return 'gnd';
  if (t === 'config' || t === 'cfg' || t === 'jtag') return 'config';
  return 'nc';
}

function buildNormalizedCpg236Map() {
  const rows = Array.isArray(CPG236_ROWS) && CPG236_ROWS.length === 19
    ? CPG236_ROWS
    : ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'T', 'U', 'V', 'W'];
  const cols = Array.isArray(CPG236_COLS) && CPG236_COLS.length === 19
    ? CPG236_COLS
    : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

  const ballMap = new Map();

  let rawGrid = null;
  try {
    rawGrid = typeof getCpg236Grid === 'function' ? getCpg236Grid() : null;
  } catch {
    rawGrid = null;
  }

  const ingestEntry = (entry, fallbackRow = null, fallbackCol = null) => {
    if (!entry || typeof entry !== 'object') return;
    const row = String(entry.row || fallbackRow || '').toUpperCase();
    const col = Number(entry.col ?? entry.column ?? fallbackCol ?? 0);
    const pin = String(entry.pin || entry.ball || entry.id || (row && col ? `${row}${col}` : '')).toUpperCase();
    if (!pin) return;
    const b3 = lookupBasys3Pin(pin);
    const normType = b3 ? 'user-io' : normalizeBallType(entry.type || entry.kind || entry.category || entry.role);
    ballMap.set(pin, {
      pin,
      row: row || pin.replace(/[0-9]+$/, ''),
      col: col || Number(pin.replace(/^[A-Z]+/, '')),
      type: normType,
      label: entry.label || entry.role || (b3 ? b3.canonicalPort : normType.toUpperCase()),
      bank: b3?.bank ?? entry.bank ?? null,
      basys3: b3,
    });
  };

  if (Array.isArray(rawGrid)) {
    if (Array.isArray(rawGrid[0])) {
      rawGrid.forEach((rowArr, rIdx) => {
        if (Array.isArray(rowArr)) {
          rowArr.forEach((cell, cIdx) => ingestEntry(cell, rows[rIdx], cols[cIdx]));
        }
      });
    } else {
      rawGrid.forEach((cell) => ingestEntry(cell));
    }
  } else if (rawGrid && typeof rawGrid === 'object') {
    const candidateArr = rawGrid.flat || rawGrid.balls || rawGrid.cells || rawGrid.grid;
    if (Array.isArray(candidateArr)) {
      if (Array.isArray(candidateArr[0])) {
        candidateArr.forEach((rowArr, rIdx) => {
          rowArr.forEach((cell, cIdx) => ingestEntry(cell, rows[rIdx], cols[cIdx]));
        });
      } else {
        candidateArr.forEach((cell) => ingestEntry(cell));
      }
    } else {
      Object.entries(rawGrid).forEach(([k, val]) => {
        if (val && typeof val === 'object') ingestEntry({ pin: k, ...val });
      });
    }
  }

  // Ensure every cell in 19x19 CPG236 matrix is populated deterministically
  rows.forEach((r, rIdx) => {
    cols.forEach((c, cIdx) => {
      const pin = `${r}${c}`;
      if (!ballMap.has(pin)) {
        const b3 = lookupBasys3Pin(pin);
        let fallbackType = 'nc';
        if (b3) {
          fallbackType = 'user-io';
        } else if ((rIdx === 0 || rIdx === 18) && (cIdx === 0 || cIdx === 18)) {
          fallbackType = 'gnd';
        } else if (rIdx >= 6 && rIdx <= 12 && cIdx >= 6 && cIdx <= 12) {
          fallbackType = (rIdx + cIdx) % 2 === 0 ? 'gnd' : 'vcc';
        } else if ((rIdx + cIdx) % 9 === 0) {
          fallbackType = 'gnd';
        } else if ((rIdx * 3 + cIdx) % 11 === 0) {
          fallbackType = 'vcc';
        } else if (rIdx >= 3 && rIdx <= 5 && cIdx >= 14 && cIdx <= 16) {
          fallbackType = 'config';
        }
        ballMap.set(pin, {
          pin,
          row: r,
          col: c,
          type: fallbackType,
          label: b3 ? b3.canonicalPort : fallbackType.toUpperCase(),
          bank: b3?.bank ?? null,
          basys3: b3,
        });
      }
    });
  });

  return { rows, cols, ballMap };
}

function expandTopPortsToScalarBits(topPorts = [], parsedXdcPorts = {}) {
  const scalars = [];
  const seen = new Set();

  const pushScalar = (bitName, dir = 'input', busName = bitName, bitIndex = null) => {
    const clean = String(bitName || '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    const normDir = String(dir || 'input').toLowerCase();
    const direction = normDir.startsWith('out')
      ? 'OUT'
      : normDir.startsWith('inout') || normDir === 'bi'
        ? 'INOUT'
        : 'IN';
    scalars.push({
      portBit: clean,
      direction,
      rawDir: direction === 'OUT' ? 'output' : direction === 'INOUT' ? 'inout' : 'input',
      busName,
      bitIndex,
    });
  };

  if (Array.isArray(topPorts)) {
    for (const p of topPorts) {
      if (typeof p === 'string') {
        pushScalar(p, 'input');
        continue;
      }
      if (!p || typeof p !== 'object') continue;
      const name = String(p.name || p.port || p.id || '').trim();
      if (!name) continue;
      const dir = p.dir || p.direction || 'input';
      if (name.includes('[')) {
        pushScalar(name, dir, name.replace(/\[.*\]$/, ''));
        continue;
      }
      const width = Number(p.width ?? (Array.isArray(p.bits) ? p.bits.length : 1)) || 1;
      const hasExplicitRange = p.msb != null && p.lsb != null && (Number(p.msb) !== 0 || Number(p.lsb) !== 0 || width > 1);
      if (width > 1 || hasExplicitRange) {
        const msb = p.msb != null ? Number(p.msb) : width - 1;
        const lsb = p.lsb != null ? Number(p.lsb) : 0;
        const low = Math.min(msb, lsb);
        const high = Math.max(msb, lsb);
        for (let idx = low; idx <= high; idx++) {
          pushScalar(`${name}[${idx}]`, dir, name, idx);
        }
      } else {
        pushScalar(name, dir, name, null);
      }
    }
  } else if (topPorts && typeof topPorts === 'object') {
    for (const [name, info] of Object.entries(topPorts)) {
      const dir = info?.direction || info?.dir || 'input';
      const bits = Array.isArray(info?.bits) ? info.bits : [];
      if (bits.length > 1 && !name.includes('[')) {
        for (let i = 0; i < bits.length; i++) {
          pushScalar(`${name}[${i}]`, dir, name, i);
        }
      } else {
        pushScalar(name, dir, name, null);
      }
    }
  }

  // Also include any ports present in basys3.xdc if topPorts wasn't synthesized yet
  if (scalars.length === 0 && parsedXdcPorts && typeof parsedXdcPorts === 'object') {
    for (const portKey of Object.keys(parsedXdcPorts)) {
      const b3 = lookupBasys3Pin(parsedXdcPorts[portKey]?.pin);
      const guessedDir = b3 && ['LED', 'SEG', 'AN', 'VGA'].includes(b3.group)
        ? 'output'
        : portKey === 'RsTx' || portKey.startsWith('led') || portKey.startsWith('seg') || portKey.startsWith('an')
          ? 'output'
          : 'input';
      pushScalar(portKey, guessedDir, portKey.replace(/\[.*\]$/, ''));
    }
  }

  return scalars;
}

const PERIPHERAL_FILTERS = [
  { id: 'ALL', label: 'All', match: () => true },
  { id: 'CLK', label: 'Clock', match: (g) => g === 'CLK' },
  { id: 'SW', label: 'Switches', match: (g) => g === 'SW' },
  { id: 'LED', label: 'LEDs', match: (g) => g === 'LED' },
  { id: 'SEG7', label: '7-Segment', match: (g) => g === 'SEG' || g === 'AN' },
  { id: 'BTN', label: 'Buttons', match: (g) => g === 'BTN' },
  { id: 'VGA', label: 'VGA', match: (g) => g === 'VGA' },
  { id: 'UART', label: 'UART', match: (g) => g === 'UART' },
  { id: 'PMOD', label: 'PMOD JA/JB/JC/JXADC', match: (g) => ['JA', 'JB', 'JC', 'JXADC'].includes(g) },
];

let stylesInjected = false;
function ensurePinTclStyles() {
  if (stylesInjected || typeof document === 'undefined') return;
  if (document.getElementById('vivado-pin-tcl-styles')) {
    stylesInjected = true;
    return;
  }
  const style = document.createElement('style');
  style.id = 'vivado-pin-tcl-styles';
  style.textContent = `
    :root {
      --vpp-bg-panel: var(--viv-bg-panel, #ffffff);
      --vpp-bg-canvas: var(--viv-bg-panel-alt, #f6f8fb);
      --vpp-bg-header: var(--viv-bg-panel-header, #e5e7eb);
      --vpp-bg-elevated: var(--viv-bg-panel-subbar, #f3f4f6);
      --vpp-bg-hover: var(--viv-bg-row-hover, #eef5ff);
      --vpp-bg-selected: var(--viv-bg-row-selected, #dbeafe);
      --vpp-bg-input: var(--viv-bg-input, #ffffff);
      --vpp-bg-code: #f8fafc;
      --vpp-border: var(--viv-border, #cfd4dc);
      --vpp-border-subtle: var(--viv-border-subtle, #e4e7ec);
      --vpp-text: var(--viv-text-primary, #181c23);
      --vpp-text-sec: var(--viv-text-secondary, #475467);
      --vpp-text-muted: var(--viv-text-muted, #5c667a);
      --vpp-link: var(--viv-link, #175cd3);
      --vpp-ok: #15803d;
      --vpp-ok-bg: #dcfce7;
      --vpp-ok-border: #86efac;
      --vpp-warn: #b45309;
      --vpp-warn-bg: #fef3c7;
      --vpp-err: #b91c1c;
      --vpp-err-bg: #fee2e2;
      --vpp-err-border: #fca5a5;
      --vpp-info: #1d4ed8;
      --vpp-info-bg: #dbeafe;
      --vpp-info-border: #93c5fd;
      --vpp-banner-bg: #e8f1fc;
      --vpp-banner-fg: #123c73;
      --vpp-banner-border: #b8d2f4;
      --vpp-tcl-bg: #ffffff;
      --vpp-tcl-bar: #f3f4f6;
      --vpp-tcl-border: #cfd4dc;
      --vpp-tcl-text: #181c23;
      --vpp-tcl-cmd: #175cd3;
      --vpp-tcl-info: #334155;
      --vpp-tcl-ok: #15803d;
      --vpp-tcl-warn: #b45309;
      --vpp-tcl-err: #b91c1c;
    }
    :root[data-theme="dark"],
    body[data-theme="dark"],
    #vivado-app[data-theme="dark"],
    body.dark-theme {
      --vpp-bg-panel: var(--viv-bg-panel, #1b2027);
      --vpp-bg-canvas: #13171f;
      --vpp-bg-header: var(--viv-bg-panel-header, #252d38);
      --vpp-bg-elevated: var(--viv-bg-panel-subbar, #202631);
      --vpp-bg-hover: var(--viv-bg-row-hover, #243347);
      --vpp-bg-selected: var(--viv-bg-row-selected, #1e3a5f);
      --vpp-bg-input: #14181e;
      --vpp-bg-code: #0f141c;
      --vpp-border: var(--viv-border, #343d4b);
      --vpp-border-subtle: var(--viv-border-subtle, #283140);
      --vpp-text: #eef3f9;
      --vpp-text-sec: #c3cfde;
      --vpp-text-muted: #95a4b8;
      --vpp-link: #7dd3fc;
      --vpp-ok: #4ade80;
      --vpp-ok-bg: rgba(34, 197, 94, 0.18);
      --vpp-ok-border: rgba(74, 222, 128, 0.45);
      --vpp-warn: #fbbf24;
      --vpp-warn-bg: rgba(245, 158, 11, 0.18);
      --vpp-err: #f87171;
      --vpp-err-bg: rgba(239, 68, 68, 0.2);
      --vpp-err-border: rgba(248, 113, 113, 0.48);
      --vpp-info: #60a5fa;
      --vpp-info-bg: rgba(59, 130, 246, 0.2);
      --vpp-info-border: rgba(96, 165, 250, 0.45);
      --vpp-banner-bg: rgba(37, 99, 235, 0.18);
      --vpp-banner-fg: #bfdbfe;
      --vpp-banner-border: rgba(96, 165, 250, 0.35);
      --vpp-tcl-bg: #0e131b;
      --vpp-tcl-bar: #161d29;
      --vpp-tcl-border: #2c374b;
      --vpp-tcl-text: #eef3f9;
      --vpp-tcl-cmd: #38bdf8;
      --vpp-tcl-info: #d5e0ee;
      --vpp-tcl-ok: #4ade80;
      --vpp-tcl-warn: #fbbf24;
      --vpp-tcl-err: #f87171;
    }

    .vpp-root {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 480px;
      background: var(--vpp-bg-panel);
      color: var(--vpp-text);
      font-family: var(--viv-font-sans, 'Segoe UI', system-ui, -apple-system, sans-serif);
      font-size: 12px;
      overflow: hidden;
    }
    .vpp-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      background: var(--vpp-bg-header);
      border-bottom: 1px solid var(--vpp-border);
    }
    .vpp-toolbar-left, .vpp-toolbar-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .vpp-title-badge {
      font-weight: 700;
      color: var(--vpp-text);
      padding-right: 6px;
      border-right: 1px solid var(--vpp-border);
      margin-right: 4px;
    }
    .vpp-part-pill {
      background: var(--vpp-info-bg);
      color: var(--vpp-info);
      border: 1px solid var(--vpp-info-border);
      border-radius: 4px;
      padding: 2px 7px;
      font-family: var(--viv-font-mono, 'Cascadia Code', Consolas, monospace);
      font-size: 11px;
      font-weight: 600;
    }
    .vpp-status-pill {
      border-radius: 4px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid transparent;
    }
    .vpp-status-pill.ok {
      background: var(--vpp-ok-bg);
      color: var(--vpp-ok);
      border-color: var(--vpp-ok-border);
    }
    .vpp-status-pill.err {
      background: var(--vpp-err-bg);
      color: var(--vpp-err);
      border-color: var(--vpp-err-border);
    }
    .vpp-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 10px;
      border-radius: 4px;
      border: 1px solid var(--vpp-border);
      background: var(--vpp-bg-panel);
      color: var(--vpp-text);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.12s, border-color 0.12s;
    }
    .vpp-btn:hover {
      background: var(--vpp-bg-hover);
      border-color: var(--vpp-info);
    }
    .vpp-btn.primary {
      background: linear-gradient(180deg, #2563eb, #1d4ed8);
      border-color: #2563eb;
      color: #ffffff;
    }
    .vpp-btn.primary:hover {
      background: linear-gradient(180deg, #3b82f6, #2563eb);
      color: #ffffff;
    }
    .vpp-btn.accent {
      background: var(--vpp-ok-bg);
      border-color: var(--vpp-ok-border);
      color: var(--vpp-ok);
    }
    .vpp-btn.accent:hover {
      filter: brightness(0.95);
    }
    .vpp-banner {
      padding: 5px 12px;
      font-size: 11.5px;
      background: var(--vpp-banner-bg);
      border-bottom: 1px solid var(--vpp-banner-border);
      color: var(--vpp-banner-fg);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .vpp-split {
      display: grid;
      grid-template-columns: minmax(430px, 47%) 1fr;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    @media (max-width: 1100px) {
      .vpp-split {
        grid-template-columns: 1fr;
        grid-template-rows: auto 1fr;
        overflow-y: auto;
      }
    }
    .vpp-pkg-pane {
      display: flex;
      flex-direction: column;
      border-right: 1px solid var(--vpp-border);
      padding: 10px;
      gap: 8px;
      overflow: auto;
      background: var(--vpp-bg-canvas);
    }
    .vpp-filter-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .vpp-chip {
      padding: 3px 8px;
      font-size: 11px;
      border-radius: 12px;
      border: 1px solid var(--vpp-border);
      background: var(--vpp-bg-panel);
      color: var(--vpp-text-sec);
      cursor: pointer;
      user-select: none;
      font-weight: 600;
    }
    .vpp-chip:hover {
      color: var(--vpp-text);
      border-color: var(--vpp-info);
    }
    .vpp-chip.active {
      background: #2563eb;
      border-color: #2563eb;
      color: #ffffff;
      font-weight: 600;
    }
    .vpp-bga-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 8px;
      background: #0b0e14;
      border: 1px solid var(--vpp-border);
      border-radius: 6px;
      position: relative;
    }
    .vpp-bga-grid {
      display: grid;
      grid-template-columns: 18px repeat(19, 19px) 18px;
      gap: 2px;
      align-items: center;
      justify-items: center;
      user-select: none;
    }
    .vpp-bga-axis {
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 9.5px;
      color: #94a3b8;
      font-weight: 700;
    }
    .vpp-ball {
      width: 17px;
      height: 17px;
      border-radius: 50%;
      border: 1.5px solid rgba(255, 255, 255, 0.14);
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 7.5px;
      font-weight: 700;
      cursor: pointer;
      transition: transform 0.08s ease, opacity 0.12s ease, box-shadow 0.12s ease;
      padding: 0;
      color: #f8fafc;
    }
    .vpp-ball:hover {
      transform: scale(1.32);
      z-index: 4;
      box-shadow: 0 0 8px rgba(56, 189, 248, 0.85);
    }
    .vpp-ball.selected {
      outline: 2px solid #facc15;
      outline-offset: 1px;
      transform: scale(1.26);
      z-index: 3;
    }
    .vpp-ball.dimmed {
      opacity: 0.18;
    }
    .vpp-ball.assigned {
      background: radial-gradient(circle at 32% 32%, #34d399, #059669);
      border-color: #6ee7b7;
      box-shadow: 0 0 5px rgba(16, 185, 129, 0.65);
      color: #022c22;
    }
    .vpp-ball.conflict {
      background: radial-gradient(circle at 32% 32%, #fb7185, #e11d48);
      border-color: #fda4af;
      box-shadow: 0 0 6px rgba(244, 63, 94, 0.8);
      color: #fff;
    }
    .vpp-ball.avail-b3 {
      background: radial-gradient(circle at 32% 32%, #2dd4bf, #0f766e);
      border-color: #5eead4;
      color: #042f2e;
    }
    .vpp-ball.user-io {
      background: #334155;
      border-color: #64748b;
    }
    .vpp-ball.vcc {
      background: radial-gradient(circle at 35% 35%, #ef4444, #991b1b);
      border-color: #f87171;
    }
    .vpp-ball.gnd {
      background: #1f2937;
      border-color: #4b5563;
      color: #cbd5e1;
    }
    .vpp-ball.config {
      background: radial-gradient(circle at 35% 35%, #f59e0b, #b45309);
      border-color: #fcd34d;
      color: #1c1917;
    }
    .vpp-ball.nc {
      background: #111827;
      border-color: #334155;
      color: #64748b;
    }
    .vpp-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 10.5px;
      color: var(--vpp-text-sec);
      padding: 2px 4px;
    }
    .vpp-legend-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .vpp-legend-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      display: inline-block;
    }
    .vpp-inspector {
      background: var(--vpp-bg-panel);
      border: 1px solid var(--vpp-border);
      border-radius: 6px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      color: var(--vpp-text);
    }
    .vpp-inspector-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      color: var(--vpp-text);
    }
    .vpp-inspector-desc {
      font-size: 11px;
      color: var(--vpp-text-sec);
      line-height: 1.4;
    }
    .vpp-inspector-assign {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .vpp-table-pane {
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
      background: var(--vpp-bg-panel);
    }
    .vpp-table-tools {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 10px;
      border-bottom: 1px solid var(--vpp-border);
      background: var(--vpp-bg-elevated);
      color: var(--vpp-text);
    }
    .vpp-input, .vpp-select {
      background-color: var(--vpp-bg-input);
      color: var(--vpp-text);
      border: 1px solid var(--vpp-border);
      border-radius: 4px;
      padding: 3px 7px;
      font-size: 11.5px;
      font-family: inherit;
      color-scheme: light;
    }
    .vpp-select option,
    .vpp-select optgroup {
      background-color: var(--vpp-bg-input);
      color: var(--vpp-text);
    }
    .vpp-input::placeholder {
      color: var(--vpp-text-muted);
    }
    :root[data-theme="dark"] .vpp-input,
    :root[data-theme="dark"] .vpp-select,
    :root[data-theme="dark"] .vpp-select option,
    :root[data-theme="dark"] .vpp-select optgroup,
    body[data-theme="dark"] .vpp-input,
    body[data-theme="dark"] .vpp-select,
    body[data-theme="dark"] .vpp-select option,
    #vivado-app[data-theme="dark"] .vpp-input,
    #vivado-app[data-theme="dark"] .vpp-select,
    #vivado-app[data-theme="dark"] .vpp-select option {
      background-color: #14181e;
      color: #eef3f9;
      border-color: #455163;
      color-scheme: dark;
    }
    .vpp-input:focus, .vpp-select:focus {
      outline: none;
      border-color: #3b82f6;
    }
    .vpp-table-scroll {
      flex: 1;
      overflow: auto;
    }
    .vpp-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.5px;
      color: var(--vpp-text);
    }
    .vpp-table th {
      position: sticky;
      top: 0;
      z-index: 2;
      background: var(--vpp-bg-header);
      color: var(--vpp-text);
      text-align: left;
      padding: 6px 8px;
      border-bottom: 1px solid var(--vpp-border);
      font-weight: 700;
      white-space: nowrap;
    }
    .vpp-table td {
      padding: 4px 8px;
      border-bottom: 1px solid var(--vpp-border-subtle);
      vertical-align: middle;
      color: var(--vpp-text);
    }
    .vpp-table tr:hover {
      background: var(--vpp-bg-hover);
    }
    .vpp-table tr.selected-row {
      background: var(--vpp-bg-selected);
    }
    .vpp-port-name {
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-weight: 600;
      color: var(--vpp-text);
      cursor: pointer;
    }
    .vpp-dir-badge {
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 3px;
      font-weight: 700;
    }
    .vpp-dir-IN { background: var(--vpp-info-bg); color: var(--vpp-info); }
    .vpp-dir-OUT { background: rgba(168, 85, 247, 0.16); color: #9333ea; }
    :root[data-theme="dark"] .vpp-dir-OUT,
    body[data-theme="dark"] .vpp-dir-OUT,
    #vivado-app[data-theme="dark"] .vpp-dir-OUT { color: #d8b4fe; }
    .vpp-dir-INOUT { background: var(--vpp-warn-bg); color: var(--vpp-warn); }
    .vpp-drc-ok {
      color: var(--vpp-ok);
      font-weight: 700;
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 11px;
    }
    .vpp-drc-err {
      background: var(--vpp-err-bg);
      color: var(--vpp-err);
      border: 1px solid var(--vpp-err-border);
      padding: 1px 6px;
      border-radius: 3px;
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 10.5px;
      font-weight: 700;
      display: inline-block;
    }
    .vpp-actlow-yes {
      background: var(--vpp-warn-bg);
      color: var(--vpp-warn);
      padding: 1px 6px;
      border-radius: 3px;
      font-size: 10.5px;
      font-weight: 600;
    }
    .vpp-actlow-no {
      color: var(--vpp-text-muted);
      font-size: 10.5px;
    }

    /* Tcl Console — High Contrast in BOTH Light & Dark Modes */
    .vtcl-root {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 160px;
      background: var(--vpp-tcl-bg);
      color: var(--vpp-tcl-text);
      font-family: var(--viv-font-mono, 'Cascadia Code', Consolas, 'Courier New', monospace);
      font-size: 12px;
    }
    .vtcl-quickbar {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
      padding: 4px 8px;
      background: var(--vpp-tcl-bar);
      border-bottom: 1px solid var(--vpp-tcl-border);
    }
    .vtcl-qbtn {
      background: var(--vpp-bg-panel);
      color: var(--vpp-link);
      border: 1px solid var(--vpp-border);
      border-radius: 3px;
      padding: 2px 7px;
      font-family: inherit;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .vtcl-qbtn:hover {
      background: var(--vpp-bg-hover);
      color: var(--vpp-text);
      border-color: var(--vpp-info);
    }
    .vtcl-qbtn-accent {
      background: var(--vpp-ok-bg);
      color: var(--vpp-ok);
      border-color: var(--vpp-ok-border);
    }
    .vtcl-qbtn-accent:hover {
      background: var(--vpp-ok-bg);
      color: var(--vpp-ok);
      border-color: var(--vpp-ok);
      filter: brightness(0.95);
    }
    .vtcl-log {
      flex: 1;
      overflow-y: auto;
      padding: 8px 10px;
      white-space: pre-wrap;
      word-break: break-word;
      line-height: 1.45;
      user-select: text;
      color: var(--vpp-tcl-text);
    }
    .vtcl-line { margin: 1px 0; }
    .vtcl-line.cmd { color: var(--vpp-tcl-cmd); font-weight: 700; }
    .vtcl-line.info { color: var(--vpp-tcl-info); }
    .vtcl-line.success { color: var(--vpp-tcl-ok); font-weight: 600; }
    .vtcl-line.warn { color: var(--vpp-tcl-warn); }
    .vtcl-line.error { color: var(--vpp-tcl-err); font-weight: 600; }
    .vtcl-line.table { color: var(--vpp-tcl-text); }
    .vtcl-prompt-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      background: var(--vpp-tcl-bar);
      border-top: 1px solid var(--vpp-tcl-border);
      position: relative;
    }
    .vtcl-prompt-label {
      color: var(--vpp-tcl-cmd);
      font-weight: 700;
      user-select: none;
      white-space: nowrap;
    }
    .vtcl-input {
      flex: 1;
      background: transparent;
      border: none;
      color: var(--vpp-tcl-text);
      font-family: inherit;
      font-size: 12px;
      outline: none;
    }
    .vtcl-input::placeholder {
      color: var(--vpp-text-muted);
    }
    .vtcl-hint {
      color: var(--vpp-text-muted);
      font-size: 11px;
      white-space: nowrap;
      max-width: 340px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Reports Panel */
    .vrpt-root {
      display: flex;
      height: 100%;
      min-height: 220px;
      background: var(--vpp-bg-panel);
      color: var(--vpp-text);
      font-family: var(--viv-font-sans, 'Segoe UI', system-ui, sans-serif);
      font-size: 12px;
      overflow: hidden;
    }
    .vrpt-nav {
      width: 225px;
      flex-shrink: 0;
      border-right: 1px solid var(--vpp-border);
      background: var(--vpp-bg-elevated);
      padding: 8px 6px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      overflow-y: auto;
    }
    .vrpt-tab {
      text-align: left;
      padding: 7px 10px;
      border-radius: 4px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--vpp-text-sec);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .vrpt-tab:hover {
      background: var(--vpp-bg-hover);
      color: var(--vpp-text);
    }
    .vrpt-tab.active {
      background: var(--vpp-bg-selected);
      border-color: var(--vpp-info);
      color: var(--vpp-text);
    }
    .vrpt-body {
      flex: 1;
      overflow: auto;
      padding: 12px 16px;
      user-select: text;
    }
    .vrpt-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }
    .vrpt-card {
      background: var(--vpp-bg-elevated);
      border: 1px solid var(--vpp-border);
      border-radius: 6px;
      padding: 9px 11px;
      color: var(--vpp-text);
    }
    .vrpt-card-label {
      font-size: 10.5px;
      color: var(--vpp-text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      font-weight: 600;
    }
    .vrpt-card-val {
      font-size: 17px;
      font-weight: 700;
      margin-top: 3px;
      font-family: var(--viv-font-mono, Consolas, monospace);
      color: var(--vpp-text);
    }
    .vrpt-bar-track {
      width: 110px;
      height: 8px;
      background: var(--vpp-bg-canvas);
      border-radius: 4px;
      overflow: hidden;
      border: 1px solid var(--vpp-border);
      display: inline-block;
      vertical-align: middle;
      margin-right: 6px;
    }
    .vrpt-bar-fill {
      height: 100%;
      background: linear-gradient(90deg, #3b82f6, #10b981);
    }

    /* Modals (Language Templates & IP Catalog) — Full Light & Dark Contrast */
    .vmod-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.58);
      backdrop-filter: blur(2px);
      z-index: 9000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .vmod-dialog {
      width: min(1060px, 96vw);
      height: min(720px, 90vh);
      background: var(--vpp-bg-panel);
      color: var(--vpp-text);
      border: 1px solid var(--vpp-border);
      border-radius: 6px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      font-family: var(--viv-font-sans, 'Segoe UI', system-ui, sans-serif);
      font-size: 12.5px;
    }
    .vmod-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 16px;
      background: var(--vpp-bg-header);
      border-bottom: 1px solid var(--vpp-border);
    }
    .vmod-title {
      font-size: 14px;
      font-weight: 700;
      color: var(--vpp-text);
    }
    .vmod-close {
      background: transparent;
      border: 1px solid transparent;
      color: var(--vpp-text-sec);
      font-size: 16px;
      cursor: pointer;
      border-radius: 4px;
      padding: 2px 8px;
    }
    .vmod-close:hover {
      background: var(--vpp-err-bg);
      color: var(--vpp-err);
    }
    .vmod-content {
      display: grid;
      grid-template-columns: 280px 1fr;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    .vmod-sidebar {
      border-right: 1px solid var(--vpp-border);
      background: var(--vpp-bg-canvas);
      display: flex;
      flex-direction: column;
      overflow-y: auto;
      padding: 8px;
      gap: 4px;
    }
    .vmod-cat-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--vpp-text-muted);
      padding: 8px 6px 3px;
    }
    .vmod-item {
      text-align: left;
      padding: 7px 9px;
      border-radius: 4px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--vpp-text);
      cursor: pointer;
      font-size: 12px;
    }
    .vmod-item:hover {
      background: var(--vpp-bg-hover);
    }
    .vmod-item.active {
      background: var(--vpp-bg-selected);
      border-color: var(--vpp-info);
      color: var(--vpp-text);
      font-weight: 700;
    }
    .vmod-main {
      display: flex;
      flex-direction: column;
      padding: 14px 16px;
      gap: 10px;
      overflow-y: auto;
      min-height: 0;
      background: var(--vpp-bg-panel);
      color: var(--vpp-text);
    }
    .vmod-code {
      flex: 1;
      min-height: 220px;
      background: var(--vpp-bg-code);
      border: 1px solid var(--vpp-border);
      border-radius: 5px;
      padding: 10px 12px;
      overflow: auto;
      font-family: var(--viv-font-mono, 'Cascadia Code', Consolas, monospace);
      font-size: 11.5px;
      line-height: 1.48;
      color: var(--vpp-text);
      margin: 0;
      white-space: pre;
      user-select: text;
    }
    .vmod-code code {
      background: transparent;
      color: inherit;
    }
    .vmod-form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 10px;
      background: var(--vpp-bg-elevated);
      border: 1px solid var(--vpp-border);
      border-radius: 5px;
      padding: 10px 12px;
    }
    .vmod-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .vmod-field label {
      font-size: 11px;
      color: var(--vpp-text-sec);
      font-weight: 600;
    }
    .vmod-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 16px;
      background: var(--vpp-bg-elevated);
      border-top: 1px solid var(--vpp-border);
    }
  `;
  document.head.appendChild(style);
  stylesInjected = true;
}

function buildCleanXdcFallback(portAssignments, clockSpecs = []) {
  try {
    if (typeof generateXdc === 'function') {
      const out = generateXdc(portAssignments, clockSpecs);
      if (typeof out === 'string' && out.trim().length > 0) {
        return out;
      }
    }
  } catch {
    // Fall back to deterministic XDC serializer below
  }

  const lines = [
    '## ============================================================================',
    `## Digilent Basys 3 (${BASYS3_PART?.part || 'xc7a35tcpg236-1'}) Master Constraints (.xdc)`,
    '## Generated by WEBverilog.FPGA Vivado I/O Pin Planner',
    '## ============================================================================',
    'set_property CFGBVS VCCO [current_design]',
    'set_property CONFIG_VOLTAGE 3.3 [current_design]',
    '',
  ];

  for (const clk of clockSpecs) {
    if (!clk?.port) continue;
    const period = Number(clk.periodNs || 10).toFixed(2);
    const half = (Number(clk.periodNs || 10) / 2).toFixed(2);
    lines.push(
      `set_property -dict { PACKAGE_PIN ${portAssignments[clk.port]?.pin || 'W5'}   IOSTANDARD ${portAssignments[clk.port]?.iostandard || 'LVCMOS33'} } [get_ports {${clk.port}}];`
    );
    lines.push(
      `create_clock -add -name ${clk.name || 'sys_clk_pin'} -period ${period} -waveform {0 ${half}} [get_ports {${clk.port}}];`
    );
    lines.push('');
  }

  const clockPorts = new Set(clockSpecs.map((c) => c.port));
  for (const [portBit, spec] of Object.entries(portAssignments)) {
    if (clockPorts.has(portBit)) continue;
    if (!spec?.pin && !spec?.iostandard) continue;
    const dictParts = [];
    if (spec.pin) dictParts.push(`PACKAGE_PIN ${spec.pin}`);
    if (spec.iostandard) dictParts.push(`IOSTANDARD ${spec.iostandard}`);
    if (spec.pullup) dictParts.push('PULLUP TRUE');
    if (dictParts.length > 0) {
      lines.push(`set_property -dict { ${dictParts.join('   ')} } [get_ports {${portBit}}];`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/* ============================================================================
 * 1. VivadoPinPlanner — Artix-7 xc7a35tcpg236-1 BGA Package + I/O Ports Table
 * ============================================================================ */

export class VivadoPinPlanner {
  constructor(containerEl, { onUpdateXdc, onSelectObject } = {}) {
    this.containerEl = containerEl;
    this.onUpdateXdc = typeof onUpdateXdc === 'function' ? onUpdateXdc : null;
    this.onSelectObject = typeof onSelectObject === 'function' ? onSelectObject : null;

    this.cpg236 = buildNormalizedCpg236Map();
    this.rawTopPorts = [];
    this.scalarPorts = [];
    this.xdcText = '';
    this.assignments = {}; // Record<portBit, { pin: string, iostandard: string, pullup?: boolean }>
    this.clockSpecs = [];
    this.drcList = [];
    this.synthStats = {};

    this.activeFilter = 'ALL';
    this.searchQuery = '';
    this.selectedPort = null;
    this.selectedPin = 'W5';
    this.statusMessage = 'Ready — Select a design port or click any cpg236 BGA ball to inspect & assign.';

    if (this.containerEl && typeof document !== 'undefined') {
      ensurePinTclStyles();
      this.render();
    }
  }

  setDesignContext({ topPorts = [], xdcText = '', drcList = null, synthStats = {} } = {}) {
    this.rawTopPorts = Array.isArray(topPorts) ? topPorts : [];
    this.xdcText = String(xdcText ?? '');
    this.synthStats = synthStats || {};

    let parsed = { ports: {}, clocks: [], syntaxWarnings: [] };
    try {
      parsed = parseXdc(this.xdcText) || parsed;
    } catch {
      parsed = { ports: {}, clocks: [], syntaxWarnings: [] };
    }

    this.scalarPorts = expandTopPortsToScalarBits(this.rawTopPorts, parsed.ports);
    this.clockSpecs = Array.isArray(parsed.clocks) ? [...parsed.clocks] : [];

    const nextAssignments = {};
    for (const sp of this.scalarPorts) {
      const existing = parsed.ports?.[sp.portBit];
      nextAssignments[sp.portBit] = {
        pin: existing?.pin ? String(existing.pin).trim().toUpperCase() : '',
        iostandard: existing?.iostandard ? String(existing.iostandard).trim().toUpperCase() : 'LVCMOS33',
        pullup: Boolean(existing?.pullup),
      };
    }
    // Keep any extra constrained ports from XDC even if not in current topPorts
    for (const [portKey, entry] of Object.entries(parsed.ports || {})) {
      if (!nextAssignments[portKey]) {
        nextAssignments[portKey] = {
          pin: entry?.pin ? String(entry.pin).trim().toUpperCase() : '',
          iostandard: entry?.iostandard ? String(entry.iostandard).trim().toUpperCase() : 'LVCMOS33',
          pullup: Boolean(entry?.pullup),
        };
      }
    }
    this.assignments = nextAssignments;

    if (this.selectedPort && !this.assignments[this.selectedPort]) {
      this.selectedPort = this.scalarPorts[0]?.portBit || null;
    } else if (!this.selectedPort && this.scalarPorts.length > 0) {
      this.selectedPort = this.scalarPorts[0].portBit;
    }

    if (Array.isArray(drcList)) {
      this.drcList = drcList;
    } else {
      this._recomputeDrc(false);
    }

    this.render();
  }

  getAssignments() {
    return { ...this.assignments };
  }

  _buildParsedSnapshot() {
    const ports = {};
    let line = 1;
    for (const [portBit, spec] of Object.entries(this.assignments)) {
      if (spec?.pin || spec?.iostandard) {
        ports[portBit] = {
          pin: spec.pin || undefined,
          iostandard: spec.iostandard || undefined,
          pullup: Boolean(spec.pullup),
          line: line++,
        };
      }
    }
    const clocks = [...this.clockSpecs];
    if (clocks.length === 0) {
      const clkPort = this.scalarPorts.find(
        (p) => p.direction === 'IN' && (/^(clk|clock|sys_clk|clk_100mhz|clk_in1)$/i.test(p.portBit) || this.assignments[p.portBit]?.pin === 'W5')
      );
      if (clkPort && this.assignments[clkPort.portBit]?.pin) {
        clocks.push({
          name: 'sys_clk_pin',
          port: clkPort.portBit,
          periodNs: 10.0,
          line: line++,
        });
      }
    }
    return { ports, clocks, syntaxWarnings: [] };
  }

  _recomputeDrc(updateBanner = true) {
    const snapshot = this._buildParsedSnapshot();
    const portsInput = this.rawTopPorts.length > 0
      ? this.rawTopPorts
      : this.scalarPorts.map((s) => ({ name: s.portBit, dir: s.rawDir, width: 1 }));
    try {
      this.drcList = runVivadoDrc(portsInput, snapshot, this.synthStats) || [];
    } catch {
      this.drcList = [];
    }
    if (updateBanner) {
      const errs = this.drcList.filter((d) => d.severity === 'ERROR' || d.severity === 'CRITICAL WARNING');
      this.statusMessage = errs.length === 0
        ? `DRC Check Passed — 0 I/O Errors across ${this.scalarPorts.length} design port(s).`
        : `DRC Check Found ${errs.length} Error/Critical Warning violation(s) (${errs.map((e) => e.id).slice(0, 4).join(', ')}).`;
    }
    return this.drcList;
  }

  _evaluatePortRowDrc(portBit, pinUsageCounts) {
    const spec = this.assignments[portBit] || { pin: '', iostandard: '' };
    const codes = [];
    if (!spec.pin) {
      codes.push('UCIO-1');
    } else {
      const ball = this.cpg236.ballMap.get(spec.pin);
      if (!ball || ball.type !== 'user-io') {
        codes.push('B3IO-1');
      } else if ((pinUsageCounts.get(spec.pin) || 0) > 1) {
        codes.push('B3IO-1');
      }
    }
    if (!spec.iostandard || spec.iostandard === 'DEFAULT' || spec.iostandard === 'UNSPECIFIED') {
      codes.push('NSTD-1');
    }
    return codes;
  }

  autoAssignPins() {
    const portsInput = this.rawTopPorts.length > 0
      ? this.rawTopPorts
      : this.scalarPorts.map((s) => ({ name: s.portBit, dir: s.rawDir, width: 1 }));

    let matched = {};
    try {
      matched = autoAssignBasys3Pins(portsInput) || {};
    } catch {
      matched = {};
    }

    if (Object.keys(matched).length === 0 && this.scalarPorts.length > 0) {
      try {
        matched = autoAssignBasys3Pins(
          this.scalarPorts.map((s) => ({ name: s.portBit, dir: s.rawDir, width: 1 }))
        ) || {};
      } catch {
        matched = {};
      }
    }

    let count = 0;
    for (const [portKey, val] of Object.entries(matched)) {
      const pin = typeof val === 'string' ? val : val?.pin;
      if (!pin) continue;
      const std = (typeof val === 'object' && val?.iostandard) ? val.iostandard : 'LVCMOS33';
      this.assignments[portKey] = {
        pin: String(pin).trim().toUpperCase(),
        iostandard: String(std).trim().toUpperCase(),
        pullup: Boolean(this.assignments[portKey]?.pullup),
      };
      count++;
    }

    const newXdc = this.syncXdc(false);
    this._recomputeDrc(false);
    this.statusMessage = `Auto-Assigned ${count} / ${this.scalarPorts.length} port(s) to Digilent Basys 3 pins and updated basys3.xdc.`;
    this.render();
    return newXdc;
  }

  syncXdc(reRender = true) {
    const snapshot = this._buildParsedSnapshot();
    const cleanAssignments = {};
    for (const [portBit, spec] of Object.entries(this.assignments)) {
      if (spec?.pin) {
        const b3 = lookupBasys3Pin(spec.pin);
        cleanAssignments[portBit] = {
          pin: spec.pin,
          iostandard: spec.iostandard || 'LVCMOS33',
          pullup: Boolean(spec.pullup),
          role: b3?.role || b3?.canonicalPort || '',
        };
      }
    }
    const newXdcText = buildCleanXdcFallback(cleanAssignments, snapshot.clocks);
    this.xdcText = newXdcText;
    this._recomputeDrc(false);
    if (this.onUpdateXdc) {
      this.onUpdateXdc(newXdcText);
    }
    this.statusMessage = `Synced & wrote clean basys3.xdc (${Object.keys(cleanAssignments).length} constrained port(s)).`;
    if (reRender) this.render();
    return newXdcText;
  }

  runDrc() {
    const list = this._recomputeDrc(true);
    this.render();
    return list;
  }

  assignPinToPort(portBit, pinName) {
    if (!portBit) return;
    const cleanPin = String(pinName || '').trim().toUpperCase();
    const b3 = lookupBasys3Pin(cleanPin);
    const current = this.assignments[portBit] || { pin: '', iostandard: 'LVCMOS33', pullup: false };
    this.assignments[portBit] = {
      ...current,
      pin: cleanPin,
      iostandard: current.iostandard || b3?.iostandard || 'LVCMOS33',
    };
    if (cleanPin) this.selectedPin = cleanPin;
    this._recomputeDrc(false);
    this.statusMessage = cleanPin
      ? `Assigned package pin ${cleanPin}${b3 ? ` (${b3.canonicalPort})` : ''} to port ${portBit}. Click "Sync & Write basys3.xdc" to save.`
      : `Cleared package pin assignment on port ${portBit}.`;
    this.render();
  }

  render() {
    if (!this.containerEl || typeof document === 'undefined') return;
    ensurePinTclStyles();

    // Map package pin -> assigned design port(s)
    const pinToPorts = new Map();
    const pinUsageCounts = new Map();
    let assignedCount = 0;

    for (const sp of this.scalarPorts) {
      const spec = this.assignments[sp.portBit];
      if (spec?.pin) {
        assignedCount++;
        const list = pinToPorts.get(spec.pin) || [];
        list.push(sp.portBit);
        pinToPorts.set(spec.pin, list);
        pinUsageCounts.set(spec.pin, list.length);
      }
    }

    // Count DRC issues across table rows + runVivadoDrc
    let rowIssueCount = 0;
    for (const sp of this.scalarPorts) {
      if (this._evaluatePortRowDrc(sp.portBit, pinUsageCounts).length > 0) {
        rowIssueCount++;
      }
    }
    const totalDrcErrors = Math.max(
      rowIssueCount,
      this.drcList.filter((d) => d.severity === 'ERROR' || d.severity === 'CRITICAL WARNING').length
    );

    const activeFilterObj = PERIPHERAL_FILTERS.find((f) => f.id === this.activeFilter) || PERIPHERAL_FILTERS[0];
    const { rows, cols, ballMap } = this.cpg236;

    // Build 19x19 BGA Grid HTML
    const topAxisCells = [
      '<span class="vpp-bga-axis"></span>',
      ...cols.map((c) => `<span class="vpp-bga-axis">${c}</span>`),
      '<span class="vpp-bga-axis"></span>',
    ].join('');

    const bgaRowsHtml = rows
      .map((r) => {
        const ballsHtml = cols
          .map((c) => {
            const pin = `${r}${c}`;
            const ball = ballMap.get(pin);
            const b3 = ball?.basys3 || lookupBasys3Pin(pin);
            const assignedPorts = pinToPorts.get(pin) || [];
            const isSelected = this.selectedPin === pin;
            const matchesFilter = this.activeFilter === 'ALL' || (b3 && activeFilterObj.match(b3.group));

            let cls = 'vpp-ball ';
            if (assignedPorts.length > 1) cls += 'conflict';
            else if (assignedPorts.length === 1) cls += 'assigned';
            else if (b3) cls += 'avail-b3';
            else cls += ball?.type || 'nc';

            if (isSelected) cls += ' selected';
            if (!matchesFilter) cls += ' dimmed';

            const shortLabel = assignedPorts.length > 0
              ? '●'
              : b3
                ? b3.group.slice(0, 2)
                : ball?.type === 'vcc'
                  ? 'V'
                  : ball?.type === 'gnd'
                    ? 'G'
                    : ball?.type === 'config'
                      ? 'C'
                      : '';

            const tooltipParts = [
              `Pin ${pin} (${(ball?.type || 'nc').toUpperCase()})`,
              assignedPorts.length ? `Assigned Port: ${assignedPorts.join(', ')}` : 'Unassigned',
              b3 ? `Basys 3: ${b3.canonicalPort} — ${b3.desc}` : formatSchematicConnection(null, ball),
            ];

            return `<button type="button" class="${cls}" data-bga-pin="${pin}" title="${escapeHtml(tooltipParts.join(' | '))}">${escapeHtml(shortLabel)}</button>`;
          })
          .join('');

        return `<span class="vpp-bga-axis">${r}</span>${ballsHtml}<span class="vpp-bga-axis">${r}</span>`;
      })
      .join('');

    // Selected Ball Inspector
    const selBall = ballMap.get(this.selectedPin) || { pin: this.selectedPin, type: 'nc' };
    const selB3 = selBall.basys3 || lookupBasys3Pin(this.selectedPin);
    const selAssignedPorts = pinToPorts.get(this.selectedPin) || [];
    const selSchematic = formatSchematicConnection(selB3, selBall);
    const canAssignSelectedBall = selBall.type === 'user-io';

    // Build Basys 3 grouped dropdown options once
    const groupsOrder = ['CLK', 'SW', 'LED', 'SEG', 'AN', 'BTN', 'VGA', 'UART', 'JA', 'JB', 'JC', 'JXADC', 'USB_HID', 'QSPI'];
    const pinsByGroup = new Map();
    for (const p of Array.isArray(BASYS3_PINS) ? BASYS3_PINS : []) {
      if (!pinsByGroup.has(p.group)) pinsByGroup.set(p.group, []);
      pinsByGroup.get(p.group).push(p);
    }

    const buildPinDropdownOptions = (currentPin, currentPort) => {
      const opts = ['<option value="">-- Unassigned --</option>'];
      for (const grp of groupsOrder) {
        const list = pinsByGroup.get(grp);
        if (!list || list.length === 0) continue;
        opts.push(`<optgroup label="Basys 3 ${escapeHtml(grp)}">`);
        for (const p of list) {
          const pinCode = String(p.pin).toUpperCase();
          const usedBy = (pinToPorts.get(pinCode) || []).filter((prt) => prt !== currentPort);
          const usedNote = usedBy.length > 0 ? ` [Used: ${usedBy.join(',')}]` : '';
          const selectedAttr = currentPin === pinCode ? ' selected' : '';
          opts.push(
            `<option value="${escapeHtml(pinCode)}"${selectedAttr}>${escapeHtml(pinCode)} — ${escapeHtml(p.canonicalPort || p.role)} (${escapeHtml(p.desc || p.group)})${escapeHtml(usedNote)}</option>`
          );
        }
        opts.push('</optgroup>');
      }
      if (currentPin && !lookupBasys3Pin(currentPin)) {
        opts.push(`<option value="${escapeHtml(currentPin)}" selected>${escapeHtml(currentPin)} (Custom CPG236 Ball)</option>`);
      }
      return opts.join('');
    };

    const q = this.searchQuery.trim().toLowerCase();
    const visiblePorts = this.scalarPorts.filter((sp) => {
      const spec = this.assignments[sp.portBit] || {};
      const b3 = lookupBasys3Pin(spec.pin);
      if (this.activeFilter !== 'ALL' && b3 && !activeFilterObj.match(b3.group)) {
        return false;
      }
      if (this.activeFilter !== 'ALL' && !b3) {
        return false;
      }
      if (!q) return true;
      return (
        sp.portBit.toLowerCase().includes(q) ||
        String(spec.pin || '').toLowerCase().includes(q) ||
        String(b3?.canonicalPort || '').toLowerCase().includes(q) ||
        String(b3?.desc || '').toLowerCase().includes(q)
      );
    });

    const ioStandards = ['LVCMOS33', 'LVCMOS25', 'LVCMOS18', 'LVTTL', 'UNSPECIFIED'];

    const rowsHtml = visiblePorts.length > 0
      ? visiblePorts
        .map((sp) => {
          const spec = this.assignments[sp.portBit] || { pin: '', iostandard: 'LVCMOS33' };
          const b3 = lookupBasys3Pin(spec.pin);
          const rowDrcCodes = this._evaluatePortRowDrc(sp.portBit, pinUsageCounts);
          const isRowSel = this.selectedPort === sp.portBit;

          const stdOptions = ioStandards
            .map((std) => {
              const val = std === 'UNSPECIFIED' ? '' : std;
              const isSel = (spec.iostandard || '') === val;
              return `<option value="${val}"${isSel ? ' selected' : ''}>${std}</option>`;
            })
            .join('');

          const funcText = b3
            ? `${b3.canonicalPort} — ${b3.desc || b3.role}`
            : spec.pin
              ? 'Non-Basys3 / Unrouted Package Ball'
              : 'Unassigned';

          const activeLowHtml = b3
            ? b3.activeLow
              ? '<span class="vpp-actlow-yes">Yes (0 = ON)</span>'
              : '<span class="vpp-actlow-no">No (Active-High)</span>'
            : '<span class="vpp-actlow-no">—</span>';

          const drcHtml = rowDrcCodes.length === 0
            ? '<span class="vpp-drc-ok">✓ OK</span>'
            : rowDrcCodes.map((code) => `<span class="vpp-drc-err">[${escapeHtml(code)}]</span>`).join(' ');

          return `
            <tr class="${isRowSel ? 'selected-row' : ''}" data-port-row="${escapeHtml(sp.portBit)}">
              <td><span class="vpp-port-name" data-select-port="${escapeHtml(sp.portBit)}">${escapeHtml(sp.portBit)}</span></td>
              <td><span class="vpp-dir-badge vpp-dir-${sp.direction}">${sp.direction}</span></td>
              <td>
                <select class="vpp-select" data-pin-select="${escapeHtml(sp.portBit)}" style="max-width:215px;">
                  ${buildPinDropdownOptions(spec.pin, sp.portBit)}
                </select>
              </td>
              <td>
                <select class="vpp-select" data-std-select="${escapeHtml(sp.portBit)}">
                  ${stdOptions}
                </select>
              </td>
              <td title="${escapeHtml(funcText)}">${escapeHtml(funcText)}</td>
              <td>${activeLowHtml}</td>
              <td>${drcHtml}</td>
            </tr>
          `;
        })
        .join('')
      : `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--vpp-text-muted);">
          ${this.scalarPorts.length === 0
            ? 'No top-level Verilog ports loaded yet. Run Linter / Synthesis or open a Basys 3 project to plan I/O pins.'
            : 'No ports match the active peripheral filter or search query.'}
         </td></tr>`;

    const portAssignOptions = this.scalarPorts
      .map(
        (sp) =>
          `<option value="${escapeHtml(sp.portBit)}"${sp.portBit === this.selectedPort ? ' selected' : ''}>${escapeHtml(sp.portBit)} (${sp.direction})${this.assignments[sp.portBit]?.pin ? ` [${this.assignments[sp.portBit].pin}]` : ''}</option>`
      )
      .join('');

    this.containerEl.innerHTML = `
      <div class="vpp-root">
        <div class="vpp-toolbar">
          <div class="vpp-toolbar-left">
            <span class="vpp-title-badge">I/O Planning</span>
            <span class="vpp-part-pill">${escapeHtml(BASYS3_PART?.part || 'xc7a35tcpg236-1')} (${escapeHtml(BASYS3_PART?.package || 'cpg236')})</span>
            <span class="vpp-status-pill ${assignedCount === this.scalarPorts.length && this.scalarPorts.length > 0 ? 'ok' : 'err'}">
              Assigned: ${assignedCount} / ${this.scalarPorts.length}
            </span>
            <span class="vpp-status-pill ${totalDrcErrors === 0 ? 'ok' : 'err'}">
              ${totalDrcErrors === 0 ? '✓ DRC Clean' : `⚠ ${totalDrcErrors} DRC Issue(s)`}
            </span>
          </div>
          <div class="vpp-toolbar-right">
            <button type="button" class="vpp-btn primary" data-action="auto-assign">✨ Auto-Assign Basys 3 Pins</button>
            <button type="button" class="vpp-btn accent" data-action="sync-xdc">📝 Sync &amp; Write basys3.xdc</button>
            <button type="button" class="vpp-btn" data-action="run-drc">🔍 Run I/O DRC Check</button>
          </div>
        </div>

        <div class="vpp-banner">
          <span>${escapeHtml(this.statusMessage)}</span>
          <span style="font-family:var(--font-mono,monospace);font-size:11px;">
            Active Port: <strong>${escapeHtml(this.selectedPort || 'None')}</strong> | Selected Ball: <strong>${escapeHtml(this.selectedPin || 'None')}</strong>
          </span>
        </div>

        <div class="vpp-split">
          <!-- Left/Top: Artix-7 cpg236 19x19 BGA Package View -->
          <div class="vpp-pkg-pane">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:12px;">Package View — Artix-7 <code>cpg236</code> (19×19 BGA Top-View A1..W19)</strong>
              <span style="font-size:10.5px;color:var(--vpp-text-muted);">106 Bonded IOBs · 3.3V LVCMOS33</span>
            </div>

            <div class="vpp-filter-bar">
              ${PERIPHERAL_FILTERS.map(
                (f) =>
                  `<button type="button" class="vpp-chip ${this.activeFilter === f.id ? 'active' : ''}" data-filter-group="${f.id}">${escapeHtml(f.label)}</button>`
              ).join('')}
            </div>

            <div class="vpp-bga-wrap">
              <div class="vpp-bga-grid">
                ${topAxisCells}
                ${bgaRowsHtml}
                ${topAxisCells}
              </div>
            </div>

            <div class="vpp-legend">
              <span class="vpp-legend-item"><span class="vpp-legend-dot" style="background:#10b981;"></span>Assigned I/O</span>
              <span class="vpp-legend-item"><span class="vpp-legend-dot" style="background:#14b8a6;"></span>Basys 3 User I/O</span>
              <span class="vpp-legend-item"><span class="vpp-legend-dot" style="background:#dc2626;"></span>VCC</span>
              <span class="vpp-legend-item"><span class="vpp-legend-dot" style="background:#374151;"></span>GND</span>
              <span class="vpp-legend-item"><span class="vpp-legend-dot" style="background:#d97706;"></span>CFG</span>
              <span class="vpp-legend-item"><span class="vpp-legend-dot" style="background:#111827;border:1px solid #374151;"></span>NC</span>
            </div>

            <div class="vpp-inspector">
              <div class="vpp-inspector-head">
                <span>BGA Ball <code>${escapeHtml(selBall.pin)}</code> — ${escapeHtml(selB3 ? `${selB3.canonicalPort} (${selB3.group})` : selBall.type.toUpperCase())}</span>
                <span style="font-size:11px;color:${selAssignedPorts.length ? 'var(--vpp-ok)' : 'var(--vpp-text-muted)'};">
                  ${selAssignedPorts.length ? `Assigned -> ${escapeHtml(selAssignedPorts.join(', '))}` : 'Available'}
                </span>
              </div>
              <div class="vpp-inspector-desc">${escapeHtml(selSchematic)}</div>
              ${
                canAssignSelectedBall && this.scalarPorts.length > 0
                  ? `<div class="vpp-inspector-assign">
                      <span style="font-size:11px;color:var(--vpp-text-sec);">Assign <code>${escapeHtml(selBall.pin)}</code> to port:</span>
                      <select class="vpp-select" data-inspector-port-select>${portAssignOptions}</select>
                      <button type="button" class="vpp-btn primary" data-action="assign-ball-to-port">Assign Ball ${escapeHtml(selBall.pin)}</button>
                    </div>`
                  : ''
              }
            </div>
          </div>

          <!-- Right/Bottom: Vivado I/O Ports Spreadsheet Table -->
          <div class="vpp-table-pane">
            <div class="vpp-table-tools">
              <strong>I/O Ports (${visiblePorts.length} of ${this.scalarPorts.length})</strong>
              <input
                type="search"
                class="vpp-input"
                data-port-search
                placeholder="Filter port, pin (W5, V17), or Basys 3 peripheral..."
                value="${escapeHtml(this.searchQuery)}"
                style="width:270px;"
              />
            </div>
            <div class="vpp-table-scroll">
              <table class="vpp-table">
                <thead>
                  <tr>
                    <th>Port / Bit</th>
                    <th>Direction</th>
                    <th>Package Pin</th>
                    <th>I/O Standard</th>
                    <th>Basys 3 Function</th>
                    <th>Active-Low</th>
                    <th>DRC Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtml}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    this._bindEvents();
  }

  _bindEvents() {
    if (!this.containerEl) return;

    const autoBtn = this.containerEl.querySelector('[data-action="auto-assign"]');
    if (autoBtn) autoBtn.addEventListener('click', () => this.autoAssignPins());

    const syncBtn = this.containerEl.querySelector('[data-action="sync-xdc"]');
    if (syncBtn) syncBtn.addEventListener('click', () => this.syncXdc(true));

    const drcBtn = this.containerEl.querySelector('[data-action="run-drc"]');
    if (drcBtn) drcBtn.addEventListener('click', () => this.runDrc());

    this.containerEl.querySelectorAll('[data-filter-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeFilter = btn.getAttribute('data-filter-group') || 'ALL';
        this.render();
      });
    });

    this.containerEl.querySelectorAll('[data-bga-pin]').forEach((ballEl) => {
      ballEl.addEventListener('click', (ev) => {
        const pin = ballEl.getAttribute('data-bga-pin');
        if (!pin) return;
        this.selectedPin = pin;
        const ball = this.cpg236.ballMap.get(pin);
        const b3 = ball?.basys3 || lookupBasys3Pin(pin);
        const assignedPort = Object.keys(this.assignments).find((k) => this.assignments[k]?.pin === pin) || null;
        if (assignedPort) {
          this.selectedPort = assignedPort;
        }

        if (ev.shiftKey && ball?.type === 'user-io' && this.selectedPort) {
          this.assignPinToPort(this.selectedPort, pin);
        } else {
          this.statusMessage = `Inspecting BGA Ball ${pin}: ${formatSchematicConnection(b3, ball)}`;
          this.render();
        }

        if (this.onSelectObject) {
          this.onSelectObject({
            type: 'package_pin',
            pin,
            name: pin,
            ballType: ball?.type || 'nc',
            assignedPort,
            bank: b3?.bank ?? ball?.bank ?? null,
            iostandard: b3?.iostandard || 'LVCMOS33',
            activeLow: Boolean(b3?.activeLow),
            basys3Role: b3?.canonicalPort || b3?.role || null,
            basys3Group: b3?.group || null,
            schematicConnection: formatSchematicConnection(b3, ball),
          });
        }
      });
    });

    const assignBallBtn = this.containerEl.querySelector('[data-action="assign-ball-to-port"]');
    if (assignBallBtn) {
      assignBallBtn.addEventListener('click', () => {
        const portSel = this.containerEl.querySelector('[data-inspector-port-select]');
        const targetPort = portSel?.value || this.selectedPort;
        if (targetPort && this.selectedPin) {
          this.selectedPort = targetPort;
          this.assignPinToPort(targetPort, this.selectedPin);
        }
      });
    }

    const inspectorPortSel = this.containerEl.querySelector('[data-inspector-port-select]');
    if (inspectorPortSel) {
      inspectorPortSel.addEventListener('change', () => {
        this.selectedPort = inspectorPortSel.value;
      });
    }

    this.containerEl.querySelectorAll('[data-select-port]').forEach((el) => {
      el.addEventListener('click', () => {
        const portBit = el.getAttribute('data-select-port');
        this.selectedPort = portBit;
        const assignedPin = this.assignments[portBit]?.pin;
        if (assignedPin) this.selectedPin = assignedPin;
        if (this.onSelectObject) {
          const b3 = lookupBasys3Pin(assignedPin);
          this.onSelectObject({
            type: 'io_port',
            name: portBit,
            port: portBit,
            pin: assignedPin || 'Unassigned',
            iostandard: this.assignments[portBit]?.iostandard || 'LVCMOS33',
            basys3Function: b3 ? `${b3.canonicalPort} (${b3.desc})` : 'Unassigned',
            activeLow: Boolean(b3?.activeLow),
          });
        }
        this.render();
      });
    });

    this.containerEl.querySelectorAll('[data-pin-select]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const portBit = sel.getAttribute('data-pin-select');
        this.selectedPort = portBit;
        this.assignPinToPort(portBit, sel.value);
      });
    });

    this.containerEl.querySelectorAll('[data-std-select]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const portBit = sel.getAttribute('data-std-select');
        const current = this.assignments[portBit] || { pin: '', iostandard: 'LVCMOS33' };
        this.assignments[portBit] = { ...current, iostandard: sel.value };
        this._recomputeDrc(false);
        this.render();
      });
    });

    const searchInput = this.containerEl.querySelector('[data-port-search]');
    if (searchInput) {
      searchInput.addEventListener('input', (ev) => {
        const pos = ev.target.selectionStart;
        this.searchQuery = ev.target.value;
        this.render();
        const nextInput = this.containerEl.querySelector('[data-port-search]');
        if (nextInput) {
          nextInput.focus();
          try {
            nextInput.setSelectionRange(pos, pos);
          } catch {
            // ignore selection range on search inputs
          }
        }
      });
    }
  }
}

/* ============================================================================
 * Report Metrics Extractor (Shared by Tcl Console ASCII reports & Reports UI)
 * ============================================================================ */

function extractReportMetrics(synthesisResult = null, fallbackPorts = [], fallbackXdc = '') {
  const res = synthesisResult || {};
  const u = res.utilization || {};
  const t = res.timing || {};
  const p = res.power || {};

  // Scan xc7Json cells if available for exact primitive breakdown
  const primCounts = {};
  if (u.primitives && typeof u.primitives === 'object') {
    Object.entries(u.primitives).forEach(([k, v]) => {
      primCounts[k] = Number(v) || 0;
    });
  } else if (u.cells && typeof u.cells === 'object') {
    Object.entries(u.cells).forEach(([k, v]) => {
      primCounts[k] = Number(v) || 0;
    });
  } else if (res.xc7Json?.modules) {
    for (const mod of Object.values(res.xc7Json.modules)) {
      for (const cell of Object.values(mod?.cells || {})) {
        const ctype = String(cell.type || '').replace(/^\\/, '');
        if (ctype) primCounts[ctype] = (primCounts[ctype] || 0) + 1;
      }
    }
  }

  const sumMatching = (regex) =>
    Object.entries(primCounts).reduce((acc, [name, cnt]) => (regex.test(name) ? acc + cnt : acc), 0);

  const lut = Number(u.lut ?? u.luts ?? u.sliceLuts ?? sumMatching(/^LUT[1-6]$/i)) || 0;
  const ff = Number(u.ff ?? u.ffs ?? u.flipFlops ?? u.registers ?? sumMatching(/^FD[RSCP]E/i)) || 0;
  const carry4 = Number(u.carry4 ?? sumMatching(/^CARRY4$/i)) || 0;
  const muxf7 = Number(u.muxf7 ?? sumMatching(/^MUXF7$/i)) || 0;
  const muxf8 = Number(u.muxf8 ?? sumMatching(/^MUXF8$/i)) || 0;
  const bram = Number(u.bram ?? u.ramb ?? sumMatching(/^RAMB(18|36)/i)) || 0;
  const dsp = Number(u.dsp ?? u.dsp48e1 ?? sumMatching(/^DSP48E1$/i)) || 0;
  const topPorts = res.topPorts || fallbackPorts || [];
  const scalarTop = expandTopPortsToScalarBits(topPorts);
  const iob = Number(u.iob ?? u.io ?? u.bondedIob ?? (sumMatching(/^(IBUF|OBUF|IOBUF)$/i) || scalarTop.length)) || 0;
  const bufg = Number(u.bufg ?? (sumMatching(/^BUFG/i) || (ff > 0 ? 1 : 0))) || 0;

  if (Object.keys(primCounts).length === 0 && (lut > 0 || ff > 0 || iob > 0)) {
    if (lut > 0) primCounts.LUT6 = lut;
    if (ff > 0) primCounts.FDRE = ff;
    if (carry4 > 0) primCounts.CARRY4 = carry4;
    if (muxf7 > 0) primCounts.MUXF7 = muxf7;
    if (muxf8 > 0) primCounts.MUXF8 = muxf8;
    if (bram > 0) primCounts.RAMB18E1 = bram;
    if (dsp > 0) primCounts.DSP48E1 = dsp;
    if (bufg > 0) primCounts.BUFG = bufg;
    if (iob > 0) primCounts.IOB = iob;
  }

  const targetClockMhz = Number(t.targetClockMhz ?? t.clockMhz ?? BASYS3_PART?.clockMhz ?? 100);
  const periodNs = Number(t.periodNs ?? t.targetPeriodNs ?? (1000 / targetClockMhz));
  const logicLevels = Number(t.logicLevels ?? t.longestPathDepth ?? t.maxDepth ?? (lut > 0 ? Math.max(1, Math.ceil(Math.log2(lut + 2))) : 0));
  const dataPathNs = Number(
    t.dataPathDelayNs ??
      t.criticalPathNs ??
      (0.456 + logicLevels * 0.42 + 0.092)
  );
  const wns = Number(t.wns ?? t.wnsNs ?? Number((periodNs - dataPathNs).toFixed(3)));
  const tns = Number(t.tns ?? t.tnsNs ?? (wns < 0 ? Number((wns * Math.max(1, ff)).toFixed(3)) : 0.0));
  const whs = Number(t.whs ?? t.whsNs ?? 0.184);
  const ths = Number(t.ths ?? t.thsNs ?? 0.0);
  const fmaxMhz = Number(
    t.fmaxMhz ??
      t.estimatedFmaxMhz ??
      Number((1000 / Math.max(1.25, periodNs - wns)).toFixed(2))
  );

  // Build cell-by-cell critical path steps in picoseconds (ps)
  let criticalPathSteps = [];
  if (Array.isArray(t.criticalPath) && t.criticalPath.length > 0) {
    let accPs = 0;
    criticalPathSteps = t.criticalPath.map((hop, idx) => {
      const delayPs = Math.round(Number(hop.delayPs ?? (Number(hop.delayNs || 0.25) * 1000)));
      accPs += delayPs;
      return {
        step: idx + 1,
        type: hop.cellType || hop.type || 'LUT6',
        delayType: hop.delayType || (idx === 0 ? 'Tck->Q' : 'Tilo + Net'),
        delayPs,
        accPs,
        netOrCell: hop.instance || hop.name || hop.net || `path_node_${idx}`,
      };
    });
  } else {
    let accPs = 0;
    const totalPs = Math.max(650, Math.round(dataPathNs * 1000));
    const tckqPs = 456;
    const tsuPs = 92;
    const combBudgetPs = Math.max(120, totalPs - tckqPs - tsuPs);
    const hops = Math.max(1, logicLevels);
    const perHopPs = Math.round(combBudgetPs / hops);

    accPs += tckqPs;
    criticalPathSteps.push({
      step: 1,
      type: ff > 0 ? 'FDRE (Source Clocked FF)' : 'IBUF (Input Pad)',
      delayType: ff > 0 ? 'Tck->Q (C -> Q)' : 'Tiopi',
      delayPs: tckqPs,
      accPs,
      netOrCell: `${res.topModule || 'top'}/reg_src_q[0]`,
    });

    for (let i = 0; i < hops; i++) {
      const cellPs = Math.round(perHopPs * 0.34);
      const routePs = Math.max(40, perHopPs - cellPs);
      const isCarry = carry4 > 0 && i === Math.floor(hops / 2);
      accPs += cellPs + routePs;
      criticalPathSteps.push({
        step: i + 2,
        type: isCarry ? 'CARRY4 (Fast Carry Chain)' : 'LUT6 (Slice Logic)',
        delayType: `Cell ${cellPs} ps + Route ${routePs} ps`,
        delayPs: cellPs + routePs,
        accPs,
        netOrCell: `${res.topModule || 'top'}/comb_stage_${i}_n`,
      });
    }

    accPs += tsuPs;
    criticalPathSteps.push({
      step: hops + 2,
      type: ff > 0 ? 'FDRE (Destination Setup)' : 'OBUF (Output Pad)',
      delayType: ff > 0 ? 'Tsu (Setup -> D)' : 'Tockp',
      delayPs: tsuPs,
      accPs,
      netOrCell: `${res.topModule || 'top'}/reg_dst_d[0]`,
    });
  }

  const staticW = Number(p.staticW ?? p.deviceStaticW ?? 0.072);
  const clocksW = Number(p.clocksW ?? ((ff > 0 ? 0.004 : 0.0005) + ff * 0.00003));
  const logicW = Number(p.logicW ?? (lut * 0.000045 + carry4 * 0.00003));
  const signalsW = Number(p.signalsW ?? ((lut + ff) * 0.000025));
  const bramDspW = Number(p.bramDspW ?? (bram * 0.008 + dsp * 0.004));
  const ioW = Number(p.ioW ?? (iob * 0.0012));
  const dynamicW = Number(p.dynamicW ?? (clocksW + logicW + signalsW + bramDspW + ioW));
  const totalW = Number(p.totalW ?? p.totalPowerW ?? (staticW + dynamicW));
  const junctionTempC = Number(p.junctionTempC ?? (25.0 + totalW * 4.8));

  let drc = Array.isArray(res.drc) ? [...res.drc] : [];
  if (drc.length === 0 && (topPorts.length > 0 || fallbackXdc)) {
    try {
      const parsed = parseXdc(fallbackXdc || '');
      drc = runVivadoDrc(topPorts, parsed, { lut, ff, bram, dsp }) || [];
    } catch {
      drc = [];
    }
  }

  return {
    topModule: res.topModule || 'top',
    engine: res.engine || 'Yosys XC7 Synthesis + STA',
    part: BASYS3_PART?.part || 'xc7a35tcpg236-1',
    utilization: {
      lut,
      maxLut: BASYS3_PART?.maxLut || 20800,
      ff,
      maxFf: BASYS3_PART?.maxFf || 41600,
      carry4,
      maxCarry4: 8150,
      muxf7,
      muxf8,
      maxMux: 32600,
      bram,
      maxBram: BASYS3_PART?.maxBram || 50,
      dsp,
      maxDsp: BASYS3_PART?.maxDsp || 90,
      iob,
      maxIo: BASYS3_PART?.maxIo || 106,
      bufg,
      maxBufg: 32,
      primitives: primCounts,
    },
    timing: {
      targetClockMhz,
      periodNs,
      wns,
      tns,
      whs,
      ths,
      fmaxMhz,
      logicLevels,
      criticalPathSteps,
    },
    power: {
      totalW,
      dynamicW,
      staticW,
      clocksW,
      logicW,
      signalsW,
      bramDspW,
      ioW,
      junctionTempC,
    },
    drc,
  };
}

/* ============================================================================
 * 2. VivadoTclConsole — Authentic Interactive Vivado% Tcl Console
 * ============================================================================ */

const TCL_AUTOCOMPLETE_TEMPLATES = [
  'synth_design -top top -part xc7a35tcpg236-1',
  'opt_design',
  'place_design',
  'phys_opt_design',
  'route_design',
  'launch_runs synth_1',
  'launch_runs impl_1',
  'launch_runs impl_1 -to_step write_bitstream',
  'wait_on_run synth_1',
  'open_run synth_1',
  'reset_run synth_1',
  'write_bitstream',
  'launch_simulation',
  'run all',
  'restart',
  'add_force {/top/sw} -radix hex {0001}',
  'open_hw_manager',
  'connect_hw_server',
  'open_hw_target',
  'program_hw_devices',
  'refresh_hw_device',
  'run_hw_ila',
  'report_utilization',
  'report_timing_summary',
  'report_methodology',
  'report_clock_interaction',
  'report_drc',
  'report_power',
  'get_ports *',
  'get_cells *',
  'get_nets *',
  'get_pins *',
  'get_clocks *',
  'all_inputs',
  'all_outputs',
  'all_registers',
  'get_files',
  'current_design',
  'current_project',
  'create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]',
  'set_input_delay -clock sys_clk_pin 2.0 [all_inputs]',
  'set_output_delay -clock sys_clk_pin 2.0 [all_outputs]',
  'set_false_path -from [get_ports rst]',
  'set_property PACKAGE_PIN W5 [get_ports clk]',
  'set_property IOSTANDARD LVCMOS33 [get_ports clk]',
  'source build.tcl',
  'help',
  'clear',
];

export class VivadoTclConsole {
  constructor(containerEl, commandHandlers = {}) {
    this.containerEl = containerEl;
    this.commandHandlers = commandHandlers || {};
    this.history = [];
    this.historyIndex = -1;
    this.draftInput = '';
    this.logs = [];
    this.hwConnected = false;
    this.hwTargetOpened = false;
    this.activeRun = 'synth_1';
    this.customClocks = [];
    this.timingConstraints = [];
    this._loadedScripts = new Map();
    this._printCount = 0;

    this.interpreter = new VivadoTclInterpreter({
      handlers: this._buildInterpreterHandlers(),
      print: (text, level) => this.print(text, level),
    });

    if (this.containerEl && typeof document !== 'undefined') {
      ensurePinTclStyles();
      this._mountDom();
    }

    this.print(
      `# AMD Vivado v2025.2 (64-bit) Web Tcl Shell — Target Part: ${BASYS3_PART?.part || 'xc7a35tcpg236-1'} (Digilent Basys 3)`,
      'info'
    );
    this.print(
      '# Full Vivado Tcl 8.6 Scripting Engine active (set, expr, if, foreach, for, while, proc, source, [get_ports *]). Type "help" or press Tab.',
      'info'
    );
  }

  _mountDom() {
    this.containerEl.innerHTML = `
      <div class="vtcl-root">
        <div class="vtcl-quickbar">
          <span style="color:var(--vpp-text-muted);font-size:10.5px;margin-right:4px;">Quick Tcl:</span>
          <button type="button" class="vtcl-qbtn vtcl-qbtn-accent" data-tcl-run-file title="Load and execute a local .tcl or .xdc script">&#9654; Run .tcl</button>
          <input type="file" accept=".tcl,.xdc" data-tcl-file-input style="display:none;" />
          <button type="button" class="vtcl-qbtn" data-tcl-quick="report_utilization">report_utilization</button>
          <button type="button" class="vtcl-qbtn" data-tcl-quick="report_timing_summary">report_timing_summary</button>
          <button type="button" class="vtcl-qbtn" data-tcl-quick="report_methodology">report_methodology</button>
          <button type="button" class="vtcl-qbtn" data-tcl-quick="report_drc">report_drc</button>
          <button type="button" class="vtcl-qbtn" data-tcl-quick="report_power">report_power</button>
          <button type="button" class="vtcl-qbtn" data-tcl-quick="get_ports *">get_ports</button>
          <button type="button" class="vtcl-qbtn" data-tcl-quick="help">help</button>
          <button type="button" class="vtcl-qbtn" data-tcl-quick="clear">clear</button>
        </div>
        <div class="vtcl-log" data-tcl-log></div>
        <div class="vtcl-prompt-bar">
          <span class="vtcl-prompt-label">Vivado%</span>
          <input
            type="text"
            class="vtcl-input"
            data-tcl-input
            spellcheck="false"
            autocomplete="off"
            placeholder="Enter Vivado Tcl command or script (e.g. foreach p [get_ports *] { puts $p }, synth_design, source build.tcl)..."
          />
          <span class="vtcl-hint" data-tcl-hint></span>
        </div>
      </div>
    `;

    this.logEl = this.containerEl.querySelector('[data-tcl-log]');
    this.inputEl = this.containerEl.querySelector('[data-tcl-input]');
    this.hintEl = this.containerEl.querySelector('[data-tcl-hint]');
    this.fileInputEl = this.containerEl.querySelector('[data-tcl-file-input]');
    this.runFileBtn = this.containerEl.querySelector('[data-tcl-run-file]');

    this.containerEl.querySelectorAll('[data-tcl-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cmd = btn.getAttribute('data-tcl-quick');
        if (cmd) this.execute(cmd);
      });
    });

    if (this.runFileBtn && this.fileInputEl) {
      this.runFileBtn.addEventListener('click', () => {
        this.fileInputEl.click();
      });
      this.fileInputEl.addEventListener('change', async (ev) => {
        const file = ev.target?.files?.[0];
        if (!file) return;
        try {
          const text = typeof file.text === 'function'
            ? await file.text()
            : await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result ?? ''));
                reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
                reader.readAsText(file);
              });
          this._loadedScripts.set(file.name, text);
          await this.runScript(text, file.name);
        } catch (err) {
          this.print(`ERROR: [Vivado_Tcl 4-512] Failed to read "${file.name}": ${err?.message || err}`, 'error');
        } finally {
          this.fileInputEl.value = '';
        }
      });
    }

    if (this.inputEl) {
      this.inputEl.addEventListener('input', () => this._updateAutocompleteHint());
      this.inputEl.addEventListener('keydown', (ev) => this._handleKeyDown(ev));
    }
  }

  _getAutocompleteCandidates() {
    const seen = new Set();
    const list = [];
    for (const tpl of TCL_AUTOCOMPLETE_TEMPLATES) {
      const k = tpl.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        list.push(tpl);
      }
    }
    const registered = this.interpreter?.getCommandNames ? this.interpreter.getCommandNames() : [];
    for (const name of registered) {
      const k = String(name).toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        list.push(name);
      }
    }
    return list;
  }

  _findAutocompleteMatch(rawInput) {
    const val = String(rawInput ?? '').trimStart();
    if (!val) return null;
    const candidates = this._getAutocompleteCandidates();
    const lower = val.toLowerCase();

    // 1. Direct full-line prefix match (supports templates like "launch_runs impl_1 -to_step write_bitstream")
    const fullMatch = candidates.find(
      (c) => c.toLowerCase().startsWith(lower) && c.length > val.length
    );
    if (fullMatch) {
      return { replacement: fullMatch, display: fullMatch };
    }

    // 2. Last command token after '[' or ';' (e.g. "foreach p [get_po" -> "foreach p [get_ports")
    const segMatch = val.match(/^(.*[\[;]\s*)([A-Za-z_][A-Za-z0-9_]*)$/);
    if (segMatch) {
      const [, prefix, partial] = segMatch;
      const pLower = partial.toLowerCase();
      const cmdNames = this.interpreter?.getCommandNames ? this.interpreter.getCommandNames() : [];
      const tokenMatch = cmdNames.find(
        (c) => c.toLowerCase().startsWith(pLower) && c.length > partial.length
      );
      if (tokenMatch) {
        return { replacement: `${prefix}${tokenMatch}`, display: tokenMatch };
      }
    }
    return null;
  }

  _updateAutocompleteHint() {
    if (!this.inputEl || !this.hintEl) return;
    const match = this._findAutocompleteMatch(this.inputEl.value);
    this.hintEl.textContent = match ? `Tab ⇥ ${match.display}` : '';
  }

  _handleKeyDown(ev) {
    if (!this.inputEl) return;
    if (ev.key === 'Enter') {
      ev.preventDefault();
      const cmd = this.inputEl.value;
      this.inputEl.value = '';
      if (this.hintEl) this.hintEl.textContent = '';
      this.execute(cmd);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (this.history.length === 0) return;
      if (this.historyIndex === -1) {
        this.draftInput = this.inputEl.value;
        this.historyIndex = this.history.length - 1;
      } else if (this.historyIndex > 0) {
        this.historyIndex--;
      }
      this.inputEl.value = this.history[this.historyIndex] || '';
      this._updateAutocompleteHint();
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (this.historyIndex === -1) return;
      if (this.historyIndex < this.history.length - 1) {
        this.historyIndex++;
        this.inputEl.value = this.history[this.historyIndex] || '';
      } else {
        this.historyIndex = -1;
        this.inputEl.value = this.draftInput || '';
      }
      this._updateAutocompleteHint();
    } else if (ev.key === 'Tab') {
      ev.preventDefault();
      const match = this._findAutocompleteMatch(this.inputEl.value);
      if (match) {
        this.inputEl.value = match.replacement;
        this._updateAutocompleteHint();
      }
    }
  }

  print(text, level = 'info') {
    const str = String(text ?? '');
    const normLevel = level === 'warning' ? 'warn' : level;
    this._printCount++;
    this.logs.push({ text: str, level: normLevel });
    if (this.logEl && typeof document !== 'undefined') {
      const div = document.createElement('div');
      div.className = `vtcl-line ${normLevel}`;
      div.textContent = str;
      this.logEl.appendChild(div);
      this.logEl.scrollTop = this.logEl.scrollHeight;
    }
  }

  clear() {
    this.logs = [];
    if (this.logEl) this.logEl.innerHTML = '';
  }

  _resolveDesignState() {
    const h = this.commandHandlers || {};
    const state =
      (typeof h.getState === 'function' && h.getState()) ||
      (typeof h.getContext === 'function' && h.getContext()) ||
      (typeof h.getDesignContext === 'function' && h.getDesignContext()) ||
      {};
    const synthesisResult =
      state.synthesisResult ||
      (typeof h.getSynthesisResult === 'function' ? h.getSynthesisResult() : null) ||
      null;
    const topPorts =
      state.topPorts ||
      synthesisResult?.topPorts ||
      (typeof h.getTopPorts === 'function' ? h.getTopPorts() : []) ||
      [];
    const xdcText =
      state.xdcText ??
      (typeof h.getXdcText === 'function' ? h.getXdcText() : '') ??
      '';
    return { state, synthesisResult, topPorts, xdcText };
  }

  async _invokeHandler(names, payload) {
    for (const name of names) {
      const fn = this.commandHandlers?.[name];
      if (typeof fn === 'function') {
        return await fn(payload);
      }
    }
    return undefined;
  }

  _extractPatternArg(args, defaultPattern = '*') {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-of_objects' || a === '-filter' || a === '-hier') {
        if (a !== '-hier') i++;
        continue;
      }
      if (a.startsWith('-')) continue;
      return a;
    }
    return defaultPattern;
  }

  _getScalarPortsInfo() {
    const { topPorts, xdcText } = this._resolveDesignState();
    let parsedPorts = {};
    try {
      parsedPorts = parseXdc(xdcText)?.ports || {};
    } catch {
      parsedPorts = {};
    }
    return expandTopPortsToScalarBits(topPorts, parsedPorts);
  }

  _getActiveNetlistModule() {
    const { synthesisResult } = this._resolveDesignState();
    const netlist = synthesisResult?.xc7Json || synthesisResult?.rtlJson;
    if (!netlist?.modules) return null;
    return netlist.modules[synthesisResult?.topModule] || Object.values(netlist.modules)[0] || null;
  }

  _getAllClocksMeta() {
    const { xdcText } = this._resolveDesignState();
    const byName = new Map();
    try {
      const parsed = parseXdc(xdcText);
      for (const c of parsed?.clocks || []) {
        const name = c.name || 'sys_clk_pin';
        byName.set(name, {
          name,
          periodNs: Number(c.periodNs || 10.0),
          port: c.port || 'clk',
          source: c.port || 'clk',
          generated: false,
        });
      }
    } catch {
      // ignore parse errors
    }
    for (const c of this.customClocks) {
      byName.set(c.name, c);
    }
    if (byName.size === 0) {
      byName.set('sys_clk_pin', {
        name: 'sys_clk_pin',
        periodNs: 10.0,
        port: 'clk',
        source: 'clk',
        generated: false,
      });
    }
    return Array.from(byName.values());
  }

  async _readProjectOrExternalFile(filePath) {
    const h = this.commandHandlers || {};
    if (typeof h.source === 'function') {
      const res = await h.source(filePath);
      if (res != null) return res;
    }
    if (typeof h.readFile === 'function') {
      const res = await h.readFile(filePath);
      if (res != null) return res;
    }

    const norm = String(filePath ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (this._loadedScripts.has(filePath)) return this._loadedScripts.get(filePath);
    if (this._loadedScripts.has(norm)) return this._loadedScripts.get(norm);

    const { state } = this._resolveDesignState();
    const files = Array.isArray(state?.project?.files) ? state.project.files : [];
    const baseName = norm.split('/').pop()?.toLowerCase() || '';

    const exact = files.find((f) => {
      const fp = String(f?.path || '').replace(/\\/g, '/').replace(/^\.\//, '');
      return fp === norm || fp.toLowerCase() === norm.toLowerCase();
    });
    if (exact && typeof exact.content === 'string') return exact.content;

    const byBase = files.find((f) => {
      const fp = String(f?.path || '').replace(/\\/g, '/');
      return fp.split('/').pop()?.toLowerCase() === baseName;
    });
    if (byBase && typeof byBase.content === 'string') return byBase.content;

    return null;
  }

  _buildInterpreterHandlers() {
    const handlers = {};

    // Allow arbitrary custom user handlers passed into VivadoTclConsole constructor
    for (const [key, fn] of Object.entries(this.commandHandlers || {})) {
      if (typeof fn === 'function') {
        handlers[key.toLowerCase()] = async (args, ctx) => {
          const out = await fn(args, ctx.rawArgs);
          if (!ctx.isSubcommand && out != null && !Array.isArray(out) && String(out) !== '') {
            this.print(String(out), 'info');
          }
          return out;
        };
      }
    }

    const bind = (name, fn) => {
      handlers[name.toLowerCase()] = fn;
    };

    bind('clear', () => {
      this.clear();
      return '';
    });
    bind('cls', () => {
      this.clear();
      return '';
    });

    bind('help', () => {
      const helpTable = [
        'Vivado 2025.2 Web Tcl Command Reference (xc7a35tcpg236-1 / Digilent Basys 3):',
        '  Core Tcl 8.6 Scripting:',
        '    set / unset / incr / puts / expr / format / info       Variables, math & formatting',
        '    if / elseif / else / foreach / for / while / proc      Control flow & user procedures',
        '    list / llength / lindex / lappend / lrange / join      List manipulation',
        '    string length|tolower|toupper|trim|match|range|map     String utilities',
        '    source <file.tcl>                                      Execute project or loaded .tcl script',
        '  Synthesis & Implementation:',
        '    synth_design [-top <module>] [-part xc7a35tcpg236-1]   Run Yosys Artix-7 XC7 synthesis',
        '    opt_design / place_design / phys_opt_design / route_design  Step-by-step implementation',
        '    launch_runs synth_1 | impl_1 [-to_step write_bitstream]     Launch Vivado runs',
        '    wait_on_run / open_run / reset_run / write_bitstream   Run lifecycle & bitstream generation',
        '  Simulation & Virtual Hardware Manager:',
        '    launch_simulation / run all / restart / add_force      Behavioral simulation control',
        '    open_hw_manager / connect_hw_server / open_hw_target   Connect Virtual Basys 3 JTAG',
        '    program_hw_devices / refresh_hw_device / run_hw_ila    Device programming & Virtual ILA',
        '  Engineering Reports:',
        '    report_utilization / report_timing_summary             Utilization & STA WNS/TNS/Fmax',
        '    report_methodology / report_clock_interaction          Methodology & CDC clock matrix',
        '    report_drc / report_power                              DRC & on-chip power analysis',
        '  Netlist Queries, Project & Constraints:',
        '    get_ports / get_cells / get_nets / get_pins / get_clocks   Query netlist objects',
        '    all_inputs / all_outputs / all_registers               Query I/O & flip-flop collections',
        '    current_design / current_project / get_files           Active project & design metadata',
        '    read_verilog / read_xdc                                Read HDL or execute XDC constraints',
        '    create_clock / create_generated_clock                  Define primary & generated clocks',
        '    set_input_delay / set_output_delay / set_false_path    Timing constraints & exceptions',
        '    set_property PACKAGE_PIN <pin> [get_ports <port>]      Assign Basys 3 pin & update XDC',
        '    clear                                                  Clear Tcl console output',
      ].join('\n');
      this.print(helpTable, 'info');
      return helpTable;
    });

    bind('source', async (filePath) => {
      return await this._readProjectOrExternalFile(filePath);
    });

    bind('synth_design', async (args, ctx) => {
      const topIdx = args.findIndex((a) => a.toLowerCase() === '-top');
      const partIdx = args.findIndex((a) => a.toLowerCase() === '-part');
      const top = topIdx >= 0 ? args[topIdx + 1] : undefined;
      const part = partIdx >= 0 && args[partIdx + 1] ? args[partIdx + 1] : (BASYS3_PART?.part || 'xc7a35tcpg236-1');
      this.activeRun = 'synth_1';
      this.print(`Command: synth_design ${top ? `-top ${top} ` : ''}-part ${part}`, 'info');
      this.print(`[Synth 8-6157] Synthesizing design for Artix-7 target ${part}...`, 'info');
      const out = await this._invokeHandler(
        ['synth_design', 'onSynthDesign', 'runSynthesis', 'onRunSynthesis'],
        { topModule: top, part, cmdLine: `synth_design ${ctx.rawArgs}`.trim() }
      );
      if (typeof out === 'string' && out) this.print(out, 'success');
      else this.print(`synth_design completed successfully.`, 'success');
      return out ?? 'synth_design: ok';
    });

    bind('opt_design', async (args, ctx) => {
      const directiveIdx = args.findIndex((a) => a.toLowerCase() === '-directive');
      const directive = directiveIdx >= 0 ? args[directiveIdx + 1] : 'Default';
      this.activeRun = 'impl_1';
      this.print(`INFO: [Vivado_Tcl 4-395] Running opt_design (-directive ${directive}) on xc7a35tcpg236-1...`, 'info');
      const out = await this._invokeHandler(
        ['opt_design', 'onOptDesign', 'onRunImplementation', 'runImplementation'],
        { step: 'opt_design', directive, args, cmdLine: `opt_design ${ctx.rawArgs}`.trim() }
      );
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      this.print(
        `INFO: [Opt 31-138] Pushed 0 inverter(s) to 0 load pin(s). Active primitives: ${m.utilization.lut} LUTs, ${m.utilization.ff} FFs.\nopt_design completed successfully.`,
        'success'
      );
      return out ?? 'opt_design: ok';
    });

    bind('place_design', async (args, ctx) => {
      const directiveIdx = args.findIndex((a) => a.toLowerCase() === '-directive');
      const directive = directiveIdx >= 0 ? args[directiveIdx + 1] : 'Default';
      this.activeRun = 'impl_1';
      this.print(`INFO: [Place 30-611] Running Artix-7 slice placer (-directive ${directive}) for xc7a35tcpg236-1...`, 'info');
      const out = await this._invokeHandler(
        ['place_design', 'onPlaceDesign', 'onRunImplementation', 'runImplementation'],
        { step: 'place_design', directive, args, cmdLine: `place_design ${ctx.rawArgs}`.trim() }
      );
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      this.print(
        `INFO: [Place 30-746] Post-Placement WNS = ${m.timing.wns.toFixed(3)} ns, Est. Fmax = ${m.timing.fmaxMhz.toFixed(2)} MHz.\nplace_design completed successfully.`,
        'success'
      );
      return out ?? 'place_design: ok';
    });

    bind('phys_opt_design', async (args, ctx) => {
      const directiveIdx = args.findIndex((a) => a.toLowerCase() === '-directive');
      const directive = directiveIdx >= 0 ? args[directiveIdx + 1] : 'Explore';
      this.activeRun = 'impl_1';
      this.print(`INFO: [Physopt 32-662] Running physical timing optimization (-directive ${directive})...`, 'info');
      const out = await this._invokeHandler(
        ['phys_opt_design', 'onPhysOptDesign'],
        { step: 'phys_opt_design', directive, args, cmdLine: `phys_opt_design ${ctx.rawArgs}`.trim() }
      );
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      this.print(
        `INFO: [Physopt 32-619] Estimated Timing Summary | WNS=${m.timing.wns.toFixed(3)} ns | TNS=${m.timing.tns.toFixed(3)} ns | WHS=${m.timing.whs.toFixed(3)} ns.\nphys_opt_design completed successfully.`,
        'success'
      );
      return out ?? 'phys_opt_design: ok';
    });

    bind('route_design', async (args, ctx) => {
      const directiveIdx = args.findIndex((a) => a.toLowerCase() === '-directive');
      const directive = directiveIdx >= 0 ? args[directiveIdx + 1] : 'Default';
      this.activeRun = 'impl_1';
      this.print(`INFO: [Route 35-254] Running Artix-7 interconnect router (-directive ${directive})...`, 'info');
      const out = await this._invokeHandler(
        ['route_design', 'onRouteDesign', 'onRunImplementation', 'runImplementation'],
        { step: 'route_design', directive, args, cmdLine: `route_design ${ctx.rawArgs}`.trim() }
      );
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      this.print(
        `INFO: [Route 35-16] Router Completed Successfully — 0 Unrouted Nets | WNS=${m.timing.wns.toFixed(3)} ns | Fmax=${m.timing.fmaxMhz.toFixed(2)} MHz.`,
        'success'
      );
      return out ?? 'route_design: ok';
    });

    bind('launch_runs', async (args, ctx) => {
      const runName = (args.find((a) => !a.startsWith('-')) || 'synth_1').toLowerCase();
      const toStepIdx = args.findIndex((a) => a.toLowerCase() === '-to_step');
      const toStep = toStepIdx >= 0 ? String(args[toStepIdx + 1] || '').toLowerCase() : '';
      const toBitstream = toStep === 'write_bitstream';
      const cmdLine = `launch_runs ${ctx.rawArgs}`.trim();

      if (runName === 'synth_1') {
        this.activeRun = 'synth_1';
        this.print(`[Vivado 12-4756] Launching synthesis run 'synth_1' on part xc7a35tcpg236-1...`, 'info');
        const out = await this._invokeHandler(
          ['launch_runs', 'synth_design', 'onSynthDesign', 'runSynthesis', 'onRunSynthesis'],
          { run: 'synth_1', toStep: null, cmdLine }
        );
        this.print(`[Vivado 12-4757] Run 'synth_1' finished.`, 'success');
        return out ?? 'synth_1: complete';
      }
      if (runName === 'impl_1') {
        this.activeRun = 'impl_1';
        if (toBitstream) {
          this.print(`[Vivado 12-4756] Launching 'impl_1' through step 'write_bitstream'...`, 'info');
          const out = await this._invokeHandler(
            ['write_bitstream', 'onGenerateBitstream', 'generateBitstream', 'launch_runs', 'onRunImplementation', 'runImplementation'],
            { run: 'impl_1', toStep: 'write_bitstream', cmdLine }
          );
          this.print(`[Vivado 12-1842] Bitstream generation completed for Digilent Basys 3 (xc7a35tcpg236-1).`, 'success');
          return out ?? 'write_bitstream: complete';
        }
        this.print(`[Vivado 12-4756] Launching implementation run 'impl_1'...`, 'info');
        const out = await this._invokeHandler(
          ['onRunImplementation', 'runImplementation', 'launch_runs'],
          { run: 'impl_1', toStep: 'route_design', cmdLine }
        );
        this.print(`[Vivado 12-4757] Implementation run 'impl_1' routed cleanly.`, 'success');
        return out ?? 'impl_1: complete';
      }
      this.print(`ERROR: [Vivado 12-172] Unknown design run '${runName}'. Expected 'synth_1' or 'impl_1'.`, 'error');
      return '';
    });

    bind('wait_on_run', async (args) => {
      const runName = args[0] || this.activeRun || 'synth_1';
      await this._invokeHandler(['wait_on_run', 'onWaitOnRun'], { run: runName });
      this.print(`INFO: [Vivado 12-4757] wait_on_run '${runName}' completed cleanly (Status: 100% Complete).`, 'success');
      return runName;
    });

    bind('open_run', async (args) => {
      const runName = args.find((a) => !a.startsWith('-')) || this.activeRun || 'synth_1';
      this.activeRun = runName;
      await this._invokeHandler(['open_run', 'onOpenRun'], { run: runName });
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      this.print(
        `INFO: [Designutils 20-3303] Opened design run '${runName}' — Top: ${m.topModule}, Part: ${m.part} (${m.utilization.lut} LUTs, ${m.utilization.ff} FFs).`,
        'success'
      );
      return runName;
    });

    bind('write_bitstream', async (args, ctx) => {
      this.print(`[Vivado 12-1841] Writing configuration bitstream for xc7a35tcpg236-1...`, 'info');
      const out = await this._invokeHandler(
        ['write_bitstream', 'onGenerateBitstream', 'generateBitstream'],
        { args, cmdLine: `write_bitstream ${ctx.rawArgs}`.trim() }
      );
      this.print(`[Vivado 12-1842] write_bitstream completed.`, 'success');
      return out ?? 'write_bitstream: ok';
    });

    bind('reset_run', async (args, ctx) => {
      const runName = args[0] || 'synth_1';
      this.print(`[Vivado 12-1017] Resetting design run '${runName}'...`, 'info');
      const out = await this._invokeHandler(
        ['reset_run', 'onResetRun', 'resetRun'],
        { run: runName, cmdLine: `reset_run ${ctx.rawArgs}`.trim() }
      );
      this.print(`Run '${runName}' reset cleanly.`, 'success');
      return out ?? `${runName}: reset`;
    });

    bind('launch_simulation', async (args, ctx) => {
      this.print(`[USF-XSim-2] Launching IEEE-1364 Behavioral Simulation...`, 'info');
      const out = await this._invokeHandler(
        ['launch_simulation', 'run', 'onRunSimulation', 'runSimulation'],
        { mode: 'launch', args, cmdLine: `launch_simulation ${ctx.rawArgs}`.trim() }
      );
      this.print(`[USF-XSim-96] Simulation run finished.`, 'success');
      return out ?? 'simulation: ok';
    });

    bind('run', async (args, ctx) => {
      const mode = args[0] || 'all';
      if (!/^(all|\d+)/i.test(mode)) {
        this.print(`ERROR: [USF-XSim-62] Expected 'run all' or 'run <time> ns'.`, 'error');
        return '';
      }
      this.print(`[USF-XSim-2] Running Behavioral Simulation (${args.join(' ') || 'all'})...`, 'info');
      const out = await this._invokeHandler(
        ['run', 'launch_simulation', 'onRunSimulation', 'runSimulation'],
        { mode, args, cmdLine: `run ${ctx.rawArgs}`.trim() }
      );
      this.print(`[USF-XSim-96] Simulation run finished.`, 'success');
      return out ?? 'simulation: ok';
    });

    bind('restart', async (args, ctx) => {
      await this._invokeHandler(['restart', 'onRestartSimulation'], { args, cmdLine: `restart ${ctx.rawArgs}`.trim() });
      this.print(`INFO: [Simulator 45-101] Simulation time reset to 0 ns.`, 'info');
      return '0 ns';
    });

    bind('add_force', async (args, ctx) => {
      const sig = args[0] || '';
      if (!sig) {
        this.print(`ERROR: [Simulator 45-102] Usage: add_force {<signal>} [-radix hex|bin|dec] {<value>}`, 'error');
        return '';
      }
      await this._invokeHandler(['add_force', 'onAddForce'], { signal: sig, args, cmdLine: `add_force ${ctx.rawArgs}`.trim() });
      this.print(`INFO: [Simulator 45-102] Applied signal force: add_force ${args.join(' ')}`, 'success');
      return sig;
    });

    bind('read_verilog', async (args) => {
      const file = args[args.length - 1] || '';
      if (!file) {
        this.print(`ERROR: [Vivado 12-172] Usage: read_verilog <file.v>`, 'error');
        return '';
      }
      const content = await this._readProjectOrExternalFile(file);
      await this._invokeHandler(['read_verilog', 'onReadVerilog'], { file, content });
      if (content != null) {
        const lines = content.split(/\r?\n/).length;
        this.print(`INFO: [Synth 8-6157] Read Verilog source '${file}' (${lines} lines).`, 'success');
      } else {
        this.print(`INFO: [Synth 8-6157] Registered Verilog source '${file}'.`, 'info');
      }
      return file;
    });

    bind('read_xdc', async (args, ctx) => {
      const file = args[args.length - 1] || '';
      if (!file) {
        this.print(`ERROR: [Vivado 12-172] Usage: read_xdc <file.xdc>`, 'error');
        return '';
      }
      const content = await this._readProjectOrExternalFile(file);
      await this._invokeHandler(['read_xdc', 'onReadXdc'], { file, content });
      if (typeof content === 'string') {
        this.print(`INFO: [Constraints 18-483] Parsing XDC constraints from '${file}'...`, 'info');
        await this.interpreter.evalScript(content, { depth: (ctx.depth || 0) + 1 });
        this.print(`INFO: [Constraints 18-484] Finished applying constraints from '${file}'.`, 'success');
      } else {
        this.print(`WARNING: [Constraints 18-5210] XDC file '${file}' not found in project sources.`, 'warn');
      }
      return file;
    });

    bind('open_hw_manager', async (args, ctx) => {
      this.print(`[Labtools 27-2285] Opening Vivado Virtual Hardware Manager...`, 'info');
      const out = await this._invokeHandler(
        ['open_hw_manager', 'onOpenHwManager', 'openHwManager'],
        { cmdLine: `open_hw_manager ${ctx.rawArgs}`.trim() }
      );
      this.print(`Virtual Digilent Basys 3 Hardware Manager ready.`, 'success');
      return out ?? 'hw_manager: open';
    });

    bind('connect_hw_server', async (args, ctx) => {
      this.hwConnected = true;
      const msg = `INFO: [Labtools 27-2285] Connecting to hw_server url TCP:localhost:3121\nINFO: [Labtools 27-2222] Connected to Virtual JTAG Server (Digilent USB-JTAG Cable 210183B3A).`;
      await this._invokeHandler(['connect_hw_server', 'onConnectHwServer'], { cmdLine: `connect_hw_server ${ctx.rawArgs}`.trim() });
      this.print(msg, 'success');
      return 'localhost:3121';
    });

    bind('open_hw_target', async (args, ctx) => {
      this.hwConnected = true;
      this.hwTargetOpened = true;
      const msg = `INFO: [Labtoolstcl 44-466] Opening hw_target localhost:3121/xilinx_tcf/Digilent/210183B3A\nINFO: [Labtools 27-1434] Device xc7a35t_0 (JTAG IDCODE 0x0362D093) detected on Digilent Basys 3.`;
      await this._invokeHandler(['open_hw_target', 'onOpenHwTarget'], { cmdLine: `open_hw_target ${ctx.rawArgs}`.trim() });
      this.print(msg, 'success');
      return 'xc7a35t_0';
    });

    bind('program_hw_devices', async (args, ctx) => {
      this.hwConnected = true;
      this.hwTargetOpened = true;
      this.print(`INFO: [Labtools 27-3164] Programming device xc7a35t_0 (Digilent Basys 3)...`, 'info');
      const out = await this._invokeHandler(
        ['program_hw_devices', 'onProgramDevice', 'programDevice', 'onGenerateBitstream', 'onOpenHwManager'],
        { device: 'xc7a35t_0', cmdLine: `program_hw_devices ${ctx.rawArgs}`.trim() }
      );
      this.print(`INFO: [Labtools 27-3166] End of startup status: HIGH (DONE LED = ON). Basys 3 running @ 100.000 MHz!`, 'success');
      return out ?? 'xc7a35t_0: programmed';
    });

    bind('refresh_hw_device', async (args, ctx) => {
      this.hwConnected = true;
      this.hwTargetOpened = true;
      await this._invokeHandler(['refresh_hw_device', 'onRefreshHwDevice'], { device: args[0] || 'xc7a35t_0', cmdLine: `refresh_hw_device ${ctx.rawArgs}`.trim() });
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      const msg = `INFO: [Labtools 27-2302] Device xc7a35t_0 (JTAG IDCODE 0x0362D093) refreshed | DONE=1 | VCCINT=1.002V | Temp=${m.power.junctionTempC.toFixed(1)} °C.`;
      this.print(msg, 'success');
      return 'xc7a35t_0';
    });

    bind('run_hw_ila', async (args, ctx) => {
      const ilaName = args.find((a) => !a.startsWith('-')) || 'hw_ila_1';
      await this._invokeHandler(['run_hw_ila', 'onRunHwIla'], { ila: ilaName, args, cmdLine: `run_hw_ila ${ctx.rawArgs}`.trim() });
      const msg = `INFO: [Labtools 27-1964] Virtual ILA core '${ilaName}' armed on xc7a35t_0 @ 100.000 MHz.\nINFO: [Labtools 27-1965] Trigger captured (1024 samples uploaded to Waveform Viewer).`;
      this.print(msg, 'success');
      return ilaName;
    });

    bind('report_utilization', () => {
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      const u = m.utilization;
      const row = (name, used, avail) => {
        const pct = avail > 0 ? ((used / avail) * 100).toFixed(2) : '0.00';
        return `| ${name.padEnd(28)} | ${String(used).padStart(7)} | ${String(avail).padStart(9)} | ${pct.padStart(7)}% |`;
      };
      const sep = '+------------------------------+---------+-----------+----------+';
      const table = [
        `Copyright 1986-2025 AMD, Inc. All Rights Reserved.`,
        `-----------------------------------------------------------------------------------------`,
        `| Tool Version : Vivado v.2025.2 Web Edition                                            |`,
        `| Design       : ${m.topModule.padEnd(24)} Part : ${m.part.padEnd(31)} |`,
        `-----------------------------------------------------------------------------------------`,
        `1. Summary Utilization (${m.part})`,
        sep,
        '| Site Type                    |    Used | Available |    Util% |',
        sep,
        row('Slice LUTs', u.lut, u.maxLut),
        row('Slice Registers (Flip-Flops)', u.ff, u.maxFf),
        row('CARRY4 Fast Carry Chains', u.carry4, u.maxCarry4),
        row('F7/F8 Muxes (MUXF7/MUXF8)', u.muxf7 + u.muxf8, u.maxMux),
        row('Block RAM Tile (RAMB36/18)', u.bram, u.maxBram),
        row('DSP Slices (DSP48E1)', u.dsp, u.maxDsp),
        row('Bonded IOB', u.iob, u.maxIo),
        row('Global Clock Buffers (BUFG)', u.bufg, u.maxBufg),
        sep,
      ].join('\n');
      this.print(table, 'table');
      return table;
    });

    bind('report_timing_summary', () => {
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      const t = m.timing;
      const statusStr = t.wns >= 0 && t.whs >= 0
        ? 'All user specified timing constraints are met.'
        : 'TIMING VIOLATION: One or more timing constraints are NOT met!';
      const table = [
        `Timing Summary Report — Part: ${m.part} (Speed Grade -1)`,
        `Clock Domain: sys_clk_pin (Pin W5) | Target: ${t.targetClockMhz.toFixed(3)} MHz (${t.periodNs.toFixed(3)} ns)`,
        `+--------------+--------------+--------------+--------------+-----------------+--------------+`,
        `|     WNS (ns) |     TNS (ns) |     WHS (ns) |     THS (ns) |  Est. Fmax(MHz) | Logic Levels |`,
        `+--------------+--------------+--------------+--------------+-----------------+--------------+`,
        `| ${t.wns.toFixed(3).padStart(12)} | ${t.tns.toFixed(3).padStart(12)} | ${t.whs.toFixed(3).padStart(12)} | ${t.ths.toFixed(3).padStart(12)} | ${t.fmaxMhz.toFixed(2).padStart(15)} | ${String(t.logicLevels).padStart(12)} |`,
        `+--------------+--------------+--------------+--------------+-----------------+--------------+`,
        statusStr,
      ].join('\n');
      this.print(table, t.wns >= 0 ? 'table' : 'warn');
      return table;
    });

    bind('report_methodology', () => {
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      const clocks = this._getAllClocksMeta();
      const findings = [];

      const hasInputDelay = this.timingConstraints.some((c) => c.type === 'set_input_delay');
      const hasOutputDelay = this.timingConstraints.some((c) => c.type === 'set_output_delay');
      const hasClock = clocks.length > 0;

      if (!hasClock && m.utilization.ff > 0) {
        findings.push({ rule: 'TIMING-17', sev: 'Critical Warning', count: 1, desc: 'Non-clocked sequential cell(s) detected (missing create_clock).' });
      }
      if (!hasInputDelay || !hasOutputDelay) {
        findings.push({ rule: 'TIMING-18', sev: 'Warning', count: 1, desc: 'Missing input or output delay constraint relative to primary clock.' });
      }
      for (const item of m.drc) {
        findings.push({
          rule: item.id || 'METH-1',
          sev: item.severity || 'Warning',
          count: 1,
          desc: item.message,
        });
      }

      const sep = '+------------+------------------+-------+--------------------------------------------------------------+';
      const lines = [
        `Vivado Methodology Report — Design: ${m.topModule} | Part: ${m.part}`,
        sep,
        '| Rule       | Severity         | Count | Description                                                  |',
        sep,
      ];
      if (findings.length === 0) {
        lines.push(`| PASS       | Info             |     0 | 0 Methodology violations detected.                           |`);
      } else {
        for (const f of findings) {
          lines.push(
            `| ${String(f.rule).slice(0, 10).padEnd(10)} | ${String(f.sev).slice(0, 16).padEnd(16)} | ${String(f.count).padStart(5)} | ${String(f.desc).slice(0, 60).padEnd(60)} |`
          );
        }
      }
      lines.push(sep);
      const out = lines.join('\n');
      this.print(out, findings.some((f) => /error|critical/i.test(f.sev)) ? 'warn' : 'table');
      return out;
    });

    bind('report_clock_interaction', () => {
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      const clocks = this._getAllClocksMeta();
      const sep = '+--------------------+--------------------+------------+--------------+------------------------+';
      const lines = [
        `Clock Interaction Report — Design: ${m.topModule} | Part: ${m.part}`,
        sep,
        '| Source Clock       | Destination Clock  | WNS (ns)   | Period (ns)  | Path Classification    |',
        sep,
      ];
      for (const src of clocks) {
        for (const dst of clocks) {
          const same = src.name === dst.name;
          const isAsync = !same && this.timingConstraints.some((c) => c.type === 'set_clock_groups' || c.type === 'set_false_path');
          const cls = same
            ? 'Timed (Intra-Clock)'
            : isAsync
              ? 'User Ignored (Async)'
              : 'Timed (Inter-Clock)';
          const wnsVal = same ? m.timing.wns.toFixed(3) : isAsync ? 'N/A' : Math.min(src.periodNs, dst.periodNs).toFixed(3);
          lines.push(
            `| ${src.name.slice(0, 18).padEnd(18)} | ${dst.name.slice(0, 18).padEnd(18)} | ${String(wnsVal).padStart(10)} | ${dst.periodNs.toFixed(3).padStart(12)} | ${cls.padEnd(22)} |`
          );
        }
      }
      lines.push(sep);
      const out = lines.join('\n');
      this.print(out, 'table');
      return out;
    });

    bind('report_drc', () => {
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      const lines = [
        `DRC Report — Target: ${m.part} (${m.drc.length} finding(s))`,
        `--------------------------------------------------------------------------------`,
      ];
      if (m.drc.length === 0) {
        lines.push(`INFO: [Vivado_Tcl 4-198] DRC finished with 0 Errors, 0 Warnings.`);
      } else {
        for (const item of m.drc) {
          lines.push(`${(item.severity || 'WARNING').padEnd(16)} [${item.id || 'DRC-1'}] ${item.message}`);
        }
      }
      const out = lines.join('\n');
      this.print(out, m.drc.some((d) => d.severity === 'ERROR') ? 'warn' : 'table');
      return out;
    });

    bind('report_power', () => {
      const { synthesisResult, topPorts, xdcText } = this._resolveDesignState();
      const m = extractReportMetrics(synthesisResult, topPorts, xdcText);
      const p = m.power;
      const out = [
        `Power Analysis Report — Part: ${m.part} (Package cpg236)`,
        `+------------------------------------+--------------+`,
        `| On-Chip Power Component            |    Power (W) |`,
        `+------------------------------------+--------------+`,
        `| Total On-Chip Power                | ${p.totalW.toFixed(3).padStart(10)} W |`,
        `|   Dynamic Power                    | ${p.dynamicW.toFixed(3).padStart(10)} W |`,
        `|     Clocks                         | ${p.clocksW.toFixed(4).padStart(10)} W |`,
        `|     Slice Logic                    | ${p.logicW.toFixed(4).padStart(10)} W |`,
        `|     Signals & Interconnect         | ${p.signalsW.toFixed(4).padStart(10)} W |`,
        `|     BRAM / DSP                     | ${p.bramDspW.toFixed(4).padStart(10)} W |`,
        `|     I/O (LVCMOS33)                 | ${p.ioW.toFixed(4).padStart(10)} W |`,
        `|   Device Static Power (Artix-7)    | ${p.staticW.toFixed(3).padStart(10)} W |`,
        `| Junction Temperature Estimate      | ${p.junctionTempC.toFixed(1).padStart(9)} °C |`,
        `+------------------------------------+--------------+`,
      ].join('\n');
      this.print(out, 'table');
      return out;
    });

    bind('get_ports', async (args, ctx) => {
      const customFn = this.commandHandlers?.get_ports;
      if (typeof customFn === 'function') {
        const customRes = await customFn(args);
        if (!ctx.isSubcommand) {
          const formatted = Array.isArray(customRes) ? customRes.join(' ') : String(customRes ?? '');
          this.print(formatted || '(empty list)', 'info');
        }
        return customRes;
      }

      const rawPattern = this._extractPatternArg(args, '*');
      const regex = tclGlobToRegExp(rawPattern, true);
      const items = this._getScalarPortsInfo().map((s) => s.portBit);
      let filtered = items.filter((it) => regex.test(it));

      // Allow pre-synthesis exact port specification inside [get_ports clk] for set_property / create_clock
      if (filtered.length === 0 && ctx.isSubcommand && rawPattern && !/[*?]/.test(rawPattern)) {
        filtered = [rawPattern];
      }
      if (!ctx.isSubcommand) {
        this.print(filtered.length > 0 ? filtered.join(' ') : '(no matching ports)', 'info');
      }
      return filtered;
    });

    bind('get_cells', async (args, ctx) => {
      const customFn = this.commandHandlers?.get_cells;
      if (typeof customFn === 'function') {
        const customRes = await customFn(args);
        if (!ctx.isSubcommand) {
          this.print(Array.isArray(customRes) ? customRes.join(' ') || '(empty list)' : String(customRes ?? ''), 'info');
        }
        return customRes;
      }
      const rawPattern = this._extractPatternArg(args, '*');
      const regex = tclGlobToRegExp(rawPattern, true);
      const mod = this._getActiveNetlistModule();
      const items = mod?.cells ? Object.keys(mod.cells).map((k) => k.replace(/^\\/, '')) : [];
      const filtered = items.filter((it) => regex.test(it));
      if (!ctx.isSubcommand) {
        this.print(filtered.length > 0 ? filtered.join(' ') : '(no matching cells)', 'info');
      }
      return filtered;
    });

    bind('get_nets', async (args, ctx) => {
      const customFn = this.commandHandlers?.get_nets;
      if (typeof customFn === 'function') {
        const customRes = await customFn(args);
        if (!ctx.isSubcommand) {
          this.print(Array.isArray(customRes) ? customRes.join(' ') || '(empty list)' : String(customRes ?? ''), 'info');
        }
        return customRes;
      }
      const rawPattern = this._extractPatternArg(args, '*');
      const regex = tclGlobToRegExp(rawPattern, true);
      const mod = this._getActiveNetlistModule();
      const items = mod?.netnames ? Object.keys(mod.netnames).map((k) => k.replace(/^\\/, '')) : [];
      const filtered = items.filter((it) => regex.test(it));
      if (!ctx.isSubcommand) {
        this.print(filtered.length > 0 ? filtered.join(' ') : '(no matching nets)', 'info');
      }
      return filtered;
    });

    bind('get_pins', async (args, ctx) => {
      const customFn = this.commandHandlers?.get_pins;
      if (typeof customFn === 'function') {
        const customRes = await customFn(args);
        if (!ctx.isSubcommand) {
          this.print(Array.isArray(customRes) ? customRes.join(' ') || '(empty list)' : String(customRes ?? ''), 'info');
        }
        return customRes;
      }
      const rawPattern = this._extractPatternArg(args, '*');
      const regex = tclGlobToRegExp(rawPattern, true);
      const mod = this._getActiveNetlistModule();
      const pins = [];
      if (mod?.cells) {
        for (const [cellKey, cell] of Object.entries(mod.cells)) {
          const cleanCell = cellKey.replace(/^\\/, '');
          const conns = cell?.connections || cell?.port_directions || {};
          for (const pinName of Object.keys(conns)) {
            pins.push(`${cleanCell}/${pinName}`);
          }
        }
      }
      const filtered = pins.filter((p) => regex.test(p));
      if (!ctx.isSubcommand) {
        this.print(filtered.length > 0 ? filtered.join(' ') : '(no matching pins)', 'info');
      }
      return filtered;
    });

    bind('get_clocks', (args, ctx) => {
      const rawPattern = this._extractPatternArg(args, '*');
      const regex = tclGlobToRegExp(rawPattern, true);
      const filtered = this._getAllClocksMeta()
        .map((c) => c.name)
        .filter((name) => regex.test(name));
      if (!ctx.isSubcommand) {
        this.print(filtered.length > 0 ? filtered.join(' ') : '(no matching clocks)', 'info');
      }
      return filtered;
    });

    bind('all_inputs', (_args, ctx) => {
      const inputs = this._getScalarPortsInfo()
        .filter((s) => s.direction === 'IN' || s.direction === 'INOUT')
        .map((s) => s.portBit);
      if (!ctx.isSubcommand) {
        this.print(inputs.length > 0 ? inputs.join(' ') : '(no input ports)', 'info');
      }
      return inputs;
    });

    bind('all_outputs', (_args, ctx) => {
      const outputs = this._getScalarPortsInfo()
        .filter((s) => s.direction === 'OUT' || s.direction === 'INOUT')
        .map((s) => s.portBit);
      if (!ctx.isSubcommand) {
        this.print(outputs.length > 0 ? outputs.join(' ') : '(no output ports)', 'info');
      }
      return outputs;
    });

    bind('all_registers', (_args, ctx) => {
      const mod = this._getActiveNetlistModule();
      const regs = [];
      if (mod?.cells) {
        for (const [cellKey, cell] of Object.entries(mod.cells)) {
          const ctype = String(cell?.type || '').replace(/^\\/, '');
          if (/^(FD[RSCP]E|LDCE|\$dff|\$sdff|\$adff|\$dffe)/i.test(ctype)) {
            regs.push(cellKey.replace(/^\\/, ''));
          }
        }
      }
      if (!ctx.isSubcommand) {
        this.print(regs.length > 0 ? regs.join(' ') : '(no registers found)', 'info');
      }
      return regs;
    });

    bind('current_design', (_args, ctx) => {
      const { synthesisResult, state } = this._resolveDesignState();
      const name = synthesisResult?.topModule || state?.project?.topModule || this.activeRun || 'synth_1';
      if (!ctx.isSubcommand) this.print(name, 'info');
      return name;
    });

    bind('current_project', (_args, ctx) => {
      const { state } = this._resolveDesignState();
      const name = state?.project?.name || 'webverilog_basys3';
      if (!ctx.isSubcommand) this.print(name, 'info');
      return name;
    });

    bind('get_files', (args, ctx) => {
      const { state } = this._resolveDesignState();
      const rawPattern = this._extractPatternArg(args, '*');
      const regex = tclGlobToRegExp(rawPattern, true);
      const files = Array.isArray(state?.project?.files)
        ? state.project.files.map((f) => String(f?.path || '')).filter(Boolean)
        : [];
      const filtered = files.filter((fp) => regex.test(fp) || regex.test(fp.split('/').pop() || ''));
      if (!ctx.isSubcommand) {
        this.print(filtered.length > 0 ? filtered.join(' ') : '(no matching files)', 'info');
      }
      return filtered;
    });

    bind('create_clock', async (args) => {
      let name = 'sys_clk_pin';
      let periodNs = 10.0;
      let targetPort = 'clk';

      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-name' && i + 1 < args.length) { name = args[++i]; }
        else if (a === '-period' && i + 1 < args.length) { periodNs = Number(args[++i]) || 10.0; }
        else if (a === '-waveform' && i + 1 < args.length) { i++; }
        else if (a === '-add') { /* flag */ }
        else if (!a.startsWith('-')) {
          const ports = parseTclList(a);
          if (ports[0]) targetPort = ports[0];
        }
      }

      const clkSpec = { name, periodNs, port: targetPort, source: targetPort, generated: false };
      this.customClocks = [...this.customClocks.filter((c) => c.name !== name), clkSpec];

      const { xdcText } = this._resolveDesignState();
      let parsed = { ports: {}, clocks: [] };
      try {
        parsed = parseXdc(xdcText) || parsed;
      } catch {
        parsed = { ports: {}, clocks: [] };
      }
      const clocks = Array.isArray(parsed.clocks) ? parsed.clocks.filter((c) => c.name !== name) : [];
      clocks.push({ name, periodNs, port: targetPort });
      const updatedXdc = buildCleanXdcFallback(parsed.ports || {}, clocks);
      await this._invokeHandler(['onUpdateXdc', 'updateXdc'], updatedXdc);

      const freqMhz = (1000 / Math.max(0.001, periodNs)).toFixed(3);
      this.print(
        `INFO: [Constraints 18-5210] Created clock '${name}' on port '${targetPort}' (Period: ${periodNs.toFixed(3)} ns / ${freqMhz} MHz).`,
        'success'
      );
      return name;
    });

    bind('create_generated_clock', (args) => {
      let name = 'gen_clk';
      let source = 'sys_clk_pin';
      let divBy = 1;
      let mulBy = 1;
      let target = '';

      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-name' && i + 1 < args.length) name = args[++i];
        else if (a === '-source' && i + 1 < args.length) source = args[++i];
        else if (a === '-divide_by' && i + 1 < args.length) divBy = Math.max(1, Number(args[++i]) || 1);
        else if (a === '-multiply_by' && i + 1 < args.length) mulBy = Math.max(1, Number(args[++i]) || 1);
        else if (!a.startsWith('-')) target = a;
      }

      const parent = this._getAllClocksMeta().find((c) => c.name === source || c.port === source);
      const periodNs = ((parent?.periodNs || 10.0) * divBy) / mulBy;
      const clkSpec = { name, periodNs, port: target || source, source, generated: true };
      this.customClocks = [...this.customClocks.filter((c) => c.name !== name), clkSpec];

      this.print(
        `INFO: [Constraints 18-5210] Created generated clock '${name}' from '${source}' (Period: ${periodNs.toFixed(3)} ns).`,
        'success'
      );
      return name;
    });

    for (const timingCmd of ['set_false_path', 'set_input_delay', 'set_output_delay', 'set_multicycle_path', 'set_clock_groups']) {
      bind(timingCmd, (args) => {
        const entry = { type: timingCmd, args: [...args], text: `${timingCmd} ${args.join(' ')}`.trim() };
        this.timingConstraints.push(entry);
        this.print(`INFO: [Constraints 18-5210] Applied timing constraint: ${entry.text}`, 'info');
        return entry.text;
      });
    }

    bind('set_property', async (args) => {
      // Supports:
      //   set_property PACKAGE_PIN V17 [get_ports {sw[0]}]
      //   set_property IOSTANDARD LVCMOS33 [get_ports clk]
      //   set_property -dict { PACKAGE_PIN V17 IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
      //   set_property CFGBVS VCCO [current_design]
      //   foreach p [get_ports {led*}] { set_property IOSTANDARD LVCMOS33 $p }
      if (args.length < 3) {
        this.print(`ERROR: [Common 17-165] Usage: set_property PACKAGE_PIN <pin> [get_ports <port>]`, 'error');
        return '';
      }

      let newPin = null;
      let newStd = null;
      let targetArg = '';
      let extraProp = null;
      let extraVal = null;

      if (args[0].toLowerCase() === '-dict') {
        const dictTokens = parseTclList(args[1]);
        targetArg = args[2];
        for (let k = 0; k + 1 < dictTokens.length; k += 2) {
          const pName = dictTokens[k].toUpperCase();
          const pVal = dictTokens[k + 1].toUpperCase();
          if (pName === 'PACKAGE_PIN') newPin = pVal;
          else if (pName === 'IOSTANDARD') newStd = pVal;
          else {
            extraProp = pName;
            extraVal = pVal;
          }
        }
      } else {
        const propName = String(args[0] || '').toUpperCase();
        const propVal = String(args[1] || '').toUpperCase();
        targetArg = args[2];
        if (propName === 'PACKAGE_PIN') newPin = propVal;
        else if (propName === 'IOSTANDARD') newStd = propVal;
        else {
          extraProp = propName;
          extraVal = propVal;
        }
      }

      const targetPorts = parseTclList(targetArg).filter(Boolean);
      if (targetPorts.length === 0) {
        this.print(`ERROR: [Common 17-165] No target objects specified for set_property.`, 'error');
        return '';
      }

      if (extraProp && !newPin && !newStd) {
        const level = extraProp === 'CFGBVS' || extraProp === 'CONFIG_VOLTAGE' ? 'info' : 'warn';
        this.print(
          `${level === 'info' ? 'INFO' : 'WARNING'}: [Vivado 12-584] Property '${extraProp}=${extraVal}' acknowledged on '${targetPorts.join(' ')}'.`,
          level
        );
        return extraVal;
      }

      if (newPin && !lookupBasys3Pin(newPin)) {
        this.print(
          `WARNING: [DRC B3IO-1] Pin '${newPin}' is not a standard Digilent Basys 3 user peripheral pin.`,
          'warn'
        );
      }

      const { xdcText } = this._resolveDesignState();
      let parsed = { ports: {}, clocks: [] };
      try {
        parsed = parseXdc(xdcText) || parsed;
      } catch {
        parsed = { ports: {}, clocks: [] };
      }

      for (const targetPort of targetPorts) {
        const cur = parsed.ports[targetPort] || { pin: '', iostandard: 'LVCMOS33' };
        parsed.ports[targetPort] = {
          ...cur,
          pin: newPin ?? cur.pin,
          iostandard: newStd ?? cur.iostandard ?? 'LVCMOS33',
        };
      }

      const updatedXdc = buildCleanXdcFallback(parsed.ports, parsed.clocks);
      await this._invokeHandler(
        ['onUpdateXdc', 'updateXdc', 'set_property', 'onSetProperty'],
        updatedXdc
      );
      if (typeof this.commandHandlers?.onSetPortProperty === 'function') {
        for (const targetPort of targetPorts) {
          await this.commandHandlers.onSetPortProperty({
            port: targetPort,
            pin: newPin,
            iostandard: newStd,
            xdcText: updatedXdc,
          });
        }
      }

      const summary = targetPorts
        .map((tp) => `${tp} -> ${parsed.ports[tp].pin ? `PACKAGE_PIN=${parsed.ports[tp].pin} ` : ''}IOSTANDARD=${parsed.ports[tp].iostandard}`)
        .join(', ');
      this.print(`Updated basys3.xdc: ${summary}`, 'success');
      return updatedXdc;
    });

    return handlers;
  }

  async runScript(scriptText, label = 'script.tcl') {
    const raw = String(scriptText ?? '');
    const lineCount = raw.split(/\r?\n/).length;
    this.print(`# Executing Tcl script '${label}' (${lineCount} lines)...`, 'cmd');
    try {
      const result = await this.interpreter.evalScript(raw);
      this.print(`# Finished Tcl script '${label}'.`, 'success');
      return result;
    } catch (err) {
      const msg = `ERROR: [Vivado_Tcl 4-512] ${err?.message || String(err)}`;
      this.print(msg, 'error');
      return null;
    }
  }

  async execute(cmdLine) {
    const trimmed = String(cmdLine ?? '').trim();
    if (!trimmed) return '';

    if (this.history[this.history.length - 1] !== trimmed) {
      this.history.push(trimmed);
    }
    this.historyIndex = -1;
    this.draftInput = '';

    const isMultiLine = trimmed.includes('\n');
    this.print(isMultiLine ? `Vivado% <script (${trimmed.split(/\r?\n/).length} lines)>` : `Vivado% ${trimmed}`, 'cmd');

    if (!isMultiLine && trimmed.startsWith('#')) return '';

    const printsBefore = this._printCount;
    try {
      const result = await this.interpreter.evalScript(trimmed);
      if (!isMultiLine && this._printCount === printsBefore && result !== '' && result != null) {
        this.print(String(result), 'info');
      }
      return result;
    } catch (err) {
      const msg = `ERROR: [Vivado_Tcl 4-512] ${err?.message || String(err)}`;
      this.print(msg, 'error');
      return null;
    }
  }
}

/* ============================================================================
 * 3. renderReportsPanel(containerEl, synthesisResult)
 * ============================================================================ */

const DRC_FIX_HINTS = {
  'UCIO-1': 'Open I/O Planning and click "Auto-Assign Basys 3 Pins", or add `set_property PACKAGE_PIN <pin> [get_ports <port>]` in basys3.xdc.',
  'NSTD-1': 'Specify `set_property IOSTANDARD LVCMOS33 [get_ports <port>]` in basys3.xdc (all Digilent Basys 3 banks use 3.3V VCCO).',
  'B3IO-1': 'Ensure each design port maps to a unique, valid Digilent Basys 3 user I/O ball on xc7a35tcpg236-1.',
  'TIMING-17': 'Add `create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports {clk}]` for the 100 MHz W5 clock.',
  'Synth 8-327': 'Assign default values at the top of every `always @(*)` combinational block or cover every branch in `if`/`case` statements to prevent inferred latches.',
};

export function renderReportsPanel(containerEl, synthesisResult) {
  if (!containerEl || typeof document === 'undefined') return;
  ensurePinTclStyles();

  if (!synthesisResult) {
    containerEl.innerHTML = `
      <div class="vrpt-root" style="align-items:center;justify-content:center;padding:24px;text-align:center;color:var(--vpp-text-sec);">
        <div>
          <div style="font-size:14px;font-weight:700;color:var(--vpp-text);margin-bottom:6px;">No Synthesis Engineering Reports Available Yet</div>
          <div>Run <strong>Synthesis (<code>synth_1</code>)</strong> from the Flow Navigator or Tcl Console (<code>launch_runs synth_1</code>) to generate Artix-7 Utilization, STA Timing, DRC, and Power reports.</div>
        </div>
      </div>
    `;
    return;
  }

  const m = extractReportMetrics(synthesisResult);
  let activeTab = containerEl.dataset.activeReportTab || 'utilization';

  const renderTabBody = () => {
    if (activeTab === 'utilization') {
      const u = m.utilization;
      const rows = [
        ['Slice LUTs', u.lut, u.maxLut, 'Logic & Distributed LUT6/LUT5'],
        ['Slice Registers (Flip-Flops)', u.ff, u.maxFf, 'FDRE / FDCE / FDSE / FDPE'],
        ['CARRY4 Fast Carry Chains', u.carry4, u.maxCarry4, '4-bit Lookahead Arithmetic Carry'],
        ['MUXF7 / MUXF8 Wide Muxes', u.muxf7 + u.muxf8, u.maxMux, `MUXF7: ${u.muxf7}, MUXF8: ${u.muxf8}`],
        ['Block RAM Tiles (36Kb eq.)', u.bram, u.maxBram, 'RAMB18E1 / RAMB36E1'],
        ['DSP48E1 Slices', u.dsp, u.maxDsp, '25×18 Multiplier-Accumulator'],
        ['Bonded IOB', u.iob, u.maxIo, '3.3V LVCMOS33 Package Pads'],
        ['Global Clock Buffers (BUFG)', u.bufg, u.maxBufg, 'Low-skew Clock Distribution'],
      ];

      const primEntries = Object.entries(u.primitives).sort((a, b) => b[1] - a[1]);

      return `
        <div style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
          <strong>Utilization Report (synth_1) — ${escapeHtml(m.part)} (Top: <code>${escapeHtml(m.topModule)}</code>)</strong>
          <span style="color:var(--vpp-text-muted);font-size:11px;">Engine: ${escapeHtml(m.engine)}</span>
        </div>
        <div class="vrpt-cards">
          <div class="vrpt-card">
            <div class="vrpt-card-label">Slice LUTs</div>
            <div class="vrpt-card-val">${u.lut.toLocaleString()} <span style="font-size:11px;color:var(--vpp-text-muted);">/ 20,800 (${((u.lut / u.maxLut) * 100).toFixed(2)}%)</span></div>
          </div>
          <div class="vrpt-card">
            <div class="vrpt-card-label">Flip-Flops</div>
            <div class="vrpt-card-val">${u.ff.toLocaleString()} <span style="font-size:11px;color:var(--vpp-text-muted);">/ 41,600 (${((u.ff / u.maxFf) * 100).toFixed(2)}%)</span></div>
          </div>
          <div class="vrpt-card">
            <div class="vrpt-card-label">Block RAM / DSP48E1</div>
            <div class="vrpt-card-val">${u.bram} / 50 · ${u.dsp} / 90</div>
          </div>
          <div class="vrpt-card">
            <div class="vrpt-card-label">Bonded IOB</div>
            <div class="vrpt-card-val">${u.iob} <span style="font-size:11px;color:var(--vpp-text-muted);">/ 106 (${((u.iob / u.maxIo) * 100).toFixed(1)}%)</span></div>
          </div>
        </div>

        <table class="vpp-table" style="margin-bottom:16px;">
          <thead>
            <tr>
              <th>Artix-7 Resource</th>
              <th>Used</th>
              <th>Available</th>
              <th>Utilization %</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(([label, used, avail, note]) => {
                const pct = avail > 0 ? (used / avail) * 100 : 0;
                const clamped = Math.min(100, pct);
                return `
                  <tr>
                    <td><strong>${escapeHtml(label)}</strong></td>
                    <td style="font-family:var(--font-mono,monospace);">${used.toLocaleString()}</td>
                    <td style="font-family:var(--viv-font-mono,monospace);color:var(--vpp-text-sec);">${avail.toLocaleString()}</td>
                    <td>
                      <span class="vrpt-bar-track"><span class="vrpt-bar-fill" style="width:${clamped.toFixed(1)}%;"></span></span>
                      <span style="font-family:var(--viv-font-mono,monospace);">${pct.toFixed(2)}%</span>
                    </td>
                    <td style="color:var(--vpp-text-sec);">${escapeHtml(note)}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>

        <strong>Instantiated Xilinx 7-Series Primitive Breakdown</strong>
        <table class="vpp-table" style="margin-top:6px;">
          <thead>
            <tr><th>Primitive Cell</th><th>Category</th><th>Instance Count</th></tr>
          </thead>
          <tbody>
            ${
              primEntries.length > 0
                ? primEntries
                    .map(([cell, cnt]) => {
                      const cat = /^LUT/i.test(cell)
                        ? 'LUT Logic'
                        : /^FD/i.test(cell)
                          ? 'Flop / Latch'
                          : /^CARRY/i.test(cell)
                            ? 'Carry Logic'
                            : /^MUXF/i.test(cell)
                              ? 'Multiplexer'
                              : /^RAMB/i.test(cell)
                                ? 'Block Memory'
                                : /^DSP/i.test(cell)
                                  ? 'DSP Slice'
                                  : /^BUF/i.test(cell)
                                    ? 'Clock Buffer'
                                    : 'I/O & Interconnect';
                      return `<tr><td><code>${escapeHtml(cell)}</code></td><td>${cat}</td><td style="font-family:var(--font-mono,monospace);">${cnt}</td></tr>`;
                    })
                    .join('')
                : '<tr><td colspan="3" style="color:var(--vpp-text-muted);">No technology primitives instantiated (empty or wire-through module).</td></tr>'
            }
          </tbody>
        </table>
      `;
    }

    if (activeTab === 'timing') {
      const t = m.timing;
      const timingMet = t.wns >= 0 && t.whs >= 0;
      return `
        <div style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
          <strong>Timing Summary Report (Static Timing Analysis — Speed Grade <code>-1</code>)</strong>
          <span class="vpp-status-pill ${timingMet ? 'ok' : 'err'}">
            ${timingMet ? '✓ All Timing Constraints Met' : '✗ Timing Slack Violation'}
          </span>
        </div>
        <div style="margin-bottom:12px;color:var(--vpp-text-sec);font-size:11.5px;">
          Target System Clock: <code>sys_clk_pin</code> on Pin <code>W5</code> — <strong>${t.targetClockMhz.toFixed(3)} MHz / ${t.periodNs.toFixed(3)} ns</strong>
        </div>

        <div class="vrpt-cards">
          <div class="vrpt-card">
            <div class="vrpt-card-label">WNS (Setup Slack)</div>
            <div class="vrpt-card-val" style="color:${t.wns >= 0 ? 'var(--vpp-ok)' : 'var(--vpp-err)'};">${t.wns >= 0 ? '+' : ''}${t.wns.toFixed(3)} ns</div>
          </div>
          <div class="vrpt-card">
            <div class="vrpt-card-label">TNS (Total Neg Slack)</div>
            <div class="vrpt-card-val">${t.tns.toFixed(3)} ns</div>
          </div>
          <div class="vrpt-card">
            <div class="vrpt-card-label">WHS / THS (Hold)</div>
            <div class="vrpt-card-val" style="color:var(--vpp-ok);">+${t.whs.toFixed(3)} / ${t.ths.toFixed(3)} ns</div>
          </div>
          <div class="vrpt-card">
            <div class="vrpt-card-label">Estimated Fmax</div>
            <div class="vrpt-card-val" style="color:var(--vpp-info);">${t.fmaxMhz.toFixed(2)} MHz</div>
          </div>
          <div class="vrpt-card">
            <div class="vrpt-card-label">Logic Levels</div>
            <div class="vrpt-card-val">${t.logicLevels}</div>
          </div>
        </div>

        <strong>Critical Path Cell-by-Cell Delay Breakdown (picoseconds)</strong>
        <table class="vpp-table" style="margin-top:6px;">
          <thead>
            <tr>
              <th>Hop</th>
              <th>Primitive / Stage</th>
              <th>Delay Mechanism</th>
              <th>Incr Delay (ps)</th>
              <th>Cumulative (ps)</th>
              <th>Net / Instance</th>
            </tr>
          </thead>
          <tbody>
            ${t.criticalPathSteps
              .map(
                (s) => `
                <tr>
                  <td>${s.step}</td>
                  <td><code>${escapeHtml(s.type)}</code></td>
                  <td>${escapeHtml(s.delayType)}</td>
                  <td style="font-family:var(--font-mono,monospace);">${s.delayPs} ps</td>
                  <td style="font-family:var(--font-mono,monospace);font-weight:600;">${s.accPs} ps</td>
                  <td style="font-family:var(--viv-font-mono,monospace);color:var(--vpp-link);">${escapeHtml(s.netOrCell)}</td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    if (activeTab === 'drc') {
      const groups = ['ERROR', 'CRITICAL WARNING', 'WARNING', 'INFO'];
      return `
        <div style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
          <strong>DRC &amp; Methodology Report — ${escapeHtml(m.part)}</strong>
          <span class="vpp-status-pill ${m.drc.some((d) => d.severity === 'ERROR' || d.severity === 'CRITICAL WARNING') ? 'err' : 'ok'}">
            ${m.drc.length} Total Violation(s) / Advisories
          </span>
        </div>
        ${
          m.drc.length === 0
            ? `<div class="vrpt-card" style="border-color:var(--vpp-ok-border);color:var(--vpp-ok);">
                ✓ 0 DRC / Methodology violations detected. All top-level I/O ports have valid Basys 3 PACKAGE_PIN &amp; LVCMOS33 constraints.
               </div>`
            : groups
                .map((sev) => {
                  const items = m.drc.filter((d) => String(d.severity || 'WARNING').toUpperCase() === sev);
                  if (items.length === 0) return '';
                  return `
                    <div style="margin-bottom:12px;">
                      <div style="font-weight:700;margin-bottom:5px;color:${sev.includes('ERROR') || sev.includes('CRITICAL') ? 'var(--vpp-err)' : sev === 'WARNING' ? 'var(--vpp-warn)' : 'var(--vpp-info)'};">
                        ${escapeHtml(sev)} (${items.length})
                      </div>
                      <table class="vpp-table">
                        <thead>
                          <tr><th style="width:120px;">Rule ID</th><th>Violation Details</th><th>Vivado Fix Hint</th></tr>
                        </thead>
                        <tbody>
                          ${items
                            .map((it) => {
                              const cleanId = String(it.id || 'DRC-1').replace(/^DRC\s+/i, '');
                              const hint = it.fixHint || DRC_FIX_HINTS[cleanId] || DRC_FIX_HINTS[it.id] || 'Review port constraints in basys3.xdc and RTL sensitivity lists.';
                              return `
                                <tr>
                                  <td><code>${escapeHtml(it.id || 'DRC-1')}</code></td>
                                  <td>${escapeHtml(it.message)}</td>
                                  <td style="color:var(--vpp-link);">${escapeHtml(hint)}</td>
                                </tr>
                              `;
                            })
                            .join('')}
                        </tbody>
                      </table>
                    </div>
                  `;
                })
                .join('')
        }
      `;
    }

    // Power Estimation Report
    const p = m.power;
    const dynPct = p.totalW > 0 ? (p.dynamicW / p.totalW) * 100 : 15;
    const statPct = Math.max(0, 100 - dynPct);
    return `
      <div style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
        <strong>Power Estimation Report (Vectorless Artix-7 Switching Activity @ 100 MHz)</strong>
        <span style="color:var(--vpp-text-muted);font-size:11px;">Ambient 25.0°C · CPG236 θJA = 4.8 °C/W</span>
      </div>

      <div class="vrpt-cards">
        <div class="vrpt-card">
          <div class="vrpt-card-label">Total On-Chip Power</div>
          <div class="vrpt-card-val" style="color:var(--vpp-ok);">${p.totalW.toFixed(3)} W</div>
        </div>
        <div class="vrpt-card">
          <div class="vrpt-card-label">Dynamic Power</div>
          <div class="vrpt-card-val" style="color:var(--vpp-info);">${p.dynamicW.toFixed(3)} W (${dynPct.toFixed(1)}%)</div>
        </div>
        <div class="vrpt-card">
          <div class="vrpt-card-label">Device Static</div>
          <div class="vrpt-card-val">${p.staticW.toFixed(3)} W (${statPct.toFixed(1)}%)</div>
        </div>
        <div class="vrpt-card">
          <div class="vrpt-card-label">Junction Temp Estimate</div>
          <div class="vrpt-card-val">${p.junctionTempC.toFixed(1)} °C</div>
        </div>
      </div>

      <div style="margin-bottom:14px;">
        <div style="height:14px;border-radius:6px;overflow:hidden;display:flex;border:1px solid var(--vpp-border);">
          <div style="width:${dynPct.toFixed(1)}%;background:#3b82f6;" title="Dynamic ${p.dynamicW.toFixed(3)} W"></div>
          <div style="width:${statPct.toFixed(1)}%;background:#64748b;" title="Device Static ${p.staticW.toFixed(3)} W"></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--vpp-text-sec);margin-top:4px;">
          <span>■ Dynamic: ${p.dynamicW.toFixed(3)} W</span>
          <span>■ Device Static (xc7a35t leakage): ${p.staticW.toFixed(3)} W</span>
        </div>
      </div>

      <table class="vpp-table">
        <thead>
          <tr><th>On-Chip Subsystem</th><th>Power (W)</th><th>Share of Total</th></tr>
        </thead>
        <tbody>
          ${[
            ['Clock Network (100 MHz BUFG)', p.clocksW],
            ['Slice Logic (LUT6 / CARRY4)', p.logicW],
            ['Signals & Routing Interconnect', p.signalsW],
            ['Block RAM & DSP48E1', p.bramDspW],
            ['LVCMOS33 User I/O Banks', p.ioW],
            ['Artix-7 Device Static Power', p.staticW],
          ]
            .map(([name, val]) => {
              const share = p.totalW > 0 ? ((val / p.totalW) * 100).toFixed(1) : '0.0';
              return `<tr><td>${escapeHtml(name)}</td><td style="font-family:var(--font-mono,monospace);">${val.toFixed(4)} W</td><td>${share}%</td></tr>`;
            })
            .join('')}
        </tbody>
      </table>
    `;
  };

  const paint = () => {
    containerEl.dataset.activeReportTab = activeTab;
    containerEl.innerHTML = `
      <div class="vrpt-root">
        <div class="vrpt-nav">
          <button type="button" class="vrpt-tab ${activeTab === 'utilization' ? 'active' : ''}" data-rpt-tab="utilization">1. Utilization Report (synth_1)</button>
          <button type="button" class="vrpt-tab ${activeTab === 'timing' ? 'active' : ''}" data-rpt-tab="timing">2. Timing Summary (STA)</button>
          <button type="button" class="vrpt-tab ${activeTab === 'drc' ? 'active' : ''}" data-rpt-tab="drc">3. DRC &amp; Methodology (${m.drc.length})</button>
          <button type="button" class="vrpt-tab ${activeTab === 'power' ? 'active' : ''}" data-rpt-tab="power">4. Power Estimation</button>
        </div>
        <div class="vrpt-body">
          ${renderTabBody()}
        </div>
      </div>
    `;
    containerEl.querySelectorAll('[data-rpt-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-rpt-tab') || 'utilization';
        paint();
      });
    });
  };

  paint();
}

/* ============================================================================
 * 4. openTemplatesModal(modalRoot, onInsertSnippet) — Language Templates
 * ============================================================================ */

function buildMasterBasys3XdcTemplate() {
  const lines = [
    '## ============================================================================',
    '## Official Digilent Basys 3 (xc7a35tcpg236-1) Master XDC Template',
    '## Clock: 100 MHz on W5 | All I/O Banks: 3.3V LVCMOS33',
    '## ============================================================================',
    'set_property CFGBVS VCCO [current_design]',
    'set_property CONFIG_VOLTAGE 3.3 [current_design]',
    '',
    '## 100 MHz System Clock',
    'set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports {clk}];',
    'create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports {clk}];',
    '',
  ];
  const pins = Array.isArray(BASYS3_PINS) ? BASYS3_PINS : [];
  let lastGroup = '';
  for (const p of pins) {
    if (p.pin === 'W5') continue;
    if (p.group !== lastGroup) {
      lines.push(`## Basys 3 ${p.group}${p.activeLow ? ' (Active-Low: 0 = ON)' : ''}`);
      lastGroup = p.group;
    }
    lines.push(
      `#set_property -dict { PACKAGE_PIN ${String(p.pin).padEnd(4)} IOSTANDARD ${p.iostandard || 'LVCMOS33'} } [get_ports {${p.canonicalPort}}]; # ${p.desc || p.role}`
    );
  }
  return lines.join('\n');
}

const VIVADO_LANGUAGE_TEMPLATES = [
  {
    id: 'clk_div',
    category: 'Clocking & Counters',
    title: 'Clock Divider & Tick Enable (100 MHz)',
    desc: 'Synthesizable 100 MHz prescaler producing both a single-cycle synchronous clock-enable pulse (recommended FPGA best practice) and a 50% duty square wave.',
    code: `// Digilent Basys 3 — 100 MHz Clock Divider & Synchronous Tick Enable
module clk_divider #(
    parameter integer DIVISOR = 100_000_000 // 100 MHz -> 1 Hz tick
) (
    input  wire clk,      // 100 MHz (Pin W5)
    input  wire rst,      // Active-high reset (e.g. btnC Pin U18)
    output reg  tick_en,  // 1-cycle synchronous enable pulse
    output reg  clk_div   // 50% duty divided clock
);
    reg [31:0] count_r = 32'd0;

    always @(posedge clk) begin
        if (rst) begin
            count_r <= 32'd0;
            tick_en <= 1'b0;
            clk_div <= 1'b0;
        end else if (count_r >= DIVISOR - 1) begin
            count_r <= 32'd0;
            tick_en <= 1'b1;
            clk_div <= 1'b0;
        end else begin
            count_r <= count_r + 32'd1;
            tick_en <= 1'b0;
            clk_div <= (count_r < (DIVISOR >> 1)) ? 1'b1 : 1'b0;
        end
    end
endmodule
`,
  },
  {
    id: 'sync_counter',
    category: 'Clocking & Counters',
    title: 'Synchronous Up/Down Loadable Counter',
    desc: 'Parameterized N-bit synchronous counter mapped cleanly to Artix-7 CARRY4 + FDRE slice primitives.',
    code: `// Parameterized Synchronous Up/Down Counter with Parallel Load
module sync_counter #(
    parameter integer WIDTH = 16
) (
    input  wire             clk,
    input  wire             rst,
    input  wire             en,
    input  wire             up_dn,   // 1 = count up, 0 = count down
    input  wire             load,
    input  wire [WIDTH-1:0] load_val,
    output reg  [WIDTH-1:0] q
);
    always @(posedge clk) begin
        if (rst)
            q <= {WIDTH{1'b0}};
        else if (load)
            q <= load_val;
        else if (en)
            q <= up_dn ? (q + 1'b1) : (q - 1'b1);
    end
endmodule
`,
  },
  {
    id: 'fsm_moore_mealy',
    category: 'State Machines',
    title: 'Moore / Mealy Finite State Machine (FSM)',
    desc: 'Clean 2-block synchronous state register + latch-free combinational next-state & output logic.',
    code: `// Clean Two-Process Moore + Mealy Finite State Machine
module controller_fsm (
    input  wire       clk,
    input  wire       rst,
    input  wire       start_i,
    input  wire       done_tick_i,
    output reg  [1:0] state_led_o, // Moore output (depends only on state)
    output reg        ack_pulse_o  // Mealy output (depends on state & input)
);
    localparam [1:0] S_IDLE = 2'd0,
                     S_RUN  = 2'd1,
                     S_DONE = 2'd2;

    reg [1:0] state_r = S_IDLE, state_next;

    // 1. Sequential State Register
    always @(posedge clk) begin
        if (rst) state_r <= S_IDLE;
        else     state_r <= state_next;
    end

    // 2. Latch-Free Combinational Next-State & Output Decode
    always @(*) begin
        state_next  = state_r;
        state_led_o = state_r;
        ack_pulse_o = 1'b0;

        case (state_r)
            S_IDLE: begin
                if (start_i) begin
                    ack_pulse_o = 1'b1; // Mealy immediate pulse
                    state_next  = S_RUN;
                end
            end
            S_RUN: begin
                if (done_tick_i) state_next = S_DONE;
            end
            S_DONE: begin
                if (!start_i) state_next = S_IDLE;
            end
            default: state_next = S_IDLE;
        endcase
    end
endmodule
`,
  },
  {
    id: 'debounce_2ff',
    category: 'Basys 3 I/O Interfaces',
    title: '2-FF Synchronizer + Mechanical Button Debouncer',
    desc: 'Eliminates metastability and filters mechanical contact bounce on Basys 3 tactile buttons (btnC/U/L/R/D).',
    code: `// 2-FF Metastability Synchronizer + Glitch-Free Button Debouncer (10 ms @ 100 MHz)
module button_debouncer #(
    parameter integer STABLE_CYCLES = 1_000_000 // 10 ms at 100 MHz
) (
    input  wire clk,
    input  wire rst,
    input  wire btn_async_i,
    output reg  btn_level_o,
    output wire btn_rise_o
);
    reg sync_0 = 1'b0, sync_1 = 1'b0;
    reg prev_level = 1'b0;
    reg [19:0] timer_r = 20'd0;

    always @(posedge clk) begin
        if (rst) begin
            sync_0      <= 1'b0;
            sync_1      <= 1'b0;
            btn_level_o <= 1'b0;
            prev_level  <= 1'b0;
            timer_r     <= 20'd0;
        end else begin
            sync_0     <= btn_async_i;
            sync_1     <= sync_0;
            prev_level <= btn_level_o;

            if (sync_1 == btn_level_o) begin
                timer_r <= 20'd0;
            end else if (timer_r >= STABLE_CYCLES - 1) begin
                btn_level_o <= sync_1;
                timer_r     <= 20'd0;
            end else begin
                timer_r <= timer_r + 20'd1;
            end
        end
    end

    assign btn_rise_o = btn_level_o & ~prev_level;
endmodule
`,
  },
  {
    id: 'seg7_mux',
    category: 'Basys 3 I/O Interfaces',
    title: '4-Digit Active-Low 7-Segment Multiplexer',
    desc: 'Drives Digilent Basys 3 common-anode 4-digit display (~763 Hz scan rate, active-low an[3:0] & seg[6:0]).',
    code: `// Digilent Basys 3 Active-Low 4-Digit Hexadecimal 7-Segment Multiplexer
module basys3_seg7_mux (
    input  wire        clk,        // 100 MHz (W5)
    input  wire        rst,
    input  wire [15:0] hex_in,     // 4 hex nibbles: [15:12]..[3:0]
    input  wire [3:0]  dp_active,  // 1 = turn ON decimal point for digit
    output reg  [6:0]  seg,        // Active-Low Cathodes CG..CA (U7..W7)
    output reg         dp,         // Active-Low Decimal Point (V7)
    output reg  [3:0]  an          // Active-Low Digit Anodes AN3..AN0 (W4..U2)
);
    reg [18:0] scan_cnt = 19'd0;
    always @(posedge clk) begin
        if (rst) scan_cnt <= 19'd0;
        else     scan_cnt <= scan_cnt + 19'd1;
    end

    wire [1:0] digit_sel = scan_cnt[18:17];
    reg  [3:0] nibble;

    always @(*) begin
        an = 4'b1111;
        an[digit_sel] = 1'b0; // Active-low transistor turn-on
        dp = ~dp_active[digit_sel];
        case (digit_sel)
            2'd0: nibble = hex_in[3:0];
            2'd1: nibble = hex_in[7:4];
            2'd2: nibble = hex_in[11:8];
            default: nibble = hex_in[15:12];
        endcase
    end

    // Active-Low 7-Segment LUT: {g, f, e, d, c, b, a}
    always @(*) begin
        case (nibble)
            4'h0: seg = 7'b1000000;
            4'h1: seg = 7'b1111001;
            4'h2: seg = 7'b0100100;
            4'h3: seg = 7'b0110000;
            4'h4: seg = 7'b0011001;
            4'h5: seg = 7'b0010010;
            4'h6: seg = 7'b0000010;
            4'h7: seg = 7'b1111000;
            4'h8: seg = 7'b0000000;
            4'h9: seg = 7'b0010000;
            4'hA: seg = 7'b0001000;
            4'hB: seg = 7'b0000011;
            4'hC: seg = 7'b1000110;
            4'hD: seg = 7'b0100001;
            4'hE: seg = 7'b0000110;
            4'hF: seg = 7'b0001110;
            default: seg = 7'b1111111;
        endcase
    end
endmodule
`,
  },
  {
    id: 'uart_115200',
    category: 'Communication & Video',
    title: '115200-Baud 8N1 UART TX / RX Core',
    desc: 'Full-duplex FT2232H USB-UART transceiver for Basys 3 RsTx (A18) and RsRx (B18) @ 100 MHz.',
    code: `// Digilent Basys 3 — 115200-Baud 8N1 UART Transmitter & Receiver (100 MHz)
module uart_115200 #(
    parameter integer CLKS_PER_BIT = 868 // 100_000_000 / 115_200
) (
    input  wire       clk,
    input  wire       rst,
    input  wire       RsRx,      // Pin B18
    output reg        RsTx,      // Pin A18
    input  wire [7:0] tx_data,
    input  wire       tx_start,
    output wire       tx_busy,
    output reg  [7:0] rx_data,
    output reg        rx_valid
);
    // --- Transmitter ---
    reg [3:0]  tx_bit_idx = 4'd0;
    reg [15:0] tx_cnt     = 16'd0;
    reg [9:0]  tx_shift   = 10'h3FF;
    reg        tx_active  = 1'b0;
    assign tx_busy = tx_active;

    always @(posedge clk) begin
        if (rst) begin
            RsTx       <= 1'b1;
            tx_active  <= 1'b0;
            tx_cnt     <= 16'd0;
            tx_bit_idx <= 4'd0;
        end else if (!tx_active) begin
            RsTx <= 1'b1;
            if (tx_start) begin
                tx_shift   <= {1'b1, tx_data, 1'b0};
                tx_active  <= 1'b1;
                tx_cnt     <= 16'd0;
                tx_bit_idx <= 4'd0;
            end
        end else begin
            RsTx <= tx_shift[0];
            if (tx_cnt >= CLKS_PER_BIT - 1) begin
                tx_cnt   <= 16'd0;
                tx_shift <= {1'b1, tx_shift[9:1]};
                if (tx_bit_idx == 4'd9) tx_active <= 1'b0;
                else                    tx_bit_idx <= tx_bit_idx + 4'd1;
            end else begin
                tx_cnt <= tx_cnt + 16'd1;
            end
        end
    end

    // --- Receiver (Mid-bit Sampling) ---
    reg rx_s0 = 1'b1, rx_s1 = 1'b1;
    reg [1:0]  rx_state = 2'd0;
    reg [15:0] rx_cnt   = 16'd0;
    reg [2:0]  rx_idx   = 3'd0;

    always @(posedge clk) begin
        rx_s0 <= RsRx;
        rx_s1 <= rx_s0;
        rx_valid <= 1'b0;
        if (rst) begin
            rx_state <= 2'd0;
            rx_cnt   <= 16'd0;
        end else begin
            case (rx_state)
                2'd0: if (!rx_s1) begin rx_state <= 2'd1; rx_cnt <= 16'd0; end
                2'd1: if (rx_cnt >= (CLKS_PER_BIT >> 1)) begin
                    rx_cnt   <= 16'd0;
                    rx_idx   <= 3'd0;
                    rx_state <= rx_s1 ? 2'd0 : 2'd2;
                end else rx_cnt <= rx_cnt + 16'd1;
                2'd2: if (rx_cnt >= CLKS_PER_BIT - 1) begin
                    rx_cnt          <= 16'd0;
                    rx_data[rx_idx] <= rx_s1;
                    if (rx_idx == 3'd7) rx_state <= 2'd3;
                    else                rx_idx   <= rx_idx + 3'd1;
                end else rx_cnt <= rx_cnt + 16'd1;
                2'd3: if (rx_cnt >= CLKS_PER_BIT - 1) begin
                    rx_valid <= rx_s1;
                    rx_state <= 2'd0;
                end else rx_cnt <= rx_cnt + 16'd1;
            endcase
        end
    end
endmodule
`,
  },
  {
    id: 'vga_640x480',
    category: 'Communication & Video',
    title: '640×480 @ 60Hz VGA Timing Generator',
    desc: 'Standard VESA 25 MHz pixel timing (800×525 total) driving Basys 3 Hsync (P19), Vsync (R19), and pixel X/Y.',
    code: `// Digilent Basys 3 — 640x480 @ 60Hz VGA Sync & Coordinate Generator (100 MHz input)
module vga_timing_640x480 (
    input  wire       clk,       // 100 MHz (Pin W5)
    input  wire       rst,
    output reg        pix_ce,    // 25 MHz pixel clock enable
    output reg  [9:0] pixel_x,   // 0..799 (active 0..639)
    output reg  [9:0] pixel_y,   // 0..524 (active 0..479)
    output wire       video_on,
    output reg        Hsync,     // Pin P19 (Active-Low)
    output reg        Vsync      // Pin R19 (Active-Low)
);
    reg [1:0] div4 = 2'd0;
    always @(posedge clk) begin
        if (rst) begin
            div4    <= 2'd0;
            pix_ce  <= 1'b0;
            pixel_x <= 10'd0;
            pixel_y <= 10'd0;
            Hsync   <= 1'b1;
            Vsync   <= 1'b1;
        end else begin
            div4   <= div4 + 2'd1;
            pix_ce <= (div4 == 2'd3);
            if (div4 == 2'd3) begin
                if (pixel_x == 10'd799) begin
                    pixel_x <= 10'd0;
                    pixel_y <= (pixel_y == 10'd524) ? 10'd0 : (pixel_y + 10'd1);
                end else begin
                    pixel_x <= pixel_x + 10'd1;
                end
                Hsync <= ~((pixel_x >= 10'd656) && (pixel_x < 10'd752));
                Vsync <= ~((pixel_y >= 10'd490) && (pixel_y < 10'd492));
            end
        end
    end

    assign video_on = (pixel_x < 10'd640) && (pixel_y < 10'd480);
endmodule
`,
  },
  {
    id: 'dp_bram',
    category: 'Memory & DSP',
    title: 'Dual-Port Block RAM (RAMB18E1 Inferrable)',
    desc: 'Synchronous read/write dual-port memory template without async reset so Yosys & Vivado map directly to Artix-7 Block RAM.',
    code: `// Artix-7 RAMB18E1-Inferrable Simple Dual-Port Synchronous Block RAM
module simple_dual_port_bram #(
    parameter integer DATA_WIDTH = 16,
    parameter integer ADDR_WIDTH = 10  // 1024 words
) (
    input  wire                  clk,
    input  wire                  we_a,
    input  wire [ADDR_WIDTH-1:0] addr_a,
    input  wire [DATA_WIDTH-1:0] din_a,
    input  wire                  en_b,
    input  wire [ADDR_WIDTH-1:0] addr_b,
    output reg  [DATA_WIDTH-1:0] dout_b
);
    (* ram_style = "block" *)
    reg [DATA_WIDTH-1:0] ram [0:(1<<ADDR_WIDTH)-1];

    always @(posedge clk) begin
        if (we_a)
            ram[addr_a] <= din_a;
        if (en_b)
            dout_b <= ram[addr_b];
    end
endmodule
`,
  },
  {
    id: 'pwm_gen',
    category: 'Memory & DSP',
    title: 'Parameterized PWM Brightness / Servo Generator',
    desc: 'High-frequency glitch-free PWM modulator ideal for smooth LED breathing effects on Basys 3 LD0..LD15.',
    code: `// Parameterized Pulse-Width Modulation (PWM) Core
module pwm_generator #(
    parameter integer RESOLUTION = 8
) (
    input  wire                  clk,
    input  wire                  rst,
    input  wire [RESOLUTION-1:0] duty,
    output reg                   pwm_out
);
    reg [RESOLUTION-1:0] phase_r = {RESOLUTION{1'b0}};

    always @(posedge clk) begin
        if (rst) begin
            phase_r <= {RESOLUTION{1'b0}};
            pwm_out <= 1'b0;
        end else begin
            phase_r <= phase_r + 1'b1;
            pwm_out <= (phase_r < duty);
        end
    end
endmodule
`,
  },
  {
    id: 'master_xdc',
    category: 'Constraints (.xdc)',
    title: 'Full Digilent Basys 3 Master .xdc',
    desc: 'Complete Artix-7 xc7a35tcpg236-1 pinout template covering Clock, 16 Switches, 16 LEDs, 7-Segment, 5 Buttons, VGA, UART, PMODs & PS/2.',
    getCode: () => buildMasterBasys3XdcTemplate(),
  },
];

export function openTemplatesModal(modalRoot, onInsertSnippet) {
  const host = modalRoot || (typeof document !== 'undefined' ? document.body : null);
  if (!host || typeof document === 'undefined') return;
  ensurePinTclStyles();

  let selectedId = VIVADO_LANGUAGE_TEMPLATES[0].id;
  let search = '';
  let feedbackText = '';

  const close = () => {
    host.innerHTML = '';
    document.removeEventListener('keydown', onEsc);
  };
  const onEsc = (ev) => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onEsc);

  const renderModal = () => {
    const active =
      VIVADO_LANGUAGE_TEMPLATES.find((t) => t.id === selectedId) || VIVADO_LANGUAGE_TEMPLATES[0];
    const codeText = typeof active.getCode === 'function' ? active.getCode() : active.code;

    const q = search.trim().toLowerCase();
    const filtered = VIVADO_LANGUAGE_TEMPLATES.filter(
      (t) =>
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.desc.toLowerCase().includes(q)
    );

    const categories = [...new Set(filtered.map((t) => t.category))];
    const sidebarHtml = categories
      .map((cat) => {
        const items = filtered
          .filter((t) => t.category === cat)
          .map(
            (t) =>
              `<button type="button" class="vmod-item ${t.id === active.id ? 'active' : ''}" data-tpl-id="${t.id}">${escapeHtml(t.title)}</button>`
          )
          .join('');
        return `<div class="vmod-cat-label">${escapeHtml(cat)}</div>${items}`;
      })
      .join('');

    host.innerHTML = `
      <div class="vmod-backdrop" data-modal-backdrop>
        <div class="vmod-dialog" role="dialog" aria-label="Vivado Language Templates">
          <div class="vmod-header">
            <span class="vmod-title">📚 Vivado Language Templates — Synthesizable Basys 3 Verilog &amp; XDC</span>
            <button type="button" class="vmod-close" data-modal-close title="Close">✕</button>
          </div>
          <div class="vmod-content">
            <div class="vmod-sidebar">
              <input
                type="search"
                class="vpp-input"
                data-tpl-search
                placeholder="Search templates..."
                value="${escapeHtml(search)}"
              />
              ${sidebarHtml || '<div style="padding:12px;color:var(--vpp-text-muted);">No matching templates.</div>'}
            </div>
            <div class="vmod-main">
              <div>
                <div style="font-size:14px;font-weight:700;color:var(--vpp-text);">${escapeHtml(active.title)}</div>
                <div style="color:var(--vpp-text-sec);font-size:12px;margin-top:3px;">${escapeHtml(active.desc)}</div>
              </div>
              <pre class="vmod-code"><code>${escapeHtml(codeText)}</code></pre>
            </div>
          </div>
          <div class="vmod-footer">
            <span style="color:var(--vpp-ok);font-size:11.5px;">${escapeHtml(feedbackText)}</span>
            <div style="display:flex;gap:8px;">
              <button type="button" class="vpp-btn" data-tpl-copy>📋 Copy to Clipboard</button>
              <button type="button" class="vpp-btn primary" data-tpl-insert>➕ Insert into Editor</button>
              <button type="button" class="vpp-btn" data-modal-close>Close</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Modals close only on explicit X / Close / Insert buttons or Esc (never on backdrop click)
    host.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));

    host.querySelectorAll('[data-tpl-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedId = btn.getAttribute('data-tpl-id');
        feedbackText = '';
        renderModal();
      });
    });

    const searchEl = host.querySelector('[data-tpl-search]');
    if (searchEl) {
      searchEl.addEventListener('input', (ev) => {
        search = ev.target.value;
        renderModal();
        const next = host.querySelector('[data-tpl-search]');
        if (next) next.focus();
      });
    }

    const copyBtn = host.querySelector('[data-tpl-copy]');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          if (navigator?.clipboard?.writeText) {
            await navigator.clipboard.writeText(codeText);
          }
          feedbackText = `Copied "${active.title}" to clipboard.`;
        } catch {
          feedbackText = 'Clipboard unavailable — use Insert into Editor or select & copy manually.';
        }
        renderModal();
      });
    }

    const insertBtn = host.querySelector('[data-tpl-insert]');
    if (insertBtn) {
      insertBtn.addEventListener('click', () => {
        if (typeof onInsertSnippet === 'function') {
          onInsertSnippet(codeText, active);
        }
        close();
      });
    }
  };

  renderModal();
}

/* ============================================================================
 * 5. openIpCatalogModal(modalRoot, onAddIpFile) — Vivado IP Catalog Wizard
 * ============================================================================ */

function sanitizeIdentifier(raw, fallback) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '_');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `ip_${cleaned}` : cleaned;
}

const IP_CATALOG_CORES = [
  {
    id: 'clk_wiz',
    title: 'Clocking Wizard (clk_wiz_0)',
    category: 'FPGA Features & Clocking',
    vlnv: 'xilinx.com:ip:clk_wiz:6.0',
    desc: 'Generates a synthesizable clock divider / prescaler from the Basys 3 100.000 MHz oscillator (W5) with synchronous `locked` status indicator.',
    defaults: {
      moduleName: 'clk_wiz_0',
      inFreqMhz: 100,
      outFreqMhz: 25,
      lockCycles: 16,
    },
    fields: [
      { key: 'moduleName', label: 'Component Name', type: 'text' },
      { key: 'inFreqMhz', label: 'Input Clock (MHz, Pin W5)', type: 'number', min: 1, max: 500, step: 1 },
      { key: 'outFreqMhz', label: 'Requested clk_out1 (MHz)', type: 'number', min: 0.001, max: 100, step: 0.5 },
      { key: 'lockCycles', label: 'Startup Lock Delay (cycles)', type: 'number', min: 2, max: 255, step: 1 },
    ],
    generate(cfg) {
      const mod = sanitizeIdentifier(cfg.moduleName, 'clk_wiz_0');
      const inHz = Math.max(1000, Math.round(Number(cfg.inFreqMhz || 100) * 1_000_000));
      const outHz = Math.max(1, Math.min(inHz, Math.round(Number(cfg.outFreqMhz || 25) * 1_000_000)));
      const fullDiv = Math.max(1, Math.round(inHz / outHz));
      const halfDiv = Math.max(1, Math.floor(fullDiv / 2));
      const lockCyc = Math.max(2, Math.min(1023, Math.round(Number(cfg.lockCycles || 16))));
      const actualMhz = (inHz / (fullDiv === 1 ? 1 : halfDiv * 2) / 1_000_000).toFixed(4);

      const passthrough = fullDiv <= 1;
      const code = `// ============================================================================
// Vivado IP Catalog — Clocking Wizard (${mod})
// Target Part : ${BASYS3_PART?.part || 'xc7a35tcpg236-1'} (Digilent Basys 3)
// Input Clock : ${(inHz / 1e6).toFixed(3)} MHz -> Output clk_out1 : ~${actualMhz} MHz
// ============================================================================
module ${mod} (
    input  wire clk_in1,
    input  wire reset,
    output wire clk_out1,
    output reg  locked
);
    reg [15:0] lock_cnt = 16'd0;
${
  passthrough
    ? `    assign clk_out1 = clk_in1;\n`
    : `    reg [31:0] div_cnt  = 32'd0;
    reg        clk_reg  = 1'b0;
    assign clk_out1 = clk_reg;

    always @(posedge clk_in1) begin
        if (reset) begin
            div_cnt <= 32'd0;
            clk_reg <= 1'b0;
        end else if (div_cnt >= ${halfDiv - 1}) begin
            div_cnt <= 32'd0;
            clk_reg <= ~clk_reg;
        end else begin
            div_cnt <= div_cnt + 32'd1;
        end
    end\n`
}
    always @(posedge clk_in1) begin
        if (reset) begin
            lock_cnt <= 16'd0;
            locked   <= 1'b0;
        end else if (lock_cnt < 16'd${lockCyc}) begin
            lock_cnt <= lock_cnt + 16'd1;
            locked   <= 1'b0;
        end else begin
            locked   <= 1'b1;
        end
    end
endmodule
`;
      const instantiation = `${mod} u_${mod} (\n    .clk_in1  (clk),\n    .reset    (rst),\n    .clk_out1 (clk_out1),\n    .locked   (clk_locked)\n);`;
      return { moduleName: mod, code, instantiation };
    },
  },
  {
    id: 'blk_mem_gen',
    title: 'Block Memory Generator (blk_mem_gen_0)',
    category: 'Memories & Storage Elements',
    vlnv: 'xilinx.com:ip:blk_mem_gen:8.4',
    desc: 'Configurable synchronous Single-Port or Simple Dual-Port Artix-7 Block RAM (`RAMB18E1` / `RAMB36E1` inferrable).',
    defaults: {
      moduleName: 'blk_mem_gen_0',
      mode: 'sdp',
      dataWidth: 16,
      depth: 1024,
    },
    fields: [
      { key: 'moduleName', label: 'Component Name', type: 'text' },
      {
        key: 'mode',
        label: 'Memory Configuration',
        type: 'select',
        options: [
          { value: 'sp', label: 'Single-Port Block RAM' },
          { value: 'sdp', label: 'Simple Dual-Port Block RAM (Port A Write, Port B Read)' },
        ],
      },
      { key: 'dataWidth', label: 'Data Width (bits)', type: 'number', min: 1, max: 64, step: 1 },
      {
        key: 'depth',
        label: 'Memory Depth (words)',
        type: 'select',
        options: [
          { value: 256, label: '256 words (8-bit addr)' },
          { value: 512, label: '512 words (9-bit addr)' },
          { value: 1024, label: '1024 words (10-bit addr)' },
          { value: 2048, label: '2048 words (11-bit addr)' },
          { value: 4096, label: '4096 words (12-bit addr)' },
        ],
      },
    ],
    generate(cfg) {
      const mod = sanitizeIdentifier(cfg.moduleName, 'blk_mem_gen_0');
      const dw = Math.max(1, Math.min(64, Math.round(Number(cfg.dataWidth || 16))));
      const depth = Math.max(16, Math.round(Number(cfg.depth || 1024)));
      const aw = Math.max(1, Math.ceil(Math.log2(depth)));
      const isDual = cfg.mode !== 'sp';

      const code = isDual
        ? `// ============================================================================
// Vivado IP Catalog — Block Memory Generator (${mod})
// Mode: Simple Dual-Port Synchronous BRAM (${depth} x ${dw}-bit, RAMB18E1-inferrable)
// ============================================================================
module ${mod} (
    input  wire          clka,
    input  wire          ena,
    input  wire          wea,
    input  wire [${aw - 1}:0] addra,
    input  wire [${dw - 1}:0] dina,
    input  wire          clkb,
    input  wire          enb,
    input  wire [${aw - 1}:0] addrb,
    output reg  [${dw - 1}:0] doutb
);
    (* ram_style = "block" *)
    reg [${dw - 1}:0] mem [0:${depth - 1}];

    always @(posedge clka) begin
        if (ena && wea)
            mem[addra] <= dina;
    end

    always @(posedge clkb) begin
        if (enb)
            doutb <= mem[addrb];
    end
endmodule
`
        : `// ============================================================================
// Vivado IP Catalog — Block Memory Generator (${mod})
// Mode: Single-Port Synchronous BRAM (${depth} x ${dw}-bit, RAMB18E1-inferrable)
// ============================================================================
module ${mod} (
    input  wire          clka,
    input  wire          ena,
    input  wire          wea,
    input  wire [${aw - 1}:0] addra,
    input  wire [${dw - 1}:0] dina,
    output reg  [${dw - 1}:0] douta
);
    (* ram_style = "block" *)
    reg [${dw - 1}:0] mem [0:${depth - 1}];

    always @(posedge clka) begin
        if (ena) begin
            if (wea)
                mem[addra] <= dina;
            douta <= mem[addra];
        end
    end
endmodule
`;
      const instantiation = isDual
        ? `${mod} u_${mod} (.clka(clk), .ena(1'b1), .wea(we), .addra(waddr), .dina(wdata), .clkb(clk), .enb(1'b1), .addrb(raddr), .doutb(rdata));`
        : `${mod} u_${mod} (.clka(clk), .ena(1'b1), .wea(we), .addra(addr), .dina(wdata), .douta(rdata));`;
      return { moduleName: mod, code, instantiation };
    },
  },
  {
    id: 'dist_mem_gen',
    title: 'Distributed Memory / ROM (dist_mem_gen_0)',
    category: 'Memories & Storage Elements',
    vlnv: 'xilinx.com:ip:dist_mem_gen:8.0',
    desc: 'Hex-initialized Artix-7 LUT6 Distributed ROM with built-in waveform/font presets or custom hex words.',
    defaults: {
      moduleName: 'dist_mem_gen_0',
      addrWidth: 4,
      dataWidth: 8,
      preset: 'sine',
      customHex: '00, 19, 31, 4A, 61, 78, 8D, A1, B4, C5, D4, E1, EC, F4, FA, FE',
    },
    fields: [
      { key: 'moduleName', label: 'Component Name', type: 'text' },
      { key: 'addrWidth', label: 'Address Width (3..8 -> 8..256 words)', type: 'number', min: 3, max: 8, step: 1 },
      { key: 'dataWidth', label: 'Data Width (bits)', type: 'number', min: 4, max: 32, step: 1 },
      {
        key: 'preset',
        label: 'ROM Initialization Pattern',
        type: 'select',
        options: [
          { value: 'sine', label: 'Quarter/Full Unsigned Sine Lookup Table' },
          { value: 'ascii', label: 'ASCII "BASYS3 FPGA!\\r\\n" Banner' },
          { value: 'custom', label: 'Custom Comma-Separated Hex List below' },
        ],
      },
      { key: 'customHex', label: 'Custom Hex Values (comma-separated)', type: 'text' },
    ],
    generate(cfg) {
      const mod = sanitizeIdentifier(cfg.moduleName, 'dist_mem_gen_0');
      const aw = Math.max(3, Math.min(8, Math.round(Number(cfg.addrWidth || 4))));
      const dw = Math.max(4, Math.min(32, Math.round(Number(cfg.dataWidth || 8))));
      const depth = 1 << aw;
      const maxVal = dw >= 31 ? 0x7fffffff : (1 << dw) - 1;
      const hexDigits = Math.ceil(dw / 4);

      const customTokens = String(cfg.customHex || '')
        .split(/[\s,]+/)
        .map((s) => s.replace(/^0x/i, '').trim())
        .filter(Boolean);
      const banner = 'BASYS3 FPGA!\r\n  ';

      const entries = [];
      for (let i = 0; i < depth; i++) {
        let val = 0;
        if (cfg.preset === 'ascii') {
          val = banner.charCodeAt(i % banner.length) & maxVal;
        } else if (cfg.preset === 'custom' && customTokens.length > 0) {
          val = (parseInt(customTokens[i % customTokens.length], 16) || 0) & maxVal;
        } else {
          const s = Math.sin((2 * Math.PI * i) / depth);
          val = Math.round(((s + 1) * 0.5) * maxVal) & maxVal;
        }
        const hexStr = (val >>> 0).toString(16).toUpperCase().padStart(hexDigits, '0');
        entries.push(`            ${aw}'d${i}: spo = ${dw}'h${hexStr};`);
      }

      const code = `// ============================================================================
// Vivado IP Catalog — Distributed Memory / LUT ROM (${mod})
// Organization: ${depth} words x ${dw}-bit (LUT6 Distributed ROM)
// ============================================================================
module ${mod} (
    input  wire          clk,
    input  wire [${aw - 1}:0] a,
    output reg  [${dw - 1}:0] spo,
    output reg  [${dw - 1}:0] qspo
);
    (* rom_style = "distributed" *)
    always @(*) begin
        case (a)
${entries.join('\n')}
            default: spo = ${dw}'h${'0'.repeat(hexDigits)};
        endcase
    end

    always @(posedge clk) begin
        qspo <= spo;
    end
endmodule
`;
      const instantiation = `${mod} u_${mod} (.clk(clk), .a(rom_addr), .spo(rom_async_out), .qspo(rom_sync_out));`;
      return { moduleName: mod, code, instantiation };
    },
  },
  {
    id: 'uart_lite',
    title: 'UART Lite Controller (axi_uartlite_simple)',
    category: 'Communications & Peripherals',
    vlnv: 'xilinx.com:ip:axi_uartlite:2.0',
    desc: 'Configurable baud rate 8N1 TX/RX controller with valid/ready handshake for Basys 3 USB-UART (`RsRx B18` / `RsTx A18`).',
    defaults: {
      moduleName: 'axi_uartlite_simple',
      baudRate: 115200,
      clkHz: 100000000,
    },
    fields: [
      { key: 'moduleName', label: 'Component Name', type: 'text' },
      {
        key: 'baudRate',
        label: 'UART Baud Rate (bps)',
        type: 'select',
        options: [
          { value: 9600, label: '9,600 bps' },
          { value: 19200, label: '19,200 bps' },
          { value: 38400, label: '38,400 bps' },
          { value: 57600, label: '57,600 bps' },
          { value: 115200, label: '115,200 bps (Basys 3 Default)' },
          { value: 230400, label: '230,400 bps' },
          { value: 921600, label: '921,600 bps' },
        ],
      },
      { key: 'clkHz', label: 'System Clock Frequency (Hz)', type: 'number', min: 1000000, max: 250000000, step: 1000000 },
    ],
    generate(cfg) {
      const mod = sanitizeIdentifier(cfg.moduleName, 'axi_uartlite_simple');
      const clkHz = Math.max(1_000_000, Math.round(Number(cfg.clkHz || 100_000_000)));
      const baud = Math.max(300, Math.round(Number(cfg.baudRate || 115200)));
      const clksPerBit = Math.max(4, Math.round(clkHz / baud));

      const code = `// ============================================================================
// Vivado IP Catalog — UART Lite 8N1 Controller (${mod})
// Clock: ${clkHz} Hz | Baud: ${baud} bps (CLKS_PER_BIT = ${clksPerBit})
// Basys 3 Pins: rx -> B18 (RsRx), tx -> A18 (RsTx)
// ============================================================================
module ${mod} #(
    parameter integer CLKS_PER_BIT = ${clksPerBit}
) (
    input  wire       clk,
    input  wire       rst,
    input  wire       rx,
    output reg        tx,
    input  wire [7:0] tx_data,
    input  wire       tx_valid,
    output wire       tx_ready,
    output reg  [7:0] rx_data,
    output reg        rx_valid
);
    // TX Engine
    reg        tx_busy_r = 1'b0;
    reg [15:0] tx_cnt    = 16'd0;
    reg [3:0]  tx_idx    = 4'd0;
    reg [9:0]  tx_shreg  = 10'h3FF;
    assign tx_ready = ~tx_busy_r;

    always @(posedge clk) begin
        if (rst) begin
            tx        <= 1'b1;
            tx_busy_r <= 1'b0;
            tx_cnt    <= 16'd0;
            tx_idx    <= 4'd0;
        end else if (!tx_busy_r) begin
            tx <= 1'b1;
            if (tx_valid) begin
                tx_shreg  <= {1'b1, tx_data, 1'b0};
                tx_busy_r <= 1'b1;
                tx_cnt    <= 16'd0;
                tx_idx    <= 4'd0;
            end
        end else begin
            tx <= tx_shreg[0];
            if (tx_cnt >= CLKS_PER_BIT - 1) begin
                tx_cnt   <= 16'd0;
                tx_shreg <= {1'b1, tx_shreg[9:1]};
                if (tx_idx == 4'd9) tx_busy_r <= 1'b0;
                else                tx_idx    <= tx_idx + 4'd1;
            end else begin
                tx_cnt <= tx_cnt + 16'd1;
            end
        end
    end

    // RX Engine
    reg rx_q0 = 1'b1, rx_q1 = 1'b1;
    reg [1:0]  rx_state = 2'd0;
    reg [15:0] rx_cnt   = 16'd0;
    reg [2:0]  rx_idx   = 3'd0;

    always @(posedge clk) begin
        rx_q0    <= rx;
        rx_q1    <= rx_q0;
        rx_valid <= 1'b0;
        if (rst) begin
            rx_state <= 2'd0;
            rx_cnt   <= 16'd0;
        end else begin
            case (rx_state)
                2'd0: if (!rx_q1) begin rx_state <= 2'd1; rx_cnt <= 16'd0; end
                2'd1: if (rx_cnt >= (CLKS_PER_BIT >> 1)) begin
                    rx_cnt   <= 16'd0;
                    rx_idx   <= 3'd0;
                    rx_state <= rx_q1 ? 2'd0 : 2'd2;
                end else rx_cnt <= rx_cnt + 16'd1;
                2'd2: if (rx_cnt >= CLKS_PER_BIT - 1) begin
                    rx_cnt          <= 16'd0;
                    rx_data[rx_idx] <= rx_q1;
                    if (rx_idx == 3'd7) rx_state <= 2'd3;
                    else                rx_idx   <= rx_idx + 3'd1;
                end else rx_cnt <= rx_cnt + 16'd1;
                2'd3: if (rx_cnt >= CLKS_PER_BIT - 1) begin
                    rx_valid <= rx_q1;
                    rx_state <= 2'd0;
                end else rx_cnt <= rx_cnt + 16'd1;
            endcase
        end
    end
endmodule
`;
      const instantiation = `${mod} u_${mod} (\n    .clk      (clk),\n    .rst      (rst),\n    .rx       (RsRx),\n    .tx       (RsTx),\n    .tx_data  (tx_byte),\n    .tx_valid (tx_valid),\n    .tx_ready (tx_ready),\n    .rx_data  (rx_byte),\n    .rx_valid (rx_valid)\n);`;
      return { moduleName: mod, code, instantiation };
    },
  },
  {
    id: 'seg7_mux_ip',
    title: '7-Segment Hex/BCD Display Driver IP (seg7_mux_ip)',
    category: 'Digilent Basys 3 Board IPs',
    vlnv: 'digilentinc.com:ip:seg7_mux_ip:1.0',
    desc: 'Plug-and-play Basys 3 active-low 4-digit 7-segment display driver with configurable scan frequency, digit enable mask, and decimal points.',
    defaults: {
      moduleName: 'seg7_mux_ip',
      refreshHz: 1000,
      blankZero: 'no',
    },
    fields: [
      { key: 'moduleName', label: 'Component Name', type: 'text' },
      { key: 'refreshHz', label: 'Digit Scan Rate (Hz)', type: 'number', min: 200, max: 5000, step: 100 },
      {
        key: 'blankZero',
        label: 'Leading Zero Blanking',
        type: 'select',
        options: [
          { value: 'no', label: 'Show All 4 Hex Digits (0000..FFFF)' },
          { value: 'yes', label: 'Blank Leading Zero Digits Automatically' },
        ],
      },
    ],
    generate(cfg) {
      const mod = sanitizeIdentifier(cfg.moduleName, 'seg7_mux_ip');
      const refreshHz = Math.max(100, Math.min(10000, Math.round(Number(cfg.refreshHz || 1000))));
      const ticksPerDigit = Math.max(16, Math.round(100_000_000 / (refreshHz * 4)));
      const blankLeading = cfg.blankZero === 'yes';

      const code = `// ============================================================================
// Vivado IP Catalog — Basys 3 Active-Low 4-Digit 7-Segment Driver (${mod})
// Refresh Rate: ~${refreshHz} Hz (${ticksPerDigit} clocks/digit @ 100 MHz)
// Polarity    : Active-Low seg[6:0], dp, an[3:0] (0 = ON, 1 = OFF)
// ============================================================================
module ${mod} (
    input  wire        clk,
    input  wire        rst,
    input  wire [15:0] value,
    input  wire [3:0]  dp_in,
    input  wire [3:0]  digit_en,
    output reg  [6:0]  seg,
    output reg         dp,
    output reg  [3:0]  an
);
    reg [17:0] div_cnt = 18'd0;
    reg [1:0]  sel     = 2'd0;

    always @(posedge clk) begin
        if (rst) begin
            div_cnt <= 18'd0;
            sel     <= 2'd0;
        end else if (div_cnt >= 18'd${ticksPerDigit - 1}) begin
            div_cnt <= 18'd0;
            sel     <= sel + 2'd1;
        end else begin
            div_cnt <= div_cnt + 18'd1;
        end
    end

    wire [3:0] auto_mask = ${
      blankLeading
        ? `{ (value[15:12] != 4'h0), (value[15:8] != 8'h00), (value[15:4] != 12'h000), 1'b1 }`
        : `4'b1111`
    };
    wire [3:0] eff_en = digit_en & auto_mask;
    reg  [3:0] nib;

    always @(*) begin
        an = 4'b1111;
        if (eff_en[sel])
            an[sel] = 1'b0;
        dp = ~dp_in[sel];
        case (sel)
            2'd0: nib = value[3:0];
            2'd1: nib = value[7:4];
            2'd2: nib = value[11:8];
            default: nib = value[15:12];
        endcase
    end

    always @(*) begin
        case (nib)
            4'h0: seg = 7'b1000000;
            4'h1: seg = 7'b1111001;
            4'h2: seg = 7'b0100100;
            4'h3: seg = 7'b0110000;
            4'h4: seg = 7'b0011001;
            4'h5: seg = 7'b0010010;
            4'h6: seg = 7'b0000010;
            4'h7: seg = 7'b1111000;
            4'h8: seg = 7'b0000000;
            4'h9: seg = 7'b0010000;
            4'hA: seg = 7'b0001000;
            4'hB: seg = 7'b0000011;
            4'hC: seg = 7'b1000110;
            4'hD: seg = 7'b0100001;
            4'hE: seg = 7'b0000110;
            4'hF: seg = 7'b0001110;
            default: seg = 7'b1111111;
        endcase
    end
endmodule
`;
      const instantiation = `${mod} u_${mod} (\n    .clk      (clk),\n    .rst      (rst),\n    .value    (display_word),\n    .dp_in    (4'b0000),\n    .digit_en (4'b1111),\n    .seg      (seg),\n    .dp       (dp),\n    .an       (an)\n);`;
      return { moduleName: mod, code, instantiation };
    },
  },
];

function deliverGeneratedIpFile(onAddIpFile, generated) {
  if (typeof onAddIpFile !== 'function') return;
  const filename = `${generated.moduleName}.v`;
  const fileObj = {
    path: filename,
    name: filename,
    filename,
    type: 'verilog',
    content: generated.code,
    code: generated.code,
    moduleName: generated.moduleName,
    instantiation: generated.instantiation,
  };

  // Detect callback signature: `(filename, content)` vs `({ path, type, content })`
  const fnSrc = Function.prototype.toString.call(onAddIpFile);
  const destructuresObj = /^\s*(?:async\s*)?(?:function\b[^(]*)?\(\s*\{/.test(fnSrc);
  const takesTwoPositional = !destructuresObj && /^\s*(?:async\s*)?(?:function\b[^(]*)?\(\s*[a-zA-Z_$][\w$]*\s*,/.test(fnSrc);

  if (takesTwoPositional) {
    onAddIpFile(filename, generated.code, fileObj);
  } else {
    onAddIpFile(fileObj, generated.code);
  }
}

export function openIpCatalogModal(modalRoot, onAddIpFile) {
  const host = modalRoot || (typeof document !== 'undefined' ? document.body : null);
  if (!host || typeof document === 'undefined') return;
  ensurePinTclStyles();

  let selectedId = IP_CATALOG_CORES[0].id;
  const configs = {};
  for (const core of IP_CATALOG_CORES) {
    configs[core.id] = { ...core.defaults };
  }

  const close = () => {
    host.innerHTML = '';
    document.removeEventListener('keydown', onEsc);
  };
  const onEsc = (ev) => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onEsc);

  const renderModal = () => {
    const core = IP_CATALOG_CORES.find((c) => c.id === selectedId) || IP_CATALOG_CORES[0];
    const cfg = configs[core.id];
    const generated = core.generate(cfg);

    const categories = [...new Set(IP_CATALOG_CORES.map((c) => c.category))];
    const sidebarHtml = categories
      .map((cat) => {
        const items = IP_CATALOG_CORES.filter((c) => c.category === cat)
          .map(
            (c) =>
              `<button type="button" class="vmod-item ${c.id === core.id ? 'active' : ''}" data-ip-id="${c.id}">${escapeHtml(c.title)}</button>`
          )
          .join('');
        return `<div class="vmod-cat-label">${escapeHtml(cat)}</div>${items}`;
      })
      .join('');

    const formFieldsHtml = core.fields
      .map((f) => {
        const val = cfg[f.key];
        if (f.type === 'select') {
          const opts = f.options
            .map(
              (o) =>
                `<option value="${escapeHtml(o.value)}"${String(o.value) === String(val) ? ' selected' : ''}>${escapeHtml(o.label)}</option>`
            )
            .join('');
          return `
            <div class="vmod-field">
              <label>${escapeHtml(f.label)}</label>
              <select class="vpp-select" data-ip-field="${f.key}">${opts}</select>
            </div>
          `;
        }
        return `
          <div class="vmod-field">
            <label>${escapeHtml(f.label)}</label>
            <input
              type="${f.type || 'text'}"
              class="vpp-input"
              data-ip-field="${f.key}"
              value="${escapeHtml(val)}"
              ${f.min != null ? `min="${f.min}"` : ''}
              ${f.max != null ? `max="${f.max}"` : ''}
              ${f.step != null ? `step="${f.step}"` : ''}
            />
          </div>
        `;
      })
      .join('');

    host.innerHTML = `
      <div class="vmod-backdrop" data-modal-backdrop>
        <div class="vmod-dialog" role="dialog" aria-label="Vivado IP Catalog">
          <div class="vmod-header">
            <span class="vmod-title">🧩 Vivado IP Catalog — Synthesizable Artix-7 / Basys 3 IP Cores</span>
            <button type="button" class="vmod-close" data-modal-close title="Close">✕</button>
          </div>
          <div class="vmod-content">
            <div class="vmod-sidebar">
              ${sidebarHtml}
            </div>
            <div class="vmod-main">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-size:14px;font-weight:700;color:var(--vpp-text);">${escapeHtml(core.title)}</span>
                  <span class="vpp-part-pill">${escapeHtml(core.vlnv)}</span>
                </div>
                <div style="color:var(--vpp-text-sec);font-size:12px;margin-top:3px;">${escapeHtml(core.desc)}</div>
              </div>

              <div class="vmod-form-grid">
                ${formFieldsHtml}
              </div>

              <div style="font-size:11px;color:var(--vpp-text-sec);font-weight:600;">
                Live Synthesizable Verilog Preview (<code>${escapeHtml(generated.moduleName)}.v</code>) &amp; Instantiation Template:
              </div>
              <pre class="vmod-code" data-ip-preview><code>${escapeHtml(generated.code)}\n/* --- Instantiation Template ---\n${escapeHtml(generated.instantiation)}\n*/</code></pre>
            </div>
          </div>
          <div class="vmod-footer">
            <span style="color:var(--vpp-link);font-size:11.5px;">Output Source File: <code>${escapeHtml(generated.moduleName)}.v</code> (100% Yosys &amp; Vivado XC7 Synthesizable)</span>
            <div style="display:flex;gap:8px;">
              <button type="button" class="vpp-btn primary" data-ip-generate>⚡ Generate &amp; Add IP to Project</button>
              <button type="button" class="vpp-btn" data-modal-close>Cancel</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Modals close only on explicit X / Close / Insert buttons or Esc (never on backdrop click)
    host.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));

    host.querySelectorAll('[data-ip-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedId = btn.getAttribute('data-ip-id');
        renderModal();
      });
    });

    host.querySelectorAll('[data-ip-field]').forEach((inputEl) => {
      const eventName = inputEl.tagName === 'SELECT' ? 'change' : 'input';
      inputEl.addEventListener(eventName, () => {
        const key = inputEl.getAttribute('data-ip-field');
        configs[core.id][key] = inputEl.value;
        const nextGen = core.generate(configs[core.id]);
        const preEl = host.querySelector('[data-ip-preview]');
        if (preEl) {
          preEl.innerHTML = `<code>${escapeHtml(nextGen.code)}\n/* --- Instantiation Template ---\n${escapeHtml(nextGen.instantiation)}\n*/</code>`;
        }
      });
    });

    const genBtn = host.querySelector('[data-ip-generate]');
    if (genBtn) {
      genBtn.addEventListener('click', () => {
        const finalGen = core.generate(configs[core.id]);
        deliverGeneratedIpFile(onAddIpFile, finalGen);
        close();
      });
    }
  };

  renderModal();
}
