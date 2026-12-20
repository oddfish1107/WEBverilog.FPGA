/**
 * WEBverilog.FPGA — Official Digilent Basys 3 (AMD Artix-7 xc7a35tcpg236-1)
 * Pinout Database, CPG236 BGA Package Map, Vivado XDC Parser/Generator & DRC Engine.
 *
 * Universal ES Module (Zero DOM dependency — runs identically in Browser & Node.js).
 */

export const BASYS3_PART = {
  part: 'xc7a35tcpg236-1',
  device: 'xc7a35t_0',
  family: 'Artix-7',
  package: 'cpg236',
  speed: '-1',
  maxLut: 20800,
  maxFf: 41600,
  maxSlices: 5200,
  maxBram: 50,
  maxDsp: 90,
  maxIo: 106,
  clockPin: 'W5',
  clockMhz: 100
};

/**
 * Helper to build canonical pin metadata entries.
 */
function makePin(pin, group, index, canonicalPort, bank, desc, activeLow = false) {
  return {
    pin,
    role: canonicalPort,
    group,
    index,
    canonicalPort,
    activeLow,
    iostandard: 'LVCMOS33',
    bank,
    desc
  };
}

function makeVectorPins(pins, group, baseName, banks, descFn, activeLow = false) {
  return pins.map((pin, idx) => {
    const bank = Array.isArray(banks) ? banks[idx] : banks;
    const canonicalPort = `${baseName}[${idx}]`;
    return makePin(pin, group, idx, canonicalPort, bank, descFn(idx, pin), activeLow);
  });
}

/**
 * Complete official Digilent Basys 3 Master XDC pin database (105 routed pins on xc7a35tcpg236-1).
 */
export const BASYS3_PINS = [
  // 100 MHz On-Board CMOS Oscillator (Bank 34 MRCC)
  makePin('W5', 'CLK', null, 'clk', 34, '100 MHz System Clock Oscillator (10.00 ns period)', false),

  // 16 Slide Switches SW0..SW15 (SW0..SW7 Bank 14, SW8..SW15 Bank 34)
  ...makeVectorPins(
    ['V17', 'V16', 'W16', 'W17', 'W15', 'V15', 'W14', 'W13', 'V2', 'T3', 'T2', 'R3', 'W2', 'U1', 'T1', 'R2'],
    'SW',
    'sw',
    [14, 14, 14, 14, 14, 14, 14, 14, 34, 34, 34, 34, 34, 34, 34, 34],
    (i) => `Slide Switch SW${i}`,
    false
  ),

  // 16 User LEDs LD0..LD15 (LD0..LD8 Bank 14, LD9..LD14 Bank 34, LD15 Bank 35)
  ...makeVectorPins(
    ['U16', 'E19', 'U19', 'V19', 'W18', 'U15', 'U14', 'V14', 'V13', 'V3', 'W3', 'U3', 'P3', 'N3', 'P1', 'L1'],
    'LED',
    'led',
    [14, 14, 14, 14, 14, 14, 14, 14, 14, 34, 34, 34, 34, 34, 34, 35],
    (i) => `User Green LED LD${i}`,
    false
  ),

  // 7-Segment Display Cathodes CA..CG & Decimal Point DP (Active-Low, Bank 34)
  ...makeVectorPins(
    ['W7', 'W6', 'U8', 'V8', 'U5', 'V5', 'U7'],
    'SEG',
    'seg',
    34,
    (i) => `7-Segment Cathode C${String.fromCharCode(65 + i)} (Active-Low)`,
    true
  ),
  makePin('V7', 'SEG', null, 'dp', 34, '7-Segment Decimal Point Cathode DP (Active-Low)', true),

  // 7-Segment Display Common Anodes AN0..AN3 (Active-Low PNP Transistor Drivers, Bank 34)
  ...makeVectorPins(
    ['U2', 'U4', 'V4', 'W4'],
    'AN',
    'an',
    34,
    (i) => `7-Segment Digit ${i} Anode AN${i} (Active-Low)`,
    true
  ),

  // 5 Tactile Pushbuttons (Active-High when pressed, Bank 14)
  makePin('U18', 'BTN', 0, 'btnC', 14, 'Center Pushbutton BTNC (Active-High)', false),
  makePin('T18', 'BTN', 1, 'btnU', 14, 'Up Pushbutton BTNU (Active-High)', false),
  makePin('W19', 'BTN', 2, 'btnL', 14, 'Left Pushbutton BTNL (Active-High)', false),
  makePin('T17', 'BTN', 3, 'btnR', 14, 'Right Pushbutton BTNR (Active-High)', false),
  makePin('U17', 'BTN', 4, 'btnD', 14, 'Down Pushbutton BTND (Active-High)', false),

  // 12-bit VGA Output (4R-4G-4B Resistor DAC + Hsync/Vsync, Bank 14)
  ...makeVectorPins(
    ['G19', 'H19', 'J19', 'N19'],
    'VGA',
    'vgaRed',
    14,
    (i) => `VGA Red Bit ${i}`,
    false
  ),
  ...makeVectorPins(
    ['N18', 'L18', 'K18', 'J18'],
    'VGA',
    'vgaBlue',
    14,
    (i) => `VGA Blue Bit ${i}`,
    false
  ),
  ...makeVectorPins(
    ['J17', 'H17', 'G17', 'D17'],
    'VGA',
    'vgaGreen',
    14,
    (i) => `VGA Green Bit ${i}`,
    false
  ),
  makePin('P19', 'VGA', null, 'Hsync', 14, 'VGA Horizontal Sync (Hsync)', false),
  makePin('R19', 'VGA', null, 'Vsync', 14, 'VGA Vertical Sync (Vsync)', false),

  // FTDI FT2232HQ USB-UART Bridge (Bank 16)
  makePin('B18', 'UART', null, 'RsRx', 16, 'USB-RS232 UART Receive (PC TX -> FPGA RX)', false),
  makePin('A18', 'UART', null, 'RsTx', 16, 'USB-RS232 UART Transmit (FPGA TX -> PC RX)', false),

  // Pmod Header JA (Standard, Bank 35)
  ...makeVectorPins(
    ['J1', 'L2', 'J2', 'G2', 'H1', 'K2', 'H2', 'G3'],
    'JA',
    'JA',
    35,
    (i) => `Pmod Header JA Pin ${i < 4 ? i + 1 : i + 3} (JA[${i}])`,
    false
  ),

  // Pmod Header JB (Standard, Bank 16)
  ...makeVectorPins(
    ['A14', 'A16', 'B15', 'B16', 'A15', 'A17', 'C15', 'C16'],
    'JB',
    'JB',
    16,
    (i) => `Pmod Header JB Pin ${i < 4 ? i + 1 : i + 3} (JB[${i}])`,
    false
  ),

  // Pmod Header JC (Standard, Bank 14)
  ...makeVectorPins(
    ['K17', 'M18', 'N17', 'P18', 'L17', 'M19', 'P17', 'R18'],
    'JC',
    'JC',
    14,
    (i) => `Pmod Header JC Pin ${i < 4 ? i + 1 : i + 3} (JC[${i}])`,
    false
  ),

  // Pmod Header JXADC (Dual Analog/Digital XADC Inputs, Bank 35)
  ...makeVectorPins(
    ['J3', 'L3', 'M2', 'N2', 'K3', 'M3', 'M1', 'N1'],
    'JXADC',
    'JXADC',
    35,
    (i) => `XADC Pmod Header JXADC[${i}] (${i < 4 ? `AD${[6, 14, 7, 15][i]}P` : `AD${[6, 14, 7, 15][i - 4]}N`})`,
    false
  ),

  // USB HID Host (PIC24FJ128 PS/2 Keyboard & Mouse Emulation, Bank 16)
  makePin('C17', 'USB_HID', null, 'PS2Clk', 16, 'USB HID PS/2 Clock', false),
  makePin('B17', 'USB_HID', null, 'PS2Data', 16, 'USB HID PS/2 Data', false),

  // Quad-SPI Flash Memory (Spansion S25FL032P, Bank 14)
  makePin('K19', 'QSPI', null, 'QspiCSn', 14, 'Quad-SPI Flash Chip Select (Active-Low)', true),
  ...makeVectorPins(
    ['D18', 'D19', 'G18', 'F18'],
    'QSPI',
    'QspiDB',
    14,
    (i) => `Quad-SPI Flash Data Bit ${i}`,
    false
  )
];

/**
 * Fast O(1) lookup from CPG236 package ball name (e.g. 'W5') to Basys 3 pin entry.
 * @type {Map<string, object>}
 */
export const PIN_BY_PACKAGE = new Map(BASYS3_PINS.map((entry) => [entry.pin, entry]));

const PIN_BY_CANONICAL = new Map(BASYS3_PINS.map((entry) => [entry.canonicalPort, entry]));
const PINS_BY_GROUP = new Map();
for (const entry of BASYS3_PINS) {
  if (!PINS_BY_GROUP.has(entry.group)) {
    PINS_BY_GROUP.set(entry.group, []);
  }
  PINS_BY_GROUP.get(entry.group).push(entry);
}

/**
 * Official 19x19 CPG236 BGA row & column labels (I, O, Q, S omitted per JEDEC BGA standard).
 */
export const CPG236_ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'T', 'U', 'V', 'W'];
export const CPG236_COLS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

// Dedicated Bank 0 Config / JTAG / XADC analog balls on xc7a35tcpg236-1
const CPG236_CONFIG_BALLS = new Map([
  ['C11', 'CCLK_0 (QSPI SCK)'],
  ['U12', 'DONE_0'],
  ['W12', 'PROGRAM_B_0'],
  ['U11', 'INIT_B_0'],
  ['V10', 'CFGBVS_0'],
  ['V12', 'TCK_0'],
  ['R12', 'TDI_0'],
  ['T12', 'TDO_0'],
  ['T11', 'TMS_0'],
  ['W11', 'M0_0'],
  ['W9', 'M1_0'],
  ['W10', 'M2_0'],
  ['K9', 'VP_0'],
  ['L10', 'VN_0'],
  ['K10', 'VREFP_0'],
  ['L9', 'VREFN_0'],
  ['M10', 'DXP_0'],
  ['M9', 'DXN_0']
]);

