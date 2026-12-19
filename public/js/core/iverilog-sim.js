/**
 * WEBverilog.FPGA — Real Icarus Verilog (ivlpp + ivl + vvp) WebAssembly Simulation Engine
 * File: public/js/core/iverilog-sim.js
 *
 * Universal ES Module (runs in Browser Web Worker, Browser main thread, and Node.js):
 *  - Executes authentic Icarus Verilog (`ivlpp.wasm` -> `ivl.wasm` -> `vvp.wasm`) in-memory via MEMFS
 *  - Supports IEEE-1364 & SystemVerilog-2012 (`generation:2012`)
 *  - Dispatches to a dedicated Web Worker (`./iverilog-worker.js`) in browsers with a hard timeout watchdog
 *  - Automatically supplies behavioral Xilinx 7-Series primitive stubs when referenced but undefined
 *  - Automatically injects `$dumpfile` / `$dumpvars` and watchdog `$finish` when missing from testbenches
 *  - Returns the exact same result schema as `runBehavioralSimulation` in `./behavioral-sim.js`
 */

const VENDOR_BASE_URL = new URL('../../vendor/iverilog/', import.meta.url);

const DATA_FILE_EXTS = new Set(['.mem', '.hex', '.dat', '.txt', '.mif', '.coe', '.bin']);
const HEADER_FILE_EXTS = new Set(['.vh', '.svh', '.h']);
const VERILOG_FILE_EXTS = new Set(['.v', '.sv', '.vl', '.verilog']);

const VERILOG_KEYWORDS = new Set([
  'module', 'endmodule', 'macromodule', 'input', 'output', 'inout', 'wire', 'reg', 'logic',
  'bit', 'byte', 'shortint', 'int', 'longint', 'integer', 'real', 'realtime', 'time', 'tri',
  'always', 'always_ff', 'always_comb', 'always_latch', 'initial', 'final', 'assign',
  'begin', 'end', 'if', 'else', 'case', 'casez', 'casex', 'endcase', 'for', 'while',
  'repeat', 'forever', 'do', 'function', 'endfunction', 'task', 'endtask', 'generate',
  'endgenerate', 'genvar', 'parameter', 'localparam', 'defparam', 'posedge', 'negedge',
  'or', 'and', 'not', 'nand', 'nor', 'xor', 'xnor', 'buf', 'bufif0', 'bufif1', 'notif0',
  'notif1', 'pulldown', 'pullup', 'specify', 'endspecify', 'primitive', 'endprimitive',
  'typedef', 'enum', 'struct', 'package', 'endpackage', 'interface', 'endinterface',
  'signed', 'unsigned', 'supply0', 'supply1', 'wand', 'wor', 'event', 'fork', 'join'
]);

// ============================================================================
// 1. XILINX 7-SERIES & IP BEHAVIORAL SIMULATION STUBS
// ============================================================================

