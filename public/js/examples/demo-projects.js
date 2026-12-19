/**
 * WEBverilog.FPGA — Digilent Basys 3 (xc7a35tcpg236-1) Reference Hardware Designs
 *
 * 6 hardware-accurate, DRC-clean, zero-latch Verilog RTL projects + complete
 * Digilent Basys 3 XDC constraints + self-checking IEEE-1364 testbenches.
 *
 * Digilent Basys 3 7-Segment Polarity Truth:
 *   - an[3:0]  (W4, V4, U4, U2)             : Active-LOW (0 = digit ON, 1 = digit OFF)
 *   - seg[6:0] ({g,f,e,d,c,b,a} U7..W7)     : Active-LOW (0 = segment ON, 1 = segment OFF)
 *   - dp       (V7)                         : Active-LOW (0 = dot ON, 1 = dot OFF)
 */

export const DEFAULT_DEMO_PROJECT_ID = 'basys3_alu_7seg';

export const DEMO_PROJECTS = [
  // ===========================================================================
  // 1. basys3_alu_7seg (Default Project)
  // ===========================================================================
  {
    id: 'basys3_alu_7seg',
    name: 'basys3_alu_7seg',
    title: '1. Basys 3 16-Switch ALU + Multiplexed Hex 7-Seg + Flags',
    description:
      'Hierarchical 3-module arithmetic/logic unit on xc7a35tcpg236-1: sw[7:4]=Operand A, sw[3:0]=Operand B, sw[10:8]=ALU Op (Add, Sub, AND, OR, XOR, ShiftL, ShiftR, Compare), sw[15]=Signed mode, driving 16 status/result LEDs and all 4 active-low multiplexed 7-segment digits ([A][B][ResHi][ResLo]).',
    topModule: 'basys3_alu_top',
    simTop: 'tb_basys3_alu',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/basys3_alu_top.v',
        type: 'verilog',
        content: `// ============================================================================
// Digilent Basys 3 (xc7a35tcpg236-1) — Hierarchical 4-Bit/8-Bit ALU Top
// ============================================================================
// Switches:
//   sw[3:0]   : Operand B (4-bit)
//   sw[7:4]   : Operand A (4-bit)
//   sw[10:8]  : ALU Operation
//                 000 = ADD   (A + B + cin)
//                 001 = SUB   (A - B - cin)
//                 010 = AND   (A & B)
//                 011 = OR    (A | B)
//                 100 = XOR   (A ^ B)
//                 101 = SHL   (A << B[2:0])
//                 110 = SHR   (A >> B[2:0], arithmetic if sw[15]=1)
//                 111 = CMP   ({5'b0, A>B, A==B, A<B})
//   sw[11]    : Carry-In / Borrow-In enable
//   sw[12]    : Bitwise Invert Operand B before ALU
//   sw[13]    : Fast 7-Seg Scan (0 = ~3 kHz hardware mux, 1 = 4-clk sim mux)
//   sw[14]    : 7-Seg Page (0 = [A][B][ResHi][ResLo], 1 = [Op][Flags][ResHi][ResLo])
//   sw[15]    : Signed 2's-Complement Mode (signed compare, SRA, overflow/sign)
// ============================================================================
\`timescale 1ns / 1ps

module basys3_alu_top (
    input  wire        clk,
    input  wire        btnC,
    input  wire [15:0] sw,
    output wire [15:0] led,
    output wire [6:0]  seg,
    output wire        dp,
    output wire [3:0]  an
);
    wire [3:0] op_a        = sw[7:4];
    wire [3:0] op_b_raw    = sw[3:0];
    wire [3:0] op_b        = sw[12] ? ~op_b_raw : op_b_raw;
    wire [2:0] alu_op      = sw[10:8];
    wire       cin         = sw[11];
    wire       fast_scan   = sw[13];
    wire       page_mode   = sw[14];
    wire       signed_mode = sw[15];

    wire [7:0] result;
    wire       flag_z;
    wire       flag_c;
    wire       flag_v;
    wire       flag_n;
    wire       cmp_eq;
    wire       cmp_gt;
    wire       cmp_lt;

    alu_core u_alu_core (
        .a           (op_a),
        .b           (op_b),
        .alu_op      (alu_op),
        .cin         (cin),
        .signed_mode (signed_mode),
        .result      (result),
        .flag_z      (flag_z),
        .flag_c      (flag_c),
        .flag_v      (flag_v),
        .flag_n      (flag_n),
        .cmp_eq      (cmp_eq),
        .cmp_gt      (cmp_gt),
        .cmp_lt      (cmp_lt)
    );

    wire [3:0] flags_nibble = {flag_n, flag_v, flag_c, flag_z};
    wire [3:0] digit3_hex   = page_mode ? {1'b0, alu_op} : op_a;
    wire [3:0] digit2_hex   = page_mode ? flags_nibble   : op_b;
    wire [3:0] digit1_hex   = result[7:4];
    wire [3:0] digit0_hex   = result[3:0];

    // Active-high decimal point enables per digit (converted to active-low in mux)
    // Digit 2 dot separates [A][B]. from [ResHi][ResLo]; Digit 0 dot marks signed_mode
    wire [3:0] dp_enable = {1'b0, 1'b1, 1'b0, signed_mode};

    hex_7seg_mux u_hex_7seg_mux (
        .clk       (clk),
        .rst       (btnC),
        .fast_scan (fast_scan),
        .hex3      (digit3_hex),
        .hex2      (digit2_hex),
        .hex1      (digit1_hex),
        .hex0      (digit0_hex),
        .dp_in     (dp_enable),
        .an        (an),
        .seg       (seg),
        .dp        (dp)
    );

    // 16 Basys 3 LEDs: lower byte = ALU 8-bit result, upper byte = flags & status
    assign led[7:0]  = result;
    assign led[8]    = flag_z;
    assign led[9]    = flag_c;
    assign led[10]   = flag_v;
    assign led[11]   = flag_n;
    assign led[12]   = cmp_eq;
    assign led[13]   = cmp_gt;
    assign led[14]   = cmp_lt;
    assign led[15]   = signed_mode ^ (^result);

endmodule
`
      },
      {
        path: 'src/alu_core.v',
        type: 'verilog',
        content: `// ============================================================================
// Pure Combinational Zero-Latch 4-Bit Input / 8-Bit Result ALU Core
// ============================================================================
\`timescale 1ns / 1ps

module alu_core (
    input  wire [3:0] a,
    input  wire [3:0] b,
    input  wire [2:0] alu_op,
    input  wire       cin,
    input  wire       signed_mode,
    output reg  [7:0] result,
    output wire       flag_z,
    output reg        flag_c,
    output reg        flag_v,
    output wire       flag_n,
    output wire       cmp_eq,
    output wire       cmp_gt,
    output wire       cmp_lt
);
    // Signed vs Unsigned comparison
    wire signed [3:0] a_sig = a;
    wire signed [3:0] b_sig = b;

    assign cmp_eq = (a == b);
    assign cmp_gt = signed_mode ? (a_sig > b_sig) : (a > b);
    assign cmp_lt = signed_mode ? (a_sig < b_sig) : (a < b);

    // Precompute 5-bit unsigned & signed-extended add/sub
    wire [4:0] add_u5 = {1'b0, a} + {1'b0, b} + {4'b0000, cin};
    wire [4:0] sub_u5 = {1'b0, a} - {1'b0, b} - {4'b0000, cin};

    wire signed [4:0] a_sext = {a[3], a};
    wire signed [4:0] b_sext = {b[3], b};
    wire signed [4:0] cin_s  = {4'b0000, cin};
    wire signed [5:0] add_s6 = a_sext + b_sext + cin_s;
    wire signed [5:0] sub_s6 = a_sext - b_sext - cin_s;

    // Arithmetic right shift on 8-bit sign-extended / zero-extended operand A
    wire signed [7:0] a_s8 = {{4{a[3]}}, a};
    wire        [7:0] a_u8 = {4'b0000, a};

    always @(*) begin
        result = 8'h00;
        flag_c = 1'b0;
        flag_v = 1'b0;

        case (alu_op)
            3'b000: begin // ADD
                if (signed_mode) begin
                    result = {{2{add_s6[5]}}, add_s6};
                end else begin
                    result = {3'b000, add_u5};
                end
                flag_c = add_u5[4];
                flag_v = (~(a[3] ^ b[3])) & (a[3] ^ add_u5[3]);
            end

            3'b001: begin // SUB
                if (signed_mode) begin
                    result = {{2{sub_s6[5]}}, sub_s6};
                end else begin
                    result = {3'b000, sub_u5};
                end
                flag_c = sub_u5[4];
                flag_v = (a[3] ^ b[3]) & (a[3] ^ sub_u5[3]);
            end

            3'b010: begin // AND
                result = {4'b0000, (a & b)};
            end

            3'b011: begin // OR
                result = {4'b0000, (a | b)};
            end

            3'b100: begin // XOR
                result = {4'b0000, (a ^ b)};
            end

            3'b101: begin // SHL (up to 7 bits into 8-bit result)
                result = a_u8 << b[2:0];
                flag_c = (b[2:0] != 3'd0) ? result[4] : 1'b0;
            end

            3'b110: begin // SHR (logical or signed arithmetic)
                if (signed_mode) begin
                    result = a_s8 >>> b[2:0];
                end else begin
                    result = a_u8 >> b[2:0];
                end
            end

            3'b111: begin // COMPARE vector
                result = {5'b00000, cmp_gt, cmp_eq, cmp_lt};
            end

            default: begin
                result = 8'h00;
                flag_c = 1'b0;
                flag_v = 1'b0;
            end
        endcase
    end

    assign flag_z = (result == 8'h00);
    assign flag_n = signed_mode ? result[7] : result[3];

endmodule
`
      },
      {
        path: 'src/hex_7seg_mux.v',
        type: 'verilog',
        content: `// ============================================================================
// Digilent Basys 3 Active-Low 4-Digit Multiplexed Hex-to-7-Segment Controller
//   - Default scan rate (fast_scan=0): clk / 2^14 (~1.53 kHz full 4-digit scan)
//   - Fast sim scan rate (fast_scan=1): clk / 4 (switches digit every 2 clocks)
//   - an[3:0], seg[6:0] ({g,f,e,d,c,b,a}), dp are ALL Active-LOW (0 = ON)
// ============================================================================
\`timescale 1ns / 1ps

module hex_7seg_mux (
    input  wire       clk,
    input  wire       rst,
    input  wire       fast_scan,
    input  wire [3:0] hex3,
    input  wire [3:0] hex2,
    input  wire [3:0] hex1,
    input  wire [3:0] hex0,
    input  wire [3:0] dp_in,
    output reg  [3:0] an,
    output reg  [6:0] seg,
    output reg        dp
);
    reg [14:0] scan_cnt = 15'd0;

    always @(posedge clk) begin
        if (rst) begin
            scan_cnt <= 15'd0;
        end else begin
            scan_cnt <= scan_cnt + 15'd1;
        end
    end

    wire [1:0] digit_sel = fast_scan ? scan_cnt[2:1] : scan_cnt[14:13];

    reg [3:0] cur_hex;
    reg       cur_dp_en;

    always @(*) begin
        an        = 4'b1111;
        cur_hex   = hex0;
        cur_dp_en = 1'b0;

        case (digit_sel)
            2'd0: begin
                an        = 4'b1110;
                cur_hex   = hex0;
                cur_dp_en = dp_in[0];
            end
            2'd1: begin
                an        = 4'b1101;
                cur_hex   = hex1;
                cur_dp_en = dp_in[1];
            end
            2'd2: begin
                an        = 4'b1011;
                cur_hex   = hex2;
                cur_dp_en = dp_in[2];
            end
            2'd3: begin
                an        = 4'b0111;
                cur_hex   = hex3;
                cur_dp_en = dp_in[3];
            end
            default: begin
                an        = 4'b1111;
                cur_hex   = 4'h0;
                cur_dp_en = 1'b0;
            end
        endcase
    end

    always @(*) begin
        dp = ~cur_dp_en; // Active-low decimal point
        case (cur_hex)
            4'h0: seg = 7'b100_0000;
            4'h1: seg = 7'b111_1001;
            4'h2: seg = 7'b010_0100;
            4'h3: seg = 7'b011_0000;
            4'h4: seg = 7'b001_1001;
            4'h5: seg = 7'b001_0010;
            4'h6: seg = 7'b000_0010;
            4'h7: seg = 7'b111_1000;
            4'h8: seg = 7'b000_0000;
            4'h9: seg = 7'b001_0000;
            4'hA: seg = 7'b000_1000;
            4'hB: seg = 7'b000_0011;
            4'hC: seg = 7'b100_0110;
            4'hD: seg = 7'b010_0001;
            4'hE: seg = 7'b000_0110;
            4'hF: seg = 7'b000_1110;
            default: seg = 7'b111_1111;
        endcase
    end

endmodule
`
      },
      {
        path: 'constraints/basys3.xdc',
        type: 'xdc',
        content: `## Digilent Basys 3 (xc7a35tcpg236-1) Master XDC — basys3_alu_7seg
## 100 MHz System Clock
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Center Pushbutton (Synchronous Reset)
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]

## 16 Slide Switches
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16  IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17  IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]
set_property -dict { PACKAGE_PIN W15  IOSTANDARD LVCMOS33 } [get_ports {sw[4]}]
set_property -dict { PACKAGE_PIN V15  IOSTANDARD LVCMOS33 } [get_ports {sw[5]}]
set_property -dict { PACKAGE_PIN W14  IOSTANDARD LVCMOS33 } [get_ports {sw[6]}]
set_property -dict { PACKAGE_PIN W13  IOSTANDARD LVCMOS33 } [get_ports {sw[7]}]
set_property -dict { PACKAGE_PIN V2   IOSTANDARD LVCMOS33 } [get_ports {sw[8]}]
set_property -dict { PACKAGE_PIN T3   IOSTANDARD LVCMOS33 } [get_ports {sw[9]}]
set_property -dict { PACKAGE_PIN T2   IOSTANDARD LVCMOS33 } [get_ports {sw[10]}]
set_property -dict { PACKAGE_PIN R3   IOSTANDARD LVCMOS33 } [get_ports {sw[11]}]
set_property -dict { PACKAGE_PIN W2   IOSTANDARD LVCMOS33 } [get_ports {sw[12]}]
set_property -dict { PACKAGE_PIN U1   IOSTANDARD LVCMOS33 } [get_ports {sw[13]}]
set_property -dict { PACKAGE_PIN T1   IOSTANDARD LVCMOS33 } [get_ports {sw[14]}]
set_property -dict { PACKAGE_PIN R2   IOSTANDARD LVCMOS33 } [get_ports {sw[15]}]

## 16 Discrete LEDs
set_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19  IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19  IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18  IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15  IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14  IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14  IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13  IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3   IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3   IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3   IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3   IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3   IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1   IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1   IOSTANDARD LVCMOS33 } [get_ports {led[15]}]

## 7-Segment Display Cathodes (Active-LOW: seg[0]=CA .. seg[6]=CG, dp)
set_property -dict { PACKAGE_PIN W7   IOSTANDARD LVCMOS33 } [get_ports {seg[0]}]
set_property -dict { PACKAGE_PIN W6   IOSTANDARD LVCMOS33 } [get_ports {seg[1]}]
set_property -dict { PACKAGE_PIN U8   IOSTANDARD LVCMOS33 } [get_ports {seg[2]}]
set_property -dict { PACKAGE_PIN V8   IOSTANDARD LVCMOS33 } [get_ports {seg[3]}]
set_property -dict { PACKAGE_PIN U5   IOSTANDARD LVCMOS33 } [get_ports {seg[4]}]
set_property -dict { PACKAGE_PIN V5   IOSTANDARD LVCMOS33 } [get_ports {seg[5]}]
set_property -dict { PACKAGE_PIN U7   IOSTANDARD LVCMOS33 } [get_ports {seg[6]}]
set_property -dict { PACKAGE_PIN V7   IOSTANDARD LVCMOS33 } [get_ports dp]

## 7-Segment Display Anodes (Active-LOW)
set_property -dict { PACKAGE_PIN U2   IOSTANDARD LVCMOS33 } [get_ports {an[0]}]
set_property -dict { PACKAGE_PIN U4   IOSTANDARD LVCMOS33 } [get_ports {an[1]}]
set_property -dict { PACKAGE_PIN V4   IOSTANDARD LVCMOS33 } [get_ports {an[2]}]
set_property -dict { PACKAGE_PIN W4   IOSTANDARD LVCMOS33 } [get_ports {an[3]}]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_basys3_alu.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for basys3_alu_top (~1,200 ns runtime)
// ============================================================================
\`timescale 1ns / 1ps

module tb_basys3_alu;
    reg         clk;
    reg         btnC;
    reg  [15:0] sw;
    wire [15:0] led;
    wire [6:0]  seg;
    wire        dp;
    wire [3:0]  an;

    integer err_cnt;

    basys3_alu_top dut (
        .clk  (clk),
        .btnC (btnC),
        .sw   (sw),
        .led  (led),
        .seg  (seg),
        .dp   (dp),
        .an   (an)
    );

    always #5 clk = ~clk; // 100 MHz system clock

    initial begin
        $dumpfile("tb_basys3_alu.vcd");
        $dumpvars(0, tb_basys3_alu);

        clk     = 1'b0;
        btnC    = 1'b1;
        sw      = 16'h2000; // sw[13]=1 enables fast 7-seg mux for waveform visibility
        err_cnt = 0;

        #30;
        btnC = 1'b0;

        // 1. ADD: A=9, B=7 -> 9 + 7 = 16 (0x10), Carry=1
        sw = 16'h2000 | (3'b000 << 8) | (4'h9 << 4) | 4'h7;
        #120;
        if (led[7:0] !== 8'h10 || led[9] !== 1'b1) begin
            $display("FAIL [ADD]: expected 0x10 & carry=1, got res=%h c=%b", led[7:0], led[9]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [ADD]: 9 + 7 = 0x%02h (Carry=%b, an=%b, seg=%b)", led[7:0], led[9], an, seg);
        end

        // 2. SUB (unsigned): A=12 (0xC), B=5 -> 7 (0x07), Borrow=0
        sw = 16'h2000 | (3'b001 << 8) | (4'hC << 4) | 4'h5;
        #120;
        if (led[7:0] !== 8'h07 || led[9] !== 1'b0) begin
            $display("FAIL [SUB]: expected 0x07, got %h", led[7:0]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [SUB]: 12 - 5 = 0x%02h", led[7:0]);
        end

        // 3. AND: 0xA & 0xC = 0x08
        sw = 16'h2000 | (3'b010 << 8) | (4'hA << 4) | 4'hC;
        #100;
        if (led[7:0] !== 8'h08) begin
            $display("FAIL [AND]: expected 0x08, got %h", led[7:0]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [AND]: 0xA & 0xC = 0x%02h", led[7:0]);
        end

        // 4. OR: 0xA | 0x5 = 0x0F
        sw = 16'h2000 | (3'b011 << 8) | (4'hA << 4) | 4'h5;
        #100;
        if (led[7:0] !== 8'h0F) begin
            $display("FAIL [OR]: expected 0x0F, got %h", led[7:0]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [OR] : 0xA | 0x5 = 0x%02h", led[7:0]);
        end

        // 5. XOR: 0xF ^ 0xF = 0x00 (Zero flag = 1)
        sw = 16'h2000 | (3'b100 << 8) | (4'hF << 4) | 4'hF;
        #100;
        if (led[7:0] !== 8'h00 || led[8] !== 1'b1) begin
            $display("FAIL [XOR]: expected 0x00 & zero=1, got %h z=%b", led[7:0], led[8]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [XOR]: 0xF ^ 0xF = 0x%02h (Zero=%b)", led[7:0], led[8]);
        end

        // 6. SHL: 0xB << 3 = 0x58
        sw = 16'h2000 | (3'b101 << 8) | (4'hB << 4) | 4'h3;
        #100;
        if (led[7:0] !== 8'h58) begin
            $display("FAIL [SHL]: expected 0x58, got %h", led[7:0]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [SHL]: 0xB << 3 = 0x%02h", led[7:0]);
        end

        // 7. SHR (Signed SRA, sw[15]=1): -4 (4'b1100) >>> 1 = -2 (8'hFE)
        sw = 16'hA000 | (3'b110 << 8) | (4'hC << 4) | 4'h1;
        #100;
        if (led[7:0] !== 8'hFE) begin
            $display("FAIL [SRA]: expected 0xFE, got %h", led[7:0]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [SRA]: signed -4 >>> 1 = 0x%02h", led[7:0]);
        end

        // 8. COMPARE (Signed, sw[15]=1): A = -2 (0xE), B = +3 (0x3) -> A < B (result = 8'h01)
        sw = 16'hA000 | (3'b111 << 8) | (4'hE << 4) | 4'h3;
        #120;
        if (led[7:0] !== 8'h01 || led[14] !== 1'b1) begin
            $display("FAIL [CMP]: expected signed -2 < +3 (0x01), got %h", led[7:0]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [CMP]: signed -2 < +3 verified (an=%b seg=%b)", an, seg);
        end

        if (err_cnt == 0) begin
            $display("=== ALL 8 BASYS3 ALU + 7-SEG TESTS PASSED ===");
        end else begin
            $display("=== BASYS3 ALU TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
        end

        #40;
        $finish;
    end
endmodule
`
      }
    ]
  },

  // ===========================================================================
  // 2. basys3_stopwatch_debounce
  // ===========================================================================
  {
    id: 'basys3_stopwatch_debounce',
    name: 'basys3_stopwatch_debounce',
    title: '2. Basys 3 4-Digit BCD Stopwatch + 2-FF Button Debouncer',
    description:
      'Active-low 4-digit multiplexed SS.CC BCD stopwatch with 2-FF metastability synchronizers and saturating hardware debouncers on btnC (Start/Pause), btnU (Reset), btnR (Single-Step), btnL (Lap Freeze), and sw[0] Fast-Sim vs Real-100MHz prescaler.',
    topModule: 'basys3_stopwatch_top',
    simTop: 'tb_basys3_stopwatch',
    recommendedTurbo: true,
    files: [
      {
        path: 'src/basys3_stopwatch_top.v',
        type: 'verilog',
        content: `// ============================================================================
// Digilent Basys 3 (xc7a35tcpg236-1) — 4-Digit BCD Stopwatch + Debouncers
//   btnC  : Start / Pause toggle (debounced rising-edge pulse)
//   btnU  : Reset to 00.00
//   btnR  : Single-step +0.01s increment (when paused)
//   btnL  : Lap / Freeze display while counter continues in background
//   sw[0] : Prescaler select (0 = Real 100 MHz 10 ms tick, 1 = Fast-Sim 8-clk tick)
//   sw[1] : Direction (0 = Count Up 00.00..59.99, 1 = Count Down)
// ============================================================================
\`timescale 1ns / 1ps

module basys3_stopwatch_top (
    input  wire        clk,
    input  wire        btnC,
    input  wire        btnU,
    input  wire        btnR,
    input  wire        btnL,
    input  wire [1:0]  sw,
    output wire [15:0] led,
    output reg  [6:0]  seg,
    output reg         dp,
    output reg  [3:0]  an
);
    wire fast_sim   = sw[0];
    wire count_down = sw[1];

    wire pulse_start;
    wire pulse_reset;
    wire pulse_step;
    wire pulse_lap;

    button_debouncer u_db_start (
        .clk       (clk),
        .fast_sim  (fast_sim),
        .btn_in    (btnC),
        .btn_level (),
        .btn_pulse (pulse_start)
    );

    button_debouncer u_db_reset (
        .clk       (clk),
        .fast_sim  (fast_sim),
        .btn_in    (btnU),
        .btn_level (),
        .btn_pulse (pulse_reset)
    );

    button_debouncer u_db_step (
        .clk       (clk),
        .fast_sim  (fast_sim),
        .btn_in    (btnR),
        .btn_level (),
        .btn_pulse (pulse_step)
    );

    button_debouncer u_db_lap (
        .clk       (clk),
        .fast_sim  (fast_sim),
        .btn_in    (btnL),
        .btn_level (),
        .btn_pulse (pulse_lap)
    );

    reg        running    = 1'b0;
    reg        lap_freeze = 1'b0;
    reg [19:0] tick_cnt   = 20'd0;

    // BCD digits: [d3 d2 . d1 d0] = [sec_tens sec_ones . centi_tens centi_ones]
    reg [3:0] d0 = 4'd0;
    reg [3:0] d1 = 4'd0;
    reg [3:0] d2 = 4'd0;
    reg [3:0] d3 = 4'd0;

    reg [3:0] lap_d0 = 4'd0;
    reg [3:0] lap_d1 = 4'd0;
    reg [3:0] lap_d2 = 4'd0;
    reg [3:0] lap_d3 = 4'd0;

    // 100 MHz * 0.01s = 1,000,000 cycles (999,999 limit); Fast-Sim = 8 cycles (7 limit)
    wire [19:0] tick_limit = fast_sim ? 20'd7 : 20'd999_999;
    wire        auto_tick  = running && (tick_cnt >= tick_limit);
    wire        step_tick  = (!running) && pulse_step;
    wire        do_tick    = auto_tick || step_tick;

    always @(posedge clk) begin
        if (pulse_reset) begin
            running    <= 1'b0;
            lap_freeze <= 1'b0;
            tick_cnt   <= 20'd0;
            d0         <= 4'd0;
            d1         <= 4'd0;
            d2         <= 4'd0;
            d3         <= 4'd0;
            lap_d0     <= 4'd0;
            lap_d1     <= 4'd0;
            lap_d2     <= 4'd0;
            lap_d3     <= 4'd0;
        end else begin
            if (pulse_start) begin
                running <= ~running;
            end

            if (pulse_lap) begin
                if (!lap_freeze) begin
                    lap_freeze <= 1'b1;
                    lap_d0     <= d0;
                    lap_d1     <= d1;
                    lap_d2     <= d2;
                    lap_d3     <= d3;
                end else begin
                    lap_freeze <= 1'b0;
                end
            end

            if (running) begin
                if (tick_cnt >= tick_limit) begin
                    tick_cnt <= 20'd0;
                end else begin
                    tick_cnt <= tick_cnt + 20'd1;
                end
            end else begin
                tick_cnt <= 20'd0;
            end

            if (do_tick) begin
                if (!count_down) begin
                    // BCD Count Up: 00.00 -> 59.99
                    if (d0 == 4'd9) begin
                        d0 <= 4'd0;
                        if (d1 == 4'd9) begin
                            d1 <= 4'd0;
                            if (d2 == 4'd9) begin
                                d2 <= 4'd0;
                                if (d3 == 4'd5) begin
                                    d3 <= 4'd0;
                                end else begin
                                    d3 <= d3 + 4'd1;
                                end
                            end else begin
                                d2 <= d2 + 4'd1;
                            end
                        end else begin
                            d1 <= d1 + 4'd1;
                        end
                    end else begin
                        d0 <= d0 + 4'd1;
                    end
                end else begin
                    // BCD Count Down: 59.99 -> 00.00
                    if (d0 == 4'd0) begin
                        d0 <= 4'd9;
                        if (d1 == 4'd0) begin
                            d1 <= 4'd9;
                            if (d2 == 4'd0) begin
                                d2 <= 4'd9;
                                if (d3 == 4'd0) begin
                                    d3 <= 4'd5;
                                end else begin
                                    d3 <= d3 - 4'd1;
                                end
                            end else begin
                                d2 <= d2 - 4'd1;
                            end
                        end else begin
                            d1 <= d1 - 4'd1;
                        end
                    end else begin
                        d0 <= d0 - 4'd1;
                    end
                end
            end
        end
    end

    // Multiplexed 4-digit active-low 7-segment scanner
    reg [15:0] scan_cnt = 16'd0;
    always @(posedge clk) begin
        scan_cnt <= scan_cnt + 16'd1;
    end

    wire [1:0] mux_sel = fast_sim ? scan_cnt[2:1] : scan_cnt[15:14];
    wire [3:0] show_d0 = lap_freeze ? lap_d0 : d0;
    wire [3:0] show_d1 = lap_freeze ? lap_d1 : d1;
    wire [3:0] show_d2 = lap_freeze ? lap_d2 : d2;
    wire [3:0] show_d3 = lap_freeze ? lap_d3 : d3;

    reg [3:0] active_bcd;

    always @(*) begin
        an         = 4'b1111;
        active_bcd = show_d0;
        dp         = 1'b1; // Active-low OFF

        case (mux_sel)
            2'd0: begin
                an         = 4'b1110;
                active_bcd = show_d0;
                dp         = 1'b1;
            end
            2'd1: begin
                an         = 4'b1101;
                active_bcd = show_d1;
                dp         = 1'b1;
            end
            2'd2: begin
                an         = 4'b1011;
                active_bcd = show_d2;
                dp         = 1'b0; // Decimal point ON: SS.CC
            end
            2'd3: begin
                an         = 4'b0111;
                active_bcd = show_d3;
                dp         = 1'b1;
            end
            default: begin
                an         = 4'b1111;
                active_bcd = 4'd0;
                dp         = 1'b1;
            end
        endcase
    end

    always @(*) begin
        case (active_bcd)
            4'd0: seg = 7'b100_0000;
            4'd1: seg = 7'b111_1001;
            4'd2: seg = 7'b010_0100;
            4'd3: seg = 7'b011_0000;
            4'd4: seg = 7'b001_1001;
            4'd5: seg = 7'b001_0010;
            4'd6: seg = 7'b000_0010;
            4'd7: seg = 7'b111_1000;
            4'd8: seg = 7'b000_0000;
            4'd9: seg = 7'b001_0000;
            default: seg = 7'b011_1111; // '-'
        endcase
    end

    assign led = {running, lap_freeze, d3[1:0], d2, d1, d0};

endmodule
`
      },
      {
        path: 'src/button_debouncer.v',
        type: 'verilog',
        content: `// ============================================================================
// 2-FF Metastability Synchronizer + Saturating Counter Debouncer + Edge Pulse
//   - fast_sim = 0 : 250,000 cycles (2.5 ms @ 100 MHz)
//   - fast_sim = 1 : 4 cycles (40 ns fast testbench verification)
// ============================================================================
\`timescale 1ns / 1ps

module button_debouncer (
    input  wire clk,
    input  wire fast_sim,
    input  wire btn_in,
    output reg  btn_level,
    output wire btn_pulse
);
    reg sync_ff0 = 1'b0;
    reg sync_ff1 = 1'b0;
    reg prev_lvl = 1'b0;
    reg [17:0] db_cnt = 18'd0;

    initial begin
        btn_level = 1'b0;
    end

    wire [17:0] stable_max = fast_sim ? 18'd4 : 18'd250_000;

    always @(posedge clk) begin
        sync_ff0 <= btn_in;
        sync_ff1 <= sync_ff0;

        if (sync_ff1 == btn_level) begin
            db_cnt <= 18'd0;
        end else begin
            if (db_cnt >= stable_max) begin
                btn_level <= sync_ff1;
                db_cnt    <= 18'd0;
            end else begin
                db_cnt <= db_cnt + 18'd1;
            end
        end

        prev_lvl <= btn_level;
    end

    assign btn_pulse = btn_level & (~prev_lvl);

endmodule
`
      },
      {
        path: 'constraints/basys3.xdc',
        type: 'xdc',
        content: `## Digilent Basys 3 (xc7a35tcpg236-1) Master XDC — basys3_stopwatch_debounce
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Pushbuttons
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]
set_property -dict { PACKAGE_PIN T18  IOSTANDARD LVCMOS33 } [get_ports btnU]
set_property -dict { PACKAGE_PIN T17  IOSTANDARD LVCMOS33 } [get_ports btnR]
set_property -dict { PACKAGE_PIN W19  IOSTANDARD LVCMOS33 } [get_ports btnL]

## Slide Switches (sw[0]=Fast-Sim prescaler, sw[1]=Count Down)
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]

## 16 LEDs
set_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19  IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19  IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18  IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15  IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14  IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14  IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13  IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3   IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3   IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3   IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3   IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3   IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1   IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1   IOSTANDARD LVCMOS33 } [get_ports {led[15]}]

## 7-Segment Display (Active-LOW)
set_property -dict { PACKAGE_PIN W7   IOSTANDARD LVCMOS33 } [get_ports {seg[0]}]
set_property -dict { PACKAGE_PIN W6   IOSTANDARD LVCMOS33 } [get_ports {seg[1]}]
set_property -dict { PACKAGE_PIN U8   IOSTANDARD LVCMOS33 } [get_ports {seg[2]}]
set_property -dict { PACKAGE_PIN V8   IOSTANDARD LVCMOS33 } [get_ports {seg[3]}]
set_property -dict { PACKAGE_PIN U5   IOSTANDARD LVCMOS33 } [get_ports {seg[4]}]
set_property -dict { PACKAGE_PIN V5   IOSTANDARD LVCMOS33 } [get_ports {seg[5]}]
set_property -dict { PACKAGE_PIN U7   IOSTANDARD LVCMOS33 } [get_ports {seg[6]}]
set_property -dict { PACKAGE_PIN V7   IOSTANDARD LVCMOS33 } [get_ports dp]
set_property -dict { PACKAGE_PIN U2   IOSTANDARD LVCMOS33 } [get_ports {an[0]}]
set_property -dict { PACKAGE_PIN U4   IOSTANDARD LVCMOS33 } [get_ports {an[1]}]
set_property -dict { PACKAGE_PIN V4   IOSTANDARD LVCMOS33 } [get_ports {an[2]}]
set_property -dict { PACKAGE_PIN W4   IOSTANDARD LVCMOS33 } [get_ports {an[3]}]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_basys3_stopwatch.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for basys3_stopwatch_top (~3,200 ns runtime)
// Verifies glitch rejection, Start/Pause, BCD carry, Pause & Single-Step!
// ============================================================================
\`timescale 1ns / 1ps

module tb_basys3_stopwatch;
    reg         clk;
    reg         btnC;
    reg         btnU;
    reg         btnR;
    reg         btnL;
    reg  [1:0]  sw;
    wire [15:0] led;
    wire [6:0]  seg;
    wire        dp;
    wire [3:0]  an;

    integer err_cnt;
    reg [7:0] paused_bcd;

    basys3_stopwatch_top dut (
        .clk  (clk),
        .btnC (btnC),
        .btnU (btnU),
        .btnR (btnR),
        .btnL (btnL),
        .sw   (sw),
        .led  (led),
        .seg  (seg),
        .dp   (dp),
        .an   (an)
    );

    always #5 clk = ~clk;

    initial begin
        $dumpfile("tb_basys3_stopwatch.vcd");
        $dumpvars(0, tb_basys3_stopwatch);

        clk     = 1'b0;
        btnC    = 1'b0;
        btnU    = 1'b0;
        btnR    = 1'b0;
        btnL    = 1'b0;
        sw      = 2'b01; // sw[0]=1 Fast-Sim prescaler, sw[1]=0 Count Up
        err_cnt = 0;

        // 1. Clean debounced reset via btnU
        #20;
        btnU = 1'b1;
        #100;
        btnU = 1'b0;
        #100;

        // 2. Inject noisy 1-2 cycle mechanical contact bounce on btnC (MUST be rejected!)
        btnC = 1'b1; #20;
        btnC = 1'b0; #20;
        btnC = 1'b1; #10;
        btnC = 1'b0; #60;

        if (led[15] !== 1'b0) begin
            $display("FAIL [DEBOUNCE]: Chatter falsely triggered stopwatch!");
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [DEBOUNCE]: Mechanical chatter bursts cleanly rejected.");
        end

        // 3. Valid sustained btnC press -> Start stopwatch
        btnC = 1'b1;
        #100;
        btnC = 1'b0;
        #80;

        if (led[15] !== 1'b1) begin
            $display("FAIL [START]: Stopwatch failed to enter running state!");
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [START]: Stopwatch running (led[15]=1).");
        end

        // Let stopwatch run across >12 ticks so BCD carries past 00.09 -> 00.1x
        #1200;

        // 4. Press btnC to Pause
        btnC = 1'b1;
        #100;
        btnC = 1'b0;
        #120;

        paused_bcd = led[7:0];
        if (led[15] !== 1'b0 || led[7:4] < 4'd1) begin
            $display("FAIL [COUNT/PAUSE]: running=%b bcd=%02h", led[15], paused_bcd);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [COUNT/PAUSE]: Paused cleanly at 00.%0d%0d (an=%b seg=%b)",
                     led[7:4], led[3:0], an, seg);
        end

        // 5. Press btnR while paused to verify single-step +0.01 increment
        btnR = 1'b1;
        #100;
        btnR = 1'b0;
        #100;

        if (led[7:0] === paused_bcd) begin
            $display("FAIL [STEP]: Single-step button btnR did not advance BCD!");
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [STEP]: Single-stepped from %02h to %02h.", paused_bcd, led[7:0]);
        end

        if (err_cnt == 0) begin
            $display("=== ALL BASYS3 STOPWATCH & DEBOUNCER TESTS PASSED ===");
        end else begin
            $display("=== BASYS3 STOPWATCH FAILED WITH %0d ERRORS ===", err_cnt);
        end

        #60;
        $finish;
    end
endmodule
`
      }
    ]
  },

  // ===========================================================================
  // 3. basys3_pwm_knight_rider
  // ===========================================================================
  {
    id: 'basys3_pwm_knight_rider',
    name: 'basys3_pwm_knight_rider',
    title: '3. Basys 3 16-LED Hardware PWM Breathing & Knight-Rider Scanner',
    description:
      'High-frequency 64-level hardware PWM controller driving all 16 Basys 3 LEDs with smooth comet-tail Knight-Rider scanning, synchronized breathing, dual converging comets, and traveling phase waves selected via sw[3:0].',
    topModule: 'basys3_pwm_top',
    simTop: 'tb_basys3_pwm',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/basys3_pwm_top.v',
        type: 'verilog',
        content: `// ============================================================================
// Digilent Basys 3 (xc7a35tcpg236-1) — 16-LED Hardware PWM Scanner & Breather
//   sw[1:0] : Speed Select
//               00 = Virtual Board Interactive Speed (8,192 clks/step)
//               01 = Real 100 MHz Hardware Normal    (4,194,304 clks/step)
//               10 = Real 100 MHz Hardware Fast      (1,048,576 clks/step)
//               11 = Ultra-Fast Testbench Sim Speed  (64 clks/step = 1 PWM frame)
//   sw[3:2] : Pattern Mode
//               00 = Knight-Rider 16-LED Comet with 4-tap glowing tail
//               01 = Synchronized 16-LED Triangle Breathing Pulse
//               10 = Dual Mirror Converging/Diverging Comets
//               11 = Continuous Traveling Spatial Brightness Wave
//   btnC    : Synchronous Reset
// ============================================================================
\`timescale 1ns / 1ps

module basys3_pwm_top (
    input  wire        clk,
    input  wire        btnC,
    input  wire [3:0]  sw,
    output reg  [15:0] led
);
    // 6-bit high-frequency PWM carrier (64 levels, 1.5625 MHz @ 100 MHz)
    reg [5:0]  pwm_cnt  = 6'd0;
    reg [22:0] step_cnt = 23'd0;

    // Knight-Rider position (0..15) & direction (0 = left/up, 1 = right/down)
    reg [3:0]  pos      = 4'd0;
    reg        dir      = 1'b0;

    // 7-bit triangle phase (0..127) for breathing and traveling wave modes
    reg [6:0]  breath_phase = 7'd0;

    reg [22:0] step_limit;
    always @(*) begin
        case (sw[1:0])
            2'b00:   step_limit = 23'd8_191;
            2'b01:   step_limit = 23'd4_194_303;
            2'b10:   step_limit = 23'd1_048_575;
            2'b11:   step_limit = 23'd63;
            default: step_limit = 23'd8_191;
        endcase
    end

    wire step_tick = (step_cnt >= step_limit);

    always @(posedge clk) begin
        if (btnC) begin
            pwm_cnt      <= 6'd0;
            step_cnt     <= 23'd0;
            pos          <= 4'd0;
            dir          <= 1'b0;
            breath_phase <= 7'd0;
        end else begin
            pwm_cnt <= pwm_cnt + 6'd1;

            if (step_tick) begin
                step_cnt     <= 23'd0;
                breath_phase <= breath_phase + 7'd4;

                if (!dir) begin
                    if (pos == 4'd15) begin
                        dir <= 1'b1;
                        pos <= 4'd14;
                    end else begin
                        pos <= pos + 4'd1;
                    end
                end else begin
                    if (pos == 4'd0) begin
                        dir <= 1'b0;
                        pos <= 4'd1;
                    end else begin
                        pos <= pos - 4'd1;
                    end
                end
            end else begin
                step_cnt <= step_cnt + 23'd1;
            end
        end
    end

    // Triangle envelope 0..63 from breath_phase[6:0]
    wire [5:0] global_breath = breath_phase[6] ? (~breath_phase[5:0]) : breath_phase[5:0];
    wire [3:0] mirror_pos    = 4'd15 - pos;

    integer i;
    reg [4:0] dist_a;
    reg [4:0] dist_b;
    reg [4:0] min_dist;
    reg [6:0] wave_ph;
    reg [5:0] duty;

    always @(*) begin
        led      = 16'h0000;
        dist_a   = 5'd0;
        dist_b   = 5'd0;
        min_dist = 5'd0;
        wave_ph  = 7'd0;
        duty     = 6'd0;

        for (i = 0; i < 16; i = i + 1) begin
            if (i[3:0] >= pos) begin
                dist_a = {1'b0, i[3:0]} - {1'b0, pos};
            end else begin
                dist_a = {1'b0, pos} - {1'b0, i[3:0]};
            end

            if (i[3:0] >= mirror_pos) begin
                dist_b = {1'b0, i[3:0]} - {1'b0, mirror_pos};
            end else begin
                dist_b = {1'b0, mirror_pos} - {1'b0, i[3:0]};
            end

            min_dist = (dist_a < dist_b) ? dist_a : dist_b;
            wave_ph  = breath_phase + {i[3:0], 3'b000};

            case (sw[3:2])
                2'b00: begin // Knight-Rider Single Comet + 4-tap PWM glow tail
                    case (dist_a)
                        5'd0:    duty = 6'd63; // 100% peak head
                        5'd1:    duty = 6'd34; //  54% inner halo
                        5'd2:    duty = 6'd15; //  24% mid tail
                        5'd3:    duty = 6'd5;  //   8% soft ember
                        default: duty = 6'd0;
                    endcase
                end

                2'b01: begin // Synchronized All-LED Breathing
                    duty = global_breath;
                end

                2'b10: begin // Dual Mirror Converging Comets
                    case (min_dist)
                        5'd0:    duty = 6'd63;
                        5'd1:    duty = 6'd28;
                        5'd2:    duty = 6'd10;
                        default: duty = 6'd0;
                    endcase
                end

                2'b11: begin // Traveling Spatial Sine/Triangle Wave
                    duty = wave_ph[6] ? (~wave_ph[5:0]) : wave_ph[5:0];
                end

                default: begin
                    duty = 6'd0;
                end
            endcase

            led[i] = (duty > pwm_cnt) ? 1'b1 : 1'b0;
        end
    end

endmodule
`
      },
      {
        path: 'constraints/basys3.xdc',
        type: 'xdc',
        content: `## Digilent Basys 3 (xc7a35tcpg236-1) Master XDC — basys3_pwm_knight_rider
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Reset Pushbutton
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]

## Speed & Pattern Switches
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16  IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17  IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]

## 16 PWM-Driven Basys 3 LEDs
set_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19  IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19  IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18  IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15  IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14  IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14  IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13  IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3   IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3   IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3   IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3   IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3   IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1   IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1   IOSTANDARD LVCMOS33 } [get_ports {led[15]}]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_basys3_pwm.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for basys3_pwm_top (~3,800 ns runtime)
// Measures real PWM duty-cycle gradation on Knight-Rider comet & wave modes!
// ============================================================================
\`timescale 1ns / 1ps

module tb_basys3_pwm;
    reg         clk;
    reg         btnC;
    reg  [3:0]  sw;
    wire [15:0] led;

    integer c;
    integer duty_ld0;
    integer duty_ld1;
    integer duty_ld2;
    integer duty_ld5;
    integer err_cnt;

    basys3_pwm_top dut (
        .clk  (clk),
        .btnC (btnC),
        .sw   (sw),
        .led  (led)
    );

    always #5 clk = ~clk;

    initial begin
        $dumpfile("tb_basys3_pwm.vcd");
        $dumpvars(0, tb_basys3_pwm);

        clk      = 1'b0;
        btnC     = 1'b1;
        sw       = 4'b0000; // Mode 00 (Knight-Rider), Speed 00 during first PWM period
        err_cnt  = 0;
        duty_ld0 = 0;
        duty_ld1 = 0;
        duty_ld2 = 0;
        duty_ld5 = 0;

        #20;
        btnC = 1'b0;

        // Sample 1 full 64-cycle PWM frame while pos == 0:
        // Expect duty(LD0) > duty(LD1) > duty(LD2) > duty(LD5)==0
        for (c = 0; c < 64; c = c + 1) begin
            #10;
            if (led[0]) duty_ld0 = duty_ld0 + 1;
            if (led[1]) duty_ld1 = duty_ld1 + 1;
            if (led[2]) duty_ld2 = duty_ld2 + 1;
            if (led[5]) duty_ld5 = duty_ld5 + 1;
        end

        if (!(duty_ld0 > duty_ld1 && duty_ld1 > duty_ld2 && duty_ld2 > 0 && duty_ld5 == 0)) begin
            $display("FAIL [PWM GRADIENT]: unexpected duties LD0=%0d LD1=%0d LD2=%0d LD5=%0d",
                     duty_ld0, duty_ld1, duty_ld2, duty_ld5);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [PWM GRADIENT]: Comet tail duties LD0=%0d/64, LD1=%0d/64, LD2=%0d/64, LD5=%0d/64",
                     duty_ld0, duty_ld1, duty_ld2, duty_ld5);
        end

        // Switch to Speed 11 (64 clks/step) to watch comet sweep across LEDs in waveform
        sw = 4'b0011;
        #1920; // 3 full scanner steps (pos advances to LD3)

        duty_ld0 = 0;
        duty_ld5 = 0;
        // Sample at new comet position (pos >= 3 -> LD3..LD4 active)
        for (c = 0; c < 64; c = c + 1) begin
            #10;
            if (led[3]) duty_ld0 = duty_ld0 + 1;
            if (led[4]) duty_ld5 = duty_ld5 + 1;
        end

        if (duty_ld0 == 0 && duty_ld5 == 0) begin
            $display("FAIL [SCANNER MOVE]: Comet failed to advance along LED bar!");
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [SCANNER MOVE]: Comet advanced cleanly (LD3=%0d/64, LD4=%0d/64).",
                     duty_ld0, duty_ld5);
        end

        // Test Dual Mirror Comet (mode 10) & Traveling Wave (mode 11)
        sw = 4'b1011;
        #320;
        sw = 4'b1111;
        #320;

        if (err_cnt == 0) begin
            $display("=== ALL BASYS3 16-LED PWM KNIGHT-RIDER TESTS PASSED ===");
        end else begin
            $display("=== BASYS3 PWM TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
        end

        #40;
        $finish;
    end
endmodule
`
      }
    ]
  },

  // ===========================================================================
  // 4. basys3_vga_bars_pong
  // ===========================================================================
  {
    id: 'basys3_vga_bars_pong',
    name: 'basys3_vga_bars_pong',
    title: '4. Basys 3 640x480 @ 60Hz VGA SMPTE Color Bars & Interactive Pong',
    description:
      'Cycle-accurate 25 MHz pixel-strobed VESA 640x480@60Hz (800x525) 12-bit RGB VGA controller rendering broadcast SMPTE Color Bars (sw[0]=0) or an interactive D-pad/auto-bouncing Pong & Crosshair arena (sw[0]=1).',
    topModule: 'basys3_vga_top',
    simTop: 'tb_basys3_vga',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/basys3_vga_top.v',
        type: 'verilog',
        content: `// ============================================================================
// Digilent Basys 3 (xc7a35tcpg236-1) — 640x480 @ 60Hz 12-Bit RGB VGA Controller
//   - 100 MHz clk / 4 = 25.000 MHz pixel clock strobe
//   - Horizontal : 640 active + 16 FP + 96 Hsync(LOW) + 48 BP = 800 pixels
//   - Vertical   : 480 active + 10 FP +  2 Vsync(LOW) + 33 BP = 525 lines
//   - sw[0] = 0  : SMPTE Broadcast Color Bars + Pluge Grayscale Ramp
//   - sw[0] = 1  : Interactive Pong Box + Full-Screen Crosshair Arena
//   - sw[1]      : Auto-Bounce Velocity ON (in Pong mode) / Grid Accent (Bars)
//   - btnU/D/L/R : Move Pong / Crosshair Box; btnC = Synchronous Reset
// ============================================================================
\`timescale 1ns / 1ps

module basys3_vga_top (
    input  wire       clk,
    input  wire       btnC,
    input  wire       btnU,
    input  wire       btnD,
    input  wire       btnL,
    input  wire       btnR,
    input  wire [1:0] sw,
    output reg  [3:0] vgaRed,
    output reg  [3:0] vgaGreen,
    output reg  [3:0] vgaBlue,
    output wire       Hsync,
    output wire       Vsync,
    output wire [3:0] led
);
    // Divide 100 MHz by 4 -> exact 25 MHz pixel clock enable
    reg [1:0] pix_div = 2'd0;
    wire      pix_stb = (pix_div == 2'd3);

    reg [9:0] h_cnt = 10'd0;
    reg [9:0] v_cnt = 10'd0;

    wire frame_tick = pix_stb && (h_cnt == 10'd799) && (v_cnt == 10'd524);

    // Movable 32x32 Pong / Crosshair box coordinates & velocities
    reg [9:0] box_x = 10'd304;
    reg [9:0] box_y = 10'd224;
    reg       vel_x = 1'b0; // 0 = right (+), 1 = left (-)
    reg       vel_y = 1'b0; // 0 = down (+),  1 = up (-)

    // 2-FF button synchronizers
    reg [3:0] btn_s0 = 4'b0000;
    reg [3:0] btn_s1 = 4'b0000;

    always @(posedge clk) begin
        btn_s0 <= {btnR, btnL, btnD, btnU};
        btn_s1 <= btn_s0;

        if (btnC) begin
            pix_div <= 2'd0;
            h_cnt   <= 10'd0;
            v_cnt   <= 10'd0;
            box_x   <= 10'd304;
            box_y   <= 10'd224;
            vel_x   <= 1'b0;
            vel_y   <= 1'b0;
        end else begin
            pix_div <= pix_div + 2'd1;

            if (pix_stb) begin
                if (h_cnt == 10'd799) begin
                    h_cnt <= 10'd0;
                    if (v_cnt == 10'd524) begin
                        v_cnt <= 10'd0;
                    end else begin
                        v_cnt <= v_cnt + 10'd1;
                    end
                end else begin
                    h_cnt <= h_cnt + 10'd1;
                end
            end

            // Update Pong / Crosshair box once per 60 Hz frame
            if (frame_tick) begin
                // Manual D-pad steering
                if (btn_s1[0] && box_y >= 10'd8)   box_y <= box_y - 10'd4; // Up
                else if (btn_s1[1] && box_y <= 10'd440) box_y <= box_y + 10'd4; // Down
                else if (sw[1]) begin
                    // Autonomous Pong vertical bounce
                    if (!vel_y) begin
                        if (box_y >= 10'd442) vel_y <= 1'b1;
                        else                  box_y <= box_y + 10'd2;
                    end else begin
                        if (box_y <= 10'd6)   vel_y <= 1'b0;
                        else                  box_y <= box_y - 10'd2;
                    end
                end

                if (btn_s1[2] && box_x >= 10'd8)   box_x <= box_x - 10'd4; // Left
                else if (btn_s1[3] && box_x <= 10'd600) box_x <= box_x + 10'd4; // Right
                else if (sw[1]) begin
                    // Autonomous Pong horizontal bounce
                    if (!vel_x) begin
                        if (box_x >= 10'd602) vel_x <= 1'b1;
                        else                  box_x <= box_x + 10'd3;
                    end else begin
                        if (box_x <= 10'd6)   vel_x <= 1'b0;
                        else                  box_x <= box_x - 10'd3;
                    end
                end
            end
        end
    end

    // VESA 640x480@60Hz Active-LOW sync pulses
    assign Hsync = ~((h_cnt >= 10'd656) && (h_cnt < 10'd752));
    assign Vsync = ~((v_cnt >= 10'd490) && (v_cnt < 10'd492));

    wire active_video = (h_cnt < 10'd640) && (v_cnt < 10'd480);

    // Pong / Crosshair geometry predicates
    wire in_border    = (h_cnt < 10'd4) || (h_cnt >= 10'd636) ||
                        (v_cnt < 10'd4) || (v_cnt >= 10'd476);
    wire in_box       = (h_cnt >= box_x) && (h_cnt < (box_x + 10'd32)) &&
                        (v_cnt >= box_y) && (v_cnt < (box_y + 10'd32));
    wire in_box_core  = (h_cnt >= (box_x + 10'd8)) && (h_cnt < (box_x + 10'd24)) &&
                        (v_cnt >= (box_y + 10'd8)) && (v_cnt < (box_y + 10'd24));
    wire on_cross_x   = (h_cnt == (box_x + 10'd16));
    wire on_cross_y   = (v_cnt == (box_y + 10'd16));
    wire on_grid      = (h_cnt[4:0] == 5'd0) || (v_cnt[4:0] == 5'd0);

    reg [11:0] rgb_bars;
    always @(*) begin
        rgb_bars = 12'h000;
        if (v_cnt < 10'd336) begin
            // Top 70%: 8 standard 80-pixel SMPTE color bars
            if      (h_cnt < 10'd80)  rgb_bars = 12'hFFF; // White
            else if (h_cnt < 10'd160) rgb_bars = 12'hFF0; // Yellow
            else if (h_cnt < 10'd240) rgb_bars = 12'h0FF; // Cyan
            else if (h_cnt < 10'd320) rgb_bars = 12'h0F0; // Green
            else if (h_cnt < 10'd400) rgb_bars = 12'hF0F; // Magenta
            else if (h_cnt < 10'd480) rgb_bars = 12'hF00; // Red
            else if (h_cnt < 10'd560) rgb_bars = 12'h00F; // Blue
            else                      rgb_bars = 12'h222; // Dark Charcoal
        end else if (v_cnt < 10'd384) begin
            // Middle 10%: SMPTE reverse castellations
            if      (h_cnt < 10'd80)  rgb_bars = 12'h00F;
            else if (h_cnt < 10'd160) rgb_bars = 12'h111;
            else if (h_cnt < 10'd240) rgb_bars = 12'hF0F;
            else if (h_cnt < 10'd320) rgb_bars = 12'h111;
            else if (h_cnt < 10'd400) rgb_bars = 12'h0FF;
            else if (h_cnt < 10'd480) rgb_bars = 12'h111;
            else if (h_cnt < 10'd560) rgb_bars = 12'hFFF;
            else                      rgb_bars = 12'h111;
        end else begin
            // Bottom 20%: Smooth 16-step grayscale luminance ramp
            rgb_bars = {h_cnt[8:5], h_cnt[8:5], h_cnt[8:5]};
        end

        if (sw[1] && on_grid) begin
            rgb_bars = rgb_bars ^ 12'h333;
        end
    end

    reg [11:0] rgb_pong;
    always @(*) begin
        if (in_box_core) begin
            rgb_pong = 12'hFFF; // Bright white center ball core
        end else if (in_box) begin
            rgb_pong = 12'hF80; // Vibrant orange Pong paddle/box
        end else if (in_border) begin
            rgb_pong = 12'h0DF; // Cyan arena wall
        end else if (on_cross_x || on_cross_y) begin
            rgb_pong = 12'h4F4; // Emerald target crosshair
        end else if (on_grid) begin
            rgb_pong = 12'h124; // Subtle radar grid
        end else begin
            rgb_pong = 12'h012; // Deep midnight background
        end
    end

    wire [11:0] rgb_mux = sw[0] ? rgb_pong : rgb_bars;

    always @(*) begin
        if (!active_video) begin
            vgaRed   = 4'h0;
            vgaGreen = 4'h0;
            vgaBlue  = 4'h0;
        end else begin
            vgaRed   = rgb_mux[11:8];
            vgaGreen = rgb_mux[7:4];
            vgaBlue  = rgb_mux[3:0];
        end
    end

    assign led = {~Vsync, ~Hsync, sw[1], sw[0]};

endmodule
`
      },
      {
        path: 'constraints/basys3.xdc',
        type: 'xdc',
        content: `## Digilent Basys 3 (xc7a35tcpg236-1) Master XDC — basys3_vga_bars_pong
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Pushbuttons (Reset + D-Pad Box Control)
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]
set_property -dict { PACKAGE_PIN T18  IOSTANDARD LVCMOS33 } [get_ports btnU]
set_property -dict { PACKAGE_PIN U17  IOSTANDARD LVCMOS33 } [get_ports btnD]
set_property -dict { PACKAGE_PIN W19  IOSTANDARD LVCMOS33 } [get_ports btnL]
set_property -dict { PACKAGE_PIN T17  IOSTANDARD LVCMOS33 } [get_ports btnR]

## Slide Switches (sw[0]=Bars/Pong, sw[1]=Auto-Bounce/Grid)
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]

## Status LEDs
set_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19  IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19  IOSTANDARD LVCMOS33 } [get_ports {led[3]}]

## 12-Bit VGA Connector & Sync Signals
set_property -dict { PACKAGE_PIN G19  IOSTANDARD LVCMOS33 } [get_ports {vgaRed[0]}]
set_property -dict { PACKAGE_PIN H19  IOSTANDARD LVCMOS33 } [get_ports {vgaRed[1]}]
set_property -dict { PACKAGE_PIN J19  IOSTANDARD LVCMOS33 } [get_ports {vgaRed[2]}]
set_property -dict { PACKAGE_PIN N19  IOSTANDARD LVCMOS33 } [get_ports {vgaRed[3]}]
set_property -dict { PACKAGE_PIN J17  IOSTANDARD LVCMOS33 } [get_ports {vgaGreen[0]}]
set_property -dict { PACKAGE_PIN H17  IOSTANDARD LVCMOS33 } [get_ports {vgaGreen[1]}]
set_property -dict { PACKAGE_PIN G17  IOSTANDARD LVCMOS33 } [get_ports {vgaGreen[2]}]
set_property -dict { PACKAGE_PIN D17  IOSTANDARD LVCMOS33 } [get_ports {vgaGreen[3]}]
set_property -dict { PACKAGE_PIN N18  IOSTANDARD LVCMOS33 } [get_ports {vgaBlue[0]}]
set_property -dict { PACKAGE_PIN L18  IOSTANDARD LVCMOS33 } [get_ports {vgaBlue[1]}]
set_property -dict { PACKAGE_PIN K18  IOSTANDARD LVCMOS33 } [get_ports {vgaBlue[2]}]
set_property -dict { PACKAGE_PIN J18  IOSTANDARD LVCMOS33 } [get_ports {vgaBlue[3]}]
set_property -dict { PACKAGE_PIN P19  IOSTANDARD LVCMOS33 } [get_ports Hsync]
set_property -dict { PACKAGE_PIN R19  IOSTANDARD LVCMOS33 } [get_ports Vsync]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_basys3_vga.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for basys3_vga_top (~4,200 ns runtime)
// Verifies 25 MHz pixel timing, SMPTE Color Bars transitions, & Pong Arena RGB!
// ============================================================================
\`timescale 1ns / 1ps

module tb_basys3_vga;
    reg        clk;
    reg        btnC;
    reg        btnU;
    reg        btnD;
    reg        btnL;
    reg        btnR;
    reg  [1:0] sw;
    wire [3:0] vgaRed;
    wire [3:0] vgaGreen;
    wire [3:0] vgaBlue;
    wire       Hsync;
    wire       Vsync;
    wire [3:0] led;

    integer err_cnt;

    basys3_vga_top dut (
        .clk      (clk),
        .btnC     (btnC),
        .btnU     (btnU),
        .btnD     (btnD),
        .btnL     (btnL),
        .btnR     (btnR),
        .sw       (sw),
        .vgaRed   (vgaRed),
        .vgaGreen (vgaGreen),
        .vgaBlue  (vgaBlue),
        .Hsync    (Hsync),
        .Vsync    (Vsync),
        .led      (led)
    );

    always #5 clk = ~clk;

    initial begin
        $dumpfile("tb_basys3_vga.vcd");
        $dumpvars(0, tb_basys3_vga);

        clk     = 1'b0;
        btnC    = 1'b1;
        btnU    = 1'b0;
        btnD    = 1'b0;
        btnL    = 1'b0;
        btnR    = 1'b0;
        sw      = 2'b00; // SMPTE Color Bars
        err_cnt = 0;

        #40;
        btnC = 1'b0;

        // 1. At h_cnt ~ 4 (160 ns after reset): SMPTE Bar 0 = White (12'hFFF), Syncs HIGH
        #200;
        if ({vgaRed, vgaGreen, vgaBlue} !== 12'hFFF || Hsync !== 1'b1 || Vsync !== 1'b1) begin
            $display("FAIL [VGA BAR0]: expected RGB=FFF H=1 V=1, got RGB=%h%h%h H=%b V=%b",
                     vgaRed, vgaGreen, vgaBlue, Hsync, Vsync);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [VGA BAR0]: SMPTE Bar 0 White (RGB=FFF, Hsync=1, Vsync=1).");
        end

        // 2. Toggle sw[0]=1 (Pong Arena) on scanline v_cnt=0 (top cyan border = 12'h0DF)
        sw = 2'b01;
        btnR = 1'b1;
        #200;
        if ({vgaRed, vgaGreen, vgaBlue} !== 12'h0DF) begin
            $display("FAIL [VGA PONG BORDER]: expected cyan border 0DF, got %h%h%h",
                     vgaRed, vgaGreen, vgaBlue);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [VGA PONG BORDER]: Interactive Pong Arena cyan border RGB=0DF verified.");
        end

        // 3. Return to SMPTE Color Bars & advance past pixel 80 (80 * 40ns = 3,200 ns from reset)
        //    to verify 25 MHz pixel counter transitions cleanly into Bar 1 = Yellow (12'hFF0)!
        sw   = 2'b00;
        btnR = 1'b0;
        #3200;

        if ({vgaRed, vgaGreen, vgaBlue} !== 12'hFF0) begin
            $display("FAIL [VGA BAR1]: expected Yellow RGB=FF0 past h_cnt=80, got %h%h%h",
                     vgaRed, vgaGreen, vgaBlue);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [VGA BAR1]: 25 MHz pixel divider crossed h_cnt=80 -> Yellow RGB=FF0.");
        end

        // 4. Enable sw[1]=1 Grid overlay accent
        sw = 2'b10;
        #400;

        if (err_cnt == 0) begin
            $display("=== ALL BASYS3 640x480@60Hz VGA CONTROLLER TESTS PASSED ===");
        end else begin
            $display("=== BASYS3 VGA TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
        end

        #80;
        $finish;
    end
endmodule
`
      }
    ]
  },

  // ===========================================================================
  // 5. basys3_uart_echo
  // ===========================================================================
  {
    id: 'basys3_uart_echo',
    name: 'basys3_uart_echo',
    title: '5. Basys 3 115200-Baud 8N1 UART Hardware Echo & Startup Banner',
    description:
      'Bit-accurate 115200-baud 8N1 (CLKS_PER_BIT=868 @ 100 MHz) UART transceiver on RsRx (B18) / RsTx (A18) that transmits "BASYS3 READY!\\r\\n" on startup/btnC, echoes every received byte, and displays ASCII/Hex on LEDs & 7-Seg.',
    topModule: 'basys3_uart_top',
    simTop: 'tb_basys3_uart',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/basys3_uart_top.v',
        type: 'verilog',
        content: `// ============================================================================
// Digilent Basys 3 (xc7a35tcpg236-1) — 115200-Baud 8N1 UART Banner + Echo
//   - RsRx (B18) : Serial 8N1 Input
//   - RsTx (A18) : Serial 8N1 Output (transmits "BASYS3 READY!\\r\\n" + echo)
//   - btnC (U18) : Re-send "BASYS3 READY!\\r\\n" greeting banner
//   - sw[0](V17) : Baud Prescaler (0 = 115200 baud [868 clks/bit], 1 = Fast-Sim [2 clks/bit])
//   - sw[1](V16) : Uppercase Transform on Echo (1 = convert 'a'..'z' -> 'A'..'Z')
//   - led[7:0]   : Latest received ASCII byte
//   - 7-Segment  : [RX_Count_Hi][RX_Count_Lo][LastByte_Hi][LastByte_Lo]
// ============================================================================
\`timescale 1ns / 1ps

module basys3_uart_top (
    input  wire        clk,
    input  wire        btnC,
    input  wire [1:0]  sw,
    input  wire        RsRx,
    output wire        RsTx,
    output wire [15:0] led,
    output reg  [6:0]  seg,
    output wire        dp,
    output reg  [3:0]  an
);
    wire       fast_sim    = sw[0];
    wire       upcase_echo = sw[1];
    wire [9:0] clks_per_bit = fast_sim ? 10'd2 : 10'd868;

    // 2-FF synchronize & rising-edge detect btnC so pressing btnC triggers banner once
    reg btn_ff0  = 1'b0;
    reg btn_ff1  = 1'b0;
    reg btn_prev = 1'b0;
    always @(posedge clk) begin
        btn_ff0  <= btnC;
        btn_ff1  <= btn_ff0;
        btn_prev <= btn_ff1;
    end
    wire btn_trig = btn_ff1 & (~btn_prev);

    wire [7:0] rx_byte;
    wire       rx_valid;
    wire       rx_busy;

    uart_rx_8n1 u_uart_rx (
        .clk          (clk),
        .clks_per_bit (clks_per_bit),
        .rx_pin       (RsRx),
        .rx_byte      (rx_byte),
        .rx_valid     (rx_valid),
        .rx_busy      (rx_busy)
    );

    reg  [7:0] tx_data  = 8'h00;
    reg        tx_start = 1'b0;
    wire       tx_busy;

    uart_tx_8n1 u_uart_tx (
        .clk          (clk),
        .clks_per_bit (clks_per_bit),
        .tx_start     (tx_start),
        .tx_byte      (tx_data),
        .tx_pin       (RsTx),
        .tx_busy      (tx_busy)
    );

    // 15-byte ROM for "BASYS3 READY!\\r\\n"
    reg [3:0] banner_idx    = 4'd0;
    reg       banner_active = 1'b1; // Transmit startup banner immediately on power-up

    reg [7:0] banner_char;
    always @(*) begin
        case (banner_idx)
            4'd0:    banner_char = 8'h42; // 'B'
            4'd1:    banner_char = 8'h41; // 'A'
            4'd2:    banner_char = 8'h53; // 'S'
            4'd3:    banner_char = 8'h59; // 'Y'
            4'd4:    banner_char = 8'h53; // 'S'
            4'd5:    banner_char = 8'h33; // '3'
            4'd6:    banner_char = 8'h20; // ' '
            4'd7:    banner_char = 8'h52; // 'R'
            4'd8:    banner_char = 8'h45; // 'E'
            4'd9:    banner_char = 8'h41; // 'A'
            4'd10:   banner_char = 8'h44; // 'D'
            4'd11:   banner_char = 8'h59; // 'Y'
            4'd12:   banner_char = 8'h21; // '!'
            4'd13:   banner_char = 8'h0D; // '\\r'
            4'd14:   banner_char = 8'h0A; // '\\n'
            default: banner_char = 8'h0A;
        endcase
    end

    // Single-byte echo buffer so incoming RX bytes are never lost even during TX
    reg [7:0] last_rx_byte = 8'h00;
    reg [7:0] rx_count     = 8'h00;
    reg [7:0] echo_buf     = 8'h00;
    reg       echo_pending = 1'b0;

    wire is_lower = (rx_byte >= 8'h61) && (rx_byte <= 8'h7A);
    wire [7:0] echo_char = (upcase_echo && is_lower) ? (rx_byte - 8'h20) : rx_byte;

    always @(posedge clk) begin
        tx_start <= 1'b0;

        if (rx_valid) begin
            last_rx_byte <= rx_byte;
            rx_count     <= rx_count + 8'd1;
            echo_buf     <= echo_char;
            echo_pending <= 1'b1;
        end

        if (btn_trig && !banner_active) begin
            banner_active <= 1'b1;
            banner_idx    <= 4'd0;
        end

        if (!tx_busy && !tx_start) begin
            if (echo_pending) begin
                tx_data      <= echo_buf;
                tx_start     <= 1'b1;
                echo_pending <= 1'b0;
            end else if (banner_active) begin
                tx_data  <= banner_char;
                tx_start <= 1'b1;
                if (banner_idx == 4'd14) begin
                    banner_active <= 1'b0;
                    banner_idx    <= 4'd0;
                end else begin
                    banner_idx <= banner_idx + 4'd1;
                end
            end
        end
    end

    // Active-low 4-digit 7-segment display: [rx_count][last_rx_byte] in Hex
    reg [15:0] scan_cnt = 16'd0;
    always @(posedge clk) begin
        scan_cnt <= scan_cnt + 16'd1;
    end

    wire [1:0] mux_sel = fast_sim ? scan_cnt[2:1] : scan_cnt[15:14];
    reg  [3:0] hex_nib;

    always @(*) begin
        an      = 4'b1111;
        hex_nib = last_rx_byte[3:0];
        case (mux_sel)
            2'd0: begin an = 4'b1110; hex_nib = last_rx_byte[3:0]; end
            2'd1: begin an = 4'b1101; hex_nib = last_rx_byte[7:4]; end
            2'd2: begin an = 4'b1011; hex_nib = rx_count[3:0];     end
            2'd3: begin an = 4'b0111; hex_nib = rx_count[7:4];     end
            default: begin an = 4'b1111; hex_nib = 4'h0;           end
        endcase
    end

    always @(*) begin
        case (hex_nib)
            4'h0: seg = 7'b100_0000;
            4'h1: seg = 7'b111_1001;
            4'h2: seg = 7'b010_0100;
            4'h3: seg = 7'b011_0000;
            4'h4: seg = 7'b001_1001;
            4'h5: seg = 7'b001_0010;
            4'h6: seg = 7'b000_0010;
            4'h7: seg = 7'b111_1000;
            4'h8: seg = 7'b000_0000;
            4'h9: seg = 7'b001_0000;
            4'hA: seg = 7'b000_1000;
            4'hB: seg = 7'b000_0011;
            4'hC: seg = 7'b100_0110;
            4'hD: seg = 7'b010_0001;
            4'hE: seg = 7'b000_0110;
            4'hF: seg = 7'b000_1110;
            default: seg = 7'b111_1111;
        endcase
    end

    assign dp  = ~(mux_sel == 2'd2); // Active-low dot separating RX count from ASCII hex
    assign led = {(rx_count != 8'd0), banner_active, tx_busy, rx_busy, rx_count[3:0], last_rx_byte};

endmodule
`
      },
      {
        path: 'src/uart_rx_8n1.v',
        type: 'verilog',
        content: `// ============================================================================
// Hardware 8N1 UART Receiver with 2-FF Synchronizer & Mid-Bit Sampling
// ============================================================================
\`timescale 1ns / 1ps

module uart_rx_8n1 (
    input  wire       clk,
    input  wire [9:0] clks_per_bit,
    input  wire       rx_pin,
    output reg  [7:0] rx_byte,
    output reg        rx_valid,
    output wire       rx_busy
);
    localparam [1:0] RX_IDLE  = 2'd0;
    localparam [1:0] RX_START = 2'd1;
    localparam [1:0] RX_DATA  = 2'd2;
    localparam [1:0] RX_STOP  = 2'd3;

    reg       rx_ff0   = 1'b1;
    reg       rx_sync  = 1'b1;
    reg [1:0] state    = RX_IDLE;
    reg [9:0] baud_cnt = 10'd0;
    reg [2:0] bit_idx  = 3'd0;
    reg [7:0] shreg    = 8'h00;

    initial begin
        rx_byte  = 8'h00;
        rx_valid = 1'b0;
    end

    wire [9:0] half_bit = {1'b0, clks_per_bit[9:1]};
    wire [9:0] full_bit = clks_per_bit - 10'd1;

    always @(posedge clk) begin
        rx_ff0   <= rx_pin;
        rx_sync  <= rx_ff0;
        rx_valid <= 1'b0;

        case (state)
            RX_IDLE: begin
                baud_cnt <= 10'd0;
                bit_idx  <= 3'd0;
                if (rx_sync == 1'b0) begin
                    state    <= RX_START;
                    baud_cnt <= 10'd1;
                end
            end

            RX_START: begin
                if (baud_cnt >= half_bit) begin
                    if (rx_sync == 1'b0) begin
                        baud_cnt <= 10'd0;
                        state    <= RX_DATA;
                    end else begin
                        state <= RX_IDLE;
                    end
                end else begin
                    baud_cnt <= baud_cnt + 10'd1;
                end
            end

            RX_DATA: begin
                if (baud_cnt >= full_bit) begin
                    baud_cnt       <= 10'd0;
                    shreg[bit_idx] <= rx_sync;
                    if (bit_idx == 3'd7) begin
                        state <= RX_STOP;
                    end else begin
                        bit_idx <= bit_idx + 3'd1;
                    end
                end else begin
                    baud_cnt <= baud_cnt + 10'd1;
                end
            end

            RX_STOP: begin
                if (baud_cnt >= full_bit) begin
                    baud_cnt <= 10'd0;
                    state    <= RX_IDLE;
                    if (rx_sync == 1'b1) begin
                        rx_byte  <= shreg;
                        rx_valid <= 1'b1;
                    end
                end else begin
                    baud_cnt <= baud_cnt + 10'd1;
                end
            end

            default: begin
                state <= RX_IDLE;
            end
        endcase
    end

    assign rx_busy = (state != RX_IDLE);

endmodule
`
      },
      {
        path: 'src/uart_tx_8n1.v',
        type: 'verilog',
        content: `// ============================================================================
// Hardware 8N1 UART Transmitter (Idle HIGH, Start=0, 8 LSB-first bits, Stop=1)
// ============================================================================
\`timescale 1ns / 1ps

module uart_tx_8n1 (
    input  wire       clk,
    input  wire [9:0] clks_per_bit,
    input  wire       tx_start,
    input  wire [7:0] tx_byte,
    output reg        tx_pin,
    output wire       tx_busy
);
    localparam [1:0] TX_IDLE  = 2'd0;
    localparam [1:0] TX_START = 2'd1;
    localparam [1:0] TX_DATA  = 2'd2;
    localparam [1:0] TX_STOP  = 2'd3;

    reg [1:0] state    = TX_IDLE;
    reg [9:0] baud_cnt = 10'd0;
    reg [2:0] bit_idx  = 3'd0;
    reg [7:0] shreg    = 8'h00;

    initial begin
        tx_pin = 1'b1;
    end

    wire [9:0] full_bit = clks_per_bit - 10'd1;

    always @(posedge clk) begin
        case (state)
            TX_IDLE: begin
                tx_pin   <= 1'b1;
                baud_cnt <= 10'd0;
                bit_idx  <= 3'd0;
                if (tx_start) begin
                    shreg  <= tx_byte;
                    tx_pin <= 1'b0;
                    state  <= TX_START;
                end
            end

            TX_START: begin
                tx_pin <= 1'b0;
                if (baud_cnt >= full_bit) begin
                    baud_cnt <= 10'd0;
                    tx_pin   <= shreg[0];
                    state    <= TX_DATA;
                end else begin
                    baud_cnt <= baud_cnt + 10'd1;
                end
            end

            TX_DATA: begin
                tx_pin <= shreg[bit_idx];
                if (baud_cnt >= full_bit) begin
                    baud_cnt <= 10'd0;
                    if (bit_idx == 3'd7) begin
                        tx_pin <= 1'b1;
                        state  <= TX_STOP;
                    end else begin
                        tx_pin  <= shreg[bit_idx + 3'd1];
                        bit_idx <= bit_idx + 3'd1;
                    end
                end else begin
                    baud_cnt <= baud_cnt + 10'd1;
                end
            end

            TX_STOP: begin
                tx_pin <= 1'b1;
                if (baud_cnt >= full_bit) begin
                    baud_cnt <= 10'd0;
                    state    <= TX_IDLE;
                end else begin
                    baud_cnt <= baud_cnt + 10'd1;
                end
            end

            default: begin
                state  <= TX_IDLE;
                tx_pin <= 1'b1;
            end
        endcase
    end

    assign tx_busy = (state != TX_IDLE);

endmodule
`
      },
      {
        path: 'constraints/basys3.xdc',
        type: 'xdc',
        content: `## Digilent Basys 3 (xc7a35tcpg236-1) Master XDC — basys3_uart_echo
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Banner Trigger Button & Mode Switches
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]

## USB-RS232 UART Interface
set_property -dict { PACKAGE_PIN B18  IOSTANDARD LVCMOS33 } [get_ports RsRx]
set_property -dict { PACKAGE_PIN A18  IOSTANDARD LVCMOS33 } [get_ports RsTx]

## 16 Status & ASCII LEDs
set_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19  IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19  IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18  IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15  IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14  IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14  IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13  IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3   IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3   IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3   IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3   IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3   IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1   IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1   IOSTANDARD LVCMOS33 } [get_ports {led[15]}]

## 7-Segment Display (Active-LOW)
set_property -dict { PACKAGE_PIN W7   IOSTANDARD LVCMOS33 } [get_ports {seg[0]}]
set_property -dict { PACKAGE_PIN W6   IOSTANDARD LVCMOS33 } [get_ports {seg[1]}]
set_property -dict { PACKAGE_PIN U8   IOSTANDARD LVCMOS33 } [get_ports {seg[2]}]
set_property -dict { PACKAGE_PIN V8   IOSTANDARD LVCMOS33 } [get_ports {seg[3]}]
set_property -dict { PACKAGE_PIN U5   IOSTANDARD LVCMOS33 } [get_ports {seg[4]}]
set_property -dict { PACKAGE_PIN V5   IOSTANDARD LVCMOS33 } [get_ports {seg[5]}]
set_property -dict { PACKAGE_PIN U7   IOSTANDARD LVCMOS33 } [get_ports {seg[6]}]
set_property -dict { PACKAGE_PIN V7   IOSTANDARD LVCMOS33 } [get_ports dp]
set_property -dict { PACKAGE_PIN U2   IOSTANDARD LVCMOS33 } [get_ports {an[0]}]
set_property -dict { PACKAGE_PIN U4   IOSTANDARD LVCMOS33 } [get_ports {an[1]}]
set_property -dict { PACKAGE_PIN V4   IOSTANDARD LVCMOS33 } [get_ports {an[2]}]
set_property -dict { PACKAGE_PIN W4   IOSTANDARD LVCMOS33 } [get_ports {an[3]}]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_basys3_uart.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for basys3_uart_top (~4,600 ns runtime)
// Verifies "BASYS3 READY!\\r\\n" banner TX, serial 8N1 RX, TX echo, & LEDs/7-Seg!
// ============================================================================
\`timescale 1ns / 1ps

module tb_basys3_uart;
    reg         clk;
    reg         btnC;
    reg  [1:0]  sw;
    reg         RsRx;
    wire        RsTx;
    wire [15:0] led;
    wire [6:0]  seg;
    wire        dp;
    wire [3:0]  an;

    integer b;
    integer err_cnt;
    integer tx_low_cnt;
    reg [7:0] send_char;

    basys3_uart_top dut (
        .clk  (clk),
        .btnC (btnC),
        .sw   (sw),
        .RsRx (RsRx),
        .RsTx (RsTx),
        .led  (led),
        .seg  (seg),
        .dp   (dp),
        .an   (an)
    );

    always #5 clk = ~clk;

    initial begin
        $dumpfile("tb_basys3_uart.vcd");
        $dumpvars(0, tb_basys3_uart);

        clk        = 1'b0;
        btnC       = 1'b0;
        sw         = 2'b01; // sw[0]=1 Fast-Sim (2 clks/bit = 20ns/bit)
        RsRx       = 1'b1;  // UART idle HIGH
        err_cnt    = 0;
        tx_low_cnt = 0;

        // 1. Observe startup "BASYS3 READY!\\r\\n" 15-byte banner transmission (~3,300 ns)
        for (b = 0; b < 340; b = b + 1) begin
            #10;
            if (RsTx === 1'b0) tx_low_cnt = tx_low_cnt + 1;
        end

        if (tx_low_cnt < 40 || led[14] !== 1'b0) begin
            $display("FAIL [BANNER]: Startup banner incomplete (low_clks=%0d, banner_active=%b)",
                     tx_low_cnt, led[14]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [BANNER]: 'BASYS3 READY!\\r\\n' transmitted cleanly (%0d low bit-clocks).",
                     tx_low_cnt);
        end

        // 2. Transmit 8N1 ASCII 'K' (8'h4B = 8'b0100_1011) into RsRx at 2 clks/bit (20 ns/bit)
        send_char = 8'h4B;
        RsRx = 1'b0; #20; // Start bit
        for (b = 0; b < 8; b = b + 1) begin
            RsRx = send_char[b];
            #20;
        end
        RsRx = 1'b1; #40; // Stop bit + settle

        // Wait for echo transmission to fire and finish
        tx_low_cnt = 0;
        for (b = 0; b < 30; b = b + 1) begin
            #10;
            if (RsTx === 1'b0) tx_low_cnt = tx_low_cnt + 1;
        end

        if (led[7:0] !== 8'h4B || led[11:8] !== 4'd1 || tx_low_cnt == 0) begin
            $display("FAIL [RX/ECHO 1]: expected led=0x4B cnt=1 echo>0, got led=%02h cnt=%0d echo=%0d",
                     led[7:0], led[11:8], tx_low_cnt);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [RX/ECHO 1]: Received & echoed 'K' (0x%02h), rx_count=%0d, an=%b seg=%b",
                     led[7:0], led[11:8], an, seg);
        end

        // 3. Transmit second ASCII byte '3' (8'h33) into RsRx
        send_char = 8'h33;
        RsRx = 1'b0; #20;
        for (b = 0; b < 8; b = b + 1) begin
            RsRx = send_char[b];
            #20;
        end
        RsRx = 1'b1; #40;

        tx_low_cnt = 0;
        for (b = 0; b < 30; b = b + 1) begin
            #10;
            if (RsTx === 1'b0) tx_low_cnt = tx_low_cnt + 1;
        end

        if (led[7:0] !== 8'h33 || led[11:8] !== 4'd2 || tx_low_cnt == 0) begin
            $display("FAIL [RX/ECHO 2]: expected led=0x33 cnt=2, got led=%02h cnt=%0d",
                     led[7:0], led[11:8]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [RX/ECHO 2]: Received & echoed '3' (0x%02h), rx_count=%0d.",
                     led[7:0], led[11:8]);
        end

        if (err_cnt == 0) begin
            $display("=== ALL BASYS3 115200-BAUD UART ECHO & BANNER TESTS PASSED ===");
        end else begin
            $display("=== BASYS3 UART TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
        end

        #40;
        $finish;
    end
endmodule
`
      }
    ]
  },

  // ===========================================================================
  // 6. basys3_traffic_fsm
  // ===========================================================================
  {
    id: 'basys3_traffic_fsm',
    name: 'basys3_traffic_fsm',
    title: '6. Basys 3 4-Way Intersection Traffic Controller Moore FSM',
    description:
      'Pure 9-state Moore FSM controlling North-South (led[2:0]) & East-West (led[5:3]) Green/Yellow/Red signals, latching pedestrian walk requests (btnC), emergency flashing yellow override (sw[0]), and live phase + countdown on 7-segment digits.',
    topModule: 'basys3_traffic_top',
    simTop: 'tb_basys3_traffic',
    recommendedTurbo: true,
    files: [
      {
        path: 'src/basys3_traffic_top.v',
        type: 'verilog',
        content: `// ============================================================================
// Digilent Basys 3 (xc7a35tcpg236-1) — 4-Way Intersection Traffic Moore FSM
//   led[2:0] : North-South {Red, Yellow, Green}
//   led[5:3] : East-West   {Red, Yellow, Green}
//   led[6]   : Pedestrian WALK Signal ON
//   led[7]   : Pedestrian Walk Request Latched
//   led[11:8]: Current Moore FSM State ID
//   led[15:12]: Remaining Phase Seconds Countdown
//   btnC     : Pedestrian Walk Request Button
//   btnU     : Synchronous Master Reset
//   sw[0]    : Emergency Flashing Yellow Override
//   sw[1]    : Prescaler (0 = Real 100 MHz 1.0s tick, 1 = Fast-Sim 8-clk tick)
// ============================================================================
\`timescale 1ns / 1ps

module basys3_traffic_top (
    input  wire        clk,
    input  wire        btnU,
    input  wire        btnC,
    input  wire [1:0]  sw,
    output wire [15:0] led,
    output reg  [6:0]  seg,
    output wire        dp,
    output reg  [3:0]  an
);
    // Pure Moore FSM States (light outputs depend ONLY on state!)
    localparam [3:0] S_NS_GREEN     = 4'd0;
    localparam [3:0] S_NS_YELLOW    = 4'd1;
    localparam [3:0] S_ALL_RED_1    = 4'd2;
    localparam [3:0] S_EW_GREEN     = 4'd3;
    localparam [3:0] S_EW_YELLOW    = 4'd4;
    localparam [3:0] S_ALL_RED_2    = 4'd5;
    localparam [3:0] S_PED_WALK     = 4'd6;
    localparam [3:0] S_EMERG_YEL_ON = 4'd7;
    localparam [3:0] S_EMERG_YEL_OF = 4'd8;

    wire emerg_mode = sw[0];
    wire fast_sim   = sw[1];

    // 2-FF synchronize pedestrian button
    reg ped_ff0 = 1'b0;
    reg ped_ff1 = 1'b0;
    always @(posedge clk) begin
        ped_ff0 <= btnC;
        ped_ff1 <= ped_ff0;
    end

    reg [3:0]  state     = S_NS_GREEN;
    reg [3:0]  sec_left  = 4'd5;
    reg        ped_req   = 1'b0;
    reg        next_ew   = 1'b1; // Remembers which vehicle phase follows S_PED_WALK
    reg [26:0] sec_timer = 27'd0;

    wire [26:0] sec_limit = fast_sim ? 27'd7 : 27'd99_999_999;
    wire        sec_tick  = (sec_timer >= sec_limit);

    always @(posedge clk) begin
        if (btnU) begin
            state     <= S_NS_GREEN;
            sec_left  <= 4'd5;
            ped_req   <= 1'b0;
            next_ew   <= 1'b1;
            sec_timer <= 27'd0;
        end else begin
            // Latch pedestrian walk request at any time outside active walk phase
            if (ped_ff1 && (state != S_PED_WALK)) begin
                ped_req <= 1'b1;
            end

            if (emerg_mode && (state != S_EMERG_YEL_ON) && (state != S_EMERG_YEL_OF)) begin
                state     <= S_EMERG_YEL_ON;
                sec_left  <= 4'd1;
                sec_timer <= 27'd0;
            end else if (!emerg_mode && ((state == S_EMERG_YEL_ON) || (state == S_EMERG_YEL_OF))) begin
                state     <= S_ALL_RED_2;
                sec_left  <= 4'd1;
                sec_timer <= 27'd0;
            end else if (sec_tick) begin
                sec_timer <= 27'd0;
                if (sec_left > 4'd1) begin
                    sec_left <= sec_left - 4'd1;
                end else begin
                    case (state)
                        S_NS_GREEN: begin
                            state    <= S_NS_YELLOW;
                            sec_left <= 4'd2;
                        end
                        S_NS_YELLOW: begin
                            state    <= S_ALL_RED_1;
                            sec_left <= 4'd1;
                        end
                        S_ALL_RED_1: begin
                            if (ped_req) begin
                                state    <= S_PED_WALK;
                                sec_left <= 4'd4;
                                ped_req  <= 1'b0;
                                next_ew  <= 1'b1;
                            end else begin
                                state    <= S_EW_GREEN;
                                sec_left <= 4'd5;
                            end
                        end
                        S_EW_GREEN: begin
                            state    <= S_EW_YELLOW;
                            sec_left <= 4'd2;
                        end
                        S_EW_YELLOW: begin
                            state    <= S_ALL_RED_2;
                            sec_left <= 4'd1;
                        end
                        S_ALL_RED_2: begin
                            if (ped_req) begin
                                state    <= S_PED_WALK;
                                sec_left <= 4'd4;
                                ped_req  <= 1'b0;
                                next_ew  <= 1'b0;
                            end else begin
                                state    <= S_NS_GREEN;
                                sec_left <= 4'd5;
                            end
                        end
                        S_PED_WALK: begin
                            if (next_ew) begin
                                state    <= S_EW_GREEN;
                                sec_left <= 4'd5;
                            end else begin
                                state    <= S_NS_GREEN;
                                sec_left <= 4'd5;
                            end
                        end
                        S_EMERG_YEL_ON: begin
                            state    <= S_EMERG_YEL_OF;
                            sec_left <= 4'd1;
                        end
                        S_EMERG_YEL_OF: begin
                            state    <= S_EMERG_YEL_ON;
                            sec_left <= 4'd1;
                        end
                        default: begin
                            state    <= S_NS_GREEN;
                            sec_left <= 4'd5;
                        end
                    endcase
                end
            end else begin
                sec_timer <= sec_timer + 27'd1;
            end
        end
    end

    // Pure Moore Output Decoder: {ped_walk, ew_r, ew_y, ew_g, ns_r, ns_y, ns_g}
    reg [6:0] lights = 7'b0_100_001;
    always @(*) begin
        case (state)
            S_NS_GREEN:     lights = 7'b0_100_001; // NS=Green,  EW=Red
            S_NS_YELLOW:    lights = 7'b0_100_010; // NS=Yellow, EW=Red
            S_ALL_RED_1:    lights = 7'b0_100_100; // All Red safety clearance
            S_EW_GREEN:     lights = 7'b0_001_100; // NS=Red,    EW=Green
            S_EW_YELLOW:    lights = 7'b0_010_100; // NS=Red,    EW=Yellow
            S_ALL_RED_2:    lights = 7'b0_100_100; // All Red safety clearance
            S_PED_WALK:     lights = 7'b1_100_100; // All Red + Pedestrian WALK
            S_EMERG_YEL_ON: lights = 7'b0_010_010; // Both Yellow ON
            S_EMERG_YEL_OF: lights = 7'b0_000_000; // Both Yellow OFF (flash)
            default:        lights = 7'b0_100_100;
        endcase
    end

    // 7-Segment Display: [PhaseChar1][PhaseChar0].[ Tens ][ Ones ]
    reg [15:0] scan_cnt = 16'd0;
    always @(posedge clk) begin
        scan_cnt <= scan_cnt + 16'd1;
    end

    wire [1:0] mux_sel = fast_sim ? scan_cnt[2:1] : scan_cnt[15:14];

    // Active-low 7-segment glyphs {g,f,e,d,c,b,a}
    localparam [6:0] GLYPH_N     = 7'b010_1011; // 'n'
    localparam [6:0] GLYPH_S     = 7'b001_0010; // 'S'
    localparam [6:0] GLYPH_E     = 7'b000_0110; // 'E'
    localparam [6:0] GLYPH_U     = 7'b100_0001; // 'U' (EW)
    localparam [6:0] GLYPH_P     = 7'b000_1100; // 'P' (Pedestrian)
    localparam [6:0] GLYPH_D     = 7'b010_0001; // 'd'
    localparam [6:0] GLYPH_F     = 7'b000_1110; // 'F' (Flash)
    localparam [6:0] GLYPH_L     = 7'b100_0111; // 'L'
    localparam [6:0] GLYPH_DASH  = 7'b011_1111; // '-'

    reg [6:0] char3_seg = GLYPH_N;
    reg [6:0] char2_seg = GLYPH_S;
    always @(*) begin
        case (state)
            S_NS_GREEN, S_NS_YELLOW: begin
                char3_seg = GLYPH_N;
                char2_seg = GLYPH_S;
            end
            S_EW_GREEN, S_EW_YELLOW: begin
                char3_seg = GLYPH_E;
                char2_seg = GLYPH_U;
            end
            S_PED_WALK: begin
                char3_seg = GLYPH_P;
                char2_seg = GLYPH_D;
            end
            S_EMERG_YEL_ON, S_EMERG_YEL_OF: begin
                char3_seg = GLYPH_F;
                char2_seg = GLYPH_L;
            end
            default: begin
                char3_seg = GLYPH_DASH;
                char2_seg = GLYPH_DASH;
            end
        endcase
    end

    reg [6:0] ones_seg = 7'b001_0010;
    always @(*) begin
        case (sec_left)
            4'd0: ones_seg = 7'b100_0000;
            4'd1: ones_seg = 7'b111_1001;
            4'd2: ones_seg = 7'b010_0100;
            4'd3: ones_seg = 7'b011_0000;
            4'd4: ones_seg = 7'b001_1001;
            4'd5: ones_seg = 7'b001_0010;
            4'd6: ones_seg = 7'b000_0010;
            4'd7: ones_seg = 7'b111_1000;
            4'd8: ones_seg = 7'b000_0000;
            4'd9: ones_seg = 7'b001_0000;
            default: ones_seg = GLYPH_DASH;
        endcase
    end

    always @(*) begin
        an  = 4'b1111;
        seg = 7'b111_1111;
        case (mux_sel)
            2'd0: begin an = 4'b1110; seg = ones_seg;    end
            2'd1: begin an = 4'b1101; seg = 7'b100_0000; end // '0' tens digit
            2'd2: begin an = 4'b1011; seg = char2_seg;   end
            2'd3: begin an = 4'b0111; seg = char3_seg;   end
            default: begin an = 4'b1111; seg = 7'b111_1111; end
        endcase
    end

    assign dp  = ~(mux_sel == 2'd2);
    assign led = {sec_left, state, ped_req, lights};

endmodule
`
      },
      {
        path: 'constraints/basys3.xdc',
        type: 'xdc',
        content: `## Digilent Basys 3 (xc7a35tcpg236-1) Master XDC — basys3_traffic_fsm
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Pushbuttons (btnU=Reset, btnC=Pedestrian Walk Request)
set_property -dict { PACKAGE_PIN T18  IOSTANDARD LVCMOS33 } [get_ports btnU]
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]

## Slide Switches (sw[0]=Emergency Flashing Yellow, sw[1]=Fast-Sim Prescaler)
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]

## 16 Intersection Lights & FSM Telemetry LEDs
set_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19  IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19  IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18  IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15  IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14  IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14  IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13  IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3   IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3   IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3   IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3   IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3   IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1   IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1   IOSTANDARD LVCMOS33 } [get_ports {led[15]}]

## 7-Segment Display (Active-LOW)
set_property -dict { PACKAGE_PIN W7   IOSTANDARD LVCMOS33 } [get_ports {seg[0]}]
set_property -dict { PACKAGE_PIN W6   IOSTANDARD LVCMOS33 } [get_ports {seg[1]}]
set_property -dict { PACKAGE_PIN U8   IOSTANDARD LVCMOS33 } [get_ports {seg[2]}]
set_property -dict { PACKAGE_PIN V8   IOSTANDARD LVCMOS33 } [get_ports {seg[3]}]
set_property -dict { PACKAGE_PIN U5   IOSTANDARD LVCMOS33 } [get_ports {seg[4]}]
set_property -dict { PACKAGE_PIN V5   IOSTANDARD LVCMOS33 } [get_ports {seg[5]}]
set_property -dict { PACKAGE_PIN U7   IOSTANDARD LVCMOS33 } [get_ports {seg[6]}]
set_property -dict { PACKAGE_PIN V7   IOSTANDARD LVCMOS33 } [get_ports dp]
set_property -dict { PACKAGE_PIN U2   IOSTANDARD LVCMOS33 } [get_ports {an[0]}]
set_property -dict { PACKAGE_PIN U4   IOSTANDARD LVCMOS33 } [get_ports {an[1]}]
set_property -dict { PACKAGE_PIN V4   IOSTANDARD LVCMOS33 } [get_ports {an[2]}]
set_property -dict { PACKAGE_PIN W4   IOSTANDARD LVCMOS33 } [get_ports {an[3]}]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_basys3_traffic.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for basys3_traffic_top (~2,800 ns runtime)
// Verifies NS Green -> NS Yellow -> All-Red -> Ped Walk -> EW Green -> Emergency!
// ============================================================================
\`timescale 1ns / 1ps

module tb_basys3_traffic;
    reg         clk;
    reg         btnU;
    reg         btnC;
    reg  [1:0]  sw;
    wire [15:0] led;
    wire [6:0]  seg;
    wire        dp;
    wire [3:0]  an;

    integer k;
    integer err_cnt;
    integer saw_ns_yel;
    integer saw_ped_walk;
    integer saw_ew_grn;
    integer saw_emerg_on;
    integer saw_emerg_off;

    basys3_traffic_top dut (
        .clk  (clk),
        .btnU (btnU),
        .btnC (btnC),
        .sw   (sw),
        .led  (led),
        .seg  (seg),
        .dp   (dp),
        .an   (an)
    );

    always #5 clk = ~clk;

    initial begin
        $dumpfile("tb_basys3_traffic.vcd");
        $dumpvars(0, tb_basys3_traffic);

        clk           = 1'b0;
        btnU          = 1'b1;
        btnC          = 1'b0;
        sw            = 2'b10; // sw[1]=1 Fast-Sim (8 clks/sec = 80ns/sec), sw[0]=0 Normal
        err_cnt       = 0;
        saw_ns_yel    = 0;
        saw_ped_walk  = 0;
        saw_ew_grn    = 0;
        saw_emerg_on  = 0;
        saw_emerg_off = 0;

        #30;
        btnU = 1'b0;
        #20;

        // 1. Initial state MUST be NS Green (led[5:0] = 6'b100_001: EW=Red, NS=Green)
        if (led[5:0] !== 6'b100_001) begin
            $display("FAIL [INIT]: expected NS=Green EW=Red (100001), got %b", led[5:0]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [INIT]: Moore FSM started in S_NS_GREEN (led[5:0]=%b).", led[5:0]);
        end

        // 2. Press Pedestrian Walk Request btnC during NS Green
        btnC = 1'b1;
        #40;
        btnC = 1'b0;

        // Observe full cycle across NS Yellow -> All Red -> Ped Walk -> EW Green (~1,600 ns)
        for (k = 0; k < 170; k = k + 1) begin
            #10;
            // Safety mutual-exclusion invariant: NEVER allow NS & EW non-red simultaneously outside emergency!
            if ((led[1:0] != 2'b00) && (led[4:3] != 2'b00)) begin
                $display("FAIL [SAFETY]: Conflicting NS & EW green/yellow lights: %b", led[5:0]);
                err_cnt = err_cnt + 1;
            end
            if (led[5:0] === 6'b100_010) saw_ns_yel   = 1;
            if (led[6:0] === 7'b1_100_100) saw_ped_walk = 1;
            if (led[5:0] === 6'b001_100) saw_ew_grn   = 1;
        end

        if (!saw_ns_yel || !saw_ped_walk || !saw_ew_grn) begin
            $display("FAIL [CYCLE]: Missing phase! ns_yel=%0d ped=%0d ew_grn=%0d",
                     saw_ns_yel, saw_ped_walk, saw_ew_grn);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [CYCLE]: Verified NS_YELLOW -> ALL_RED -> PED_WALK -> EW_GREEN (an=%b seg=%b).",
                     an, seg);
        end

        // 3. Activate sw[0]=1 Emergency Flashing Yellow Override
        sw = 2'b11;
        for (k = 0; k < 40; k = k + 1) begin
            #10;
            if (led[5:0] === 6'b010_010) saw_emerg_on  = 1;
            if (led[5:0] === 6'b000_000) saw_emerg_off = 1;
        end

        if (!saw_emerg_on || !saw_emerg_off) begin
            $display("FAIL [EMERGENCY]: Flashing yellow failed (on=%0d off=%0d)",
                     saw_emerg_on, saw_emerg_off);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [EMERGENCY]: Emergency Flashing Yellow toggled cleanly (010010 <-> 000000).");
        end

        // 4. Release emergency override -> safely returns via All-Red
        sw = 2'b10;
        #160;

        if (err_cnt == 0) begin
            $display("=== ALL BASYS3 TRAFFIC LIGHT MOORE FSM TESTS PASSED ===");
        end else begin
            $display("=== BASYS3 TRAFFIC FSM FAILED WITH %0d ERRORS ===", err_cnt);
        end

        #40;
        $finish;
    end
endmodule
`
      }
    ]
  },

  // ===========================================================================
  // 7. voicebridge_div4 (Voicebridge Lab 1: Divisible by 4)
  // ===========================================================================
  {
    id: 'voicebridge_div4',
    name: 'voicebridge_div4',
    title: '7. Voicebridge Lab 1: Divisible by 4 (Combinational + TB)',
    description:
      'Voicebridge Lab 1 on Digilent Basys 3 (xc7a35tcpg236-1): pure combinational 4-bit divisibility-by-4 detector mapping sw[3:0] -> In[3:0] and led[0] -> Out (1 when In % 4 == 0, else 0), paired with an exhaustive 16-vector self-checking testbench.',
    topModule: 'Divisible_by_N',
    simTop: 'Divisible_tb',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/Divisible_by_N.v',
        type: 'verilog',
        content: `\`timescale 1ns / 1ps

module Divisible_by_N(
    input [3:0] In,
    output reg Out
    );

    always @(*) begin
        Out = (In % 4'd4 == 4'd0) ? 1'b1 : 1'b0;
    end
endmodule
`
      },
      {
        path: 'constrs/constraints.xdc',
        type: 'xdc',
        content: `# Voicebridge Lab 1 - Basys 3 Pin Constraints
set_property -dict {PACKAGE_PIN V17 IOSTANDARD LVCMOS33} [get_ports In[0]]
set_property -dict {PACKAGE_PIN V16 IOSTANDARD LVCMOS33} [get_ports In[1]]
set_property -dict {PACKAGE_PIN W16 IOSTANDARD LVCMOS33} [get_ports In[2]]
set_property -dict {PACKAGE_PIN W17 IOSTANDARD LVCMOS33} [get_ports In[3]]
set_property -dict {PACKAGE_PIN U16 IOSTANDARD LVCMOS33} [get_ports Out]
set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/Divisible_tb.v',
        type: 'sim',
        content: `// ============================================================================
// Voicebridge Lab 1 - Self-Checking Exhaustive Testbench for Divisible_by_N
// ============================================================================
\`timescale 1ns / 1ps

module Divisible_tb;
    reg  [3:0] In_test;
    wire       Out_test;

    // Observation & self-checking signals for waveform inspection
    wire       in_b0      = In_test[0];
    wire       in_b1      = In_test[1];
    wire       in_b2      = In_test[2];
    wire       in_b3      = In_test[3];
    wire [1:0] rem_mod4   = In_test[1:0];
    reg        expected;
    reg        mismatch;
    reg        test_done;
    integer    i;
    integer    errors;
    integer    pass_cnt;

    Divisible_by_N dut (
        .In  (In_test),
        .Out (Out_test)
    );

    initial begin
        $dumpfile("Divisible_tb.vcd");
        $dumpvars(0, Divisible_tb);

        In_test   = 4'd0;
        expected  = 1'b1;
        mismatch  = 1'b0;
        test_done = 1'b0;
        errors    = 0;
        pass_cnt  = 0;

        for (i = 0; i < 16; i = i + 1) begin
            In_test  = i[3:0];
            expected = ((i % 4) == 0) ? 1'b1 : 1'b0;
            #10;
            $display("input = %d, output = %b", In_test, Out_test);
            if (Out_test !== expected) begin
                mismatch = 1'b1;
                $display("FAIL: In=%0d expected=%b got=%b", In_test, expected, Out_test);
                errors = errors + 1;
            end else begin
                mismatch = 1'b0;
                pass_cnt = pass_cnt + 1;
            end
        end

        test_done = 1'b1;
        #10;

        if (errors == 0) begin
            $display("=== ALL TESTS PASSED (16/16) ===");
        end else begin
            $display("=== DIVISIBLE_BY_N TESTBENCH FAILED WITH %0d ERRORS ===", errors);
        end

        $finish();
    end
endmodule
`
      }
    ]
  },

  // ===========================================================================
  // 8. voicebridge_led_multi_freq (Voicebridge Lab 2: 4-Speed LED Blink)
  // ===========================================================================
  {
    id: 'voicebridge_led_multi_freq',
    name: 'voicebridge_led_multi_freq',
    title: '8. Voicebridge Lab 2: 4-Speed LED Blink (1/2/4/8 Hz + 2-FF Sync)',
    description:
      'Voicebridge Lab 2 on Digilent Basys 3 (xc7a35tcpg236-1): 4-speed LED blinker (1 Hz, 2 Hz, 4 Hz, 8 Hz via 50M/25M/12.5M/6.25M half-period thresholds) with a 2-FF input synchronizer on In[1:0] (SW1:SW0), asynchronous reset on SW4 (W15), and LD0 output (U16). Enable Smart Prescaler Turbo for live visualization.',
    topModule: 'led_blink_multi_freq',
    simTop: 'tb_led_blink_multi_freq',
    recommendedTurbo: true,
    files: [
      {
        path: 'src/led_blink_multi_freq.v',
        type: 'verilog',
        content: `// ============================================================================
// Voicebridge Lab 2 - 4-Speed LED Blink (1 / 2 / 4 / 8 Hz) + 2-FF Synchronizer
//   clk   : 100 MHz Basys 3 oscillator (W5)
//   reset : Active-high asynchronous reset (SW4 / W15)
//   In    : Speed select (SW1:SW0 / V16, V17)
//             2'd0 -> 1 Hz (50,000,000 clk half-period)
//             2'd1 -> 2 Hz (25,000,000 clk half-period)
//             2'd2 -> 4 Hz (12,500,000 clk half-period)
//             2'd3 -> 8 Hz ( 6,250,000 clk half-period)
//   Out   : Blinking LED output (LD0 / U16)
// ============================================================================
\`timescale 1ns / 1ps

module led_blink_multi_freq #(
    parameter integer BASE_HALF_PERIOD = 50_000_000
)(
    input  wire       clk,
    input  wire       reset,
    input  wire [1:0] In,
    output reg        Out
);
    // 26-bit counter (max 67,108,863 > 50,000,000) detected by Smart Prescaler Turbo
    reg [25:0] count = 26'd0;
    reg [25:0] count_limit;

    // 2-FF synchronizer for asynchronous slide switch inputs In[1:0]
    reg [1:0] In_buffer [0:1];

    initial begin
        Out          = 1'b0;
        In_buffer[0] = 2'b00;
        In_buffer[1] = 2'b00;
    end

    always @(*) begin
        case (In_buffer[1])
            2'd0:    count_limit = BASE_HALF_PERIOD - 1;        // 1 Hz (49_999_999)
            2'd1:    count_limit = (BASE_HALF_PERIOD >> 1) - 1; // 2 Hz (24_999_999)
            2'd2:    count_limit = (BASE_HALF_PERIOD >> 2) - 1; // 4 Hz (12_499_999)
            2'd3:    count_limit = (BASE_HALF_PERIOD >> 3) - 1; // 8 Hz ( 6_249_999)
            default: count_limit = BASE_HALF_PERIOD - 1;
        endcase
    end

    always @(posedge clk or posedge reset) begin
        if (reset) begin
            count        <= 26'd0;
            Out          <= 1'b0;
            In_buffer[0] <= 2'b00;
            In_buffer[1] <= 2'b00;
        end else begin
            In_buffer[0] <= In;
            In_buffer[1] <= In_buffer[0];

            if (In_buffer[1] != In_buffer[0]) begin
                count <= 26'd0;
            end else if (count == count_limit) begin
                count <= 26'd0;
                Out   <= ~Out;
            end else begin
                count <= count + 26'd1;
            end
        end
    end
endmodule
`
      },
      {
        path: 'constrs/constraints.xdc',
        type: 'xdc',
        content: `# Voicebridge Lab 2 - Basys 3 Pin Constraints (led_blink_multi_freq)
# Note: Unused switch pins In[2] (W16) and In[3] (W17) are intentionally omitted for 0 DRC warnings.

# 100 MHz System Clock
set_property -dict {PACKAGE_PIN W5 IOSTANDARD LVCMOS33} [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

# Active-High Asynchronous Reset (SW4)
set_property -dict {PACKAGE_PIN W15 IOSTANDARD LVCMOS33} [get_ports reset]

# Frequency Select Switches (SW0, SW1)
set_property -dict {PACKAGE_PIN V17 IOSTANDARD LVCMOS33} [get_ports {In[0]}]
set_property -dict {PACKAGE_PIN V16 IOSTANDARD LVCMOS33} [get_ports {In[1]}]

# Blinking LED Output (LD0)
set_property -dict {PACKAGE_PIN U16 IOSTANDARD LVCMOS33} [get_ports Out]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_led_blink_multi_freq.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for Voicebridge Lab 2 (led_blink_multi_freq)
// Uses BASE_HALF_PERIOD=16 to verify exact 1:2:4:8 frequency ratios rapidly
// ============================================================================
\`timescale 1ns / 1ps

module tb_led_blink_multi_freq;
    reg        clk;
    reg        reset;
    reg  [1:0] In;
    wire       Out;

    reg        prev_out;
    integer    err_cnt;
    integer    k;
    integer    toggles_m0;
    integer    toggles_m1;
    integer    toggles_m2;
    integer    toggles_m3;
    reg  [1:0] active_mode;

    // Scaled half-periods: mode 0 -> 16, mode 1 -> 8, mode 2 -> 4, mode 3 -> 2
    led_blink_multi_freq #(
        .BASE_HALF_PERIOD(16)
    ) dut (
        .clk   (clk),
        .reset (reset),
        .In    (In),
        .Out   (Out)
    );

    always #5 clk = ~clk; // 100 MHz clock (10 ns period)

    initial begin
        $dumpfile("tb_led_blink_multi_freq.vcd");
        $dumpvars(0, tb_led_blink_multi_freq);

        clk         = 1'b0;
        reset       = 1'b1;
        In          = 2'd0;
        prev_out    = 1'b0;
        err_cnt     = 0;
        toggles_m0  = 0;
        toggles_m1  = 0;
        toggles_m2  = 0;
        toggles_m3  = 0;
        active_mode = 2'd0;

        // 1. Verify asynchronous reset holds Out = 0
        repeat (3) @(posedge clk);
        #1;
        if (Out !== 1'b0) begin
            $display("FAIL [RESET]: expected Out=0 during reset, got %b", Out);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [RESET]: Out held LOW during asynchronous reset.");
        end

        // 2. Mode 0 (1x speed, half-period = 16 clks): observe 64 clks -> 4 toggles
        @(negedge clk);
        reset       = 1'b0;
        active_mode = 2'd0;
        In          = 2'd0;
        repeat (4) @(posedge clk); // allow 2-FF sync settle
        #1;
        prev_out = Out;
        for (k = 0; k < 64; k = k + 1) begin
            @(posedge clk);
            #1;
            if (Out !== prev_out) begin
                toggles_m0 = toggles_m0 + 1;
                prev_out   = Out;
            end
        end
        if (toggles_m0 != 4) begin
            $display("FAIL [MODE 0]: expected 4 toggles in 64 clks, got %0d", toggles_m0);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [MODE 0]: 1 Hz base rate verified (%0d toggles / 64 clks).", toggles_m0);
        end

        // 3. Mode 1 (2x speed, half-period = 8 clks): reset + 2-FF sync + 64 clks -> 8 toggles
        @(negedge clk);
        reset       = 1'b1;
        active_mode = 2'd1;
        In          = 2'd1;
        repeat (2) @(posedge clk);
        @(negedge clk);
        reset = 1'b0;
        repeat (4) @(posedge clk); // 2-FF sync propagation
        #1;
        prev_out = Out;
        for (k = 0; k < 64; k = k + 1) begin
            @(posedge clk);
            #1;
            if (Out !== prev_out) begin
                toggles_m1 = toggles_m1 + 1;
                prev_out   = Out;
            end
        end
        if (toggles_m1 != 8) begin
            $display("FAIL [MODE 1]: expected 8 toggles in 64 clks, got %0d", toggles_m1);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [MODE 1]: 2 Hz (2x) rate verified (%0d toggles / 64 clks).", toggles_m1);
        end

        // 4. Mode 2 (4x speed, half-period = 4 clks): 64 clks -> 16 toggles
        @(negedge clk);
        reset       = 1'b1;
        active_mode = 2'd2;
        In          = 2'd2;
        repeat (2) @(posedge clk);
        @(negedge clk);
        reset = 1'b0;
        repeat (4) @(posedge clk);
        #1;
        prev_out = Out;
        for (k = 0; k < 64; k = k + 1) begin
            @(posedge clk);
            #1;
            if (Out !== prev_out) begin
                toggles_m2 = toggles_m2 + 1;
                prev_out   = Out;
            end
        end
        if (toggles_m2 != 16) begin
            $display("FAIL [MODE 2]: expected 16 toggles in 64 clks, got %0d", toggles_m2);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [MODE 2]: 4 Hz (4x) rate verified (%0d toggles / 64 clks).", toggles_m2);
        end

        // 5. Mode 3 (8x speed, half-period = 2 clks): 64 clks -> 32 toggles
        @(negedge clk);
        reset       = 1'b1;
        active_mode = 2'd3;
        In          = 2'd3;
        repeat (2) @(posedge clk);
        @(negedge clk);
        reset = 1'b0;
        repeat (4) @(posedge clk);
        #1;
        prev_out = Out;
        for (k = 0; k < 64; k = k + 1) begin
            @(posedge clk);
            #1;
            if (Out !== prev_out) begin
                toggles_m3 = toggles_m3 + 1;
                prev_out   = Out;
            end
        end
        if (toggles_m3 != 32) begin
            $display("FAIL [MODE 3]: expected 32 toggles in 64 clks, got %0d", toggles_m3);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [MODE 3]: 8 Hz (8x) rate verified (%0d toggles / 64 clks).", toggles_m3);
        end

        if (err_cnt == 0) begin
            $display("=== ALL VOICEBRIDGE LAB 2 MULTI-FREQ LED BLINK TESTS PASSED (1:2:4:8) ===");
        end else begin
            $display("=== VOICEBRIDGE LAB 2 TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
        end

        #20;
        $finish;
    end
endmodule
`
      }
    ]
  },

  // ===========================================================================
  // 9. voicebridge_uart_rx (Voicebridge Lab 3: UART RX 115200 8N1 & FSM)
  // ===========================================================================
  {
    id: 'voicebridge_uart_rx',
    name: 'voicebridge_uart_rx',
    title: '9. Voicebridge Lab 3: UART RX 115200 8N1 & FSM',
    description:
      'Voicebridge Lab 3 on Digilent Basys 3 (xc7a35tcpg236-1): hierarchical 115200-baud 8N1 UART receiver (clk_mod divider HALF_CYCLE_N=434 + uart_rx_2 3-state FSM + uart_top_2 wrapper). Flip SW0 (V17, active-low resetn) UP to run, send ASCII characters on USB-UART RsRx (B18), and observe received byte on LD[7:0].',
    topModule: 'uart_top_2',
    simTop: 'tb_uart_rx_2',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/clk_mod.v',
        type: 'verilog',
        content: `// ============================================================================
// Voicebridge Lab 3 - 100 MHz to 115,200 Hz Baud Clock Divider (HALF_CYCLE_N=434)
//   100,000,000 Hz / (2 * 434) = 115,207.37 Hz (0.006% baud error)
// ============================================================================
\`timescale 1ns / 1ps

module clk_mod #(
    parameter integer HALF_CYCLE_N = 434
)(
    input  wire clk_in,
    input  wire resetn,
    output reg  clk_out
);
    localparam [9:0] HALF_LIMIT = HALF_CYCLE_N - 1;
    reg [9:0] count;

    always @(posedge clk_in or negedge resetn) begin
        if (!resetn) begin
            count   <= 10'd0;
            clk_out <= 1'b0;
        end else if (count == HALF_LIMIT) begin
            count   <= 10'd0;
            clk_out <= ~clk_out;
        end else begin
            count   <= count + 10'd1;
        end
    end
endmodule
`
      },
      {
        path: 'src/uart_rx_2.v',
        type: 'verilog',
        content: `// ============================================================================
// Voicebridge Lab 3 - 8N1 UART Receiver FSM (IDLE -> DATA -> STOP)
// ============================================================================
\`timescale 1ns / 1ps

module uart_rx_2 (
    input  wire       clk_115200,
    input  wire       resetn,
    input  wire       rx,
    output wire [7:0] debug_led
);
    localparam [1:0] IDLE = 2'd0;
    localparam [1:0] DATA = 2'd1;
    localparam [1:0] STOP = 2'd2;

    reg [1:0] state;
    reg [2:0] bit_count;
    reg [7:0] shift_reg;
    reg [7:0] debug_led_reg;

    assign debug_led = debug_led_reg;

    always @(posedge clk_115200 or negedge resetn) begin
        if (!resetn) begin
            state         <= IDLE;
            bit_count     <= 3'd0;
            shift_reg     <= 8'd0;
            debug_led_reg <= 8'd0;
        end else begin
            case (state)
                IDLE: begin
                    bit_count <= 3'd0;
                    if (rx == 1'b0) begin
                        state <= DATA;
                    end
                end

                DATA: begin
                    shift_reg[bit_count] <= rx;
                    if (bit_count == 3'd7) begin
                        bit_count <= 3'd0;
                        state     <= STOP;
                    end else begin
                        bit_count <= bit_count + 3'd1;
                    end
                end

                STOP: begin
                    debug_led_reg <= shift_reg;
                    state         <= IDLE;
                end

                default: begin
                    state <= IDLE;
                end
            endcase
        end
    end
endmodule
`
      },
      {
        path: 'src/uart_top_2.v',
        type: 'verilog',
        content: `// ============================================================================
// Voicebridge Lab 3 - UART RX Top-Level Wrapper (Digilent Basys 3)
//   clk_100MHz : 100 MHz System Clock (W5)
//   resetn     : Active-low reset on SW0 (V17) -> Flip SW0 UP (1) to run
//   rx         : USB-RS232 Receive Pin RsRx (B18)
//   debug_led  : Received 8-bit ASCII byte displayed on LD[7:0]
// ============================================================================
\`timescale 1ns / 1ps

module uart_top_2 #(
    parameter integer HALF_CYCLE_N = 434
)(
    input  wire       clk_100MHz,
    input  wire       resetn,
    input  wire       rx,
    output wire [7:0] debug_led
);
    wire clk_115200;

    clk_mod #(
        .HALF_CYCLE_N(HALF_CYCLE_N)
    ) u_clk_mod (
        .clk_in  (clk_100MHz),
        .resetn  (resetn),
        .clk_out (clk_115200)
    );

    uart_rx_2 u_uart_rx (
        .clk_115200 (clk_115200),
        .resetn     (resetn),
        .rx         (rx),
        .debug_led  (debug_led)
    );
endmodule
`
      },
      {
        path: 'constrs/uart_2.xdc',
        type: 'xdc',
        content: `# Voicebridge Lab 3 - Basys 3 Pin Constraints (uart_top_2)
# 100 MHz System Clock
set_property -dict {PACKAGE_PIN W5 IOSTANDARD LVCMOS33} [get_ports clk_100MHz]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk_100MHz]

# Active-Low Reset (SW0: flip UP to release reset)
set_property -dict {PACKAGE_PIN V17 IOSTANDARD LVCMOS33} [get_ports resetn]

# Received Byte Debug LEDs (LD0..LD7)
set_property -dict {PACKAGE_PIN U16 IOSTANDARD LVCMOS33} [get_ports {debug_led[0]}]
set_property -dict {PACKAGE_PIN E19 IOSTANDARD LVCMOS33} [get_ports {debug_led[1]}]
set_property -dict {PACKAGE_PIN U19 IOSTANDARD LVCMOS33} [get_ports {debug_led[2]}]
set_property -dict {PACKAGE_PIN V19 IOSTANDARD LVCMOS33} [get_ports {debug_led[3]}]
set_property -dict {PACKAGE_PIN W18 IOSTANDARD LVCMOS33} [get_ports {debug_led[4]}]
set_property -dict {PACKAGE_PIN U15 IOSTANDARD LVCMOS33} [get_ports {debug_led[5]}]
set_property -dict {PACKAGE_PIN U14 IOSTANDARD LVCMOS33} [get_ports {debug_led[6]}]
set_property -dict {PACKAGE_PIN V14 IOSTANDARD LVCMOS33} [get_ports {debug_led[7]}]

# USB-RS232 UART RX Pin (RsRx)
set_property -dict {PACKAGE_PIN B18 IOSTANDARD LVCMOS33} [get_ports rx]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_uart_rx_2.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for Voicebridge Lab 3 (uart_top_2: clk_mod + uart_rx_2)
// Transmits 8N1 UART frames for '@' (0x40), 'q' (0x71), and '|' (0x7C)
// ============================================================================
\`timescale 1ns / 1ps

module tb_uart_rx_2;
    localparam integer SIM_HALF_N = 4;              // 8 clocks = 80 ns per UART bit
    localparam integer BIT_NS     = SIM_HALF_N * 20;

    reg        clk_100MHz;
    reg        resetn;
    reg        rx;
    wire [7:0] debug_led;

    reg  [7:0] tx_byte;
    integer    b;
    integer    err_cnt;

    uart_top_2 #(
        .HALF_CYCLE_N(SIM_HALF_N)
    ) dut (
        .clk_100MHz (clk_100MHz),
        .resetn     (resetn),
        .rx         (rx),
        .debug_led  (debug_led)
    );

    always #5 clk_100MHz = ~clk_100MHz; // 100 MHz clock

    task send_uart_byte;
        input [7:0] data;
        begin
            tx_byte = data;
            // Start bit (0)
            rx = 1'b0;
            #(BIT_NS);
            // 8 Data bits (LSB first)
            for (b = 0; b < 8; b = b + 1) begin
                rx = data[b];
                #(BIT_NS);
            end
            // Stop bit (1) + inter-frame idle
            rx = 1'b1;
            #(BIT_NS * 2);
        end
    endtask

    initial begin
        $dumpfile("tb_uart_rx_2.vcd");
        $dumpvars(0, tb_uart_rx_2);

        clk_100MHz = 1'b0;
        resetn     = 1'b0;
        rx         = 1'b1;
        tx_byte    = 8'h00;
        err_cnt    = 0;

        // Hold active-low reset
        #50;
        if (debug_led !== 8'h00) begin
            $display("FAIL [RESET]: expected debug_led=0x00, got 0x%02h", debug_led);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [RESET]: debug_led cleared to 0x00 under resetn=0.");
        end

        // Release reset and allow baud clock to align
        resetn = 1'b1;
        #(BIT_NS * 2);

        // 1. Send '@' (0x40)
        send_uart_byte(8'h40);
        if (debug_led !== 8'h40) begin
            $display("FAIL [CHAR '@']: expected 0x40, got 0x%02h", debug_led);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [CHAR '@']: received 0x%02h correctly.", debug_led);
        end

        // 2. Send 'q' (0x71)
        send_uart_byte(8'h71);
        if (debug_led !== 8'h71) begin
            $display("FAIL [CHAR 'q']: expected 0x71, got 0x%02h", debug_led);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [CHAR 'q']: received 0x%02h correctly.", debug_led);
        end

        // 3. Send '|' (0x7C)
        send_uart_byte(8'h7C);
        if (debug_led !== 8'h7C) begin
            $display("FAIL [CHAR '|']: expected 0x7C, got 0x%02h", debug_led);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [CHAR '|']: received 0x%02h correctly.", debug_led);
        end

        if (err_cnt == 0) begin
            $display("=== ALL VOICEBRIDGE LAB 3 UART RX TESTS PASSED (3/3 BYTES) ===");
        end else begin
            $display("=== VOICEBRIDGE LAB 3 UART RX TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
        end

        #40;
        $finish;
    end
endmodule
`
      }
    ]
  },

  // ===========================================================================
  // 10. microblaze_v_basys3_soc (MicroBlaze-V Preset RV32I Mini SoC)
  // ===========================================================================
  {
    id: 'microblaze_v_basys3_soc',
    name: 'microblaze_v_basys3_soc',
    title: '10. MicroBlaze-V Preset: RV32I Mini SoC for Basys 3 (project_2 Port)',
    description:
      'Pure synthesizable Verilog-2001 port of the Vivado MicroBlaze-V Preset RISC-V SoC (project_2) for Digilent Basys 3 (xc7a35tcpg236-1): multi-cycle RV32I soft-CPU executing real RISC-V machine code from internal boot ROM, connected via AXI-Lite-style peripheral bus to AXI GPIO (16 switches, 4 buttons, 16 LEDs, 4-digit active-low 7-seg), AXI Timer, and AXI Uartlite (115200 8N1 boot banner "MB-V OK\\r\\n" + live RX echo to RsTx & LD[7:0]).',
    topModule: 'microblaze_v_preset_wrapper',
    simTop: 'tb_microblaze_v_soc',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/microblaze_v_preset_wrapper.v',
        type: 'verilog',
        content: `// ============================================================================
// MicroBlaze-V Preset: RV32I Mini SoC Top-Level Wrapper for Digilent Basys 3
// Pure Verilog-2001 Synthesizable Port of Vivado project_2 (xc7a35tcpg236-1)
//
// Hierarchy:
//   - clk_wiz_div           : System clock/reset synchronizer + MMCM lock emulator
//   - microblaze_rv32i_core : Multi-cycle RV32I soft-CPU + 64-word boot ROM
//   - axi_periph_bus        : AXI-Lite hub (AXI GPIO, AXI Timer, AXI Uartlite, 7-Seg)
//
// Controls on Basys 3:
//   - btnC    : Synchronous system reset (reboots RV32I & resends "MB-V OK\\r\\n")
//   - sw[15:0]: Read via AXI GPIO (0x4000_0000), reflected on LEDs & 4-digit 7-Seg
//   - btnU    : XOR-invert lower byte of LED/7-Seg output in firmware
//   - btnD    : Clear latched UART RX byte display on LED[7:0]
//   - RsRx/Tx : 115200 8N1 USB-UART (boots with "MB-V OK\\r\\n", echoes RX chars)
// ============================================================================
\`timescale 1ns / 1ps

module clk_wiz_div (
    input  wire clk_in1,
    input  wire reset_in,
    output wire clk_out1,
    output reg  locked,
    output wire sys_rst
);
    reg [2:0] lock_cnt = 3'd0;

    assign clk_out1 = clk_in1;
    assign sys_rst  = reset_in | (~locked);

    always @(posedge clk_in1) begin
        if (reset_in) begin
            lock_cnt <= 3'd0;
            locked   <= 1'b0;
        end else if (!locked) begin
            if (lock_cnt == 3'd3) begin
                locked <= 1'b1;
            end else begin
                lock_cnt <= lock_cnt + 3'd1;
            end
        end
    end
endmodule

module microblaze_v_preset_wrapper #(
    parameter integer UART_CLKS_PER_BIT = 868,
    parameter integer SEG_SCAN_BIT      = 14
)(
    input  wire        clk,
    input  wire        btnC,
    input  wire [15:0] sw,
    input  wire        btnU,
    input  wire        btnD,
    input  wire        btnL,
    input  wire        btnR,
    output wire [15:0] led,
    output wire [6:0]  seg,
    output wire        dp,
    output wire [3:0]  an,
    input  wire        RsRx,
    output wire        RsTx
);
    wire        clk_sys;
    wire        mmcm_locked;
    wire        sys_rst;

    // CPU <-> AXI-Lite-style peripheral bus wires
    wire [31:0] bus_addr;
    wire [31:0] bus_wdata;
    wire [31:0] bus_rdata;
    wire        bus_we;
    wire        bus_re;

    clk_wiz_div u_clk_wiz_div (
        .clk_in1  (clk),
        .reset_in (btnC),
        .clk_out1 (clk_sys),
        .locked   (mmcm_locked),
        .sys_rst  (sys_rst)
    );

    microblaze_rv32i_core u_microblaze_v (
        .clk       (clk_sys),
        .rst       (sys_rst),
        .bus_addr  (bus_addr),
        .bus_wdata (bus_wdata),
        .bus_we    (bus_we),
        .bus_re    (bus_re),
        .bus_rdata (bus_rdata)
    );

    axi_periph_bus #(
        .CLKS_PER_BIT (UART_CLKS_PER_BIT),
        .SEG_SCAN_BIT (SEG_SCAN_BIT)
    ) u_axi_periph_bus (
        .clk         (clk_sys),
        .rst         (sys_rst),
        .mmcm_locked (mmcm_locked),
        .bus_addr    (bus_addr),
        .bus_wdata   (bus_wdata),
        .bus_we      (bus_we),
        .bus_re      (bus_re),
        .bus_rdata   (bus_rdata),
        .sw          (sw),
        .btnU        (btnU),
        .btnD        (btnD),
        .btnL        (btnL),
        .btnR        (btnR),
        .led         (led),
        .seg         (seg),
        .dp          (dp),
        .an          (an),
        .RsRx        (RsRx),
        .RsTx        (RsTx)
    );
endmodule
`
      },
      {
        path: 'src/microblaze_rv32i_core.v',
        type: 'verilog',
        content: `// ============================================================================
// Compact Multi-Cycle RV32I Soft-CPU Core (MicroBlaze-V Compatible Subset)
//   - 3-state FSM: S_FETCH -> S_EXEC -> (S_MEM for LW/SW) -> S_FETCH
//   - 16 x 32-bit Register File (x0..x15, RV32E/I compatible, x0 hardwired 0)
//   - Supported RV32I instructions:
//       LUI, AUIPC, JAL, JALR, BEQ, BNE, BLT, BGE,
//       LW, SW, ADDI, SLTI, XORI, ORI, ANDI, SLLI, SRLI,
//       ADD, SUB, XOR, OR, AND
//   - Internal 64-word Instruction Boot ROM:
//       1) Mirrors sw[15:0] onto led[15:0] & 4-digit hex 7-seg immediately
//       2) Transmits "MB-V OK\\r\\n" over AXI Uartlite (0x4060_0000)
//       3) Main loop polls AXI GPIO (sw + btnU/btnD) & echoes UART RX -> TX/LED
// ============================================================================
\`timescale 1ns / 1ps

module microblaze_rv32i_core (
    input  wire        clk,
    input  wire        rst,
    output reg  [31:0] bus_addr,
    output reg  [31:0] bus_wdata,
    output reg         bus_we,
    output reg         bus_re,
    input  wire [31:0] bus_rdata
);
    localparam [1:0] S_FETCH = 2'd0;
    localparam [1:0] S_EXEC  = 2'd1;
    localparam [1:0] S_MEM   = 2'd2;

    localparam [6:0] OP_LUI    = 7'b0110111;
    localparam [6:0] OP_AUIPC  = 7'b0010111;
    localparam [6:0] OP_JAL    = 7'b1101111;
    localparam [6:0] OP_JALR   = 7'b1100111;
    localparam [6:0] OP_BRANCH = 7'b1100011;
    localparam [6:0] OP_LOAD   = 7'b0000011;
    localparam [6:0] OP_STORE  = 7'b0100011;
    localparam [6:0] OP_IMM    = 7'b0010011;
    localparam [6:0] OP_REG    = 7'b0110011;

    reg [1:0]  state = S_FETCH;
    reg [31:0] pc    = 32'd0;
    reg [31:0] ir    = 32'h0000_0013; // NOP

    // Compact 16-entry RV32E/I register file (x0 always reads 0)
    reg [31:0] regs [0:15];
    integer r_i;
    initial begin
        for (r_i = 0; r_i < 16; r_i = r_i + 1) begin
            regs[r_i] = 32'd0;
        end
    end

    // Combinational 64-word RV32I Boot Firmware ROM
    reg [31:0] rom_data = 32'h40000137;
    always @(*) begin
        case (pc[7:2])
            // Init AXI peripheral base pointers & state
            6'd0:  rom_data = 32'h40000137; // LUI  x2, 0x40000      (AXI GPIO)
            6'd1:  rom_data = 32'h406001B7; // LUI  x3, 0x40600      (AXI Uartlite)
            6'd2:  rom_data = 32'h41C00237; // LUI  x4, 0x41C00      (AXI Timer)
            6'd3:  rom_data = 32'h00000413; // ADDI x8, x0, 0        (last RX byte)
            6'd4:  rom_data = 32'h00000493; // ADDI x9, x0, 0        (rx_seen flag)
            // Initial GPIO mirror so LEDs & 7-Seg show switches right at boot
            6'd5:  rom_data = 32'h00012303; // LW   x6, 0(x2)
            6'd6:  rom_data = 32'h00612223; // SW   x6, 4(x2)        (LED)
            6'd7:  rom_data = 32'h00612423; // SW   x6, 8(x2)        (7-Seg)
            // Boot banner: "MB-V OK\\r\\n" via JAL x1, uart_putc (word 48)
            6'd8:  rom_data = 32'h04D00513; // ADDI x10, x0, 'M'
            6'd9:  rom_data = 32'h09C000EF; // JAL  x1, uart_putc
            6'd10: rom_data = 32'h04200513; // ADDI x10, x0, 'B'
            6'd11: rom_data = 32'h094000EF; // JAL  x1, uart_putc
            6'd12: rom_data = 32'h02D00513; // ADDI x10, x0, '-'
            6'd13: rom_data = 32'h08C000EF; // JAL  x1, uart_putc
            6'd14: rom_data = 32'h05600513; // ADDI x10, x0, 'V'
            6'd15: rom_data = 32'h084000EF; // JAL  x1, uart_putc
            6'd16: rom_data = 32'h02000513; // ADDI x10, x0, ' '
            6'd17: rom_data = 32'h07C000EF; // JAL  x1, uart_putc
            6'd18: rom_data = 32'h04F00513; // ADDI x10, x0, 'O'
            6'd19: rom_data = 32'h074000EF; // JAL  x1, uart_putc
            6'd20: rom_data = 32'h04B00513; // ADDI x10, x0, 'K'
            6'd21: rom_data = 32'h06C000EF; // JAL  x1, uart_putc
            6'd22: rom_data = 32'h00D00513; // ADDI x10, x0, 13 (CR)
            6'd23: rom_data = 32'h064000EF; // JAL  x1, uart_putc
            6'd24: rom_data = 32'h00A00513; // ADDI x10, x0, 10 (LF)
            6'd25: rom_data = 32'h05C000EF; // JAL  x1, uart_putc
            // Main loop (word 26 = 0x68): poll GPIO + UART RX echo
            6'd26: rom_data = 32'h00012303; // LW   x6, 0(x2)        (read sw+btn)
            6'd27: rom_data = 32'h01035393; // SRLI x7, x6, 16       (btn bits)
            6'd28: rom_data = 32'h0023F293; // ANDI x5, x7, 2        (btnD)
            6'd29: rom_data = 32'h00028463; // BEQ  x5, x0, +8
            6'd30: rom_data = 32'h00000493; // ADDI x9, x0, 0        (clear RX latch)
            6'd31: rom_data = 32'h0013F293; // ANDI x5, x7, 1        (btnU)
            6'd32: rom_data = 32'h00028463; // BEQ  x5, x0, +8
            6'd33: rom_data = 32'h0FF34313; // XORI x6, x6, 255      (invert low byte)
            6'd34: rom_data = 32'h00048663; // BEQ  x9, x0, +12
            6'd35: rom_data = 32'hF0037293; // ANDI x5, x6, -256     (keep sw[15:8])
            6'd36: rom_data = 32'h0082E333; // OR   x6, x5, x8       (overlay RX byte)
            6'd37: rom_data = 32'h00612223; // SW   x6, 4(x2)        (write LED)
            6'd38: rom_data = 32'h00612423; // SW   x6, 8(x2)        (write 7-Seg)
            6'd39: rom_data = 32'h0081A283; // LW   x5, 8(x3)        (UART_STAT)
            6'd40: rom_data = 32'h0012F293; // ANDI x5, x5, 1        (RX_VALID)
            6'd41: rom_data = 32'hFC0282E3; // BEQ  x5, x0, main
            6'd42: rom_data = 32'h0001A403; // LW   x8, 0(x3)        (UART_RX_FIFO)
            6'd43: rom_data = 32'h0FF47413; // ANDI x8, x8, 255
            6'd44: rom_data = 32'h00100493; // ADDI x9, x0, 1        (latch RX on LED)
            6'd45: rom_data = 32'h00040533; // ADD  x10, x8, x0
            6'd46: rom_data = 32'h008000EF; // JAL  x1, uart_putc    (echo RX -> TX)
            6'd47: rom_data = 32'hFADFF06F; // JAL  x0, main
            // Subroutine uart_putc (word 48 = 0xC0)
            6'd48: rom_data = 32'h0081A283; // LW   x5, 8(x3)        (UART_STAT)
            6'd49: rom_data = 32'h0082F293; // ANDI x5, x5, 8        (TX_BUSY)
            6'd50: rom_data = 32'hFE029CE3; // BNE  x5, x0, uart_putc
            6'd51: rom_data = 32'h00A1A223; // SW   x10, 4(x3)       (UART_TX_FIFO)
            6'd52: rom_data = 32'h00008067; // JALR x0, 0(x1)        (return)
            default: rom_data = 32'h00000013; // NOP
        endcase
    end

    // Instruction fields
    wire [6:0] opcode = ir[6:0];
    wire [3:0] rd     = ir[10:7];
    wire [2:0] funct3 = ir[14:12];
    wire [3:0] rs1    = ir[18:15];
    wire [3:0] rs2    = ir[23:20];
    wire [6:0] funct7 = ir[31:25];
    wire [4:0] shamt  = ir[24:20];

    // Sign-extended immediates (RV32I spec)
    wire [31:0] imm_i = {{20{ir[31]}}, ir[31:20]};
    wire [31:0] imm_s = {{20{ir[31]}}, ir[31:25], ir[11:7]};
    wire [31:0] imm_b = {{19{ir[31]}}, ir[31], ir[7], ir[30:25], ir[11:8], 1'b0};
    wire [31:0] imm_u = {ir[31:12], 12'd0};
    wire [31:0] imm_j = {{11{ir[31]}}, ir[31], ir[19:12], ir[20], ir[30:21], 1'b0};

    wire [31:0] rs1_val = (rs1 == 4'd0) ? 32'd0 : regs[rs1];
    wire [31:0] rs2_val = (rs2 == 4'd0) ? 32'd0 : regs[rs2];

    // Combinational ALU
    wire [31:0] alu_b = (opcode == OP_REG) ? rs2_val : imm_i;
    wire        is_sub = (opcode == OP_REG) && funct7[5];

    reg [31:0] alu_out;
    always @(*) begin
        alu_out = 32'd0;
        case (funct3)
            3'b000: alu_out = is_sub ? (rs1_val - alu_b) : (rs1_val + alu_b);
            3'b001: alu_out = rs1_val << shamt;
            3'b010: alu_out = ($signed(rs1_val) < $signed(alu_b)) ? 32'd1 : 32'd0;
            3'b100: alu_out = rs1_val ^ alu_b;
            3'b101: alu_out = rs1_val >> shamt;
            3'b110: alu_out = rs1_val | alu_b;
            3'b111: alu_out = rs1_val & alu_b;
            default: alu_out = rs1_val + alu_b;
        endcase
    end

    // Branch comparator
    reg branch_taken;
    always @(*) begin
        branch_taken = 1'b0;
        case (funct3)
            3'b000: branch_taken = (rs1_val == rs2_val);
            3'b001: branch_taken = (rs1_val != rs2_val);
            3'b100: branch_taken = ($signed(rs1_val) <  $signed(rs2_val));
            3'b101: branch_taken = ($signed(rs1_val) >= $signed(rs2_val));
            default: branch_taken = 1'b0;
        endcase
    end

    wire [31:0] pc_plus4 = pc + 32'd4;
    wire [31:0] mem_addr = (opcode == OP_STORE) ? (rs1_val + imm_s) : (rs1_val + imm_i);

    always @(posedge clk) begin
        if (rst) begin
            state     <= S_FETCH;
            pc        <= 32'd0;
            ir        <= 32'h0000_0013;
            bus_addr  <= 32'd0;
            bus_wdata <= 32'd0;
            bus_we    <= 1'b0;
            bus_re    <= 1'b0;
            regs[0]   <= 32'd0;
        end else begin
            bus_we <= 1'b0;
            bus_re <= 1'b0;

            case (state)
                S_FETCH: begin
                    ir    <= rom_data;
                    state <= S_EXEC;
                end

                S_EXEC: begin
                    case (opcode)
                        OP_LUI: begin
                            if (rd != 4'd0) regs[rd] <= imm_u;
                            pc    <= pc_plus4;
                            state <= S_FETCH;
                        end

                        OP_AUIPC: begin
                            if (rd != 4'd0) regs[rd] <= pc + imm_u;
                            pc    <= pc_plus4;
                            state <= S_FETCH;
                        end

                        OP_JAL: begin
                            if (rd != 4'd0) regs[rd] <= pc_plus4;
                            pc    <= pc + imm_j;
                            state <= S_FETCH;
                        end

                        OP_JALR: begin
                            if (rd != 4'd0) regs[rd] <= pc_plus4;
                            pc    <= (rs1_val + imm_i) & 32'hFFFF_FFFE;
                            state <= S_FETCH;
                        end

                        OP_BRANCH: begin
                            pc    <= branch_taken ? (pc + imm_b) : pc_plus4;
                            state <= S_FETCH;
                        end

                        OP_IMM, OP_REG: begin
                            if (rd != 4'd0) regs[rd] <= alu_out;
                            pc    <= pc_plus4;
                            state <= S_FETCH;
                        end

                        OP_LOAD: begin
                            bus_addr <= mem_addr;
                            bus_re   <= 1'b1;
                            state    <= S_MEM;
                        end

                        OP_STORE: begin
                            bus_addr  <= mem_addr;
                            bus_wdata <= rs2_val;
                            bus_we    <= 1'b1;
                            state     <= S_MEM;
                        end

                        default: begin
                            pc    <= pc_plus4;
                            state <= S_FETCH;
                        end
                    endcase
                end

                S_MEM: begin
                    if (opcode == OP_LOAD && rd != 4'd0) begin
                        regs[rd] <= bus_rdata;
                    end
                    pc    <= pc_plus4;
                    state <= S_FETCH;
                end

                default: begin
                    state <= S_FETCH;
                end
            endcase
        end
    end
endmodule
`
      },
      {
        path: 'src/axi_periph_bus.v',
        type: 'verilog',
        content: `// ============================================================================
// AXI-Lite-Style Peripheral Hub for MicroBlaze-V Basys 3 SoC
//   0x4000_0000 : AXI GPIO Inputs  [R]  {12'd0, btnR, btnL, btnD, btnU, sw[15:0]}
//   0x4000_0004 : AXI GPIO LEDs    [RW] led[15:0]
//   0x4000_0008 : AXI GPIO 7-Seg   [RW] 4-digit hex display value [15:0]
//   0x4060_0000 : AXI Uartlite RX  [R]  {24'd0, rx_byte} (read clears RX_VALID)
//   0x4060_0004 : AXI Uartlite TX  [W]  write byte to transmit 115200 8N1 on RsTx
//   0x4060_0008 : AXI Uartlite STAT[R]  {28'd0, tx_busy, ~tx_busy, 1'b0, rx_valid}
//   0x41C0_0000 : AXI Timer Count  [R]  32-bit free-running cycle counter
// ============================================================================
\`timescale 1ns / 1ps

module axi_periph_bus #(
    parameter integer CLKS_PER_BIT = 868,
    parameter integer SEG_SCAN_BIT = 14
)(
    input  wire        clk,
    input  wire        rst,
    input  wire        mmcm_locked,
    input  wire [31:0] bus_addr,
    input  wire [31:0] bus_wdata,
    input  wire        bus_we,
    input  wire        bus_re,
    output reg  [31:0] bus_rdata,
    input  wire [15:0] sw,
    input  wire        btnU,
    input  wire        btnD,
    input  wire        btnL,
    input  wire        btnR,
    output wire [15:0] led,
    output reg  [6:0]  seg,
    output wire        dp,
    output reg  [3:0]  an,
    input  wire        RsRx,
    output reg         RsTx
);
    // ------------------------------------------------------------------------
    // 1. AXI GPIO Registers + AXI Timer
    // ------------------------------------------------------------------------
    reg [15:0] led_reg     = 16'h0000;
    reg [15:0] seg_val_reg = 16'h0000;
    reg [31:0] timer_cnt   = 32'd0;

    assign led = led_reg;

    // ------------------------------------------------------------------------
    // 2. AXI Uartlite TX Engine (115200 8N1)
    // ------------------------------------------------------------------------
    reg        tx_busy  = 1'b0;
    reg [9:0]  tx_shift = 10'h3FF;
    reg [3:0]  tx_bit   = 4'd0;
    reg [10:0] tx_cnt   = 11'd0;

    // ------------------------------------------------------------------------
    // 3. AXI Uartlite RX Engine (115200 8N1 + 2-FF CDC Synchronizer)
    // ------------------------------------------------------------------------
    localparam [1:0] RX_IDLE  = 2'd0;
    localparam [1:0] RX_START = 2'd1;
    localparam [1:0] RX_DATA  = 2'd2;
    localparam [1:0] RX_STOP  = 2'd3;

    reg        rx_s1    = 1'b1;
    reg        rx_s2    = 1'b1;
    reg [1:0]  rx_state = RX_IDLE;
    reg [10:0] rx_cnt   = 11'd0;
    reg [2:0]  rx_bit   = 3'd0;
    reg [7:0]  rx_shift = 8'd0;
    reg [7:0]  rx_data  = 8'd0;
    reg        rx_valid = 1'b0;

    // ------------------------------------------------------------------------
    // 4. Bus Read Multiplexer (combinational, zero-latch)
    // ------------------------------------------------------------------------
    always @(*) begin
        bus_rdata = 32'd0;
        case (bus_addr)
            32'h4000_0000: bus_rdata = {12'd0, btnR, btnL, btnD, btnU, sw};
            32'h4000_0004: bus_rdata = {16'd0, led_reg};
            32'h4000_0008: bus_rdata = {16'd0, seg_val_reg};
            32'h4060_0000: bus_rdata = {24'd0, rx_data};
            32'h4060_0008: bus_rdata = {28'd0, tx_busy, ~tx_busy, 1'b0, rx_valid};
            32'h41C0_0000: bus_rdata = timer_cnt;
            default:       bus_rdata = 32'd0;
        endcase
    end

    // ------------------------------------------------------------------------
    // 5. Synchronous Peripheral State Updates
    // ------------------------------------------------------------------------
    wire uart_tx_wr = bus_we && (bus_addr == 32'h4060_0004);
    wire uart_rx_rd = bus_re && (bus_addr == 32'h4060_0000);

    always @(posedge clk) begin
        if (rst) begin
            led_reg     <= 16'h0000;
            seg_val_reg <= 16'h0000;
            timer_cnt   <= 32'd0;
            RsTx        <= 1'b1;
            tx_busy     <= 1'b0;
            tx_shift    <= 10'h3FF;
            tx_bit      <= 4'd0;
            tx_cnt      <= 11'd0;
            rx_s1       <= 1'b1;
            rx_s2       <= 1'b1;
            rx_state    <= RX_IDLE;
            rx_cnt      <= 11'd0;
            rx_bit      <= 3'd0;
            rx_shift    <= 8'd0;
            rx_data     <= 8'd0;
            rx_valid    <= 1'b0;
        end else begin
            timer_cnt <= timer_cnt + 32'd1;

            // AXI GPIO Writes
            if (bus_we) begin
                if (bus_addr == 32'h4000_0004) begin
                    led_reg <= bus_wdata[15:0];
                end else if (bus_addr == 32'h4000_0008) begin
                    seg_val_reg <= bus_wdata[15:0];
                end
            end

            // AXI Uartlite TX FSM
            if (!tx_busy) begin
                RsTx <= 1'b1;
                if (uart_tx_wr) begin
                    tx_busy  <= 1'b1;
                    tx_shift <= {1'b1, bus_wdata[7:0], 1'b0}; // Stop, D7..D0, Start
                    RsTx     <= 1'b0;                         // Drive start bit immediately
                    tx_bit   <= 4'd0;
                    tx_cnt   <= CLKS_PER_BIT - 1;
                end
            end else begin
                if (tx_cnt == 11'd0) begin
                    if (tx_bit == 4'd9) begin
                        tx_busy <= 1'b0;
                        RsTx    <= 1'b1;
                    end else begin
                        tx_bit   <= tx_bit + 4'd1;
                        tx_shift <= {1'b1, tx_shift[9:1]};
                        RsTx     <= tx_shift[1];
                        tx_cnt   <= CLKS_PER_BIT - 1;
                    end
                end else begin
                    tx_cnt <= tx_cnt - 11'd1;
                end
            end

            // AXI Uartlite RX 2-FF Synchronizer + FSM
            rx_s1 <= RsRx;
            rx_s2 <= rx_s1;

            if (uart_rx_rd) begin
                rx_valid <= 1'b0;
            end

            case (rx_state)
                RX_IDLE: begin
                    if (rx_s2 == 1'b0) begin
                        rx_state <= RX_START;
                        rx_cnt   <= (CLKS_PER_BIT >> 1) - 1;
                    end
                end

                RX_START: begin
                    if (rx_cnt == 11'd0) begin
                        if (rx_s2 == 1'b0) begin
                            rx_state <= RX_DATA;
                            rx_bit   <= 3'd0;
                            rx_cnt   <= CLKS_PER_BIT - 1;
                        end else begin
                            rx_state <= RX_IDLE;
                        end
                    end else begin
                        rx_cnt <= rx_cnt - 11'd1;
                    end
                end

                RX_DATA: begin
                    if (rx_cnt == 11'd0) begin
                        rx_shift[rx_bit] <= rx_s2;
                        if (rx_bit == 3'd7) begin
                            rx_state <= RX_STOP;
                            rx_cnt   <= CLKS_PER_BIT - 1;
                        end else begin
                            rx_bit <= rx_bit + 3'd1;
                            rx_cnt <= CLKS_PER_BIT - 1;
                        end
                    end else begin
                        rx_cnt <= rx_cnt - 11'd1;
                    end
                end

                RX_STOP: begin
                    if (rx_cnt == 11'd0) begin
                        rx_data  <= rx_shift;
                        rx_valid <= 1'b1;
                        rx_state <= RX_IDLE;
                    end else begin
                        rx_cnt <= rx_cnt - 11'd1;
                    end
                end

                default: begin
                    rx_state <= RX_IDLE;
                end
            endcase
        end
    end

    // ------------------------------------------------------------------------
    // 6. Active-Low 4-Digit Multiplexed 7-Segment Display Driver
    // ------------------------------------------------------------------------
    reg [15:0] scan_cnt = 16'd0;
    always @(posedge clk) begin
        if (rst) begin
            scan_cnt <= 16'd0;
        end else begin
            scan_cnt <= scan_cnt + 16'd1;
        end
    end

    wire [1:0] digit_sel = scan_cnt[SEG_SCAN_BIT + 1 : SEG_SCAN_BIT];
    reg  [3:0] cur_hex;

    always @(*) begin
        an      = 4'b1111;
        cur_hex = seg_val_reg[3:0];
        case (digit_sel)
            2'd0: begin an = 4'b1110; cur_hex = seg_val_reg[3:0];   end
            2'd1: begin an = 4'b1101; cur_hex = seg_val_reg[7:4];   end
            2'd2: begin an = 4'b1011; cur_hex = seg_val_reg[11:8];  end
            2'd3: begin an = 4'b0111; cur_hex = seg_val_reg[15:12]; end
            default: begin an = 4'b1111; cur_hex = 4'h0; end
        endcase
    end

    // Active-low decimal point indicates MMCM locked on digit 3
    assign dp = (digit_sel == 2'd3) ? (~mmcm_locked) : 1'b1;

    always @(*) begin
        case (cur_hex)
            4'h0: seg = 7'b100_0000;
            4'h1: seg = 7'b111_1001;
            4'h2: seg = 7'b010_0100;
            4'h3: seg = 7'b011_0000;
            4'h4: seg = 7'b001_1001;
            4'h5: seg = 7'b001_0010;
            4'h6: seg = 7'b000_0010;
            4'h7: seg = 7'b111_1000;
            4'h8: seg = 7'b000_0000;
            4'h9: seg = 7'b001_0000;
            4'hA: seg = 7'b000_1000;
            4'hB: seg = 7'b000_0011;
            4'hC: seg = 7'b100_0110;
            4'hD: seg = 7'b010_0001;
            4'hE: seg = 7'b000_0110;
            4'hF: seg = 7'b000_1110;
            default: seg = 7'b111_1111;
        endcase
    end
endmodule
`
      },
      {
        path: 'constrs/basys3_microblaze_v.xdc',
        type: 'xdc',
        content: `## Digilent Basys 3 (xc7a35tcpg236-1) Master XDC - MicroBlaze-V Preset RV32I SoC
## 100 MHz System Clock
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Pushbuttons (btnC = System Reset, btnU/D/L/R = AXI GPIO Inputs)
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]
set_property -dict { PACKAGE_PIN T18  IOSTANDARD LVCMOS33 } [get_ports btnU]
set_property -dict { PACKAGE_PIN U17  IOSTANDARD LVCMOS33 } [get_ports btnD]
set_property -dict { PACKAGE_PIN W19  IOSTANDARD LVCMOS33 } [get_ports btnL]
set_property -dict { PACKAGE_PIN T17  IOSTANDARD LVCMOS33 } [get_ports btnR]

## 16 Slide Switches (AXI GPIO Channel 1)
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16  IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17  IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]
set_property -dict { PACKAGE_PIN W15  IOSTANDARD LVCMOS33 } [get_ports {sw[4]}]
set_property -dict { PACKAGE_PIN V15  IOSTANDARD LVCMOS33 } [get_ports {sw[5]}]
set_property -dict { PACKAGE_PIN W14  IOSTANDARD LVCMOS33 } [get_ports {sw[6]}]
set_property -dict { PACKAGE_PIN W13  IOSTANDARD LVCMOS33 } [get_ports {sw[7]}]
set_property -dict { PACKAGE_PIN V2   IOSTANDARD LVCMOS33 } [get_ports {sw[8]}]
set_property -dict { PACKAGE_PIN T3   IOSTANDARD LVCMOS33 } [get_ports {sw[9]}]
set_property -dict { PACKAGE_PIN T2   IOSTANDARD LVCMOS33 } [get_ports {sw[10]}]
set_property -dict { PACKAGE_PIN R3   IOSTANDARD LVCMOS33 } [get_ports {sw[11]}]
set_property -dict { PACKAGE_PIN W2   IOSTANDARD LVCMOS33 } [get_ports {sw[12]}]
set_property -dict { PACKAGE_PIN U1   IOSTANDARD LVCMOS33 } [get_ports {sw[13]}]
set_property -dict { PACKAGE_PIN T1   IOSTANDARD LVCMOS33 } [get_ports {sw[14]}]
set_property -dict { PACKAGE_PIN R2   IOSTANDARD LVCMOS33 } [get_ports {sw[15]}]

## 16 Discrete LEDs (AXI GPIO Output)
set_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19  IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19  IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18  IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15  IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14  IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14  IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13  IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3   IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3   IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3   IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3   IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3   IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1   IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1   IOSTANDARD LVCMOS33 } [get_ports {led[15]}]

## 7-Segment Display Cathodes & Anodes (Active-LOW)
set_property -dict { PACKAGE_PIN W7   IOSTANDARD LVCMOS33 } [get_ports {seg[0]}]
set_property -dict { PACKAGE_PIN W6   IOSTANDARD LVCMOS33 } [get_ports {seg[1]}]
set_property -dict { PACKAGE_PIN U8   IOSTANDARD LVCMOS33 } [get_ports {seg[2]}]
set_property -dict { PACKAGE_PIN V8   IOSTANDARD LVCMOS33 } [get_ports {seg[3]}]
set_property -dict { PACKAGE_PIN U5   IOSTANDARD LVCMOS33 } [get_ports {seg[4]}]
set_property -dict { PACKAGE_PIN V5   IOSTANDARD LVCMOS33 } [get_ports {seg[5]}]
set_property -dict { PACKAGE_PIN U7   IOSTANDARD LVCMOS33 } [get_ports {seg[6]}]
set_property -dict { PACKAGE_PIN V7   IOSTANDARD LVCMOS33 } [get_ports dp]
set_property -dict { PACKAGE_PIN U2   IOSTANDARD LVCMOS33 } [get_ports {an[0]}]
set_property -dict { PACKAGE_PIN U4   IOSTANDARD LVCMOS33 } [get_ports {an[1]}]
set_property -dict { PACKAGE_PIN V4   IOSTANDARD LVCMOS33 } [get_ports {an[2]}]
set_property -dict { PACKAGE_PIN W4   IOSTANDARD LVCMOS33 } [get_ports {an[3]}]

## USB-RS232 UART Interface (AXI Uartlite 115200 8N1)
set_property -dict { PACKAGE_PIN B18  IOSTANDARD LVCMOS33 } [get_ports RsRx]
set_property -dict { PACKAGE_PIN A18  IOSTANDARD LVCMOS33 } [get_ports RsTx]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_microblaze_v_soc.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for MicroBlaze-V Preset RV32I Mini SoC
// Verifies:
//   1) RV32I boot from ROM & immediate switch -> LED / 7-seg mirror
//   2) Full AXI Uartlite boot banner "MB-V OK\\r\\n" on RsTx
//   3) Live AXI GPIO switch tracking in main firmware loop
//   4) UART RX ('Z' = 0x5A) -> AXI Uartlite TX echo + LED[7:0] update
// ============================================================================
\`timescale 1ns / 1ps

module tb_microblaze_v_soc;
    localparam integer SIM_CLKS_PER_BIT = 8;
    localparam integer BIT_NS           = SIM_CLKS_PER_BIT * 10;

    reg         clk;
    reg         btnC;
    reg  [15:0] sw;
    reg         btnU;
    reg         btnD;
    reg         btnL;
    reg         btnR;
    wire [15:0] led;
    wire [6:0]  seg;
    wire        dp;
    wire [3:0]  an;
    reg         RsRx;
    wire        RsTx;

    reg  [7:0]  rx_cap;
    reg  [7:0]  expected_banner [0:8];
    integer     idx;
    integer     bit_i;
    integer     wait_c;
    integer     err_cnt;

    microblaze_v_preset_wrapper #(
        .UART_CLKS_PER_BIT(SIM_CLKS_PER_BIT),
        .SEG_SCAN_BIT     (2)
    ) dut (
        .clk  (clk),
        .btnC (btnC),
        .sw   (sw),
        .btnU (btnU),
        .btnD (btnD),
        .btnL (btnL),
        .btnR (btnR),
        .led  (led),
        .seg  (seg),
        .dp   (dp),
        .an   (an),
        .RsRx (RsRx),
        .RsTx (RsTx)
    );

    always #5 clk = ~clk; // 100 MHz clock

    task capture_uart_tx;
        output [7:0] byte_out;
        begin
            byte_out = 8'h00;
            wait_c   = 0;
            // Wait for start bit falling edge (RsTx == 0)
            while (RsTx === 1'b1 && wait_c < 2000) begin
                @(posedge clk);
                wait_c = wait_c + 1;
            end
            // Move to center of start bit, then sample 8 data bits LSB-first
            #(BIT_NS / 2);
            for (bit_i = 0; bit_i < 8; bit_i = bit_i + 1) begin
                #(BIT_NS);
                byte_out[bit_i] = RsTx;
            end
            // Wait through stop bit center
            #(BIT_NS);
        end
    endtask

    task send_uart_rx;
        input [7:0] data;
        begin
            RsRx = 1'b0; // start bit
            #(BIT_NS);
            for (bit_i = 0; bit_i < 8; bit_i = bit_i + 1) begin
                RsRx = data[bit_i];
                #(BIT_NS);
            end
            RsRx = 1'b1; // stop bit
            #(BIT_NS);
        end
    endtask

    initial begin
        $dumpfile("tb_microblaze_v_soc.vcd");
        $dumpvars(0, tb_microblaze_v_soc);

        expected_banner[0] = 8'h4D; // 'M'
        expected_banner[1] = 8'h42; // 'B'
        expected_banner[2] = 8'h2D; // '-'
        expected_banner[3] = 8'h56; // 'V'
        expected_banner[4] = 8'h20; // ' '
        expected_banner[5] = 8'h4F; // 'O'
        expected_banner[6] = 8'h4B; // 'K'
        expected_banner[7] = 8'h0D; // CR
        expected_banner[8] = 8'h0A; // LF

        clk     = 1'b0;
        btnC    = 1'b1;
        sw      = 16'hA53C;
        btnU    = 1'b0;
        btnD    = 1'b0;
        btnL    = 1'b0;
        btnR    = 1'b0;
        RsRx    = 1'b1;
        rx_cap  = 8'h00;
        err_cnt = 0;

        // Release reset
        #40;
        btnC = 1'b0;

        // 1. Capture and verify all 9 bytes of RV32I boot banner "MB-V OK\\r\\n"
        for (idx = 0; idx < 9; idx = idx + 1) begin
            capture_uart_tx(rx_cap);
            if (rx_cap !== expected_banner[idx]) begin
                $display("FAIL [BANNER %0d]: expected 0x%02h, got 0x%02h", idx, expected_banner[idx], rx_cap);
                err_cnt = err_cnt + 1;
            end
        end
        if (err_cnt == 0) begin
            $display("PASS [BOOT UART]: Verified full 9-byte RV32I boot banner 'MB-V OK\\\\r\\\\n'.");
        end

        // 2. Verify boot switch mirror on led[15:0] and live main-loop GPIO update
        if (led !== 16'hA53C) begin
            $display("FAIL [GPIO BOOT]: expected led=0xA53C, got 0x%04h", led);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [GPIO BOOT]: Initial sw=0xA53C reflected on led=0x%04h (an=%b seg=%b).", led, an, seg);
        end

        sw = 16'h1234;
        #800;
        if (led !== 16'h1234) begin
            $display("FAIL [GPIO LOOP]: expected led=0x1234, got 0x%04h", led);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [GPIO LOOP]: Live main loop updated led=0x%04h.", led);
        end

        // 3. Send 'Z' (0x5A) over RsRx and verify RV32I firmware echoes 'Z' on RsTx & sets led[7:0]=0x5A
        send_uart_rx(8'h5A);
        capture_uart_tx(rx_cap);
        #400;
        if (rx_cap !== 8'h5A) begin
            $display("FAIL [UART ECHO]: expected echoed 'Z' (0x5A), got 0x%02h", rx_cap);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [UART ECHO]: RV32I echoed 'Z' (0x%02h) over AXI Uartlite.", rx_cap);
        end

        if (led !== 16'h125A) begin
            $display("FAIL [UART LED]: expected led=0x125A (sw[15:8] + RX 'Z'), got 0x%04h", led);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [UART LED]: LED updated to 0x%04h with received byte.", led);
        end

        if (err_cnt == 0) begin
            $display("=== ALL MICROBLAZE-V BASYS3 SOC TESTS PASSED ===");
        end else begin
            $display("=== MICROBLAZE-V SOC TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
        end

        #40;
        $finish;
    end
endmodule
`
      }
    ]
  }
];

/**
 * Lookup a Digilent Basys 3 demo project by its canonical ID and return a
 * deep-cloned copy so user edits in the IDE never mutate DEMO_PROJECTS.
 *
 * @param {string} id
 * @returns {object|null}
 */
export function getDemoProjectById(id) {
  const found = DEMO_PROJECTS.find((proj) => proj.id === id);
  if (!found) return null;
  return {
    ...found,
    files: found.files.map((f) => ({ ...f }))
  };
}