// 106th bonded User I/O ball on xc7a35tcpg236-1 (unrouted spare IO_L11P_T1_SRCC_14 on Basys 3)
const UNROUTED_USER_IO_BALLS = new Map([
  ['E18', { bank: 14, desc: 'Unconnected Artix-7 Bank 14 User I/O' }]
]);

const VALID_CPG236_USER_IO_PINS = new Set([
  ...PIN_BY_PACKAGE.keys(),
  ...UNROUTED_USER_IO_BALLS.keys()
]);

const VALID_VIVADO_IOSTANDARDS = new Set([
  'LVCMOS33',
  'LVTTL',
  'LVCMOS25',
  'LVCMOS18',
  'LVCMOS15',
  'LVCMOS12',
  'TMDS_33',
  'DIFF_HSTL_II_18'
]);

function inferQuadrantBank(rIdx, col) {
  if (rIdx <= 2 && col >= 13) return 16;
  if (col >= 13) return 14;
  if (rIdx <= 12 && col <= 6) return 35;
  return 34;
}

/**
 * Returns full 19x19 (361-position) BGA grid metadata for the Xilinx Artix-7 `cpg236` package.
 * Returned array has 361 entries (`ball`, `row`, `col`, `type`, `basys3Role`, `bank`, ...)
 * and also exposes `.rows` (19x19 2D matrix) and `.byBall` (`Map`) for convenience.
 */
export function getCpg236Grid() {
  const flat = [];
  const rows2d = [];
  const byBall = new Map();

  for (let rIdx = 0; rIdx < CPG236_ROWS.length; rIdx++) {
    const row = CPG236_ROWS[rIdx];
    const rowArr = [];

    for (let cIdx = 0; cIdx < CPG236_COLS.length; cIdx++) {
      const col = CPG236_COLS[cIdx];
      const ball = `${row}${col}`;
      const basysPin = PIN_BY_PACKAGE.get(ball);
      let cell;

      if (basysPin) {
        cell = {
          ball,
          row,
          col,
          rowIndex: rIdx,
          colIndex: cIdx,
          type: 'user-io',
          basys3Role: basysPin.role,
          canonicalPort: basysPin.canonicalPort,
          group: basysPin.group,
          bank: basysPin.bank,
          activeLow: basysPin.activeLow,
          iostandard: basysPin.iostandard,
          desc: basysPin.desc
        };
      } else if (UNROUTED_USER_IO_BALLS.has(ball)) {
        const spare = UNROUTED_USER_IO_BALLS.get(ball);
        cell = {
          ball,
          row,
          col,
          rowIndex: rIdx,
          colIndex: cIdx,
          type: 'user-io',
          basys3Role: null,
          canonicalPort: null,
          group: null,
          bank: spare.bank,
          activeLow: false,
          iostandard: 'LVCMOS33',
          desc: spare.desc
        };
      } else if (CPG236_CONFIG_BALLS.has(ball)) {
        cell = {
          ball,
          row,
          col,
          rowIndex: rIdx,
          colIndex: cIdx,
          type: 'config',
          basys3Role: CPG236_CONFIG_BALLS.get(ball),
          canonicalPort: null,
          group: 'CONFIG',
          bank: 0,
          activeLow: false,
          iostandard: null,
          desc: `Dedicated Bank 0 ${CPG236_CONFIG_BALLS.get(ball)}`
        };
      } else {
        // CPG236 physical geometry: outer 3-ring perimeter + central 7x7 power/ground island;
        // intermediate moat is depopulated ('nc').
        const inOuterPerimeter = rIdx <= 2 || rIdx >= 16 || col <= 3 || col >= 17;
        const inCentralIsland = rIdx >= 6 && rIdx <= 12 && col >= 7 && col <= 13;

        if (!inOuterPerimeter && !inCentralIsland) {
          cell = {
            ball,
            row,
            col,
            rowIndex: rIdx,
            colIndex: cIdx,
            type: 'nc',
            basys3Role: null,
            canonicalPort: null,
            group: null,
            bank: null,
            activeLow: false,
            iostandard: null,
            desc: 'Depopulated / No Connect (CPG236 inner moat)'
          };
        } else {
          // Deterministic realistic distribution of GND vs VCCO/VCCINT/VCCAUX balls
          const isCornerGnd =
            (rIdx === 0 && (col === 1 || col === 19)) ||
            (rIdx === 18 && col === 1);
          const isGnd = isCornerGnd || ((rIdx + col) % 2 === 0);
          const bank = inCentralIsland ? null : inferQuadrantBank(rIdx, col);
          const railName = isGnd
            ? 'GND'
            : inCentralIsland
              ? ((rIdx + col) % 3 === 0 ? 'VCCAUX (1.8V)' : 'VCCINT (1.0V)')
              : `VCCO_${bank} (3.3V)`;
          cell = {
            ball,
            row,
            col,
            rowIndex: rIdx,
            colIndex: cIdx,
            type: isGnd ? 'gnd' : 'vcc',
            basys3Role: railName,
            canonicalPort: null,
            group: isGnd ? 'GND' : 'PWR',
            bank,
            activeLow: false,
            iostandard: null,
            desc: railName
          };
        }
      }

      flat.push(cell);
      rowArr.push(cell);
      byBall.set(ball, cell);
    }

    rows2d.push(rowArr);
  }

  Object.defineProperties(flat, {
    rows: { value: rows2d, enumerable: false },
    byBall: { value: byBall, enumerable: false }
  });

  return flat;
}

/**
 * Strips inline Tcl `#` comments while respecting `{...}` and `"..."` blocks,
 * and joins multi-line commands (backslash continuations & unclosed braces/brackets).
 */
function extractTclStatements(xdcText) {
  const rawLines = String(xdcText || '').replace(/\r\n/g, '\n').split('\n');
  const statements = [];
  let buf = '';
  let startLine = 1;
  let braceDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    const raw = rawLines[i];

    // Strip comment outside braces/quotes
    let cleaned = '';
    let inQuotes = false;
    let localBrace = 0;
    for (let c = 0; c < raw.length; c++) {
      const ch = raw[c];
      if (ch === '\\' && c + 1 < raw.length) {
        cleaned += ch + raw[c + 1];
        c++;
        continue;
      }
      if (ch === '"' && localBrace === 0) {
        inQuotes = !inQuotes;
        cleaned += ch;
        continue;
      }
      if (!inQuotes) {
        if (ch === '{') localBrace++;
        else if (ch === '}' && localBrace > 0) localBrace--;
        else if (ch === '#' && localBrace === 0 && (c === 0 || /\s|;/.test(raw[c - 1]))) {
          break;
        }
      }
      cleaned += ch;
    }

    const trimmedRight = cleaned.replace(/\s+$/, '');
    const hasLineCont = /\\$/.test(trimmedRight);
    const piece = hasLineCont ? trimmedRight.slice(0, -1) : trimmedRight;

    if (!buf.trim() && !piece.trim()) {
      continue;
    }
    if (!buf.trim()) {
      startLine = lineNo;
    }
    buf += (buf ? ' ' : '') + piece;

    // Recalculate nesting depth on accumulated buffer
    braceDepth = 0;
    bracketDepth = 0;
    inQuotes = false;
    for (let c = 0; c < buf.length; c++) {
      const ch = buf[c];
      if (ch === '\\' && c + 1 < buf.length) {
        c++;
        continue;
      }
      if (ch === '"' && braceDepth === 0) {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === '{') braceDepth++;
        else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
        else if (ch === '[') bracketDepth++;
        else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      }
    }

    if (!hasLineCont && braceDepth === 0 && bracketDepth === 0) {
      // Split top-level semicolons
      let seg = '';
      let bDepth = 0;
      let kDepth = 0;
      let q = false;
      for (let c = 0; c < buf.length; c++) {
        const ch = buf[c];
        if (ch === '"' && bDepth === 0) q = !q;
        else if (!q) {
          if (ch === '{') bDepth++;
          else if (ch === '}') bDepth = Math.max(0, bDepth - 1);
          else if (ch === '[') kDepth++;
          else if (ch === ']') kDepth = Math.max(0, kDepth - 1);
          else if (ch === ';' && bDepth === 0 && kDepth === 0) {
            if (seg.trim()) statements.push({ text: seg.trim(), line: startLine });
            seg = '';
            continue;
          }
        }
        seg += ch;
      }
      if (seg.trim()) {
        statements.push({ text: seg.trim(), line: startLine });
      }
      buf = '';
    }
  }

  if (buf.trim()) {
    statements.push({ text: buf.trim(), line: startLine });
  }

  return statements;
}

/**
 * Tokenizes a single Tcl command into top-level words, keeping `{...}` and `[...]` intact.
 */
