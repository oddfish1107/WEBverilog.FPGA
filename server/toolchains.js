/**
 * WEBverilog.FPGA — Hybrid EDA Toolchain Auto-Detection, Native Fast-Paths & Vivado 2025.2 Exporter
 * Target FPGA: Digilent Basys 3 — AMD Artix-7 xc7a35tcpg236-1
 *
 * Strictly owns:
 *  - Cross-platform native binary auto-detection (yosys, iverilog+vvp, verilator, optional AMD Vivado, @yowasp/yosys WASM)
 *  - Native Yosys fast-path synthesis (< 150ms in Codespaces/Linux) with automatic gate2lut+opt_lut fallback & WASM fallback
 *  - Native Icarus Verilog (iverilog + vvp) fast-path simulation with auto VCD injection, 8s watchdog & JS simulator fallback
 *  - 1-Click Vivado 2025.2 project & bitstream bundle generator (Tcl + launchers + POSIX ustar .tar)
 */

import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

const DEFAULT_BASYS3_PART = Object.freeze({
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
});

/**
 * Verified in-process gate-to-$lut techmap fallback when native distro yosys omits yosys-abc / abc9.
 */
const FALLBACK_GATE2LUT_TECHMAP_V = `
(* techmap_celltype = "$_NOT_" *)
module _90_lut_not (A, Y);
  input A;
  output Y;
  \\$lut #(.WIDTH(1), .LUT(2'b01)) _TECHMAP_REPLACE_ (.A(A), .Y(Y));
endmodule

(* techmap_celltype = "$_BUF_" *)
module _90_lut_buf (A, Y);
  input A;
  output Y;
  \\$lut #(.WIDTH(1), .LUT(2'b10)) _TECHMAP_REPLACE_ (.A(A), .Y(Y));
endmodule

(* techmap_celltype = "$_AND_" *)
module _90_lut_and (A, B, Y);
  input A, B;
  output Y;
  \\$lut #(.WIDTH(2), .LUT(4'b1000)) _TECHMAP_REPLACE_ (.A({B, A}), .Y(Y));
endmodule

(* techmap_celltype = "$_NAND_" *)
module _90_lut_nand (A, B, Y);
  input A, B;
  output Y;
  \\$lut #(.WIDTH(2), .LUT(4'b0111)) _TECHMAP_REPLACE_ (.A({B, A}), .Y(Y));
endmodule

(* techmap_celltype = "$_OR_" *)
module _90_lut_or (A, B, Y);
  input A, B;
  output Y;
  \\$lut #(.WIDTH(2), .LUT(4'b1110)) _TECHMAP_REPLACE_ (.A({B, A}), .Y(Y));
endmodule

(* techmap_celltype = "$_NOR_" *)
module _90_lut_nor (A, B, Y);
  input A, B;
  output Y;
  \\$lut #(.WIDTH(2), .LUT(4'b0001)) _TECHMAP_REPLACE_ (.A({B, A}), .Y(Y));
endmodule

(* techmap_celltype = "$_XOR_" *)
module _90_lut_xor (A, B, Y);
  input A, B;
  output Y;
  \\$lut #(.WIDTH(2), .LUT(4'b0110)) _TECHMAP_REPLACE_ (.A({B, A}), .Y(Y));
endmodule

(* techmap_celltype = "$_XNOR_" *)
module _90_lut_xnor (A, B, Y);
  input A, B;
  output Y;
  \\$lut #(.WIDTH(2), .LUT(4'b1001)) _TECHMAP_REPLACE_ (.A({B, A}), .Y(Y));
endmodule

(* techmap_celltype = "$_ANDNOT_" *)
module _90_lut_andnot (A, B, Y);
  input A, B;
  output Y;
  \\$lut #(.WIDTH(2), .LUT(4'b0010)) _TECHMAP_REPLACE_ (.A({B, A}), .Y(Y));
endmodule

(* techmap_celltype = "$_ORNOT_" *)
module _90_lut_ornot (A, B, Y);
  input A, B;
  output Y;
  \\$lut #(.WIDTH(2), .LUT(4'b1011)) _TECHMAP_REPLACE_ (.A({B, A}), .Y(Y));
endmodule

(* techmap_celltype = "$_MUX_" *)
module _90_lut_mux (A, B, S, Y);
  input A, B, S;
  output Y;
  \\$lut #(.WIDTH(3), .LUT(8'b11001010)) _TECHMAP_REPLACE_ (.A({S, B, A}), .Y(Y));
endmodule
`.trim();

/**
 * Behavioral/synthesizable stubs for common Xilinx IP & IO primitives when not supplied by user.
 */
const FALLBACK_XILINX_IP_STUBS = [
  {
    moduleName: 'clk_wiz_0',
    code: `
module clk_wiz_0 (
  input  wire clk_in1,
  input  wire reset,
  output wire clk_out1,
  output wire locked
);
  assign clk_out1 = clk_in1;
  assign locked   = ~reset;
endmodule`
  },
  {
    moduleName: 'blk_mem_gen_0',
    code: `
module blk_mem_gen_0 #(
  parameter integer DATA_WIDTH = 8,
  parameter integer ADDR_WIDTH = 8,
  parameter INIT_FILE = ""
) (
  input  wire                  clka,
  input  wire                  ena,
  input  wire [0:0]            wea,
  input  wire [ADDR_WIDTH-1:0] addra,
  input  wire [DATA_WIDTH-1:0] dina,
  output reg  [DATA_WIDTH-1:0] douta
);
  reg [DATA_WIDTH-1:0] mem [0:(1<<ADDR_WIDTH)-1];
  generate
    if (INIT_FILE != "") begin : g_init
      initial $readmemh(INIT_FILE, mem);
    end
  endgenerate
  always @(posedge clka) begin
    if (ena) begin
      if (wea[0]) mem[addra] <= dina;
      douta <= mem[addra];
    end
  end
endmodule`
  },
  {
    moduleName: 'MMCME2_BASE',
    code: `
(* blackbox *)
module MMCME2_BASE #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter real CLKFBOUT_MULT_F = 5.0,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter real CLKOUT0_DIVIDE_F = 1.0,
  parameter integer DIVCLK_DIVIDE = 1
) (
  output wire CLKOUT0, output wire CLKOUT0B, output wire CLKOUT1, output wire CLKOUT1B,
  output wire CLKOUT2, output wire CLKOUT2B, output wire CLKOUT3, output wire CLKOUT3B,
  output wire CLKOUT4, output wire CLKOUT5, output wire CLKOUT6,
  output wire CLKFBOUT, output wire CLKFBOUTB, output wire LOCKED,
  input wire CLKIN1, input wire PWRDWN, input wire RST, input wire CLKFBIN
);
  assign CLKOUT0 = CLKIN1; assign CLKOUT0B = ~CLKIN1;
  assign CLKOUT1 = CLKIN1; assign CLKOUT1B = ~CLKIN1;
  assign CLKOUT2 = CLKIN1; assign CLKOUT2B = ~CLKIN1;
  assign CLKOUT3 = CLKIN1; assign CLKOUT3B = ~CLKIN1;
  assign CLKOUT4 = CLKIN1; assign CLKOUT5 = CLKIN1; assign CLKOUT6 = CLKIN1;
  assign CLKFBOUT = CLKIN1; assign CLKFBOUTB = ~CLKIN1;
  assign LOCKED = ~(RST | PWRDWN);
endmodule`
  },
  {
    moduleName: 'MMCME2_ADV',
    code: `
(* blackbox *)
module MMCME2_ADV #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter real CLKFBOUT_MULT_F = 5.0,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter real CLKOUT0_DIVIDE_F = 1.0,
  parameter integer DIVCLK_DIVIDE = 1
) (
  output wire CLKOUT0, output wire CLKOUT0B, output wire CLKOUT1, output wire CLKOUT1B,
  output wire CLKOUT2, output wire CLKOUT2B, output wire CLKOUT3, output wire CLKOUT3B,
  output wire CLKOUT4, output wire CLKOUT5, output wire CLKOUT6,
  output wire CLKFBOUT, output wire CLKFBOUTB, output wire CLKFBSTOPPED, output wire CLKINSTOPPED,
  output wire LOCKED, output wire [15:0] DO, output wire DRDY, output wire PSDONE,
  input wire CLKIN1, input wire CLKIN2, input wire CLKINSEL, input wire CLKFBIN,
  input wire PWRDWN, input wire RST, input wire [6:0] DADDR, input wire DCLK,
  input wire DEN, input wire [15:0] DI, input wire DWE,
  input wire PSCLK, input wire PSEN, input wire PSINCDEC
);
  wire clk_sel = CLKINSEL ? CLKIN1 : CLKIN2;
  assign CLKOUT0 = clk_sel; assign CLKOUT0B = ~clk_sel;
  assign CLKOUT1 = clk_sel; assign CLKOUT1B = ~clk_sel;
  assign CLKOUT2 = clk_sel; assign CLKOUT2B = ~clk_sel;
  assign CLKOUT3 = clk_sel; assign CLKOUT3B = ~clk_sel;
  assign CLKOUT4 = clk_sel; assign CLKOUT5 = clk_sel; assign CLKOUT6 = clk_sel;
  assign CLKFBOUT = clk_sel; assign CLKFBOUTB = ~clk_sel;
  assign CLKFBSTOPPED = 1'b0; assign CLKINSTOPPED = 1'b0;
  assign LOCKED = ~(RST | PWRDWN); assign DO = 16'h0000; assign DRDY = 1'b0; assign PSDONE = 1'b0;
endmodule`
  },
  {
    moduleName: 'PLLE2_BASE',
    code: `
(* blackbox *)
module PLLE2_BASE #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter integer CLKFBOUT_MULT = 5,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter integer CLKOUT0_DIVIDE = 1,
  parameter integer DIVCLK_DIVIDE = 1
) (
  output wire CLKOUT0, output wire CLKOUT1, output wire CLKOUT2,
  output wire CLKOUT3, output wire CLKOUT4, output wire CLKOUT5,
  output wire CLKFBOUT, output wire LOCKED,
  input wire CLKIN1, input wire PWRDWN, input wire RST, input wire CLKFBIN
);
  assign CLKOUT0 = CLKIN1; assign CLKOUT1 = CLKIN1; assign CLKOUT2 = CLKIN1;
  assign CLKOUT3 = CLKIN1; assign CLKOUT4 = CLKIN1; assign CLKOUT5 = CLKIN1;
  assign CLKFBOUT = CLKIN1; assign LOCKED = ~(RST | PWRDWN);
endmodule`
  },
  {
    moduleName: 'PLLE2_ADV',
    code: `
(* blackbox *)
module PLLE2_ADV #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter integer CLKFBOUT_MULT = 5,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter integer CLKOUT0_DIVIDE = 1,
  parameter integer DIVCLK_DIVIDE = 1
) (
  output wire CLKOUT0, output wire CLKOUT1, output wire CLKOUT2,
  output wire CLKOUT3, output wire CLKOUT4, output wire CLKOUT5,
  output wire CLKFBOUT, output wire LOCKED, output wire [15:0] DO, output wire DRDY,
  input wire CLKIN1, input wire CLKIN2, input wire CLKINSEL, input wire CLKFBIN,
  input wire PWRDWN, input wire RST, input wire [6:0] DADDR, input wire DCLK,
  input wire DEN, input wire [15:0] DI, input wire DWE
);
  wire clk_sel = CLKINSEL ? CLKIN1 : CLKIN2;
  assign CLKOUT0 = clk_sel; assign CLKOUT1 = clk_sel; assign CLKOUT2 = clk_sel;
  assign CLKOUT3 = clk_sel; assign CLKOUT4 = clk_sel; assign CLKOUT5 = clk_sel;
  assign CLKFBOUT = clk_sel; assign LOCKED = ~(RST | PWRDWN);
  assign DO = 16'h0000; assign DRDY = 1'b0;
endmodule`
  },
  {
    moduleName: 'XADC',
    code: `
(* blackbox *)
module XADC #(
  parameter SIM_DEVICE = "7SERIES"
) (
  output wire [7:0] ALM, output wire BUSY, output wire [4:0] CHANNEL,
  output reg [15:0] DO, output reg DRDY, output wire EOC, output wire EOS,
  output wire JTAGBUSY, output wire JTAGLOCKED, output wire JTAGMODIFIED,
  output wire [4:0] MUXADDR, output wire OT,
  input wire CONVST, input wire CONVSTCLK, input wire [6:0] DADDR,
  input wire DCLK, input wire DEN, input wire [15:0] DI, input wire DWE,
  input wire RESET, input wire [15:0] VAUXN, input wire [15:0] VAUXP,
  input wire VN, input wire VP
);
  assign ALM = 8'h00; assign BUSY = 1'b0; assign CHANNEL = 5'd0;
  assign EOC = ~RESET; assign EOS = ~RESET;
  assign JTAGBUSY = 1'b0; assign JTAGLOCKED = 1'b0; assign JTAGMODIFIED = 1'b0;
  assign MUXADDR = 5'd0; assign OT = 1'b0;
  always @(posedge DCLK) begin
    if (RESET) begin DO <= 16'h0000; DRDY <= 1'b0; end
    else begin DRDY <= DEN; if (DEN && !DWE) DO <= {9'd0, DADDR}; end
  end
endmodule`
  },
  {
    moduleName: 'IDDR',
    code: `
(* blackbox *)
module IDDR #(
  parameter DDR_CLK_EDGE = "OPPOSITE_EDGE",
  parameter [0:0] INIT_Q1 = 1'b0,
  parameter [0:0] INIT_Q2 = 1'b0,
  parameter SRTYPE = "SYNC"
) (
  output reg Q1, output reg Q2,
  input wire C, input wire CE, input wire D, input wire R, input wire S
);
  initial begin Q1 = INIT_Q1; Q2 = INIT_Q2; end
  always @(posedge C) begin if (R) Q1 <= 1'b0; else if (S) Q1 <= 1'b1; else if (CE) Q1 <= D; end
  always @(negedge C) begin if (R) Q2 <= 1'b0; else if (S) Q2 <= 1'b1; else if (CE) Q2 <= D; end
endmodule`
  },
  {
    moduleName: 'ISERDESE2',
    code: `
(* blackbox *)
module ISERDESE2 #(
  parameter DATA_RATE = "DDR",
  parameter integer DATA_WIDTH = 4,
  parameter IOBDELAY = "NONE"
) (
  output wire O, output reg Q1, output reg Q2, output reg Q3, output reg Q4,
  output reg Q5, output reg Q6, output reg Q7, output reg Q8,
  output wire SHIFTOUT1, output wire SHIFTOUT2,
  input wire BITSLIP, input wire CE1, input wire CE2, input wire CLK, input wire CLKB,
  input wire CLKDIV, input wire CLKDIVP, input wire D, input wire DDLY,
  input wire DYNCLKDIVSEL, input wire DYNCLKSEL, input wire OCLK, input wire OCLKB,
  input wire OFB, input wire RST, input wire SHIFTIN1, input wire SHIFTIN2
);
  wire din = (IOBDELAY == "NONE") ? D : DDLY;
  assign O = din; assign SHIFTOUT1 = Q7; assign SHIFTOUT2 = Q8;
  always @(posedge CLK) begin
    if (RST) begin Q1 <= 0; Q2 <= 0; Q3 <= 0; Q4 <= 0; Q5 <= 0; Q6 <= 0; Q7 <= 0; Q8 <= 0; end
    else if (CE1) begin Q1 <= din; Q2 <= Q1; Q3 <= Q2; Q4 <= Q3; Q5 <= Q4; Q6 <= Q5; Q7 <= Q6; Q8 <= Q7; end
  end
endmodule`
  },
  {
    moduleName: 'OSERDESE2',
    code: `
(* blackbox *)
module OSERDESE2 #(
  parameter DATA_RATE_OQ = "DDR",
  parameter DATA_RATE_TQ = "DDR",
  parameter integer DATA_WIDTH = 4
) (
  output wire OFB, output reg OQ, output wire SHIFTOUT1, output wire SHIFTOUT2,
  output wire TBYTEOUT, output wire TFB, output reg TQ,
  input wire CLK, input wire CLKDIV, input wire D1, input wire D2, input wire D3, input wire D4,
  input wire D5, input wire D6, input wire D7, input wire D8, input wire OCE, input wire RST,
  input wire SHIFTIN1, input wire SHIFTIN2, input wire T1, input wire T2, input wire T3, input wire T4,
  input wire TBYTEIN, input wire TCE
);
  assign OFB = OQ; assign TFB = TQ; assign SHIFTOUT1 = D3; assign SHIFTOUT2 = D4; assign TBYTEOUT = TBYTEIN;
  always @(posedge CLK) begin
    if (RST) begin OQ <= 1'b0; TQ <= 1'b0; end
    else begin if (OCE) OQ <= D1; if (TCE) TQ <= T1; end
  end
endmodule`
  },
  {
    moduleName: 'IDELAYE2',
    code: `
(* blackbox *)
module IDELAYE2 #(
  parameter DELAY_SRC = "IDATAIN",
  parameter integer IDELAY_VALUE = 0
) (
  output reg [4:0] CNTVALUEOUT, output wire DATAOUT,
  input wire C, input wire CE, input wire CINVCTRL, input wire [4:0] CNTVALUEIN,
  input wire DATAIN, input wire IDATAIN, input wire INC, input wire LD,
  input wire LDPIPEEN, input wire REGRST
);
  assign DATAOUT = (DELAY_SRC == "DATAIN") ? DATAIN : IDATAIN;
  initial CNTVALUEOUT = IDELAY_VALUE[4:0];
  always @(posedge C) begin
    if (REGRST) CNTVALUEOUT <= 5'd0;
    else if (LD) CNTVALUEOUT <= CNTVALUEIN;
    else if (CE) CNTVALUEOUT <= INC ? (CNTVALUEOUT + 5'd1) : (CNTVALUEOUT - 5'd1);
  end
endmodule`
  },
  {
    moduleName: 'ODDR',
    code: `
module ODDR #(
  parameter DDR_CLK_EDGE = "OPPOSITE_EDGE",
  parameter INIT = 1'b0,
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
endmodule`
  },
  {
    moduleName: 'IBUFDS',
    code: `
module IBUFDS (
  output wire O,
  input  wire I,
  input  wire IB
);
  assign O = I;
endmodule`
  }
];