const XILINX_SIM_STUBS = Object.freeze({
  BUFG: `module BUFG (output wire O, input wire I);
  assign O = I;
endmodule`,

  IBUF: `module IBUF #(
  parameter IBUF_LOW_PWR = "TRUE",
  parameter IOSTANDARD = "DEFAULT"
) (
  output wire O,
  input  wire I
);
  assign O = I;
endmodule`,

  OBUF: `module OBUF #(
  parameter CAPACITANCE = "DONT_CARE",
  parameter integer DRIVE = 12,
  parameter IOSTANDARD = "DEFAULT",
  parameter SLEW = "SLOW"
) (
  output wire O,
  input  wire I
);
  assign O = I;
endmodule`,

  IBUFDS: `module IBUFDS #(
  parameter DIFF_TERM = "FALSE",
  parameter IBUF_LOW_PWR = "TRUE",
  parameter IOSTANDARD = "DEFAULT"
) (
  output wire O,
  input  wire I,
  input  wire IB
);
  assign O = I;
endmodule`,

  OBUFDS: `module OBUFDS #(
  parameter IOSTANDARD = "DEFAULT",
  parameter SLEW = "SLOW"
) (
  output wire O,
  output wire OB,
  input  wire I
);
  assign O  = I;
  assign OB = ~I;
endmodule`,

  ODDR: `module ODDR #(
  parameter DDR_CLK_EDGE = "OPPOSITE_EDGE",
  parameter [0:0] INIT = 1'b0,
  parameter SRTYPE = "SYNC"
) (
  output wire Q,
  input  wire C,
  input  wire CE,
  input  wire D1,
  input  wire D2,
  input  wire R,
  input  wire S
);
  reg q1 = INIT;
  reg q2 = INIT;
  always @(posedge C) begin
    if (R) q1 <= 1'b0;
    else if (S) q1 <= 1'b1;
    else if (CE) q1 <= D1;
  end
  always @(negedge C) begin
    if (R) q2 <= 1'b0;
    else if (S) q2 <= 1'b1;
    else if (CE) q2 <= D2;
  end
  assign Q = C ? q1 : q2;
endmodule`,

  IDDR: `module IDDR #(
  parameter DDR_CLK_EDGE = "OPPOSITE_EDGE",
  parameter [0:0] INIT_Q1 = 1'b0,
  parameter [0:0] INIT_Q2 = 1'b0,
  parameter SRTYPE = "SYNC"
) (
  output reg  Q1 = INIT_Q1,
  output reg  Q2 = INIT_Q2,
  input  wire C,
  input  wire CE,
  input  wire D,
  input  wire R,
  input  wire S
);
  always @(posedge C) begin
    if (R) Q1 <= 1'b0;
    else if (S) Q1 <= 1'b1;
    else if (CE) Q1 <= D;
  end
  always @(negedge C) begin
    if (R) Q2 <= 1'b0;
    else if (S) Q2 <= 1'b1;
    else if (CE) Q2 <= D;
  end
endmodule`,

  MMCME2_BASE: `module MMCME2_BASE #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter real CLKFBOUT_MULT_F = 5.0,
  parameter real CLKFBOUT_PHASE = 0.0,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter real CLKOUT0_DIVIDE_F = 1.0,
  parameter real CLKOUT0_DUTY_CYCLE = 0.5,
  parameter real CLKOUT0_PHASE = 0.0,
  parameter integer CLKOUT1_DIVIDE = 1,
  parameter real CLKOUT1_DUTY_CYCLE = 0.5,
  parameter real CLKOUT1_PHASE = 0.0,
  parameter integer CLKOUT2_DIVIDE = 1,
  parameter real CLKOUT2_DUTY_CYCLE = 0.5,
  parameter real CLKOUT2_PHASE = 0.0,
  parameter integer CLKOUT3_DIVIDE = 1,
  parameter real CLKOUT3_DUTY_CYCLE = 0.5,
  parameter real CLKOUT3_PHASE = 0.0,
  parameter CLKOUT4_CASCADE = "FALSE",
  parameter integer CLKOUT4_DIVIDE = 1,
  parameter real CLKOUT4_DUTY_CYCLE = 0.5,
  parameter real CLKOUT4_PHASE = 0.0,
  parameter integer CLKOUT5_DIVIDE = 1,
  parameter real CLKOUT5_DUTY_CYCLE = 0.5,
  parameter real CLKOUT5_PHASE = 0.0,
  parameter integer CLKOUT6_DIVIDE = 1,
  parameter real CLKOUT6_DUTY_CYCLE = 0.5,
  parameter real CLKOUT6_PHASE = 0.0,
  parameter integer DIVCLK_DIVIDE = 1,
  parameter real REF_JITTER1 = 0.010,
  parameter STARTUP_WAIT = "FALSE"
) (
  output wire CLKOUT0,
  output wire CLKOUT0B,
  output wire CLKOUT1,
  output wire CLKOUT1B,
  output wire CLKOUT2,
  output wire CLKOUT2B,
  output wire CLKOUT3,
  output wire CLKOUT3B,
  output wire CLKOUT4,
  output wire CLKOUT5,
  output wire CLKOUT6,
  output wire CLKFBOUT,
  output wire CLKFBOUTB,
  output wire LOCKED,
  input  wire CLKIN1,
  input  wire PWRDWN,
  input  wire RST,
  input  wire CLKFBIN
);
  wire active = (RST === 1'b1 || PWRDWN === 1'b1) ? 1'b0 : 1'b1;
  wire clk_pass = active ? CLKIN1 : 1'b0;
  assign CLKOUT0   = clk_pass;
  assign CLKOUT0B  = ~clk_pass;
  assign CLKOUT1   = clk_pass;
  assign CLKOUT1B  = ~clk_pass;
  assign CLKOUT2   = clk_pass;
  assign CLKOUT2B  = ~clk_pass;
  assign CLKOUT3   = clk_pass;
  assign CLKOUT3B  = ~clk_pass;
  assign CLKOUT4   = clk_pass;
  assign CLKOUT5   = clk_pass;
  assign CLKOUT6   = clk_pass;
  assign CLKFBOUT  = clk_pass;
  assign CLKFBOUTB = ~clk_pass;
  assign LOCKED    = active;
endmodule`,

  PLLE2_BASE: `module PLLE2_BASE #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter integer CLKFBOUT_MULT = 5,
  parameter real CLKFBOUT_PHASE = 0.0,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter integer CLKOUT0_DIVIDE = 1,
  parameter real CLKOUT0_DUTY_CYCLE = 0.5,
  parameter real CLKOUT0_PHASE = 0.0,
  parameter integer CLKOUT1_DIVIDE = 1,
  parameter real CLKOUT1_DUTY_CYCLE = 0.5,
  parameter real CLKOUT1_PHASE = 0.0,
  parameter integer CLKOUT2_DIVIDE = 1,
  parameter real CLKOUT2_DUTY_CYCLE = 0.5,
  parameter real CLKOUT2_PHASE = 0.0,
  parameter integer CLKOUT3_DIVIDE = 1,
  parameter real CLKOUT3_DUTY_CYCLE = 0.5,
  parameter real CLKOUT3_PHASE = 0.0,
  parameter integer CLKOUT4_DIVIDE = 1,
  parameter real CLKOUT4_DUTY_CYCLE = 0.5,
  parameter real CLKOUT4_PHASE = 0.0,
  parameter integer CLKOUT5_DIVIDE = 1,
  parameter real CLKOUT5_DUTY_CYCLE = 0.5,
  parameter real CLKOUT5_PHASE = 0.0,
  parameter integer DIVCLK_DIVIDE = 1,
  parameter real REF_JITTER1 = 0.010,
  parameter STARTUP_WAIT = "FALSE"
) (
  output wire CLKOUT0,
  output wire CLKOUT1,
  output wire CLKOUT2,
  output wire CLKOUT3,
  output wire CLKOUT4,
  output wire CLKOUT5,
  output wire CLKFBOUT,
  output wire LOCKED,
  input  wire CLKIN1,
  input  wire PWRDWN,
  input  wire RST,
  input  wire CLKFBIN
);
  wire active = (RST === 1'b1 || PWRDWN === 1'b1) ? 1'b0 : 1'b1;
  wire clk_pass = active ? CLKIN1 : 1'b0;
  assign CLKOUT0  = clk_pass;
  assign CLKOUT1  = clk_pass;
  assign CLKOUT2  = clk_pass;
  assign CLKOUT3  = clk_pass;
  assign CLKOUT4  = clk_pass;
  assign CLKOUT5  = clk_pass;
  assign CLKFBOUT = clk_pass;
  assign LOCKED   = active;
endmodule`,

  STARTUPE2: `module STARTUPE2 #(
  parameter PROG_USR = "FALSE",
  parameter real SIM_CCLK_FREQ = 0.0
) (
  output wire CFGCLK,
  output wire CFGMCLK,
  output wire EOS,
  output wire PREQ,
  input  wire CLK,
  input  wire GSR,
  input  wire GTS,
  input  wire KEYCLEARB,
  input  wire PACK,
  input  wire USRCCLKO,
  input  wire USRCCLKTS,
  input  wire USRDONEO,
  input  wire USRDONETS
);
  assign CFGCLK  = 1'b0;
  assign CFGMCLK = 1'b0;
  assign EOS     = 1'b1;
  assign PREQ    = 1'b0;
endmodule`,

  FDRE: `module FDRE #(
  parameter [0:0] INIT = 1'b0
) (
  output reg  Q = INIT,
  input  wire C,
  input  wire CE,
  input  wire D,
  input  wire R
);
  always @(posedge C) begin
    if (R) Q <= 1'b0;
    else if (CE) Q <= D;
  end
endmodule`,

  FDCE: `module FDCE #(
  parameter [0:0] INIT = 1'b0
) (
  output reg  Q = INIT,
  input  wire C,
  input  wire CE,
  input  wire CLR,
  input  wire D
);
  always @(posedge C or posedge CLR) begin
    if (CLR) Q <= 1'b0;
    else if (CE) Q <= D;
  end
endmodule`,

  FDPE: `module FDPE #(
  parameter [0:0] INIT = 1'b1
) (
  output reg  Q = INIT,
  input  wire C,
  input  wire CE,
  input  wire D,
  input  wire PRE
);
  always @(posedge C or posedge PRE) begin
    if (PRE) Q <= 1'b1;
    else if (CE) Q <= D;
  end
endmodule`,

  FDSE: `module FDSE #(
  parameter [0:0] INIT = 1'b1
) (
  output reg  Q = INIT,
  input  wire C,
  input  wire CE,
  input  wire D,
  input  wire S
);
  always @(posedge C) begin
    if (S) Q <= 1'b1;
    else if (CE) Q <= D;
  end
endmodule`,

  LUT1: `module LUT1 #(parameter [1:0] INIT = 2'h0) (output wire O, input wire I0);
  assign O = INIT[I0];
endmodule`,

  LUT2: `module LUT2 #(parameter [3:0] INIT = 4'h0) (output wire O, input wire I0, input wire I1);
  assign O = INIT[{I1, I0}];
endmodule`,

  LUT3: `module LUT3 #(parameter [7:0] INIT = 8'h0) (output wire O, input wire I0, input wire I1, input wire I2);
  assign O = INIT[{I2, I1, I0}];
endmodule`,

  LUT4: `module LUT4 #(parameter [15:0] INIT = 16'h0) (output wire O, input wire I0, input wire I1, input wire I2, input wire I3);
  assign O = INIT[{I3, I2, I1, I0}];
endmodule`,

  LUT5: `module LUT5 #(parameter [31:0] INIT = 32'h0) (output wire O, input wire I0, input wire I1, input wire I2, input wire I3, input wire I4);
  assign O = INIT[{I4, I3, I2, I1, I0}];
endmodule`,

  LUT6: `module LUT6 #(parameter [63:0] INIT = 64'h0) (output wire O, input wire I0, input wire I1, input wire I2, input wire I3, input wire I4, input wire I5);
  assign O = INIT[{I5, I4, I3, I2, I1, I0}];
endmodule`,

  CARRY4: `module CARRY4 (
  output wire [3:0] CO,
  output wire [3:0] O,
  input  wire       CI,
  input  wire       CYINIT,
  input  wire [3:0] DI,
  input  wire [3:0] S
);
  wire ci_in = (CI === 1'b1 || CI === 1'b0) ? CI : CYINIT;
  assign O[0]  = S[0] ^ ci_in;
  assign CO[0] = S[0] ? ci_in : DI[0];
  assign O[1]  = S[1] ^ CO[0];
  assign CO[1] = S[1] ? CO[0] : DI[1];
  assign O[2]  = S[2] ^ CO[1];
  assign CO[2] = S[2] ? CO[1] : DI[2];
  assign O[3]  = S[3] ^ CO[2];
  assign CO[3] = S[3] ? CO[2] : DI[3];
endmodule`,

  MUXF7: `module MUXF7 (output wire O, input wire I0, input wire I1, input wire S);
  assign O = S ? I1 : I0;
endmodule`,

  MUXF8: `module MUXF8 (output wire O, input wire I0, input wire I1, input wire S);
  assign O = S ? I1 : I0;
endmodule`,

  clk_wiz_0: `module clk_wiz_0 (
  input  wire clk_in1,
  input  wire reset,
  output wire clk_out1,
  output wire locked
);
  assign clk_out1 = clk_in1;
  assign locked   = ~reset;
endmodule`,

  blk_mem_gen_0: `module blk_mem_gen_0 #(
  parameter integer DATA_WIDTH = 8,
  parameter integer ADDR_WIDTH = 8
) (
  input  wire                  clka,
  input  wire                  ena,
  input  wire [0:0]            wea,
  input  wire [ADDR_WIDTH-1:0] addra,
  input  wire [DATA_WIDTH-1:0] dina,
  output reg  [DATA_WIDTH-1:0] douta
);
  reg [DATA_WIDTH-1:0] mem [0:(1<<ADDR_WIDTH)-1];
  always @(posedge clka) begin
    if (ena) begin
      if (wea[0]) mem[addra] <= dina;
      douta <= mem[addra];
    end
  end
endmodule`
});