function tokenizeTclWords(stmt) {
  const tokens = [];
  let i = 0;
  const n = stmt.length;

  while (i < n) {
    while (i < n && /\s/.test(stmt[i])) i++;
    if (i >= n) break;

    if (stmt[i] === '{') {
      let depth = 1;
      let start = i + 1;
      i++;
      while (i < n && depth > 0) {
        if (stmt[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (stmt[i] === '{') depth++;
        else if (stmt[i] === '}') depth--;
        i++;
      }
      tokens.push({ type: 'brace', value: stmt.slice(start, i - 1).trim() });
    } else if (stmt[i] === '[') {
      let depth = 1;
      let start = i + 1;
      i++;
      while (i < n && depth > 0) {
        if (stmt[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (stmt[i] === '[') depth++;
        else if (stmt[i] === ']') depth--;
        i++;
      }
      tokens.push({ type: 'bracket', value: stmt.slice(start, i - 1).trim() });
    } else if (stmt[i] === '"') {
      let start = i + 1;
      i++;
      while (i < n && stmt[i] !== '"') {
        if (stmt[i] === '\\' && i + 1 < n) i += 2;
        else i++;
      }
      tokens.push({ type: 'quote', value: stmt.slice(start, i).trim() });
      i++;
    } else {
      let start = i;
      while (i < n && !/\s/.test(stmt[i])) {
        // Keep sw[0] attached as a single word if `[` follows a word char directly!
        if (stmt[i] === '[') {
          let depth = 1;
          i++;
          while (i < n && depth > 0) {
            if (stmt[i] === '[') depth++;
            else if (stmt[i] === ']') depth--;
            i++;
          }
        } else {
          i++;
        }
      }
      tokens.push({ type: 'word', value: stmt.slice(start, i) });
    }
  }

  return tokens;
}

/**
 * Extracts target port names/patterns from a `[get_ports ...]` expression.
 */
function extractGetPortsTargets(expr) {
  const inner = String(expr || '').trim();
  if (!/^get_ports\b/i.test(inner)) return null;

  const words = tokenizeTclWords(inner);
  const rawTargets = [];

  for (let i = 1; i < words.length; i++) {
    const w = words[i].value;
    if (w === '-quiet' || w === '-regexp' || w === '-nocase') continue;
    if (w === '-filter' || w === '-of_objects') {
      i++;
      continue;
    }
    if (/^list\b/i.test(w) && words[i].type === 'bracket') {
      const listItems = tokenizeTclWords(w).slice(1);
      for (const li of listItems) {
        if (li.value) rawTargets.push(li.value);
      }
      continue;
    }
    // Inside `{ sw[0] }` or `{sw[0] sw[1]}`, split whitespace-separated port tokens
    const splitItems = w.split(/\s+/).map((s) => s.replace(/^\{|\}$/g, '').trim()).filter(Boolean);
    rawTargets.push(...splitItems);
  }

  return rawTargets;
}

function globToRegExp(pattern) {
  let re = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') re += '.*';
    else if (ch === '?') re += '.';
    else if ('\\^$.|+()[]{}'.includes(ch)) re += '\\' + ch;
    else re += ch;
  }
  re += '$';
  return new RegExp(re);
}

function isWildcardTarget(target) {
  return target.includes('*') || target.includes('?');
}

function isNumericToken(val) {
  return typeof val === 'string' && /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(val.trim());
}

/**
 * Extracts target object kind & patterns from a Tcl token representing
 * `[get_ports ...]`, `[get_clocks ...]`, `[get_cells ...]`, `[get_pins ...]`,
 * `[get_nets ...]`, `[get_pblocks ...]`, `[all_inputs]`, `[all_outputs]`,
 * `[all_registers]`, or plain `{...}` / word tokens.
 */
function extractTclObjectTargets(tok) {
  if (!tok) return null;
  const rawVal = typeof tok === 'string' ? tok.trim() : String(tok.value || '').trim();
  if (!rawVal) return null;

  const isBracket = typeof tok === 'object' && tok.type === 'bracket';
  const bracketRe = /^(get_(ports|clocks|cells|pins|nets|pblocks)|all_(inputs|outputs|registers))\b/i;

  if (isBracket || bracketRe.test(rawVal)) {
    const words = tokenizeTclWords(rawVal);
    if (words.length === 0) return null;
    const fn = words[0].value.toLowerCase();
    if (fn === 'all_inputs') return { kind: 'all_inputs', patterns: ['*'], raw: `[${rawVal}]` };
    if (fn === 'all_outputs') return { kind: 'all_outputs', patterns: ['*'], raw: `[${rawVal}]` };
    if (fn === 'all_registers') return { kind: 'all_registers', patterns: ['*'], raw: `[${rawVal}]` };

    const kindMatch = fn.match(/^get_(ports|clocks|cells|pins|nets|pblocks)$/);
    const kind = kindMatch ? kindMatch[1] : 'generic';
    const patterns = [];
    for (let i = 1; i < words.length; i++) {
      const w = words[i];
      const v = w.value;
      if (v === '-quiet' || v === '-regexp' || v === '-nocase' || v === '-hierarchical' || v === '-hier' || v === '-leaf') {
        continue;
      }
      if (v === '-filter' || v === '-of_objects' || v === '-include_generated_clocks') {
        if (v !== '-include_generated_clocks') i++;
        continue;
      }
      if (w.type === 'bracket') {
        if (/^list\b/i.test(v)) {
          const listItems = tokenizeTclWords(v).slice(1);
          for (const li of listItems) {
            if (li.value) patterns.push(li.value);
          }
        } else {
          const nested = extractTclObjectTargets(w);
          if (nested && nested.patterns.length > 0) patterns.push(...nested.patterns);
        }
        continue;
      }
      const splitItems = v
        .split(/\s+/)
        .map((s) => s.replace(/^\{|\}$/g, '').trim())
        .filter(Boolean);
      patterns.push(...splitItems);
    }
    return { kind, patterns, raw: `[${rawVal}]` };
  }

  // Handle brace blocks containing nested `[get_clocks ...]` or whitespace-separated names
  if (typeof tok === 'object' && tok.type === 'brace' && rawVal.includes('[')) {
    const innerWords = tokenizeTclWords(rawVal);
    const patterns = [];
    let inferredKind = 'generic';
    for (const iw of innerWords) {
      const sub = extractTclObjectTargets(iw);
      if (sub) {
        if (inferredKind === 'generic' && sub.kind !== 'generic') inferredKind = sub.kind;
        patterns.push(...sub.patterns);
      }
    }
    return { kind: inferredKind, patterns, raw: `{${rawVal}}` };
  }

  const patterns = rawVal
    .split(/\s+/)
    .map((s) => s.replace(/^\{|\}$/g, '').trim())
    .filter(Boolean);
  return { kind: 'generic', patterns, raw: rawVal };
}

function parsePblockRangeToken(rawToken) {
  const token = String(rawToken || '').trim().toUpperCase();
  if (!token) return null;

  const sliceRange = token.match(/^SLICE_X(\d+)Y(\d+):SLICE_X(\d+)Y(\d+)$/);
  if (sliceRange) {
    const xA = Number(sliceRange[1]);
    const yA = Number(sliceRange[2]);
    const xB = Number(sliceRange[3]);
    const yB = Number(sliceRange[4]);
    return {
      type: 'SLICE',
      x0: Math.max(0, Math.min(65, Math.min(xA, xB))),
      y0: Math.max(0, Math.min(149, Math.min(yA, yB))),
      x1: Math.max(0, Math.min(65, Math.max(xA, xB))),
      y1: Math.max(0, Math.min(149, Math.max(yA, yB))),
      raw: token
    };
  }

  const singleSlice = token.match(/^SLICE_X(\d+)Y(\d+)$/);
  if (singleSlice) {
    const sx = Math.max(0, Math.min(65, Number(singleSlice[1])));
    const sy = Math.max(0, Math.min(149, Number(singleSlice[2])));
    return { type: 'SLICE', x0: sx, y0: sy, x1: sx, y1: sy, raw: token };
  }

  const crRange = token.match(/^CLOCKREGION_X(\d+)Y(\d+)(?::CLOCKREGION_X(\d+)Y(\d+))?$/);
  if (crRange) {
    const crX0 = Math.min(Number(crRange[1]), Number(crRange[3] ?? crRange[1]));
    const crX1 = Math.max(Number(crRange[1]), Number(crRange[3] ?? crRange[1]));
    const crY0 = Math.min(Number(crRange[2]), Number(crRange[4] ?? crRange[2]));
    const crY1 = Math.max(Number(crRange[2]), Number(crRange[4] ?? crRange[2]));
    // Artix-7 xc7a35t clock region bounds: X0=[0..32], X1=[33..65]; Y0=[0..49], Y1=[50..99], Y2=[100..149]
    const x0 = crX0 <= 0 ? 0 : 33;
    const x1 = crX1 <= 0 ? 32 : 65;
    const y0 = Math.max(0, Math.min(2, crY0)) * 50;
    const y1 = Math.min(149, Math.max(0, Math.min(2, crY1)) * 50 + 49);
    return {
      type: 'CLOCKREGION',
      crX0,
      crY0,
      crX1,
      crY1,
      x0,
      y0,
      x1,
      y1,
      raw: token
    };
  }

  return null;
}

function recomputePblockSliceBounds(pb) {
  if (!pb.ranges || pb.ranges.length === 0) {
    pb.sliceBounds = null;
    return;
  }
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of pb.ranges) {
    if (r.x0 < x0) x0 = r.x0;
    if (r.y0 < y0) y0 = r.y0;
    if (r.x1 > x1) x1 = r.x1;
    if (r.y1 > y1) y1 = r.y1;
  }
  pb.sliceBounds = Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
}

function applyPropertyPair(entry, rawKey, rawVal, line, warnings) {
  const key = String(rawKey || '').toUpperCase();
  const val = String(rawVal ?? '').trim();

  if (key === 'PACKAGE_PIN' || key === 'LOC') {
    entry.pin = val.toUpperCase();
  } else if (key === 'IOSTANDARD') {
    entry.iostandard = val.toUpperCase();
  } else if (key === 'PULLUP') {
    entry.pullup = /^(true|1|yes|on)$/i.test(val);
  } else if (key === 'PULLDOWN') {
    entry.pulldown = /^(true|1|yes|on)$/i.test(val);
  } else if (key === 'PULLTYPE') {
    entry.pullup = val.toUpperCase() === 'PULLUP';
  } else if (key === 'SLEW') {
    entry.slew = val.toUpperCase();
  } else if (key === 'DRIVE') {
    const num = Number(val);
    if (!Number.isNaN(num)) entry.drive = num;
  } else if (key === 'IOB' || key === 'KEEP' || key === 'DONT_TOUCH' || key === 'MARK_DEBUG') {
    entry[key.toLowerCase()] = val;
  } else if (warnings) {
    warnings.push({
      code: 'XDC-PROP-1',
      severity: 'WARNING',
      message: `Unrecognized port property '${rawKey}' with value '${val}'.`,
      line
    });
  }

  if (!entry.line) {
    entry.line = line;
  }
}

/**
 * Normalizes top-module port definitions from `analyzeVerilogSources`, Yosys JSON, or string lists
 * into individual bit-level logical ports (`clk`, `sw[0]..sw[15]`, etc.).
 */
export function expandTopPortBits(topPorts = []) {
  const bits = [];
  if (!topPorts) return bits;

  // Support Yosys module ports dictionary `{ clk: { direction: 'input', bits: [2] }, ... }`
  if (!Array.isArray(topPorts) && typeof topPorts === 'object') {
    const entries = Object.entries(topPorts.ports && typeof topPorts.ports === 'object' ? topPorts.ports : topPorts);
    const converted = entries.map(([name, info]) => {
      if (typeof info === 'number') {
        return { name, dir: 'inout', width: info, msb: info > 1 ? info - 1 : null, lsb: info > 1 ? 0 : null };
      }
      const w = Array.isArray(info?.bits) ? info.bits.length : (info?.width || 1);
      return {
        name,
        dir: info?.dir || info?.direction || 'inout',
        width: w,
        msb: info?.msb ?? (w > 1 ? w - 1 : null),
        lsb: info?.lsb ?? (w > 1 ? 0 : null)
      };
    });
    return expandTopPortBits(converted);
  }

  for (const rawPort of topPorts) {
    if (!rawPort) continue;
    if (typeof rawPort === 'string') {
      const rangeMatch = rawPort.trim().match(/^([A-Za-z_\\][A-Za-z0-9_$]*)\s*\[\s*(\d+)\s*:\s*(\d+)\s*\]$/);
      if (rangeMatch) {
        const [, base, mStr, lStr] = rangeMatch;
        const msb = Number(mStr);
        const lsb = Number(lStr);
        const min = Math.min(msb, lsb);
        const max = Math.max(msb, lsb);
        for (let idx = min; idx <= max; idx++) {
          bits.push({ bitName: `${base}[${idx}]`, baseName: base, bitIndex: idx, minIndex: min, width: max - min + 1, dir: 'inout', isVector: true });
        }
      } else {
        const bitMatch = rawPort.trim().match(/^([A-Za-z_\\][A-Za-z0-9_$]*)\[\s*(\d+)\s*\]$/);
        if (bitMatch) {
          bits.push({ bitName: `${bitMatch[1]}[${bitMatch[2]}]`, baseName: bitMatch[1], bitIndex: Number(bitMatch[2]), minIndex: 0, width: 1, dir: 'inout', isVector: true });
        } else {
          const name = rawPort.trim();
          bits.push({ bitName: name, baseName: name, bitIndex: null, minIndex: 0, width: 1, dir: 'inout', isVector: false });
        }
      }
      continue;
    }

    const name = String(rawPort.name || '').trim();
    if (!name) continue;
    const dir = String(rawPort.dir || rawPort.direction || 'inout').toLowerCase();

    // Check if name already contains [idx]
    const explicitBit = name.match(/^([A-Za-z_\\][A-Za-z0-9_$]*)\[\s*(\d+)\s*\]$/);
    if (explicitBit) {
      bits.push({
        bitName: `${explicitBit[1]}[${explicitBit[2]}]`,
        baseName: explicitBit[1],
        bitIndex: Number(explicitBit[2]),
        minIndex: 0,
        width: 1,
        dir,
        isVector: true
      });
      continue;
    }

    const hasDiffRange =
      rawPort.msb !== undefined &&
      rawPort.msb !== null &&
      rawPort.lsb !== undefined &&
      rawPort.lsb !== null &&
      Number(rawPort.msb) !== Number(rawPort.lsb);
    const width = Number(rawPort.width) || (hasDiffRange ? Math.abs(Number(rawPort.msb) - Number(rawPort.lsb)) + 1 : 1);
    const isVector = Boolean(rawPort.isVector || rawPort.vector || width > 1 || hasDiffRange);

    if (!isVector) {
      bits.push({
        bitName: name,
        baseName: name,
        bitIndex: null,
        minIndex: 0,
        width: 1,
        dir,
        isVector: false
      });
    } else {
      const lsb = rawPort.lsb !== undefined && rawPort.lsb !== null ? Number(rawPort.lsb) : 0;
      const msb = rawPort.msb !== undefined && rawPort.msb !== null ? Number(rawPort.msb) : lsb + width - 1;
      const min = Math.min(msb, lsb);
      const max = Math.max(msb, lsb);
      for (let idx = min; idx <= max; idx++) {
        bits.push({
          bitName: `${name}[${idx}]`,
          baseName: name,
          bitIndex: idx,
          minIndex: min,
          width: max - min + 1,
          dir,
          isVector: true
        });
      }
    }
  }

  return bits;
}

/**
 * Parses a Vivado `.xdc` constraints file into structured port assignments, wildcard rules,
 * clock specifications, and syntax warnings.
 *
 * @param {string} xdcText
 * @param {Array|object|null} [topPorts=null] Optional top ports to expand wildcard constraints immediately
 */
export function parseXdc(xdcText = '', topPorts = null) {
  const ports = {};
  const wildcards = [];
  const clocks = [];
  const generatedClocks = [];
  const inputDelays = [];
  const outputDelays = [];
  const falsePaths = [];
  const multicyclePaths = [];
  const maxDelays = [];
  const minDelays = [];
  const clockGroups = [];
  const clockUncertainties = [];
  const pblocksMap = new Map();
  const waivers = [];
  const config = {};
  const syntaxWarnings = [];
  const statements = extractTclStatements(xdcText);

  const ensurePblock = (name, line) => {
    const clean = String(name || '').trim();
    if (!clean) return null;
    if (!pblocksMap.has(clean)) {
      pblocksMap.set(clean, {
        name: clean,
        ranges: [],
        sliceBounds: null,
        cells: [],
        line
      });
    }
    return pblocksMap.get(clean);
  };

  // Pre-seed concrete ports if topPorts were supplied
  const expandedBits = topPorts ? expandTopPortBits(topPorts) : [];

  for (const { text, line } of statements) {
    const tokens = tokenizeTclWords(text);
    if (tokens.length === 0) continue;

    const cmd = tokens[0].value;

    if (cmd === 'set_property') {
      // Check if target is `[current_design]` (valid Vivado bitstream/config constraint)
      const lastTok = tokens[tokens.length - 1];
      if (lastTok && lastTok.type === 'bracket' && /^current_design\b/i.test(lastTok.value)) {
        const cfgArgs = tokens.slice(1, tokens.length - 1).filter((t) => t.value !== '-quiet');
        if (cfgArgs.length >= 2) {
          config[cfgArgs[0].value.toUpperCase()] = cfgArgs[1].value;
        }
        continue;
      }

      // Locate `[get_ports ...]`
      const getPortsIdx = tokens.findIndex((t) => t.type === 'bracket' && /^get_ports\b/i.test(t.value));
      if (getPortsIdx === -1) {
        if (lastTok && lastTok.type === 'bracket' && /^(get_nets|get_cells|get_pins|get_clocks|get_iobanks|get_pblocks)\b/i.test(lastTok.value)) {
          continue;
        }
        syntaxWarnings.push({
          code: 'XDC-SYNTAX-1',
          severity: 'WARNING',
          message: `set_property missing [get_ports ...] target: '${text}'`,
          line
        });
        continue;
      }

      const targets = extractGetPortsTargets(tokens[getPortsIdx].value);
      if (!targets || targets.length === 0) {
        syntaxWarnings.push({
          code: 'XDC-SYNTAX-2',
          severity: 'WARNING',
          message: `Empty port target list in [get_ports]: '${text}'`,
          line
        });
        continue;
      }

      // Parse either `-dict { KEY VAL ... }` or `KEY VAL`
      const propPairs = [];
      const dictFlagIdx = tokens.findIndex((t, idx) => idx > 0 && idx < getPortsIdx && t.value === '-dict');
      if (dictFlagIdx !== -1) {
        const dictTok = tokens[dictFlagIdx + 1];
        if (!dictTok) {
          syntaxWarnings.push({
            code: 'XDC-SYNTAX-3',
            severity: 'WARNING',
            message: `Missing dictionary body after -dict in set_property.`,
            line
          });
          continue;
        }
        const dictWords = tokenizeTclWords(dictTok.value);
        if (dictWords.length % 2 !== 0) {
          syntaxWarnings.push({
            code: 'XDC-SYNTAX-4',
            severity: 'WARNING',
            message: `Odd number of tokens inside -dict { ${dictTok.value} }.`,
            line
          });
        }
        for (let k = 0; k + 1 < dictWords.length; k += 2) {
          propPairs.push([dictWords[k].value, dictWords[k + 1].value]);
        }
      } else {
        // Standard `set_property [-quiet] PROP VALUE [get_ports ...]`
        const args = tokens.slice(1, getPortsIdx).filter((t) => t.value !== '-quiet');
        if (args.length < 2) {
          syntaxWarnings.push({
            code: 'XDC-SYNTAX-5',
            severity: 'WARNING',
            message: `Malformed set_property arguments: '${text}'`,
            line
          });
          continue;
        }
        propPairs.push([args[0].value, args[1].value]);
      }

      for (const target of targets) {
        if (isWildcardTarget(target)) {
          const wildcardProps = {};
          for (const [k, v] of propPairs) {
            applyPropertyPair(wildcardProps, k, v, line, syntaxWarnings);
          }
          delete wildcardProps.line;
          wildcards.push({
            pattern: target,
            properties: wildcardProps,
            line
          });

          // Apply immediately to any already-known concrete ports matching the wildcard
          const regex = globToRegExp(target);
          for (const existingPort of Object.keys(ports)) {
            if (regex.test(existingPort)) {
              Object.assign(ports[existingPort], wildcardProps);
            }
          }
        } else {
          if (!ports[target]) {
            // Seed with any prior matching wildcards first
            const baseEntry = { line };
            for (const wc of wildcards) {
              if (globToRegExp(wc.pattern).test(target)) {
                Object.assign(baseEntry, wc.properties);
              }
            }
            ports[target] = baseEntry;
          }
          for (const [k, v] of propPairs) {
            applyPropertyPair(ports[target], k, v, line, syntaxWarnings);
          }
        }
      }
    } else if (cmd === 'create_clock') {
      let name = null;
      let periodNs = NaN;
      let waveform = null;
      let port = null;

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-name' && tokens[i + 1]) {
          name = tokens[++i].value;
        } else if (tok.value === '-period' && tokens[i + 1]) {
          periodNs = Number(tokens[++i].value);
        } else if (tok.value === '-waveform' && tokens[i + 1]) {
          const wfParts = tokens[++i].value.split(/\s+/).map(Number);
          if (wfParts.length >= 2 && ! wfParts.some(Number.isNaN)) {
            waveform = [wfParts[0], wfParts[1]];
          }
        } else if (tok.value === '-add') {
          continue;
        } else if (tok.type === 'bracket' && /^get_ports\b/i.test(tok.value)) {
          const targets = extractGetPortsTargets(tok.value);
          if (targets && targets.length > 0) {
            port = targets[0];
          }
        }
      }

      if (!port || Number.isNaN(periodNs) || periodNs <= 0) {
        syntaxWarnings.push({
          code: 'XDC-CLOCK-1',
          severity: 'WARNING',
          message: `Invalid create_clock constraint (requires positive -period and [get_ports ...]): '${text}'`,
          line
        });
      } else {
        clocks.push({
          name: name || port,
          port,
          periodNs,
          frequencyMhz: Number((1000 / periodNs).toFixed(3)),
          ...(waveform ? { waveform } : {}),
          line
        });
      }
    } else if (cmd === 'create_generated_clock') {
      let name = null;
      let sourceObj = null;
      let masterClock = null;
      let divideBy = null;
      let multiplyBy = null;
      let invert = false;
      let targetObj = null;

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-name' && tokens[i + 1]) {
          name = tokens[++i].value;
        } else if (tok.value === '-source' && tokens[i + 1]) {
          sourceObj = extractTclObjectTargets(tokens[++i]);
        } else if (tok.value === '-master_clock' && tokens[i + 1]) {
          const mcObj = extractTclObjectTargets(tokens[++i]);
          masterClock = mcObj?.patterns?.[0] || null;
        } else if (tok.value === '-divide_by' && tokens[i + 1]) {
          const v = Number(tokens[++i].value);
          if (Number.isFinite(v) && v > 0) divideBy = v;
        } else if (tok.value === '-multiply_by' && tokens[i + 1]) {
          const v = Number(tokens[++i].value);
          if (Number.isFinite(v) && v > 0) multiplyBy = v;
        } else if (tok.value === '-duty_cycle' && tokens[i + 1]) {
          i++;
        } else if (tok.value === '-edges' && tokens[i + 1]) {
          i++;
        } else if (tok.value === '-edge_shift' && tokens[i + 1]) {
          i++;
        } else if (tok.value === '-invert') {
          invert = true;
        } else if (tok.value === '-add' || tok.value === '-combinational' || tok.value === '-quiet') {
          continue;
        } else if (!tok.value.startsWith('-')) {
          targetObj = extractTclObjectTargets(tok);
        }
      }

      const targetName = targetObj?.patterns?.[0] || null;
      generatedClocks.push({
        name: name || targetName || `gen_clk_${generatedClocks.length}`,
        source: sourceObj?.patterns?.[0] || null,
        sourceKind: sourceObj?.kind || null,
        sourcePatterns: sourceObj?.patterns || [],
        masterClock,
        divideBy: divideBy ?? (multiplyBy ? 1 : 2),
        multiplyBy: multiplyBy ?? 1,
        invert,
        target: targetName,
        targetKind: targetObj?.kind || null,
        targetPatterns: targetObj?.patterns || [],
        raw: text,
        line
      });
    } else if (cmd === 'set_input_delay' || cmd === 'set_output_delay') {
      let clock = null;
      let hasMax = false;
      let hasMin = false;
      let valueNs = NaN;
      let targetObj = null;

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-clock' && tokens[i + 1]) {
          const clkObj = extractTclObjectTargets(tokens[++i]);
          clock = clkObj?.patterns?.[0] || null;
        } else if (tok.value === '-max') {
          hasMax = true;
        } else if (tok.value === '-min') {
          hasMin = true;
        } else if (tok.value === '-reference_pin' && tokens[i + 1]) {
          i++;
        } else if (
          tok.value === '-clock_fall' ||
          tok.value === '-add_delay' ||
          tok.value === '-rise' ||
          tok.value === '-fall' ||
          tok.value === '-network_latency_included' ||
          tok.value === '-source_latency_included' ||
          tok.value === '-quiet'
        ) {
          continue;
        } else if (tok.type === 'word' && isNumericToken(tok.value) && Number.isNaN(valueNs)) {
          valueNs = Number(tok.value);
        } else if (tok.type === 'bracket' || !tok.value.startsWith('-')) {
          targetObj = extractTclObjectTargets(tok);
        }
      }

      if (clock && Number.isFinite(valueNs) && targetObj && targetObj.patterns.length > 0) {
        const isMax = hasMax || !hasMin;
        const isMin = hasMin || !hasMax;
        const mode = hasMax && !hasMin ? 'max' : hasMin && !hasMax ? 'min' : 'both';
        const rec = {
          clock,
          valueNs,
          mode,
          isMax,
          isMin,
          maxNs: isMax ? valueNs : null,
          minNs: isMin ? valueNs : null,
          ports: targetObj.patterns,
          targetKind: targetObj.kind,
          raw: text,
          line
        };
        if (cmd === 'set_input_delay') inputDelays.push(rec);
        else outputDelays.push(rec);
      }
    } else if (cmd === 'set_false_path') {
      let hasSetup = false;
      let hasHold = false;
      let from = null;
      const through = [];
      let to = null;

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-setup') hasSetup = true;
        else if (tok.value === '-hold') hasHold = true;
        else if ((tok.value === '-from' || tok.value === '-rise_from' || tok.value === '-fall_from') && tokens[i + 1]) {
          from = extractTclObjectTargets(tokens[++i]);
        } else if ((tok.value === '-through' || tok.value === '-rise_through' || tok.value === '-fall_through') && tokens[i + 1]) {
          const th = extractTclObjectTargets(tokens[++i]);
          if (th) through.push(th);
        } else if ((tok.value === '-to' || tok.value === '-rise_to' || tok.value === '-fall_to') && tokens[i + 1]) {
          to = extractTclObjectTargets(tokens[++i]);
        }
      }

      const setup = hasSetup || !hasHold;
      const hold = hasHold || !hasSetup;
      falsePaths.push({
        setup,
        hold,
        mode: hasSetup && !hasHold ? 'setup' : hasHold && !hasSetup ? 'hold' : 'both',
        from,
        through,
        to,
        raw: text,
        line
      });
    } else if (cmd === 'set_multicycle_path') {
      let hasSetup = false;
      let hasHold = false;
      let reference = null;
      let multiplier = NaN;
      let from = null;
      const through = [];
      let to = null;

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-setup') hasSetup = true;
        else if (tok.value === '-hold') hasHold = true;
        else if (tok.value === '-start') reference = 'start';
        else if (tok.value === '-end') reference = 'end';
        else if ((tok.value === '-from' || tok.value === '-rise_from' || tok.value === '-fall_from') && tokens[i + 1]) {
          from = extractTclObjectTargets(tokens[++i]);
        } else if ((tok.value === '-through' || tok.value === '-rise_through' || tok.value === '-fall_through') && tokens[i + 1]) {
          const th = extractTclObjectTargets(tokens[++i]);
          if (th) through.push(th);
        } else if ((tok.value === '-to' || tok.value === '-rise_to' || tok.value === '-fall_to') && tokens[i + 1]) {
          to = extractTclObjectTargets(tokens[++i]);
        } else if (tok.type === 'word' && isNumericToken(tok.value) && Number.isNaN(multiplier)) {
          multiplier = Number(tok.value);
        }
      }

      if (Number.isFinite(multiplier)) {
        const setup = hasSetup || !hasHold;
        const hold = hasHold;
        multicyclePaths.push({
          multiplier,
          cycles: multiplier,
          setup,
          hold,
          mode: setup && hold ? 'both' : hold ? 'hold' : 'setup',
          reference: reference || (hold && !setup ? 'start' : 'end'),
          from,
          through,
          to,
          raw: text,
          line
        });
      }
    } else if (cmd === 'set_max_delay' || cmd === 'set_min_delay') {
      let valueNs = NaN;
      let datapathOnly = false;
      let from = null;
      const through = [];
      let to = null;

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-datapath_only') {
          datapathOnly = true;
        } else if ((tok.value === '-from' || tok.value === '-rise_from' || tok.value === '-fall_from') && tokens[i + 1]) {
          from = extractTclObjectTargets(tokens[++i]);
        } else if ((tok.value === '-through' || tok.value === '-rise_through' || tok.value === '-fall_through') && tokens[i + 1]) {
          const th = extractTclObjectTargets(tokens[++i]);
          if (th) through.push(th);
        } else if ((tok.value === '-to' || tok.value === '-rise_to' || tok.value === '-fall_to') && tokens[i + 1]) {
          to = extractTclObjectTargets(tokens[++i]);
        } else if (tok.type === 'word' && isNumericToken(tok.value) && Number.isNaN(valueNs)) {
          valueNs = Number(tok.value);
        }
      }

      if (Number.isFinite(valueNs)) {
        const rec = {
          valueNs,
          ...(cmd === 'set_max_delay' ? { datapathOnly } : {}),
          from,
          through,
          to,
          raw: text,
          line
        };
        if (cmd === 'set_max_delay') maxDelays.push(rec);
        else minDelays.push(rec);
      }
    } else if (cmd === 'set_clock_groups') {
      let relation = 'asynchronous';
      let name = null;
      const groups = [];

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-asynchronous') relation = 'asynchronous';
        else if (tok.value === '-logically_exclusive') relation = 'logically_exclusive';
        else if (tok.value === '-physically_exclusive') relation = 'physically_exclusive';
        else if (tok.value === '-name' && tokens[i + 1]) name = tokens[++i].value;
        else if (tok.value === '-group' && tokens[i + 1]) {
          const grpObj = extractTclObjectTargets(tokens[++i]);
          if (grpObj && grpObj.patterns.length > 0) {
            groups.push(grpObj.patterns);
          }
        }
      }

      if (groups.length >= 2) {
        clockGroups.push({
          name,
          relation,
          asynchronous: relation === 'asynchronous',
          groups,
          raw: text,
          line
        });
      }
    } else if (cmd === 'set_clock_uncertainty') {
      let hasSetup = false;
      let hasHold = false;
      let valueNs = NaN;
      let from = null;
      let to = null;
      const targets = [];

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-setup') hasSetup = true;
        else if (tok.value === '-hold') hasHold = true;
        else if ((tok.value === '-from' || tok.value === '-rise_from' || tok.value === '-fall_from') && tokens[i + 1]) {
          from = extractTclObjectTargets(tokens[++i]);
        } else if ((tok.value === '-to' || tok.value === '-rise_to' || tok.value === '-fall_to') && tokens[i + 1]) {
          to = extractTclObjectTargets(tokens[++i]);
        } else if (tok.type === 'word' && isNumericToken(tok.value) && Number.isNaN(valueNs)) {
          valueNs = Number(tok.value);
        } else if (tok.type === 'bracket' || !tok.value.startsWith('-')) {
          const tgtObj = extractTclObjectTargets(tok);
          if (tgtObj && tgtObj.patterns.length > 0) targets.push(...tgtObj.patterns);
        }
      }

      if (Number.isFinite(valueNs)) {
        const setup = hasSetup || !hasHold;
        const hold = hasHold || !hasSetup;
        clockUncertainties.push({
          valueNs,
          setup,
          hold,
          mode: hasSetup && !hasHold ? 'setup' : hasHold && !hasSetup ? 'hold' : 'both',
          from,
          to,
          targets,
          raw: text,
          line
        });
      }
    } else if (cmd === 'create_pblock') {
      const pbNameTok = tokens.slice(1).find((t) => !t.value.startsWith('-'));
      if (pbNameTok) {
        ensurePblock(pbNameTok.value, line);
      }
    } else if (cmd === 'resize_pblock') {
      let pbName = null;
      const addRanges = [];
      const removeRanges = [];

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-add' && tokens[i + 1]) {
          const rawSpec = tokens[++i].value;
          for (const part of rawSpec.split(/\s+/).filter(Boolean)) {
            const parsedRange = parsePblockRangeToken(part);
            if (parsedRange) addRanges.push(parsedRange);
          }
        } else if (tok.value === '-remove' && tokens[i + 1]) {
          const rawSpec = tokens[++i].value;
          for (const part of rawSpec.split(/\s+/).filter(Boolean)) {
            removeRanges.push(part.toUpperCase());
          }
        } else if (tok.type === 'bracket' && /^get_pblocks\b/i.test(tok.value)) {
          const obj = extractTclObjectTargets(tok);
          if (obj?.patterns?.[0]) pbName = obj.patterns[0];
        } else if (!tok.value.startsWith('-') && !pbName) {
          pbName = tok.value;
        }
      }

      if (pbName) {
        const pb = ensurePblock(pbName, line);
        for (const r of addRanges) pb.ranges.push(r);
        if (removeRanges.length > 0) {
          pb.ranges = pb.ranges.filter((r) => !removeRanges.includes(r.raw));
        }
        recomputePblockSliceBounds(pb);
      }
    } else if (cmd === 'add_cells_to_pblock') {
      let pbName = null;
      let includeTop = false;
      const cellPatterns = [];

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-top') {
          includeTop = true;
        } else if (tok.value === '-quiet' || tok.value === '-clear_locs' || tok.value === '-add_primitives') {
          continue;
        } else if (tok.type === 'bracket' && /^get_pblocks\b/i.test(tok.value)) {
          const obj = extractTclObjectTargets(tok);
          if (obj?.patterns?.[0]) pbName = obj.patterns[0];
        } else if (tok.type === 'bracket' && /^get_cells\b/i.test(tok.value)) {
          const obj = extractTclObjectTargets(tok);
          if (obj?.patterns?.length) cellPatterns.push(...obj.patterns);
        } else if (!tok.value.startsWith('-')) {
          if (!pbName) {
            pbName = tok.value;
          } else {
            const obj = extractTclObjectTargets(tok);
            if (obj?.patterns?.length) cellPatterns.push(...obj.patterns);
          }
        }
      }

      if (pbName) {
        const pb = ensurePblock(pbName, line);
        if (includeTop) pb.cells.push('*');
        for (const pat of cellPatterns) {
          if (!pb.cells.includes(pat)) pb.cells.push(pat);
        }
      }
    } else if (cmd === 'create_waiver') {
      let id = null;
      let type = null;
      let description = '';
      let user = null;
      const objects = [];

      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.value === '-id' && tokens[i + 1]) {
          id = tokens[++i].value;
        } else if (tok.value === '-type' && tokens[i + 1]) {
          type = tokens[++i].value;
        } else if (tok.value === '-description' && tokens[i + 1]) {
          description = tokens[++i].value;
        } else if (tok.value === '-user' && tokens[i + 1]) {
          user = tokens[++i].value;
        } else if ((tok.value === '-objects' || tok.value === '-strings') && tokens[i + 1]) {
          const obj = extractTclObjectTargets(tokens[++i]);
          if (obj?.patterns?.length) objects.push(...obj.patterns);
        }
      }

      if (id) {
        waivers.push({
          id: id.trim(),
          type: type ? type.toUpperCase() : null,
          description: description || `Waived via create_waiver -id ${id.trim()}`,
          user,
          objects,
          raw: text,
          line
        });
      }
    } else if (
      /^(set_input_jitter|set_operating_conditions|current_design|set_clock_latency|set_disable_timing|set_case_analysis|remove_cells_from_pblock|delete_pblocks)$/.test(cmd)
    ) {
      // Valid auxiliary SDC/XDC timing commands
      continue;
    } else {
      syntaxWarnings.push({
        code: 'XDC-CMD-1',
        severity: 'WARNING',
        message: `Unsupported or unrecognized XDC command '${cmd}'.`,
        line
      });
    }
  }

  // If topPorts were passed, expand wildcards onto any port bit not yet explicitly created
  if (expandedBits.length > 0 && wildcards.length > 0) {
    for (const bit of expandedBits) {
      for (const wc of wildcards) {
        if (globToRegExp(wc.pattern).test(bit.bitName)) {
          if (!ports[bit.bitName]) {
            ports[bit.bitName] = { ...wc.properties, line: wc.line };
          } else {
            // Fill only properties not explicitly overridden after the wildcard
            for (const [k, v] of Object.entries(wc.properties)) {
              if (ports[bit.bitName][k] === undefined) {
                ports[bit.bitName][k] = v;
              }
            }
          }
        }
      }
    }
  }

  const pblocks = [...pblocksMap.values()];

  return {
    ports,
    wildcards,
    clocks,
    generatedClocks,
    inputDelays,
    outputDelays,
    falsePaths,
    multicyclePaths,
    maxDelays,
    minDelays,
    clockGroups,
    clockUncertainties,
    pblocks,
    waivers,
    config,
    syntaxWarnings
  };
}

