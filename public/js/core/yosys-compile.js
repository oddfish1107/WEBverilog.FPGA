/**
 * WEBverilog.FPGA — Universal Yosys Artix-7 (XC7) Synthesis, Linter & STA Engine
 * Target FPGA: Digilent Basys 3 — AMD Artix-7 xc7a35tcpg236-1
 *
 * Works identically in Browser (ESM + @yowasp/yosys WASM or backend /api/*) and Node.js.
 * Zero DOM dependency.
 */

import {
  BASYS3_PART,
  parseXdc,
  runVivadoDrc,
  expandTopPortBits
} from './basys3-db.js';

// ============================================================================
// 1. VERIFIED IN-PROCESS XC7 GATE-TO-LUT TECHMAP & XILINX IP STUBS
// ============================================================================

/**
 * Verified Yosys techmap mapping standard simplemap gates ($_NOT_ .. $_NMUX_)
 * directly to generic $lut cells so `@yowasp/yosys` runs 100% in-process in WASM
 * without invoking an external `yosys-abc` / `abc9` subprocess.
 */
export const GATE2LUT_TECHMAP_V = `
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

(* techmap_celltype = "$_NMUX_" *)
module _90_lut_nmux (A, B, S, Y);
  input A, B, S;
  output Y;
  \\$lut #(.WIDTH(3), .LUT(8'b00110101)) _TECHMAP_REPLACE_ (.A({S, B, A}), .Y(Y));
endmodule
`.trim() + '\n';

/**
 * Synthesizable behavioral Verilog modules for common Xilinx 7-Series IPs & primitives
 * when instantiated by user RTL without a matching user-supplied definition.
 */
export const XILINX_IP_STUBS_V = `
module clk_wiz_0 (
  input  wire clk_in1,
  input  wire reset,
  output wire clk_out1,
  output wire locked
);
  assign clk_out1 = clk_in1;
  assign locked   = ~reset;
endmodule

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
endmodule

(* blackbox *)
module MMCME2_BASE #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter real CLKFBOUT_MULT_F = 5.0,
  parameter real CLKFBOUT_PHASE = 0.0,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter real CLKOUT0_DIVIDE_F = 1.0,
  parameter integer CLKOUT1_DIVIDE = 1,
  parameter integer CLKOUT2_DIVIDE = 1,
  parameter integer CLKOUT3_DIVIDE = 1,
  parameter integer CLKOUT4_DIVIDE = 1,
  parameter integer CLKOUT5_DIVIDE = 1,
  parameter integer CLKOUT6_DIVIDE = 1,
  parameter real CLKOUT0_DUTY_CYCLE = 0.5,
  parameter real CLKOUT1_DUTY_CYCLE = 0.5,
  parameter real CLKOUT2_DUTY_CYCLE = 0.5,
  parameter real CLKOUT3_DUTY_CYCLE = 0.5,
  parameter real CLKOUT4_DUTY_CYCLE = 0.5,
  parameter real CLKOUT5_DUTY_CYCLE = 0.5,
  parameter real CLKOUT6_DUTY_CYCLE = 0.5,
  parameter real CLKOUT0_PHASE = 0.0,
  parameter real CLKOUT1_PHASE = 0.0,
  parameter real CLKOUT2_PHASE = 0.0,
  parameter real CLKOUT3_PHASE = 0.0,
  parameter real CLKOUT4_PHASE = 0.0,
  parameter real CLKOUT5_PHASE = 0.0,
  parameter real CLKOUT6_PHASE = 0.0,
  parameter CLKOUT4_CASCADE = "FALSE",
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
  assign CLKOUT0   = CLKIN1;
  assign CLKOUT0B  = ~CLKIN1;
  assign CLKOUT1   = CLKIN1;
  assign CLKOUT1B  = ~CLKIN1;
  assign CLKOUT2   = CLKIN1;
  assign CLKOUT2B  = ~CLKIN1;
  assign CLKOUT3   = CLKIN1;
  assign CLKOUT3B  = ~CLKIN1;
  assign CLKOUT4   = CLKIN1;
  assign CLKOUT5   = CLKIN1;
  assign CLKOUT6   = CLKIN1;
  assign CLKFBOUT  = CLKIN1;
  assign CLKFBOUTB = ~CLKIN1;
  assign LOCKED    = ~(RST | PWRDWN);
endmodule

(* blackbox *)
module MMCME2_ADV #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter real CLKFBOUT_MULT_F = 5.0,
  parameter real CLKFBOUT_PHASE = 0.0,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter real CLKIN2_PERIOD = 10.0,
  parameter real CLKOUT0_DIVIDE_F = 1.0,
  parameter integer CLKOUT1_DIVIDE = 1,
  parameter integer CLKOUT2_DIVIDE = 1,
  parameter integer CLKOUT3_DIVIDE = 1,
  parameter integer CLKOUT4_DIVIDE = 1,
  parameter integer CLKOUT5_DIVIDE = 1,
  parameter integer CLKOUT6_DIVIDE = 1,
  parameter real CLKOUT0_DUTY_CYCLE = 0.5,
  parameter real CLKOUT1_DUTY_CYCLE = 0.5,
  parameter real CLKOUT2_DUTY_CYCLE = 0.5,
  parameter real CLKOUT3_DUTY_CYCLE = 0.5,
  parameter real CLKOUT4_DUTY_CYCLE = 0.5,
  parameter real CLKOUT5_DUTY_CYCLE = 0.5,
  parameter real CLKOUT6_DUTY_CYCLE = 0.5,
  parameter real CLKOUT0_PHASE = 0.0,
  parameter real CLKOUT1_PHASE = 0.0,
  parameter real CLKOUT2_PHASE = 0.0,
  parameter real CLKOUT3_PHASE = 0.0,
  parameter real CLKOUT4_PHASE = 0.0,
  parameter real CLKOUT5_PHASE = 0.0,
  parameter real CLKOUT6_PHASE = 0.0,
  parameter CLKOUT4_CASCADE = "FALSE",
  parameter COMPENSATION = "ZHOLD",
  parameter integer DIVCLK_DIVIDE = 1,
  parameter real REF_JITTER1 = 0.010,
  parameter real REF_JITTER2 = 0.010,
  parameter SS_EN = "FALSE",
  parameter SS_MODE = "CENTER_HIGH",
  parameter integer SS_MOD_PERIOD = 10000,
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
  output wire CLKFBSTOPPED,
  output wire CLKINSTOPPED,
  output wire LOCKED,
  output wire [15:0] DO,
  output wire DRDY,
  output wire PSDONE,
  input  wire CLKIN1,
  input  wire CLKIN2,
  input  wire CLKINSEL,
  input  wire CLKFBIN,
  input  wire PWRDWN,
  input  wire RST,
  input  wire [6:0] DADDR,
  input  wire DCLK,
  input  wire DEN,
  input  wire [15:0] DI,
  input  wire DWE,
  input  wire PSCLK,
  input  wire PSEN,
  input  wire PSINCDEC
);
  wire clk_sel = CLKINSEL ? CLKIN1 : CLKIN2;
  assign CLKOUT0      = clk_sel;
  assign CLKOUT0B     = ~clk_sel;
  assign CLKOUT1      = clk_sel;
  assign CLKOUT1B     = ~clk_sel;
  assign CLKOUT2      = clk_sel;
  assign CLKOUT2B     = ~clk_sel;
  assign CLKOUT3      = clk_sel;
  assign CLKOUT3B     = ~clk_sel;
  assign CLKOUT4      = clk_sel;
  assign CLKOUT5      = clk_sel;
  assign CLKOUT6      = clk_sel;
  assign CLKFBOUT     = clk_sel;
  assign CLKFBOUTB    = ~clk_sel;
  assign CLKFBSTOPPED = 1'b0;
  assign CLKINSTOPPED = 1'b0;
  assign LOCKED       = ~(RST | PWRDWN);
  assign DO           = 16'h0000;
  assign DRDY         = 1'b0;
  assign PSDONE       = 1'b0;
endmodule

(* blackbox *)
module PLLE2_BASE #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter integer CLKFBOUT_MULT = 5,
  parameter real CLKFBOUT_PHASE = 0.0,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter integer CLKOUT0_DIVIDE = 1,
  parameter integer CLKOUT1_DIVIDE = 1,
  parameter integer CLKOUT2_DIVIDE = 1,
  parameter integer CLKOUT3_DIVIDE = 1,
  parameter integer CLKOUT4_DIVIDE = 1,
  parameter integer CLKOUT5_DIVIDE = 1,
  parameter real CLKOUT0_DUTY_CYCLE = 0.5,
  parameter real CLKOUT1_DUTY_CYCLE = 0.5,
  parameter real CLKOUT2_DUTY_CYCLE = 0.5,
  parameter real CLKOUT3_DUTY_CYCLE = 0.5,
  parameter real CLKOUT4_DUTY_CYCLE = 0.5,
  parameter real CLKOUT5_DUTY_CYCLE = 0.5,
  parameter real CLKOUT0_PHASE = 0.0,
  parameter real CLKOUT1_PHASE = 0.0,
  parameter real CLKOUT2_PHASE = 0.0,
  parameter real CLKOUT3_PHASE = 0.0,
  parameter real CLKOUT4_PHASE = 0.0,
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
  assign CLKOUT0  = CLKIN1;
  assign CLKOUT1  = CLKIN1;
  assign CLKOUT2  = CLKIN1;
  assign CLKOUT3  = CLKIN1;
  assign CLKOUT4  = CLKIN1;
  assign CLKOUT5  = CLKIN1;
  assign CLKFBOUT = CLKIN1;
  assign LOCKED   = ~(RST | PWRDWN);
endmodule

(* blackbox *)
module PLLE2_ADV #(
  parameter BANDWIDTH = "OPTIMIZED",
  parameter integer CLKFBOUT_MULT = 5,
  parameter real CLKFBOUT_PHASE = 0.0,
  parameter real CLKIN1_PERIOD = 10.0,
  parameter real CLKIN2_PERIOD = 10.0,
  parameter integer CLKOUT0_DIVIDE = 1,
  parameter integer CLKOUT1_DIVIDE = 1,
  parameter integer CLKOUT2_DIVIDE = 1,
  parameter integer CLKOUT3_DIVIDE = 1,
  parameter integer CLKOUT4_DIVIDE = 1,
  parameter integer CLKOUT5_DIVIDE = 1,
  parameter real CLKOUT0_DUTY_CYCLE = 0.5,
  parameter real CLKOUT1_DUTY_CYCLE = 0.5,
  parameter real CLKOUT2_DUTY_CYCLE = 0.5,
  parameter real CLKOUT3_DUTY_CYCLE = 0.5,
  parameter real CLKOUT4_DUTY_CYCLE = 0.5,
  parameter real CLKOUT5_DUTY_CYCLE = 0.5,
  parameter real CLKOUT0_PHASE = 0.0,
  parameter real CLKOUT1_PHASE = 0.0,
  parameter real CLKOUT2_PHASE = 0.0,
  parameter real CLKOUT3_PHASE = 0.0,
  parameter real CLKOUT4_PHASE = 0.0,
  parameter real CLKOUT5_PHASE = 0.0,
  parameter COMPENSATION = "ZHOLD",
  parameter integer DIVCLK_DIVIDE = 1,
  parameter real REF_JITTER1 = 0.010,
  parameter real REF_JITTER2 = 0.010,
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
  output wire [15:0] DO,
  output wire DRDY,
  input  wire CLKIN1,
  input  wire CLKIN2,
  input  wire CLKINSEL,
  input  wire CLKFBIN,
  input  wire PWRDWN,
  input  wire RST,
  input  wire [6:0] DADDR,
  input  wire DCLK,
  input  wire DEN,
  input  wire [15:0] DI,
  input  wire DWE
);
  wire clk_sel = CLKINSEL ? CLKIN1 : CLKIN2;
  assign CLKOUT0  = clk_sel;
  assign CLKOUT1  = clk_sel;
  assign CLKOUT2  = clk_sel;
  assign CLKOUT3  = clk_sel;
  assign CLKOUT4  = clk_sel;
  assign CLKOUT5  = clk_sel;
  assign CLKFBOUT = clk_sel;
  assign LOCKED   = ~(RST | PWRDWN);
  assign DO       = 16'h0000;
  assign DRDY     = 1'b0;
endmodule

(* blackbox *)
module XADC #(
  parameter [15:0] INIT_40 = 16'h0000,
  parameter [15:0] INIT_41 = 16'h0000,
  parameter [15:0] INIT_42 = 16'h0800,
  parameter [15:0] INIT_43 = 16'h0000,
  parameter [15:0] INIT_44 = 16'h0000,
  parameter [15:0] INIT_45 = 16'h0000,
  parameter [15:0] INIT_46 = 16'h0000,
  parameter [15:0] INIT_47 = 16'h0000,
  parameter [15:0] INIT_48 = 16'h0000,
  parameter [15:0] INIT_49 = 16'h0000,
  parameter [15:0] INIT_4A = 16'h0000,
  parameter [15:0] INIT_4B = 16'h0000,
  parameter [15:0] INIT_4C = 16'h0000,
  parameter [15:0] INIT_4D = 16'h0000,
  parameter [15:0] INIT_4E = 16'h0000,
  parameter [15:0] INIT_4F = 16'h0000,
  parameter [15:0] INIT_50 = 16'h0000,
  parameter [15:0] INIT_51 = 16'h0000,
  parameter [15:0] INIT_52 = 16'h0000,
  parameter [15:0] INIT_53 = 16'h0000,
  parameter [15:0] INIT_54 = 16'h0000,
  parameter [15:0] INIT_55 = 16'h0000,
  parameter [15:0] INIT_56 = 16'h0000,
  parameter [15:0] INIT_57 = 16'h0000,
  parameter [15:0] INIT_58 = 16'h0000,
  parameter [15:0] INIT_59 = 16'h0000,
  parameter [15:0] INIT_5A = 16'h0000,
  parameter [15:0] INIT_5B = 16'h0000,
  parameter [15:0] INIT_5C = 16'h0000,
  parameter [15:0] INIT_5D = 16'h0000,
  parameter [15:0] INIT_5E = 16'h0000,
  parameter [15:0] INIT_5F = 16'h0000,
  parameter SIM_DEVICE = "7SERIES",
  parameter SIM_MONITOR_FILE = "design.txt"
) (
  output wire [7:0]  ALM,
  output wire        BUSY,
  output wire [4:0]  CHANNEL,
  output reg  [15:0] DO,
  output reg         DRDY,
  output wire        EOC,
  output wire        EOS,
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
  assign BUSY         = 1'b0;
  assign CHANNEL      = 5'd0;
  assign EOC          = ~RESET;
  assign EOS          = ~RESET;
  assign JTAGBUSY     = 1'b0;
  assign JTAGLOCKED   = 1'b0;
  assign JTAGMODIFIED = 1'b0;
  assign MUXADDR      = 5'd0;
  assign OT           = 1'b0;
  always @(posedge DCLK) begin
    if (RESET) begin
      DO   <= 16'h0000;
      DRDY <= 1'b0;
    end else begin
      DRDY <= DEN;
      if (DEN && !DWE) DO <= {9'd0, DADDR};
    end
  end
endmodule

(* blackbox *)
module IDDR #(
  parameter DDR_CLK_EDGE = "OPPOSITE_EDGE",
  parameter [0:0] INIT_Q1 = 1'b0,
  parameter [0:0] INIT_Q2 = 1'b0,
  parameter SRTYPE = "SYNC"
) (
  output reg  Q1,
  output reg  Q2,
  input  wire C,
  input  wire CE,
  input  wire D,
  input  wire R,
  input  wire S
);
  initial begin
    Q1 = INIT_Q1;
    Q2 = INIT_Q2;
  end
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
endmodule

(* blackbox *)
module ISERDESE2 #(
  parameter DATA_RATE = "DDR",
  parameter integer DATA_WIDTH = 4,
  parameter DYN_CLKDIV_INV_EN = "FALSE",
  parameter DYN_CLK_INV_EN = "FALSE",
  parameter [0:0] INIT_Q1 = 1'b0,
  parameter [0:0] INIT_Q2 = 1'b0,
  parameter [0:0] INIT_Q3 = 1'b0,
  parameter [0:0] INIT_Q4 = 1'b0,
  parameter INTERFACE_TYPE = "MEMORY",
  parameter IOBDELAY = "NONE",
  parameter integer NUM_CE = 2,
  parameter OFB_USED = "FALSE",
  parameter SERDES_MODE = "MASTER",
  parameter [0:0] SRVAL_Q1 = 1'b0,
  parameter [0:0] SRVAL_Q2 = 1'b0,
  parameter [0:0] SRVAL_Q3 = 1'b0,
  parameter [0:0] SRVAL_Q4 = 1'b0
) (
  output wire O,
  output reg  Q1,
  output reg  Q2,
  output reg  Q3,
  output reg  Q4,
  output reg  Q5,
  output reg  Q6,
  output reg  Q7,
  output reg  Q8,
  output wire SHIFTOUT1,
  output wire SHIFTOUT2,
  input  wire BITSLIP,
  input  wire CE1,
  input  wire CE2,
  input  wire CLK,
  input  wire CLKB,
  input  wire CLKDIV,
  input  wire CLKDIVP,
  input  wire D,
  input  wire DDLY,
  input  wire DYNCLKDIVSEL,
  input  wire DYNCLKSEL,
  input  wire OCLK,
  input  wire OCLKB,
  input  wire OFB,
  input  wire RST,
  input  wire SHIFTIN1,
  input  wire SHIFTIN2
);
  wire din = (IOBDELAY == "NONE") ? D : DDLY;
  assign O = din;
  assign SHIFTOUT1 = Q7;
  assign SHIFTOUT2 = Q8;
  always @(posedge CLK) begin
    if (RST) begin
      Q1 <= SRVAL_Q1; Q2 <= SRVAL_Q2; Q3 <= SRVAL_Q3; Q4 <= SRVAL_Q4;
      Q5 <= 1'b0; Q6 <= 1'b0; Q7 <= 1'b0; Q8 <= 1'b0;
    end else if (CE1) begin
      Q1 <= din; Q2 <= Q1; Q3 <= Q2; Q4 <= Q3;
      Q5 <= Q4;  Q6 <= Q5; Q7 <= Q6; Q8 <= Q7;
    end
  end
endmodule

(* blackbox *)
module OSERDESE2 #(
  parameter DATA_RATE_OQ = "DDR",
  parameter DATA_RATE_TQ = "DDR",
  parameter integer DATA_WIDTH = 4,
  parameter [0:0] INIT_OQ = 1'b0,
  parameter [0:0] INIT_TQ = 1'b0,
  parameter SERDES_MODE = "MASTER",
  parameter [0:0] SRVAL_OQ = 1'b0,
  parameter [0:0] SRVAL_TQ = 1'b0,
  parameter TBYTE_CTL = "FALSE",
  parameter TBYTE_SRC = "FALSE",
  parameter integer TRISTATE_WIDTH = 4
) (
  output wire OFB,
  output reg  OQ,
  output wire SHIFTOUT1,
  output wire SHIFTOUT2,
  output wire TBYTEOUT,
  output wire TFB,
  output reg  TQ,
  input  wire CLK,
  input  wire CLKDIV,
  input  wire D1,
  input  wire D2,
  input  wire D3,
  input  wire D4,
  input  wire D5,
  input  wire D6,
  input  wire D7,
  input  wire D8,
  input  wire OCE,
  input  wire RST,
  input  wire SHIFTIN1,
  input  wire SHIFTIN2,
  input  wire T1,
  input  wire T2,
  input  wire T3,
  input  wire T4,
  input  wire TBYTEIN,
  input  wire TCE
);
  assign OFB = OQ;
  assign TFB = TQ;
  assign SHIFTOUT1 = D3;
  assign SHIFTOUT2 = D4;
  assign TBYTEOUT = TBYTEIN;
  always @(posedge CLK) begin
    if (RST) begin
      OQ <= SRVAL_OQ;
      TQ <= SRVAL_TQ;
    end else begin
      if (OCE) OQ <= D1;
      if (TCE) TQ <= T1;
    end
  end
endmodule

(* blackbox *)
module IDELAYE2 #(
  parameter CINVCTRL_SEL = "FALSE",
  parameter DELAY_SRC = "IDATAIN",
  parameter HIGH_PERFORMANCE_MODE = "FALSE",
  parameter IDELAY_TYPE = "FIXED",
  parameter integer IDELAY_VALUE = 0,
  parameter PIPE_SEL = "FALSE",
  parameter real REFCLK_FREQUENCY = 200.0,
  parameter SIGNAL_PATTERN = "DATA"
) (
  output reg  [4:0] CNTVALUEOUT,
  output wire       DATAOUT,
  input  wire       C,
  input  wire       CE,
  input  wire       CINVCTRL,
  input  wire [4:0] CNTVALUEIN,
  input  wire       DATAIN,
  input  wire       IDATAIN,
  input  wire       INC,
  input  wire       LD,
  input  wire       LDPIPEEN,
  input  wire       REGRST
);
  assign DATAOUT = (DELAY_SRC == "DATAIN") ? DATAIN : IDATAIN;
  initial CNTVALUEOUT = IDELAY_VALUE[4:0];
  always @(posedge C) begin
    if (REGRST) CNTVALUEOUT <= 5'd0;
    else if (LD) CNTVALUEOUT <= CNTVALUEIN;
    else if (CE) CNTVALUEOUT <= INC ? (CNTVALUEOUT + 5'd1) : (CNTVALUEOUT - 5'd1);
  end
endmodule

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
endmodule

module IBUFDS (
  output wire O,
  input  wire I,
  input  wire IB
);
  assign O = I;
endmodule
`.trim() + '\n';