// ============================================================================
// 2. SOURCE NORMALIZATION, MODULE SCANNING & DIAGNOSTICS PARSER
// ============================================================================

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function stripBom(str) {
  if (typeof str !== 'string') return '';
  return str.charCodeAt(0) === 0xfeff ? str.slice(1) : str;
}

/**
 * Normalize smart quotes & NBSP outside string literals in Verilog sources.
 */
function sanitizeVerilogSource(raw) {
  const s = stripBom(String(raw ?? ''));
  let out = '';
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const next = i + 1 < s.length ? s[i + 1] : '';

    if (inLineComment) {
      out += ch;
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      out += ch;
      if (ch === '*' && next === '/') {
        out += '/';
        i++;
        inBlockComment = false;
      }
      continue;
    }
    if (inString) {
      out += ch;
      if (ch === '\\' && i + 1 < s.length) {
        out += s[++i];
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      out += '//';
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      out += '/*';
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += '"';
      continue;
    }

    if (ch === '\u00a0') {
      out += ' ';
    } else if (ch === '\u200b' || ch === '\u200c' || ch === '\u200d' || ch === '\ufeff') {
      // strip zero-width / stray BOM
    } else if (ch === '\u2018' || ch === '\u2019') {
      out += "'";
    } else if (ch === '\u201c' || ch === '\u201d') {
      out += '"';
    } else {
      out += ch;
    }
  }
  return out;
}

function sanitizeVirtualPath(rawPath, fallback = 'source.v') {
  const cleaned = stripBom(String(rawPath || fallback))
    .replace(/\0/g, '')
    .replace(/\\/g, '/')
    .trim();
  const segs = cleaned
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..');
  return segs.length > 0 ? segs.join('/') : fallback;
}

function getExt(p) {
  const idx = p.lastIndexOf('.');
  return idx >= 0 ? p.slice(idx).toLowerCase() : '';
}

function getDirname(p) {
  const idx = p.lastIndexOf('/');
  return idx > 0 ? p.slice(0, idx) : '';
}

function getBasename(p) {
  const idx = p.lastIndexOf('/');
  return idx >= 0 ? p.slice(idx + 1) : p;
}