/**
 * Resolves effective constraints for a logical port bit by combining wildcard rules and explicit port entries.
 */
function resolveEffectivePortConstraint(bit, parsedXdc) {
  const portsMap = parsedXdc?.ports || {};
  const wildcards = parsedXdc?.wildcards || [];
  const candidates = [bit.bitName];
  if (!bit.isVector && bit.width === 1) {
    candidates.push(`${bit.baseName}[0]`);
  }

  let effective = null;

  for (const wc of wildcards) {
    const re = globToRegExp(wc.pattern);
    if (candidates.some((c) => re.test(c))) {
      effective = { ...(effective || {}), ...wc.properties, line: wc.line };
    }
  }

  for (const cand of candidates) {
    if (portsMap[cand]) {
      effective = { ...(effective || {}), ...portsMap[cand] };
      break;
    }
  }

  return effective;
}

const SECTION_TITLES = {
  CLK: 'Clock signal (100 MHz On-Board Oscillator)',
  SW: 'Switches',
  LED: 'LEDs',
  SEG: '7 Segment Display — Cathodes & Decimal Point (Active-Low)',
  AN: '7 Segment Display — Digit Anodes (Active-Low)',
  BTN: 'Buttons',
  VGA: 'VGA Connector',
  UART: 'USB-RS232 Interface',
  JA: 'Pmod Header JA',
  JB: 'Pmod Header JB',
  JC: 'Pmod Header JC',
  JXADC: 'Pmod Header JXADC',
  USB_HID: 'USB HID (PS/2)',
  QSPI: 'Quad SPI Flash',
  OTHER: 'User I/O Constraints'
};