// ============================================================================
// 2. INTERNAL FILE NORMALIZATION & VERILOG SOURCE ANALYSIS
// ============================================================================

const VERILOG_KEYWORDS = new Set([
  'module', 'endmodule', 'macromodule', 'primitive', 'endprimitive',
  'input', 'output', 'inout', 'wire', 'reg', 'logic', 'bit', 'byte',
  'shortint', 'int', 'longint', 'integer', 'real', 'realtime', 'time',
  'tri', 'tri0', 'tri1', 'triand', 'trior', 'wand', 'wor', 'supply0', 'supply1',
  'signed', 'unsigned', 'parameter', 'localparam', 'defparam', 'specparam',
  'always', 'always_ff', 'always_comb', 'always_latch', 'initial', 'final',
  'assign', 'deassign', 'force', 'release', 'begin', 'end', 'fork', 'join',
  'if', 'else', 'case', 'casez', 'casex', 'endcase', 'default', 'unique', 'priority',
  'for', 'while', 'repeat', 'forever', 'do', 'break', 'continue', 'return',
  'function', 'endfunction', 'task', 'endtask', 'generate', 'endgenerate', 'genvar',
  'posedge', 'negedge', 'edge', 'or', 'and', 'not', 'nand', 'nor', 'xor', 'xnor',
  'buf', 'bufif0', 'bufif1', 'notif0', 'notif1', 'pmos', 'nmos', 'cmos',
  'tran', 'tranif0', 'tranif1', 'pullup', 'pulldown', 'specify', 'endspecify',
  'typedef', 'struct', 'union', 'enum', 'package', 'endpackage', 'import', 'export',
  'interface', 'endinterface', 'modport', 'clocking', 'endclocking', 'assert', 'cover'
]);

const YOSYS_CDN_URL = 'https://cdn.jsdelivr.net/npm/@yowasp/yosys@0.71.188-dev.1267/gen/bundle.js';

function stripBom(value) {
  if (typeof value !== 'string') return '';
  return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
}

function stripAnsi(value) {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return value.replace(/\x1B\[[0-9;?]*[ -/]*[@-~]/g, '');
}

function sanitizeRelPath(rawPath, fallback = 'design.v') {
  const cleaned = stripBom(String(rawPath || fallback))
    .replace(/\0/g, '')
    .replace(/\\/g, '/')
    .trim();
  const segments = cleaned
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..');
  return segments.length > 0 ? segments.join('/') : fallback;
}

function getBaseName(p) {
  const idx = p.lastIndexOf('/');
  return idx >= 0 ? p.slice(idx + 1) : p;
}

function getDirName(p) {
  const idx = p.lastIndexOf('/');
  return idx >= 0 ? p.slice(0, idx) : '';
}

function getExtName(p) {
  const base = getBaseName(p);
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot).toLowerCase() : '';
}

const DATA_FILE_EXT_RE = /\.(mem|hex|mif|dat|coe|txt)$/i;
const IP_METADATA_EXT_RE = /\.(xci|xcix|veo)$/i;

/**
 * Parses an AMD/Xilinx Vivado `.coe` memory coefficient file.
 * Supports `memory_initialization_radix = 2 | 10 | 16;` and
 * `memory_initialization_vector = ...;`, ignoring `;` comment lines.
 *
 * @param {string} [coeText='']
 * @returns {{ ok: boolean, radix: number, words: Array<number|string>, hexLines: string[], binLines: string[], error?: string }}
 */
export function parseCoeFile(coeText = '') {
  const raw = stripBom(String(coeText || ''));
  if (!raw.trim()) {
    return { ok: false, radix: 16, words: [], hexLines: [], binLines: [], error: 'Empty .coe file.' };
  }

  // Strip full-line `;` comments and optional `//` comments while preserving structure
  const cleanedLines = raw
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trimStart();
      if (trimmed.startsWith(';')) return '';
      return line.replace(/\/\/[^\n]*/g, '');
    });
  const cleaned = cleanedLines.join('\n');

  let radix = 16;
  const radixMatch = cleaned.match(/memory_initialization_radix\s*=\s*([0-9]+)\s*;?/i);
  if (radixMatch) {
    radix = Number.parseInt(radixMatch[1], 10);
    if (radix !== 2 && radix !== 10 && radix !== 16) {
      return {
        ok: false,
        radix,
        words: [],
        hexLines: [],
        binLines: [],
        error: `Unsupported memory_initialization_radix=${radix} (expected 2, 10, or 16).`
      };
    }
  }

  const vecMatch = cleaned.match(/memory_initialization_vector\s*=\s*([\s\S]*?)(?:;|$)/i);
  if (!vecMatch) {
    return {
      ok: false,
      radix,
      words: [],
      hexLines: [],
      binLines: [],
      error: 'Missing memory_initialization_vector directive in .coe file.'
    };
  }

  const rawTokens = vecMatch[1]
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (rawTokens.length === 0) {
    return {
      ok: false,
      radix,
      words: [],
      hexLines: [],
      binLines: [],
      error: 'memory_initialization_vector contains no entries.'
    };
  }

  const bigValues = [];
  let maxTokenLen = 1;
  let maxBigVal = 0n;

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i].replace(/_/g, '');
    let val;
    try {
      if (radix === 16) {
        const cleanHex = tok.replace(/^0[xX]/, '');
        if (!/^[0-9a-fA-F]+$/.test(cleanHex)) {
          return {
            ok: false,
            radix,
            words: [],
            hexLines: [],
            binLines: [],
            error: `Invalid hex token "${rawTokens[i]}" at index ${i}.`
          };
        }
        if (cleanHex.length > maxTokenLen) maxTokenLen = cleanHex.length;
        val = BigInt(`0x${cleanHex}`);
      } else if (radix === 2) {
        const cleanBin = tok.replace(/^0[bB]/, '');
        if (!/^[01]+$/.test(cleanBin)) {
          return {
            ok: false,
            radix,
            words: [],
            hexLines: [],
            binLines: [],
            error: `Invalid binary token "${rawTokens[i]}" at index ${i}.`
          };
        }
        if (cleanBin.length > maxTokenLen) maxTokenLen = cleanBin.length;
        val = BigInt(`0b${cleanBin}`);
      } else {
        if (!/^[0-9]+$/.test(tok)) {
          return {
            ok: false,
            radix,
            words: [],
            hexLines: [],
            binLines: [],
            error: `Invalid decimal token "${rawTokens[i]}" at index ${i}.`
          };
        }
        val = BigInt(tok);
      }
    } catch {
      return {
        ok: false,
        radix,
        words: [],
        hexLines: [],
        binLines: [],
        error: `Failed to parse token "${rawTokens[i]}" at index ${i}.`
      };
    }

    if (val > maxBigVal) maxBigVal = val;
    bigValues.push(val);
  }

  let bitWidth;
  let hexWidth;
  if (radix === 16) {
    hexWidth = maxTokenLen;
    bitWidth = hexWidth * 4;
  } else if (radix === 2) {
    bitWidth = maxTokenLen;
    hexWidth = Math.max(1, Math.ceil(bitWidth / 4));
  } else {
    bitWidth = Math.max(1, maxBigVal.toString(2).length);
    hexWidth = Math.max(1, Math.ceil(bitWidth / 4));
  }

  const maxSafeBig = BigInt(Number.MAX_SAFE_INTEGER);
  const words = bigValues.map((v) => (v <= maxSafeBig ? Number(v) : v.toString(10)));
  const hexLines = bigValues.map((v) => v.toString(16).toUpperCase().padStart(hexWidth, '0'));
  const binLines = bigValues.map((v) => v.toString(2).padStart(bitWidth, '0'));

  return {
    ok: true,
    radix,
    words,
    hexLines,
    binLines
  };
}