// Lazy cached module loaders for shared core ES modules in ../public/js/core/
let _basys3DbPromise = null;
let _yosysCompilePromise = null;
let _behavioralSimPromise = null;
let _iverilogWasmPromise = null;

async function loadBasys3Db() {
  if (!_basys3DbPromise) {
    _basys3DbPromise = import('../public/js/core/basys3-db.js').catch(() => null);
  }
  return _basys3DbPromise;
}

async function loadYosysCompile() {
  if (!_yosysCompilePromise) {
    _yosysCompilePromise = import('../public/js/core/yosys-compile.js').catch(() => null);
  }
  return _yosysCompilePromise;
}

async function loadBehavioralSim() {
  if (!_behavioralSimPromise) {
    _behavioralSimPromise = import('../public/js/core/behavioral-sim.js').catch(() => null);
  }
  return _behavioralSimPromise;
}

async function loadIverilogWasm() {
  if (!_iverilogWasmPromise) {
    _iverilogWasmPromise = import('../public/js/core/iverilog-sim.js').catch(() => null);
  }
  return _iverilogWasmPromise;
}

/**
 * Strip UTF-8 BOM (\uFEFF) from text safely.
 */
export function stripBom(value) {
  if (typeof value !== 'string') return '';
  return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
}

/**
 * Sanitize a relative virtual project file path so it can never escape a temporary directory.
 */
export function sanitizeRelativeFilePath(rawPath, fallbackName = 'design.v') {
  const cleaned = stripBom(String(rawPath || fallbackName))
    .replace(/\0/g, '')
    .replace(/\\/g, '/')
    .trim();
  const segments = cleaned
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[<>:"|?*\x00-\x1f]/g, '_'));
  if (segments.length === 0) return fallbackName;
  return segments.join('/');
}

const DATA_FILE_EXT_RE = /\.(mem|hex|mif|dat|coe|txt)$/i;
const IP_METADATA_EXT_RE = /\.(xci|xcix|veo)$/i;

/**
 * Normalize incoming files array or dictionary into a clean array of
 * { path, name, type: 'verilog'|'xdc'|'sim'|'header'|'data'|'ip', content } with UTF-8 BOM stripped.
 */
export function normalizeFilesInput(files = []) {
  const rawList = [];
  if (Array.isArray(files)) {
    for (let i = 0; i < files.length; i += 1) {
      const item = files[i];
      if (!item || typeof item !== 'object') continue;
      const rawPath = item.path || item.name || item.filename || `source_${i}.v`;
      const rawContent = item.content ?? item.code ?? item.text ?? '';
      rawList.push({
        path: sanitizeRelativeFilePath(rawPath, `source_${i}.v`),
        rawType: typeof item.type === 'string' ? item.type.toLowerCase().trim() : '',
        content: stripBom(String(rawContent))
      });
    }
  } else if (files && typeof files === 'object') {
    let idx = 0;
    for (const [key, val] of Object.entries(files)) {
      const safePath = sanitizeRelativeFilePath(key, `source_${idx}.v`);
      idx += 1;
      if (typeof val === 'string') {
        rawList.push({ path: safePath, rawType: '', content: stripBom(val) });
      } else if (val && typeof val === 'object') {
        rawList.push({
          path: sanitizeRelativeFilePath(val.path || val.name || safePath, safePath),
          rawType: typeof val.type === 'string' ? val.type.toLowerCase().trim() : '',
          content: stripBom(String(val.content ?? val.code ?? val.text ?? ''))
        });
      }
    }
  }

  return rawList.map((entry) => {
    const ext = path.posix.extname(entry.path).toLowerCase();
    const base = path.posix.basename(entry.path);
    let type = 'verilog';
    if (entry.rawType === 'xdc' || entry.rawType === 'constraints' || ext === '.xdc') {
      type = 'xdc';
    } else if (
      entry.rawType === 'data' ||
      entry.rawType === 'mem' ||
      entry.rawType === 'coe' ||
      entry.rawType === 'memory' ||
      DATA_FILE_EXT_RE.test(entry.path)
    ) {
      type = 'data';
    } else if (IP_METADATA_EXT_RE.test(entry.path)) {
      type = 'ip';
    } else if (
      entry.rawType === 'sim' ||
      entry.rawType === 'tb' ||
      entry.rawType === 'testbench' ||
      /^(sim|tb|testbench)\//i.test(entry.path) ||
      /(^|[/_.-])(tb|testbench)([/_.-]|$)/i.test(base)
    ) {
      type = 'sim';
    } else if (entry.rawType === 'header' || ext === '.vh' || ext === '.svh') {
      type = 'header';
    }
    return {
      path: entry.path,
      name: base,
      type,
      content: entry.content
    };
  });
}

function isValidVerilogIdentifier(name) {
  return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_$]*$/.test(name.trim());
}

function stripVerilogComments(code = '') {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '');
}

/**
 * Lightweight built-in Verilog module scanner (used as fast helper or fallback if yosys-compile.js is not loaded).
 */
function quickScanVerilogModules(normalizedFiles) {
  const modules = [];
  const instantiated = new Set();
  const verilogKeywords = new Set([
    'module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'logic',
    'always', 'always_ff', 'always_comb', 'always_latch', 'initial', 'assign',
    'begin', 'end', 'if', 'else', 'case', 'casez', 'casex', 'endcase', 'for',
    'while', 'repeat', 'forever', 'function', 'endfunction', 'task', 'endtask',
    'generate', 'endgenerate', 'genvar', 'parameter', 'localparam', 'integer',
    'posedge', 'negedge', 'or', 'and', 'not', 'nand', 'nor', 'xor', 'xnor', 'buf'
  ]);

  for (const file of normalizedFiles) {
    if (file.type === 'xdc' || file.type === 'data' || file.type === 'ip') continue;
    const clean = stripVerilogComments(file.content);
    const modRegex = /\bmodule\s+(?:automatic\s+|static\s+)?([A-Za-z_][A-Za-z0-9_$]*)\s*(?:#\s*\([\s\S]*?\)\s*)?(?:\(([\s\S]*?)\))?\s*;([\s\S]*?)\bendmodule\b/g;
    let match;
    while ((match = modRegex.exec(clean)) !== null) {
      const modName = match[1];
      const headerPortsRaw = match[2] || '';
      const bodyRaw = match[3] || '';
      const line = clean.slice(0, match.index).split('\n').length;
      const ports = parseSimpleModulePorts(headerPortsRaw, bodyRaw);
      const instances = [];

      const instRegex = /(?:^|[;\n])\s*([A-Za-z_][A-Za-z0-9_$]*)\s+(?:#\s*\([\s\S]*?\)\s*)?([A-Za-z_][A-Za-z0-9_$]*)\s*\(/g;
      let im;
      while ((im = instRegex.exec(bodyRaw)) !== null) {
        const modType = im[1];
        const instName = im[2];
        if (!verilogKeywords.has(modType) && !verilogKeywords.has(instName)) {
          instantiated.add(modType);
          instances.push({
            moduleType: modType,
            instanceName: instName,
            line: line + bodyRaw.slice(0, im.index).split('\n').length - 1
          });
        }
      }

      modules.push({
        name: modName,
        file: file.path,
        fileType: file.type,
        line,
        ports,
        instances
      });
    }
  }

  const synthCandidates = modules.filter((m) => m.fileType !== 'sim');
  const pool = synthCandidates.length > 0 ? synthCandidates : modules;
  const roots = pool.filter((m) => !instantiated.has(m.name));
  const topModule = roots[0]?.name || pool[0]?.name || modules[0]?.name || 'top';

  return {
    modules,
    topModule,
    hierarchy: buildSimpleHierarchy(topModule, modules)
  };
}

function parseSimpleModulePorts(headerPortsRaw, bodyRaw) {
  const ports = [];
  const seen = new Set();
  const declRegex = /\b(input|output|inout)\b\s*(?:wire|reg|logic)?\s*(signed)?\s*(?:\[\s*([^:\]]+)\s*:\s*([^\]]+)\s*\])?\s*([A-Za-z_][A-Za-z0-9_$]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_$]*)*)/g;

  const parseFrom = (text) => {
    let m;
    declRegex.lastIndex = 0;
    while ((m = declRegex.exec(text)) !== null) {
      const dir = m[1];
      const signed = Boolean(m[2]);
      const msbVal = m[3] !== undefined ? Number.parseInt(m[3].trim(), 10) : 0;
      const lsbVal = m[4] !== undefined ? Number.parseInt(m[4].trim(), 10) : 0;
      const msb = Number.isFinite(msbVal) ? msbVal : 0;
      const lsb = Number.isFinite(lsbVal) ? lsbVal : 0;
      const width = m[3] !== undefined ? Math.abs(msb - lsb) + 1 : 1;
      const names = m[5].split(',').map((s) => s.trim()).filter(Boolean);
      for (const rawName of names) {
        const cleanName = rawName.split('=')[0].trim();
        if (!cleanName || seen.has(cleanName) || /^(wire|reg|logic|signed|input|output|inout)$/.test(cleanName)) {
          continue;
        }
        seen.add(cleanName);
        ports.push({
          name: cleanName,
          dir,
          width,
          msb: m[3] !== undefined ? msb : 0,
          lsb: m[3] !== undefined ? lsb : 0,
          signed
        });
      }
    }
  };

  parseFrom(headerPortsRaw);
  if (ports.length === 0) {
    parseFrom(bodyRaw);
  }
  return ports;
}

function buildSimpleHierarchy(rootName, modules, depth = 0, visited = new Set()) {
  const mod = modules.find((m) => m.name === rootName);
  if (!mod || depth > 16 || visited.has(rootName)) {
    return { moduleName: rootName, instanceName: rootName, children: [] };
  }
  const nextVisited = new Set(visited);
  nextVisited.add(rootName);
  return {
    moduleName: mod.name,
    instanceName: mod.name,
    file: mod.file,
    line: mod.line,
    children: (mod.instances || []).map((inst) => ({
      ...buildSimpleHierarchy(inst.moduleType, modules, depth + 1, nextVisited),
      instanceName: inst.instanceName,
      line: inst.line
    }))
  };
}

// ============================================================================
// 1. CROSS-PLATFORM BINARY AUTO-DETECTION
// ============================================================================

let _cachedToolchains = null;