/**
 * Generates a clean, well-commented Digilent/Vivado 2025.2 compatible `.xdc` file.
 *
 * @param {Record<string, object|string>|Map|Array} portAssignments
 * @param {Array<{name?: string, port: string, periodNs?: number, frequencyMhz?: number}>|null} [clockSpecs=[]]
 * @returns {string}
 */
export function generateXdc(portAssignments = {}, clockSpecs = []) {
  const normalized = [];

  if (portAssignments instanceof Map) {
    for (const [port, spec] of portAssignments.entries()) {
      normalized.push(typeof spec === 'string' ? { port, pin: spec } : { port, ...spec });
    }
  } else if (Array.isArray(portAssignments)) {
    for (const item of portAssignments) {
      if (!item) continue;
      normalized.push({
        port: item.port || item.name || item.signal,
        pin: item.pin || item.packagePin,
        iostandard: item.iostandard,
        pullup: item.pullup,
        slew: item.slew,
        drive: item.drive
      });
    }
  } else if (portAssignments && typeof portAssignments === 'object') {
    for (const [port, spec] of Object.entries(portAssignments)) {
      if (!spec) continue;
      normalized.push(typeof spec === 'string' ? { port, pin: spec } : { port, ...spec });
    }
  }

  // Group entries by official Basys 3 section order
  const grouped = new Map();
  for (const key of Object.keys(SECTION_TITLES)) {
    grouped.set(key, []);
  }

  const autoDetectedClocks = [];

  for (const item of normalized) {
    if (!item.port || !item.pin) continue;
    const pin = String(item.pin).toUpperCase();
    const basysEntry = PIN_BY_PACKAGE.get(pin);
    const groupKey = basysEntry ? basysEntry.group : 'OTHER';
    const iostandard = (item.iostandard || basysEntry?.iostandard || 'LVCMOS33').toUpperCase();

    grouped.get(groupKey).push({
      port: item.port,
      pin,
      iostandard,
      pullup: Boolean(item.pullup),
      slew: item.slew ? String(item.slew).toUpperCase() : null,
      drive: item.drive ?? null,
      basysEntry
    });

    if (pin === BASYS3_PART.clockPin) {
      autoDetectedClocks.push({
        name: 'sys_clk_pin',
        port: item.port,
        periodNs: Number((1000 / BASYS3_PART.clockMhz).toFixed(2))
      });
    }
  }

  const effectiveClocks =
    clockSpecs === null || clockSpecs === false
      ? []
      : Array.isArray(clockSpecs) && clockSpecs.length > 0
        ? clockSpecs
        : autoDetectedClocks;

  const clocksByPort = new Map();
  for (const clk of effectiveClocks) {
    if (!clk || !clk.port) continue;
    const periodNs = Number(
      clk.periodNs ?? (clk.frequencyMhz ? 1000 / Number(clk.frequencyMhz) : 10.0)
    );
    clocksByPort.set(clk.port, {
      name: clk.name || 'sys_clk_pin',
      port: clk.port,
      periodNs: Number.isFinite(periodNs) && periodNs > 0 ? periodNs : 10.0
    });
  }

  const lines = [
    `## ============================================================================`,
    `## Digilent Basys 3 (${BASYS3_PART.part}) Master Constraints (.xdc)`,
    `## Generated by WEBverilog.FPGA — Compatible with AMD Vivado 2025.2`,
    `## ============================================================================`,
    ``,
    `## Configuration options (prevents [DRC CFGBVS-1] during Vivado write_bitstream)`,
    `set_property CONFIG_VOLTAGE 3.3 [current_design]`,
    `set_property CFGBVS VCCO [current_design]`
  ];

  const emittedClockPorts = new Set();

  for (const [groupKey, items] of grouped.entries()) {
    if (items.length === 0) continue;

    // Sort pins within section by canonical index so sw[0]..sw[15] appear in clean ascending order
    items.sort((a, b) => {
      const ia = a.basysEntry?.index ?? 999;
      const ib = b.basysEntry?.index ?? 999;
      if (ia !== ib) return ia - ib;
      return a.port.localeCompare(b.port, undefined, { numeric: true });
    });

    lines.push(``);
    lines.push(`## ${SECTION_TITLES[groupKey]}`);

    for (const item of items) {
      const dictParts = [
        `PACKAGE_PIN ${item.pin.padEnd(4, ' ')}`,
        `IOSTANDARD ${item.iostandard}`
      ];
      if (item.pullup) dictParts.push('PULLUP TRUE');
      if (item.slew) dictParts.push(`SLEW ${item.slew}`);
      if (item.drive !== null && item.drive !== undefined) dictParts.push(`DRIVE ${item.drive}`);

      const comment = item.basysEntry
        ? ` ; # ${item.basysEntry.canonicalPort} (${item.basysEntry.desc})`
        : '';
      lines.push(`set_property -dict { ${dictParts.join('   ')} } [get_ports {${item.port}}]${comment}`);

      if (clocksByPort.has(item.port)) {
        const clk = clocksByPort.get(item.port);
        const half = Number((clk.periodNs / 2).toFixed(3));
        lines.push(
          `create_clock -add -name ${clk.name} -period ${clk.periodNs.toFixed(2)} -waveform {0 ${half}} [get_ports {${clk.port}}]`
        );
        emittedClockPorts.add(item.port);
      }
    }
  }

  // Emit any remaining clock constraints whose ports were not in portAssignments
  for (const [port, clk] of clocksByPort.entries()) {
    if (emittedClockPorts.has(port)) continue;
    const half = Number((clk.periodNs / 2).toFixed(3));
    lines.push(``);
    lines.push(`## Timing Clock Constraint`);
    lines.push(
      `create_clock -add -name ${clk.name} -period ${clk.periodNs.toFixed(2)} -waveform {0 ${half}} [get_ports {${clk.port}}]`
    );
  }

  lines.push(``);
  return lines.join('\n');
}