function isDataFile(file) {
  if (!file) return false;
  const rawType = String(file.type || '').toLowerCase().trim();
  if (rawType === 'data' || rawType === 'mem' || rawType === 'coe' || rawType === 'memory') return true;
  return DATA_FILE_EXT_RE.test(String(file.path || ''));
}

function isIpMetadataFile(file) {
  if (!file) return false;
  return IP_METADATA_EXT_RE.test(String(file.path || ''));
}

function isSimFile(file) {
  if (!file) return false;
  if (isDataFile(file) || isXdcFile(file) || isIpMetadataFile(file)) return false;
  const rawType = String(file.type || '').toLowerCase().trim();
  if (rawType === 'sim' || rawType === 'tb' || rawType === 'testbench') return true;
  const p = String(file.path || '').replace(/\\/g, '/').toLowerCase();
  const base = getBaseName(p);
  if (p.startsWith('sim/') || p.startsWith('tb/') || p.startsWith('testbench/')) return true;
  if (base.startsWith('tb_') || /_tb\.(v|sv)$/i.test(base) || /testbench/i.test(base)) return true;
  return false;
}

function isHeaderFile(file) {
  const rawType = String(file?.type || '').toLowerCase().trim();
  const ext = getExtName(file?.path || '');
  return rawType === 'header' || ext === '.vh' || ext === '.svh';
}

function isXdcFile(file) {
  const rawType = String(file?.type || '').toLowerCase().trim();
  const ext = getExtName(file?.path || '');
  return rawType === 'xdc' || rawType === 'constraints' || ext === '.xdc';
}

function isVerilogSourceFile(file) {
  if (!file || isXdcFile(file) || isDataFile(file) || isIpMetadataFile(file)) return false;
  const ext = getExtName(file.path || '');
  if (ext === '.v' || ext === '.sv' || ext === '.vh' || ext === '.svh') return true;
  if (ext) return false;
  const rawType = String(file.type || '').toLowerCase().trim();
  return rawType === 'verilog' || rawType === 'systemverilog' || rawType === 'sim' || rawType === 'header';
}

function classifyNormalizedType(relPath, rawType = '') {
  if (isXdcFile({ path: relPath, type: rawType })) return 'xdc';
  if (isDataFile({ path: relPath, type: rawType })) return 'data';
  if (isIpMetadataFile({ path: relPath, type: rawType })) return 'ip';
  if (isSimFile({ path: relPath, type: rawType })) return 'sim';
  if (isHeaderFile({ path: relPath, type: rawType })) return 'header';
  return 'verilog';
}

function normalizeFiles(files = []) {
  const out = [];
  if (Array.isArray(files)) {
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!f || typeof f !== 'object') continue;
      const relPath = sanitizeRelPath(f.path || f.name || f.filename, `source_${i}.v`);
      const content = stripBom(String(f.content ?? f.code ?? f.text ?? ''));
      const rawType = String(f.type || '').toLowerCase().trim();
      const type = classifyNormalizedType(relPath, rawType);
      out.push({ path: relPath, name: getBaseName(relPath), type, content });
    }
  } else if (files && typeof files === 'object') {
    let idx = 0;
    for (const [k, v] of Object.entries(files)) {
      const relPath = sanitizeRelPath(k, `source_${idx}.v`);
      idx++;
      if (typeof v === 'string') {
        const type = classifyNormalizedType(relPath, '');
        out.push({ path: relPath, name: getBaseName(relPath), type, content: stripBom(v) });
      } else if (v && typeof v === 'object') {
        const p = sanitizeRelPath(v.path || v.name || relPath, relPath);
        const rawType = String(v.type || '').toLowerCase().trim();
        const type = classifyNormalizedType(p, rawType);
        out.push({
          path: p,
          name: getBaseName(p),
          type,
          content: stripBom(String(v.content ?? v.code ?? v.text ?? ''))
        });
      }
    }
  }
  return out;
}

/**
 * Strips Verilog comments (`//` and `/* ... *\/`) while preserving newlines
 * so line numbers remain 100% accurate.
 */
function stripVerilogComments(code = '') {
  let out = '';
  let i = 0;
  const n = code.length;
  let inString = false;

  while (i < n) {
    const ch = code[i];
    const next = i + 1 < n ? code[i + 1] : '';

    if (inString) {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '"') inString = false;
      i++;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i++;
      continue;
    }

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < n) {
        if (code[i] === '*' && i + 1 < n && code[i + 1] === '/') {
          out += '  ';
          i += 2;
          break;
        }
        out += code[i] === '\n' ? '\n' : ' ';
        i++;
      }
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

function evalSimpleConstExpr(expr, paramMap = {}) {
  if (expr === undefined || expr === null) return NaN;
  const trimmed = String(expr).trim();
  if (/^-?\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);

  let sub = trimmed;
  // Replace $clog2(N)
  sub = sub.replace(/\$clog2\s*\(\s*([^)]+)\s*\)/g, (_, inner) => {
    const v = evalSimpleConstExpr(inner, paramMap);
    return Number.isFinite(v) && v > 0 ? String(Math.ceil(Math.log2(v))) : '1';
  });

  // Replace Verilog integer literals like 8'd16, 4'hF, 3'b101
  sub = sub.replace(/\d*'([dDhHbBoO])([0-9a-fA-F_]+)/g, (_, base, digits) => {
    const clean = digits.replace(/_/g, '');
    const radix = { d: 10, h: 16, b: 2, o: 8 }[base.toLowerCase()] || 10;
    const parsed = Number.parseInt(clean, radix);
    return Number.isFinite(parsed) ? String(parsed) : '0';
  });

  // Substitute known parameter identifiers
  sub = sub.replace(/\b([A-Za-z_][A-Za-z0-9_$]*)\b/g, (id) => {
    if (Object.prototype.hasOwnProperty.call(paramMap, id)) {
      return String(paramMap[id]);
    }
    return id;
  });

  if (!/^[0-9+\-*/%()<>|&\s]+$/.test(sub)) return NaN;
  try {
    // Safe arithmetic-only evaluation
    const val = Function(`"use strict"; return (${sub});`)();
    return Number.isFinite(val) ? Math.trunc(val) : NaN;
  } catch {
    return NaN;
  }
}

function extractModuleParams(paramBlock = '', bodyRaw = '') {
  const params = {};
  const scan = (txt) => {
    const re = /\b(?:parameter|localparam)\b[^;=]*?\b([A-Za-z_][A-Za-z0-9_$]*)\s*=\s*([^,;)\n]+)/g;
    let m;
    while ((m = re.exec(txt)) !== null) {
      const val = evalSimpleConstExpr(m[2], params);
      if (Number.isFinite(val)) {
        params[m[1]] = val;
      }
    }
  };
  scan(paramBlock);
  scan(bodyRaw);
  return params;
}

function parseModulePorts(headerPortsRaw = '', bodyRaw = '', paramMap = {}) {
  const ports = [];
  const seen = new Set();

  const pushPort = (name, dir, width, msb, lsb, signed) => {
    const cleanName = String(name || '').split('=')[0].trim();
    if (!cleanName || seen.has(cleanName) || VERILOG_KEYWORDS.has(cleanName)) return;
    if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(cleanName)) return;
    seen.add(cleanName);
    ports.push({ name: cleanName, dir, width, msb, lsb, signed });
  };

  const parsePortItem = (item, inherited) => {
    // Strip attributes like (* mark_debug = "true" *)
    const cleaned = item.replace(/\(\*[\s\S]*?\*\)/g, '').trim();
    if (!cleaned) return inherited;

    const m = cleaned.match(
      /^(?:(input|output|inout)\b)?\s*(?:(?:wire|reg|logic|tri|bit)\b\s*)?(?:(signed|unsigned)\b\s*)?(?:\[\s*([^:\]]+)\s*:\s*([^\]]+)\s*\]\s*)?([A-Za-z_][A-Za-z0-9_$]*)(?:\s*=[\s\S]*)?$/
    );
    if (!m) return inherited;

    const hasExplicitDir = Boolean(m[1]);
    const dir = hasExplicitDir ? m[1].toLowerCase() : inherited?.dir;
    if (!dir) return inherited;

    const hasRange = m[3] !== undefined && m[4] !== undefined;
    let signed = m[2] ? m[2] === 'signed' : (hasExplicitDir ? false : Boolean(inherited?.signed));
    let msb = 0;
    let lsb = 0;
    let width = 1;

    if (hasRange) {
      const mVal = evalSimpleConstExpr(m[3], paramMap);
      const lVal = evalSimpleConstExpr(m[4], paramMap);
      msb = Number.isFinite(mVal) ? mVal : 0;
      lsb = Number.isFinite(lVal) ? lVal : 0;
      width = Math.abs(msb - lsb) + 1;
    } else if (!hasExplicitDir && inherited) {
      msb = inherited.msb;
      lsb = inherited.lsb;
      width = inherited.width;
    }

    const nextState = { dir, width, msb, lsb, signed };
    pushPort(m[5], dir, width, msb, lsb, signed);
    return nextState;
  };

  // 1. ANSI-style header ports: split by top-level commas (outside brackets/parens)
  if (headerPortsRaw && /\b(input|output|inout)\b/.test(headerPortsRaw)) {
    const items = [];
    let cur = '';
    let depth = 0;
    for (let i = 0; i < headerPortsRaw.length; i++) {
      const ch = headerPortsRaw[i];
      if (ch === '[' || ch === '(' || ch === '{') depth++;
      else if (ch === ']' || ch === ')' || ch === '}') depth = Math.max(0, depth - 1);
      if (ch === ',' && depth === 0) {
        items.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) items.push(cur);

    let inherited = null;
    for (const item of items) {
      inherited = parsePortItem(item, inherited);
    }
  }

  // 2. Non-ANSI Verilog-1995 style body port declarations fallback (`input [3:0] a, b;`)
  if (ports.length === 0 && bodyRaw) {
    const bodyDeclRegex =
      /\b(input|output|inout)\b\s*(?:(?:wire|reg|logic|tri|bit)\b\s*)?(?:(signed|unsigned)\b\s*)?(?:\[\s*([^:\]]+)\s*:\s*([^\]]+)\s*\]\s*)?([^;]+);/g;
    let bm;
    while ((bm = bodyDeclRegex.exec(bodyRaw)) !== null) {
      const dir = bm[1].toLowerCase();
      const signed = bm[2] === 'signed';
      const hasRange = bm[3] !== undefined && bm[4] !== undefined;
      let msb = 0;
      let lsb = 0;
      let width = 1;
      if (hasRange) {
        const mVal = evalSimpleConstExpr(bm[3], paramMap);
        const lVal = evalSimpleConstExpr(bm[4], paramMap);
        msb = Number.isFinite(mVal) ? mVal : 0;
        lsb = Number.isFinite(lVal) ? lVal : 0;
        width = Math.abs(msb - lsb) + 1;
      }
      for (const namePart of bm[5].split(',')) {
        pushPort(namePart, dir, width, msb, lsb, signed);
      }
    }
  }

  return ports;
}

function buildHierarchyTree(rootName, modules, depth = 0, visited = new Set()) {
  const mod = modules.find((m) => m.name === rootName);
  if (!mod || depth > 16 || visited.has(rootName)) {
    return {
      moduleName: rootName,
      instanceName: rootName,
      file: mod?.file || null,
      line: mod?.line || 1,
      children: []
    };
  }
  const nextVisited = new Set(visited);
  nextVisited.add(rootName);
  return {
    moduleName: mod.name,
    instanceName: mod.name,
    file: mod.file,
    line: mod.line,
    ports: mod.ports,
    children: (mod.instances || []).map((inst) => ({
      ...buildHierarchyTree(inst.moduleType, modules, depth + 1, nextVisited),
      instanceName: inst.instanceName,
      line: inst.line
    }))
  };
}

/**
 * Parses Verilog/SystemVerilog source files to discover modules, ports,
 * submodule instantiations, hierarchy tree, and top module.
 *
 * @param {Array|object} files
 * @returns {{ modules: Array, topModule: string, hierarchy: object }}
 */