function normalizeInputFiles(files = []) {
  const raw = [];
  if (Array.isArray(files)) {
    for (let i = 0; i < files.length; i++) {
      const item = files[i];
      if (!item || typeof item !== 'object') continue;
      raw.push({
        path: sanitizeVirtualPath(item.path || item.name || item.filename || `source_${i}.v`, `source_${i}.v`),
        rawType: typeof item.type === 'string' ? item.type.toLowerCase().trim() : '',
        content: stripBom(String(item.content ?? item.code ?? item.text ?? ''))
      });
    }
  } else if (files && typeof files === 'object') {
    let idx = 0;
    for (const [k, v] of Object.entries(files)) {
      const p = sanitizeVirtualPath(k, `source_${idx++}.v`);
      if (typeof v === 'string') {
        raw.push({ path: p, rawType: '', content: stripBom(v) });
      } else if (v && typeof v === 'object') {
        raw.push({
          path: sanitizeVirtualPath(v.path || v.name || p, p),
          rawType: typeof v.type === 'string' ? v.type.toLowerCase().trim() : '',
          content: stripBom(String(v.content ?? v.code ?? v.text ?? ''))
        });
      }
    }
  }

  return raw.map((entry) => {
    const ext = getExt(entry.path);
    const base = getBasename(entry.path);
    let kind = 'verilog';
    if (entry.rawType === 'xdc' || entry.rawType === 'constraints' || ext === '.xdc') {
      kind = 'xdc';
    } else if (DATA_FILE_EXTS.has(ext) || entry.rawType === 'data' || entry.rawType === 'mem') {
      kind = 'data';
    } else if (HEADER_FILE_EXTS.has(ext) || entry.rawType === 'header') {
      kind = 'header';
    } else if (
      entry.rawType === 'sim' ||
      entry.rawType === 'tb' ||
      entry.rawType === 'testbench' ||
      /(^|\/)(sim|tb|testbench)\//i.test(entry.path) ||
      /(^|[/_.-])(tb|testbench)([/_.-]|$)/i.test(base)
    ) {
      kind = 'sim';
    } else if (!VERILOG_FILE_EXTS.has(ext) && ext && entry.rawType !== 'verilog') {
      kind = 'data';
    }

    const content = (kind === 'verilog' || kind === 'sim' || kind === 'header')
      ? sanitizeVerilogSource(entry.content)
      : entry.content;

    return {
      path: entry.path,
      fsPath: `/${entry.path}`,
      dir: getDirname(entry.path),
      base,
      ext,
      kind,
      content
    };
  });
}

function stripVerilogComments(code = '') {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const next = i + 1 < n ? code[i + 1] : '';
    if (ch === '"') {
      out += ch;
      i++;
      while (i < n) {
        const c = code[i];
        out += c;
        i++;
        if (c === '\\' && i < n) {
          out += code[i++];
        } else if (c === '"') {
          break;
        }
      }
    } else if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      if (i < n) i += 2;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function isValidVerilogIdentifier(name) {
  return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_$]*$/.test(name.trim());
}