/**
 * Classifies a port baseName + optional bit index to a canonical Digilent Basys 3 pin entry.
 */
function matchBasys3PinForBit(bit, hasExplicitBtnC) {
  const rawBase = bit.baseName;
  const clean = rawBase.replace(/^(i_|o_|io_|in_|out_)/i, '');
  const lower = clean.toLowerCase();

  // Extract trailing index on scalar ports such as `sw0`, `led_12`, `ja3`, `an_2`
  let idx = bit.bitIndex;
  let stem = lower;
  if (idx === null) {
    const m = lower.match(/^([a-z]+?)_?(\d+)$/);
    if (m && !['clk100', 'clk100mhz', 'ps2'].includes(lower)) {
      stem = m[1];
      idx = Number(m[2]);
    }
  }

  const pickFromGroup = (groupName, bitIdx) => {
    const list = PINS_BY_GROUP.get(groupName) || [];
    const indexed = list.filter((p) => p.index !== null);
    const pool = indexed.length > 0 ? indexed : list;
    const resolvedIdx =
      bitIdx === null
        ? 0
        : bitIdx < pool.length
          ? bitIdx
          : bitIdx - (bit.minIndex || 0);
    return resolvedIdx >= 0 && resolvedIdx < pool.length ? pool[resolvedIdx] : null;
  };

  // 1. System Clock -> W5
  if (
    idx === null &&
    /^(clk|clock|sys_?clk|clk_?100m(hz)?|gclk|mclk|clk_?in)$/i.test(clean)
  ) {
    return PIN_BY_CANONICAL.get('clk');
  }

  // 2. Named Pushbuttons (btnC, btnU, btnL, btnR, btnD) & Reset -> btnC (U18)
  if (idx === null) {
    if (/^btn_?c$/i.test(clean)) return PIN_BY_CANONICAL.get('btnC');
    if (/^btn_?u$/i.test(clean)) return PIN_BY_CANONICAL.get('btnU');
    if (/^btn_?l$/i.test(clean)) return PIN_BY_CANONICAL.get('btnL');
    if (/^btn_?r$/i.test(clean)) return PIN_BY_CANONICAL.get('btnR');
    if (/^btn_?d$/i.test(clean)) return PIN_BY_CANONICAL.get('btnD');
    if (!hasExplicitBtnC && /^(rst|reset|sys_?rst|rst_?p|rst_?n|reset_?n)$/i.test(clean)) {
      return PIN_BY_CANONICAL.get('btnC');
    }
  }

  // Vector buttons btn[4:0] -> [btnC, btnU, btnL, btnR, btnD]
  if (/^(btn|btns|button|buttons)$/.test(stem)) {
    return pickFromGroup('BTN', idx);
  }

  // 3. Slide Switches sw[0..15]
  if (/^(sw|switch|switches|dip_?sw)$/.test(stem)) {
    return pickFromGroup('SW', idx);
  }

  // 4. User LEDs led[0..15]
  if (/^(led|leds|ld)$/.test(stem)) {
    return pickFromGroup('LED', idx);
  }

  // 5. 7-Segment Cathodes seg[0..6] & Decimal Point dp
  if (idx === null && /^(dp|seg_?dp|decimal_?point|dot)$/i.test(clean)) {
    return PIN_BY_CANONICAL.get('dp');
  }
  if (idx === null && /^(ca|cb|cc|cd|ce|cf|cg|seg_?[a-g])$/i.test(clean)) {
    const ch = clean.slice(-1).toLowerCase().charCodeAt(0) - 97;
    return PIN_BY_CANONICAL.get(`seg[${ch}]`);
  }
  if (/^(seg|segs|segment|segments|cathode|cathodes|sseg|seven_?seg)$/.test(stem)) {
    if (idx === 7) return PIN_BY_CANONICAL.get('dp');
    return pickFromGroup('SEG', idx);
  }

  // 6. 7-Segment Anodes an[0..3]
  if (/^(an|anode|anodes|seg_?an|digit|digits)$/.test(stem)) {
    return pickFromGroup('AN', idx);
  }

  // 7. VGA Red / Green / Blue / Hsync / Vsync
  if (/^(vgared|vga_?red|vga_?r)$/.test(stem) || (stem === 'red' && bit.width === 4)) {
    const reds = BASYS3_PINS.filter((p) => p.canonicalPort.startsWith('vgaRed['));
    const rIdx = idx === null ? 0 : idx < 4 ? idx : idx - (bit.minIndex || 0);
    return reds[rIdx] || null;
  }
  if (/^(vgagreen|vga_?green|vga_?g)$/.test(stem) || (stem === 'green' && bit.width === 4)) {
    const greens = BASYS3_PINS.filter((p) => p.canonicalPort.startsWith('vgaGreen['));
    const gIdx = idx === null ? 0 : idx < 4 ? idx : idx - (bit.minIndex || 0);
    return greens[gIdx] || null;
  }
  if (/^(vgablue|vga_?blue|vga_?b)$/.test(stem) || (stem === 'blue' && bit.width === 4)) {
    const blues = BASYS3_PINS.filter((p) => p.canonicalPort.startsWith('vgaBlue['));
    const bIdx = idx === null ? 0 : idx < 4 ? idx : idx - (bit.minIndex || 0);
    return blues[bIdx] || null;
  }
  if (idx === null && /^(hsync|vga_?hsync|vga_?hs|hs)$/i.test(clean)) {
    return PIN_BY_CANONICAL.get('Hsync');
  }
  if (idx === null && /^(vsync|vga_?vsync|vga_?vs|vs)$/i.test(clean)) {
    return PIN_BY_CANONICAL.get('Vsync');
  }

  // 8. USB-RS232 UART
  if (idx === null && /^(rsrx|rs_?rx|uart_?rxd?|rxd|rx|serial_?rx)$/i.test(clean)) {
    return PIN_BY_CANONICAL.get('RsRx');
  }
  if (idx === null && /^(rstx|rs_?tx|uart_?txd?|txd|tx|serial_?tx)$/i.test(clean)) {
    return PIN_BY_CANONICAL.get('RsTx');
  }

  // 9. Pmod Headers JA, JB, JC, JXADC
  if (/^(ja|pmod_?ja)$/.test(stem)) return pickFromGroup('JA', idx);
  if (/^(jb|pmod_?jb)$/.test(stem)) return pickFromGroup('JB', idx);
  if (/^(jc|pmod_?jc)$/.test(stem)) return pickFromGroup('JC', idx);
  if (/^(jxadc|pmod_?jxadc|xadc)$/.test(stem)) return pickFromGroup('JXADC', idx);

  // 10. USB HID PS/2
  if (idx === null && /^(ps2clk|ps2_?clk|ps2c)$/i.test(clean)) {
    return PIN_BY_CANONICAL.get('PS2Clk');
  }
  if (idx === null && /^(ps2data|ps2_?data|ps2d)$/i.test(clean)) {
    return PIN_BY_CANONICAL.get('PS2Data');
  }

  // 11. Quad-SPI Flash
  if (idx === null && /^(qspicsn|qspi_?cs_?n|flash_?cs_?n)$/i.test(clean)) {
    return PIN_BY_CANONICAL.get('QspiCSn');
  }
  if (/^(qspidb|qspi_?db|qspi_?dq|qspi_?io)$/.test(stem)) {
    const qspiData = BASYS3_PINS.filter((p) => p.canonicalPort.startsWith('QspiDB['));
    const qIdx = idx === null ? 0 : idx < 4 ? idx : idx - (bit.minIndex || 0);
    return qspiData[qIdx] || null;
  }

  return null;
}