export function analyzeVerilogSources(files = []) {
  const normalized = normalizeFiles(files);
  const modules = [];
  const instantiatedNonSim = new Set();
  const instantiatedAll = new Set();

  const modRegex =
    /\bmodule\s+(?:automatic\s+|static\s+)?([A-Za-z_][A-Za-z0-9_$]*)\s*(?:#\s*\(([\s\S]*?)\)\s*)?(?:\(([\s\S]*?)\))?\s*;([\s\S]*?)\bendmodule\b/g;

  for (const file of normalized) {
    if (!isVerilogSourceFile(file)) continue;
    const clean = stripVerilogComments(file.content);
    let match;
    modRegex.lastIndex = 0;

    while ((match = modRegex.exec(clean)) !== null) {
      const modName = match[1];
      const paramBlock = match[2] || '';
      const headerPortsRaw = match[3] || '';
      const bodyRaw = match[4] || '';
      const modLine = clean.slice(0, match.index).split('\n').length;
      const bodyOffset = match.index + match[0].indexOf(';') + 1;
      const bodyStartLine = clean.slice(0, bodyOffset).split('\n').length;

      const paramMap = extractModuleParams(paramBlock, bodyRaw);
      const ports = parseModulePorts(headerPortsRaw, bodyRaw, paramMap);
      const instances = [];

      // Match module instantiations: `sub_mod #(...) u_sub (` or `sub_mod u_sub (`
      const instRegex =
        /(?:^|[;\n])\s*([A-Za-z_][A-Za-z0-9_$]*)\s+(?:#\s*\([\s\S]*?\)\s*)?([A-Za-z_][A-Za-z0-9_$]*)\s*(?:\[[^\]]*\]\s*)?\(/g;
      let im;
      while ((im = instRegex.exec(bodyRaw)) !== null) {
        const modType = im[1];
        const instName = im[2];
        if (VERILOG_KEYWORDS.has(modType) || VERILOG_KEYWORDS.has(instName)) continue;
        // Skip system tasks or primitive attributes
        if (modType.startsWith('$') || instName.startsWith('$')) continue;
        const relLine = bodyRaw.slice(0, im.index).split('\n').length - 1;
        instances.push({
          moduleType: modType,
          instanceName: instName,
          line: bodyStartLine + relLine
        });
        instantiatedAll.add(modType);
        if (file.type !== 'sim') {
          instantiatedNonSim.add(modType);
        }
      }

      modules.push({
        name: modName,
        file: file.path,
        fileType: file.type,
        line: modLine,
        ports,
        instances
      });
    }
  }

  // Pick design top module (exclude sim/testbench files unless only sim files exist)
  const designModules = modules.filter((m) => m.fileType !== 'sim');
  const pool = designModules.length > 0 ? designModules : modules;
  const instSet = designModules.length > 0 ? instantiatedNonSim : instantiatedAll;
  const roots = pool.filter((m) => !instSet.has(m.name));
  const topModule = roots[0]?.name || pool[0]?.name || modules[0]?.name || 'top';
  const hierarchy = buildHierarchyTree(topModule, modules);

  return { modules, topModule, hierarchy };
}

// ============================================================================
// 3. BACKEND DETECTION & UNIVERSAL @yowasp/yosys LOADER
// ============================================================================

let _backendCache = null;
let _yowaspPromise = null;

function isNodeEnv() {
  return (
    typeof process !== 'undefined' &&
    Boolean(process.versions?.node) &&
    typeof window === 'undefined'
  );
}

/**
 * Probes `/api/health` in browser environments (1.5s timeout, cached).
 * Always returns `{ available: false, engines: {} }` in Node.js or static hosting (GitHub Pages).
 */
export async function detectBackend({ forceRefresh = false } = {}) {
  if (isNodeEnv() || typeof fetch !== 'function') {
    return { available: false, engines: {} };
  }

  if (_backendCache && !forceRefresh) {
    return _backendCache;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 1500) : null;

  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    });
    if (!res.ok) {
      _backendCache = { available: false, engines: {} };
      return _backendCache;
    }
    const data = await res.json();
    _backendCache = {
      available: Boolean(data && data.ok !== false),
      engines: data?.engines || {},
      version: data?.version || null,
      platform: data?.platform || null
    };
    return _backendCache;
  } catch {
    _backendCache = { available: false, engines: {} };
    return _backendCache;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function loadYowaspYosys() {
  if (_yowaspPromise) return _yowaspPromise;

  _yowaspPromise = (async () => {
    if (isNodeEnv()) {
      return await import('@yowasp/yosys');
    }

    // Browser: try local vendor bundle first, then jsDelivr CDN fallback
    const localUrl = new URL('../../vendor/yowasp-yosys/bundle.js', import.meta.url).href;
    try {
      return await import(/* @vite-ignore */ localUrl);
    } catch (localErr) {
      try {
        return await import(/* @vite-ignore */ YOSYS_CDN_URL);
      } catch (cdnErr) {
        throw new Error(
          `Unable to load @yowasp/yosys WASM bundle (local: ${localErr?.message || localErr}; CDN: ${cdnErr?.message || cdnErr})`
        );
      }
    }
  })().catch((err) => {
    _yowaspPromise = null;
    throw err;
  });

  return _yowaspPromise;
}

// ============================================================================
// 4. YOSYS VIRTUAL FS TREE & STDOUT/STDERR HELPERS
// ============================================================================

function insertFileIntoTree(tree, relPath, content) {
  const parts = sanitizeRelPath(relPath).split('/');
  let cur = tree;
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i];
    if (!cur[seg] || typeof cur[seg] !== 'object' || cur[seg] instanceof Uint8Array) {
      cur[seg] = {};
    }
    cur = cur[seg];
  }
  cur[parts[parts.length - 1]] = content;
}

function readTextFromTree(tree, relPath) {
  if (!tree || typeof tree !== 'object') return null;
  const parts = sanitizeRelPath(relPath).split('/');
  let cur = tree;
  for (const seg of parts) {
    if (!cur || typeof cur !== 'object' || !(seg in cur)) return null;
    cur = cur[seg];
  }
  if (typeof cur === 'string') return cur;
  if (cur instanceof Uint8Array) return new TextDecoder('utf-8').decode(cur);
  return null;
}

let _yosysWorker = null;
let _yosysWorkerReqId = 0;

function runYosysInBrowserWorker(script, filesTree, onProgress) {
  return new Promise((resolve, reject) => {
    try {
      if (!_yosysWorker) {
        const workerUrl = new URL('./yosys-worker.js', import.meta.url);
        _yosysWorker = new Worker(workerUrl, { type: 'module' });
      }
      const id = ++_yosysWorkerReqId;
      const localBundleUrl = new URL('../../vendor/yowasp-yosys/bundle.js', import.meta.url).href;

      const onMsg = (ev) => {
        const msg = ev.data;
        if (!msg || msg.id !== id) return;
        if (msg.type === 'progress') {
          if (typeof onProgress === 'function') {
            onProgress({
              stage: msg.stage || 'yosys',
              engine: 'yowasp-yosys-wasm',
              percent: msg.percent,
              message: msg.message,
            });
          }
          return;
        }
        if (msg.type === 'done') {
          _yosysWorker.removeEventListener('message', onMsg);
          _yosysWorker.removeEventListener('error', onErr);
          resolve({
            ok: Boolean(msg.ok),
            code: msg.exitCode ?? (msg.ok ? 0 : 1),
            files: msg.outputFiles || {},
            stdout: stripAnsi(msg.stdout || ''),
            stderr: stripAnsi(msg.stderr || ''),
            error: msg.error ? new Error(msg.error) : undefined,
          });
        }
      };

      const onErr = (err) => {
        _yosysWorker?.removeEventListener('message', onMsg);
        _yosysWorker?.removeEventListener('error', onErr);
        _yosysWorker?.terminate?.();
        _yosysWorker = null;
        reject(new Error(err?.message || 'Yosys Web Worker failed to start'));
      };

      _yosysWorker.addEventListener('message', onMsg);
      _yosysWorker.addEventListener('error', onErr);
      _yosysWorker.postMessage({ id, script, filesTree, localBundleUrl });
    } catch (err) {
      reject(err);
    }
  });
}

async function execYosysWasm(script, filesTree, onProgress) {
  // In browser environments, run @yowasp/yosys inside a dedicated Module Web Worker
  // so the 79 MB WASM download & XC7 synthesis NEVER freeze the Vivado UI main thread.
  if (!isNodeEnv() && typeof Worker === 'function') {
    try {
      return await runYosysInBrowserWorker(script, filesTree, onProgress);
    } catch {
      // Fallback to direct main-thread execution if Module Worker is blocked
    }
  }

  if (!isNodeEnv() && (typeof WebAssembly === 'undefined' || typeof WebAssembly.Suspending !== 'function')) {
    const msg =
      'Trình duyệt hiện tại chưa hỗ trợ WebAssembly JSPI (cần Chrome/Edge >= 137). ' +
      'Hãy cập nhật trình duyệt hoặc dùng bản GitHub Codespaces / 1_CLICK_VIVADO_WEB.bat.';
    return { ok: false, code: 1, files: {}, stdout: '', stderr: msg, error: new Error(msg) };
  }

  const yosysMod = await loadYowaspYosys();
  const runYosys = yosysMod.runYosys || yosysMod.default?.runYosys;
  if (typeof runYosys !== 'function') {
    throw new Error('@yowasp/yosys module does not export runYosys().');
  }

  const outDec = new TextDecoder('utf-8');
  const errDec = new TextDecoder('utf-8');
  let stdout = '';
  let stderr = '';
  let lineCarry = '';

  const onStdout = (chunk) => {
    if (!chunk) return;
    const text = stripAnsi(typeof chunk === 'string' ? chunk : outDec.decode(chunk, { stream: true }));
    stdout += text;
    if (typeof onProgress === 'function') {
      lineCarry += text;
      const lines = lineCarry.split(/\r?\n/);
      lineCarry = lines.pop() || '';
      for (const line of lines) {
        const t = line.trim();
        if (/^(\d+\.|Executing|Warning:|ERROR:|Latest arrival|Longest topological)/i.test(t)) {
          onProgress({ stage: 'yosys', engine: 'yowasp-yosys-wasm', message: t });
        }
      }
    }
  };

  const onStderr = (chunk) => {
    if (!chunk) return;
    const text = stripAnsi(typeof chunk === 'string' ? chunk : errDec.decode(chunk, { stream: true }));
    stderr += text;
  };

  try {
    const outFiles = await runYosys(['-p', script], filesTree, {
      stdout: onStdout,
      stderr: onStderr
    });
    stdout += outDec.decode();
    stderr += errDec.decode();
    return { ok: true, code: 0, files: outFiles || {}, stdout, stderr };
  } catch (err) {
    stdout += outDec.decode();
    stderr += errDec.decode();
    const exitCode = typeof err?.code === 'number' ? err.code : 1;
    const errFiles = err?.files || {};
    if (!stderr && err?.message && err?.constructor?.name !== 'Exit') {
      stderr = String(err.message);
    }
    return { ok: false, code: exitCode, files: errFiles, stdout, stderr, error: err };
  }
}

// ============================================================================
// 5. YOSYS DIAGNOSTICS, LTP, STA, UTILIZATION & POWER PARSERS
// ============================================================================

const NOISY_INTERNAL_WARNINGS = [
  /Detected loop at /i,
  /^Endpoint .* has no \(\* sta_arrival \*\) value/i,
  /^Cell type '.*' is not a black- nor white-box! Ignoring/i,
  /^Critical-path does not terminate in a recognised endpoint/i,
  /^Ignoring boxed module /i,
  /^Wire .* is used but has no driver/i // keep only if non-internal? Actually keep user wire warnings!
];

function isNoisyInternalYosysWarning(msg) {
  return (
    /^Detected loop at /i.test(msg) ||
    /^Endpoint .* has no \(\* sta_arrival \*\) value/i.test(msg) ||
    /^Cell type '.*' is not a black- nor white-box! Ignoring/i.test(msg) ||
    /^Critical-path does not terminate in a recognised endpoint/i.test(msg) ||
    /^Ignoring boxed module /i.test(msg)
  );
}

/**
 * Parses Yosys stdout/stderr into structured Vivado-style diagnostic messages
 * with exact file paths and line numbers.
 */