function scanVerilogModules(hdlFiles) {
  const modules = [];
  const instantiated = new Set();

  for (const file of hdlFiles) {
    if (file.kind === 'xdc' || file.kind === 'data') continue;
    const clean = stripVerilogComments(file.content);
    const modRe = /\bmodule\s+(?:automatic\s+|static\s+)?([A-Za-z_][A-Za-z0-9_$]*)\s*(?:#\s*\([\s\S]*?\)\s*)?(?:\(([\s\S]*?)\))?\s*;([\s\S]*?)\bendmodule\b/g;
    let m;
    while ((m = modRe.exec(clean)) !== null) {
      const name = m[1];
      const headerPorts = (m[2] || '').trim();
      const body = m[3] || '';
      const hasPorts = headerPorts.length > 0 || /\b(input|output|inout)\b/.test(body);

      const instRe = /(?:^|[;\n])\s*([A-Za-z_][A-Za-z0-9_$]*)\s+(?:#\s*\([\s\S]*?\)\s*)?([A-Za-z_][A-Za-z0-9_$]*)\s*\(/g;
      let im;
      while ((im = instRe.exec(body)) !== null) {
        const modType = im[1];
        const instName = im[2];
        if (!VERILOG_KEYWORDS.has(modType) && !VERILOG_KEYWORDS.has(instName)) {
          instantiated.add(modType);
        }
      }

      modules.push({
        name,
        file: file.path,
        kind: file.kind,
        hasPorts
      });
    }
  }

  return { modules, instantiated };
}

function detectSimTop(scan, requestedSimTop = '') {
  const cleanReq = stripBom(String(requestedSimTop || '')).trim();
  if (cleanReq) {
    return isValidVerilogIdentifier(cleanReq) ? cleanReq : cleanReq;
  }

  const { modules, instantiated } = scan;
  if (!modules || modules.length === 0) return '';

  // 1. Zero-port module inside a sim/tb file
  const simZeroPort = modules.find((m) => m.kind === 'sim' && !m.hasPorts);
  if (simZeroPort) return simZeroPort.name;

  // 2. Named tb_* / *_tb / *testbench*
  const tbNamed = modules.find((m) => /(^tb_|_tb$|testbench)/i.test(m.name));
  if (tbNamed) return tbNamed.name;

  // 3. Any zero-port module
  const zeroPort = modules.find((m) => !m.hasPorts);
  if (zeroPort) return zeroPort.name;

  // 4. Root module (not instantiated by anything else)
  const root = modules.find((m) => !instantiated.has(m.name));
  return root ? root.name : modules[0].name;
}

function buildNeededXilinxStubs(scan, hdlFiles, includeTimescale = true) {
  const definedNames = new Set((scan.modules || []).map((m) => m.name));
  const combinedClean = hdlFiles
    .filter((f) => f.kind === 'verilog' || f.kind === 'sim' || f.kind === 'header')
    .map((f) => stripVerilogComments(f.content))
    .join('\n');

  const chunks = [];
  for (const [primName, stubCode] of Object.entries(XILINX_SIM_STUBS)) {
    if (definedNames.has(primName)) continue;
    const isInstantiated = scan.instantiated.has(primName);
    const isMentioned = !isInstantiated && new RegExp(`\\b${primName}\\b\\s*(?:#\\s*\\(|[A-Za-z_])`).test(combinedClean);
    if (isInstantiated || isMentioned) {
      chunks.push(stubCode);
    }
  }

  if (chunks.length === 0) return '';
  return `${includeTimescale ? '`timescale 1ns / 1ps\n\n' : ''}${chunks.join('\n\n')}\n`;
}

function filterBenignStderrLine(line) {
  const t = String(line || '').trim();
  if (!t) return false;
  if (/Failed to open ['"]?system\.vpi['"]?/i.test(t)) return false;
  if (/dynamic linking not enabled/i.test(t)) return false;
  if (/^\s*:\s*dynamic linking not enabled/i.test(t)) return false;
  if (/^system\.vpi\b/i.test(t)) return false;
  return true;
}

/**
 * Parse Icarus Verilog (`ivlpp` / `ivl` / `vvp`) stdout/stderr into Vivado-compatible diagnostics.
 */
export function parseIverilogDiagnostics(output = '') {
  const messages = [];
  const seen = new Set();
  const lines = String(output || '').split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || !filterBenignStderrLine(trimmed)) continue;
    if (/^I give up\.?$/i.test(trimmed)) continue;

    // Pattern 1: <file>:<line>: (error|warning|syntax error|sorry): <msg>
    let m = trimmed.match(/^(.+?):(\d+):\s*(syntax error|error|warning|sorry)\s*:?\s*(.*)$/i);
    if (m) {
      const file = m[1].replace(/^\/+/, '');
      const line = Number.parseInt(m[2], 10) || 1;
      const kind = m[3].toLowerCase();
      const rest = (m[4] || '').trim();
      const isWarn = kind === 'warning';
      const msg = rest ? (kind === 'syntax error' ? `syntax error: ${rest}` : rest) : kind;
      const key = `${file}:${line}:${kind}:${msg}`;
      if (!seen.has(key)) {
        seen.add(key);
        messages.push({
          severity: isWarn ? 'WARNING' : 'ERROR',
          code: isWarn ? 'VRFC 10-1040' : (kind === 'sorry' ? 'VRFC 10-2065' : 'VRFC 10-2063'),
          file,
          line,
          message: msg
        });
      }
      continue;
    }

    // Pattern 2: standalone error:/warning:/sorry: without file/line
    m = trimmed.match(/^(error|warning|sorry)\s*:\s*(.+)$/i);
    if (m) {
      const kind = m[1].toLowerCase();
      const msg = m[2].trim();
      const isWarn = kind === 'warning';
      const key = `:${kind}:${msg}`;
      if (!seen.has(key)) {
        seen.add(key);
        messages.push({
          severity: isWarn ? 'WARNING' : 'ERROR',
          code: isWarn ? 'VRFC 10-1040' : 'VRFC 10-2063',
          message: msg
        });
      }
    }
  }

  return messages;
}

// ============================================================================
// 3. MEMFS HELPERS & WASM MODULE LOADERS
// ============================================================================

function mkdirp(FS, dirPath) {
  if (!dirPath || dirPath === '/') return;
  const parts = dirPath.split('/').filter(Boolean);
  let cur = '';
  for (const part of parts) {
    cur += '/' + part;
    try {
      FS.mkdir(cur);
    } catch (e) {
      // errno 20 = EEXIST
      if (e?.errno !== 20 && e?.code !== 'EEXIST') {
        const info = FS.analyzePath?.(cur);
        if (!info?.exists) throw e;
      }
    }
  }
}

function writeMemfsText(FS, fullPath, text) {
  const norm = fullPath.startsWith('/') ? fullPath : `/${fullPath}`;
  const dir = getDirname(norm);
  if (dir) mkdirp(FS, dir);
  FS.writeFile(norm, text, { encoding: 'utf8' });
}

function findLargestVcdInMemfs(FS) {
  // 1. Fast path: /dump.vcd
  try {
    const stat = FS.stat('/dump.vcd');
    if (stat && stat.size > 0) {
      return { path: '/dump.vcd', text: FS.readFile('/dump.vcd', { encoding: 'utf8' }) };
    }
  } catch {
    // not present at /dump.vcd; scan recursively
  }

  const SKIP_DIRS = new Set(['dev', 'proc', 'tmp']);
  let bestPath = null;
  let bestSize = 0;

  function walk(dirPath, depth = 0) {
    if (depth > 8) return;
    let entries;
    try {
      entries = FS.readdir(dirPath);
    } catch {
      return;
    }
    for (const name of entries) {
      if (name === '.' || name === '..') continue;
      if (dirPath === '/' && SKIP_DIRS.has(name)) continue;
      const child = dirPath === '/' ? `/${name}` : `${dirPath}/${name}`;
      let st;
      try {
        st = FS.stat(child);
      } catch {
        continue;
      }
      if (FS.isDir(st.mode)) {
        walk(child, depth + 1);
      } else if (name.toLowerCase().endsWith('.vcd') && st.size > bestSize) {
        bestSize = st.size;
        bestPath = child;
      }
    }
  }

  walk('/');
  if (!bestPath) return { path: null, text: '' };
  try {
    return { path: bestPath, text: FS.readFile(bestPath, { encoding: 'utf8' }) };
  } catch {
    return { path: null, text: '' };
  }
}

let _ivlppFactoryPromise = null;
let _ivlFactoryPromise = null;
let _vvpFactoryPromise = null;

async function loadWasmFactories() {
  if (!_ivlppFactoryPromise) {
    _ivlppFactoryPromise = import('../../vendor/iverilog/ivlpp.js').then((m) => m.default || m);
  }
  if (!_ivlFactoryPromise) {
    _ivlFactoryPromise = import('../../vendor/iverilog/ivl.js').then((m) => m.default || m);
  }
  if (!_vvpFactoryPromise) {
    _vvpFactoryPromise = import('../../vendor/iverilog/vvp.js').then((m) => m.default || m);
  }
  const [initIvlpp, initIvl, initVvp] = await Promise.all([
    _ivlppFactoryPromise,
    _ivlFactoryPromise,
    _vvpFactoryPromise
  ]);
  return { initIvlpp, initIvl, initVvp };
}

function makeLocateFile() {
  return (filename) => new URL(filename, VENDOR_BASE_URL).href;
}

function safeCallMain(mod, args) {
  const isNode = typeof process !== 'undefined' && process && typeof process.versions?.node === 'string';
  const prevExitCode = isNode ? process.exitCode : undefined;
  try {
    const code = mod.callMain(args);
    return typeof code === 'number' ? code : 0;
  } catch (err) {
    if (err && typeof err.status === 'number') {
      return err.status;
    }
    throw err;
  } finally {
    if (isNode) {
      process.exitCode = prevExitCode;
    }
  }
}

function buildIvlConf(roots = []) {
  return [
    'basedir:/',
    'module:system.vpi',
    'generation:2012',
    'generation:no-specify',
    'out:/out.vvp',
    'iwidth:32',
    'widthcap:65536',
    'functor:cprop',
    'functor:nodangle',
    ...roots.filter(Boolean).map((r) => `root:${r}`),
    'flag:DLL=vvp.tgt',
    ''
  ].join('\n');
}

// ============================================================================
// 4. DIRECT IN-PROCESS PIPELINE (ivlpp -> ivl -> vvp)
//    Used directly in Node.js, inside iverilog-worker.js, and as browser fallback
// ============================================================================

export async function runIcarusWasmDirect({
  files = [],
  simTop = '',
  maxTimeNs = 200000,
  onProgress = null
} = {}) {
  const startTime = nowMs();
  const elapsedMs = () => Math.round(nowMs() - startTime);
  const clampedMaxTimeNs = Math.max(100, Math.min(Number(maxTimeNs) || 200000, 100_000_000));

  const normalized = normalizeInputFiles(files);
  const hdlCompileFiles = normalized.filter((f) => f.kind === 'verilog' || f.kind === 'sim');
  const headerFiles = normalized.filter((f) => f.kind === 'header');
  const dataFiles = normalized.filter((f) => f.kind === 'data' || f.kind === 'header');

  if (hdlCompileFiles.length === 0) {
    return {
      ok: false,
      engine: 'iverilog-wasm',
      simTop: '',
      vcdText: '',
      waveform: null,
      consoleOutput: [],
      messages: [{ severity: 'ERROR', code: 'VRFC 10-100', message: 'No Verilog source or testbench files provided for simulation.' }],
      durationMs: elapsedMs(),
      commandLine: '',
      wasmLoadFailed: false
    };
  }

  // Load WASM factories (if loading/instantiation fails, mark wasmLoadFailed=true so caller can fall back)
  let initIvlpp;
  let initIvl;
  let initVvp;
  try {
    ({ initIvlpp, initIvl, initVvp } = await loadWasmFactories());
  } catch (err) {
    return {
      ok: false,
      engine: 'iverilog-wasm',
      simTop: '',
      vcdText: '',
      waveform: null,
      consoleOutput: [],
      messages: [{
        severity: 'ERROR',
        code: 'XSIM 43-3001',
        message: `Failed to load Icarus Verilog WASM modules: ${err?.message || String(err)}`
      }],
      durationMs: elapsedMs(),
      commandLine: '',
      wasmLoadFailed: true
    };
  }

  const allHdlForScan = [...hdlCompileFiles, ...headerFiles];
  const scan = scanVerilogModules(allHdlForScan);
  const resolvedSimTop = detectSimTop(scan, simTop);

  // Detect whether user testbench already sets up VCD dumping and termination
  const combinedClean = allHdlForScan.map((f) => stripVerilogComments(f.content)).join('\n');
  const hasDumpfile = /\$dumpfile\s*\(/.test(combinedClean);
  const hasDumpvars = /\$dumpvars\b/.test(combinedClean);
  const hasTermination = /\$(finish|stop)\b/.test(combinedClean);

  const needAutoVcd = !hasDumpfile || !hasDumpvars;
  const needWatchdog = !hasTermination;
  const needHelperModule = Boolean(resolvedSimTop && (needAutoVcd || needWatchdog));

  const hasUserTimescale = /`timescale\b/.test(combinedClean);
  let helperCode = '';
  if (needHelperModule) {
    const stmts = [];
    if (needAutoVcd) {
      if (!hasDumpfile) stmts.push('    $dumpfile("/dump.vcd");');
      stmts.push(`    $dumpvars(0, ${resolvedSimTop});`);
    }
    if (needWatchdog) {
      stmts.push(`    #${clampedMaxTimeNs};`);
      stmts.push(`    $display("[WEBverilog] Watchdog maxTimeNs (${clampedMaxTimeNs} ns) reached — finishing simulation.");`);
      stmts.push('    $finish;');
    }
    helperCode = [
      ...(hasUserTimescale ? ['`timescale 1ns/1ps'] : []),
      'module __webverilog_auto_vcd;',
      '  initial begin',
      ...stmts,
      '  end',
      'endmodule',
      ''
    ].join('\n');
  }

  const xilinxStubsCode = buildNeededXilinxStubs(scan, allHdlForScan, hasUserTimescale);

  const roots = [];
  if (resolvedSimTop && isValidVerilogIdentifier(resolvedSimTop)) {
    roots.push(resolvedSimTop);
  }
  if (needHelperModule) {
    roots.push('__webverilog_auto_vcd');
  }

  const verilogArgPaths = hdlCompileFiles.map((f) => f.fsPath);
  if (xilinxStubsCode) verilogArgPaths.push('/__xilinx_sim_stubs.v');
  if (helperCode) verilogArgPaths.push('/__webverilog_auto_vcd.v');

  const includeDirSet = new Set(['/', '/src', '/sim', '/include']);
  for (const f of allHdlForScan) {
    if (f.dir) includeDirSet.add(`/${f.dir}`);
  }
  const ivlppFlagsFileContent = Array.from(includeDirSet).map((d) => `I:${d}`).join('\n') + '\n';

  const commandLine = `iverilog -g2012 ${roots.map((r) => `-s ${r}`).join(' ')} -o /out.vvp ${hdlCompileFiles.map((f) => f.path).join(' ')} && vvp -n /sim.vvp`.replace(/\s+/g, ' ').trim();
  const locateFile = makeLocateFile();

  // --------------------------------------------------------------------------
  // Stage 1: ivlpp (Preprocessor)
  // --------------------------------------------------------------------------
  onProgress?.({
    stage: 'ivlpp',
    engine: 'iverilog-wasm',
    message: `Preprocessing ${hdlCompileFiles.length} Verilog source file(s) with ivlpp.wasm...`
  });

  const ppOut = [];
  const ppErr = [];
  let ivlppMod;
  try {
    ivlppMod = await initIvlpp({
      noInitialRun: true,
      locateFile,
      print: (line) => ppOut.push(String(line)),
      printErr: (line) => {
        const s = String(line);
        if (filterBenignStderrLine(s)) ppErr.push(s);
      }
    });
  } catch (err) {
    return {
      ok: false,
      engine: 'iverilog-wasm',
      simTop: resolvedSimTop,
      vcdText: '',
      waveform: null,
      consoleOutput: [],
      messages: [{
        severity: 'ERROR',
        code: 'XSIM 43-3001',
        message: `Failed to initialize ivlpp.wasm: ${err?.message || String(err)}`
      }],
      durationMs: elapsedMs(),
      commandLine,
      wasmLoadFailed: true
    };
  }

  for (const d of includeDirSet) mkdirp(ivlppMod.FS, d);
  for (const f of [...hdlCompileFiles, ...headerFiles]) {
    writeMemfsText(ivlppMod.FS, f.fsPath, f.content);
    // Also place headers at root if not conflicting so `include "defs.vh"` always resolves
    if (f.kind === 'header' && f.dir) {
      const rootHeader = `/${f.base}`;
      if (!ivlppMod.FS.analyzePath(rootHeader).exists) {
        writeMemfsText(ivlppMod.FS, rootHeader, f.content);
      }
    }
  }
  if (xilinxStubsCode) writeMemfsText(ivlppMod.FS, '/__xilinx_sim_stubs.v', xilinxStubsCode);
  if (helperCode) writeMemfsText(ivlppMod.FS, '/__webverilog_auto_vcd.v', helperCode);
  writeMemfsText(ivlppMod.FS, '/ivlpp.flags', ivlppFlagsFileContent);

  const ppCode = safeCallMain(ivlppMod, ['-L', '-F/ivlpp.flags', ...verilogArgPaths]);
  const ppErrText = ppErr.join('\n').trim();
  if (ppCode !== 0) {
    const messages = parseIverilogDiagnostics(ppErrText);
    if (!messages.some((m) => m.severity === 'ERROR')) {
      messages.push({
        severity: 'ERROR',
        code: 'VRFC 10-2063',
        message: ppErrText || `Icarus preprocessor (ivlpp) exited with code ${ppCode}.`
      });
    }
    return {
      ok: false,
      engine: 'iverilog-wasm',
      simTop: resolvedSimTop,
      vcdText: '',
      waveform: null,
      consoleOutput: ppErr,
      messages,
      durationMs: elapsedMs(),
      commandLine,
      wasmLoadFailed: false
    };
  }

  const preprocessedVerilog = ppOut.join('\n') + '\n';

  // --------------------------------------------------------------------------
  // Stage 2: ivl (Compiler & Elaborator -> /out.vvp)
  // --------------------------------------------------------------------------
  onProgress?.({
    stage: 'ivl',
    engine: 'iverilog-wasm',
    message: `Compiling & elaborating '${resolvedSimTop || 'design'}' with ivl.wasm (IEEE-1364 / SV-2012)...`
  });

  const ivlErr = [];
  let ivlMod;
  try {
    ivlMod = await initIvl({
      noInitialRun: true,
      locateFile,
      print: () => {},
      printErr: (line) => {
        const s = String(line);
        if (filterBenignStderrLine(s)) ivlErr.push(s);
      }
    });
  } catch (err) {
    return {
      ok: false,
      engine: 'iverilog-wasm',
      simTop: resolvedSimTop,
      vcdText: '',
      waveform: null,
      consoleOutput: [],
      messages: [{
        severity: 'ERROR',
        code: 'XSIM 43-3001',
        message: `Failed to initialize ivl.wasm: ${err?.message || String(err)}`
      }],
      durationMs: elapsedMs(),
      commandLine,
      wasmLoadFailed: true
    };
  }

  writeMemfsText(ivlMod.FS, '/ivl.conf', buildIvlConf(roots));
  writeMemfsText(ivlMod.FS, '/src.v', preprocessedVerilog);

  const ivlCode = safeCallMain(ivlMod, ['-C/ivl.conf', '--', '/src.v']);
  const combinedCompileErr = [...ppErr, ...ivlErr].join('\n').trim();
  const compileMessages = parseIverilogDiagnostics(combinedCompileErr);

  let vvpBinary = null;
  if (ivlCode === 0) {
    try {
      vvpBinary = ivlMod.FS.readFile('/out.vvp');
    } catch {
      vvpBinary = null;
    }
  }

  if (ivlCode !== 0 || !vvpBinary || vvpBinary.length === 0) {
    if (!compileMessages.some((m) => m.severity === 'ERROR')) {
      compileMessages.push({
        severity: 'ERROR',
        code: 'VRFC 10-2063',
        message: combinedCompileErr || `Icarus compiler (ivl) failed with exit code ${ivlCode}.`
      });
    }
    return {
      ok: false,
      engine: 'iverilog-wasm',
      simTop: resolvedSimTop,
      vcdText: '',
      waveform: null,
      consoleOutput: [...ppErr, ...ivlErr],
      messages: compileMessages,
      durationMs: elapsedMs(),
      commandLine,
      wasmLoadFailed: false
    };
  }

  // --------------------------------------------------------------------------
  // Stage 3: vvp (Simulation Runtime -> VCD + $display console output)
  // --------------------------------------------------------------------------
  onProgress?.({
    stage: 'vvp',
    engine: 'iverilog-wasm',
    message: `Simulating '${resolvedSimTop || 'design'}' with vvp.wasm...`
  });

  const vvpOut = [];
  const vvpErr = [];
  let vvpMod;
  try {
    vvpMod = await initVvp({
      noInitialRun: true,
      locateFile,
      print: (line) => vvpOut.push(String(line)),
      printErr: (line) => {
        const s = String(line);
        if (filterBenignStderrLine(s)) vvpErr.push(s);
      }
    });
  } catch (err) {
    return {
      ok: false,
      engine: 'iverilog-wasm',
      simTop: resolvedSimTop,
      vcdText: '',
      waveform: null,
      consoleOutput: [],
      messages: [{
        severity: 'ERROR',
        code: 'XSIM 43-3001',
        message: `Failed to initialize vvp.wasm: ${err?.message || String(err)}`
      }],
      durationMs: elapsedMs(),
      commandLine,
      wasmLoadFailed: true
    };
  }

  // Recreate project directories in vvp MEMFS (so relative $dumpfile / $fopen / $readmemh work)
  for (const d of includeDirSet) mkdirp(vvpMod.FS, d);
  for (const f of dataFiles) {
    writeMemfsText(vvpMod.FS, f.fsPath, f.content);
    if (f.dir) {
      const rootDataPath = `/${f.base}`;
      if (!vvpMod.FS.analyzePath(rootDataPath).exists) {
        writeMemfsText(vvpMod.FS, rootDataPath, f.content);
      }
    }
  }
  vvpMod.FS.writeFile('/sim.vvp', vvpBinary);

  const vvpCode = safeCallMain(vvpMod, ['-n', '/sim.vvp']);
  const vcdFound = findLargestVcdInMemfs(vvpMod.FS);
  const vcdText = vcdFound.text || '';

  const runtimeDiags = parseIverilogDiagnostics(vvpErr.join('\n'));
  const messages = [...compileMessages, ...runtimeDiags];

  if (vvpCode !== 0 && !messages.some((m) => m.severity === 'ERROR')) {
    messages.push({
      severity: 'ERROR',
      code: 'XSIM 43-3000',
      message: vvpErr.join('\n').trim() || `vvp simulation runtime exited with code ${vvpCode}.`
    });
  }

  const consoleOutput = [...vvpOut, ...vvpErr]
    .map((l) => String(l).trimEnd())
    .filter((l) => l.length > 0 && !/^VCD info: dumpfile /i.test(l));

  return {
    ok: vvpCode === 0,
    engine: 'iverilog-wasm',
    simTop: resolvedSimTop,
    vcdText,
    waveform: null,
    consoleOutput,
    messages,
    durationMs: elapsedMs(),
    commandLine,
    wasmLoadFailed: false
  };
}

// ============================================================================
// 5. BROWSER WEB WORKER DISPATCHER WITH HARD TIMEOUT WATCHDOG
// ============================================================================

function runInBrowserWorker({ files, simTop, maxTimeNs, timeoutMs, onProgress }) {
  return new Promise((resolve, reject) => {
    let worker;
    try {
      worker = new Worker(new URL('./iverilog-worker.js', import.meta.url), { type: 'module' });
    } catch (err) {
      reject(Object.assign(new Error(`Worker creation failed: ${err?.message || String(err)}`), { workerInitFailed: true }));
      return;
    }

    const startTime = nowMs();
    let settled = false;
    let receivedAnyMessage = false;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      try {
        worker.terminate();
      } catch {
        // ignore termination error
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        ok: false,
        engine: 'iverilog-wasm',
        simTop: stripBom(String(simTop || '')).trim(),
        vcdText: '',
        waveform: null,
        consoleOutput: [`[WEBverilog] Simulation terminated after ${timeoutMs} ms wall-clock watchdog timeout.`],
        messages: [{
          severity: 'ERROR',
          code: 'XSIM 43-3225',
          message: `Icarus Verilog WASM simulation exceeded ${timeoutMs} ms timeout (possible infinite loop in testbench) and was terminated.`
        }],
        durationMs: Math.round(nowMs() - startTime),
        commandLine: '',
        timedOut: true,
        wasmLoadFailed: false
      });
    }, Math.max(1000, Number(timeoutMs) || 15000));

    worker.onmessage = (ev) => {
      const msg = ev?.data;
      if (!msg || typeof msg !== 'object') return;
      receivedAnyMessage = true;

      if (msg.type === 'progress') {
        onProgress?.({
          stage: msg.stage || 'simulate',
          engine: 'iverilog-wasm',
          message: msg.message || ''
        });
        return;
      }

      if (msg.type === 'result') {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(msg.result);
      } else if (msg.type === 'error') {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          ok: false,
          engine: 'iverilog-wasm',
          simTop: stripBom(String(simTop || '')).trim(),
          vcdText: '',
          waveform: null,
          consoleOutput: [],
          messages: [{
            severity: 'ERROR',
            code: 'XSIM 43-3000',
            message: msg.error || 'Unknown error in Icarus Verilog WASM worker.'
          }],
          durationMs: Math.round(nowMs() - startTime),
          commandLine: '',
          wasmLoadFailed: Boolean(msg.wasmLoadFailed)
        });
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!receivedAnyMessage) {
        reject(Object.assign(new Error(err?.message || 'Worker failed to load'), { workerInitFailed: true }));
      } else {
        resolve({
          ok: false,
          engine: 'iverilog-wasm',
          simTop: stripBom(String(simTop || '')).trim(),
          vcdText: '',
          waveform: null,
          consoleOutput: [],
          messages: [{
            severity: 'ERROR',
            code: 'XSIM 43-3000',
            message: `Icarus Verilog WASM worker error: ${err?.message || 'Unexpected worker crash'}`
          }],
          durationMs: Math.round(nowMs() - startTime),
          commandLine: '',
          wasmLoadFailed: false
        });
      }
    };

    worker.postMessage({
      type: 'run',
      files,
      simTop,
      maxTimeNs
    });
  });
}