/**
 * Automatically matches scalar & vector top-module ports to official Digilent Basys 3 pins.
 * Never assigns two logical port bits to the same physical FPGA ball.
 *
 * @param {Array|object} topPorts
 * @returns {Record<string, { pin: string, iostandard: 'LVCMOS33', role: string }>}
 */
export function autoAssignBasys3Pins(topPorts = []) {
  const expandedBits = expandTopPortBits(topPorts);
  const hasExplicitBtnC = expandedBits.some((b) => /^btn_?c$/i.test(b.baseName));
  const assignments = {};
  const usedPins = new Set();

  for (const bit of expandedBits) {
    const matched = matchBasys3PinForBit(bit, hasExplicitBtnC);
    if (matched && !usedPins.has(matched.pin)) {
      usedPins.add(matched.pin);
      assignments[bit.bitName] = {
        pin: matched.pin,
        iostandard: 'LVCMOS33',
        role: matched.role
      };
    }
  }

  return assignments;
}

/**
 * Runs authentic Vivado 2025.2 DRC, Synthesis & Timing Methodology checks against top-level ports,
 * parsed XDC constraints, and synthesis cell statistics.
 *
 * Checks:
 *  - `[DRC NSTD-1]` (`ERROR`): Unspecified or `DEFAULT` I/O standard on any port bit
 *  - `[DRC UCIO-1]` (`ERROR`): Unconstrained logical port bit missing `PACKAGE_PIN`
 *  - `[DRC B3IO-1]` (`ERROR`): Duplicate physical pin assignment or invalid `xc7a35tcpg236-1` pin/IOSTANDARD
 *  - `[Synth 8-327]` (`WARNING`): Inferred combinational latches (`synthStats.latch > 0`)
 *  - `[TIMING-17]` (`CRITICAL WARNING`): Sequential cells (`synthStats.ff > 0`) without `create_clock`
 *  - `[Methodology CDC-1]` (`INFO`): Asynchronous button / UART RX external inputs entering clocked logic
 *
 * @param {Array|object} topPorts
 * @param {object|string} parsedXdc
 * @param {object} [synthStats={}]
 * @returns {Array<{ id: string, severity: 'ERROR'|'CRITICAL WARNING'|'WARNING'|'INFO', category: string, message: string, file?: string, line?: number }>}
 */