export function parseYosysLog(logText = '') {
  const messages = [];
  const seen = new Set();
  const lines = stripAnsi(String(logText || '')).split(/\r?\n/);

  const pushMsg = (entry) => {
    const key = `${entry.severity}|${entry.file || ''}|${entry.line || ''}|${entry.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    messages.push(entry);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Format 1: `<file>:<line>: ERROR: <message>` (Verilog frontend syntax/semantic errors)
    let m = line.match(/^([^:\s][^:]*):(\d+):\s*ERROR:\s*(.*)$/i);
    if (m) {
      const msg = m[3].trim();
      const isSyntax = /syntax error/i.test(msg);
      pushMsg({
        id: isSyntax ? 'VRFC 10-2063' : 'Synth 8-999',
        code: isSyntax ? 'VRFC 10-2063' : 'Synth 8-999',
        severity: 'ERROR',
        category: isSyntax ? 'Syntax' : 'Synthesis',
        file: m[1].trim(),
        line: Number.parseInt(m[2], 10),
        message: msg
      });
      continue;
    }

    // Format 2: `<file>:<line>: Warning: <message>`
    m = line.match(/^([^:\s][^:]*):(\d+):\s*Warning:\s*(.*)$/i);
    if (m) {
      const msg = m[3].trim();
      if (isNoisyInternalYosysWarning(msg)) continue;
      const isLatch = /latch/i.test(msg);
      pushMsg({
        id: isLatch ? 'Synth 8-327' : 'Synth 8-3331',
        code: isLatch ? 'Synth 8-327' : 'Synth 8-3331',
        severity: isLatch ? 'WARNING' : 'WARNING',
        category: 'Synthesis',
        file: m[1].trim(),
        line: Number.parseInt(m[2], 10),
        message: msg
      });
      continue;
    }

    // Format 3: `ERROR: [<file>:<line>:] <message>`
    m = line.match(/^ERROR:\s*(?:([^:\s][^:]*):(\d+):\s*)?(.*)$/i);
    if (m) {
      const msg = (m[3] || line).trim();
      const isSyntax = /syntax error/i.test(msg);
      pushMsg({
        id: isSyntax ? 'VRFC 10-2063' : 'Synth 8-999',
        code: isSyntax ? 'VRFC 10-2063' : 'Synth 8-999',
        severity: 'ERROR',
        category: isSyntax ? 'Syntax' : 'Synthesis',
        file: m[1] ? m[1].trim() : undefined,
        line: m[2] ? Number.parseInt(m[2], 10) : undefined,
        message: msg
      });
      continue;
    }

    // Format 4: `Warning: [<file>:<line>:] <message>`
    m = line.match(/^Warning:\s*(?:([^:\s][^:]*):(\d+):\s*)?(.*)$/i);
    if (m) {
      const msg = (m[3] || line).trim();
      if (isNoisyInternalYosysWarning(msg)) continue;
      const isLatch = /latch/i.test(msg);
      pushMsg({
        id: isLatch ? 'Synth 8-327' : 'Synth 8-3331',
        code: isLatch ? 'Synth 8-327' : 'Synth 8-3331',
        severity: 'WARNING',
        category: 'Synthesis',
        file: m[1] ? m[1].trim() : undefined,
        line: m[2] ? Number.parseInt(m[2], 10) : undefined,
        message: msg
      });
    }
  }

  return messages;
}

/**
 * Parses all `Longest topological path in <mod> (length=<N>):` blocks from Yosys `ltp` output.
 */
export function parseYosysLtp(logText = '', topModule = '') {
  const paths = [];
  const lines = String(logText || '').split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const header = lines[i].match(/Longest topological path in\s+([^\s(]+)\s*\(length=(\d+)\):/i);
    if (!header) continue;
    const moduleName = header[1].replace(/^\\/, '');
    const length = Number.parseInt(header[2], 10) || 0;
    const nodes = [];

    for (let j = i + 1; j < lines.length; j++) {
      const nm = lines[j].match(/^\s*(\d+):\s+(.+?)(?:\s+\(via\s+([^)]+)\))?\s*$/);
      if (!nm) break;
      nodes.push({
        index: Number.parseInt(nm[1], 10),
        net: nm[2].trim().replace(/^\\/, ''),
        cell: nm[3] ? nm[3].trim().replace(/^\\/, '') : null
      });
    }

    paths.push({ moduleName, length, nodes });
  }

  let best = null;
  for (const p of paths) {
    if (!best || p.length > best.length || (p.length === best.length && p.moduleName === topModule)) {
      best = p;
    }
  }

  return {
    paths,
    best,
    maxLength: best?.length || 0
  };
}

/**
 * Parses all `Latest arrival time in '<mod>' is <ps>:` blocks from Yosys `sta` output.
 * Reconstructs ordered source->sink critical path hops with exact per-cell picosecond delays.
 */
export function parseYosysSta(logText = '', topModule = '') {
  const reports = [];
  const lines = String(logText || '').split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const hm = lines[i].match(/Latest arrival time in\s+'([^']+)'\s+is\s+(\d+):/i);
    if (!hm) continue;

    const moduleName = hm[1].replace(/^\\/, '');
    const arrivalPs = Number.parseInt(hm[2], 10) || 0;
    const rawEntries = [];

    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (!l.trim()) break;
      if (/^Arrival histogram:/i.test(l.trim())) break;
      if (/^Latest arrival time in/i.test(l.trim())) break;
      if (/^Warning:/i.test(l.trim())) continue;

      // Timing row: `    3278 $auto$... (LUT2.I1->O)` or `       0   \b [0] (<primary input>)`
      const row = l.match(/^\s*(\d+)\s+(.+)$/);
      if (row) {
        const timePs = Number.parseInt(row[1], 10);
        const desc = row[2].trim();
        const paren = desc.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
        rawEntries.push({
          timePs,
          label: (paren ? paren[1] : desc).trim().replace(/^\\/, ''),
          tag: paren ? paren[2].trim() : '',
          net: ''
        });
      } else if (rawEntries.length > 0) {
        // Indented wire/net name associated with the preceding timing entry
        rawEntries[rawEntries.length - 1].net = l.trim().replace(/^\\/, '');
      }
    }

    // Reverse from sink->source into chronological source->sink order
    const ordered = [...rawEntries].reverse();
    const hops = [];
    let prevPs = 0;

    for (let k = 0; k < ordered.length; k++) {
      const entry = ordered[k];
      const tag = entry.tag;
      // Skip duplicate endpoint summary line if it has 0 delta and tag is <primary output> / <unknown>
      const isStart = tag === '<primary input>';
      const isEnd = tag === '<primary output>' || tag === '<unknown>';
      if (isEnd && k === ordered.length - 1 && entry.timePs === prevPs && hops.length > 0) {
        continue;
      }

      const incrPs = Math.max(0, entry.timePs - prevPs);
      prevPs = entry.timePs;

      let cellType = 'NET';
      let pinArc = tag;
      if (isStart) {
        cellType = 'INPUT';
        pinArc = 'Primary Input';
      } else if (isEnd) {
        cellType = 'OUTPUT';
        pinArc = 'Primary Output';
      } else if (tag.includes('.')) {
        const dotIdx = tag.indexOf('.');
        cellType = tag.slice(0, dotIdx);
        pinArc = tag.slice(dotIdx + 1);
      } else if (tag) {
        cellType = tag;
      }

      const netOrCell = entry.net || entry.label || `${moduleName}/node_${k}`;
      hops.push({
        step: hops.length + 1,
        module: moduleName,
        cellType,
        type: cellType,
        delayType: isStart ? 'Launch' : `${cellType} (${pinArc})`,
        pinArc,
        delayPs: incrPs,
        delayNs: Number((incrPs / 1000).toFixed(3)),
        accPs: entry.timePs,
        accNs: Number((entry.timePs / 1000).toFixed(3)),
        instance: entry.label || netOrCell,
        name: entry.label || netOrCell,
        net: entry.net || entry.label || '',
        netOrCell
      });
    }

    reports.push({
      moduleName,
      arrivalPs,
      arrivalNs: Number((arrivalPs / 1000).toFixed(3)),
      hops
    });
  }

  // Pick worst-case module arrival (prefer topModule on ties)
  let worst = null;
  for (const r of reports) {
    if (!worst || r.arrivalPs > worst.arrivalPs || (r.arrivalPs === worst.arrivalPs && r.moduleName === topModule)) {
      worst = r;
    }
  }

  return {
    reports,
    worst,
    maxArrivalPs: worst?.arrivalPs || 0
  };
}

function pruneBlackboxModules(yosysJson, userModuleNames = []) {
  if (!yosysJson || typeof yosysJson !== 'object' || !yosysJson.modules) return yosysJson;
  const userSet = new Set(userModuleNames);
  const prunedModules = {};

  for (const [modName, modDef] of Object.entries(yosysJson.modules)) {
    const attrs = modDef?.attributes || {};
    const isBlackbox =
      attrs.blackbox === 1 ||
      attrs.blackbox === '1' ||
      attrs.blackbox === '00000000000000000000000000000001' ||
      attrs.whitebox === 1 ||
      attrs.whitebox === '1' ||
      attrs.whitebox === '00000000000000000000000000000001';
    if (isBlackbox && !userSet.has(modName)) {
      continue;
    }
    prunedModules[modName] = modDef;
  }

  return {
    ...yosysJson,
    modules: Object.keys(prunedModules).length > 0 ? prunedModules : yosysJson.modules
  };
}

function enrichTopPorts(scannedPorts = [], rtlJson = null, topModule = '') {
  const modObj = rtlJson?.modules?.[topModule];
  if (!modObj?.ports) return scannedPorts;

  const scannedByName = new Map((scannedPorts || []).map((p) => [p.name, p]));
  const result = [];

  for (const [portName, info] of Object.entries(modObj.ports)) {
    const prev = scannedByName.get(portName);
    const width = Array.isArray(info?.bits) ? info.bits.length : (prev?.width || 1);
    const upto = Number(info?.upto) === 1;
    const offset = Number.isFinite(Number(info?.offset)) ? Number(info.offset) : 0;
    const lsb = prev && prev.width === width ? prev.lsb : offset;
    const msb = prev && prev.width === width ? prev.msb : (upto ? offset : offset + width - 1);

    result.push({
      name: portName,
      dir: info?.direction || prev?.dir || 'input',
      width,
      msb: upto ? lsb : msb,
      lsb: upto ? msb : lsb,
      signed: Boolean(info?.signed || prev?.signed)
    });
  }

  return result.length > 0 ? result : scannedPorts;
}

/**
 * Computes Artix-7 (`xc7a35tcpg236-1`) resource utilization from `stat -tech xilinx -json`
 * and/or the synthesized `xc7.json` netlist.
 */
export function computeUtilization(xc7Json, statJson, topPorts = [], userModuleNames = []) {
  const userModSet = new Set(userModuleNames);
  const rawCounts = {};
  let estimatedLc = 0;

  if (statJson?.design?.num_cells_by_type) {
    for (const [k, v] of Object.entries(statJson.design.num_cells_by_type)) {
      const clean = k.replace(/^\\/, '');
      rawCounts[clean] = (rawCounts[clean] || 0) + Number(v || 0);
    }
    estimatedLc = Number(statJson.design.estimated_num_lc || 0);
  } else if (statJson?.modules && Object.keys(statJson.modules).length > 0) {
    for (const mod of Object.values(statJson.modules)) {
      for (const [k, v] of Object.entries(mod?.num_cells_by_type || {})) {
        const clean = k.replace(/^\\/, '');
        rawCounts[clean] = (rawCounts[clean] || 0) + Number(v || 0);
      }
      if (Number(mod?.estimated_num_lc || 0) > estimatedLc) {
        estimatedLc = Number(mod.estimated_num_lc || 0);
      }
    }
  } else if (xc7Json?.modules) {
    for (const mod of Object.values(xc7Json.modules)) {
      for (const cell of Object.values(mod?.cells || {})) {
        const clean = String(cell?.type || '').replace(/^\\/, '');
        if (clean) rawCounts[clean] = (rawCounts[clean] || 0) + 1;
      }
    }
  }

  // Separate Xilinx hardware primitives from hierarchical user submodules
  const primitives = {};
  for (const [cellType, count] of Object.entries(rawCounts)) {
    if (!userModSet.has(cellType) && count > 0) {
      primitives[cellType] = count;
    }
  }

  const countOf = (...names) => names.reduce((acc, n) => acc + (primitives[n] || 0), 0);

  const inv = countOf('INV');
  const lut1 = countOf('LUT1');
  const lut2 = countOf('LUT2');
  const lut3 = countOf('LUT3');
  const lut4 = countOf('LUT4');
  const lut5 = countOf('LUT5');
  const lut6 = countOf('LUT6');
  const lutram = countOf(
    'RAM32X1S', 'RAM64X1S', 'RAM128X1S', 'RAM256X1S',
    'RAM32M', 'RAM64M', 'RAM32X1D', 'RAM64X1D', 'SRL16E', 'SRLC32E'
  );
  const genericLut = countOf('$lut');
  // In Artix-7, INV implements as a 1-input LUT1
  const lut = inv + lut1 + lut2 + lut3 + lut4 + lut5 + lut6 + lutram + genericLut;

  const ff = countOf(
    'FDRE', 'FDSE', 'FDCE', 'FDPE',
    'FDRE_1', 'FDSE_1', 'FDCE_1', 'FDPE_1'
  );
  const latch = countOf('LDCE', 'LDPE', 'LDCE_1', 'LDPE_1', '$_DLATCH_P_', '$_DLATCH_N_');
  const carry4 = countOf('CARRY4');
  const muxf7 = countOf('MUXF7');
  const muxf8 = countOf('MUXF8');
  const bram18 = countOf('RAMB18E1');
  const bram36 = countOf('RAMB36E1');
  const bram = bram36 + Math.ceil(bram18 / 2);
  const dsp = countOf('DSP48E1');
  const bufg = countOf('BUFG', 'BUFGCTRL', 'BUFH', 'BUFMR');
  const mmcm = countOf('MMCME2_BASE', 'MMCME2_ADV', 'PLLE2_BASE', 'PLLE2_ADV');
  const xadc = countOf('XADC');
  const maxMmcm = BASYS3_PART.maxMmcm || 5;

  const padIo = countOf('IBUF', 'OBUF', 'IOBUF', 'OBUFT', 'IBUFDS', 'OBUFDS');
  const portBitCount = expandTopPortBits(topPorts).length;
  const io = padIo > 0 ? padIo : portBitCount;

  const effectiveLut = estimatedLc > 0 ? Math.min(lut, estimatedLc) : lut;
  const slices =
    lut === 0 && ff === 0 ? 0 : Math.max(1, Math.ceil(Math.max(effectiveLut / 4, ff / 8)));

  return {
    lut,
    luts: lut,
    estimatedLc: estimatedLc || lut,
    inv,
    lut1: lut1 + inv,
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
    bram18,
    bram36,
    dsp,
    mmcm,
    xadc,
    io,
    iob: io,
    bufg,
    maxLut: BASYS3_PART.maxLut,
    maxFf: BASYS3_PART.maxFf,
    maxSlices: BASYS3_PART.maxSlices,
    maxBram: BASYS3_PART.maxBram,
    maxDsp: BASYS3_PART.maxDsp,
    maxMmcm,
    maxIo: BASYS3_PART.maxIo,
    lutPct: Number(((lut / BASYS3_PART.maxLut) * 100).toFixed(2)),
    ffPct: Number(((ff / BASYS3_PART.maxFf) * 100).toFixed(2)),
    slicesPct: Number(((slices / BASYS3_PART.maxSlices) * 100).toFixed(2)),
    bramPct: Number(((bram / BASYS3_PART.maxBram) * 100).toFixed(2)),
    dspPct: Number(((dsp / BASYS3_PART.maxDsp) * 100).toFixed(2)),
    mmcmPct: Number(((mmcm / maxMmcm) * 100).toFixed(2)),
    ioPct: Number(((io / BASYS3_PART.maxIo) * 100).toFixed(2)),
    cells: rawCounts,
    primitives
  };
}

/**
 * Combines Yosys `sta` arrival time, `ltp` logic depth, and XDC clock constraints into
 * a Vivado-compatible Artix-7 speed-grade `-1` timing report.
 */
export function computeTiming(logText, parsedXdc, utilization, topModule = '') {
  const clockPeriodNs =
    Number(parsedXdc?.clocks?.[0]?.periodNs) > 0
      ? Number(parsedXdc.clocks[0].periodNs)
      : Number((1000 / BASYS3_PART.clockMhz).toFixed(3));
  const targetClockMhz = Number((1000 / clockPeriodNs).toFixed(3));

  const sta = parseYosysSta(logText, topModule);
  const ltp = parseYosysLtp(logText, topModule);

  // Count logic cell levels along the STA critical path (excluding primary input/output pseudo-hops)
  const staHops = sta.worst?.hops || [];
  const staLogicHops = staHops.filter(
    (h) => h.cellType !== 'INPUT' && h.cellType !== 'OUTPUT' && h.cellType !== 'IBUF' && h.cellType !== 'OBUF'
  ).length;

  let logicLevels = staLogicHops > 0 ? staLogicHops : ltp.maxLength;
  if (logicLevels === 0 && utilization.lut > 0) {
    logicLevels = Math.max(1, Math.ceil(Math.log2(utilization.lut + 1)));
  }

  // Exact STA logic delay in ns (falls back to Artix-7 -1 cell estimate if STA reported 0 on pure wire)
  let logicDelayNs = sta.maxArrivalPs > 0 ? Number((sta.maxArrivalPs / 1000).toFixed(3)) : 0;
  if (logicDelayNs === 0 && (utilization.lut > 0 || utilization.ff > 0)) {
    logicDelayNs = Number((0.303 + logicLevels * 0.24 + utilization.carry4 * 0.055).toFixed(3));
  }

  // Artix-7 -1 post-synth routing interconnect delay estimate (~55% of logic + 75ps/level)
  const routeDelayEstNs =
    logicDelayNs > 0
      ? Number((logicDelayNs * 0.55 + Math.max(1, logicLevels) * 0.075).toFixed(3))
      : 0;

  const totalPathNs = Number((logicDelayNs + routeDelayEstNs).toFixed(3));
  const wns = Number((clockPeriodNs - totalPathNs).toFixed(3));
  const tns =
    wns < 0
      ? Number((wns * Math.max(1, Math.min(utilization.ff || 1, 16))).toFixed(3))
      : 0.0;
  const whs = 0.145;
  const ths = 0.0;
  const fmaxMhz =
    totalPathNs > 0
      ? Number((1000 / Math.max(1.25, totalPathNs)).toFixed(2))
      : 500.0;

  return {
    clockPeriodNs,
    periodNs: clockPeriodNs,
    targetClockMhz,
    targetMhz: targetClockMhz,
    logicDelayNs,
    routeDelayEstNs,
    totalPathNs,
    dataPathDelayNs: totalPathNs,
    criticalPathNs: totalPathNs,
    estimatedDelayNs: totalPathNs,
    wns,
    tns,
    whs,
    ths,
    fmaxMhz,
    logicLevels,
    logicDepth: logicLevels,
    criticalModule: sta.worst?.moduleName || ltp.best?.moduleName || topModule,
    criticalPath: staHops,
    met: wns >= 0 && whs >= 0,
    timingMet: wns >= 0 && whs >= 0
  };
}

/**
 * Computes vectorless Artix-7 xc7a35tcpg236-1 on-chip power and junction temperature.
 */
export function computePower(utilization, clockMhz = BASYS3_PART.clockMhz) {
  const freqScale = Math.max(0.1, Number(clockMhz || 100) / 100);
  const staticW = 0.072;
  const clocksW = Number((((utilization.ff > 0 ? 0.004 : 0.0005) + utilization.ff * 0.00003) * freqScale).toFixed(4));
  const logicW = Number(((utilization.lut * 0.000045 + utilization.carry4 * 0.00003) * freqScale).toFixed(4));
  const signalsW = Number((((utilization.lut + utilization.ff) * 0.000025) * freqScale).toFixed(4));
  const bramDspW = Number(((utilization.bram * 0.008 + utilization.dsp * 0.004) * freqScale).toFixed(4));
  const ioW = Number((utilization.io * 0.0012).toFixed(4));
  const dynamicW = Number((clocksW + logicW + signalsW + bramDspW + ioW).toFixed(3));
  const totalW = Number((staticW + dynamicW).toFixed(3));
  const junctionTempC = Number((25.0 + totalW * 4.8).toFixed(1));

  return {
    staticW,
    dynamicW,
    totalW,
    totalPowerW: totalW,
    clocksW,
    logicW,
    signalsW,
    bramDspW,
    ioW,
    junctionTempC,
    confidence: 'Medium'
  };
}

// ============================================================================
// 6. DESIGN FILE FILTERING & XILINX IP STUB INJECTION
// ============================================================================

function selectDesignFiles(normalizedFiles, requestedTop = '') {
  const hdlFiles = normalizedFiles.filter((f) => isVerilogSourceFile(f));
  const nonSim = hdlFiles.filter((f) => {
    if (f.type === 'sim') {
      if (requestedTop && new RegExp(`\\bmodule\\s+${requestedTop}\\b`).test(stripVerilogComments(f.content))) {
        return true;
      }
      return false;
    }
    return true;
  });
  return nonSim.length > 0 ? nonSim : hdlFiles;
}

function resolveXdcText(normalizedFiles, explicitXdcText = '') {
  const explicit = stripBom(explicitXdcText || '');
  if (explicit.trim()) return explicit;
  return normalizedFiles
    .filter((f) => f.type === 'xdc')
    .map((f) => f.content)
    .join('\n\n');
}

function preserveVivadoDirectives(verilogSource = '') {
  if (!verilogSource || (!/dont_touch/i.test(verilogSource) && !/mark_debug/i.test(verilogSource))) {
    return verilogSource;
  }
  // Map Vivado (* dont_touch = "true" *) and (* mark_debug = "true" *) to include Yosys keep=1
  // strictly on the same line so source line numbers stay 100% intact.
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
  const safeTop = String(topModule || '').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(safeTop)) return [];
  const cmds = [];
  for (const g of generics) {
    if (!g || !/^[A-Za-z_][A-Za-z0-9_$]*$/.test(g.name)) continue;
    const valExpr = formatYosysChparamValue(g.value);
    if (!valExpr) continue;
    cmds.push(`chparam -set ${g.name} ${valExpr} ${safeTop}`);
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

function buildNeededXilinxStubs(analysis) {
  const defined = new Set((analysis?.modules || []).map((m) => m.name));
  const referenced = new Set();
  for (const mod of analysis?.modules || []) {
    for (const inst of mod.instances || []) {
      referenced.add(inst.moduleType);
    }
  }

  const blocks =
    XILINX_IP_STUBS_V.match(/(?:\(\*[^*]*\*\)\s*)*\bmodule\s+[A-Za-z_][A-Za-z0-9_$]*[\s\S]*?\bendmodule\b/g) || [];
  const needed = blocks.filter((blk) => {
    const m = blk.match(/\bmodule\s+([A-Za-z_][A-Za-z0-9_$]*)/);
    if (!m) return false;
    const modName = m[1];
    return referenced.has(modName) && !defined.has(modName);
  });

  return needed.join('\n\n');
}

function buildYosysVirtualInput(designFiles, analysis, { includeGate2Lut = false, dataFiles = [] } = {}) {
  const tree = {};
  const sourcePaths = [];
  const includeDirs = new Set();
  const explicitPaths = new Set();

  for (const file of designFiles) {
    const processed = preserveVivadoDirectives(file.content);
    insertFileIntoTree(tree, file.path, processed);
    explicitPaths.add(file.path.toLowerCase());
    const dir = getDirName(file.path);
    if (dir) includeDirs.add(dir);
    if (file.type !== 'header') {
      sourcePaths.push(file.path);
    }
  }

  // Write all memory/data initialization files (.mem, .hex, .mif, .dat, .coe, .txt) into virtual FS
  // NEVER pass data files to read_verilog!
  const coeCompanions = [];
  for (const df of dataFiles || []) {
    if (!df || !df.path) continue;
    insertFileIntoTree(tree, df.path, df.content);
    explicitPaths.add(df.path.toLowerCase());
    if (getExtName(df.path) === '.coe') {
      const parsedCoe = parseCoeFile(df.content);
      if (parsedCoe.ok && parsedCoe.hexLines.length > 0) {
        coeCompanions.push({
          relHexPath: df.path.replace(/\.coe$/i, '.hex'),
          baseHexPath: getBaseName(df.path).replace(/\.coe$/i, '.hex'),
          hexContent: `${parsedCoe.hexLines.join('\n')}\n`
        });
      }
    }
  }

  // Also expose nested data files at root basename so `$readmemh("rom.hex", mem)` resolves
  // regardless of whether the file lives in `src/rom.hex`, `ip/rom.hex`, or `rom.hex`.
  for (const df of dataFiles || []) {
    if (!df || !df.path) continue;
    const base = getBaseName(df.path);
    if (base && base !== df.path && !explicitPaths.has(base.toLowerCase())) {
      insertFileIntoTree(tree, base, df.content);
      explicitPaths.add(base.toLowerCase());
    }
  }

  // Emit companion `<basename>.hex` files for every valid `.coe` file
  for (const comp of coeCompanions) {
    if (!explicitPaths.has(comp.relHexPath.toLowerCase())) {
      insertFileIntoTree(tree, comp.relHexPath, comp.hexContent);
      explicitPaths.add(comp.relHexPath.toLowerCase());
    }
    if (comp.baseHexPath && !explicitPaths.has(comp.baseHexPath.toLowerCase())) {
      insertFileIntoTree(tree, comp.baseHexPath, comp.hexContent);
      explicitPaths.add(comp.baseHexPath.toLowerCase());
    }
  }

  const stubs = buildNeededXilinxStubs(analysis);
  if (stubs.trim()) {
    insertFileIntoTree(tree, '__xilinx_ip_stubs.v', stubs);
    sourcePaths.push('__xilinx_ip_stubs.v');
  }

  if (includeGate2Lut) {
    insertFileIntoTree(tree, '__gate2lut.v', GATE2LUT_TECHMAP_V);
  }

  const incFlags = [...includeDirs].map((d) => `-I${d}`).join(' ');
  const readCmd = `read_verilog -sv ${incFlags ? `${incFlags} ` : ''}${sourcePaths.join(' ')}`;

  return { tree, sourcePaths, readCmd };
}

// ============================================================================
// 7. PUBLIC API: runLinter & runFullSynthesis
// ============================================================================

/**
 * Runs Verilog/SystemVerilog syntax, hierarchy, and RTL lint checks.
 * Uses backend `/api/lint` if available and preferred; otherwise executes `@yowasp/yosys` WASM locally.
 *
 * @param {Array|object} files
 * @param {object} [options={}]
 * @returns {Promise<{ ok: boolean, topModule: string, analysis: object, messages: Array, log: string }>}
 */
export async function runLinter(files = [], options = {}) {
  const normalized = normalizeFiles(files);
  const requestedTop = stripBom(options.topModule || '').trim();
  const designFiles = selectDesignFiles(normalized, requestedTop);
  const analysis = analyzeVerilogSources(designFiles);
  const topModule = requestedTop || analysis.topModule || 'top';

  if (designFiles.length === 0) {
    const msg = {
      id: 'Synth 8-100',
      code: 'Synth 8-100',
      severity: 'ERROR',
      category: 'Lint',
      file: normalized[0]?.path || 'design.v',
      line: 1,
      message: 'No Verilog/SystemVerilog design files found to lint.'
    };
    return {
      ok: false,
      topModule,
      analysis,
      messages: [msg],
      log: `ERROR: ${msg.message}`
    };
  }

  // Optional backend fast-path in browser
  if (options.preferBackend !== false && !options.forceLocalWasm) {
    const backend = await detectBackend();
    if (backend.available) {
      try {
        const res = await fetch('/api/lint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ files: normalized, topModule })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data.ok === 'boolean') {
            return {
              ok: data.ok,
              topModule: data.topModule || topModule,
              analysis: data.analysis || analysis,
              messages: Array.isArray(data.messages) ? data.messages : [],
              log: String(data.log || '')
            };
          }
        }
      } catch {
        // Fall through seamlessly to local WASM linter
      }
    }
  }

  const dataFiles = normalized.filter((f) => f.type === 'data');
  const { tree, readCmd } = buildYosysVirtualInput(designFiles, analysis, {
    includeGate2Lut: false,
    dataFiles
  });
  const lintScript = [
    readCmd,
    `hierarchy -check -top ${topModule}`,
    'proc',
    'check'
  ].join('; ');

  const run = await execYosysWasm(lintScript, tree, options.onProgress);
  const fullLog = `${run.stdout}\n${run.stderr}`.trim();
  const messages = parseYosysLog(fullLog);

  if (!run.ok && !messages.some((m) => m.severity === 'ERROR')) {
    messages.push({
      id: 'Synth 8-999',
      code: 'Synth 8-999',
      severity: 'ERROR',
      category: 'Lint',
      file: designFiles[0]?.path,
      line: 1,
      message: run.stderr.trim() || `Yosys linter exited with status ${run.code}.`
    });
  }

  return {
    ok: run.ok && !messages.some((m) => m.severity === 'ERROR'),
    topModule,
    analysis,
    messages,
    log: fullLog
  };
}

/**
 * Runs full Artix-7 (`xc7a35tcpg236-1`) synthesis, RTL elaboration, gate-level simulation netlist
 * generation, Static Timing Analysis (`sta` + `ltp`), Power estimation, and Vivado DRC checks.
 *
 * Uses `/api/synthesize` in browser when backend is online (unless `preferBackend: false` or
 * `forceLocalWasm: true`), otherwise executes `@yowasp/yosys` WASM directly in-process.
 *
 * @param {Array|object} files
 * @param {string} [xdcText='']
 * @param {object} [options={}]
 */
export async function runFullSynthesis(files = [], xdcText = '', options = {}) {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsedMs = () =>
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime);

  const normalized = normalizeFiles(files);
  const resolvedXdc = resolveXdcText(normalized, xdcText);
  const requestedTop = stripBom(options.topModule || '').trim();
  const designFiles = selectDesignFiles(normalized, requestedTop);
  const analysis = analyzeVerilogSources(designFiles);
  const topModule = requestedTop || analysis.topModule || 'top';

  if (designFiles.length === 0) {
    const errMsg = {
      id: 'Synth 8-100',
      code: 'Synth 8-100',
      severity: 'ERROR',
      category: 'Synthesis',
      file: normalized[0]?.path || 'design.v',
      line: 1,
      message: 'No synthesizable Verilog/SystemVerilog source files provided.'
    };
    return {
      ok: false,
      engine: 'yowasp-yosys-wasm',
      topModule,
      topPorts: [],
      hierarchy: analysis.hierarchy || null,
      rtlJson: null,
      xc7Json: null,
      simJson: null,
      utilization: null,
      timing: null,
      power: null,
      drc: [],
      messages: [errMsg],
      log: `ERROR: ${errMsg.message}`,
      durationMs: elapsedMs()
    };
  }

  // Optional backend fast-path in browser
  if (options.preferBackend !== false && !options.forceLocalWasm) {
    const backend = await detectBackend();
    if (backend.available) {
      try {
        if (typeof options.onProgress === 'function') {
          options.onProgress({
            stage: 'synthesis',
            engine: 'backend-api',
            message: `Submitting '${topModule}' to backend synthesis toolchain...`
          });
        }
        const res = await fetch('/api/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: normalized,
            xdcText: resolvedXdc,
            topModule,
            settings: options.settings || undefined
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data.ok === 'boolean') {
            return data;
          }
        }
      } catch {
        // Fall through seamlessly to in-browser @yowasp/yosys WASM
      }
    }
  }

  if (typeof options.onProgress === 'function') {
    options.onProgress({
      stage: 'synthesis',
      engine: 'yowasp-yosys-wasm',
      message: `Running @yowasp/yosys Artix-7 XC7 synthesis for '${topModule}' (${BASYS3_PART.part})...`
    });
  }

  const dataFiles = normalized.filter((f) => f.type === 'data');
  const synthSettings = normalizeSynthSettings(options.settings);
  const chparamCmds = buildChparamCommands(synthSettings.generics, topModule);
  const extraSynthFlags = buildSynthXilinxFlags(synthSettings);
  const synthFlagStr = extraSynthFlags ? ` ${extraSynthFlags}` : '';

  const { tree, readCmd } = buildYosysVirtualInput(designFiles, analysis, {
    includeGate2Lut: true,
    dataFiles
  });

  // Single-invocation 3-pass pipeline (RTL JSON + SIM JSON + Artix-7 XC7 + LTP + STA + STAT JSON)
  const fullScript = [
    // Parse sources once, apply top-level generic/parameter overrides, and save clean AST/RTLIL snapshot
    readCmd,
    ...chparamCmds,
    'design -save __src',

    // Pass 1: Elaborated RTL Schematic JSON
    `hierarchy -check -top ${topModule}`,
    'proc',
    'opt_expr',
    'opt_clean',
    'check',
    'write_json rtl.json',

    // Pass 2: Flattened Gate-Level Simulation Netlist JSON
    'design -load __src',
    `hierarchy -check -top ${topModule}`,
    'proc',
    'flatten',
    'opt_expr',
    'opt_clean',
    'memory_dff',
    'memory_collect',
    'opt -fast',
    'tribuf',
    'simplemap',
    'opt_clean',
    'write_json sim.json',

    // Pass 3: Verified In-Process Artix-7 XC7 Synthesis + LTP + STA + Utilization + JSON
    'design -load __src',
    `synth_xilinx -family xc7 -top ${topModule}${synthFlagStr} -run :map_luts`,
    'simplemap',
    'techmap -map __gate2lut.v',
    'opt_lut',
    'clean',
    'techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=6',
    'xilinx_dffopt',
    'opt_lut_ins -tech xilinx',
    'ltp',
    'sta',
    `synth_xilinx -family xc7 -top ${topModule}${synthFlagStr} -run finalize:edif`,
    'tee -o stat.json stat -tech xilinx -json',
    'write_json xc7.json'
  ].join('; ');

  const run = await execYosysWasm(fullScript, tree, options.onProgress);
  const fullLog = `${run.stdout}\n${run.stderr}`.trim();
  const logMessages = parseYosysLog(fullLog);

  if (!run.ok) {
    if (!logMessages.some((m) => m.severity === 'ERROR')) {
      logMessages.push({
        id: 'Synth 8-999',
        code: 'Synth 8-999',
        severity: 'ERROR',
        category: 'Synthesis',
        file: designFiles[0]?.path,
        line: 1,
        message: run.stderr.trim() || `Yosys synthesis exited with code ${run.code}.`
      });
    }
    return {
      ok: false,
      engine: 'yowasp-yosys-wasm',
      topModule,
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
      durationMs: elapsedMs()
    };
  }

  const rtlRaw = readTextFromTree(run.files, 'rtl.json');
  const simRaw = readTextFromTree(run.files, 'sim.json');
  const xc7Raw = readTextFromTree(run.files, 'xc7.json');
  const statRaw = readTextFromTree(run.files, 'stat.json');

  let rtlJson = null;
  let simJson = null;
  let xc7Json = null;
  let statJson = null;

  try {
    rtlJson = rtlRaw ? JSON.parse(rtlRaw) : null;
    simJson = simRaw ? JSON.parse(simRaw) : null;
    const rawXc7 = xc7Raw ? JSON.parse(xc7Raw) : null;
    const userModuleNames = (analysis.modules || []).map((m) => m.name);
    xc7Json = pruneBlackboxModules(rawXc7, userModuleNames);
    statJson = statRaw ? JSON.parse(statRaw) : null;
  } catch (parseErr) {
    logMessages.push({
      id: 'Synth 8-998',
      code: 'Synth 8-998',
      severity: 'ERROR',
      category: 'Synthesis',
      message: `Failed to parse Yosys JSON netlist output: ${parseErr?.message || parseErr}`
    });
    return {
      ok: false,
      engine: 'yowasp-yosys-wasm',
      topModule,
      topPorts: [],
      hierarchy: analysis.hierarchy || null,
      rtlJson,
      xc7Json,
      simJson,
      utilization: null,
      timing: null,
      power: null,
      drc: [],
      messages: logMessages,
      log: fullLog,
      durationMs: elapsedMs()
    };
  }

  const topMeta = (analysis.modules || []).find((m) => m.name === topModule);
  const topPorts = enrichTopPorts(topMeta?.ports || [], rtlJson, topModule);
  const userModuleNames = (analysis.modules || []).map((m) => m.name);

  const parsedXdc = parseXdc(resolvedXdc, topPorts);
  const utilization = computeUtilization(xc7Json, statJson, topPorts, userModuleNames);
  const timing = computeTiming(fullLog, parsedXdc, utilization, topModule);
  const power = computePower(utilization, timing.targetClockMhz);
  const drc = runVivadoDrc(topPorts, parsedXdc, {
    ...utilization,
    ff: utilization.ff,
    latch: utilization.latch
  });

  const xdcWarnings = (parsedXdc.syntaxWarnings || []).map((w) => ({
    id: w.code || 'Vivado 12-584',
    code: w.code || 'Vivado 12-584',
    severity: w.severity || 'WARNING',
    category: 'Constraints',
    line: w.line,
    message: w.message
  }));

  const drcMessages = drc.map((d) => ({
    ...d,
    code: d.id || d.code || 'DRC-1'
  }));

  const messages = [...logMessages, ...xdcWarnings, ...drcMessages];

  return {
    ok: true,
    engine: 'yowasp-yosys-wasm',
    topModule,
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
    durationMs: elapsedMs()
  };
}

// ============================================================================
// 8. POST-SYNTHESIS & POST-IMPLEMENTATION STRUCTURAL VERILOG NETLIST EMITTER
// ============================================================================

const ARTIX7_CELL_DELAYS_NS = Object.freeze({
  LUT1: 0.124,
  LUT2: 0.124,
  LUT3: 0.124,
  LUT4: 0.124,
  LUT5: 0.124,
  LUT6: 0.124,
  INV: 0.124,
  FDRE: 0.456,
  FDCE: 0.456,
  FDPE: 0.456,
  FDSE: 0.456,
  FDRE_1: 0.456,
  FDCE_1: 0.456,
  FDPE_1: 0.456,
  FDSE_1: 0.456,
  LDCE: 0.480,
  LDPE: 0.480,
  CARRY4: 0.114,
  MUXF7: 0.217,
  MUXF8: 0.244,
  IBUF: 0.950,
  IBUFDS: 0.980,
  OBUF: 2.650,
  OBUFT: 2.680,
  IOBUF: 2.650,
  BUFG: 0.096,
  BUFGCTRL: 0.096,
  RAMB18E1: 1.850,
  RAMB36E1: 1.920,
  DSP48E1: 2.120,
  VCC: 0.0,
  GND: 0.0
});

const KNOWN_INTEGER_CELL_PARAMS = new Set([
  'READ_WIDTH_A', 'READ_WIDTH_B', 'WRITE_WIDTH_A', 'WRITE_WIDTH_B',
  'DOA_REG', 'DOB_REG', 'AREG', 'BREG', 'CREG', 'DREG', 'MREG', 'PREG',
  'ACASCREG', 'ADREG', 'ALUMODEREG', 'BCASCREG', 'CARRYINREG',
  'CARRYINSELREG', 'INMODEREG', 'OPMODEREG', 'DATA_WIDTH', 'ADDR_WIDTH',
  'DIVCLK_DIVIDE', 'CLKOUT1_DIVIDE', 'CLKOUT2_DIVIDE', 'CLKOUT3_DIVIDE',
  'CLKOUT4_DIVIDE', 'CLKOUT5_DIVIDE', 'CLKOUT6_DIVIDE', 'IDELAY_VALUE',
  'NUM_CE', 'TRISTATE_WIDTH', 'DRIVE'
]);

const KNOWN_CELL_OUTPUT_PINS = Object.freeze({
  LUT1: ['O'],
  LUT2: ['O'],
  LUT3: ['O'],
  LUT4: ['O'],
  LUT5: ['O'],
  LUT6: ['O'],
  INV: ['O'],
  FDRE: ['Q'],
  FDCE: ['Q'],
  FDPE: ['Q'],
  FDSE: ['Q'],
  FDRE_1: ['Q'],
  FDCE_1: ['Q'],
  FDPE_1: ['Q'],
  FDSE_1: ['Q'],
  LDCE: ['Q'],
  LDPE: ['Q'],
  CARRY4: ['CO', 'O'],
  MUXF7: ['O'],
  MUXF8: ['O'],
  IBUF: ['O'],
  IBUFDS: ['O'],
  OBUF: ['O'],
  OBUFT: ['O'],
  IOBUF: ['O'],
  BUFG: ['O'],
  BUFGCTRL: ['O'],
  VCC: ['P'],
  GND: ['G'],
  RAMB18E1: ['DOADO', 'DOBDO', 'DOPADOP', 'DOPBDOP'],
  RAMB36E1: ['DOADO', 'DOBDO', 'DOPADOP', 'DOPBDOP', 'CASCADEOUTA', 'CASCADEOUTB', 'DBITERR', 'SBITERR', 'ECCPARITY', 'RDADDRECC'],
  DSP48E1: ['P', 'PCOUT', 'ACOUT', 'BCOUT', 'CARRYCASCOUT', 'CARRYOUT', 'MULTSIGNOUT', 'OVERFLOW', 'PATTERNBDETECT', 'PATTERNDETECT', 'UNDERFLOW']
});

function sanitizeNetlistId(rawName, fallback = 'sig') {
  let clean = String(rawName || '')
    .replace(/^\\/, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!clean) clean = fallback;
  if (/^\d/.test(clean)) clean = `_${clean}`;
  if (clean.length > 48) clean = clean.slice(0, 48).replace(/_+$/g, '') || fallback;
  return clean;
}

function formatYosysCellParam(paramName, rawVal) {
  if (typeof rawVal === 'number') {
    return Number.isFinite(rawVal) ? String(rawVal) : '0';
  }
  if (typeof rawVal !== 'string') {
    return String(rawVal ?? '0');
  }

  // Yosys JSON appends a single trailing space to ASCII strings that happen to consist solely of [01xz]
  if (rawVal.length > 1 && rawVal.endsWith(' ') && /^[01xzXZ]+ $/.test(rawVal)) {
    const unescaped = rawVal.slice(0, -1).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `"${unescaped}"`;
  }

  // Binary bit-vector parameter from Yosys JSON (e.g. "0001", "00000000000000000000000000000001")
  if (rawVal.length > 0 && /^[01xzXZ]+$/.test(rawVal)) {
    const width = rawVal.length;
    const lower = rawVal.toLowerCase();
    if (lower.includes('x') || lower.includes('z')) {
      return `${width}'b${lower}`;
    }
    if (width === 1) {
      return `1'b${lower}`;
    }
    const bigVal = BigInt(`0b${lower}`);
    if (KNOWN_INTEGER_CELL_PARAMS.has(paramName) && width <= 32) {
      return bigVal.toString(10);
    }
    const hexDigits = Math.ceil(width / 4);
    const hexStr = bigVal.toString(16).toUpperCase().padStart(hexDigits, '0');
    return `${width}'h${hexStr}`;
  }

  // Plain ASCII string parameter (e.g. "RAM_MODE", "OPTIMIZED", "SYNC")
  const escaped = rawVal.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function formatBitToken(bit, inoutBitMap) {
  if (typeof bit === 'number') {
    if (inoutBitMap && inoutBitMap.has(bit)) {
      return inoutBitMap.get(bit);
    }
    return `n_${bit}`;
  }
  const s = String(bit || '0').toLowerCase();
  if (s === '1') return "1'b1";
  if (s === 'x') return "1'bx";
  if (s === 'z') return "1'bz";
  return "1'b0";
}

