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
  VCC: `module VCC (output wire P);
  assign P = 1'b1;
endmodule`,

  GND: `module GND (output wire G);
  assign G = 1'b0;
endmodule`,

  INV: `module INV #(
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I
);
  wire __o = ~I;
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  BUFG: `module BUFG #(
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I
);
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = I;
    end else begin : gen_nodly
      assign O = I;
    end
  endgenerate
endmodule`,

  BUFH: `module BUFH #(
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I
);
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = I;
    end else begin : gen_nodly
      assign O = I;
    end
  endgenerate
endmodule`,

  BUFGCE: `module BUFGCE #(
  parameter CE_TYPE = "SYNC",
  parameter [0:0] IS_CE_INVERTED = 1'b0,
  parameter [0:0] IS_I_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire CE,
  input  wire I
);
  wire ce_i = (CE === 1'bz) ? 1'b1 : (IS_CE_INVERTED ? ~CE : CE);
  wire i_i  = IS_I_INVERTED ? ~I : I;
  reg  ce_lat = 1'b1;
  always @(negedge i_i) begin
    ce_lat <= ce_i;
  end
  wire __o = i_i & ce_lat;
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  BUFGCTRL: `module BUFGCTRL #(
  parameter integer INIT_OUT = 0,
  parameter PRESELECT_I0 = "FALSE",
  parameter PRESELECT_I1 = "FALSE",
  parameter [0:0] IS_CE0_INVERTED = 1'b0,
  parameter [0:0] IS_CE1_INVERTED = 1'b0,
  parameter [0:0] IS_I0_INVERTED = 1'b0,
  parameter [0:0] IS_I1_INVERTED = 1'b0,
  parameter [0:0] IS_IGNORE0_INVERTED = 1'b0,
  parameter [0:0] IS_IGNORE1_INVERTED = 1'b0,
  parameter [0:0] IS_S0_INVERTED = 1'b0,
  parameter [0:0] IS_S1_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire CE0,
  input  wire CE1,
  input  wire I0,
  input  wire I1,
  input  wire IGNORE0,
  input  wire IGNORE1,
  input  wire S0,
  input  wire S1
);
  wire ce0_i = (CE0 === 1'bz) ? 1'b0 : (IS_CE0_INVERTED ? ~CE0 : CE0);
  wire ce1_i = (CE1 === 1'bz) ? 1'b0 : (IS_CE1_INVERTED ? ~CE1 : CE1);
  wire s0_i  = (S0  === 1'bz) ? 1'b0 : (IS_S0_INVERTED  ? ~S0  : S0);
  wire s1_i  = (S1  === 1'bz) ? 1'b0 : (IS_S1_INVERTED  ? ~S1  : S1);
  wire i0_i  = (I0  === 1'bz) ? 1'b0 : (IS_I0_INVERTED  ? ~I0  : I0);
  wire i1_i  = (I1  === 1'bz) ? 1'b0 : (IS_I1_INVERTED  ? ~I1  : I1);
  wire sel0  = s0_i & ce0_i;
  wire sel1  = s1_i & ce1_i;
  wire __o   = sel0 ? i0_i : (sel1 ? i1_i : INIT_OUT[0]);
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  IBUF: `module IBUF #(
  parameter IBUF_LOW_PWR = "TRUE",
  parameter IOSTANDARD = "DEFAULT",
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I
);
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = I;
    end else begin : gen_nodly
      assign O = I;
    end
  endgenerate
endmodule`,

  OBUF: `module OBUF #(
  parameter CAPACITANCE = "DONT_CARE",
  parameter integer DRIVE = 12,
  parameter IOSTANDARD = "DEFAULT",
  parameter SLEW = "SLOW",
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I
);
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = I;
    end else begin : gen_nodly
      assign O = I;
    end
  endgenerate