// ============================================================================
// 6. PUBLIC ENTRY POINT
// ============================================================================

let _parseVcdLoader = null;

async function resolveParseVcd(parseVcdFn) {
  if (typeof parseVcdFn === 'function') return parseVcdFn;
  if (!_parseVcdLoader) {
    _parseVcdLoader = import('./behavioral-sim.js')
      .then((m) => (typeof m.parseVcd === 'function' ? m.parseVcd : null))
      .catch(() => null);
  }
  return _parseVcdLoader;
}

/**
 * Run a Verilog/SystemVerilog behavioral simulation using Icarus Verilog compiled to WebAssembly.
 *
 * Returns:
 *   `{ ok, engine: 'iverilog-wasm', simTop, vcdText, waveform, consoleOutput, messages, durationMs, commandLine }`
 */
export async function runIcarusWasmSimulation({
  files = [],
  simTop = '',
  maxTimeNs = 200000,
  timeoutMs = 15000,
  useWorker = true,
  onProgress = null,
  parseVcd: parseVcdFn = null
} = {}) {
  const isBrowserMain = typeof window !== 'undefined' && typeof Worker !== 'undefined';
  let result = null;

  if (isBrowserMain && useWorker !== false) {
    try {
      result = await runInBrowserWorker({ files, simTop, maxTimeNs, timeoutMs, onProgress });
    } catch (err) {
      if (err?.workerInitFailed) {
        // Gracefully fall back to in-thread WASM execution in restricted environments
        result = await runIcarusWasmDirect({ files, simTop, maxTimeNs, onProgress });
      } else {
        throw err;
      }
    }
  } else {
    result = await runIcarusWasmDirect({ files, simTop, maxTimeNs, onProgress });
  }

  if (result && result.vcdText && (!result.waveform || !Array.isArray(result.waveform.signals))) {
    const parser = await resolveParseVcd(parseVcdFn);
    if (parser) {
      try {
        result.waveform = parser(result.vcdText);
      } catch {
        // Keep vcdText intact even if parser throws
      }
    }
  }

  return result;
}