function formatBitExpr(bits = [], inoutBitMap = null, overrideByBit = null) {
  if (!Array.isArray(bits) || bits.length === 0) return null;
  const resolveOne = (b) => {
    if (typeof b === 'number' && overrideByBit && overrideByBit.has(b)) {
      return overrideByBit.get(b);
    }
    return formatBitToken(b, inoutBitMap);
  };
  if (bits.length === 1) {
    return resolveOne(bits[0]);
  }
  // Yosys JSON bit arrays are LSB-first; Verilog concatenations are MSB-first
  const msbFirst = [];
  for (let i = bits.length - 1; i >= 0; i--) {
    msbFirst.push(resolveOne(bits[i]));
  }
  return `{${msbFirst.join(', ')}}`;
}

function isCellOutputPin(cellType, pinName, portDirections = null) {
  if (portDirections && typeof portDirections[pinName] === 'string') {
    return portDirections[pinName].toLowerCase() === 'output';
  }
  const known = KNOWN_CELL_OUTPUT_PINS[cellType];
  if (known) return known.includes(pinName);
  return /^(O|Q|Y|CO|P|G|DO|DOADO|DOBDO|CLKOUT\d*B?|CLKFBOUTB?|LOCKED|DRDY|DATAOUT)$/i.test(pinName);
}