endmodule`,

  OBUFT: `module OBUFT #(
  parameter CAPACITANCE = "DONT_CARE",
  parameter integer DRIVE = 12,
  parameter IOSTANDARD = "DEFAULT",
  parameter SLEW = "SLOW",
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I,
  input  wire T
);
  wire __o = (T === 1'b1) ? 1'bz : I;
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  IOBUF: `module IOBUF #(
  parameter integer DRIVE = 12,
  parameter IBUF_LOW_PWR = "TRUE",
  parameter IOSTANDARD = "DEFAULT",
  parameter SLEW = "SLOW",
  parameter real T_PD = 0.0
) (
  output wire O,
  inout  wire IO,
  input  wire I,
  input  wire T
);
  wire __io = (T === 1'b1) ? 1'bz : I;
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) IO = __io;
      assign #(T_PD) O  = IO;
    end else begin : gen_nodly
      assign IO = __io;
      assign O  = IO;
    end
  endgenerate
endmodule`,

  IBUFDS: `module IBUFDS #(
  parameter DIFF_TERM = "FALSE",
  parameter IBUF_LOW_PWR = "TRUE",
  parameter IOSTANDARD = "DEFAULT",
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I,
  input  wire IB
);
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = I;
    end else begin : gen_nodly
      assign O = I;
    end
  endgenerate
endmodule`,

  OBUFDS: `module OBUFDS #(
  parameter IOSTANDARD = "DEFAULT",
  parameter SLEW = "SLOW",
  parameter real T_PD = 0.0
) (
  output wire O,
  output wire OB,
  input  wire I
);
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O  = I;
      assign #(T_PD) OB = ~I;
    end else begin : gen_nodly
      assign O  = I;
      assign OB = ~I;
    end
  endgenerate
endmodule`,

  ODDR: `module ODDR #(
  parameter DDR_CLK_EDGE = "OPPOSITE_EDGE",
  parameter [0:0] INIT = 1'b0,
  parameter [0:0] IS_C_INVERTED = 1'b0,
  parameter [0:0] IS_D1_INVERTED = 1'b0,
  parameter [0:0] IS_D2_INVERTED = 1'b0,
  parameter SRTYPE = "SYNC",
  parameter real T_PD = 0.0
) (
  output wire Q,
  input  wire C,
  input  wire CE,
  input  wire D1,
  input  wire D2,
  input  wire R,
  input  wire S
);
  wire c_i  = IS_C_INVERTED ? ~C : C;
  wire ce_i = (CE === 1'bz) ? 1'b1 : CE;
  wire d1_i = IS_D1_INVERTED ? ~D1 : D1;
  wire d2_i = IS_D2_INVERTED ? ~D2 : D2;
  wire r_i  = (R === 1'bz) ? 1'b0 : R;
  wire s_i  = (S === 1'bz) ? 1'b0 : S;
  reg q1 = INIT;
  reg q2 = INIT;
  always @(posedge c_i) begin
    if (r_i) q1 <= 1'b0;
    else if (s_i) q1 <= 1'b1;
    else if (ce_i) q1 <= d1_i;
  end
  always @(negedge c_i) begin
    if (r_i) q2 <= 1'b0;
    else if (s_i) q2 <= 1'b1;
    else if (ce_i) q2 <= d2_i;
  end
  wire __q = c_i ? q1 : q2;
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q = __q;
    end else begin : gen_nodly
      assign Q = __q;
    end
  endgenerate
endmodule`,

  IDDR: `module IDDR #(
  parameter DDR_CLK_EDGE = "OPPOSITE_EDGE",
  parameter [0:0] INIT_Q1 = 1'b0,
  parameter [0:0] INIT_Q2 = 1'b0,
  parameter [0:0] IS_C_INVERTED = 1'b0,
  parameter [0:0] IS_D_INVERTED = 1'b0,
  parameter SRTYPE = "SYNC",
  parameter real T_PD = 0.0
) (
  output wire Q1,
  output wire Q2,
  input  wire C,
  input  wire CE,
  input  wire D,
  input  wire R,
  input  wire S
);
  wire c_i  = IS_C_INVERTED ? ~C : C;
  wire ce_i = (CE === 1'bz) ? 1'b1 : CE;
  wire d_i  = IS_D_INVERTED ? ~D : D;
  wire r_i  = (R === 1'bz) ? 1'b0 : R;
  wire s_i  = (S === 1'bz) ? 1'b0 : S;
  reg q1_r = INIT_Q1;
  reg q2_r = INIT_Q2;
  always @(posedge c_i) begin
    if (r_i) q1_r <= 1'b0;
    else if (s_i) q1_r <= 1'b1;
    else if (ce_i) q1_r <= d_i;
  end
  always @(negedge c_i) begin
    if (r_i) q2_r <= 1'b0;
    else if (s_i) q2_r <= 1'b1;
    else if (ce_i) q2_r <= d_i;
  end
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q1 = q1_r;
      assign #(T_PD) Q2 = q2_r;
    end else begin : gen_nodly
      assign Q1 = q1_r;
      assign Q2 = q2_r;
    end
  endgenerate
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

  MMCME2_ADV: `module MMCME2_ADV #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter real CLKFBOUT_MULT_F = 5.0,
  parameter real CLKFBOUT_PHASE = 0.0,
  parameter CLKFBOUT_USE_FINE_PS = "FALSE",
  parameter real CLKIN1_PERIOD = 10.0,
  parameter real CLKIN2_PERIOD = 10.0,
  parameter real CLKOUT0_DIVIDE_F = 1.0,
  parameter real CLKOUT0_DUTY_CYCLE = 0.5,
  parameter real CLKOUT0_PHASE = 0.0,
  parameter CLKOUT0_USE_FINE_PS = "FALSE",
  parameter integer CLKOUT1_DIVIDE = 1,
  parameter real CLKOUT1_DUTY_CYCLE = 0.5,
  parameter real CLKOUT1_PHASE = 0.0,
  parameter CLKOUT1_USE_FINE_PS = "FALSE",
  parameter integer CLKOUT2_DIVIDE = 1,
  parameter real CLKOUT2_DUTY_CYCLE = 0.5,
  parameter real CLKOUT2_PHASE = 0.0,
  parameter CLKOUT2_USE_FINE_PS = "FALSE",
  parameter integer CLKOUT3_DIVIDE = 1,
  parameter real CLKOUT3_DUTY_CYCLE = 0.5,
  parameter real CLKOUT3_PHASE = 0.0,
  parameter CLKOUT3_USE_FINE_PS = "FALSE",
  parameter CLKOUT4_CASCADE = "FALSE",
  parameter integer CLKOUT4_DIVIDE = 1,
  parameter real CLKOUT4_DUTY_CYCLE = 0.5,
  parameter real CLKOUT4_PHASE = 0.0,
  parameter CLKOUT4_USE_FINE_PS = "FALSE",
  parameter integer CLKOUT5_DIVIDE = 1,
  parameter real CLKOUT5_DUTY_CYCLE = 0.5,
  parameter real CLKOUT5_PHASE = 0.0,
  parameter CLKOUT5_USE_FINE_PS = "FALSE",
  parameter integer CLKOUT6_DIVIDE = 1,
  parameter real CLKOUT6_DUTY_CYCLE = 0.5,
  parameter real CLKOUT6_PHASE = 0.0,
  parameter CLKOUT6_USE_FINE_PS = "FALSE",
  parameter COMPENSATION = "ZHOLD",
  parameter integer DIVCLK_DIVIDE = 1,
  parameter real REF_JITTER1 = 0.010,
  parameter real REF_JITTER2 = 0.010,
  parameter SS_EN = "FALSE",
  parameter SS_MODE = "CENTER_HIGH",
  parameter integer SS_MOD_PERIOD = 10000,
  parameter STARTUP_WAIT = "FALSE"
) (
  output wire        CLKFBOUT,
  output wire        CLKFBOUTB,
  output wire        CLKFBSTOPPED,
  output wire        CLKINSTOPPED,
  output wire        CLKOUT0,
  output wire        CLKOUT0B,
  output wire        CLKOUT1,
  output wire        CLKOUT1B,
  output wire        CLKOUT2,
  output wire        CLKOUT2B,
  output wire        CLKOUT3,
  output wire        CLKOUT3B,
  output wire        CLKOUT4,
  output wire        CLKOUT5,
  output wire        CLKOUT6,
  output reg  [15:0] DO = 16'h0000,
  output reg         DRDY = 1'b0,
  output wire        LOCKED,
  output reg         PSDONE = 1'b0,
  input  wire        CLKFBIN,
  input  wire        CLKIN1,
  input  wire        CLKIN2,
  input  wire        CLKINSEL,
  input  wire [6:0]  DADDR,
  input  wire        DCLK,
  input  wire        DEN,
  input  wire [15:0] DI,
  input  wire        DWE,
  input  wire        PSCLK,
  input  wire        PSEN,
  input  wire        PSINCDEC,
  input  wire        PWRDWN,
  input  wire        RST
);
  wire active   = (RST === 1'b1 || PWRDWN === 1'b1) ? 1'b0 : 1'b1;
  wire sel_clk  = (CLKINSEL === 1'b0) ? CLKIN2 : CLKIN1;
  wire clk_pass = active ? sel_clk : 1'b0;
  assign CLKOUT0      = clk_pass;
  assign CLKOUT0B     = ~clk_pass;
  assign CLKOUT1      = clk_pass;
  assign CLKOUT1B     = ~clk_pass;
  assign CLKOUT2      = clk_pass;
  assign CLKOUT2B     = ~clk_pass;
  assign CLKOUT3      = clk_pass;
  assign CLKOUT3B     = ~clk_pass;
  assign CLKOUT4      = clk_pass;
  assign CLKOUT5      = clk_pass;
  assign CLKOUT6      = clk_pass;
  assign CLKFBOUT     = clk_pass;
  assign CLKFBOUTB    = ~clk_pass;
  assign CLKFBSTOPPED = 1'b0;
  assign CLKINSTOPPED = 1'b0;
  assign LOCKED       = active;
  always @(posedge DCLK) begin
    DRDY <= (DEN === 1'b1);
    if (DEN === 1'b1) DO <= 16'h0000;
  end
  always @(posedge PSCLK) begin
    PSDONE <= (PSEN === 1'b1);
  end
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

  PLLE2_ADV: `module PLLE2_ADV #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter integer CLKFBOUT_MULT = 5,
  parameter real CLKFBOUT_PHASE = 0.0,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter real CLKIN2_PERIOD = 10.0,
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
  parameter COMPENSATION = "ZHOLD",
  parameter integer DIVCLK_DIVIDE = 1,
  parameter real REF_JITTER1 = 0.010,
  parameter real REF_JITTER2 = 0.010,
  parameter STARTUP_WAIT = "FALSE"
) (
  output wire        CLKFBOUT,
  output wire        CLKOUT0,
  output wire        CLKOUT1,
  output wire        CLKOUT2,
  output wire        CLKOUT3,
  output wire        CLKOUT4,
  output wire        CLKOUT5,
  output reg  [15:0] DO = 16'h0000,
  output reg         DRDY = 1'b0,
  output wire        LOCKED,
  input  wire        CLKFBIN,
  input  wire        CLKIN1,
  input  wire        CLKIN2,
  input  wire        CLKINSEL,
  input  wire [6:0]  DADDR,
  input  wire        DCLK,
  input  wire        DEN,
  input  wire [15:0] DI,
  input  wire        DWE,
  input  wire        PWRDWN,
  input  wire        RST
);
  wire active   = (RST === 1'b1 || PWRDWN === 1'b1) ? 1'b0 : 1'b1;
  wire sel_clk  = (CLKINSEL === 1'b0) ? CLKIN2 : CLKIN1;
  wire clk_pass = active ? sel_clk : 1'b0;
  assign CLKOUT0  = clk_pass;
  assign CLKOUT1  = clk_pass;
  assign CLKOUT2  = clk_pass;
  assign CLKOUT3  = clk_pass;
  assign CLKOUT4  = clk_pass;
  assign CLKOUT5  = clk_pass;
  assign CLKFBOUT = clk_pass;
  assign LOCKED   = active;
  always @(posedge DCLK) begin
    DRDY <= (DEN === 1'b1);
    if (DEN === 1'b1) DO <= 16'h0000;
  end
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
  parameter [0:0] INIT = 1'b0,
  parameter [0:0] IS_C_INVERTED = 1'b0,
  parameter [0:0] IS_D_INVERTED = 1'b0,
  parameter [0:0] IS_R_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire Q,
  input  wire C,
  input  wire CE,
  input  wire D,
  input  wire R
);
  wire clk_i = IS_C_INVERTED ? ~C : C;
  wire ce_i  = (CE === 1'bz) ? 1'b1 : CE;
  wire d_i   = IS_D_INVERTED ? ~D : D;
  wire r_i   = (R  === 1'bz) ? 1'b0 : (IS_R_INVERTED ? ~R : R);
  reg q_reg = INIT;
  always @(posedge clk_i) begin
    if (r_i) q_reg <= 1'b0;
    else if (ce_i) q_reg <= d_i;
  end
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q = q_reg;
    end else begin : gen_nodly
      assign Q = q_reg;
    end
  endgenerate
endmodule`,

  FDCE: `module FDCE #(
  parameter [0:0] INIT = 1'b0,
  parameter [0:0] IS_C_INVERTED = 1'b0,
  parameter [0:0] IS_CLR_INVERTED = 1'b0,
  parameter [0:0] IS_D_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire Q,
  input  wire C,
  input  wire CE,
  input  wire CLR,
  input  wire D
);
  wire clk_i = IS_C_INVERTED ? ~C : C;
  wire ce_i  = (CE  === 1'bz) ? 1'b1 : CE;
  wire clr_i = (CLR === 1'bz) ? 1'b0 : (IS_CLR_INVERTED ? ~CLR : CLR);
  wire d_i   = IS_D_INVERTED ? ~D : D;
  reg q_reg = INIT;
  always @(posedge clk_i or posedge clr_i) begin
    if (clr_i) q_reg <= 1'b0;
    else if (ce_i) q_reg <= d_i;
  end
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q = q_reg;
    end else begin : gen_nodly
      assign Q = q_reg;
    end
  endgenerate
endmodule`,

  FDPE: `module FDPE #(
  parameter [0:0] INIT = 1'b1,
  parameter [0:0] IS_C_INVERTED = 1'b0,
  parameter [0:0] IS_D_INVERTED = 1'b0,
  parameter [0:0] IS_PRE_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire Q,
  input  wire C,
  input  wire CE,
  input  wire D,
  input  wire PRE
);
  wire clk_i = IS_C_INVERTED ? ~C : C;
  wire ce_i  = (CE  === 1'bz) ? 1'b1 : CE;
  wire pre_i = (PRE === 1'bz) ? 1'b0 : (IS_PRE_INVERTED ? ~PRE : PRE);
  wire d_i   = IS_D_INVERTED ? ~D : D;
  reg q_reg = INIT;
  always @(posedge clk_i or posedge pre_i) begin
    if (pre_i) q_reg <= 1'b1;
    else if (ce_i) q_reg <= d_i;
  end
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q = q_reg;
    end else begin : gen_nodly
      assign Q = q_reg;
    end
  endgenerate
endmodule`,

  FDSE: `module FDSE #(
  parameter [0:0] INIT = 1'b1,
  parameter [0:0] IS_C_INVERTED = 1'b0,
  parameter [0:0] IS_D_INVERTED = 1'b0,
  parameter [0:0] IS_S_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire Q,
  input  wire C,
  input  wire CE,
  input  wire D,
  input  wire S
);
  wire clk_i = IS_C_INVERTED ? ~C : C;
  wire ce_i  = (CE === 1'bz) ? 1'b1 : CE;
  wire s_i   = (S  === 1'bz) ? 1'b0 : (IS_S_INVERTED ? ~S : S);
  wire d_i   = IS_D_INVERTED ? ~D : D;
  reg q_reg = INIT;
  always @(posedge clk_i) begin
    if (s_i) q_reg <= 1'b1;
    else if (ce_i) q_reg <= d_i;
  end
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q = q_reg;
    end else begin : gen_nodly
      assign Q = q_reg;
    end
  endgenerate
endmodule`,

  LDCE: `module LDCE #(
  parameter [0:0] INIT = 1'b0,
  parameter [0:0] IS_CLR_INVERTED = 1'b0,
  parameter [0:0] IS_G_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire Q,
  input  wire CLR,
  input  wire D,
  input  wire G,
  input  wire GE
);
  wire clr_i = (CLR === 1'bz) ? 1'b0 : (IS_CLR_INVERTED ? ~CLR : CLR);
  wire g_i   = IS_G_INVERTED ? ~G : G;
  wire ge_i  = (GE === 1'bz) ? 1'b1 : GE;
  reg q_reg = INIT;
  initial begin
    #0;
    if (clr_i) q_reg = 1'b0;
    else if (g_i && ge_i) q_reg = D;
  end
  always @(clr_i or g_i or ge_i or D) begin
    if (clr_i) q_reg = 1'b0;
    else if (g_i && ge_i) q_reg = D;
  end
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q = q_reg;
    end else begin : gen_nodly
      assign Q = q_reg;
    end
  endgenerate
endmodule`,

  LDPE: `module LDPE #(
  parameter [0:0] INIT = 1'b1,
  parameter [0:0] IS_G_INVERTED = 1'b0,
  parameter [0:0] IS_PRE_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire Q,
  input  wire D,
  input  wire G,
  input  wire GE,
  input  wire PRE
);
  wire pre_i = (PRE === 1'bz) ? 1'b0 : (IS_PRE_INVERTED ? ~PRE : PRE);
  wire g_i   = IS_G_INVERTED ? ~G : G;
  wire ge_i  = (GE === 1'bz) ? 1'b1 : GE;
  reg q_reg = INIT;
  initial begin
    #0;
    if (pre_i) q_reg = 1'b1;
    else if (g_i && ge_i) q_reg = D;
  end
  always @(pre_i or g_i or ge_i or D) begin
    if (pre_i) q_reg = 1'b1;
    else if (g_i && ge_i) q_reg = D;
  end
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q = q_reg;
    end else begin : gen_nodly
      assign Q = q_reg;
    end
  endgenerate
endmodule`,

  LUT1: `module LUT1 #(
  parameter [1:0] INIT = 2'h0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I0
);
  wire __o = INIT[I0];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  LUT2: `module LUT2 #(
  parameter [3:0] INIT = 4'h0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I0,
  input  wire I1
);
  wire __o = INIT[{I1, I0}];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  LUT3: `module LUT3 #(
  parameter [7:0] INIT = 8'h0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I0,
  input  wire I1,
  input  wire I2
);
  wire __o = INIT[{I2, I1, I0}];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  LUT4: `module LUT4 #(
  parameter [15:0] INIT = 16'h0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I0,
  input  wire I1,
  input  wire I2,
  input  wire I3
);
  wire __o = INIT[{I3, I2, I1, I0}];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  LUT5: `module LUT5 #(
  parameter [31:0] INIT = 32'h0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I0,
  input  wire I1,
  input  wire I2,
  input  wire I3,
  input  wire I4
);
  wire __o = INIT[{I4, I3, I2, I1, I0}];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  LUT6: `module LUT6 #(
  parameter [63:0] INIT = 64'h0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I0,
  input  wire I1,
  input  wire I2,
  input  wire I3,
  input  wire I4,
  input  wire I5
);
  wire __o = INIT[{I5, I4, I3, I2, I1, I0}];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  LUT6_2: `module LUT6_2 #(
  parameter [63:0] INIT = 64'h0,
  parameter real T_PD = 0.0
) (
  output wire O5,
  output wire O6,
  input  wire I0,
  input  wire I1,
  input  wire I2,
  input  wire I3,
  input  wire I4,
  input  wire I5
);
  wire __o5 = INIT[{1'b0, I4, I3, I2, I1, I0}];
  wire __o6 = INIT[{I5, I4, I3, I2, I1, I0}];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O5 = __o5;
      assign #(T_PD) O6 = __o6;
    end else begin : gen_nodly
      assign O5 = __o5;
      assign O6 = __o6;
    end
  endgenerate
endmodule`,

  CARRY4: `module CARRY4 #(
  parameter real T_PD = 0.0
) (
  output wire [3:0] CO,
  output wire [3:0] O,
  input  wire       CI,
  input  wire       CYINIT,
  input  wire [3:0] DI,
  input  wire [3:0] S
);
  wire ci_s     = (CI     === 1'bz) ? 1'b0 : CI;
  wire cyinit_s = (CYINIT === 1'bz) ? 1'b0 : CYINIT;
  wire ci_in    = ci_s | cyinit_s;
  wire [3:0] co_int;
  wire [3:0] o_int;
  assign o_int[0]  = S[0] ^ ci_in;
  assign co_int[0] = S[0] ? ci_in : DI[0];
  assign o_int[1]  = S[1] ^ co_int[0];
  assign co_int[1] = S[1] ? co_int[0] : DI[1];
  assign o_int[2]  = S[2] ^ co_int[1];
  assign co_int[2] = S[2] ? co_int[1] : DI[2];
  assign o_int[3]  = S[3] ^ co_int[2];
  assign co_int[3] = S[3] ? co_int[2] : DI[3];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O  = o_int;
      assign #(T_PD) CO = co_int;
    end else begin : gen_nodly
      assign O  = o_int;
      assign CO = co_int;
    end
  endgenerate
endmodule`,

  MUXF7: `module MUXF7 #(
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I0,
  input  wire I1,
  input  wire S
);
  wire __o = S ? I1 : I0;
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  MUXF8: `module MUXF8 #(
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire I0,
  input  wire I1,
  input  wire S
);
  wire __o = S ? I1 : I0;
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  SRL16E: `module SRL16E #(
  parameter [15:0] INIT = 16'h0000,
  parameter [0:0] IS_CLK_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire Q,
  input  wire A0,
  input  wire A1,
  input  wire A2,
  input  wire A3,
  input  wire CE,
  input  wire CLK,
  input  wire D
);
  wire clk_i = IS_CLK_INVERTED ? ~CLK : CLK;
  wire ce_i  = (CE === 1'bz) ? 1'b1 : CE;
  reg [15:0] sr = INIT;
  always @(posedge clk_i) begin
    if (ce_i) sr <= {sr[14:0], D};
  end
  wire __q = sr[{A3, A2, A1, A0}];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q = __q;
    end else begin : gen_nodly
      assign Q = __q;
    end
  endgenerate
endmodule`,

  SRLC32E: `module SRLC32E #(
  parameter [31:0] INIT = 32'h00000000,
  parameter [0:0] IS_CLK_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire       Q,
  output wire       Q31,
  input  wire [4:0] A,
  input  wire       CE,
  input  wire       CLK,
  input  wire       D
);
  wire clk_i = IS_CLK_INVERTED ? ~CLK : CLK;
  wire ce_i  = (CE === 1'bz) ? 1'b1 : CE;
  reg [31:0] sr = INIT;
  always @(posedge clk_i) begin
    if (ce_i) sr <= {sr[30:0], D};
  end
  wire __q   = sr[A];
  wire __q31 = sr[31];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) Q   = __q;
      assign #(T_PD) Q31 = __q31;
    end else begin : gen_nodly
      assign Q   = __q;
      assign Q31 = __q31;
    end
  endgenerate
endmodule`,

  RAM32X1S: `module RAM32X1S #(
  parameter [31:0] INIT = 32'h00000000,
  parameter [0:0] IS_WCLK_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire A0,
  input  wire A1,
  input  wire A2,
  input  wire A3,
  input  wire A4,
  input  wire D,
  input  wire WCLK,
  input  wire WE
);
  wire wclk_i = IS_WCLK_INVERTED ? ~WCLK : WCLK;
  wire [4:0] addr = {A4, A3, A2, A1, A0};
  reg [31:0] mem = INIT;
  always @(posedge wclk_i) begin
    if (WE) mem[addr] <= D;
  end
  wire __o = mem[addr];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  RAM64X1S: `module RAM64X1S #(
  parameter [63:0] INIT = 64'h0000000000000000,
  parameter [0:0] IS_WCLK_INVERTED = 1'b0,
  parameter real T_PD = 0.0
) (
  output wire O,
  input  wire A0,
  input  wire A1,
  input  wire A2,
  input  wire A3,
  input  wire A4,
  input  wire A5,
  input  wire D,
  input  wire WCLK,
  input  wire WE
);
  wire wclk_i = IS_WCLK_INVERTED ? ~WCLK : WCLK;
  wire [5:0] addr = {A5, A4, A3, A2, A1, A0};
  reg [63:0] mem = INIT;
  always @(posedge wclk_i) begin
    if (WE) mem[addr] <= D;
  end
  wire __o = mem[addr];
  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) O = __o;
    end else begin : gen_nodly
      assign O = __o;
    end
  endgenerate