function fileExistsExecutable(filePath) {
  if (!filePath) return false;
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

function searchOnPath(binaryNames) {
  const pathEnv = process.env.PATH || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const names = Array.isArray(binaryNames) ? binaryNames : [binaryNames];
  for (const dir of dirs) {
    for (const name of names) {
      const full = path.join(dir, name);
      if (fileExistsExecutable(full)) {
        return full;
      }
    }
  }
  return null;
}

function expandWildcardDirs(baseDir, subTail) {
  try {
    if (!fs.existsSync(baseDir)) return [];
    const entries = fs.readdirSync(baseDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()
      .reverse(); // Prefer newest versions such as 2025.2 first
    const found = [];
    for (const entry of entries) {
      const candidate = path.join(baseDir, entry, ...subTail);
      if (fileExistsExecutable(candidate)) {
        found.push(candidate);
      }
    }
    return found;
  } catch {
    return [];
  }
}

function findFirstBinary(pathNames, explicitCandidates = []) {
  const fromPath = searchOnPath(pathNames);
  if (fromPath) return fromPath;
  for (const candidate of explicitCandidates) {
    if (fileExistsExecutable(candidate)) {
      return candidate;
    }
  }
  return null;
}

function probeBinaryVersion(binPath, args = ['--version'], timeoutMs = 2500) {
  return new Promise((resolve) => {
    if (!binPath) {
      resolve({ ok: false, version: null });
      return;
    }
    const isBat = process.platform === 'win32' && /\.(bat|cmd)$/i.test(binPath);
    const cmd = isBat ? (process.env.ComSpec || 'cmd.exe') : binPath;
    const finalArgs = isBat ? ['/d', '/s', '/c', `"${binPath}" ${args.join(' ')}`] : args;

    execFile(
      cmd,
      finalArgs,
      {
        timeout: timeoutMs,
        windowsHide: true,
        windowsVerbatimArguments: isBat,
        maxBuffer: 1024 * 512
      },
      (err, stdout = '', stderr = '') => {
        const combined = `${stdout}\n${stderr}`.trim();
        const firstLine = combined.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || null;
        if (err && !firstLine) {
          resolve({ ok: false, version: null });
          return;
        }
        resolve({ ok: !err || Boolean(firstLine), version: firstLine });
      }
    );
  });
}

/**
 * Auto-detects native & WASM EDA toolchains across Linux/Codespaces, macOS, and Windows.
 */
export async function detectToolchains({ forceRefresh = false } = {}) {
  if (_cachedToolchains && !forceRefresh) {
    return _cachedToolchains;
  }

  const isWin = process.platform === 'win32';
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || '';

  const ossCadDirs = isWin
    ? [
        'C:\\oss-cad-suite\\bin',
        'D:\\oss-cad-suite\\bin',
        path.join(home, 'oss-cad-suite', 'bin'),
        localAppData ? path.join(localAppData, 'oss-cad-suite', 'bin') : ''
      ].filter(Boolean)
    : [
        '/opt/oss-cad-suite/bin',
        path.join(home, 'oss-cad-suite', 'bin'),
        '/usr/local/bin',
        '/opt/homebrew/bin',
        '/usr/bin'
      ];

  // 1. Native Yosys + yosys-abc
  const yosysPath = findFirstBinary(
    isWin ? ['yosys.exe', 'yosys.bat', 'yosys'] : ['yosys'],
    [
      '/usr/bin/yosys',
      '/usr/local/bin/yosys',
      ...ossCadDirs.map((d) => path.join(d, isWin ? 'yosys.exe' : 'yosys'))
    ]
  );

  const yosysAbcPath = yosysPath
    ? findFirstBinary(
        isWin ? ['yosys-abc.exe', 'yosys-abc'] : ['yosys-abc'],
        [
          path.join(path.dirname(yosysPath), isWin ? 'yosys-abc.exe' : 'yosys-abc'),
          '/usr/bin/yosys-abc',
          '/usr/local/bin/yosys-abc'
        ]
      )
    : null;

  // 2. Native Icarus Verilog (iverilog + vvp)
  const iverilogPath = findFirstBinary(
    isWin ? ['iverilog.exe', 'iverilog'] : ['iverilog'],
    [
      '/usr/bin/iverilog',
      '/usr/local/bin/iverilog',
      ...ossCadDirs.map((d) => path.join(d, isWin ? 'iverilog.exe' : 'iverilog'))
    ]
  );

  const vvpPath = findFirstBinary(
    isWin ? ['vvp.exe', 'vvp'] : ['vvp'],
    [
      ...(iverilogPath ? [path.join(path.dirname(iverilogPath), isWin ? 'vvp.exe' : 'vvp')] : []),
      '/usr/bin/vvp',
      '/usr/local/bin/vvp',
      ...ossCadDirs.map((d) => path.join(d, isWin ? 'vvp.exe' : 'vvp'))
    ]
  );

  // 3. Native Verilator
  const verilatorPath = findFirstBinary(
    isWin ? ['verilator_bin.exe', 'verilator.exe', 'verilator'] : ['verilator'],
    [
      '/usr/bin/verilator',
      '/usr/local/bin/verilator',
      ...ossCadDirs.map((d) => path.join(d, isWin ? 'verilator_bin.exe' : 'verilator'))
    ]
  );

  // 4. Optional AMD Vivado (purely optional bonus detection — NEVER required)
  const vivadoCandidates = isWin
    ? [
        'C:\\AMDDesignTools\\2025.2\\Vivado\\bin\\vivado.bat',
        ...expandWildcardDirs('C:\\AMDDesignTools', ['Vivado', 'bin', 'vivado.bat']),
        ...expandWildcardDirs('C:\\Xilinx\\Vivado', ['bin', 'vivado.bat']),
        ...expandWildcardDirs('D:\\AMDDesignTools', ['Vivado', 'bin', 'vivado.bat']),
        ...expandWildcardDirs('D:\\Xilinx\\Vivado', ['bin', 'vivado.bat'])
      ]
    : [
        '/tools/AMDDesignTools/2025.2/Vivado/bin/vivado',
        ...expandWildcardDirs('/tools/AMDDesignTools', ['Vivado', 'bin', 'vivado']),
        ...expandWildcardDirs('/tools/Xilinx/Vivado', ['bin', 'vivado']),
        ...expandWildcardDirs('/opt/Xilinx/Vivado', ['bin', 'vivado'])
      ];

  const vivadoPath = findFirstBinary(
    isWin ? ['vivado.bat', 'vivado.exe', 'vivado'] : ['vivado'],
    vivadoCandidates
  );

  const vivadoBinDir = vivadoPath ? path.dirname(vivadoPath) : null;
  const xsimPath = vivadoBinDir
    ? findFirstBinary(
        isWin ? ['xsim.bat', 'xsim.exe'] : ['xsim'],
        [path.join(vivadoBinDir, isWin ? 'xsim.bat' : 'xsim')]
      )
    : null;

  // 5. @yowasp/yosys WASM in Node (100% cross-platform, always bundled in node_modules)
  const yowaspPkgPath = path.join(PROJECT_ROOT, 'node_modules', '@yowasp', 'yosys', 'package.json');
  const yowaspBundlePath = path.join(PROJECT_ROOT, 'node_modules', '@yowasp', 'yosys', 'gen', 'bundle.js');
  let yowaspAvailable = false;
  let yowaspVersion = null;
  try {
    if (fs.existsSync(yowaspPkgPath) && fs.existsSync(yowaspBundlePath)) {
      const pkg = JSON.parse(stripBom(fs.readFileSync(yowaspPkgPath, 'utf8')));
      yowaspAvailable = true;
      yowaspVersion = pkg.version || 'installed';
    }
  } catch {
    yowaspAvailable = fs.existsSync(yowaspBundlePath);
  }

  // 5b. Bundled Icarus Verilog WASM (ivlpp.wasm + ivl.wasm + vvp.wasm in public/vendor/iverilog)
  const iverilogWasmDir = path.join(PROJECT_ROOT, 'public', 'vendor', 'iverilog');
  const iverilogWasmOk = Boolean(
    fs.existsSync(path.join(iverilogWasmDir, 'ivlpp.wasm')) &&
    fs.existsSync(path.join(iverilogWasmDir, 'ivl.wasm')) &&
    fs.existsSync(path.join(iverilogWasmDir, 'vvp.wasm'))
  );

  // Probe CLI versions concurrently with short timeouts
  const [yosysProbe, iverilogProbe, vvpProbe, verilatorProbe] = await Promise.all([
    yosysPath ? probeBinaryVersion(yosysPath, ['-V'], 2500) : Promise.resolve({ ok: false, version: null }),
    iverilogPath ? probeBinaryVersion(iverilogPath, ['-V'], 2500) : Promise.resolve({ ok: false, version: null }),
    vvpPath ? probeBinaryVersion(vvpPath, ['-V'], 2500) : Promise.resolve({ ok: false, version: null }),
    verilatorPath ? probeBinaryVersion(verilatorPath, ['--version'], 2500) : Promise.resolve({ ok: false, version: null })
  ]);

  const nativeYosysOk = Boolean(yosysPath && yosysProbe.ok);
  const nativeIverilogOk = Boolean(iverilogPath && vvpPath && iverilogProbe.ok && vvpProbe.ok);
  const nativeVerilatorOk = Boolean(verilatorPath && verilatorProbe.ok);

  // Infer Vivado version string from installation directory path instantly without slow JVM startup
  let vivadoVersion = null;
  if (vivadoPath) {
    const verMatch = vivadoPath.match(/(\d{4}\.\d+)/);
    vivadoVersion = verMatch ? `Vivado v${verMatch[1]}` : 'Vivado (detected)';
  }

  const preferredSynthEngine = nativeYosysOk ? 'native-yosys' : 'yowasp-yosys-wasm';
  const preferredSimEngine = nativeIverilogOk
    ? 'native-iverilog'
    : (iverilogWasmOk ? 'iverilog-wasm' : 'builtin-behavioral-js');

  _cachedToolchains = {
    detectedAt: new Date().toISOString(),
    platform: process.platform,
    arch: process.arch,
    codespaces: Boolean(process.env.CODESPACES === 'true' || process.env.CODESPACE_NAME),
    preferredSynthEngine,
    preferredSimEngine,
    engines: {
      yosys: nativeYosysOk,
      nativeYosys: nativeYosysOk,
      yosysAbc: Boolean(nativeYosysOk && yosysAbcPath),
      yowaspYosys: yowaspAvailable,
      iverilog: nativeIverilogOk,
      iverilogWasm: iverilogWasmOk,
      vvp: nativeIverilogOk,
      verilator: nativeVerilatorOk,
      vivado: Boolean(vivadoPath),
      xsim: Boolean(xsimPath),
      builtinBehavioralSim: true,
      builtinJitSim: true,
      preferredSynth: preferredSynthEngine,
      preferredSim: preferredSimEngine
    },
    binaries: {
      yosys: nativeYosysOk
        ? { available: true, path: yosysPath, abcPath: yosysAbcPath, version: yosysProbe.version }
        : { available: false, path: null, abcPath: null, version: null },
      yowaspYosys: {
        available: yowaspAvailable,
        path: yowaspAvailable ? yowaspBundlePath : null,
        version: yowaspVersion
      },
      iverilog: nativeIverilogOk
        ? { available: true, path: iverilogPath, vvpPath, version: iverilogProbe.version }
        : { available: false, path: null, vvpPath: null, version: null },
      iverilogWasm: {
        available: iverilogWasmOk,
        path: iverilogWasmOk ? iverilogWasmDir : null,
        version: iverilogWasmOk ? 'Icarus Verilog WASM (ivlpp + ivl + vvp)' : null
      },
      verilator: nativeVerilatorOk
        ? { available: true, path: verilatorPath, version: verilatorProbe.version }
        : { available: false, path: null, version: null },
      vivado: vivadoPath
        ? { available: true, path: vivadoPath, xsimPath, version: vivadoVersion }
        : { available: false, path: null, xsimPath: null, version: null }
    }
  };

  return _cachedToolchains;
}

// ============================================================================
// 2. SAFE SUBPROCESS RUNNER WITH STRICT TIMEOUT & TREE KILL
// ============================================================================

function runProcessWithTimeout(command, args, { cwd, timeoutMs = 15000, onLine } = {}) {
  return new Promise((resolve, reject) => {
    const isWinBat = process.platform === 'win32' && /\.(bat|cmd)$/i.test(command);
    const spawnCmd = isWinBat ? (process.env.ComSpec || 'cmd.exe') : command;
    const spawnArgs = isWinBat
      ? ['/d', '/s', '/c', `"${command}" ${args.map((a) => `"${String(a).replace(/"/g, '\\"')}"`).join(' ')}`]
      : args;

    const child = spawn(spawnCmd, spawnArgs, {
      cwd,
      windowsHide: true,
      windowsVerbatimArguments: isWinBat,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const maxOutputBytes = 8 * 1024 * 1024;

    const killChildSafely = () => {
      try {
        if (process.platform === 'win32' && child.pid) {
          spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore'
          });
        } else {
          child.kill('SIGKILL');
        }
      } catch {
        // Ignore kill race
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killChildSafely();
    }, timeoutMs);

    let lineBuf = '';
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      if (stdout.length < maxOutputBytes) stdout += text;
      if (typeof onLine === 'function') {
        lineBuf += text;
        const lines = lineBuf.split(/\r?\n/);
        lineBuf = lines.pop() || '';
        for (const l of lines) {
          if (l.trim()) onLine(l);
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      if (stderr.length < maxOutputBytes) stderr += text;
      if (typeof onLine === 'function') {
        for (const l of text.split(/\r?\n/)) {
          if (l.trim()) onLine(l);
        }
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (typeof onLine === 'function' && lineBuf.trim()) {
        onLine(lineBuf);
      }
      if (!settled) {
        settled = true;
        resolve({
          code: code ?? (timedOut ? 124 : 1),
          signal,
          timedOut,
          stdout,
          stderr
        });
      }
    });
  });
}

// ============================================================================
// 3. LINTER (DELEGATES TO CORE LINTER + OPTIONAL VERILATOR AUGMENTATION)
// ============================================================================

export async function lintWithToolchain({ files = [], topModule = '', onProgress } = {}) {
  const normalized = normalizeFilesInput(files);
  if (typeof onProgress === 'function') {
    onProgress({ stage: 'lint', message: 'Analyzing Verilog/SystemVerilog hierarchy & syntax...' });
  }

  const yosysCompile = await loadYosysCompile();
  if (yosysCompile && typeof yosysCompile.runLinter === 'function') {
    return yosysCompile.runLinter(normalized, {
      topModule: stripBom(topModule || '').trim(),
      preferBackend: false
    });
  }

  // Standalone fallback if core module is unavailable
  const analysis = quickScanVerilogModules(normalized);
  const resolvedTop = stripBom(topModule || '').trim() || analysis.topModule;
  const messages = [];
  if (analysis.modules.length === 0) {
    messages.push({
      severity: 'ERROR',
      code: 'Synth 8-100',
      file: normalized[0]?.path || 'design.v',
      line: 1,
      message: 'No Verilog module declarations found in input files.'
    });
  }
  return {
    ok: !messages.some((m) => m.severity === 'ERROR'),
    topModule: resolvedTop,
    analysis,
    messages,
    log: `Analyzed ${normalized.length} file(s); topModule=${resolvedTop}`
  };
}

// ============================================================================
// 4. SYNTHESIS: NATIVE YOSYS FAST-PATH (<150ms) + WASM FALLBACK
// ============================================================================

function selectSynthesisDesignFiles(normalizedFiles, requestedTop = '') {
  const hdlFiles = normalizedFiles.filter(
    (f) => f.type !== 'xdc' && f.type !== 'data' && f.type !== 'ip'
  );
  const nonSimFiles = hdlFiles.filter((f) => {
    if (f.type === 'sim') {
      if (requestedTop && new RegExp(`\\bmodule\\s+${requestedTop}\\b`).test(stripVerilogComments(f.content))) {
        return true;
      }
      return false;
    }
    return true;
  });
  return nonSimFiles.length > 0 ? nonSimFiles : hdlFiles;
}

function parseCoeFileFallback(coeText = '') {
  const raw = stripBom(String(coeText || ''));
  const cleaned = raw
    .split(/\r?\n/)
    .map((l) => (l.trimStart().startsWith(';') ? '' : l.replace(/\/\/[^\n]*/g, '')))
    .join('\n');
  let radix = 16;
  const rm = cleaned.match(/memory_initialization_radix\s*=\s*([0-9]+)\s*;?/i);
  if (rm) radix = Number.parseInt(rm[1], 10);
  if (radix !== 2 && radix !== 10 && radix !== 16) {
    return { ok: false, radix, words: [], hexLines: [], binLines: [] };
  }
  const vm = cleaned.match(/memory_initialization_vector\s*=\s*([\s\S]*?)(?:;|$)/i);
  if (!vm) return { ok: false, radix, words: [], hexLines: [], binLines: [] };
  const tokens = vm[1].split(/[\s,]+/).map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return { ok: false, radix, words: [], hexLines: [], binLines: [] };
  const vals = [];
  let maxLen = 1;
  let maxVal = 0n;
  for (const rawTok of tokens) {
    const tok = rawTok.replace(/_/g, '');
    try {
      let v;
      if (radix === 16) {
        const h = tok.replace(/^0[xX]/, '');
        if (!/^[0-9a-fA-F]+$/.test(h)) return { ok: false, radix, words: [], hexLines: [], binLines: [] };
        if (h.length > maxLen) maxLen = h.length;
        v = BigInt(`0x${h}`);
      } else if (radix === 2) {
        const b = tok.replace(/^0[bB]/, '');
        if (!/^[01]+$/.test(b)) return { ok: false, radix, words: [], hexLines: [], binLines: [] };
        if (b.length > maxLen) maxLen = b.length;
        v = BigInt(`0b${b}`);
      } else {
        if (!/^[0-9]+$/.test(tok)) return { ok: false, radix, words: [], hexLines: [], binLines: [] };
        v = BigInt(tok);
      }
      if (v > maxVal) maxVal = v;
      vals.push(v);
    } catch {
      return { ok: false, radix, words: [], hexLines: [], binLines: [] };
    }
  }
  const bitWidth = radix === 16 ? maxLen * 4 : radix === 2 ? maxLen : Math.max(1, maxVal.toString(2).length);
  const hexWidth = radix === 16 ? maxLen : Math.max(1, Math.ceil(bitWidth / 4));
  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
  return {
    ok: true,
    radix,
    words: vals.map((v) => (v <= maxSafe ? Number(v) : v.toString(10))),
    hexLines: vals.map((v) => v.toString(16).toUpperCase().padStart(hexWidth, '0')),
    binLines: vals.map((v) => v.toString(2).padStart(bitWidth, '0'))
  };
}

async function writeDataFilesToDir(tmpDir, dataFiles = [], yosysCompileMod = null, writtenRelLower = new Set()) {
  if (!Array.isArray(dataFiles) || dataFiles.length === 0) return;
  const parseCoe =
    yosysCompileMod && typeof yosysCompileMod.parseCoeFile === 'function'
      ? yosysCompileMod.parseCoeFile
      : parseCoeFileFallback;

  const coeCompanions = [];
  for (const df of dataFiles) {
    if (!df || !df.path) continue;
    const destPath = path.join(tmpDir, ...df.path.split('/'));
    await fsp.mkdir(path.dirname(destPath), { recursive: true });
    await fsp.writeFile(destPath, df.content, 'utf8');
    writtenRelLower.add(df.path.toLowerCase());

    if (path.posix.extname(df.path).toLowerCase() === '.coe') {
      const parsed = parseCoe(df.content);
      if (parsed.ok && parsed.hexLines.length > 0) {
        coeCompanions.push({
          relHexPath: df.path.replace(/\.coe$/i, '.hex'),
          baseHexPath: path.posix.basename(df.path).replace(/\.coe$/i, '.hex'),
          hexContent: `${parsed.hexLines.join('\n')}\n`
        });
      }
    }
  }

  for (const df of dataFiles) {
    if (!df || !df.path) continue;
    const base = path.posix.basename(df.path);
    if (base && base !== df.path && !writtenRelLower.has(base.toLowerCase())) {
      await fsp.writeFile(path.join(tmpDir, base), df.content, 'utf8');
      writtenRelLower.add(base.toLowerCase());
    }
  }

  for (const comp of coeCompanions) {
    if (!writtenRelLower.has(comp.relHexPath.toLowerCase())) {
      const dest = path.join(tmpDir, ...comp.relHexPath.split('/'));
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.writeFile(dest, comp.hexContent, 'utf8');
      writtenRelLower.add(comp.relHexPath.toLowerCase());
    }
    if (comp.baseHexPath && !writtenRelLower.has(comp.baseHexPath.toLowerCase())) {
      await fsp.writeFile(path.join(tmpDir, comp.baseHexPath), comp.hexContent, 'utf8');
      writtenRelLower.add(comp.baseHexPath.toLowerCase());
    }
  }
}

function preserveVivadoDirectives(verilogSource = '') {
  if (!verilogSource || (!/dont_touch/i.test(verilogSource) && !/mark_debug/i.test(verilogSource))) {
    return verilogSource;
  }
  return verilogSource.replace(/\(\*([^*\n]*(?:\*(?!\))[^*\n]*)*)\*\)/g, (full, inner) => {
    if (/\bkeep\b/i.test(inner)) return full;
    if (/\b(?:dont_touch|mark_debug)\s*=\s*(?:"(?:true|yes|1)"|1\b)/i.test(inner)) {
      return `(* keep = 1, ${inner.trim()} *)`;
    }
    return full;
  });
}

function normalizeSynthSettings(rawSettings = null) {
  const src =
    rawSettings && typeof rawSettings === 'object'
      ? (rawSettings.synthesis && typeof rawSettings.synthesis === 'object'
          ? rawSettings.synthesis
          : rawSettings)
      : {};
  const strategy = String(src.strategy || 'Vivado Synthesis Defaults').trim() || 'Vivado Synthesis Defaults';
  const flattenRaw = String(src.flattenHierarchy || 'rebuilt').toLowerCase().trim();
  const flattenHierarchy = ['full', 'none', 'rebuilt'].includes(flattenRaw) ? flattenRaw : 'rebuilt';
  const retiming = Boolean(src.retiming);
  const fsmRaw = String(src.fsmExtraction || 'auto').toLowerCase().trim();
  const fsmExtraction = ['auto', 'one_hot', 'sequential', 'gray', 'johnson', 'off'].includes(fsmRaw)
    ? fsmRaw
    : 'auto';
  const generics = Array.isArray(src.generics)
    ? src.generics
        .map((g) => ({
          name: String(g?.name || '').trim(),
          value: String(g?.value ?? '').trim()
        }))
        .filter((g) => /^[A-Za-z_][A-Za-z0-9_$]*$/.test(g.name) && g.value.length > 0)
    : [];
  return { strategy, flattenHierarchy, retiming, fsmExtraction, generics };
}

function formatYosysChparamValue(rawVal) {
  const trimmed = String(rawVal || '').replace(/[;\r\n`]/g, '').trim();
  if (!trimmed) return null;
  if (/^-?\d+$/.test(trimmed)) return trimmed;
  if (/^0[xX][0-9a-fA-F_]+$/.test(trimmed)) {
    const clean = trimmed.slice(2).replace(/_/g, '');
    return `${clean.length * 4}'h${clean}`;
  }
  if (/^\d*'[bdhoBDHO][0-9a-fA-FxXzZ_]+$/.test(trimmed)) return trimmed;
  if (/^".*"$/.test(trimmed)) return trimmed;
  return `"${trimmed.replace(/"/g, '\\"')}"`;
}

function buildChparamCommands(generics = [], topModule = '') {
  if (!Array.isArray(generics) || generics.length === 0) return [];
  if (!isValidVerilogIdentifier(topModule)) return [];
  const cmds = [];
  for (const g of generics) {
    if (!g || !isValidVerilogIdentifier(g.name)) continue;
    const valExpr = formatYosysChparamValue(g.value);
    if (!valExpr) continue;
    cmds.push(`chparam -set ${g.name} ${valExpr} ${topModule}`);
  }
  return cmds;
}

function buildSynthXilinxFlags(settings) {
  const flags = [];
  if (settings.flattenHierarchy === 'full') {
    flags.push('-flatten');
  }
  if (/AlternateRoutability/i.test(settings.strategy)) {
    flags.push('-nowidelut');
  }
  return flags.join(' ');
}

function extractXdcText(normalizedFiles, explicitXdcText = '') {
  const cleanExplicit = stripBom(explicitXdcText || '');
  if (cleanExplicit.trim()) return cleanExplicit;
  const xdcFiles = normalizedFiles.filter((f) => f.type === 'xdc');
  return xdcFiles.map((f) => f.content).join('\n\n');
}

function buildMissingXilinxStubsContent(definedModuleNames, yosysCompileMod) {
  const defined = new Set(definedModuleNames);
  if (yosysCompileMod && typeof yosysCompileMod.XILINX_IP_STUBS_V === 'string') {
    // Only include individual modules from XILINX_IP_STUBS_V that user hasn't defined
    const raw = yosysCompileMod.XILINX_IP_STUBS_V;
    const blocks = raw.match(/(?:\(\*[^*]*\*\)\s*)*\bmodule\s+[A-Za-z_][A-Za-z0-9_$]*[\s\S]*?\bendmodule\b/g) || [];
    const needed = blocks.filter((blk) => {
      const m = blk.match(/\bmodule\s+([A-Za-z_][A-Za-z0-9_$]*)/);
      return m && !defined.has(m[1]);
    });
    return needed.join('\n\n');
  }
  return FALLBACK_XILINX_IP_STUBS
    .filter((stub) => !defined.has(stub.moduleName))
    .map((stub) => stub.code.trim())
    .join('\n\n');
}

function enrichTopPortsFromRtlJson(scannedPorts, rtlJson, topModule) {
  const modObj = rtlJson?.modules?.[topModule];
  if (!modObj?.ports) return scannedPorts;
  const scannedMap = new Map((scannedPorts || []).map((p) => [p.name, p]));
  const result = [];
  for (const [portName, portInfo] of Object.entries(modObj.ports)) {
    const prev = scannedMap.get(portName);
    const width = Array.isArray(portInfo.bits) ? portInfo.bits.length : (prev?.width || 1);
    const upto = Number(portInfo.upto) === 1;
    const offset = Number.isFinite(Number(portInfo.offset)) ? Number(portInfo.offset) : 0;
    const lsb = prev && prev.width === width ? prev.lsb : offset;
    const msb = prev && prev.width === width ? prev.msb : (upto ? offset : offset + width - 1);
    result.push({
      name: portName,
      dir: portInfo.direction || prev?.dir || 'input',
      width,
      msb: upto ? lsb : msb,
      lsb: upto ? msb : lsb,
      signed: Boolean(portInfo.signed || prev?.signed)
    });
  }
  return result.length > 0 ? result : scannedPorts;
}

function computeXilinxUtilization(xc7Json, statJson, topPorts, part) {
  const cellCounts = {};

  // Prefer stat.json cell breakdown if present, otherwise count directly from xc7Json modules
  const statModules = statJson?.modules || {};
  let usedStat = false;
  if (statJson?.design?.num_cells_by_type) {
    usedStat = true;
    for (const [cellType, count] of Object.entries(statJson.design.num_cells_by_type)) {
      cellCounts[cellType] = (cellCounts[cellType] || 0) + Number(count || 0);
    }
  } else if (Object.keys(statModules).length > 0) {
    usedStat = true;
    for (const mod of Object.values(statModules)) {
      for (const [cellType, count] of Object.entries(mod.num_cells_by_type || {})) {
        cellCounts[cellType] = (cellCounts[cellType] || 0) + Number(count || 0);
      }
    }
  }

  if (!usedStat && xc7Json?.modules) {
    for (const mod of Object.values(xc7Json.modules)) {
      for (const cell of Object.values(mod.cells || {})) {
        if (cell?.type) {
          cellCounts[cell.type] = (cellCounts[cell.type] || 0) + 1;
        }
      }
    }
  }

  const countOf = (...names) => names.reduce((acc, n) => acc + (cellCounts[n] || 0), 0);

  const lut1 = countOf('LUT1');
  const lut2 = countOf('LUT2');
  const lut3 = countOf('LUT3');
  const lut4 = countOf('LUT4');
  const lut5 = countOf('LUT5');
  const lut6 = countOf('LUT6');
  const lutram = countOf('RAM32X1S', 'RAM64X1S', 'RAM128X1S', 'RAM32M', 'RAM64M', 'RAM32X1D', 'RAM64X1D', 'SRL16E', 'SRLC32E');
  const genericLut = countOf('$lut');
  const lut = lut1 + lut2 + lut3 + lut4 + lut5 + lut6 + lutram + genericLut;

  const ff = countOf('FDRE', 'FDSE', 'FDCE', 'FDPE', 'FDRE_1', 'FDSE_1', 'FDCE_1', 'FDPE_1');
  const latch = countOf('LDCE', 'LDPE', 'LDCE_1', 'LDPE_1', '$_DLATCH_P_', '$_DLATCH_N_');
  const carry4 = countOf('CARRY4');
  const muxf7 = countOf('MUXF7');
  const muxf8 = countOf('MUXF8');
  const bram18 = countOf('RAMB18E1');
  const bram36 = countOf('RAMB36E1');
  const bram = bram36 + Math.ceil(bram18 / 2);
  const dsp = countOf('DSP48E1');
  const bufg = countOf('BUFG', 'BUFGCTRL');
  const mmcm = countOf('MMCME2_BASE', 'MMCME2_ADV', 'PLLE2_BASE', 'PLLE2_ADV');
  const xadc = countOf('XADC');
  const maxMmcm = part.maxMmcm || 5;

  const padIo = countOf('IBUF', 'OBUF', 'IOBUF', 'OBUFT', 'IBUFDS');
  const portBitIo = (topPorts || []).reduce((sum, p) => sum + (Number(p.width) || 1), 0);
  const io = padIo > 0 ? padIo : portBitIo;

  const slices = lut === 0 && ff === 0 ? 0 : Math.max(1, Math.ceil(Math.max(lut / 4, ff / 8)));

  return {
    lut,
    luts: lut,
    lut1,
    lut2,
    lut3,
    lut4,
    lut5,
    lut6,
    lutram,
    ff,
    ffs: ff,
    latch,
    latches: latch,
    slices,
    carry4,
    muxf7,
    muxf8,
    bram,
    dsp,
    mmcm,
    xadc,
    io,
    iob: io,
    bufg,
    maxLut: part.maxLut,
    maxFf: part.maxFf,
    maxSlices: part.maxSlices,
    maxBram: part.maxBram,
    maxDsp: part.maxDsp,
    maxMmcm,
    maxIo: part.maxIo,
    lutPct: Number(((lut / part.maxLut) * 100).toFixed(2)),
    ffPct: Number(((ff / part.maxFf) * 100).toFixed(2)),
    slicesPct: Number(((slices / part.maxSlices) * 100).toFixed(2)),
    bramPct: Number(((bram / part.maxBram) * 100).toFixed(2)),
    dspPct: Number(((dsp / part.maxDsp) * 100).toFixed(2)),
    mmcmPct: Number(((mmcm / maxMmcm) * 100).toFixed(2)),
    ioPct: Number(((io / part.maxIo) * 100).toFixed(2)),
    cells: cellCounts
  };
}

function computeTimingSummary(yosysLog, parsedXdc, utilization) {
  const clockPeriodNs = Number(parsedXdc?.clocks?.[0]?.periodNs) > 0
    ? Number(parsedXdc.clocks[0].periodNs)
    : 10.0;

  let logicDepth = 0;
  const ltpMatches = [...yosysLog.matchAll(/Longest topological path[^(\n]*\(length=(\d+)\)/gi)];
  for (const m of ltpMatches) {
    const val = Number.parseInt(m[1], 10);
    if (Number.isFinite(val) && val > logicDepth) {
      logicDepth = val;
    }
  }
  if (logicDepth === 0 && utilization.lut > 0) {
    logicDepth = Math.max(1, Math.ceil(Math.log2(utilization.lut + 1)));
  }

  const estimatedDelayNs = logicDepth === 0
    ? 0.0
    : Number((0.65 + logicDepth * 0.62 + utilization.carry4 * 0.06).toFixed(3));
  const wns = Number((clockPeriodNs - Math.max(1.2, estimatedDelayNs)).toFixed(3));
  const tns = wns < 0 ? Number((wns * Math.max(1, Math.min(utilization.ff || 1, 16))).toFixed(3)) : 0.0;
  const whs = 0.145;
  const ths = 0.0;
  const fmaxMhz = estimatedDelayNs > 0
    ? Number((1000 / Math.max(1.5, estimatedDelayNs)).toFixed(2))
    : 500.0;

  return {
    clockPeriodNs,
    targetMhz: Number((1000 / clockPeriodNs).toFixed(2)),
    fmaxMhz,
    estimatedDelayNs,
    criticalPathNs: estimatedDelayNs,
    logicLevels: logicDepth,
    logicDepth,
    wns,
    tns,
    whs,
    ths,
    met: wns >= 0,
    timingMet: wns >= 0
  };
}

function computePowerSummary(utilization) {
  const staticW = 0.072;
  const dynamicW = Number((
    0.004 +
    utilization.lut * 0.000045 +
    utilization.ff * 0.000028 +
    utilization.bram * 0.0035 +
    utilization.dsp * 0.0022 +
    utilization.io * 0.0006
  ).toFixed(3));
  const totalW = Number((staticW + dynamicW).toFixed(3));
  return {
    staticW,
    dynamicW,
    totalW,
    totalPowerW: totalW,
    junctionTempC: Number((25.0 + totalW * 12.8).toFixed(1)),
    confidence: 'Medium'
  };
}

function parseYosysLogMessages(logText = '') {
  const messages = [];
  const lines = logText.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let m = trimmed.match(/^ERROR:\s*(?:([^\s:]+):(\d+):\s*)?(.*)$/i);
    if (m) {
      messages.push({
        id: 'Synth 8-999',
        code: 'Synth 8-999',
        severity: 'ERROR',
        category: 'Synthesis',
        file: m[1] || undefined,
        line: m[2] ? Number.parseInt(m[2], 10) : undefined,
        message: m[3] || trimmed
      });
      continue;
    }
    m = trimmed.match(/^Warning:\s*(?:([^\s:]+):(\d+):\s*)?(.*)$/i);
    if (m) {
      const msgText = m[3] || trimmed;
      const isLatch = /latch/i.test(msgText);
      messages.push({
        id: isLatch ? 'Synth 8-327' : 'Synth 8-3331',
        code: isLatch ? 'Synth 8-327' : 'Synth 8-3331',
        severity: isLatch ? 'CRITICAL WARNING' : 'WARNING',
        category: 'Synthesis',
        file: m[1] || undefined,
        line: m[2] ? Number.parseInt(m[2], 10) : undefined,
        message: msgText
      });
    }
  }
  return messages;
}

/**
 * Synthesize Verilog/SystemVerilog targeting Digilent Basys 3 (xc7a35tcpg236-1):
 * - Uses native `yosys` fast path (< 150ms) when installed (e.g., GitHub Codespaces Ubuntu / oss-cad-suite)
 * - Falls back automatically to `gate2lut + opt_lut` if distro `yosys` lacks `abc9`/`yosys-abc`
 * - Falls back seamlessly to `@yowasp/yosys` WASM via `runFullSynthesis` when native `yosys` is absent
 */
export async function synthesizeWithToolchain({
  files = [],
  xdcText = '',
  topModule = '',
  forceWasm = false,
  settings = null,
  onProgress
} = {}) {
  const startTime = performance.now();
  const normalized = normalizeFilesInput(files);
  const resolvedXdcText = extractXdcText(normalized, xdcText);
  const cleanRequestedTop = stripBom(topModule || '').trim();
  const synthSettings = normalizeSynthSettings(settings);

  const toolchains = await detectToolchains();
  const yosysCompile = await loadYosysCompile();
  const basys3Db = await loadBasys3Db();

  // Delegate directly to @yowasp/yosys WASM in Node when native yosys is not installed
  if (forceWasm || !toolchains.engines.nativeYosys) {
    if (yosysCompile && typeof yosysCompile.runFullSynthesis === 'function') {
      if (typeof onProgress === 'function') {
        onProgress({
          stage: 'synthesis',
          engine: 'yowasp-yosys-wasm',
          message: 'Running @yowasp/yosys WebAssembly synthesis for Artix-7 xc7a35tcpg236-1...'
        });
      }
      return yosysCompile.runFullSynthesis(normalized, resolvedXdcText, {
        topModule: cleanRequestedTop || undefined,
        forceLocalWasm: true,
        preferBackend: false,
        settings,
        onProgress
      });
    }
    throw new Error('Neither native yosys nor public/js/core/yosys-compile.js is available.');
  }

  // Native Yosys Fast Path
  const designFiles = selectSynthesisDesignFiles(normalized, cleanRequestedTop);
  const dataFiles = normalized.filter((f) => f.type === 'data');
  if (designFiles.length === 0) {
    return {
      ok: false,
      engine: 'native-yosys',
      topModule: cleanRequestedTop || 'top',
      topPorts: [],
      hierarchy: null,
      rtlJson: null,
      xc7Json: null,
      simJson: null,
      utilization: null,
      timing: null,
      power: null,
      drc: [],
      messages: [{ id: 'Synth 8-100', code: 'Synth 8-100', severity: 'ERROR', category: 'Synthesis', message: 'No synthesizable Verilog/SystemVerilog source files provided.' }],
      log: 'ERROR: No synthesizable Verilog/SystemVerilog source files provided.',
      durationMs: Math.round(performance.now() - startTime)
    };
  }

  const analysis = yosysCompile && typeof yosysCompile.analyzeVerilogSources === 'function'
    ? yosysCompile.analyzeVerilogSources(designFiles)
    : quickScanVerilogModules(designFiles);

  const resolvedTop = isValidVerilogIdentifier(cleanRequestedTop)
    ? cleanRequestedTop
    : (isValidVerilogIdentifier(analysis.topModule) ? analysis.topModule : 'top');

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'webverilog-yosys-'));
  try {
    if (typeof onProgress === 'function') {
      onProgress({
        stage: 'synthesis',
        engine: 'native-yosys',
        message: `Running native Yosys synthesis for top module '${resolvedTop}' (xc7a35tcpg236-1)...`
      });
    }

    const verilogRelPaths = [];
    const includeDirs = new Set(['.']);
    const writtenRelLower = new Set();

    for (const file of designFiles) {
      const destPath = path.join(tmpDir, ...file.path.split('/'));
      await fsp.mkdir(path.dirname(destPath), { recursive: true });
      await fsp.writeFile(destPath, preserveVivadoDirectives(file.content), 'utf8');
      writtenRelLower.add(file.path.toLowerCase());
      const dirRel = path.posix.dirname(file.path);
      if (dirRel && dirRel !== '.') includeDirs.add(dirRel);
      if (file.type !== 'header') {
        verilogRelPaths.push(file.path);
      }
    }

    // Write all memory initialization data files (.mem, .hex, .mif, .dat, .coe, .txt) into tmpDir
    // (relative path + root basename + .coe -> .hex), NEVER passing them to read_verilog!
    await writeDataFilesToDir(tmpDir, dataFiles, yosysCompile, writtenRelLower);

    const definedModules = (analysis.modules || []).map((m) => m.name);
    const stubsCode = buildMissingXilinxStubsContent(definedModules, yosysCompile);
    if (stubsCode.trim()) {
      await fsp.writeFile(path.join(tmpDir, '__xilinx_ip_stubs.v'), stubsCode, 'utf8');
      verilogRelPaths.push('__xilinx_ip_stubs.v');
    }

    const gate2LutCode = (yosysCompile && typeof yosysCompile.GATE2LUT_TECHMAP_V === 'string')
      ? yosysCompile.GATE2LUT_TECHMAP_V
      : FALLBACK_GATE2LUT_TECHMAP_V;
    await fsp.writeFile(path.join(tmpDir, '__gate2lut.v'), gate2LutCode, 'utf8');

    const incFlags = [...includeDirs].map((d) => `-I"${d}"`).join(' ');
    const readCmds = verilogRelPaths.map((p) => `read_verilog -sv ${incFlags} "${p}"`).join('\n');
    const chparamLines = buildChparamCommands(synthSettings.generics, resolvedTop);
    const extraSynthFlags = buildSynthXilinxFlags(synthSettings);
    const synthFlagStr = extraSynthFlags ? ` ${extraSynthFlags}` : '';

    const buildScript = (useGate2LutFallback) => {
      const xc7Commands = useGate2LutFallback
        ? [
            `synth_xilinx -family xc7 -top ${resolvedTop}${synthFlagStr} -run :map_luts`,
            'simplemap',
            'techmap -map "__gate2lut.v"',
            'opt_lut',
            'clean',
            'techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=6',
            'xilinx_dffopt',
            'opt_lut_ins -tech xilinx',
            'ltp',
            'sta',
            `synth_xilinx -family xc7 -top ${resolvedTop}${synthFlagStr} -run finalize:edif`,
            'tee -o stat.json stat -tech xilinx -json',
            'write_json xc7.json'
          ].join('\n')
        : [
            `synth_xilinx -family xc7 -top ${resolvedTop}${synthFlagStr}`,
            'ltp',
            'sta',
            'tee -o stat.json stat -tech xilinx -json',
            'write_json xc7.json'
          ].join('\n');

      return [
        readCmds,
        ...chparamLines,
        'design -save __raw_parsed',
        `hierarchy -check -top ${resolvedTop}`,
        'proc',
        'opt_expr',
        'opt_clean',
        'check',
        'write_json rtl.json',
        'design -load __raw_parsed',
        `hierarchy -check -top ${resolvedTop}`,
        'proc',
        'flatten',
        'opt_expr',
        'opt_clean',
        'memory_nordff',
        'memory_map',
        'opt -fast',
        'simplemap',
        'opt_clean',
        'write_json sim.json',
        'design -load __raw_parsed',
        xc7Commands
      ].join('\n');
    };

    const yosysBin = toolchains.binaries.yosys.path;
    const preferGate2Lut = !toolchains.engines.yosysAbc;

    await fsp.writeFile(path.join(tmpDir, '__run_synth.ys'), buildScript(preferGate2Lut), 'utf8');
    let runRes = await runProcessWithTimeout(yosysBin, ['-s', '__run_synth.ys'], {
      cwd: tmpDir,
      timeoutMs: 20000,
      onLine: typeof onProgress === 'function'
        ? (line) => {
            if (/^(\d+\.|Executing|Warning:|ERROR:|Longest topological)/i.test(line.trim())) {
              onProgress({ stage: 'yosys', engine: 'native-yosys', message: line.trim() });
            }
          }
        : undefined
    });

    // Automatic fallback to verified gate2lut + opt_lut pass if distro yosys lacks abc9 / yosys-abc
    if (
      runRes.code !== 0 &&
      !preferGate2Lut &&
      /yosys-abc|abc9|abc/i.test(`${runRes.stdout}\n${runRes.stderr}`)
    ) {
      if (typeof onProgress === 'function') {
        onProgress({
          stage: 'synthesis',
          engine: 'native-yosys',
          message: 'Native yosys-abc not bundled; falling back to in-process gate2lut + opt_lut XC7 mapping...'
        });
      }
      await fsp.writeFile(path.join(tmpDir, '__run_synth_fallback.ys'), buildScript(true), 'utf8');
      runRes = await runProcessWithTimeout(yosysBin, ['-s', '__run_synth_fallback.ys'], {
        cwd: tmpDir,
        timeoutMs: 20000
      });
    }

    const fullLog = `${runRes.stdout}\n${runRes.stderr}`.trim();
    const logMessages = parseYosysLogMessages(fullLog);

    if (runRes.code !== 0) {
      if (!logMessages.some((m) => m.severity === 'ERROR')) {
        logMessages.push({
          id: 'Synth 8-999',
          code: 'Synth 8-999',
          severity: 'ERROR',
          category: 'Synthesis',
          message: runRes.timedOut
            ? 'Native Yosys synthesis timed out after 20 seconds.'
            : `Native Yosys exited with code ${runRes.code}.`
        });
      }
      return {
        ok: false,
        engine: 'native-yosys',
        topModule: resolvedTop,
        topPorts: [],
        hierarchy: analysis.hierarchy || null,
        rtlJson: null,
        xc7Json: null,
        simJson: null,
        utilization: null,
        timing: null,
        power: null,
        drc: [],
        messages: logMessages,
        log: fullLog,
        durationMs: Math.round(performance.now() - startTime)
      };
    }

    const [rtlRaw, simRaw, xc7Raw, statRaw] = await Promise.all([
      fsp.readFile(path.join(tmpDir, 'rtl.json'), 'utf8'),
      fsp.readFile(path.join(tmpDir, 'sim.json'), 'utf8'),
      fsp.readFile(path.join(tmpDir, 'xc7.json'), 'utf8'),
      fsp.readFile(path.join(tmpDir, 'stat.json'), 'utf8').catch(() => '')
    ]);

    const rtlJson = JSON.parse(rtlRaw);
    const simJson = JSON.parse(simRaw);
    const xc7Json = JSON.parse(xc7Raw);
    let statJson = null;
    if (statRaw.trim()) {
      try {
        statJson = JSON.parse(statRaw);
      } catch {
        statJson = null;
      }
    }

    const topModMeta = (analysis.modules || []).find((m) => m.name === resolvedTop);
    const topPorts = enrichTopPortsFromRtlJson(topModMeta?.ports || [], rtlJson, resolvedTop);
    const part = basys3Db?.BASYS3_PART || DEFAULT_BASYS3_PART;
    const parsedXdc = basys3Db && typeof basys3Db.parseXdc === 'function'
      ? basys3Db.parseXdc(resolvedXdcText)
      : { ports: {}, clocks: [], syntaxWarnings: [] };

    const utilization = computeXilinxUtilization(xc7Json, statJson, topPorts, part);
    const timing = computeTimingSummary(fullLog, parsedXdc, utilization);
    const power = computePowerSummary(utilization);

    const drc = basys3Db && typeof basys3Db.runVivadoDrc === 'function'
      ? basys3Db.runVivadoDrc(topPorts, parsedXdc, { ...utilization, ff: utilization.ff, latch: utilization.latch })
      : [];

    const xdcWarnings = (parsedXdc.syntaxWarnings || []).map((w) => ({
      id: w.code || 'Vivado 12-584',
      code: w.code || 'Vivado 12-584',
      severity: w.severity || 'WARNING',
      category: 'Constraints',
      line: w.line,
      message: w.message
    }));

    const messages = [
      ...logMessages,
      ...xdcWarnings,
      ...drc.map((d) => ({
        ...d,
        code: d.id || d.code || 'DRC-1'
      }))
    ];

    return {
      ok: true,
      engine: 'native-yosys',
      topModule: resolvedTop,
      topPorts,
      hierarchy: analysis.hierarchy || null,
      rtlJson,
      xc7Json,
      simJson,
      utilization,
      timing,
      power,
      drc,
      messages,
      settings: synthSettings,
      log: fullLog,
      durationMs: Math.round(performance.now() - startTime)
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

// ============================================================================
// 5. BEHAVIORAL SIMULATION: NATIVE IVERILOG + VVP FAST-PATH + JS FALLBACK
// ============================================================================

function detectTestbenchTop(normalizedFiles, requestedSimTop = '') {
  const cleanRequested = stripBom(requestedSimTop || '').trim();
  if (isValidVerilogIdentifier(cleanRequested)) {
    return cleanRequested;
  }

  const scan = quickScanVerilogModules(normalizedFiles);
  const modules = scan.modules || [];
  if (modules.length === 0) return 'tb';

  // Prefer modules in sim files or with 0 ports or named *_tb / tb_*
  const zeroPortSim = modules.find(
    (m) => m.fileType === 'sim' && (!m.ports || m.ports.length === 0)
  );
  if (zeroPortSim) return zeroPortSim.name;

  const tbNamed = modules.find((m) => /(^tb_|_tb$|testbench)/i.test(m.name));
  if (tbNamed) return tbNamed.name;

  const zeroPortAny = modules.find((m) => !m.ports || m.ports.length === 0);
  if (zeroPortAny) return zeroPortAny.name;

  return scan.topModule || modules[0].name;
}

function userCodeCallsDumpfile(hdlFiles) {
  for (const file of hdlFiles) {
    const clean = stripVerilogComments(file.content);
    if (/\$dumpfile\s*\(/.test(clean)) {
      return true;
    }
  }
  return false;
}

function parseIverilogDiagnostics(output = '') {
  const messages = [];
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^(.+?):(\d+):\s*(error|warning|syntax error)\s*:?\s*(.*)$/i);
    if (m) {
      const kind = m[3].toLowerCase();
      messages.push({
        severity: kind.includes('error') ? 'ERROR' : 'WARNING',
        code: kind.includes('error') ? 'VRFC 10-2063' : 'VRFC 10-1040',
        file: m[1],
        line: Number.parseInt(m[2], 10),
        message: m[4] || trimmed
      });
    }
  }
  return messages;
}

/**
 * Fallback VCD parser if behavioral-sim.js is not loaded.
 */
function fallbackParseVcd(vcdText = '') {
  if (!vcdText.trim()) {
    return { timescale: '1ns', timescalePs: 1000, endTime: 0, signals: [] };
  }
  let timescale = '1ns';
  let timescalePs = 1000;
  const tsMatch = vcdText.match(/\$timescale\s+([\s\S]*?)\s+\$end/);
  if (tsMatch) {
    timescale = tsMatch[1].replace(/\s+/g, '');
    const u = timescale.match(/(\d+)(fs|ps|ns|us|ms|s)/i);
    if (u) {
      const mult = { fs: 0.001, ps: 1, ns: 1000, us: 1e6, ms: 1e9, s: 1e12 };
      timescalePs = Number(u[1]) * (mult[u[2].toLowerCase()] || 1000);
    }
  }

  const scopeStack = [];
  const signalsById = new Map();
  const signals = [];
  const headerEndIdx = vcdText.indexOf('$enddefinitions');
  const headerPart = headerEndIdx >= 0 ? vcdText.slice(0, headerEndIdx) : vcdText;

  const tokenRegex = /\$(scope|upscope|var)\b([\s\S]*?)\$end/g;
  let tm;
  while ((tm = tokenRegex.exec(headerPart)) !== null) {
    const kind = tm[1];
    const body = tm[2].trim();
    if (kind === 'scope') {
      const parts = body.split(/\s+/);
      if (parts[1]) scopeStack.push(parts[1]);
    } else if (kind === 'upscope') {
      scopeStack.pop();
    } else if (kind === 'var') {
      const parts = body.split(/\s+/);
      if (parts.length >= 4) {
        const width = Number.parseInt(parts[1], 10) || 1;
        const id = parts[2];
        const name = parts.slice(3).join(' ');
        const scope = scopeStack.join('.');
        const fullName = scope ? `${scope}.${name}` : name;
        let entry = signalsById.get(id);
        if (!entry) {
          entry = { id, name, fullName, scope, width, transitions: [] };
          signalsById.set(id, entry);
          signals.push(entry);
        }
      }
    }
  }

  let currentTime = 0;
  let endTime = 0;
  const bodyPart = headerEndIdx >= 0 ? vcdText.slice(headerEndIdx) : '';
  for (const rawLine of bodyPart.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('$')) continue;
    if (line.startsWith('#')) {
      const t = Number.parseInt(line.slice(1), 10);
      if (Number.isFinite(t)) {
        currentTime = t;
        if (t > endTime) endTime = t;
      }
    } else if (/^[01xXzZ]/.test(line)) {
      const val = line[0].toLowerCase();
      const id = line.slice(1).trim();
      const sig = signalsById.get(id);
      if (sig) sig.transitions.push([currentTime, val]);
    } else if (/^[bBrR]/.test(line)) {
      const sp = line.indexOf(' ');
      if (sp > 1) {
        const val = line.slice(1, sp).toLowerCase();
        const id = line.slice(sp + 1).trim();
        const sig = signalsById.get(id);
        if (sig) sig.transitions.push([currentTime, val]);
      }
    }
  }

  return { timescale, timescalePs, endTime, signals };
}

/**
 * Run IEEE-1364 / SystemVerilog-2012 Behavioral Simulation:
 * - Tier 1: Native `iverilog -g2012` + `vvp -n` fast path (with auto `__auto_vcd_dump.v` wrapper + strict 8s process kill)
 * - Tier 2: Bundled Icarus Verilog WebAssembly (`public/js/core/iverilog-sim.js` -> `ivlpp.wasm` + `ivl.wasm` + `vvp.wasm`)
 * - Tier 3: Automatic fallback to built-in JS behavioral simulator (`runBehavioralSimulation` in `behavioral-sim.js`)
 */
export async function simulateWithToolchain({
  files = [],
  simTop = '',
  maxCycles = 50000,
  maxTimeNs = 100000,
  forceBuiltin = false,
  onProgress
} = {}) {
  const startTime = performance.now();
  const normalized = normalizeFilesInput(files);
  const hdlFiles = normalized.filter((f) => f.type !== 'xdc' && f.type !== 'data' && f.type !== 'ip');
  const dataFiles = normalized.filter((f) => f.type === 'data');
  const clampedMaxTimeNs = Math.max(100, Math.min(Number(maxTimeNs) || 100000, 50_000_000));

  const toolchains = await detectToolchains();
  const behavioralSim = await loadBehavioralSim();

  if (forceBuiltin || !toolchains.engines.iverilog) {
    // Tier 2: Prefer real Icarus Verilog WASM when native iverilog is absent and !forceBuiltin
    if (!forceBuiltin && toolchains.engines.iverilogWasm) {
      const iverilogWasm = await loadIverilogWasm();
      if (iverilogWasm && typeof iverilogWasm.runIcarusWasmSimulation === 'function') {
        try {
          if (typeof onProgress === 'function') {
            onProgress({
              stage: 'simulate',
              engine: 'iverilog-wasm',
              message: 'Running Icarus Verilog WASM simulator (ivlpp + ivl + vvp)...'
            });
          }
          const parseFn = behavioralSim && typeof behavioralSim.parseVcd === 'function'
            ? behavioralSim.parseVcd
            : fallbackParseVcd;
          const wasmRes = await iverilogWasm.runIcarusWasmSimulation({
            files: normalized,
            simTop: stripBom(simTop || '').trim() || '',
            maxTimeNs: clampedMaxTimeNs,
            useWorker: false,
            onProgress,
            parseVcd: parseFn
          });
          if (wasmRes && !wasmRes.wasmLoadFailed) {
            if (wasmRes.vcdText && (!wasmRes.waveform || !Array.isArray(wasmRes.waveform.signals))) {
              wasmRes.waveform = parseFn(wasmRes.vcdText);
            }
            return wasmRes;
          }
        } catch {
          // Fall through cleanly to Tier 3 built-in JS behavioral simulator
        }
      }
    }

    // Tier 3: Built-in Pure-JS IEEE-1364 behavioral simulator
    if (behavioralSim && typeof behavioralSim.runBehavioralSimulation === 'function') {
      if (typeof onProgress === 'function') {
        onProgress({
          stage: 'simulate',
          engine: 'builtin-behavioral-js',
          message: 'Running built-in IEEE-1364 behavioral simulator...'
        });
      }
      return behavioralSim.runBehavioralSimulation({
        files: normalized,
        simTop: stripBom(simTop || '').trim() || undefined,
        maxCycles: Number(maxCycles) || 50000,
        maxTimeNs: clampedMaxTimeNs,
        preferBackend: false,
        simEngine: 'builtin-js'
      });
    }
    throw new Error('Neither native iverilog, iverilog-wasm, nor public/js/core/behavioral-sim.js is available.');
  }

  if (hdlFiles.length === 0) {
    return {
      ok: false,
      engine: 'native-iverilog',
      vcdText: '',
      waveform: null,
      consoleOutput: [],
      messages: [{ severity: 'ERROR', code: 'VRFC 10-100', message: 'No Verilog source or testbench files provided for simulation.' }],
      durationMs: Math.round(performance.now() - startTime)
    };
  }

  const resolvedSimTop = detectTestbenchTop(hdlFiles, simTop);
  const yosysCompile = await loadYosysCompile();
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'webverilog-iverilog-'));

  try {
    if (typeof onProgress === 'function') {
      onProgress({
        stage: 'simulate',
        engine: 'native-iverilog',
        message: `Compiling '${resolvedSimTop}' with native Icarus Verilog (iverilog -g2012)...`
      });
    }

    const compileRelPaths = [];
    const includeDirs = new Set(['.']);
    const writtenRelLower = new Set();
    const scan = quickScanVerilogModules(hdlFiles);

    for (const file of hdlFiles) {
      const destPath = path.join(tmpDir, ...file.path.split('/'));
      await fsp.mkdir(path.dirname(destPath), { recursive: true });
      await fsp.writeFile(destPath, file.content, 'utf8');
      writtenRelLower.add(file.path.toLowerCase());
      const dirRel = path.posix.dirname(file.path);
      if (dirRel && dirRel !== '.') includeDirs.add(dirRel);
      if (file.type !== 'header') {
        compileRelPaths.push(file.path);
      }
    }

    // Write all memory initialization data files (.mem, .hex, .mif, .dat, .coe, .txt) into tmpDir
    // (relative path + root basename + .coe -> .hex), NEVER passing them to iverilog!
    await writeDataFilesToDir(tmpDir, dataFiles, yosysCompile, writtenRelLower);

    // Supply Xilinx IP behavioral stubs if instantiated but not defined by user
    const stubsCode = buildMissingXilinxStubsContent(
      (scan.modules || []).map((m) => m.name),
      yosysCompile
    );
    if (stubsCode.trim()) {
      await fsp.writeFile(path.join(tmpDir, '__xilinx_ip_stubs.v'), stubsCode, 'utf8');
      compileRelPaths.push('__xilinx_ip_stubs.v');
    }

    // Inject automatic VCD capture + watchdog timeout ONLY if user testbench doesn't already call $dumpfile
    const hasUserDumpfile = userCodeCallsDumpfile(hdlFiles);
    const topArgs = [];
    if (isValidVerilogIdentifier(resolvedSimTop)) {
      topArgs.push('-s', resolvedSimTop);
    }

    if (!hasUserDumpfile && isValidVerilogIdentifier(resolvedSimTop)) {
      const autoVcdWrapper = [
        '`timescale 1ns / 1ps',
        'module __auto_vcd_dump;',
        '  initial begin',
        '    $dumpfile("__sim.vcd");',
        `    $dumpvars(0, ${resolvedSimTop});`,
        `    #${clampedMaxTimeNs};`,
        `    $display("[WEBverilog] Watchdog maxTimeNs (${clampedMaxTimeNs} ns) reached — finishing simulation.");`,
        '    $finish;',
        '  end',
        'endmodule',
        ''
      ].join('\n');
      await fsp.writeFile(path.join(tmpDir, '__auto_vcd_dump.v'), autoVcdWrapper, 'utf8');
      compileRelPaths.push('__auto_vcd_dump.v');
      topArgs.push('-s', '__auto_vcd_dump');
    }

    const incArgs = [...includeDirs].flatMap((d) => ['-I', d]);
    const iverilogArgs = ['-g2012', ...incArgs, ...topArgs, '-o', '__sim.vvp', ...compileRelPaths];

    const compileRes = await runProcessWithTimeout(
      toolchains.binaries.iverilog.path,
      iverilogArgs,
      { cwd: tmpDir, timeoutMs: 10000 }
    );

    const compileOutput = `${compileRes.stdout}\n${compileRes.stderr}`.trim();
    const messages = parseIverilogDiagnostics(compileOutput);

    if (compileRes.code !== 0) {
      if (!messages.some((m) => m.severity === 'ERROR')) {
        messages.push({
          severity: 'ERROR',
          code: 'VRFC 10-2063',
          message: compileOutput || `iverilog compilation failed with exit code ${compileRes.code}`
        });
      }
      return {
        ok: false,
        engine: 'native-iverilog',
        vcdText: '',
        waveform: null,
        consoleOutput: compileOutput ? compileOutput.split(/\r?\n/) : [],
        messages,
        durationMs: Math.round(performance.now() - startTime)
      };
    }

    if (typeof onProgress === 'function') {
      onProgress({
        stage: 'simulate',
        engine: 'native-iverilog',
        message: 'Executing vvp -n simulation runtime (8s watchdog active)...'
      });
    }

    // Strict 8-second process timeout on vvp -n to safely kill infinite zero-delay loops
    const vvpRes = await runProcessWithTimeout(
      toolchains.binaries.iverilog.vvpPath,
      ['-n', '__sim.vvp'],
      {
        cwd: tmpDir,
        timeoutMs: 8000,
        onLine: typeof onProgress === 'function'
          ? (line) => onProgress({ stage: 'vvp', engine: 'native-iverilog', message: line })
          : undefined
      }
    );

    const consoleOutput = `${vvpRes.stdout}\n${vvpRes.stderr}`
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0 && !/^VCD info: dumpfile /i.test(l));

    if (vvpRes.timedOut) {
      messages.push({
        severity: 'WARNING',
        code: 'XSIM 43-3225',
        message: 'Simulation exceeded 8-second wall-clock watchdog (possible infinite zero-delay loop) and was safely terminated.'
      });
      consoleOutput.push('[WEBverilog] Simulation terminated by 8-second safety watchdog.');
    }

    // Locate __sim.vcd or any user-specified .vcd generated in tmpDir
    let vcdFilePath = path.join(tmpDir, '__sim.vcd');
    if (!fs.existsSync(vcdFilePath)) {
      const entries = await fsp.readdir(tmpDir);
      const anyVcd = entries.find((e) => e.toLowerCase().endsWith('.vcd'));
      if (anyVcd) {
        vcdFilePath = path.join(tmpDir, anyVcd);
      }
    }

    let vcdText = '';
    if (fs.existsSync(vcdFilePath)) {
      vcdText = await fsp.readFile(vcdFilePath, 'utf8');
    }

    const parseFn = behavioralSim && typeof behavioralSim.parseVcd === 'function'
      ? behavioralSim.parseVcd
      : fallbackParseVcd;
    const waveform = parseFn(vcdText);

    return {
      ok: vvpRes.code === 0 || (vvpRes.timedOut && vcdText.length > 0),
      engine: 'native-iverilog',
      vcdText,
      waveform,
      consoleOutput,
      messages,
      durationMs: Math.round(performance.now() - startTime)
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

// ============================================================================
// 6. VIVADO 2025.2 1-CLICK PROJECT EXPORTER (xc7a35tcpg236-1 BASYS 3)
// ============================================================================

/**
 * Minimal pure-Node POSIX ustar .tar builder so exported bundles can be downloaded as a single archive with zero external deps.
 */
function buildPosixTarBuffer(bundleFiles) {
  const blocks = [];
  const mtimeOctal = Math.floor(Date.now() / 1000).toString(8).padStart(11, '0');

  for (const item of bundleFiles) {
    const contentBuf = Buffer.from(item.content, 'utf8');
    const header = Buffer.alloc(512, 0);
    const filePath = item.path.replace(/\\/g, '/').slice(0, 100);
    const mode = item.executable ? '0000755' : '0000644';

    header.write(filePath, 0, Math.min(Buffer.byteLength(filePath), 100), 'utf8');
    header.write(`${mode}\0`, 100, 8, 'ascii');
    header.write('0001000\0', 108, 8, 'ascii');
    header.write('0001000\0', 116, 8, 'ascii');
    header.write(`${contentBuf.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
    header.write(`${mtimeOctal}\0`, 136, 12, 'ascii');
    header.write('        ', 148, 8, 'ascii'); // Checksum placeholder (8 spaces)
    header.write('0', 156, 1, 'ascii'); // Regular file
    header.write('ustar\0', 257, 6, 'ascii');
    header.write('00', 263, 2, 'ascii');

    let checksum = 0;
    for (let i = 0; i < 512; i += 1) {
      checksum += header[i];
    }
    header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');

    blocks.push(header, contentBuf);
    const remainder = contentBuf.length % 512;
    if (remainder !== 0) {
      blocks.push(Buffer.alloc(512 - remainder, 0));
    }
  }

  // Two 512-byte zero blocks mark end-of-archive
  blocks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(blocks);
}

function generateStarterTestbench(topModule, topPorts = []) {
  const decls = [];
  const portConns = [];
  let clkName = null;

  for (const p of topPorts) {
    const range = p.width > 1 ? `[${p.msb}:${p.lsb}] ` : '';
    const netType = p.dir === 'input' ? 'reg ' : 'wire';
    const init = p.dir === 'input' ? ' = 0' : '';
    decls.push(`  ${netType} ${range}${p.name}${init};`);
    portConns.push(`    .${p.name}(${p.name})`);
    if (!clkName && p.dir === 'input' && /^(clk|clock)/i.test(p.name)) {
      clkName = p.name;
    }
  }

  return [
    '`timescale 1ns / 1ps',
    `module ${topModule}_tb;`,
    ...decls,
    '',
    `  ${topModule} dut (`,
    portConns.join(',\n'),
    '  );',
    '',
    ...(clkName ? [`  always #5 ${clkName} = ~${clkName};`, ''] : []),
    '  initial begin',
    `    $dumpfile("${topModule}_tb.vcd");`,
    `    $dumpvars(0, ${topModule}_tb);`,
    '    #200;',
    '    $display("Simulation completed.");',
    '    $finish;',
    '  end',
    'endmodule',
    ''
  ].join('\n');
}

/**
 * Generates a complete, ready-to-run AMD Vivado 2025.2 project & bitstream bundle for Digilent Basys 3 (xc7a35tcpg236-1).
 */
export async function buildVivadoExportBundle({
  projectName = 'basys3_vivado_project',
  files = [],
  xdcText = '',
  topModule = '',
  simTop = ''
} = {}) {
  const safeProjectName = stripBom(String(projectName || 'basys3_vivado_project'))
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'basys3_vivado_project';

  const normalized = normalizeFilesInput(files);
  const basys3Db = await loadBasys3Db();

  const scan = quickScanVerilogModules(normalized);
  const resolvedTop = isValidVerilogIdentifier(stripBom(topModule || '').trim())
    ? stripBom(topModule).trim()
    : (isValidVerilogIdentifier(scan.topModule) ? scan.topModule : 'top');

  const topModMeta = (scan.modules || []).find((m) => m.name === resolvedTop);
  const topPorts = topModMeta?.ports || [];

  // Separate RTL sources, simulation testbenches, and XDC constraints
  const srcFiles = [];
  const simFiles = [];
  const usedSrcNames = new Set();
  const usedSimNames = new Set();

  const uniqueName = (baseName, set) => {
    let candidate = baseName;
    let counter = 1;
    while (set.has(candidate.toLowerCase())) {
      const ext = path.posix.extname(baseName);
      const stem = baseName.slice(0, baseName.length - ext.length);
      candidate = `${stem}_${counter}${ext}`;
      counter += 1;
    }
    set.add(candidate.toLowerCase());
    return candidate;
  };

  for (const file of normalized) {
    if (file.type === 'xdc') continue;
    if (file.type === 'sim') {
      const fname = uniqueName(file.name, usedSimNames);
      simFiles.push({ path: `sim/${fname}`, content: file.content });
    } else {
      const fname = uniqueName(file.name, usedSrcNames);
      srcFiles.push({ path: `src/${fname}`, content: file.content });
    }
  }

  if (srcFiles.length === 0) {
    srcFiles.push({
      path: `src/${resolvedTop}.v`,
      content: `module ${resolvedTop} (\n  input  wire clk,\n  input  wire [15:0] sw,\n  output wire [15:0] led\n);\n  assign led = sw;\nendmodule\n`
    });
  }

  if (simFiles.length === 0) {
    simFiles.push({
      path: `sim/${resolvedTop}_tb.v`,
      content: generateStarterTestbench(resolvedTop, topPorts)
    });
  }

  const resolvedSimTop = isValidVerilogIdentifier(stripBom(simTop || '').trim())
    ? stripBom(simTop).trim()
    : detectTestbenchTop(
        simFiles.map((f) => ({ path: f.path, name: path.posix.basename(f.path), type: 'sim', content: f.content })),
        ''
      );

  // Resolve or auto-generate Basys 3 XDC constraints
  let finalXdc = extractXdcText(normalized, xdcText).trim();
  if (!finalXdc && basys3Db && typeof basys3Db.autoAssignBasys3Pins === 'function' && typeof basys3Db.generateXdc === 'function') {
    const autoPins = basys3Db.autoAssignBasys3Pins(topPorts);
    const hasClk = topPorts.find((p) => /^(clk|clock)$/i.test(p.name));
    const clocks = hasClk ? [{ name: 'sys_clk_pin', port: hasClk.name, periodNs: 10.0 }] : [];
    finalXdc = basys3Db.generateXdc(autoPins, clocks).trim();
  }
  if (!finalXdc) {
    finalXdc = [
      '## Digilent Basys 3 (xc7a35tcpg236-1) Master XDC Constraints',
      'set_property CFGBVS VCCO [current_design]',
      'set_property CONFIG_VOLTAGE 3.3 [current_design]',
      ''
    ].join('\n');
  }

  const tclSrcReads = srcFiles.map((f) => `add_files -norecurse [file join $origin_dir "${f.path}"]`);
  const svSrcSets = srcFiles
    .filter((f) => f.path.toLowerCase().endsWith('.sv'))
    .map((f) => `set_property file_type SystemVerilog [get_files [file join $origin_dir "${f.path}"]]`);
  const tclSimReads = simFiles.map((f) => `add_files -fileset sim_1 -norecurse [file join $origin_dir "${f.path}"]`);

  const createProjectTcl = [
    '# ============================================================================',
    `# Vivado 2025.2 Project Recreation Script — ${safeProjectName}`,
    '# Target Board : Digilent Basys 3 (AMD Artix-7 xc7a35tcpg236-1)',
    '# Generated by : WEBverilog.FPGA Studio',
    '# ============================================================================',
    'set origin_dir [file dirname [file normalize [info script]]]',
    `set proj_name "${safeProjectName}"`,
    'set proj_dir [file join $origin_dir "vivado_proj"]',
    'set part_name "xc7a35tcpg236-1"',
    '',
    'create_project -force $proj_name $proj_dir -part $part_name',
    'set_property target_language Verilog [current_project]',
    '',
    '# Add RTL Design Sources',
    ...tclSrcReads,
    ...svSrcSets,
    '',
    '# Add Digilent Basys 3 XDC Constraints',
    'add_files -fileset constrs_1 -norecurse [file join $origin_dir "constraints/basys3.xdc"]',
    '',
    '# Add Behavioral Simulation Sources',
    ...tclSimReads,
    '',
    `set_property top ${resolvedTop} [current_fileset]`,
    `set_property top ${resolvedSimTop} [get_filesets sim_1]`,
    'update_compile_order -fileset sources_1',
    'update_compile_order -fileset sim_1',
    '',
    '# Basys 3 Configuration Bank & Quad-SPI Flash Bitstream Properties',
    'set_property STEPS.WRITE_BITSTREAM.ARGS.BIN_FILE true [get_runs impl_1]',
    '',
    'puts "INFO: \[WEBverilog.FPGA\] Project $proj_name ($part_name) created successfully in $proj_dir"',
    ''
  ].join('\n');

  const buildBitstreamTcl = [
    '# ============================================================================',
    `# Vivado 2025.2 Automated Synthesis, Implementation & Basys 3 Bitstream Build`,
    `# Top Module   : ${resolvedTop} (xc7a35tcpg236-1)`,
    '# Usage        : vivado -mode batch -source build_basys3_bitstream.tcl',
    '# Optional JTAG: vivado -mode batch -source build_basys3_bitstream.tcl -tclargs -program',
    '# ============================================================================',
    'set origin_dir [file dirname [file normalize [info script]]]',
    'source [file join $origin_dir "create_project.tcl"]',
    '',
    'set rpt_dir [file join $origin_dir "reports"]',
    'file mkdir $rpt_dir',
    '',
    'puts "INFO: [WEBverilog.FPGA] Launching Synthesis (synth_1)..."',
    'launch_runs synth_1 -jobs 4',
    'wait_on_run synth_1',
    'if {[get_property PROGRESS [get_runs synth_1]] != "100%"} {',
    '  error "ERROR: Synthesis synth_1 failed. Inspect vivado_proj/*.runs/synth_1/runme.log"',
    '}',
    '',
    'puts "INFO: [WEBverilog.FPGA] Launching Implementation & Bitstream Generation (impl_1)..."',
    'launch_runs impl_1 -to_step write_bitstream -jobs 4',
    'wait_on_run impl_1',
    'if {[get_property PROGRESS [get_runs impl_1]] != "100%"} {',
    '  error "ERROR: Implementation impl_1 failed. Inspect vivado_proj/*.runs/impl_1/runme.log"',
    '}',
    '',
    'open_run impl_1',
    'set_property CFGBVS VCCO [current_design]',
    'set_property CONFIG_VOLTAGE 3.3 [current_design]',
    'set_property BITSTREAM.GENERAL.COMPRESS TRUE [current_design]',
    'set_property BITSTREAM.CONFIG.CONFIGRATE 33 [current_design]',
    'set_property BITSTREAM.CONFIG.SPI_BUSWIDTH 4 [current_design]',
    '',
    'report_utilization    -file [file join $rpt_dir "utilization.rpt"]',
    'report_timing_summary -file [file join $rpt_dir "timing_summary.rpt"]',
    'report_drc            -file [file join $rpt_dir "drc.rpt"]',
    'report_power          -file [file join $rpt_dir "power.rpt"]',
    '',
    `set out_bit [file join $origin_dir "${resolvedTop}_basys3.bit"]`,
    'write_bitstream -force $out_bit',
    'puts "INFO: [WEBverilog.FPGA] Bitstream ready: $out_bit"',
    '',
    'if {[lsearch -exact $argv "-program"] >= 0} {',
    '  puts "INFO: [WEBverilog.FPGA] Programming connected Digilent Basys 3 over JTAG..."',
    '  open_hw_manager',
    '  connect_hw_server -allow_non_jtag',
    '  open_hw_target',
    '  set hw_dev [lindex [get_hw_devices xc7a35t_0] 0]',
    '  current_hw_device $hw_dev',
    '  set_property PROGRAM.FILE $out_bit $hw_dev',
    '  program_hw_devices $hw_dev',
    '  close_hw_manager',
    '  puts "INFO: [WEBverilog.FPGA] Basys 3 programmed successfully!"',
    '}',
    ''
  ].join('\n');

  const runInVivadoBat = [
    '@echo off',
    'setlocal EnableDelayedExpansion',
    'cd /d "%~dp0"',
    `echo [WEBverilog.FPGA] Locating AMD Vivado for ${safeProjectName} (xc7a35tcpg236-1)...`,
    '',
    'set "VIVADO_BIN="',
    'where vivado.bat >nul 2>nul && set "VIVADO_BIN=vivado.bat"',
    'if not defined VIVADO_BIN if exist "C:\\AMDDesignTools\\2025.2\\Vivado\\bin\\vivado.bat" set "VIVADO_BIN=C:\\AMDDesignTools\\2025.2\\Vivado\\bin\\vivado.bat"',
    'if not defined VIVADO_BIN (',
    '  for /d %%D in ("C:\\AMDDesignTools\\*") do if exist "%%~fD\\Vivado\\bin\\vivado.bat" set "VIVADO_BIN=%%~fD\\Vivado\\bin\\vivado.bat"',
    ')',
    'if not defined VIVADO_BIN (',
    '  for /d %%D in ("C:\\Xilinx\\Vivado\\*") do if exist "%%~fD\\bin\\vivado.bat" set "VIVADO_BIN=%%~fD\\bin\\vivado.bat"',
    ')',
    '',
    'if not defined VIVADO_BIN (',
    '  echo ERROR: AMD Vivado was not found on PATH or standard install locations.',
    '  echo Please open Vivado 2025.2 Tcl Console and run: source create_project.tcl',
    '  pause',
    '  exit /b 1',
    ')',
    '',
    'if /I "%~1"=="--gui" (',
    '  echo Launching Vivado GUI project...',
    '  call "%VIVADO_BIN%" -mode gui -source create_project.tcl',
    ') else (',
    '  echo Building Basys 3 bitstream in batch mode (pass --gui to open Vivado IDE)...',
    '  call "%VIVADO_BIN%" -mode batch -notrace -source build_basys3_bitstream.tcl -tclargs %*',
    ')',
    'endlocal',
    ''
  ].join('\r\n');

  const runInVivadoSh = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    'SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"',
    'cd "$SCRIPT_DIR"',
    '',
    'VIVADO_BIN=""',
    'if command -v vivado >/dev/null 2>&1; then',
    '  VIVADO_BIN="$(command -v vivado)"',
    'elif [ -x "/tools/AMDDesignTools/2025.2/Vivado/bin/vivado" ]; then',
    '  VIVADO_BIN="/tools/AMDDesignTools/2025.2/Vivado/bin/vivado"',
    'else',
    '  for candidate in /tools/AMDDesignTools/*/Vivado/bin/vivado /tools/Xilinx/Vivado/*/bin/vivado /opt/Xilinx/Vivado/*/bin/vivado; do',
    '    if [ -x "$candidate" ]; then',
    '      VIVADO_BIN="$candidate"',
    '    fi',
    '  done',
    'fi',
    '',
    'if [ -z "$VIVADO_BIN" ]; then',
    '  echo "ERROR: AMD Vivado binary not found on PATH or /tools/AMDDesignTools." >&2',
    '  echo "Open Vivado 2025.2 and run: source create_project.tcl" >&2',
    '  exit 1',
    'fi',
    '',
    'if [ "${1:-}" = "--gui" ]; then',
    '  exec "$VIVADO_BIN" -mode gui -source create_project.tcl',
    'else',
    '  exec "$VIVADO_BIN" -mode batch -notrace -source build_basys3_bitstream.tcl -tclargs "$@"',
    'fi',
    ''
  ].join('\n');

  const bundleFiles = [
    { path: 'create_project.tcl', content: createProjectTcl },
    { path: 'build_basys3_bitstream.tcl', content: buildBitstreamTcl },
    { path: 'RUN_IN_VIVADO.bat', content: runInVivadoBat },
    { path: 'run_in_vivado.sh', content: runInVivadoSh, executable: true },
    { path: 'constraints/basys3.xdc', content: `${finalXdc}\n` },
    ...srcFiles,
    ...simFiles
  ];

  const fileMap = Object.fromEntries(bundleFiles.map((f) => [f.path, f.content]));
  const tarBuffer = buildPosixTarBuffer(
    bundleFiles.map((f) => ({ ...f, path: `${safeProjectName}/${f.path}` }))
  );

  return {
    ok: true,
    projectName: safeProjectName,
    vivadoVersion: '2025.2',
    part: 'xc7a35tcpg236-1',
    board: 'Digilent Basys 3',
    topModule: resolvedTop,
    simTop: resolvedSimTop,
    archiveFileName: `${safeProjectName}_vivado_2025_2.tar`,
    files: bundleFiles,
    fileMap,
    createProjectTcl,
    buildBitstreamTcl,
    tarBase64: tarBuffer.toString('base64')
  };
}

// ============================================================================
// 7. REAL AMD VIVADO CLI BITSTREAM BUILDER & JTAG HARDWARE PROGRAMMER
// ============================================================================

function formatVivadoTclBraceSafe(value) {
  return String(value ?? '')
    .replace(/\\/g, '/')
    .replace(/[{}\r\n\0]/g, '');
}

function formatVivadoGenericArg(name, value) {
  if (!isValidVerilogIdentifier(name)) return null;
  const cleanVal = String(value ?? '')
    .replace(/[{}\[\]$;\r\n\0"`]/g, '')
    .trim();
  if (!cleanVal) return null;
  return `-generic {${name}=${cleanVal}}`;
}

/**
 * Runs real AMD Vivado CLI in non-project batch mode to synthesize, place, route,
 * and generate a physical `.bit` bitstream for Digilent Basys 3 (xc7a35tcpg236-1).
 */
export async function buildPhysicalBitstreamWithVivado({
  projectName = 'basys3_design',
  files = [],
  xdcText = '',
  topModule = '',
  settings = null,
  onProgress = null,
  timeoutMs = 300000
} = {}) {
  const startTime = performance.now();
  const toolchains = await detectToolchains();
  if (!toolchains.engines.vivado || !toolchains.binaries.vivado?.path) {
    return {
      ok: false,
      engine: 'amd-vivado-cli',
      error: 'AMD Vivado CLI not detected on this server. Use Export Vivado (.tar) to build on a PC with Vivado installed.',
      log: []
    };
  }

  const log = [];
  const emitProgress = (message) => {
    const clean = String(message ?? '').trimEnd();
    if (!clean) return;
    log.push(clean);
    if (typeof onProgress === 'function') {
      onProgress({ stage: 'vivado-cli', message: clean });
    }
  };

  const safeProjectName = stripBom(String(projectName || 'basys3_design'))
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'basys3_design';

  const normalized = normalizeFilesInput(files);
  const cleanRequestedTop = stripBom(topModule || '').trim();
  const designFiles = normalized.filter(
    (f) => f.type !== 'sim' && f.type !== 'xdc' && f.type !== 'data' && f.type !== 'ip'
  );
  const dataFiles = normalized.filter((f) => f.type === 'data');

  if (designFiles.length === 0) {
    return {
      ok: false,
      engine: 'amd-vivado-cli',
      projectName: safeProjectName,
      topModule: cleanRequestedTop || 'top',
      error: 'No synthesizable Verilog/SystemVerilog design files provided.',
      log,
      durationMs: Math.round(performance.now() - startTime)
    };
  }

  const yosysCompile = await loadYosysCompile();
  const basys3Db = await loadBasys3Db();
  const scan = quickScanVerilogModules(designFiles);
  const resolvedTop = isValidVerilogIdentifier(cleanRequestedTop)
    ? cleanRequestedTop
    : (isValidVerilogIdentifier(scan.topModule) ? scan.topModule : 'top');

  const topModMeta = (scan.modules || []).find((m) => m.name === resolvedTop);
  const topPorts = topModMeta?.ports || [];

  let finalXdc = extractXdcText(normalized, xdcText).trim();
  if (!finalXdc && basys3Db && typeof basys3Db.autoAssignBasys3Pins === 'function' && typeof basys3Db.generateXdc === 'function') {
    const autoPins = basys3Db.autoAssignBasys3Pins(topPorts);
    const hasClk = topPorts.find((p) => /^(clk|clock)$/i.test(p.name));
    const clocks = hasClk ? [{ name: 'sys_clk_pin', port: hasClk.name, periodNs: 10.0 }] : [];
    finalXdc = basys3Db.generateXdc(autoPins, clocks).trim();
  }
  if (!finalXdc) {
    finalXdc = [
      '## Digilent Basys 3 (xc7a35tcpg236-1) Default Constraints',
      'set_property CFGBVS VCCO [current_design]',
      'set_property CONFIG_VOLTAGE 3.3 [current_design]'
    ].join('\n');
  }

  const synthSettings = normalizeSynthSettings(settings);
  const rawSynthObj = settings && typeof settings === 'object'
    ? (settings.synthesis && typeof settings.synthesis === 'object' ? settings.synthesis : settings)
    : null;
  const rawImplObj = settings && typeof settings === 'object'
    ? (settings.implementation && typeof settings.implementation === 'object' ? settings.implementation : settings)
    : null;
  const enablePhysOpt = Boolean(
    rawImplObj && (rawImplObj.physOptDesign || rawImplObj.phys_opt_design || rawImplObj.enablePhysOpt || rawImplObj.physOpt)
  );

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'webverilog-vivado-bit-'));
  try {
    emitProgress(`Preparing Vivado CLI non-project build for '${resolvedTop}' (xc7a35tcpg236-1)...`);

    const hdlReadLines = [];
    const includeDirs = new Set();
    const writtenRelLower = new Set();

    for (const file of designFiles) {
      const destPath = path.join(tmpDir, ...file.path.split('/'));
      await fsp.mkdir(path.dirname(destPath), { recursive: true });
      await fsp.writeFile(destPath, file.content, 'utf8');
      writtenRelLower.add(file.path.toLowerCase());

      const dirRel = path.posix.dirname(file.path);
      if (dirRel && dirRel !== '.') {
        includeDirs.add(dirRel);
      }

      if (file.type !== 'header') {
        const safeRel = formatVivadoTclBraceSafe(file.path);
        const isSv = /\.sv$/i.test(file.path);
        hdlReadLines.push(isSv ? `read_verilog -sv {${safeRel}}` : `read_verilog {${safeRel}}`);
      }
    }

    await writeDataFilesToDir(tmpDir, dataFiles, yosysCompile, writtenRelLower);
    await fsp.writeFile(path.join(tmpDir, 'constraints.xdc'), `${finalXdc}\n`, 'utf8');

    const synthArgs = [`-top ${resolvedTop}`, '-part xc7a35tcpg236-1'];
    if (includeDirs.size > 0) {
      const incList = [...includeDirs].map((d) => formatVivadoTclBraceSafe(d)).filter(Boolean);
      if (incList.length > 0) {
        synthArgs.push(`-include_dirs {${incList.join(' ')}}`);
      }
    }
    if (rawSynthObj && (rawSynthObj.flattenHierarchy || rawSynthObj.flatten_hierarchy)) {
      synthArgs.push(`-flatten_hierarchy ${synthSettings.flattenHierarchy}`);
    }
    if (synthSettings.retiming) {
      synthArgs.push('-retiming');
    }
    if (synthSettings.fsmExtraction && synthSettings.fsmExtraction !== 'auto') {
      synthArgs.push(`-fsm_extraction ${synthSettings.fsmExtraction}`);
    }
    for (const g of synthSettings.generics) {
      const genArg = formatVivadoGenericArg(g.name, g.value);
      if (genArg) synthArgs.push(genArg);
    }

    const bitFilename = `${resolvedTop}.bit`;
    const tclLines = [
      `# WEBverilog.FPGA — Vivado CLI Non-Project Bitstream Build (${safeProjectName})`,
      ...hdlReadLines,
      'read_xdc {constraints.xdc}',
      `synth_design ${synthArgs.join(' ')}`,
      'opt_design',
      'place_design',
      ...(enablePhysOpt ? ['phys_opt_design'] : []),
      'route_design',
      'report_utilization -file util.rpt',
      'report_timing_summary -file timing.rpt',
      'set_property BITSTREAM.GENERAL.COMPRESS TRUE [current_design]',
      'set_property CFGBVS VCCO [current_design]',
      'set_property CONFIG_VOLTAGE 3.3 [current_design]',
      `write_bitstream -force {${formatVivadoTclBraceSafe(bitFilename)}}`,
      ''
    ];
    await fsp.writeFile(path.join(tmpDir, 'build_bit.tcl'), tclLines.join('\n'), 'utf8');

    const effectiveTimeout = Math.max(5000, Number(timeoutMs) || 300000);
    const procRes = await runProcessWithTimeout(
      toolchains.binaries.vivado.path,
      ['-mode', 'batch', '-nojournal', '-nolog', '-source', 'build_bit.tcl'],
      {
        cwd: tmpDir,
        timeoutMs: effectiveTimeout,
        onLine: (line) => emitProgress(line)
      }
    );

    const utilizationReport = await fsp.readFile(path.join(tmpDir, 'util.rpt'), 'utf8').catch(() => '');
    const timingReport = await fsp.readFile(path.join(tmpDir, 'timing.rpt'), 'utf8').catch(() => '');
    const bitPath = path.join(tmpDir, bitFilename);

    if (procRes.code === 0 && !procRes.timedOut && fs.existsSync(bitPath)) {
      const bitBuf = await fsp.readFile(bitPath);
      return {
        ok: true,
        engine: 'amd-vivado-cli',
        projectName: safeProjectName,
        topModule: resolvedTop,
        bitFilename,
        bitSizeBytes: bitBuf.length,
        bitBase64: bitBuf.toString('base64'),
        utilizationReport,
        timingReport,
        log,
        durationMs: Math.round(performance.now() - startTime)
      };
    }

    const firstErrorLine = log.find((line) => /^ERROR:/i.test(line.trim()));
    const errorMsg = procRes.timedOut
      ? `AMD Vivado CLI bitstream build timed out after ${Math.round(effectiveTimeout / 1000)}s.`
      : (firstErrorLine || `AMD Vivado CLI failed with exit code ${procRes.code}${!fs.existsSync(bitPath) ? ` (${bitFilename} not generated)` : ''}.`);

    return {
      ok: false,
      engine: 'amd-vivado-cli',
      projectName: safeProjectName,
      topModule: resolvedTop,
      utilizationReport,
      timingReport,
      log,
      durationMs: Math.round(performance.now() - startTime),
      error: errorMsg
    };
  } catch (err) {
    return {
      ok: false,
      engine: 'amd-vivado-cli',
      projectName: safeProjectName,
      topModule: resolvedTop,
      log,
      durationMs: Math.round(performance.now() - startTime),
      error: err?.message || 'Unexpected error running AMD Vivado CLI bitstream build.'
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Programs a connected physical Digilent Basys 3 (xc7a35t) board over JTAG using AMD Vivado CLI Hardware Manager.
 */
export async function programPhysicalBoardWithVivado({
  bitBase64 = '',
  bitFilename = 'design.bit',
  hwServerUrl = 'localhost:3121',
  onProgress = null,
  timeoutMs = 90000
} = {}) {
  const startTime = performance.now();
  const safeHwServerUrl = stripBom(String(hwServerUrl || 'localhost:3121')).trim() || 'localhost:3121';

  const toolchains = await detectToolchains();
  if (!toolchains.engines.vivado || !toolchains.binaries.vivado?.path) {
    return {
      ok: false,
      engine: 'amd-vivado-cli',
      hwServerUrl: safeHwServerUrl,
      log: [],
      durationMs: Math.round(performance.now() - startTime),
      error: 'AMD Vivado CLI not detected on this server. Install AMD Vivado to program physical Basys 3 hardware over JTAG.'
    };
  }

  if (!/^[A-Za-z0-9._:\-\[\]]+$/.test(safeHwServerUrl)) {
    return {
      ok: false,
      engine: 'amd-vivado-cli',
      hwServerUrl: safeHwServerUrl,
      log: [],
      durationMs: Math.round(performance.now() - startTime),
      error: 'Invalid hwServerUrl format. Expected host:port such as localhost:3121.'
    };
  }

  const cleanBase64 = stripBom(String(bitBase64 || '')).replace(/\s+/g, '');
  if (!cleanBase64) {
    return {
      ok: false,
      engine: 'amd-vivado-cli',
      hwServerUrl: safeHwServerUrl,
      log: [],
      durationMs: Math.round(performance.now() - startTime),
      error: 'Missing bitstream data (bitBase64). Build or upload a .bit file before programming.'
    };
  }

  const bitBuf = Buffer.from(cleanBase64, 'base64');
  if (bitBuf.length === 0) {
    return {
      ok: false,
      engine: 'amd-vivado-cli',
      hwServerUrl: safeHwServerUrl,
      log: [],
      durationMs: Math.round(performance.now() - startTime),
      error: 'Invalid base64 bitstream payload.'
    };
  }

  const rawBase = path.posix.basename(stripBom(String(bitFilename || 'design.bit')).replace(/\\/g, '/'));
  const sanitizedStem = rawBase.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '') || 'design.bit';
  const safeBitFilename = sanitizedStem.toLowerCase().endsWith('.bit') ? sanitizedStem : `${sanitizedStem}.bit`;

  const log = [];
  const emitProgress = (message) => {
    const clean = String(message ?? '').trimEnd();
    if (!clean) return;
    log.push(clean);
    if (typeof onProgress === 'function') {
      onProgress({ stage: 'vivado-program', message: clean });
    }
  };

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'webverilog-vivado-prog-'));
  try {
    const bitAbsPath = path.join(tmpDir, safeBitFilename);
    await fsp.writeFile(bitAbsPath, bitBuf);

    const tclBitPath = formatVivadoTclBraceSafe(bitAbsPath);
    const programTcl = [
      '# WEBverilog.FPGA — Vivado CLI JTAG Hardware Programmer (Basys 3 xc7a35t)',
      'open_hw_manager',
      `connect_hw_server -url {${safeHwServerUrl}}`,
      'open_hw_target',
      'set dev [lindex [get_hw_devices xc7a35t*] 0]',
      'if {$dev eq ""} {',
      '  close_hw_manager',
      '  error "ERROR: No Artix-7 xc7a35t device detected on JTAG chain."',
      '}',
      'current_hw_device $dev',
      `set_property PROGRAM.FILE {${tclBitPath}} $dev`,
      'program_hw_devices $dev',
      'close_hw_manager',
      ''
    ].join('\n');
    await fsp.writeFile(path.join(tmpDir, 'program_board.tcl'), programTcl, 'utf8');

    emitProgress(`Connecting to Vivado hw_server at ${safeHwServerUrl} to program ${safeBitFilename}...`);

    const effectiveTimeout = Math.max(5000, Number(timeoutMs) || 90000);
    const procRes = await runProcessWithTimeout(
      toolchains.binaries.vivado.path,
      ['-mode', 'batch', '-nojournal', '-nolog', '-source', 'program_board.tcl'],
      {
        cwd: tmpDir,
        timeoutMs: effectiveTimeout,
        onLine: (line) => emitProgress(line)
      }
    );

    if (procRes.code === 0 && !procRes.timedOut) {
      return {
        ok: true,
        engine: 'amd-vivado-cli',
        hwServerUrl: safeHwServerUrl,
        log,
        durationMs: Math.round(performance.now() - startTime),
        error: null
      };
    }

    const firstErrorLine = log.find((line) => /^ERROR:/i.test(line.trim()));
    const errorMsg = procRes.timedOut
      ? `Vivado JTAG programming timed out after ${Math.round(effectiveTimeout / 1000)}s.`
      : (firstErrorLine || `Vivado JTAG programming failed with exit code ${procRes.code}.`);

    return {
      ok: false,
      engine: 'amd-vivado-cli',
      hwServerUrl: safeHwServerUrl,
      log,
      durationMs: Math.round(performance.now() - startTime),
      error: errorMsg
    };
  } catch (err) {
    return {
      ok: false,
      engine: 'amd-vivado-cli',
      hwServerUrl: safeHwServerUrl,
      log,
      durationMs: Math.round(performance.now() - startTime),
      error: err?.message || 'Unexpected error running Vivado JTAG hardware programmer.'
    };
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