/**
 * Generates clean, compilable IEEE-1364 structural Verilog using AMD/Xilinx 7-Series UNISIM
 * primitives from a Yosys Artix-7 (`xc7.json`) netlist.
 *
 * When `includeTimingDelays` is true, prepends `` `timescale 1ns / 1ps `` and attaches
 * `#(<delayNs>)` delay annotations on cell-output nets and primary outputs using placed/routed
 * delays from `implResult` (or realistic Artix-7 speed grade `-1` LUT/FF/IOB defaults).
 *
 * @param {object} xc7Json
 * @param {string} [topModule='']
 * @param {{ implResult?: object|null, includeTimingDelays?: boolean }} [options={}]
 * @returns {string}
 */
export function generateVerilogNetlistFromYosysJson(
  xc7Json,
  topModule = '',
  { implResult = null, includeTimingDelays = false } = {}
) {
  const modulesMap = xc7Json?.modules && typeof xc7Json.modules === 'object' ? xc7Json.modules : {};
  const allModNames = Object.keys(modulesMap);
  if (allModNames.length === 0) {
    return '// Empty Yosys XC7 netlist\n';
  }

  // Filter out any blackbox/whitebox library modules
  const nonBoxNames = allModNames.filter((name) => {
    const attrs = modulesMap[name]?.attributes || {};
    const isBox =
      attrs.blackbox === 1 ||
      attrs.blackbox === '1' ||
      attrs.blackbox === '00000000000000000000000000000001' ||
      attrs.whitebox === 1 ||
      attrs.whitebox === '1' ||
      attrs.whitebox === '00000000000000000000000000000001';
    return !isBox;
  });

  const targetNames = nonBoxNames.length > 0 ? nonBoxNames : allModNames;
  const resolvedTop =
    topModule && modulesMap[topModule]
      ? topModule
      : (targetNames.find((n) => {
          const attrs = modulesMap[n]?.attributes || {};
          return attrs.top === 1 || attrs.top === '1' || attrs.top === '00000000000000000000000000000001';
        }) || targetNames[0]);

  // Order submodules first, topModule last
  const orderedModNames = [
    ...targetNames.filter((n) => n !== resolvedTop),
    ...(modulesMap[resolvedTop] ? [resolvedTop] : [])
  ];

  // Build route delay & cell placement lookup tables from implResult (if provided)
  const routeDelayByBit = new Map();
  if (implResult && Array.isArray(implResult.routes)) {
    for (const r of implResult.routes) {
      if (r && r.netId !== undefined && Number.isFinite(Number(r.routeDelayNs))) {
        routeDelayByBit.set(Number(r.netId), Number(r.routeDelayNs));
      }
    }
  }
  const placementByCell = implResult?.cellPlacementsByName || {};

  const outLines = [];
  outLines.push('// ============================================================================');
  outLines.push('// WEBverilog.FPGA — AMD Artix-7 (xc7a35tcpg236-1) Structural Verilog Netlist');
  outLines.push(`// Top Module   : ${resolvedTop}`);
  outLines.push(
    `// Netlist Type : ${includeTimingDelays ? 'Post-Implementation Timing Netlist' : 'Post-Synthesis Functional Netlist'}`
  );
  outLines.push('// Primitives   : Xilinx 7-Series UNISIM (LUT1..LUT6, FDRE/FDCE/FDPE/FDSE, CARRY4, MUXF7/8, IBUF/OBUF/BUFG)');
  outLines.push('// ============================================================================');
  if (includeTimingDelays) {
    outLines.push('`timescale 1ns / 1ps');
  }
  outLines.push('');

  for (const modName of orderedModNames) {
    const mod = modulesMap[modName];
    if (!mod || typeof mod !== 'object') continue;

    const cleanModName = sanitizeNetlistId(modName, 'top');
    const portEntries = Object.entries(mod.ports || {});
    const cellEntries = Object.entries(mod.cells || {});

    // 1. Collect port descriptors and inout direct bit map
    const portDecls = [];
    const inoutBitMap = new Map();
    const inputAssigns = [];
    const outputAssigns = [];
    const allNumericBits = new Set();

    for (const [rawPortName, pInfo] of portEntries) {
      const pName = sanitizeNetlistId(rawPortName, 'port');
      const dir = ['input', 'output', 'inout'].includes(pInfo?.direction) ? pInfo.direction : 'input';
      const bits = Array.isArray(pInfo?.bits) ? pInfo.bits : [];
      const width = Math.max(1, bits.length);
      const offset = Number.isFinite(Number(pInfo?.offset)) ? Number(pInfo.offset) : 0;
      const upto = Number(pInfo?.upto) === 1;
      const msb = upto ? offset : offset + width - 1;
      const lsb = upto ? offset + width - 1 : offset;
      const signedKw = pInfo?.signed ? 'signed ' : '';
      const rangeStr = width > 1 ? `[${msb}:${lsb}] ` : '';

      portDecls.push(`  ${dir.padEnd(6, ' ')} wire ${signedKw}${rangeStr}${pName}`);

      for (let k = 0; k < bits.length; k++) {
        const bit = bits[k];
        const bitIdx = upto ? offset + width - 1 - k : offset + k;
        const portBitExpr = width > 1 ? `${pName}[${bitIdx}]` : pName;

        if (dir === 'inout' && typeof bit === 'number') {
          inoutBitMap.set(bit, portBitExpr);
        } else if (dir === 'input' && typeof bit === 'number') {
          allNumericBits.add(bit);
          inputAssigns.push({ bit, portBitExpr });
        } else if (dir === 'output') {
          if (typeof bit === 'number') allNumericBits.add(bit);
          outputAssigns.push({ bit, portBitExpr });
        }
      }
    }

    // 2. Collect all internal numeric bit IDs across all cells
    for (const [, cell] of cellEntries) {
      for (const bits of Object.values(cell?.connections || {})) {
        if (!Array.isArray(bits)) continue;
        for (const b of bits) {
          if (typeof b === 'number' && !inoutBitMap.has(b)) {
            allNumericBits.add(b);
          }
        }
      }
    }

    // Emit module header
    if (portDecls.length > 0) {
      outLines.push(`module ${cleanModName} (`);
      outLines.push(portDecls.join(',\n'));
      outLines.push(');');
    } else {
      outLines.push(`module ${cleanModName};`);
    }

    // Emit internal net wire declarations
    const sortedBits = [...allNumericBits].sort((a, b) => a - b);
    if (sortedBits.length > 0) {
      outLines.push('  // Internal structural nets');
      for (let i = 0; i < sortedBits.length; i += 10) {
        const chunk = sortedBits.slice(i, i + 10).map((b) => `n_${b}`).join(', ');
        outLines.push(`  wire ${chunk};`);
      }
      outLines.push('');
    }

    // Emit primary input -> internal net assignments (deduplicated per internal bit)
    const assignedInputBits = new Set();
    if (inputAssigns.length > 0) {
      outLines.push('  // Primary input net connections');
      for (const item of inputAssigns) {
        if (assignedInputBits.has(item.bit)) continue;
        assignedInputBits.add(item.bit);
        outLines.push(`  assign n_${item.bit} = ${item.portBitExpr};`);
      }
      outLines.push('');
    }

    // 3. Emit structural cell instances
    const usedInstNames = new Set();
    const timingDriverWires = [];
    const timingDelayAssigns = [];
    const cellInstLines = [];
    let cellIdx = 0;

    for (const [rawCellName, cell] of cellEntries) {
      const cellType = String(cell?.type || '').replace(/^\\/, '');
      if (!cellType) continue;

      const baseClean = sanitizeNetlistId(rawCellName, cellType.toLowerCase());
      let instName = `u_${cellIdx}_${baseClean}`;
      while (usedInstNames.has(instName)) {
        instName = `${instName}_${cellIdx}`;
      }
      usedInstNames.add(instName);
      cellIdx += 1;

      const params = cell?.parameters || {};
      const paramEntries = Object.entries(params).filter(([k]) => !k.startsWith('$'));
      const conns = cell?.connections || {};
      const portDirs = cell?.port_directions || null;

      // Optional timing annotation: create pre-delay driver wires for non-constant cell output bits
      const drvOverride = new Map();
      const baseCellDelayNs = Object.prototype.hasOwnProperty.call(ARTIX7_CELL_DELAYS_NS, cellType)
        ? ARTIX7_CELL_DELAYS_NS[cellType]
        : 0.150;

      if (includeTimingDelays && cellType !== 'VCC' && cellType !== 'GND') {
        for (const [pinName, bits] of Object.entries(conns)) {
          if (!Array.isArray(bits) || bits.length === 0) continue;
          if (!isCellOutputPin(cellType, pinName, portDirs)) continue;
          for (const b of bits) {
            if (typeof b !== 'number' || inoutBitMap.has(b) || drvOverride.has(b)) continue;
            const drvName = `n_${b}_drv_${cellIdx}`;
            drvOverride.set(b, drvName);
            timingDriverWires.push(drvName);
            const routeNs = routeDelayByBit.has(b) ? routeDelayByBit.get(b) : 0.180;
            const totalNs = Number((baseCellDelayNs + routeNs).toFixed(3));
            timingDelayAssigns.push(
              `  assign #(${totalNs.toFixed(3)}) n_${b} = ${drvName}; // ${cellType} (${baseCellDelayNs.toFixed(3)}ns) + route (${routeNs.toFixed(3)}ns)`
            );
          }
        }
      }

      // Format placement comment if available from implResult
      const placed =
        placementByCell[rawCellName] ||
        placementByCell[rawCellName.replace(/^\\/, '')] ||
        null;
      const locComment = placed?.loc
        ? ` // LOC=${placed.loc}${placed.bel ? ` BEL=${placed.bel}` : ''}`
        : '';

      // Format parameter list
      let paramBlock = '';
      if (paramEntries.length > 0) {
        const formattedParams = paramEntries.map(
          ([pKey, pVal]) => `    .${sanitizeNetlistId(pKey, 'P')}(${formatYosysCellParam(pKey, pVal)})`
        );
        paramBlock = ` #(\n${formattedParams.join(',\n')}\n  )`;
      }

      // Format port connection list
      const connLines = [];
      for (const [pinName, bits] of Object.entries(conns)) {
        if (!Array.isArray(bits) || bits.length === 0) continue;
        const isOut = isCellOutputPin(cellType, pinName, portDirs);
        const expr = formatBitExpr(bits, inoutBitMap, isOut ? drvOverride : null);
        if (expr) {
          connLines.push(`    .${sanitizeNetlistId(pinName, 'P')}(${expr})`);
        }
      }

      cellInstLines.push(`  ${cellType}${paramBlock} ${instName} (${locComment}`);
      cellInstLines.push(connLines.join(',\n'));
      cellInstLines.push('  );');
      cellInstLines.push('');
    }

    if (timingDriverWires.length > 0) {
      outLines.push('  // Post-implementation timing driver wires');
      for (let i = 0; i < timingDriverWires.length; i += 8) {
        outLines.push(`  wire ${timingDriverWires.slice(i, i + 8).join(', ')};`);
      }
      outLines.push('');
    }

    if (cellInstLines.length > 0) {
      outLines.push('  // Artix-7 UNISIM primitive cell instances');
      outLines.push(...cellInstLines);
    }

    if (timingDelayAssigns.length > 0) {
      outLines.push('  // Post-implementation cell + interconnect timing delay annotations (ns)');
      outLines.push(...timingDelayAssigns);
      outLines.push('');
    }

    // Emit internal net -> primary output assignments
    if (outputAssigns.length > 0) {
      outLines.push('  // Primary output net connections');
      for (const item of outputAssigns) {
        const rhs = formatBitToken(item.bit, inoutBitMap);
        if (includeTimingDelays && typeof item.bit === 'number') {
          const outRouteNs = routeDelayByBit.has(item.bit) ? routeDelayByBit.get(item.bit) : 0.120;
          outLines.push(`  assign #(${outRouteNs.toFixed(3)}) ${item.portBitExpr} = ${rhs};`);
        } else {
          outLines.push(`  assign ${item.portBitExpr} = ${rhs};`);
        }
      }
    }

    outLines.push('endmodule');
    outLines.push('');
  }

  return outLines.join('\n');
}