endmodule`,

  RAMB18E1: `module RAMB18E1 #(
  parameter integer DOA_REG = 0,
  parameter integer DOB_REG = 0,
  parameter [17:0] INIT_A = 18'h00000,
  parameter [17:0] INIT_B = 18'h00000,
  parameter [0:0] IS_CLKARDCLK_INVERTED = 1'b0,
  parameter [0:0] IS_CLKBWRCLK_INVERTED = 1'b0,
  parameter RAM_MODE = "TDP",
  parameter integer READ_WIDTH_A = 18,
  parameter integer READ_WIDTH_B = 18,
  parameter SIM_DEVICE = "7SERIES",
  parameter [17:0] SRVAL_A = 18'h00000,
  parameter [17:0] SRVAL_B = 18'h00000,
  parameter WRITE_MODE_A = "WRITE_FIRST",
  parameter WRITE_MODE_B = "WRITE_FIRST",
  parameter integer WRITE_WIDTH_A = 18,
  parameter integer WRITE_WIDTH_B = 18,
  parameter real T_PD = 0.0
) (
  output wire [15:0] DOADO,
  output wire [15:0] DOBDO,
  output wire [1:0]  DOPADOP,
  output wire [1:0]  DOPBDOP,
  input  wire [13:0] ADDRARDADDR,
  input  wire [13:0] ADDRBWRADDR,
  input  wire        CLKARDCLK,
  input  wire        CLKBWRCLK,
  input  wire [15:0] DIADI,
  input  wire [15:0] DIBDI,
  input  wire [1:0]  DIPADIP,
  input  wire [1:0]  DIPBDIP,
  input  wire        ENARDEN,
  input  wire        ENBWREN,
  input  wire        REGCEAREGCE,
  input  wire        REGCEB,
  input  wire        RSTRAMARSTRAM,
  input  wire        RSTRAMB,
  input  wire        RSTREGARSTREG,
  input  wire        RSTREGB,
  input  wire [1:0]  WEA,
  input  wire [3:0]  WEBWE
);
  reg [8:0] mem [0:2047];
  integer __i;
  initial begin
    for (__i = 0; __i < 2048; __i = __i + 1) mem[__i] = 9'd0;
  end

  wire clka = IS_CLKARDCLK_INVERTED ? ~CLKARDCLK : CLKARDCLK;
  wire clkb = IS_CLKBWRCLK_INVERTED ? ~CLKBWRCLK : CLKBWRCLK;
  wire ena  = (ENARDEN === 1'bz) ? 1'b1 : ENARDEN;
  wire enb  = (ENBWREN === 1'bz) ? 1'b1 : ENBWREN;
  wire rsta = (RSTRAMARSTRAM === 1'bz) ? 1'b0 : RSTRAMARSTRAM;
  wire rstb = (RSTRAMB === 1'bz) ? 1'b0 : RSTRAMB;
  wire regcea = (REGCEAREGCE === 1'bz) ? 1'b1 : REGCEAREGCE;
  wire regceb = (REGCEB === 1'bz) ? 1'b1 : REGCEB;
  wire rstrega = (RSTREGARSTREG === 1'bz) ? 1'b0 : RSTREGARSTREG;
  wire rstregb = (RSTREGB === 1'bz) ? 1'b0 : RSTREGB;

  reg [15:0] doa_lat = INIT_A[15:0];
  reg [1:0]  dopa_lat = INIT_A[17:16];
  reg [15:0] dob_lat = INIT_B[15:0];
  reg [1:0]  dopb_lat = INIT_B[17:16];
  reg [15:0] doa_reg = INIT_A[15:0];
  reg [1:0]  dopa_reg = INIT_A[17:16];
  reg [15:0] dob_reg = INIT_B[15:0];
  reg [1:0]  dopb_reg = INIT_B[17:16];

  wire [10:0] byte_addr_a = (READ_WIDTH_A <= 9) ? ADDRARDADDR[13:3] :
                            (READ_WIDTH_A <= 18) ? {ADDRARDADDR[13:4], 1'b0} :
                                                   {ADDRARDADDR[13:5], 2'b00};
  wire [10:0] byte_addr_b = (WRITE_WIDTH_B <= 9) ? ADDRBWRADDR[13:3] :
                            (WRITE_WIDTH_B <= 18) ? {ADDRBWRADDR[13:4], 1'b0} :
                                                    {ADDRBWRADDR[13:5], 2'b00};

  always @(posedge clka) begin
    if (ena) begin
      if (rsta) begin
        doa_lat  <= SRVAL_A[15:0];
        dopa_lat <= SRVAL_A[17:16];
      end else if (RAM_MODE == "SDP") begin
        {dopa_lat[0], doa_lat[7:0]}   <= mem[byte_addr_a];
        {dopa_lat[1], doa_lat[15:8]}  <= mem[byte_addr_a + 11'd1];
        {dopb_lat[0], dob_lat[7:0]}   <= mem[byte_addr_a + 11'd2];
        {dopb_lat[1], dob_lat[15:8]}  <= mem[byte_addr_a + 11'd3];
      end else begin
        if (WRITE_MODE_A == "READ_FIRST") begin
          {dopa_lat[0], doa_lat[7:0]} <= mem[byte_addr_a];
          if (READ_WIDTH_A > 9) {dopa_lat[1], doa_lat[15:8]} <= mem[byte_addr_a + 11'd1];
        end
        if (WEA[0] === 1'b1) mem[byte_addr_a] <= {DIPADIP[0], DIADI[7:0]};
        if (WRITE_WIDTH_A > 9 && WEA[1] === 1'b1) mem[byte_addr_a + 11'd1] <= {DIPADIP[1], DIADI[15:8]};
        if (WRITE_MODE_A != "READ_FIRST") begin
          if (WRITE_MODE_A != "NO_CHANGE" || !(WEA[0] === 1'b1 || WEA[1] === 1'b1)) begin
            {dopa_lat[0], doa_lat[7:0]} <= (WEA[0] === 1'b1) ? {DIPADIP[0], DIADI[7:0]} : mem[byte_addr_a];
            if (READ_WIDTH_A > 9)
              {dopa_lat[1], doa_lat[15:8]} <= (WEA[1] === 1'b1) ? {DIPADIP[1], DIADI[15:8]} : mem[byte_addr_a + 11'd1];
          end
        end
      end
    end
    if (rstrega) begin
      doa_reg  <= SRVAL_A[15:0];
      dopa_reg <= SRVAL_A[17:16];
    end else if (regcea) begin
      doa_reg  <= doa_lat;
      dopa_reg <= dopa_lat;
    end
  end

  always @(posedge clkb) begin
    if (enb) begin
      if (rstb && RAM_MODE != "SDP") begin
        dob_lat  <= SRVAL_B[15:0];
        dopb_lat <= SRVAL_B[17:16];
      end else if (RAM_MODE == "SDP") begin
        if (WEBWE[0] === 1'b1) mem[byte_addr_b]         <= {DIPADIP[0], DIADI[7:0]};
        if (WEBWE[1] === 1'b1) mem[byte_addr_b + 11'd1] <= {DIPADIP[1], DIADI[15:8]};
        if (WEBWE[2] === 1'b1) mem[byte_addr_b + 11'd2] <= {DIPBDIP[0], DIBDI[7:0]};
        if (WEBWE[3] === 1'b1) mem[byte_addr_b + 11'd3] <= {DIPBDIP[1], DIBDI[15:8]};
      end else begin
        if (WRITE_MODE_B == "READ_FIRST") begin
          {dopb_lat[0], dob_lat[7:0]} <= mem[byte_addr_b];
          if (READ_WIDTH_B > 9) {dopb_lat[1], dob_lat[15:8]} <= mem[byte_addr_b + 11'd1];
        end
        if (WEBWE[0] === 1'b1) mem[byte_addr_b] <= {DIPBDIP[0], DIBDI[7:0]};
        if (WRITE_WIDTH_B > 9 && WEBWE[1] === 1'b1) mem[byte_addr_b + 11'd1] <= {DIPBDIP[1], DIBDI[15:8]};
        if (WRITE_MODE_B != "READ_FIRST") begin
          if (WRITE_MODE_B != "NO_CHANGE" || !(WEBWE[0] === 1'b1 || WEBWE[1] === 1'b1)) begin
            {dopb_lat[0], dob_lat[7:0]} <= (WEBWE[0] === 1'b1) ? {DIPBDIP[0], DIBDI[7:0]} : mem[byte_addr_b];
            if (READ_WIDTH_B > 9)
              {dopb_lat[1], dob_lat[15:8]} <= (WEBWE[1] === 1'b1) ? {DIPBDIP[1], DIBDI[15:8]} : mem[byte_addr_b + 11'd1];
          end
        end
      end
    end
    if (rstregb) begin
      dob_reg  <= SRVAL_B[15:0];
      dopb_reg <= SRVAL_B[17:16];
    end else if (regceb) begin
      dob_reg  <= dob_lat;
      dopb_reg <= dopb_lat;
    end
  end

  wire [15:0] __doa  = (DOA_REG == 1) ? doa_reg  : doa_lat;
  wire [1:0]  __dopa = (DOA_REG == 1) ? dopa_reg : dopa_lat;
  wire [15:0] __dob  = (DOB_REG == 1) ? dob_reg  : dob_lat;
  wire [1:0]  __dopb = (DOB_REG == 1) ? dopb_reg : dopb_lat;

  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) DOADO   = __doa;
      assign #(T_PD) DOPADOP = __dopa;
      assign #(T_PD) DOBDO   = __dob;
      assign #(T_PD) DOPBDOP = __dopb;
    end else begin : gen_nodly
      assign DOADO   = __doa;
      assign DOPADOP = __dopa;
      assign DOBDO   = __dob;
      assign DOPBDOP = __dopb;
    end
  endgenerate
endmodule`,

  RAMB36E1: `module RAMB36E1 #(
  parameter integer DOA_REG = 0,
  parameter integer DOB_REG = 0,
  parameter [35:0] INIT_A = 36'h000000000,
  parameter [35:0] INIT_B = 36'h000000000,
  parameter [0:0] IS_CLKARDCLK_INVERTED = 1'b0,
  parameter [0:0] IS_CLKBWRCLK_INVERTED = 1'b0,
  parameter RAM_MODE = "TDP",
  parameter integer READ_WIDTH_A = 36,
  parameter integer READ_WIDTH_B = 36,
  parameter SIM_DEVICE = "7SERIES",
  parameter [35:0] SRVAL_A = 36'h000000000,
  parameter [35:0] SRVAL_B = 36'h000000000,
  parameter WRITE_MODE_A = "WRITE_FIRST",
  parameter WRITE_MODE_B = "WRITE_FIRST",
  parameter integer WRITE_WIDTH_A = 36,
  parameter integer WRITE_WIDTH_B = 36,
  parameter real T_PD = 0.0
) (
  output wire        CASCADEOUTA,
  output wire        CASCADEOUTB,
  output wire        DBITERR,
  output wire [31:0] DOADO,
  output wire [31:0] DOBDO,
  output wire [3:0]  DOPADOP,
  output wire [3:0]  DOPBDOP,
  output wire [7:0]  ECCPARITY,
  output wire [8:0]  RDADDRECC,
  output wire        SBITERR,
  input  wire [15:0] ADDRARDADDR,
  input  wire [15:0] ADDRBWRADDR,
  input  wire        CASCADEINA,
  input  wire        CASCADEINB,
  input  wire        CLKARDCLK,
  input  wire        CLKBWRCLK,
  input  wire [31:0] DIADI,
  input  wire [31:0] DIBDI,
  input  wire [3:0]  DIPADIP,
  input  wire [3:0]  DIPBDIP,
  input  wire        ENARDEN,
  input  wire        ENBWREN,
  input  wire        INJECTDBITERR,
  input  wire        INJECTSBITERR,
  input  wire        REGCEAREGCE,
  input  wire        REGCEB,
  input  wire        RSTRAMARSTRAM,
  input  wire        RSTRAMB,
  input  wire        RSTREGARSTREG,
  input  wire        RSTREGB,
  input  wire [3:0]  WEA,
  input  wire [7:0]  WEBWE
);
  reg [8:0] mem [0:4095];
  integer __i;
  initial begin
    for (__i = 0; __i < 4096; __i = __i + 1) mem[__i] = 9'd0;
  end

  assign CASCADEOUTA = 1'b0;
  assign CASCADEOUTB = 1'b0;
  assign DBITERR     = 1'b0;
  assign SBITERR     = 1'b0;
  assign ECCPARITY   = 8'h00;
  assign RDADDRECC   = 9'h000;

  wire clka = IS_CLKARDCLK_INVERTED ? ~CLKARDCLK : CLKARDCLK;
  wire clkb = IS_CLKBWRCLK_INVERTED ? ~CLKBWRCLK : CLKBWRCLK;
  wire ena  = (ENARDEN === 1'bz) ? 1'b1 : ENARDEN;
  wire enb  = (ENBWREN === 1'bz) ? 1'b1 : ENBWREN;
  wire rsta = (RSTRAMARSTRAM === 1'bz) ? 1'b0 : RSTRAMARSTRAM;
  wire rstb = (RSTRAMB === 1'bz) ? 1'b0 : RSTRAMB;
  wire regcea = (REGCEAREGCE === 1'bz) ? 1'b1 : REGCEAREGCE;
  wire regceb = (REGCEB === 1'bz) ? 1'b1 : REGCEB;
  wire rstrega = (RSTREGARSTREG === 1'bz) ? 1'b0 : RSTREGARSTREG;
  wire rstregb = (RSTREGB === 1'bz) ? 1'b0 : RSTREGB;

  reg [31:0] doa_lat = INIT_A[31:0];
  reg [3:0]  dopa_lat = INIT_A[35:32];
  reg [31:0] dob_lat = INIT_B[31:0];
  reg [3:0]  dopb_lat = INIT_B[35:32];
  reg [31:0] doa_reg = INIT_A[31:0];
  reg [3:0]  dopa_reg = INIT_A[35:32];
  reg [31:0] dob_reg = INIT_B[31:0];
  reg [3:0]  dopb_reg = INIT_B[35:32];

  wire [11:0] byte_addr_a = (READ_WIDTH_A <= 9)  ? ADDRARDADDR[14:3] :
                            (READ_WIDTH_A <= 18) ? {ADDRARDADDR[14:4], 1'b0} :
                            (READ_WIDTH_A <= 36) ? {ADDRARDADDR[14:5], 2'b00} :
                                                   {ADDRARDADDR[14:6], 3'b000};
  wire [11:0] byte_addr_b = (WRITE_WIDTH_B <= 9)  ? ADDRBWRADDR[14:3] :
                            (WRITE_WIDTH_B <= 18) ? {ADDRBWRADDR[14:4], 1'b0} :
                            (WRITE_WIDTH_B <= 36) ? {ADDRBWRADDR[14:5], 2'b00} :
                                                    {ADDRBWRADDR[14:6], 3'b000};

  always @(posedge clka) begin
    if (ena) begin
      if (rsta) begin
        doa_lat  <= SRVAL_A[31:0];
        dopa_lat <= SRVAL_A[35:32];
      end else if (RAM_MODE == "SDP") begin
        {dopa_lat[0], doa_lat[7:0]}   <= mem[byte_addr_a];
        {dopa_lat[1], doa_lat[15:8]}  <= mem[byte_addr_a + 12'd1];
        {dopa_lat[2], doa_lat[23:16]} <= mem[byte_addr_a + 12'd2];
        {dopa_lat[3], doa_lat[31:24]} <= mem[byte_addr_a + 12'd3];
        {dopb_lat[0], dob_lat[7:0]}   <= mem[byte_addr_a + 12'd4];
        {dopb_lat[1], dob_lat[15:8]}  <= mem[byte_addr_a + 12'd5];
        {dopb_lat[2], dob_lat[23:16]} <= mem[byte_addr_a + 12'd6];
        {dopb_lat[3], dob_lat[31:24]} <= mem[byte_addr_a + 12'd7];
      end else begin
        if (WEA[0] === 1'b1) mem[byte_addr_a] <= {DIPADIP[0], DIADI[7:0]};
        if (WRITE_WIDTH_A > 9  && WEA[1] === 1'b1) mem[byte_addr_a + 12'd1] <= {DIPADIP[1], DIADI[15:8]};
        if (WRITE_WIDTH_A > 18 && WEA[2] === 1'b1) mem[byte_addr_a + 12'd2] <= {DIPADIP[2], DIADI[23:16]};
        if (WRITE_WIDTH_A > 18 && WEA[3] === 1'b1) mem[byte_addr_a + 12'd3] <= {DIPADIP[3], DIADI[31:24]};
        {dopa_lat[0], doa_lat[7:0]} <= (WRITE_MODE_A == "WRITE_FIRST" && WEA[0] === 1'b1) ? {DIPADIP[0], DIADI[7:0]} : mem[byte_addr_a];
        if (READ_WIDTH_A > 9)
          {dopa_lat[1], doa_lat[15:8]} <= (WRITE_MODE_A == "WRITE_FIRST" && WEA[1] === 1'b1) ? {DIPADIP[1], DIADI[15:8]} : mem[byte_addr_a + 12'd1];
        if (READ_WIDTH_A > 18) begin
          {dopa_lat[2], doa_lat[23:16]} <= (WRITE_MODE_A == "WRITE_FIRST" && WEA[2] === 1'b1) ? {DIPADIP[2], DIADI[23:16]} : mem[byte_addr_a + 12'd2];
          {dopa_lat[3], doa_lat[31:24]} <= (WRITE_MODE_A == "WRITE_FIRST" && WEA[3] === 1'b1) ? {DIPADIP[3], DIADI[31:24]} : mem[byte_addr_a + 12'd3];
        end
      end
    end
    if (rstrega) begin
      doa_reg  <= SRVAL_A[31:0];
      dopa_reg <= SRVAL_A[35:32];
    end else if (regcea) begin
      doa_reg  <= doa_lat;
      dopa_reg <= dopa_lat;
    end
  end

  always @(posedge clkb) begin
    if (enb) begin
      if (rstb && RAM_MODE != "SDP") begin
        dob_lat  <= SRVAL_B[31:0];
        dopb_lat <= SRVAL_B[35:32];
      end else if (RAM_MODE == "SDP") begin
        if (WEBWE[0] === 1'b1) mem[byte_addr_b]         <= {DIPADIP[0], DIADI[7:0]};
        if (WEBWE[1] === 1'b1) mem[byte_addr_b + 12'd1] <= {DIPADIP[1], DIADI[15:8]};
        if (WEBWE[2] === 1'b1) mem[byte_addr_b + 12'd2] <= {DIPADIP[2], DIADI[23:16]};
        if (WEBWE[3] === 1'b1) mem[byte_addr_b + 12'd3] <= {DIPADIP[3], DIADI[31:24]};
        if (WEBWE[4] === 1'b1) mem[byte_addr_b + 12'd4] <= {DIPBDIP[0], DIBDI[7:0]};
        if (WEBWE[5] === 1'b1) mem[byte_addr_b + 12'd5] <= {DIPBDIP[1], DIBDI[15:8]};
        if (WEBWE[6] === 1'b1) mem[byte_addr_b + 12'd6] <= {DIPBDIP[2], DIBDI[23:16]};
        if (WEBWE[7] === 1'b1) mem[byte_addr_b + 12'd7] <= {DIPBDIP[3], DIBDI[31:24]};
      end else begin
        if (WEBWE[0] === 1'b1) mem[byte_addr_b] <= {DIPBDIP[0], DIBDI[7:0]};
        if (WRITE_WIDTH_B > 9  && WEBWE[1] === 1'b1) mem[byte_addr_b + 12'd1] <= {DIPBDIP[1], DIBDI[15:8]};
        if (WRITE_WIDTH_B > 18 && WEBWE[2] === 1'b1) mem[byte_addr_b + 12'd2] <= {DIPBDIP[2], DIBDI[23:16]};
        if (WRITE_WIDTH_B > 18 && WEBWE[3] === 1'b1) mem[byte_addr_b + 12'd3] <= {DIPBDIP[3], DIBDI[31:24]};
        {dopb_lat[0], dob_lat[7:0]} <= (WRITE_MODE_B == "WRITE_FIRST" && WEBWE[0] === 1'b1) ? {DIPBDIP[0], DIBDI[7:0]} : mem[byte_addr_b];
        if (READ_WIDTH_B > 9)
          {dopb_lat[1], dob_lat[15:8]} <= (WRITE_MODE_B == "WRITE_FIRST" && WEBWE[1] === 1'b1) ? {DIPBDIP[1], DIBDI[15:8]} : mem[byte_addr_b + 12'd1];
        if (READ_WIDTH_B > 18) begin
          {dopb_lat[2], dob_lat[23:16]} <= (WRITE_MODE_B == "WRITE_FIRST" && WEBWE[2] === 1'b1) ? {DIPBDIP[2], DIBDI[23:16]} : mem[byte_addr_b + 12'd2];
          {dopb_lat[3], dob_lat[31:24]} <= (WRITE_MODE_B == "WRITE_FIRST" && WEBWE[3] === 1'b1) ? {DIPBDIP[3], DIBDI[31:24]} : mem[byte_addr_b + 12'd3];
        end
      end
    end
    if (rstregb) begin
      dob_reg  <= SRVAL_B[31:0];
      dopb_reg <= SRVAL_B[35:32];
    end else if (regceb) begin
      dob_reg  <= dob_lat;
      dopb_reg <= dopb_lat;
    end
  end

  wire [31:0] __doa  = (DOA_REG == 1) ? doa_reg  : doa_lat;
  wire [3:0]  __dopa = (DOA_REG == 1) ? dopa_reg : dopa_lat;
  wire [31:0] __dob  = (DOB_REG == 1) ? dob_reg  : dob_lat;
  wire [3:0]  __dopb = (DOB_REG == 1) ? dopb_reg : dopb_lat;

  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) DOADO   = __doa;
      assign #(T_PD) DOPADOP = __dopa;
      assign #(T_PD) DOBDO   = __dob;
      assign #(T_PD) DOPBDOP = __dopb;
    end else begin : gen_nodly
      assign DOADO   = __doa;
      assign DOPADOP = __dopa;
      assign DOBDO   = __dob;
      assign DOPBDOP = __dopb;
    end
  endgenerate
endmodule`,

  DSP48E1: `module DSP48E1 #(
  parameter integer ACASCREG = 1,
  parameter integer ADREG = 1,
  parameter integer ALUMODEREG = 1,
  parameter integer AREG = 1,
  parameter AUTORESET_PATDET = "NO_RESET",
  parameter A_INPUT = "DIRECT",
  parameter integer BCASCREG = 1,
  parameter integer BREG = 1,
  parameter B_INPUT = "DIRECT",
  parameter integer CARRYINREG = 1,
  parameter integer CARRYINSELREG = 1,
  parameter integer CREG = 1,
  parameter integer DREG = 1,
  parameter integer INMODEREG = 1,
  parameter [3:0] IS_ALUMODE_INVERTED = 4'b0000,
  parameter [0:0] IS_CARRYIN_INVERTED = 1'b0,
  parameter [0:0] IS_CLK_INVERTED = 1'b0,
  parameter [4:0] IS_INMODE_INVERTED = 5'b00000,
  parameter [6:0] IS_OPMODE_INVERTED = 7'b0000000,
  parameter [47:0] MASK = 48'h3FFFFFFFFFFF,
  parameter integer MREG = 1,
  parameter integer OPMODEREG = 1,
  parameter [47:0] PATTERN = 48'h000000000000,
  parameter integer PREG = 1,
  parameter SEL_MASK = "MASK",
  parameter SEL_PATTERN = "PATTERN",
  parameter USE_DPORT = "FALSE",
  parameter USE_MULT = "MULTIPLY",
  parameter USE_PATTERN_DETECT = "NO_PATDET",
  parameter USE_SIMD = "ONE48",
  parameter real T_PD = 0.0
) (
  output wire [29:0] ACOUT,
  output wire [17:0] BCOUT,
  output wire        CARRYCASCOUT,
  output wire [3:0]  CARRYOUT,
  output wire        MULTSIGNOUT,
  output wire        OVERFLOW,
  output wire [47:0] P,
  output wire        PATTERNBDETECT,
  output wire        PATTERNDETECT,
  output wire [47:0] PCOUT,
  output wire        UNDERFLOW,
  input  wire [29:0] A,
  input  wire [29:0] ACIN,
  input  wire [3:0]  ALUMODE,
  input  wire [17:0] B,
  input  wire [17:0] BCIN,
  input  wire [47:0] C,
  input  wire        CARRYCASCIN,
  input  wire        CARRYIN,
  input  wire [2:0]  CARRYINSEL,
  input  wire        CEA1,
  input  wire        CEA2,
  input  wire        CEAD,
  input  wire        CEALUMODE,
  input  wire        CEB1,
  input  wire        CEB2,
  input  wire        CEC,
  input  wire        CECARRYIN,
  input  wire        CECTRL,
  input  wire        CED,
  input  wire        CEINMODE,
  input  wire        CEM,
  input  wire        CEP,
  input  wire        CLK,
  input  wire [24:0] D,
  input  wire [4:0]  INMODE,
  input  wire        MULTSIGNIN,
  input  wire [6:0]  OPMODE,
  input  wire [47:0] PCIN,
  input  wire        RSTA,
  input  wire        RSTALLCARRYIN,
  input  wire        RSTALUMODE,
  input  wire        RSTB,
  input  wire        RSTC,
  input  wire        RSTCTRL,
  input  wire        RSTD,
  input  wire        RSTINMODE,
  input  wire        RSTM,
  input  wire        RSTP
);
  wire clk_i  = IS_CLK_INVERTED ? ~CLK : CLK;
  wire [29:0] a_in = (A_INPUT == "CASCADE") ? ACIN : A;
  wire [17:0] b_in = (B_INPUT == "CASCADE") ? BCIN : B;
  wire [47:0] c_in = (C === 48'bz) ? 48'd0 : C;
  wire [24:0] d_in = (D === 25'bz) ? 25'd0 : D;
  wire [47:0] pcin_in = (PCIN === 48'bz) ? 48'd0 : PCIN;
  wire [6:0]  opm_in = (OPMODE === 7'bz) ? 7'b0110101 : (OPMODE ^ IS_OPMODE_INVERTED);
  wire [3:0]  alu_in = (ALUMODE === 4'bz) ? 4'b0000 : (ALUMODE ^ IS_ALUMODE_INVERTED);
  wire [4:0]  inm_in = (INMODE === 5'bz) ? 5'b00000 : (INMODE ^ IS_INMODE_INVERTED);
  wire cin_in = (CARRYIN === 1'bz) ? 1'b0 : (CARRYIN ^ IS_CARRYIN_INVERTED);

  wire cea1_i = (CEA1 === 1'bz) ? 1'b1 : CEA1;
  wire cea2_i = (CEA2 === 1'bz) ? 1'b1 : CEA2;
  wire ceb1_i = (CEB1 === 1'bz) ? 1'b1 : CEB1;
  wire ceb2_i = (CEB2 === 1'bz) ? 1'b1 : CEB2;
  wire cec_i  = (CEC  === 1'bz) ? 1'b1 : CEC;
  wire ced_i  = (CED  === 1'bz) ? 1'b1 : CED;
  wire cem_i  = (CEM  === 1'bz) ? 1'b1 : CEM;
  wire cep_i  = (CEP  === 1'bz) ? 1'b1 : CEP;
  wire cectrl_i = (CECTRL === 1'bz) ? 1'b1 : CECTRL;
  wire cealu_i  = (CEALUMODE === 1'bz) ? 1'b1 : CEALUMODE;
  wire cecin_i  = (CECARRYIN === 1'bz) ? 1'b1 : CECARRYIN;

  wire rsta_i = (RSTA === 1'bz) ? 1'b0 : RSTA;
  wire rstb_i = (RSTB === 1'bz) ? 1'b0 : RSTB;
  wire rstc_i = (RSTC === 1'bz) ? 1'b0 : RSTC;
  wire rstd_i = (RSTD === 1'bz) ? 1'b0 : RSTD;
  wire rstm_i = (RSTM === 1'bz) ? 1'b0 : RSTM;
  wire rstp_i = (RSTP === 1'bz) ? 1'b0 : RSTP;
  wire rstctrl_i = (RSTCTRL === 1'bz) ? 1'b0 : RSTCTRL;
  wire rstalu_i  = (RSTALUMODE === 1'bz) ? 1'b0 : RSTALUMODE;
  wire rstcin_i  = (RSTALLCARRYIN === 1'bz) ? 1'b0 : RSTALLCARRYIN;

  reg [29:0] a1_r = 30'd0, a2_r = 30'd0;
  reg [17:0] b1_r = 18'd0, b2_r = 18'd0;
  reg [47:0] c_r  = 48'd0;
  reg [24:0] d_r  = 25'd0;
  reg [6:0]  opm_r = 7'b0110101;
  reg [3:0]  alu_r = 4'b0000;
  reg        cin_r = 1'b0;

  always @(posedge clk_i) begin
    if (rsta_i) begin a1_r <= 30'd0; a2_r <= 30'd0; end
    else begin
      if (cea1_i) a1_r <= a_in;
      if (cea2_i) a2_r <= (AREG == 2) ? a1_r : a_in;
    end
    if (rstb_i) begin b1_r <= 18'd0; b2_r <= 18'd0; end
    else begin
      if (ceb1_i) b1_r <= b_in;
      if (ceb2_i) b2_r <= (BREG == 2) ? b1_r : b_in;
    end
    if (rstc_i) c_r <= 48'd0; else if (cec_i) c_r <= c_in;
    if (rstd_i) d_r <= 25'd0; else if (ced_i) d_r <= d_in;
    if (rstctrl_i) opm_r <= 7'd0; else if (cectrl_i) opm_r <= opm_in;
    if (rstalu_i)  alu_r <= 4'd0; else if (cealu_i)  alu_r <= alu_in;
    if (rstcin_i)  cin_r <= 1'b0; else if (cecin_i)  cin_r <= cin_in;
  end

  wire [29:0] a_mux = (AREG == 0) ? a_in : a2_r;
  wire [17:0] b_mux = (BREG == 0) ? b_in : b2_r;
  wire [47:0] c_mux = (CREG == 0) ? c_in : c_r;
  wire [24:0] d_mux = (DREG == 0) ? d_in : d_r;
  wire [6:0]  opm   = (OPMODEREG == 0) ? opm_in : opm_r;
  wire [3:0]  alu   = (ALUMODEREG == 0) ? alu_in : alu_r;
  wire        cin   = (CARRYINREG == 0) ? cin_in : cin_r;

  wire signed [24:0] a_pre = (USE_DPORT == "TRUE" && inm_in[2]) ?
                             (inm_in[3] ? ($signed(d_mux) - $signed(a_mux[24:0])) : ($signed(d_mux) + $signed(a_mux[24:0]))) :
                             $signed(a_mux[24:0]);
  wire signed [47:0] mult_comb = (USE_MULT == "NONE") ? 48'sd0 : ($signed(a_pre) * $signed(b_mux));

  reg signed [47:0] m_r = 48'sd0;
  always @(posedge clk_i) begin
    if (rstm_i) m_r <= 48'sd0;
    else if (cem_i) m_r <= mult_comb;
  end
  wire signed [47:0] m_mux = (MREG == 0) ? mult_comb : m_r;

  reg [47:0] p_r = 48'd0;
  wire [47:0] x_mux = (opm[1:0] == 2'b01) ? m_mux :
                      (opm[1:0] == 2'b10) ? p_r :
                      (opm[1:0] == 2'b11) ? {a_mux[29:0], b_mux[17:0]} : 48'd0;
  wire [47:0] y_mux = (opm[3:2] == 2'b01) ? 48'd0 :
                      (opm[3:2] == 2'b10) ? 48'hFFFFFFFFFFFF :
                      (opm[3:2] == 2'b11) ? c_mux : 48'd0;
  wire [47:0] z_mux = (opm[6:4] == 3'b001) ? pcin_in :
                      (opm[6:4] == 3'b010) ? p_r :
                      (opm[6:4] == 3'b011) ? c_mux :
                      (opm[6:4] == 3'b100) ? p_r :
                      (opm[6:4] == 3'b101) ? ($signed(pcin_in) >>> 17) :
                      (opm[6:4] == 3'b110) ? ($signed(p_r) >>> 17) : 48'd0;

  wire [48:0] alu_res = (alu == 4'b0000) ? ({1'b0, z_mux} + {1'b0, x_mux} + {1'b0, y_mux} + {48'd0, cin}) :
                        (alu == 4'b0011) ? ({1'b0, z_mux} - ({1'b0, x_mux} + {1'b0, y_mux} + {48'd0, cin})) :
                        (alu == 4'b0001) ? ({1'b0, ~z_mux} + {1'b0, x_mux} + {1'b0, y_mux} + {48'd0, cin}) :
                        (alu == 4'b0100) ? {1'b0, x_mux ^ z_mux} :
                        (alu == 4'b1100) ? {1'b0, x_mux & z_mux} :
                                           ({1'b0, z_mux} + {1'b0, x_mux} + {1'b0, y_mux} + {48'd0, cin});

  always @(posedge clk_i) begin
    if (rstp_i) p_r <= 48'd0;
    else if (cep_i) p_r <= alu_res[47:0];
  end

  wire [47:0] __p = (PREG == 0) ? alu_res[47:0] : p_r;
  assign ACOUT          = a_mux;
  assign BCOUT          = b_mux;
  assign CARRYCASCOUT   = alu_res[48];
  assign CARRYOUT       = {alu_res[48], 3'b000};
  assign MULTSIGNOUT    = m_mux[47];
  assign OVERFLOW       = 1'b0;
  assign UNDERFLOW      = 1'b0;
  assign PATTERNDETECT  = ((__p & ~MASK) == (PATTERN & ~MASK));
  assign PATTERNBDETECT = ((__p & ~MASK) == (~PATTERN & ~MASK));
  assign PCOUT          = __p;

  generate
    if (T_PD > 0.0) begin : gen_dly
      assign #(T_PD) P = __p;
    end else begin : gen_nodly
      assign P = __p;
    end
  endgenerate
endmodule`,

  XADC: `module XADC #(
  parameter [15:0] INIT_40 = 16'h0000,
  parameter [15:0] INIT_41 = 16'h0000,
  parameter [15:0] INIT_42 = 16'h0800,
  parameter SIM_DEVICE = "7SERIES"
) (
  output wire [7:0]  ALM,
  output reg         BUSY = 1'b0,
  output reg  [4:0]  CHANNEL = 5'd0,
  output reg  [15:0] DO = 16'h0000,
  output reg         DRDY = 1'b0,
  output reg         EOC = 1'b0,
  output reg         EOS = 1'b0,
  output wire        JTAGBUSY,
  output wire        JTAGLOCKED,
  output wire        JTAGMODIFIED,
  output wire [4:0]  MUXADDR,
  output wire        OT,
  input  wire        CONVST,
  input  wire        CONVSTCLK,
  input  wire [6:0]  DADDR,
  input  wire        DCLK,
  input  wire        DEN,
  input  wire [15:0] DI,
  input  wire        DWE,
  input  wire        RESET,
  input  wire [15:0] VAUXN,
  input  wire [15:0] VAUXP,
  input  wire        VN,
  input  wire        VP
);
  assign ALM          = 8'h00;
  assign JTAGBUSY     = 1'b0;
  assign JTAGLOCKED   = 1'b0;
  assign JTAGMODIFIED = 1'b0;
  assign MUXADDR      = CHANNEL;
  assign OT           = 1'b0;

  reg [4:0] conv_cnt = 5'd0;
  always @(posedge DCLK) begin
    if (RESET === 1'b1) begin
      DRDY     <= 1'b0;
      DO       <= 16'h0000;
      EOC      <= 1'b0;
      EOS      <= 1'b0;
      BUSY     <= 1'b0;
      CHANNEL  <= 5'd0;
      conv_cnt <= 5'd0;
    end else begin
      conv_cnt <= conv_cnt + 5'd1;
      EOC      <= (conv_cnt == 5'd15);
      EOS      <= (conv_cnt == 5'd31);
      BUSY     <= (conv_cnt < 5'd12);
      if (conv_cnt == 5'd15) CHANNEL <= CHANNEL + 5'd1;

      DRDY <= (DEN === 1'b1);
      if (DEN === 1'b1 && DWE !== 1'b1) begin
        case (DADDR)
          7'h00:   DO <= 16'h9740; // ~35 C die temperature
          7'h01:   DO <= 16'h5550; // ~1.00 V VCCINT
          7'h02:   DO <= 16'h9990; // ~1.80 V VCCAUX
          7'h03:   DO <= 16'h8000; // VP/VN mid-scale
          default: DO <= {3'b010, DADDR, 6'h00};
        endcase
      end
    end
  end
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

      const instRe = /(?:^|[;\n])\s*([A-Za-z_][A-Za-z0-9_$]*)\s+(?:#\s*\([\s\S]*?\)\s*)?(\\\S+|[A-Za-z_][A-Za-z0-9_$]*)\s*\(/g;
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
    const isMentioned = !isInstantiated && new RegExp(`\\b${primName}\\b\\s*(?:#\\s*\\(|[A-Za-z_\\\\])`).test(combinedClean);
    if (isInstantiated || isMentioned) {
      chunks.push(stubCode);
    }
  }

  if (chunks.length === 0) return '';
  return `${includeTimescale ? '`timescale 1ns / 1ps\n\n' : ''}${chunks.join('\n\n')}\n`;
}

/**
 * Normalize simulation mode into one of the four canonical Vivado simulation modes:
 *   'behavioral' | 'post-synth-func' | 'post-impl-func' | 'post-impl-timing'
 */
export function normalizeSimMode(rawMode = 'behavioral') {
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

function sanitizeForcePath(rawPath) {
  const cleaned = stripBom(String(rawPath || '')).trim().replace(/^\/+/, '').replace(/\//g, '.');
  if (!cleaned) return '';
  // Allow hierarchical Verilog path: seg(.seg)*([idx] | [msb:lsb])?
  const match = cleaned.match(/^([A-Za-z_][A-Za-z0-9_$]*(?:\.[A-Za-z_][A-Za-z0-9_$]*)*)(\[\s*\d+(?:\s*:\s*\d+)?\s*\])?$/);
  if (!match) return '';
  return match[2] ? `${match[1]}${match[2].replace(/\s+/g, '')}` : match[1];
}

function formatForceConstantValue(rawVal) {
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    return String(Math.trunc(rawVal));
  }
  const s = stripBom(String(rawVal ?? '0')).trim();
  if (!s) return "1'b0";
  if (/^0[xX][0-9a-fA-F_]+$/.test(s)) {
    return `'h${s.slice(2)}`;
  }
  if (/^0[bB][01xXzZ_]+$/.test(s)) {
    return `'b${s.slice(2)}`;
  }
  // Standard Verilog sized/unsized literal or decimal integer
  if (/^(?:\d+)?'[sS]?[bBoOdDhH][0-9a-fA-FxXzZ?_]+$/.test(s) || /^-?\d+$/.test(s)) {
    return s;
  }
  return '';
}

function formatVerilogDelay(ns) {
  const num = Number(ns);
  if (!Number.isFinite(num) || num <= 0) return '0';
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(6)));
}

/**
 * Generate `/__webverilog_force_ctrl.v` implementing interactive xsim-style
 * `Force Constant` and `Force Clock` stimuli via IEEE-1364 `force` statements.
 */
function buildForceControllerModule(forcedSignals = [], includeTimescale = true) {
  if (!Array.isArray(forcedSignals) || forcedSignals.length === 0) {
    return { code: '', count: 0, warnings: [] };
  }

  const decls = [];
  const blocks = [];
  const warnings = [];
  let appliedCount = 0;

  forcedSignals.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const targetPath = sanitizeForcePath(entry.path || entry.signal || entry.name);
    if (!targetPath) {
      warnings.push({
        severity: 'WARNING',
        code: 'XSIM 43-3401',
        message: `Ignored invalid forced signal path '${String(entry.path || entry.signal || '')}'.`
      });
      return;
    }

    const kind = String(entry.kind || entry.type || 'constant').trim().toLowerCase();
    const startNs = Math.max(0, Number(entry.startNs ?? entry.delayNs ?? 0) || 0);
    const cancelNs = Number(entry.cancelNs ?? entry.releaseNs ?? 0) || 0;

    if (kind === 'clock' || kind === 'clk') {
      const periodNs = Math.max(0.002, Number(entry.periodNs ?? entry.period ?? 10) || 10);
      const rawDuty = Number(entry.dutyCycle ?? entry.duty ?? 0.5);
      const duty = Number.isFinite(rawDuty) ? Math.max(0.05, Math.min(0.95, rawDuty)) : 0.5;
      const initBit = (entry.initialValue === 1 || entry.initialValue === '1' || entry.leadingEdge === 0) ? 1 : 0;
      const clkVar = `__fclk_${idx}`;

      decls.push(`  reg ${clkVar} = 1'b${initBit};`);
      if (Math.abs(duty - 0.5) < 1e-6) {
        const half = formatVerilogDelay(periodNs / 2);
        blocks.push(`  always #(${half}) ${clkVar} = ~${clkVar};`);
      } else {
        const firstHalf = formatVerilogDelay(periodNs * (initBit ? duty : (1 - duty)));
        const secondHalf = formatVerilogDelay(periodNs * (initBit ? (1 - duty) : duty));
        blocks.push(
          `  always begin\n` +
          `    #(${firstHalf}) ${clkVar} = 1'b${1 - initBit};\n` +
          `    #(${secondHalf}) ${clkVar} = 1'b${initBit};\n` +
          `  end`
        );
      }

      const initLines = [
        `    #${formatVerilogDelay(startNs)};`,
        `    force ${targetPath} = ${clkVar};`
      ];
      if (cancelNs > startNs) {
        initLines.push(`    #${formatVerilogDelay(cancelNs - startNs)};`);
        initLines.push(`    release ${targetPath};`);
      }
      blocks.push(`  initial begin\n${initLines.join('\n')}\n  end`);
      appliedCount++;
    } else {
      const valLiteral = formatForceConstantValue(entry.value ?? entry.constantValue ?? '0');
      if (!valLiteral) {
        warnings.push({
          severity: 'WARNING',
          code: 'XSIM 43-3402',
          message: `Ignored invalid forced constant value '${String(entry.value ?? '')}' for '${targetPath}'.`
        });
        return;
      }
      const initLines = [
        `    #${formatVerilogDelay(startNs)};`,
        `    force ${targetPath} = ${valLiteral};`
      ];
      if (cancelNs > startNs) {
        initLines.push(`    #${formatVerilogDelay(cancelNs - startNs)};`);
        initLines.push(`    release ${targetPath};`);
      }
      blocks.push(`  initial begin\n${initLines.join('\n')}\n  end`);
      appliedCount++;
    }
  });

  if (appliedCount === 0) {
    return { code: '', count: 0, warnings };
  }

  const code = [
    ...(includeTimescale ? ['`timescale 1ns / 1ps'] : []),
    'module __webverilog_force_ctrl;',
    ...decls,
    ...blocks,
    'endmodule',
    ''
  ].join('\n');

  return { code, count: appliedCount, warnings };
}

/**
 * Safely neutralize `$finish` / `$stop` calls outside comments and strings when
 * `overrideFinishTime` is explicitly requested for interactive `Run For <N> ns`.
 */
function suppressUserFinishCalls(code = '') {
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
        if (c === '\\' && i < n) out += code[i++];
        else if (c === '"') break;
      }
    } else if (ch === '/' && next === '/') {
      out += '//';
      i += 2;
      while (i < n && code[i] !== '\n') out += code[i++];
    } else if (ch === '/' && next === '*') {
      out += '/*';
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) out += code[i++];
      if (i < n) {
        out += '*/';
        i += 2;
      }
    } else if (ch === '$') {
      const slice = code.slice(i);
      const m = slice.match(/^\$(?:finish|stop)\b(?:\s*\([^)]*\))?\s*;/);
      if (m) {
        out += 'begin /* overridden by runTimeNs */ end';
        i += m[0].length;
        continue;
      }
      out += ch;
      i++;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

/**
 * Remove duplicate module definitions (by name) from a testbench file when a
 * structural netlist replaces the DUT module in post-synth / post-impl simulation.
 */
function stripDuplicateModulesFromSource(code = '', moduleNamesToStrip = new Set()) {
  if (!moduleNamesToStrip || moduleNamesToStrip.size === 0) return code;
  const modRe = /\bmodule\s+(?:automatic\s+|static\s+)?([A-Za-z_][A-Za-z0-9_$]*)\b[\s\S]*?\bendmodule\b/g;
  return code.replace(modRe, (fullMatch, modName) => {
    if (moduleNamesToStrip.has(modName)) {
      return `/* replaced by structural netlist: module ${modName} */`;
    }
    return fullMatch;
  });
}

function extractWorkerSimOpts(files) {
  if (!Array.isArray(files)) {
    return { cleanFiles: files, embeddedOpts: null };
  }
  let embeddedOpts = null;
  const cleanFiles = [];
  for (const item of files) {
    if (item && typeof item === 'object' && item.__webverilogSimOpts === true) {
      embeddedOpts = item;
    } else {
      cleanFiles.push(item);
    }
  }
  return { cleanFiles, embeddedOpts };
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
  simMode = 'behavioral',
  netlistVerilog = '',
  runTimeNs = 0,
  overrideFinishTime = false,
  forcedSignals = [],
  onProgress = null
} = {}) {
  const startTime = nowMs();
  const elapsedMs = () => Math.round(nowMs() - startTime);

  // Unpack optional carrier passed transparently through iverilog-worker.js
  const { cleanFiles, embeddedOpts } = extractWorkerSimOpts(files);
  const resolvedSimMode = normalizeSimMode(
    simMode && simMode !== 'behavioral' ? simMode : (embeddedOpts?.simMode || simMode || 'behavioral')
  );
  const resolvedNetlist = String(netlistVerilog || embeddedOpts?.netlistVerilog || '');
  const resolvedRunTimeNs = Number(runTimeNs || embeddedOpts?.runTimeNs || 0) || 0;
  const resolvedOverrideFinish = Boolean(overrideFinishTime || embeddedOpts?.overrideFinishTime);
  const resolvedForcedSignals = Array.isArray(forcedSignals) && forcedSignals.length > 0
    ? forcedSignals
    : (Array.isArray(embeddedOpts?.forcedSignals) ? embeddedOpts.forcedSignals : []);

  const clampedMaxTimeNs = Math.max(100, Math.min(Number(maxTimeNs) || 200000, 100_000_000));
  const explicitRunTimeNs = resolvedRunTimeNs > 0
    ? Math.max(1, Math.min(resolvedRunTimeNs, 100_000_000))
    : 0;
  const effectiveWatchdogNs = explicitRunTimeNs > 0 ? explicitRunTimeNs : clampedMaxTimeNs;

  const normalized = normalizeInputFiles(cleanFiles);
  let hdlCompileFiles = normalized.filter((f) => f.kind === 'verilog' || f.kind === 'sim');
  const headerFiles = normalized.filter((f) => f.kind === 'header');
  const dataFiles = normalized.filter((f) => f.kind === 'data' || f.kind === 'header');

  // Multi-Mode Structural Netlist Substitution ('post-synth-func' | 'post-impl-func' | 'post-impl-timing')
  if (resolvedSimMode !== 'behavioral') {
    const cleanNetlist = sanitizeVerilogSource(resolvedNetlist).trim();
    if (!cleanNetlist) {
      return {
        ok: false,
        engine: 'iverilog-wasm',
        simMode: resolvedSimMode,
        simTop: stripBom(String(simTop || '')).trim(),
        vcdText: '',
        waveform: null,
        consoleOutput: [],
        messages: [{
          severity: 'ERROR',
          code: 'XSIM 43-3010',
          message: `Simulation mode '${resolvedSimMode}' requires a structural netlist (options.netlistVerilog). Run Synthesis or Implementation first.`
        }],
        durationMs: elapsedMs(),
        commandLine: '',
        wasmLoadFailed: false
      };
    }

    const netlistContent = (resolvedSimMode === 'post-impl-timing' && !/`timescale\b/.test(cleanNetlist))
      ? `\`timescale 1ns / 1ps\n\n${cleanNetlist}\n`
      : `${cleanNetlist}\n`;
    const netlistFilename = `__webverilog_${resolvedSimMode.replace(/[^a-z0-9]/g, '_')}_netlist.v`;
    const netlistFile = {
      path: netlistFilename,
      fsPath: `/${netlistFilename}`,
      dir: '',
      base: netlistFilename,
      ext: '.v',
      kind: 'verilog',
      content: netlistContent
    };

    const netlistScan = scanVerilogModules([netlistFile]);
    const netlistModNames = new Set((netlistScan.modules || []).map((m) => m.name));

    let keptSimFiles = hdlCompileFiles.filter((f) => f.kind === 'sim');
    if (keptSimFiles.length === 0) {
      // Fallback: keep file defining explicit simTop or a zero-port testbench module
      const origScan = scanVerilogModules(hdlCompileFiles);
      const cleanReqTop = stripBom(String(simTop || '')).trim();
      const targetMod = cleanReqTop
        ? origScan.modules.find((m) => m.name === cleanReqTop)
        : origScan.modules.find((m) => !m.hasPorts || /(^tb_|_tb$|testbench)/i.test(m.name));
      if (targetMod) {
        keptSimFiles = hdlCompileFiles.filter((f) => f.path === targetMod.file);
      }
    }

    // Strip any duplicate behavioral DUT definitions if a testbench file also contained the DUT
    const sanitizedSimFiles = keptSimFiles.map((f) => ({
      ...f,
      content: stripDuplicateModulesFromSource(f.content, netlistModNames)
    }));

    // Place netlist first so its timescale (if timing-annotated) applies consistently
    hdlCompileFiles = [netlistFile, ...sanitizedSimFiles];
  }

  // If explicit runTimeNs + overrideFinishTime requested, suppress user testbench $finish calls
  if (explicitRunTimeNs > 0 && resolvedOverrideFinish) {
    hdlCompileFiles = hdlCompileFiles.map((f) => (
      f.kind === 'sim' || f.kind === 'verilog'
        ? { ...f, content: suppressUserFinishCalls(f.content) }
        : f
    ));
  }

  if (hdlCompileFiles.length === 0) {
    return {
      ok: false,
      engine: 'iverilog-wasm',
      simMode: resolvedSimMode,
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
      simMode: resolvedSimMode,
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
  const needWatchdog = !hasTermination || (explicitRunTimeNs > 0 && resolvedOverrideFinish);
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
      stmts.push(`    #${formatVerilogDelay(effectiveWatchdogNs)};`);
      if (explicitRunTimeNs > 0) {
        stmts.push(`    $display("[WEBverilog] Interactive runTimeNs (${effectiveWatchdogNs} ns) completed.");`);
      } else {
        stmts.push(`    $display("[WEBverilog] Watchdog maxTimeNs (${effectiveWatchdogNs} ns) reached — finishing simulation.");`);
      }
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

  const forceCtrl = buildForceControllerModule(resolvedForcedSignals, hasUserTimescale);
  const xilinxStubsCode = buildNeededXilinxStubs(scan, allHdlForScan, hasUserTimescale);

  const roots = [];
  if (resolvedSimTop && isValidVerilogIdentifier(resolvedSimTop)) {
    roots.push(resolvedSimTop);
  }
  if (needHelperModule) {
    roots.push('__webverilog_auto_vcd');
  }
  if (forceCtrl.code) {
    roots.push('__webverilog_force_ctrl');
  }

  const verilogArgPaths = hdlCompileFiles.map((f) => f.fsPath);
  if (xilinxStubsCode) verilogArgPaths.push('/__xilinx_sim_stubs.v');
  if (helperCode) verilogArgPaths.push('/__webverilog_auto_vcd.v');
  if (forceCtrl.code) verilogArgPaths.push('/__webverilog_force_ctrl.v');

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
    simMode: resolvedSimMode,
    message: `Preprocessing ${hdlCompileFiles.length} Verilog source file(s) [${resolvedSimMode}] with ivlpp.wasm...`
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
      simMode: resolvedSimMode,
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
  if (forceCtrl.code) writeMemfsText(ivlppMod.FS, '/__webverilog_force_ctrl.v', forceCtrl.code);
  writeMemfsText(ivlppMod.FS, '/ivlpp.flags', ivlppFlagsFileContent);

  const ppCode = safeCallMain(ivlppMod, ['-L', '-F/ivlpp.flags', ...verilogArgPaths]);
  const ppErrText = ppErr.join('\n').trim();
  if (ppCode !== 0) {
    const messages = [...forceCtrl.warnings, ...parseIverilogDiagnostics(ppErrText)];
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
      simMode: resolvedSimMode,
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
    simMode: resolvedSimMode,
    message: `Compiling & elaborating '${resolvedSimTop || 'design'}' [${resolvedSimMode}] with ivl.wasm (IEEE-1364 / SV-2012)...`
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
      simMode: resolvedSimMode,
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
  const compileMessages = [...forceCtrl.warnings, ...parseIverilogDiagnostics(combinedCompileErr)];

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
      simMode: resolvedSimMode,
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
    simMode: resolvedSimMode,
    message: `Simulating '${resolvedSimTop || 'design'}' [${resolvedSimMode}] with vvp.wasm...`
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
      simMode: resolvedSimMode,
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
    simMode: resolvedSimMode,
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

function runInBrowserWorker({
  files,
  simTop,
  maxTimeNs,
  simMode = 'behavioral',
  netlistVerilog = '',
  runTimeNs = 0,
  overrideFinishTime = false,
  forcedSignals = [],
  timeoutMs,
  onProgress
}) {
  const resolvedSimMode = normalizeSimMode(simMode);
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
        simMode: resolvedSimMode,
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
          simMode: resolvedSimMode,
          message: msg.message || ''
        });
        return;
      }

      if (msg.type === 'result') {
        if (settled) return;
        settled = true;
        cleanup();
        const res = msg.result && typeof msg.result === 'object'
          ? { ...msg.result, simMode: msg.result.simMode || resolvedSimMode }
          : msg.result;
        resolve(res);
      } else if (msg.type === 'error') {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          ok: false,
          engine: 'iverilog-wasm',
          simMode: resolvedSimMode,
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
          simMode: resolvedSimMode,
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

    // Embed extended simulation options in files array so iverilog-worker.js forwards them transparently
    const hasExtendedOpts =
      resolvedSimMode !== 'behavioral' ||
      Boolean(netlistVerilog) ||
      Number(runTimeNs) > 0 ||
      Boolean(overrideFinishTime) ||
      (Array.isArray(forcedSignals) && forcedSignals.length > 0);

    let workerFiles = files;
    if (hasExtendedOpts) {
      const baseList = Array.isArray(files)
        ? files.slice()
        : (files && typeof files === 'object'
          ? Object.entries(files).map(([path, v]) => (typeof v === 'string' ? { path, content: v } : { path, ...v }))
          : []);
      baseList.push({
        __webverilogSimOpts: true,
        simMode: resolvedSimMode,
        netlistVerilog: String(netlistVerilog || ''),
        runTimeNs: Number(runTimeNs) || 0,
        overrideFinishTime: Boolean(overrideFinishTime),
        forcedSignals: Array.isArray(forcedSignals) ? forcedSignals : []
      });
      workerFiles = baseList;
    }

    worker.postMessage({
      type: 'run',
      files: workerFiles,
      simTop,
      maxTimeNs,
      simMode: resolvedSimMode,
      netlistVerilog,
      runTimeNs,
      overrideFinishTime,
      forcedSignals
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
 * Run a Verilog/SystemVerilog simulation using Icarus Verilog compiled to WebAssembly.
 * Supports multi-mode simulation (`behavioral`, `post-synth-func`, `post-impl-func`, `post-impl-timing`),
 * interactive `runTimeNs` execution, and IEEE-1364 `forcedSignals` (`Force Constant` / `Force Clock`).
 *
 * Returns:
 *   `{ ok, engine: 'iverilog-wasm', simMode, simTop, vcdText, waveform, consoleOutput, messages, durationMs, commandLine }`
 */
export async function runIcarusWasmSimulation({
  files = [],
  simTop = '',
  maxTimeNs = 200000,
  simMode = 'behavioral',
  netlistVerilog = '',
  runTimeNs = 0,
  overrideFinishTime = false,
  forcedSignals = [],
  timeoutMs = 15000,
  useWorker = true,
  onProgress = null,
  parseVcd: parseVcdFn = null
} = {}) {
  const resolvedSimMode = normalizeSimMode(simMode);
  const isBrowserMain = typeof window !== 'undefined' && typeof Worker !== 'undefined';
  const simArgs = {
    files,
    simTop,
    maxTimeNs,
    simMode: resolvedSimMode,
    netlistVerilog,
    runTimeNs,
    overrideFinishTime,
    forcedSignals,
    onProgress
  };
  let result = null;

  if (isBrowserMain && useWorker !== false) {
    try {
      result = await runInBrowserWorker({ ...simArgs, timeoutMs });
    } catch (err) {
      if (err?.workerInitFailed) {
        // Gracefully fall back to in-thread WASM execution in restricted environments
        result = await runIcarusWasmDirect(simArgs);
      } else {
        throw err;
      }
    }
  } else {
    result = await runIcarusWasmDirect(simArgs);
  }

  if (result && typeof result === 'object' && !result.simMode) {
    result.simMode = resolvedSimMode;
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