export function runVivadoDrc(topPorts = [], parsedXdc = null, synthStats = {}) {
  const xdc =
    typeof parsedXdc === 'string'
      ? parseXdc(parsedXdc, topPorts)
      : parsedXdc || parseXdc('', topPorts);

  const expandedBits = expandTopPortBits(topPorts);
  const results = [];

  // Propagate any XDC syntax warnings
  if (Array.isArray(xdc.syntaxWarnings)) {
    for (const warn of xdc.syntaxWarnings) {
      results.push({
        id: warn.code || 'XDC-SYNTAX-1',
        severity: 'WARNING',
        category: 'Constraints',
        message: `[${warn.code || 'XDC-SYNTAX-1'}] ${warn.message}`,
        line: warn.line
      });
    }
  }

  const missingIoStandardPorts = [];
  const missingPinPorts = [];
  const pinOwners = new Map(); // pin -> [{ bitName, line }]
  const asyncButtonOrUartPorts = [];

  for (const bit of expandedBits) {
    const constraint = resolveEffectivePortConstraint(bit, xdc);
    const pin = constraint?.pin ? String(constraint.pin).toUpperCase() : null;
    const iostd = constraint?.iostandard ? String(constraint.iostandard).toUpperCase() : null;

    if (!iostd || iostd === 'DEFAULT') {
      missingIoStandardPorts.push(bit.bitName);
    } else if (!VALID_VIVADO_IOSTANDARDS.has(iostd)) {
      results.push({
        id: 'DRC B3IO-1',
        severity: 'ERROR',
        category: 'Pin Planning',
        message: `[DRC B3IO-1] Invalid I/O Standard '${iostd}' on port '${bit.bitName}' for Artix-7 ${BASYS3_PART.part} (expected LVCMOS33 on 3.3V HR banks).`,
        ...(constraint?.line ? { line: constraint.line } : {})
      });
    }

    if (!pin) {
      missingPinPorts.push(bit.bitName);
    } else {
      if (!VALID_CPG236_USER_IO_PINS.has(pin)) {
        results.push({
          id: 'DRC B3IO-1',
          severity: 'ERROR',
          category: 'Pin Planning',
          message: `[DRC B3IO-1] Invalid PACKAGE_PIN '${pin}' assigned to port '${bit.bitName}': ball '${pin}' is not a bonded user I/O pin on ${BASYS3_PART.part}.`,
          ...(constraint?.line ? { line: constraint.line } : {})
        });
      } else {
        if (!pinOwners.has(pin)) {
          pinOwners.set(pin, []);
        }
        pinOwners.get(pin).push({ bitName: bit.bitName, line: constraint?.line });

        const basysMeta = PIN_BY_PACKAGE.get(pin);
        if (basysMeta && (basysMeta.group === 'BTN' || basysMeta.canonicalPort === 'RsRx')) {
          asyncButtonOrUartPorts.push(`${bit.bitName} (${pin})`);
        }
      }
    }
  }

  const totalBits = expandedBits.length;

  if (missingIoStandardPorts.length > 0) {
    const preview = missingIoStandardPorts.slice(0, 12).join(', ') +
      (missingIoStandardPorts.length > 12 ? `, ... (+${missingIoStandardPorts.length - 12} more)` : '');
    results.push({
      id: 'DRC NSTD-1',
      severity: 'ERROR',
      category: 'Pin Planning',
      message: `[DRC NSTD-1] Unspecified I/O Standard: ${missingIoStandardPorts.length} out of ${totalBits} logical port(s) use I/O standard (IOSTANDARD) value 'DEFAULT', instead of a user assigned specific value (e.g. LVCMOS33). Problem ports: ${preview}.`
    });
  }

  if (missingPinPorts.length > 0) {
    const preview = missingPinPorts.slice(0, 12).join(', ') +
      (missingPinPorts.length > 12 ? `, ... (+${missingPinPorts.length - 12} more)` : '');
    results.push({
      id: 'DRC UCIO-1',
      severity: 'ERROR',
      category: 'Pin Planning',
      message: `[DRC UCIO-1] Unconstrained Logical Port: ${missingPinPorts.length} out of ${totalBits} logical port(s) have no user assigned specific location constraint (PACKAGE_PIN). Problem ports: ${preview}.`
    });
  }

  for (const [pin, owners] of pinOwners.entries()) {
    if (owners.length > 1) {
      const names = owners.map((o) => o.bitName).join(', ');
      const line = owners.find((o) => o.line)?.line;
      results.push({
        id: 'DRC B3IO-1',
        severity: 'ERROR',
        category: 'Pin Planning',
        message: `[DRC B3IO-1] Conflicting PACKAGE_PIN Assignment: Multiple logical ports (${names}) are assigned to the same physical ball '${pin}' on ${BASYS3_PART.part}.`,
        ...(line ? { line } : {})
      });
    }
  }

  const latchCount = Number(
    synthStats?.latch ?? synthStats?.latches ?? synthStats?.numLatches ?? 0
  );
  if (latchCount > 0) {
    results.push({
      id: 'Synth 8-327',
      severity: 'WARNING',
      category: 'Synthesis',
      message: `[Synth 8-327] Inferred ${latchCount} combinational latch(es) in design; verify all combinational always/case/if blocks assign every output on all paths.`
    });
  }

  const ffCount = Number(
    synthStats?.ff ?? synthStats?.dff ?? synthStats?.numFf ?? synthStats?.registers ?? 0
  );
  const clockList = Array.isArray(xdc.clocks) ? xdc.clocks : [];
  if (ffCount > 0 && clockList.length === 0) {
    results.push({
      id: 'TIMING-17',
      severity: 'CRITICAL WARNING',
      category: 'Timing',
      message: `[TIMING-17] The clock pin(s) of ${ffCount} sequential cell(s) are not reached by a timing clock. Add a 'create_clock -period 10.00 [get_ports clk]' constraint in your XDC file.`
    });
  }

  if ((ffCount > 0 || clockList.length > 0) && asyncButtonOrUartPorts.length > 0) {
    const preview = asyncButtonOrUartPorts.slice(0, 8).join(', ');
    results.push({
      id: 'Methodology CDC-1',
      severity: 'INFO',
      category: 'Methodology',
      message: `[Methodology CDC-1] Asynchronous external input(s) present (${preview}): recommend 2-FF CDC synchronizer (and debounce filter for mechanical buttons) when sampling in the 100 MHz clock domain.`
    });
  }

  // Apply XDC create_waiver rules so waived DRC findings do not count as active violations
  const waivers = Array.isArray(xdc.waivers) ? xdc.waivers : [];
  if (waivers.length > 0) {
    for (const item of results) {
      const itemIdUpper = String(item.id || '').trim().toUpperCase();
      const matchedWaiver = waivers.find((w) => {
        const wIdUpper = String(w.id || '').trim().toUpperCase();
        if (!wIdUpper) return false;
        const idMatches =
          itemIdUpper === wIdUpper ||
          itemIdUpper.endsWith(` ${wIdUpper}`) ||
          itemIdUpper.endsWith(wIdUpper);
        if (!idMatches) return false;
        if (Array.isArray(w.objects) && w.objects.length > 0) {
          const msg = String(item.message || '');
          return w.objects.some((objPat) => {
            if (objPat === '*') return true;
            if (msg.includes(objPat)) return true;
            return globToRegExp(objPat).test(msg);
          });
        }
        return true;
      });
      if (matchedWaiver) {
        item.waived = true;
        item.waiverDesc = matchedWaiver.description || `Waived via create_waiver -id ${matchedWaiver.id}`;
        item.originalSeverity = item.severity;
        item.severity = 'WAIVED';
      }
    }
  }

  return results;
}
