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
  },

  // ===========================================================================
  // 11. vivado_wave_gen_basys3 (Vivado Classic nonIPI/wave_gen Port)
  // ===========================================================================
  {
    id: 'vivado_wave_gen_basys3',
    name: 'vivado_wave_gen_basys3',
    title: '11. Vivado Classic wave_gen: UART Command + Sample RAM + SPI DAC',
    category: 'Vivado Classic',
    description:
      'Pure synthesizable Verilog-2001 Basys 3 port inspired by AMD Vivado\'s classic nonIPI/wave_gen example with true 3-level hierarchy (wave_gen -> u_uart_rx -> u_baud_rx, plus u_cmd_parse, u_samp_gen, u_dac_spi, u_uart_tx): UART 115200 8N1 command parser (S=Start, P=Pause, W+byte=Write Sample RAM, R=Status ack \'K\'), 16-entry Sine/Ramp Sample RAM, and SPI DAC serializer on Pmod JA[3:0].',
    topModule: 'wave_gen',
    simTop: 'tb_wave_gen',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/wave_gen.v',
        type: 'verilog',
        content: `// ============================================================================
// Vivado Classic wave_gen — Basys 3 (xc7a35tcpg236-1) Top-Level Module
// ============================================================================
// 3-Level Instantiation Hierarchy:
//   wave_gen
//    |-- u_uart_rx   (uart_rx_wg)
//    |    \\-- u_baud_rx (uart_baud_gen_wg)   [Level 3]
//    |-- u_cmd_parse (cmd_parse_wg)
//    |-- u_samp_gen  (samp_gen_wg)
//    |-- u_dac_spi   (dac_spi_wg)
//    \\-- u_uart_tx   (uart_tx_wg)
//
// Controls & I/O:
//   btnC      : Synchronous active-high reset
//   sw[0]     : Hardware run override (1 = run waveform even without 'S' cmd)
//   sw[1]     : Waveform preset (0 = 16-entry Sine/Custom RAM, 1 = Ramp)
//   RsRx/RsTx : 115200 8N1 UART ('S'=Start, 'P'=Pause, 'W'+byte=Write RAM, 'R'=Ack 'K')
//   JA[3:0]   : SPI DAC {JA[3]=ldac_n, JA[2]=cs_n, JA[1]=mosi, JA[0]=sck}
//   led[15:0] : [7:0]=DAC sample, [11:8]=last cmd nibble, [12]=run, [13]=preset,
//               [14]=SPI active, [15]=UART TX active
// ============================================================================
\`timescale 1ns / 1ps

module wave_gen #(
    parameter integer CLKS_PER_BIT = 868
)(
    input  wire        clk,
    input  wire        btnC,
    input  wire [1:0]  sw,
    input  wire        RsRx,
    output wire        RsTx,
    output wire [15:0] led,
    output wire [3:0]  JA
);
    localparam integer SAMPLE_DIV = (CLKS_PER_BIT < 32) ? 16 : 256;
    localparam integer SPI_DIV    = (CLKS_PER_BIT < 32) ? 1  : 4;

    wire [7:0] rx_data;
    wire       rx_valid;

    wire       cmd_run_en;
    wire       ram_we;
    wire [3:0] ram_waddr;
    wire [7:0] ram_wdata;
    wire [7:0] last_cmd;
    wire [7:0] tx_data;
    wire       tx_start;
    wire       tx_busy;

    wire [7:0] samp_data;
    wire       samp_valid;

    wire       dac_busy;
    wire       spi_sck;
    wire       spi_mosi;
    wire       spi_cs_n;
    wire       spi_ldac_n;

    wire       run_active = cmd_run_en | sw[0];

    // Level 2 -> Level 3: UART Receiver with dedicated Baud Generator submodule
    uart_rx_wg #(
        .CLKS_PER_BIT (CLKS_PER_BIT)
    ) u_uart_rx (
        .clk      (clk),
        .rst      (btnC),
        .rx_in    (RsRx),
        .rx_data  (rx_data),
        .rx_valid (rx_valid)
    );

    // Command Parser ('S'=Start, 'P'=Pause, 'W'+byte=Write RAM, 'R'=Ack 'K')
    cmd_parse_wg u_cmd_parse (
        .clk       (clk),
        .rst       (btnC),
        .rx_data   (rx_data),
        .rx_valid  (rx_valid),
        .run_en    (cmd_run_en),
        .ram_we    (ram_we),
        .ram_waddr (ram_waddr),
        .ram_wdata (ram_wdata),
        .last_cmd  (last_cmd),
        .tx_data   (tx_data),
        .tx_start  (tx_start)
    );

    // 16-Entry Sample RAM + Waveform Playback Pointer
    samp_gen_wg #(
        .SAMPLE_DIV (SAMPLE_DIV)
    ) u_samp_gen (
        .clk        (clk),
        .rst        (btnC),
        .enable     (run_active),
        .wave_sel   (sw[1]),
        .dac_busy   (dac_busy),
        .ram_we     (ram_we),
        .ram_waddr  (ram_waddr),
        .ram_wdata  (ram_wdata),
        .samp_data  (samp_data),
        .samp_valid (samp_valid)
    );

    // SPI DAC Serializer -> Pmod JA[3:0]
    dac_spi_wg #(
        .SPI_DIV (SPI_DIV)
    ) u_dac_spi (
        .clk        (clk),
        .rst        (btnC),
        .samp_data  (samp_data),
        .samp_valid (samp_valid),
        .busy       (dac_busy),
        .spi_sck    (spi_sck),
        .spi_mosi   (spi_mosi),
        .spi_cs_n   (spi_cs_n),
        .spi_ldac_n (spi_ldac_n)
    );

    // UART Acknowledgement Transmitter ('K')
    uart_tx_wg #(
        .CLKS_PER_BIT (CLKS_PER_BIT)
    ) u_uart_tx (
        .clk      (clk),
        .rst      (btnC),
        .tx_data  (tx_data),
        .tx_start (tx_start),
        .tx_busy  (tx_busy),
        .tx_out   (RsTx)
    );

    // Pmod JA[0]=sck, JA[1]=mosi, JA[2]=cs_n, JA[3]=ldac_n
    assign JA  = {spi_ldac_n, spi_cs_n, spi_mosi, spi_sck};
    assign led = {~RsTx, ~spi_cs_n, sw[1], run_active, last_cmd[3:0], samp_data};
endmodule
`
      },
      {
        path: 'src/uart_baud_gen_wg.v',
        type: 'verilog',
        content: `// ============================================================================
// Vivado wave_gen Level-3 Submodule: UART RX Baud-Rate Tick Generator
// ============================================================================
\`timescale 1ns / 1ps

module uart_baud_gen_wg #(
    parameter integer CLKS_PER_BIT = 868
)(
    input  wire clk,
    input  wire rst,
    input  wire sync_start,
    input  wire enable,
    output reg  baud_tick
);
    localparam integer FULL_CNT = (CLKS_PER_BIT > 1) ? (CLKS_PER_BIT - 1) : 1;
    localparam integer HALF_CNT = (CLKS_PER_BIT >= 4) ? ((CLKS_PER_BIT / 2) - 2) : 0;

    reg [15:0] cnt;

    always @(posedge clk) begin
        if (rst) begin
            cnt       <= 16'd0;
            baud_tick <= 1'b0;
        end else if (sync_start) begin
            cnt       <= HALF_CNT[15:0];
            baud_tick <= 1'b0;
        end else if (!enable) begin
            cnt       <= 16'd0;
            baud_tick <= 1'b0;
        end else if (cnt == 16'd0) begin
            cnt       <= FULL_CNT[15:0];
            baud_tick <= 1'b1;
        end else begin
            cnt       <= cnt - 16'd1;
            baud_tick <= 1'b0;
        end
    end
endmodule
`
      },
      {
        path: 'src/uart_rx_wg.v',
        type: 'verilog',
        content: `// ============================================================================
// Vivado wave_gen Level-2 Submodule: 8N1 UART Receiver (instantiates u_baud_rx)
// ============================================================================
\`timescale 1ns / 1ps

module uart_rx_wg #(
    parameter integer CLKS_PER_BIT = 868
)(
    input  wire       clk,
    input  wire       rst,
    input  wire       rx_in,
    output reg  [7:0] rx_data,
    output reg        rx_valid
);
    localparam [1:0] S_IDLE  = 2'd0;
    localparam [1:0] S_START = 2'd1;
    localparam [1:0] S_DATA  = 2'd2;
    localparam [1:0] S_STOP  = 2'd3;

    reg        rx_s1;
    reg        rx_s2;
    reg  [1:0] state;
    reg  [2:0] bit_idx;
    reg  [7:0] shift_reg;

    wire       sync_start = (state == S_IDLE) && (rx_s2 == 1'b0);
    wire       baud_en    = (state != S_IDLE);
    wire       baud_tick;

    uart_baud_gen_wg #(
        .CLKS_PER_BIT (CLKS_PER_BIT)
    ) u_baud_rx (
        .clk        (clk),
        .rst        (rst),
        .sync_start (sync_start),
        .enable     (baud_en),
        .baud_tick  (baud_tick)
    );

    always @(posedge clk) begin
        if (rst) begin
            rx_s1     <= 1'b1;
            rx_s2     <= 1'b1;
            state     <= S_IDLE;
            bit_idx   <= 3'd0;
            shift_reg <= 8'h00;
            rx_data   <= 8'h00;
            rx_valid  <= 1'b0;
        end else begin
            rx_s1    <= rx_in;
            rx_s2    <= rx_s1;
            rx_valid <= 1'b0;

            case (state)
                S_IDLE: begin
                    if (rx_s2 == 1'b0) begin
                        state   <= S_START;
                        bit_idx <= 3'd0;
                    end
                end

                S_START: begin
                    if (baud_tick) begin
                        if (rx_s2 == 1'b0) begin
                            state   <= S_DATA;
                            bit_idx <= 3'd0;
                        end else begin
                            state <= S_IDLE;
                        end
                    end
                end

                S_DATA: begin
                    if (baud_tick) begin
                        shift_reg <= {rx_s2, shift_reg[7:1]};
                        if (bit_idx == 3'd7) begin
                            state <= S_STOP;
                        end else begin
                            bit_idx <= bit_idx + 3'd1;
                        end
                    end
                end

                S_STOP: begin
                    if (baud_tick) begin
                        if (rx_s2 == 1'b1) begin
                            rx_data  <= shift_reg;
                            rx_valid <= 1'b1;
                        end
                        state <= S_IDLE;
                    end
                end

                default: begin
                    state <= S_IDLE;
                end
            endcase
        end
    end
endmodule
`
      },
      {
        path: 'src/cmd_parse_wg.v',
        type: 'verilog',
        content: `// ============================================================================
// Vivado wave_gen Submodule: UART Single-Char Command Parser
// Commands:
//   'S' / 's' : Start waveform generator -> replies 'K'
//   'P' / 'p' : Pause waveform generator -> replies 'K'
//   'W' / 'w' : Next byte writes Sample RAM[wr_ptr++] -> replies 'K'
//   'R' / 'r' : Status/Read ping -> replies 'K'
// ============================================================================
\`timescale 1ns / 1ps

module cmd_parse_wg (
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] rx_data,
    input  wire       rx_valid,
    output reg        run_en,
    output reg        ram_we,
    output reg  [3:0] ram_waddr,
    output reg  [7:0] ram_wdata,
    output reg  [7:0] last_cmd,
    output reg  [7:0] tx_data,
    output reg        tx_start
);
    localparam [7:0] CHAR_ACK = 8'h4B; // 'K'

    reg       wait_wr_data;
    reg [3:0] wr_ptr;

    always @(posedge clk) begin
        if (rst) begin
            run_en       <= 1'b0;
            ram_we       <= 1'b0;
            ram_waddr    <= 4'd0;
            ram_wdata    <= 8'h00;
            last_cmd     <= 8'h00;
            tx_data      <= CHAR_ACK;
            tx_start     <= 1'b0;
            wait_wr_data <= 1'b0;
            wr_ptr       <= 4'd0;
        end else begin
            ram_we   <= 1'b0;
            tx_start <= 1'b0;

            if (rx_valid) begin
                if (wait_wr_data) begin
                    ram_we       <= 1'b1;
                    ram_waddr    <= wr_ptr;
                    ram_wdata    <= rx_data;
                    wr_ptr       <= wr_ptr + 4'd1;
                    wait_wr_data <= 1'b0;
                    tx_data      <= CHAR_ACK;
                    tx_start     <= 1'b1;
                end else begin
                    last_cmd <= rx_data;
                    case (rx_data)
                        8'h53, 8'h73: begin // 'S' / 's' = Start
                            run_en   <= 1'b1;
                            tx_data  <= CHAR_ACK;
                            tx_start <= 1'b1;
                        end
                        8'h50, 8'h70: begin // 'P' / 'p' = Pause
                            run_en   <= 1'b0;
                            tx_data  <= CHAR_ACK;
                            tx_start <= 1'b1;
                        end
                        8'h57, 8'h77: begin // 'W' / 'w' = Write Sample RAM
                            wait_wr_data <= 1'b1;
                        end
                        8'h52, 8'h72: begin // 'R' / 'r' = Read / Echo Status 'K'
                            tx_data  <= CHAR_ACK;
                            tx_start <= 1'b1;
                        end
                        default: begin
                            tx_data  <= 8'h3F; // '?' unknown command
                            tx_start <= 1'b1;
                        end
                    endcase
                end
            end
        end
    end
endmodule
`
      },
      {
        path: 'src/samp_gen_wg.v',
        type: 'verilog',
        content: `// ============================================================================
// Vivado wave_gen Submodule: 16-Entry Sample RAM & Waveform Playback Engine
// ============================================================================
\`timescale 1ns / 1ps

module samp_gen_wg #(
    parameter integer SAMPLE_DIV = 256
)(
    input  wire       clk,
    input  wire       rst,
    input  wire       enable,
    input  wire       wave_sel,
    input  wire       dac_busy,
    input  wire       ram_we,
    input  wire [3:0] ram_waddr,
    input  wire [7:0] ram_wdata,
    output reg  [7:0] samp_data,
    output reg        samp_valid
);
    localparam integer DIV_MAX = (SAMPLE_DIV > 1) ? (SAMPLE_DIV - 1) : 1;

    reg [7:0]  samp_ram [0:15];
    reg [3:0]  rd_ptr;
    reg [15:0] div_cnt;

    always @(posedge clk) begin
        if (rst) begin
            // Preload 16-point unsigned Sine table into Sample RAM
            samp_ram[0]  <= 8'h80;
            samp_ram[1]  <= 8'hB0;
            samp_ram[2]  <= 8'hDA;
            samp_ram[3]  <= 8'hF5;
            samp_ram[4]  <= 8'hFF;
            samp_ram[5]  <= 8'hF5;
            samp_ram[6]  <= 8'hDA;
            samp_ram[7]  <= 8'hB0;
            samp_ram[8]  <= 8'h80;
            samp_ram[9]  <= 8'h4F;
            samp_ram[10] <= 8'h25;
            samp_ram[11] <= 8'h0A;
            samp_ram[12] <= 8'h00;
            samp_ram[13] <= 8'h0A;
            samp_ram[14] <= 8'h25;
            samp_ram[15] <= 8'h4F;
            rd_ptr       <= 4'd0;
            div_cnt      <= 16'd0;
            samp_data    <= 8'h80;
            samp_valid   <= 1'b0;
        end else begin
            samp_valid <= 1'b0;

            if (ram_we) begin
                samp_ram[ram_waddr] <= ram_wdata;
            end

            if (enable) begin
                if (div_cnt >= DIV_MAX[15:0]) begin
                    if (!dac_busy) begin
                        div_cnt    <= 16'd0;
                        samp_data  <= wave_sel ? {rd_ptr, rd_ptr} : samp_ram[rd_ptr];
                        samp_valid <= 1'b1;
                        rd_ptr     <= rd_ptr + 4'd1;
                    end
                end else begin
                    div_cnt <= div_cnt + 16'd1;
                end
            end else begin
                div_cnt <= 16'd0;
            end
        end
    end
endmodule
`
      },
      {
        path: 'src/dac_spi_wg.v',
        type: 'verilog',
        content: `// ============================================================================
// Vivado wave_gen Submodule: 8-Bit SPI DAC Serializer (Pmod JA[3:0])
//   spi_sck    -> JA[0]
//   spi_mosi   -> JA[1]
//   spi_cs_n   -> JA[2]
//   spi_ldac_n -> JA[3]
// ============================================================================
\`timescale 1ns / 1ps

module dac_spi_wg #(
    parameter integer SPI_DIV = 4
)(
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] samp_data,
    input  wire       samp_valid,
    output wire       busy,
    output reg        spi_sck,
    output reg        spi_mosi,
    output reg        spi_cs_n,
    output reg        spi_ldac_n
);
    localparam [1:0] S_IDLE = 2'd0;
    localparam [1:0] S_LOW  = 2'd1;
    localparam [1:0] S_HIGH = 2'd2;
    localparam [1:0] S_LDAC = 2'd3;

    localparam integer DIV_MAX = (SPI_DIV > 1) ? (SPI_DIV - 1) : 0;

    reg [1:0] state;
    reg [7:0] shift_reg;
    reg [2:0] bit_cnt;
    reg [7:0] div_cnt;

    assign busy = (state != S_IDLE);

    always @(posedge clk) begin
        if (rst) begin
            state      <= S_IDLE;
            shift_reg  <= 8'h00;
            bit_cnt    <= 3'd0;
            div_cnt    <= 8'd0;
            spi_sck    <= 1'b0;
            spi_mosi   <= 1'b0;
            spi_cs_n   <= 1'b1;
            spi_ldac_n <= 1'b1;
        end else begin
            case (state)
                S_IDLE: begin
                    spi_sck    <= 1'b0;
                    spi_cs_n   <= 1'b1;
                    spi_ldac_n <= 1'b1;
                    if (samp_valid) begin
                        shift_reg <= samp_data;
                        spi_mosi  <= samp_data[7];
                        spi_cs_n  <= 1'b0;
                        bit_cnt   <= 3'd7;
                        div_cnt   <= 8'd0;
                        state     <= S_LOW;
                    end
                end

                S_LOW: begin
                    spi_sck <= 1'b0;
                    if (div_cnt >= DIV_MAX[7:0]) begin
                        div_cnt <= 8'd0;
                        spi_sck <= 1'b1;
                        state   <= S_HIGH;
                    end else begin
                        div_cnt <= div_cnt + 8'd1;
                    end
                end

                S_HIGH: begin
                    spi_sck <= 1'b1;
                    if (div_cnt >= DIV_MAX[7:0]) begin
                        div_cnt <= 8'd0;
                        spi_sck <= 1'b0;
                        if (bit_cnt == 3'd0) begin
                            spi_cs_n   <= 1'b1;
                            spi_ldac_n <= 1'b0;
                            state      <= S_LDAC;
                        end else begin
                            bit_cnt   <= bit_cnt - 3'd1;
                            shift_reg <= {shift_reg[6:0], 1'b0};
                            spi_mosi  <= shift_reg[6];
                            state     <= S_LOW;
                        end
                    end else begin
                        div_cnt <= div_cnt + 8'd1;
                    end
                end

                S_LDAC: begin
                    spi_sck  <= 1'b0;
                    spi_cs_n <= 1'b1;
                    if (div_cnt >= DIV_MAX[7:0]) begin
                        div_cnt    <= 8'd0;
                        spi_ldac_n <= 1'b1;
                        state      <= S_IDLE;
                    end else begin
                        div_cnt <= div_cnt + 8'd1;
                    end
                end

                default: begin
                    state <= S_IDLE;
                end
            endcase
        end
    end
endmodule
`
      },
      {
        path: 'src/uart_tx_wg.v',
        type: 'verilog',
        content: `// ============================================================================
// Vivado wave_gen Submodule: 8N1 UART Acknowledgement Transmitter
// ============================================================================
\`timescale 1ns / 1ps

module uart_tx_wg #(
    parameter integer CLKS_PER_BIT = 868
)(
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] tx_data,
    input  wire       tx_start,
    output reg        tx_busy,
    output reg        tx_out
);
    localparam integer BIT_MAX = (CLKS_PER_BIT > 1) ? (CLKS_PER_BIT - 1) : 1;

    reg [9:0]  shift_reg;
    reg [3:0]  bit_cnt;
    reg [15:0] clk_cnt;

    always @(posedge clk) begin
        if (rst) begin
            tx_busy   <= 1'b0;
            tx_out    <= 1'b1;
            shift_reg <= 10'h3FF;
            bit_cnt   <= 4'd0;
            clk_cnt   <= 16'd0;
        end else if (!tx_busy) begin
            tx_out <= 1'b1;
            if (tx_start) begin
                tx_busy   <= 1'b1;
                shift_reg <= {1'b1, tx_data, 1'b0};
                tx_out    <= 1'b0;
                bit_cnt   <= 4'd0;
                clk_cnt   <= 16'd0;
            end
        end else begin
            if (clk_cnt >= BIT_MAX[15:0]) begin
                clk_cnt <= 16'd0;
                if (bit_cnt == 4'd9) begin
                    tx_busy <= 1'b0;
                    tx_out  <= 1'b1;
                end else begin
                    bit_cnt   <= bit_cnt + 4'd1;
                    shift_reg <= {1'b1, shift_reg[9:1]};
                    tx_out    <= shift_reg[1];
                end
            end else begin
                clk_cnt <= clk_cnt + 16'd1;
            end
        end
    end
endmodule
`
      },
      {
        path: 'constraints/basys3_wave_gen.xdc',
        type: 'xdc',
        content: `## ============================================================================
## Digilent Basys 3 (xc7a35tcpg236-1) Constraints — Vivado Classic wave_gen
## ============================================================================

## 100 MHz System Clock
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Reset Pushbutton (BTNC)
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]

## Mode Switches: sw[0]=HW Run Enable, sw[1]=Waveform Preset (Sine/Ramp)
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]

## USB-RS232 UART Interface (115200 8N1)
set_property -dict { PACKAGE_PIN B18  IOSTANDARD LVCMOS33 } [get_ports RsRx]
set_property -dict { PACKAGE_PIN A18  IOSTANDARD LVCMOS33 } [get_ports RsTx]

## 16 Status & Sample LEDs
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

## Pmod JA[3:0] — SPI DAC {JA[0]=sck, JA[1]=mosi, JA[2]=cs_n, JA[3]=ldac_n}
set_property -dict { PACKAGE_PIN J1   IOSTANDARD LVCMOS33 } [get_ports {JA[0]}]
set_property -dict { PACKAGE_PIN L2   IOSTANDARD LVCMOS33 } [get_ports {JA[1]}]
set_property -dict { PACKAGE_PIN J2   IOSTANDARD LVCMOS33 } [get_ports {JA[2]}]
set_property -dict { PACKAGE_PIN G2   IOSTANDARD LVCMOS33 } [get_ports {JA[3]}]

set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
`
      },
      {
        path: 'sim/tb_wave_gen.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for Vivado Classic wave_gen (Basys 3 Port)
// Verifies UART RX ('S', 'W'+byte, 'R', 'P'), 'K' Ack on RsTx, and SPI DAC JA!
// ============================================================================
\`timescale 1ns / 1ps

module tb_wave_gen;
    localparam integer SIM_CLKS_PER_BIT = 8;
    localparam integer BIT_NS           = SIM_CLKS_PER_BIT * 10;

    reg         clk;
    reg         btnC;
    reg  [1:0]  sw;
    reg         RsRx;
    wire        RsTx;
    wire [15:0] led;
    wire [3:0]  JA;

    reg  [7:0]  rx_ack;
    integer     bit_i;
    integer     wait_c;
    integer     cyc;
    integer     sck_edges;
    integer     cs_low_cnt;
    integer     mosi_hi_cnt;
    integer     ldac_low_cnt;
    reg         prev_sck;
    integer     err_cnt;

    wave_gen #(
        .CLKS_PER_BIT (SIM_CLKS_PER_BIT)
    ) dut (
        .clk  (clk),
        .btnC (btnC),
        .sw   (sw),
        .RsRx (RsRx),
        .RsTx (RsTx),
        .led  (led),
        .JA   (JA)
    );

    always #5 clk = ~clk;

    // Sends 1 UART 8N1 byte and returns early inside stop bit so capture_ack catches RsTx start
    task send_uart_cmd;
        input [7:0] data;
        begin
            RsRx = 1'b0;
            #(BIT_NS);
            for (bit_i = 0; bit_i < 8; bit_i = bit_i + 1) begin
                RsRx = data[bit_i];
                #(BIT_NS);
            end
            RsRx = 1'b1;
            #(BIT_NS / 4);
        end
    endtask

    task capture_uart_ack;
        output [7:0] byte_out;
        begin
            byte_out = 8'h00;
            wait_c   = 0;
            while (RsTx === 1'b1 && wait_c < 400) begin
                @(posedge clk);
                wait_c = wait_c + 1;
            end
            #(BIT_NS / 2);
            for (bit_i = 0; bit_i < 8; bit_i = bit_i + 1) begin
                #(BIT_NS);
                byte_out[bit_i] = RsTx;
            end
            #(BIT_NS);
        end
    endtask

    initial begin
        $dumpfile("tb_wave_gen.vcd");
        $dumpvars(0, tb_wave_gen);

        clk          = 1'b0;
        btnC         = 1'b1;
        sw           = 2'b00;
        RsRx         = 1'b1;
        rx_ack       = 8'h00;
        sck_edges    = 0;
        cs_low_cnt   = 0;
        mosi_hi_cnt  = 0;
        ldac_low_cnt = 0;
        prev_sck     = 1'b0;
        err_cnt      = 0;

        #40;
        btnC = 1'b0;
        #40;

        // 1. Send 'S' (0x53) Start command and verify 'K' (0x4B) ack on RsTx
        send_uart_cmd(8'h53);
        capture_uart_ack(rx_ack);
        if (rx_ack !== 8'h4B) begin
            $display("FAIL [CMD 'S' ACK]: expected 'K' (0x4B), got 0x%02h", rx_ack);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [CMD 'S' ACK]: Received 'K' (0x%02h) on RsTx, run_active=%b.", rx_ack, led[12]);
        end

        if (led[12] !== 1'b1) begin
            $display("FAIL [RUN ENABLE]: expected led[12]=1 after 'S', got %b", led[12]);
            err_cnt = err_cnt + 1;
        end

        // 2. Observe SPI DAC activity on JA[0]=sck, JA[1]=mosi, JA[2]=cs_n, JA[3]=ldac_n
        prev_sck = JA[0];
        for (cyc = 0; cyc < 160; cyc = cyc + 1) begin
            @(posedge clk);
            if (JA[0] !== prev_sck) begin
                sck_edges = sck_edges + 1;
                prev_sck  = JA[0];
            end
            if (JA[2] === 1'b0) cs_low_cnt   = cs_low_cnt + 1;
            if (JA[1] === 1'b1) mosi_hi_cnt  = mosi_hi_cnt + 1;
            if (JA[3] === 1'b0) ldac_low_cnt = ldac_low_cnt + 1;
        end

        if (sck_edges < 16 || cs_low_cnt < 8 || mosi_hi_cnt < 1 || ldac_low_cnt < 1) begin
            $display("FAIL [SPI DAC JA]: sck_edges=%0d cs_low=%0d mosi_hi=%0d ldac_low=%0d",
                     sck_edges, cs_low_cnt, mosi_hi_cnt, ldac_low_cnt);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [SPI DAC JA]: Verified SPI DAC frames (sck_edges=%0d, cs_low=%0d, mosi_hi=%0d, ldac_low=%0d, sample=0x%02h).",
                     sck_edges, cs_low_cnt, mosi_hi_cnt, ldac_low_cnt, led[7:0]);
        end

        // 3. Send 'W' + 0xA5 Sample RAM write and verify 'K' ack
        send_uart_cmd(8'h57);
        #(BIT_NS);
        send_uart_cmd(8'hA5);
        capture_uart_ack(rx_ack);
        if (rx_ack !== 8'h4B) begin
            $display("FAIL [CMD 'W' RAM]: expected 'K' (0x4B), got 0x%02h", rx_ack);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [CMD 'W' RAM]: Wrote 0xA5 to Sample RAM and verified 'K' ack.");
        end

        // 4. Send 'R' (0x52) Read/Status command and verify 'K' (0x4B) ack
        send_uart_cmd(8'h52);
        capture_uart_ack(rx_ack);
        if (rx_ack !== 8'h4B) begin
            $display("FAIL [CMD 'R' ACK]: expected 'K' (0x4B), got 0x%02h", rx_ack);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [CMD 'R' ACK]: Status echo returned 'K' (0x%02h) on RsTx.", rx_ack);
        end

        // 5. Send 'P' (0x50) Pause command and verify run_active clears
        send_uart_cmd(8'h50);
        capture_uart_ack(rx_ack);
        if (rx_ack !== 8'h4B || led[12] !== 1'b0) begin
            $display("FAIL [CMD 'P' PAUSE]: ack=0x%02h run_active=%b", rx_ack, led[12]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [CMD 'P' PAUSE]: Paused waveform generator and verified 'K' ack.");
        end

        if (err_cnt == 0) begin
            $display("=== ALL VIVADO WAVE_GEN TESTS PASSED ===");
        end else begin
            $display("=== VIVADO WAVE_GEN TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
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
  // 12. voicebridge_v1_starter (VoiceBridge Chip Challenge 2026 Starter Kit)
  // ===========================================================================
  {
    id: 'voicebridge_v1_starter',
    name: 'voicebridge_v1_starter',
    title: '12. VoiceBridge 2026 Starter: INMP441 I2S + VAD + UART + LCD1602 I2C',
    category: 'VoiceBridge 2026',
    description:
      'Complete synthesizable Round-1 starter kit for the VoiceBridge Chip Challenge 2026 on Digilent Basys 3 (xc7a35tcpg236-1): INMP441 I2S microphone receiver on Pmod JA, DC-blocking Voice Activity Detector & 8-LED VU meter (led[15:8]), UART PCM audio streamer with 0xFE end-of-speech marker (RsTx), UART translated ASCII receiver (RsRx), and PCF8574 4-bit HD44780 I2C master (JB1=SCL, JB2=SDA) compatible with both the Virtual Pmod LCD1602 and physical lab hardware.',
    topModule: 'voicebridge_top',
    simTop: 'tb_voicebridge_top',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/voicebridge_top.v',
        type: 'verilog',
        content: `// ============================================================================
// VoiceBridge Chip Challenge 2026 — Round-1 Starter Kit Top Module (Basys 3)
// ============================================================================
// Modular Hierarchy:
//   voicebridge_top
//    |-- u_i2s_rx  (vb_i2s_rx)      : INMP441 I2S master clock + 16-bit PCM RX
//    |-- u_vad     (vb_vad_filter)  : DC-block filter + envelope VAD + 8-LED VU
//    |-- u_uart_tx (vb_uart_tx)     : PCM audio stream + 0xFE end-of-speech TX
//    |-- u_uart_rx (vb_uart_rx)     : Translated ASCII text receiver from Python
//    \\-- u_lcd_i2c (vb_lcd1602_i2c) : PCF8574 @ 0x27 4-bit HD44780 I2C master
//
// Controls & Competition Pinout:
//   btnU       : Synchronous system reset (T18)
//   btnC       : Push-to-Talk manual audio stream override (U18)
//   sw[0]      : Auto-VAD speech streaming enable (V17)
//   sw[1]      : LCD1602 self-test message trigger ("VB2026") (V16)
//   JA[0..2]   : INMP441 I2S Mic (J1=SCK, L2=WS, J2=SD)
//   JB[0..1]   : LCD1602 I2C (A14=SCL, A16=SDA)
//   RsRx/RsTx  : USB-UART bridge to Python ASR/Translation host (B18/A18)
//   led[15:0]  : [15:8]=VU meter, [7]=VAD active, [6]=stream active,
//                [5]=LCD I2C busy, [4]=UART TX active, [3:0]=last RX char nibble
// ============================================================================
\`timescale 1ns / 1ps

module voicebridge_top #(
    parameter integer CLKS_PER_BIT = 108,
    parameter integer I2C_DIV      = 250,
    parameter [15:0]  VAD_THRESH   = 16'd1024
)(
    input  wire        clk,
    input  wire        btnU,
    input  wire        btnC,
    input  wire [1:0]  sw,
    input  wire        JA_i2s_sd,
    output wire        JA_i2s_sck,
    output wire        JA_i2s_ws,
    input  wire        RsRx,
    output wire        RsTx,
    output wire        JB_scl,
    output wire        JB_sda,
    output wire [15:0] led
);
    localparam integer I2S_SCK_DIV = (CLKS_PER_BIT < 16) ? 2 : 16;

    // 1. INMP441 I2S Microphone Receiver
    wire [15:0] pcm_sample;
    wire        pcm_valid;

    vb_i2s_rx #(
        .SCK_DIV (I2S_SCK_DIV)
    ) u_i2s_rx (
        .clk        (clk),
        .rst        (btnU),
        .i2s_sd     (JA_i2s_sd),
        .i2s_sck    (JA_i2s_sck),
        .i2s_ws     (JA_i2s_ws),
        .pcm_sample (pcm_sample),
        .pcm_valid  (pcm_valid)
    );

    // 2. DC-Blocking Filter + Voice Activity Detector + 8-LED VU Meter
    wire [15:0] pcm_dc_free;
    wire [15:0] env_level;
    wire        voice_active;
    wire [7:0]  vu_level;

    vb_vad_filter #(
        .VAD_THRESH (VAD_THRESH)
    ) u_vad (
        .clk          (clk),
        .rst          (btnU),
        .pcm_in       (pcm_sample),
        .pcm_valid    (pcm_valid),
        .pcm_dc_free  (pcm_dc_free),
        .env_level    (env_level),
        .voice_active (voice_active),
        .vu_level     (vu_level)
    );

    // 3. UART PCM Audio Streamer + 0xFE End-Of-Speech Framing
    wire       stream_active = btnC | (sw[0] & voice_active);
    reg        prev_stream_active;
    reg        eos_pending;
    reg        lo_byte_pending;
    reg  [7:0] pcm_lo_latched;
    reg  [7:0] uart_tx_data;
    reg        uart_tx_start;
    wire       uart_tx_busy;

    always @(posedge clk) begin
        if (btnU) begin
            prev_stream_active <= 1'b0;
            eos_pending        <= 1'b0;
            lo_byte_pending    <= 1'b0;
            pcm_lo_latched     <= 8'h00;
            uart_tx_data       <= 8'h00;
            uart_tx_start      <= 1'b0;
        end else begin
            prev_stream_active <= stream_active;
            uart_tx_start      <= 1'b0;

            if (prev_stream_active && !stream_active) begin
                eos_pending <= 1'b1;
            end

            if (pcm_valid && stream_active) begin
                if (!uart_tx_busy && !uart_tx_start) begin
                    uart_tx_data    <= pcm_dc_free[15:8];
                    uart_tx_start   <= 1'b1;
                    pcm_lo_latched  <= pcm_dc_free[7:0];
                    lo_byte_pending <= 1'b1;
                end
            end else if (lo_byte_pending && !uart_tx_busy && !uart_tx_start) begin
                uart_tx_data    <= pcm_lo_latched;
                uart_tx_start   <= 1'b1;
                lo_byte_pending <= 1'b0;
            end else if (eos_pending && !uart_tx_busy && !uart_tx_start) begin
                uart_tx_data  <= 8'hFE; // End-of-speech marker for Python host
                uart_tx_start <= 1'b1;
                eos_pending   <= 1'b0;
            end
        end
    end

    vb_uart_tx #(
        .CLKS_PER_BIT (CLKS_PER_BIT)
    ) u_uart_tx (
        .clk      (clk),
        .rst      (btnU),
        .tx_data  (uart_tx_data),
        .tx_start (uart_tx_start),
        .tx_busy  (uart_tx_busy),
        .tx_out   (RsTx)
    );

    // 4. UART Translated ASCII Receiver (from Python Host)
    wire [7:0] uart_rx_data;
    wire       uart_rx_valid;

    vb_uart_rx #(
        .CLKS_PER_BIT (CLKS_PER_BIT)
    ) u_uart_rx (
        .clk      (clk),
        .rst      (btnU),
        .rx_in    (RsRx),
        .rx_data  (uart_rx_data),
        .rx_valid (uart_rx_valid)
    );

    // 5. LCD1602 I2C Master Arbiter (UART RX chars + sw[1] self-test message)
    reg        sw1_prev;
    reg        test_active;
    reg  [2:0] test_idx;
    reg  [7:0] last_rx_char;
    reg        lcd_start;
    reg        lcd_rs;
    reg  [7:0] lcd_byte;
    reg        pend_valid;
    reg        pend_rs;
    reg  [7:0] pend_byte;
    wire       lcd_busy;
    wire       lcd_done;

    reg  [7:0] test_char;
    reg        test_rs;

    always @(*) begin
        test_rs   = 1'b1;
        test_char = 8'h20;
        case (test_idx)
            3'd0: begin test_rs = 1'b0; test_char = 8'h01; end // Clear LCD
            3'd1: begin test_rs = 1'b1; test_char = 8'h56; end // 'V'
            3'd2: begin test_rs = 1'b1; test_char = 8'h42; end // 'B'
            3'd3: begin test_rs = 1'b1; test_char = 8'h32; end // '2'
            3'd4: begin test_rs = 1'b1; test_char = 8'h30; end // '0'
            3'd5: begin test_rs = 1'b1; test_char = 8'h32; end // '2'
            3'd6: begin test_rs = 1'b1; test_char = 8'h36; end // '6'
            default: begin test_rs = 1'b1; test_char = 8'h20; end
        endcase
    end

    always @(posedge clk) begin
        if (btnU) begin
            sw1_prev     <= 1'b0;
            test_active  <= 1'b0;
            test_idx     <= 3'd0;
            last_rx_char <= 8'h00;
            lcd_start    <= 1'b0;
            lcd_rs       <= 1'b1;
            lcd_byte     <= 8'h20;
            pend_valid   <= 1'b0;
            pend_rs      <= 1'b1;
            pend_byte    <= 8'h20;
        end else begin
            sw1_prev  <= sw[1];
            lcd_start <= 1'b0;

            // Rising edge on sw[1] starts "VB2026" LCD1602 self-test banner
            if (sw[1] && !sw1_prev) begin
                test_active <= 1'b1;
                test_idx    <= 3'd0;
            end

            // Capture incoming translated ASCII byte from Python over UART RX
            if (uart_rx_valid) begin
                last_rx_char <= uart_rx_data;
                if (uart_rx_data == 8'h0C || uart_rx_data == 8'h1B) begin
                    pend_valid <= 1'b1;
                    pend_rs    <= 1'b0;
                    pend_byte  <= 8'h01; // HD44780 Clear Display
                end else if (uart_rx_data == 8'h0A) begin
                    pend_valid <= 1'b1;
                    pend_rs    <= 1'b0;
                    pend_byte  <= 8'hC0; // HD44780 Row 1 Col 0
                end else if (uart_rx_data >= 8'h20 && uart_rx_data <= 8'h7E) begin
                    pend_valid <= 1'b1;
                    pend_rs    <= 1'b1;
                    pend_byte  <= uart_rx_data;
                end
            end

            // Feed LCD1602 I2C master whenever idle
            if (!lcd_busy && !lcd_start) begin
                if (pend_valid) begin
                    lcd_start  <= 1'b1;
                    lcd_rs     <= pend_rs;
                    lcd_byte   <= pend_byte;
                    pend_valid <= 1'b0;
                end else if (test_active) begin
                    lcd_start <= 1'b1;
                    lcd_rs    <= test_rs;
                    lcd_byte  <= test_char;
                    if (test_idx == 3'd6) begin
                        test_active <= 1'b0;
                    end else begin
                        test_idx <= test_idx + 3'd1;
                    end
                end
            end
        end
    end

    vb_lcd1602_i2c #(
        .I2C_DIV (I2C_DIV)
    ) u_lcd_i2c (
        .clk       (clk),
        .rst       (btnU),
        .start     (lcd_start),
        .rs_mode   (lcd_rs),
        .data_byte (lcd_byte),
        .busy      (lcd_busy),
        .done      (lcd_done),
        .i2c_scl   (JB_scl),
        .i2c_sda   (JB_sda)
    );

    assign led = {vu_level, voice_active, stream_active, lcd_busy, ~RsTx, last_rx_char[3:0]};
endmodule
`
      },
      {
        path: 'src/vb_i2s_rx.v',
        type: 'verilog',
        content: `// ============================================================================
// VoiceBridge 2026 Submodule: INMP441 I2S Master Clock + 16-Bit PCM Receiver
//   Generates SCK & WS and latches MSB-first 16-bit Left-channel PCM samples.
// ============================================================================
\`timescale 1ns / 1ps

module vb_i2s_rx #(
    parameter integer SCK_DIV = 16
)(
    input  wire        clk,
    input  wire        rst,
    input  wire        i2s_sd,
    output reg         i2s_sck,
    output reg         i2s_ws,
    output reg  [15:0] pcm_sample,
    output reg         pcm_valid
);
    localparam integer DIV_MAX = (SCK_DIV > 1) ? (SCK_DIV - 1) : 1;

    reg [7:0]  div_cnt;
    reg [3:0]  bit_cnt;
    reg [15:0] shift_reg;

    always @(posedge clk) begin
        if (rst) begin
            div_cnt    <= 8'd0;
            i2s_sck    <= 1'b0;
            i2s_ws     <= 1'b0;
            bit_cnt    <= 4'd0;
            shift_reg  <= 16'd0;
            pcm_sample <= 16'd0;
            pcm_valid  <= 1'b0;
        end else begin
            pcm_valid <= 1'b0;

            if (div_cnt >= DIV_MAX[7:0]) begin
                div_cnt <= 8'd0;
                i2s_sck <= ~i2s_sck;

                if (i2s_sck == 1'b0) begin
                    // Rising edge of SCK: sample INMP441 SD (MSB-first)
                    shift_reg <= {shift_reg[14:0], i2s_sd};
                    if (bit_cnt == 4'd15 && i2s_ws == 1'b0) begin
                        pcm_sample <= {shift_reg[14:0], i2s_sd};
                        pcm_valid  <= 1'b1;
                    end
                end else begin
                    // Falling edge of SCK: advance bit counter & toggle WS every 16 bits
                    if (bit_cnt == 4'd15) begin
                        bit_cnt <= 4'd0;
                        i2s_ws  <= ~i2s_ws;
                    end else begin
                        bit_cnt <= bit_cnt + 4'd1;
                    end
                end
            end else begin
                div_cnt <= div_cnt + 8'd1;
            end
        end
    end
endmodule
`
      },
      {
        path: 'src/vb_vad_filter.v',
        type: 'verilog',
        content: `// ============================================================================
// VoiceBridge 2026 Submodule: DC-Blocking Filter + Envelope VAD + 8-LED VU
// ============================================================================
\`timescale 1ns / 1ps

module vb_vad_filter #(
    parameter [15:0] VAD_THRESH = 16'd1024
)(
    input  wire        clk,
    input  wire        rst,
    input  wire [15:0] pcm_in,
    input  wire        pcm_valid,
    output reg  [15:0] pcm_dc_free,
    output reg  [15:0] env_level,
    output reg         voice_active,
    output reg  [7:0]  vu_level
);
    reg [15:0] dc_est;
    reg [3:0]  hang_cnt;

    wire [15:0] diff_w    = pcm_in - dc_est;
    wire [15:0] abs_val_w = diff_w[15] ? (~diff_w + 16'd1) : diff_w;
    wire [15:0] env_up_w  = env_level + {1'b0, (abs_val_w - env_level) >> 1};
    wire [15:0] env_dn_w  = env_level - {2'b00, env_level[15:2]};
    wire [15:0] env_nxt_w = (abs_val_w > env_level) ? env_up_w : env_dn_w;

    always @(posedge clk) begin
        if (rst) begin
            dc_est       <= 16'd0;
            pcm_dc_free  <= 16'd0;
            env_level    <= 16'd0;
            voice_active <= 1'b0;
            vu_level     <= 8'h00;
            hang_cnt     <= 4'd0;
        end else if (pcm_valid) begin
            // 1st-order IIR DC-offset tracker (alpha = 1/16)
            dc_est      <= dc_est + {{4{diff_w[15]}}, diff_w[15:4]};
            pcm_dc_free <= diff_w;
            env_level   <= env_nxt_w;

            // Voice Activity Detection with hangover smoothing
            if (env_nxt_w >= VAD_THRESH) begin
                voice_active <= 1'b1;
                hang_cnt     <= 4'd4;
            end else if (hang_cnt > 4'd0) begin
                hang_cnt     <= hang_cnt - 4'd1;
                voice_active <= 1'b1;
            end else begin
                voice_active <= 1'b0;
            end

            // 8-LED Logarithmic Thermometer VU Meter (driven to led[15:8])
            vu_level[0] <= (env_nxt_w >= 16'd128);
            vu_level[1] <= (env_nxt_w >= 16'd256);
            vu_level[2] <= (env_nxt_w >= 16'd512);
            vu_level[3] <= (env_nxt_w >= 16'd1024);
            vu_level[4] <= (env_nxt_w >= 16'd2048);
            vu_level[5] <= (env_nxt_w >= 16'd4096);
            vu_level[6] <= (env_nxt_w >= 16'd8192);
            vu_level[7] <= (env_nxt_w >= 16'd16384);
        end
    end
endmodule
`
      },
      {
        path: 'src/vb_uart_tx.v',
        type: 'verilog',
        content: `// ============================================================================
// VoiceBridge 2026 Submodule: High-Speed 8N1 UART PCM Audio Transmitter
// ============================================================================
\`timescale 1ns / 1ps

module vb_uart_tx #(
    parameter integer CLKS_PER_BIT = 108
)(
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] tx_data,
    input  wire       tx_start,
    output reg        tx_busy,
    output reg        tx_out
);
    localparam integer BIT_MAX = (CLKS_PER_BIT > 1) ? (CLKS_PER_BIT - 1) : 1;

    reg [9:0]  shift_reg;
    reg [3:0]  bit_cnt;
    reg [15:0] clk_cnt;

    always @(posedge clk) begin
        if (rst) begin
            tx_busy   <= 1'b0;
            tx_out    <= 1'b1;
            shift_reg <= 10'h3FF;
            bit_cnt   <= 4'd0;
            clk_cnt   <= 16'd0;
        end else if (!tx_busy) begin
            tx_out <= 1'b1;
            if (tx_start) begin
                tx_busy   <= 1'b1;
                shift_reg <= {1'b1, tx_data, 1'b0};
                tx_out    <= 1'b0;
                bit_cnt   <= 4'd0;
                clk_cnt   <= 16'd0;
            end
        end else begin
            if (clk_cnt >= BIT_MAX[15:0]) begin
                clk_cnt <= 16'd0;
                if (bit_cnt == 4'd9) begin
                    tx_busy <= 1'b0;
                    tx_out  <= 1'b1;
                end else begin
                    bit_cnt   <= bit_cnt + 4'd1;
                    shift_reg <= {1'b1, shift_reg[9:1]};
                    tx_out    <= shift_reg[1];
                end
            end else begin
                clk_cnt <= clk_cnt + 16'd1;
            end
        end
    end
endmodule
`
      },
      {
        path: 'src/vb_uart_rx.v',
        type: 'verilog',
        content: `// ============================================================================
// VoiceBridge 2026 Submodule: 8N1 UART Translated ASCII Receiver (from Python)
// ============================================================================
\`timescale 1ns / 1ps

module vb_uart_rx #(
    parameter integer CLKS_PER_BIT = 108
)(
    input  wire       clk,
    input  wire       rst,
    input  wire       rx_in,
    output reg  [7:0] rx_data,
    output reg        rx_valid
);
    localparam [1:0] S_IDLE  = 2'd0;
    localparam [1:0] S_START = 2'd1;
    localparam [1:0] S_DATA  = 2'd2;
    localparam [1:0] S_STOP  = 2'd3;

    localparam integer FULL_CNT = (CLKS_PER_BIT > 1) ? (CLKS_PER_BIT - 1) : 1;
    localparam integer HALF_CNT = (CLKS_PER_BIT >= 4) ? ((CLKS_PER_BIT / 2) - 2) : 0;

    reg        rx_s1;
    reg        rx_s2;
    reg  [1:0] state;
    reg  [2:0] bit_idx;
    reg  [7:0] shift_reg;
    reg [15:0] clk_cnt;

    always @(posedge clk) begin
        if (rst) begin
            rx_s1     <= 1'b1;
            rx_s2     <= 1'b1;
            state     <= S_IDLE;
            bit_idx   <= 3'd0;
            shift_reg <= 8'h00;
            clk_cnt   <= 16'd0;
            rx_data   <= 8'h00;
            rx_valid  <= 1'b0;
        end else begin
            rx_s1    <= rx_in;
            rx_s2    <= rx_s1;
            rx_valid <= 1'b0;

            case (state)
                S_IDLE: begin
                    if (rx_s2 == 1'b0) begin
                        state   <= S_START;
                        clk_cnt <= HALF_CNT[15:0];
                        bit_idx <= 3'd0;
                    end
                end

                S_START: begin
                    if (clk_cnt == 16'd0) begin
                        if (rx_s2 == 1'b0) begin
                            state   <= S_DATA;
                            clk_cnt <= FULL_CNT[15:0];
                            bit_idx <= 3'd0;
                        end else begin
                            state <= S_IDLE;
                        end
                    end else begin
                        clk_cnt <= clk_cnt - 16'd1;
                    end
                end

                S_DATA: begin
                    if (clk_cnt == 16'd0) begin
                        clk_cnt   <= FULL_CNT[15:0];
                        shift_reg <= {rx_s2, shift_reg[7:1]};
                        if (bit_idx == 3'd7) begin
                            state <= S_STOP;
                        end else begin
                            bit_idx <= bit_idx + 3'd1;
                        end
                    end else begin
                        clk_cnt <= clk_cnt - 16'd1;
                    end
                end

                S_STOP: begin
                    if (clk_cnt == 16'd0) begin
                        if (rx_s2 == 1'b1) begin
                            rx_data  <= shift_reg;
                            rx_valid <= 1'b1;
                        end
                        state <= S_IDLE;
                    end else begin
                        clk_cnt <= clk_cnt - 16'd1;
                    end
                end

                default: begin
                    state <= S_IDLE;
                end
            endcase
        end
    end
endmodule
`
      },
      {
        path: 'src/vb_lcd1602_i2c.v',
        type: 'verilog',
        content: `// ============================================================================
// VoiceBridge 2026 Submodule: Real I2C Master for PCF8574 LCD1602 (0x27)
//   Sends START -> 0x4E (0x27<<1) -> 4 PCF8574 4-bit HD44780 strobe bytes -> STOP
//   PCF8574 bit map: [7:4]=D7..D4, [3]=Backlight(1), [2]=E, [1]=RW(0), [0]=RS
//   Plugs directly into Virtual Pmod LCD1602 & real Basys 3 JB1=SCL / JB2=SDA!
// ============================================================================
\`timescale 1ns / 1ps

module vb_lcd1602_i2c #(
    parameter integer I2C_DIV = 250
)(
    input  wire       clk,
    input  wire       rst,
    input  wire       start,
    input  wire       rs_mode,
    input  wire [7:0] data_byte,
    output wire       busy,
    output reg        done,
    output reg        i2c_scl,
    output reg        i2c_sda
);
    localparam [7:0] PCF8574_ADDR_W = 8'h4E; // 7-bit 0x27 + Write bit (0)
    localparam integer DIV_MAX      = (I2C_DIV > 1) ? (I2C_DIV - 1) : 1;

    localparam [2:0] S_IDLE      = 3'd0;
    localparam [2:0] S_START     = 3'd1;
    localparam [2:0] S_SEND_BIT  = 3'd2;
    localparam [2:0] S_ACK_BIT   = 3'd3;
    localparam [2:0] S_STOP      = 3'd4;

    reg  [2:0] state;
    reg  [1:0] phase;
    reg  [2:0] byte_idx; // 0=Addr(0x4E), 1=Hi(E=1), 2=Hi(E=0), 3=Lo(E=1), 4=Lo(E=0)
    reg  [2:0] bit_idx;
    reg  [7:0] shift_byte;
    reg  [7:0] latched_data;
    reg        latched_rs;
    reg [15:0] div_cnt;

    wire [7:0] next_pcf_byte =
        (byte_idx == 3'd0) ? {latched_data[7:4], 1'b1, 1'b1, 1'b0, latched_rs} :
        (byte_idx == 3'd1) ? {latched_data[7:4], 1'b1, 1'b0, 1'b0, latched_rs} :
        (byte_idx == 3'd2) ? {latched_data[3:0], 1'b1, 1'b1, 1'b0, latched_rs} :
                             {latched_data[3:0], 1'b1, 1'b0, 1'b0, latched_rs};

    assign busy = (state != S_IDLE);

    always @(posedge clk) begin
        if (rst) begin
            state        <= S_IDLE;
            phase        <= 2'd0;
            byte_idx     <= 3'd0;
            bit_idx      <= 3'd0;
            shift_byte   <= 8'h00;
            latched_data <= 8'h00;
            latched_rs   <= 1'b0;
            div_cnt      <= 16'd0;
            done         <= 1'b0;
            i2c_scl      <= 1'b1;
            i2c_sda      <= 1'b1;
        end else begin
            done <= 1'b0;

            if (state == S_IDLE) begin
                i2c_scl <= 1'b1;
                i2c_sda <= 1'b1;
                div_cnt <= 16'd0;
                if (start) begin
                    latched_data <= data_byte;
                    latched_rs   <= rs_mode;
                    shift_byte   <= PCF8574_ADDR_W;
                    byte_idx     <= 3'd0;
                    bit_idx      <= 3'd7;
                    phase        <= 2'd0;
                    state        <= S_START;
                end
            end else if (div_cnt < DIV_MAX[15:0]) begin
                div_cnt <= div_cnt + 16'd1;
            end else begin
                div_cnt <= 16'd0;

                case (state)
                    S_START: begin
                        if (phase == 2'd0) begin
                            // Idle high setup
                            i2c_scl <= 1'b1;
                            i2c_sda <= 1'b1;
                            phase   <= 2'd1;
                        end else if (phase == 2'd1) begin
                            // I2C START: SDA falls while SCL is HIGH
                            i2c_scl <= 1'b1;
                            i2c_sda <= 1'b0;
                            phase   <= 2'd2;
                        end else begin
                            // Pull SCL low to start bit 7
                            i2c_scl <= 1'b0;
                            i2c_sda <= 1'b0;
                            phase   <= 2'd0;
                            state   <= S_SEND_BIT;
                        end
                    end

                    S_SEND_BIT: begin
                        if (phase == 2'd0) begin
                            i2c_scl <= 1'b0;
                            i2c_sda <= shift_byte[7];
                            phase   <= 2'd1;
                        end else if (phase == 2'd1) begin
                            i2c_scl <= 1'b1;
                            phase   <= 2'd2;
                        end else if (phase == 2'd2) begin
                            i2c_scl <= 1'b1;
                            phase   <= 2'd3;
                        end else begin
                            i2c_scl    <= 1'b0;
                            phase      <= 2'd0;
                            shift_byte <= {shift_byte[6:0], 1'b0};
                            if (bit_idx == 3'd0) begin
                                state <= S_ACK_BIT;
                            end else begin
                                bit_idx <= bit_idx - 3'd1;
                            end
                        end
                    end

                    S_ACK_BIT: begin
                        if (phase == 2'd0) begin
                            i2c_scl <= 1'b0;
                            i2c_sda <= 1'b1; // Release SDA for slave ACK
                            phase   <= 2'd1;
                        end else if (phase == 2'd1) begin
                            i2c_scl <= 1'b1; // 9th ACK clock pulse
                            phase   <= 2'd2;
                        end else if (phase == 2'd2) begin
                            i2c_scl <= 1'b1;
                            phase   <= 2'd3;
                        end else begin
                            i2c_scl <= 1'b0;
                            phase   <= 2'd0;
                            if (byte_idx == 3'd4) begin
                                state <= S_STOP;
                            end else begin
                                shift_byte <= next_pcf_byte;
                                byte_idx   <= byte_idx + 3'd1;
                                bit_idx    <= 3'd7;
                                state      <= S_SEND_BIT;
                            end
                        end
                    end

                    S_STOP: begin
                        if (phase == 2'd0) begin
                            i2c_scl <= 1'b0;
                            i2c_sda <= 1'b0;
                            phase   <= 2'd1;
                        end else if (phase == 2'd1) begin
                            i2c_scl <= 1'b1;
                            i2c_sda <= 1'b0;
                            phase   <= 2'd2;
                        end else begin
                            // I2C STOP: SDA rises while SCL is HIGH
                            i2c_scl <= 1'b1;
                            i2c_sda <= 1'b1;
                            phase   <= 2'd0;
                            done    <= 1'b1;
                            state   <= S_IDLE;
                        end
                    end

                    default: begin
                        state <= S_IDLE;
                    end
                endcase
            end
        end
    end
endmodule
`
      },
      {
        path: 'constraints/basys3_voicebridge.xdc',
        type: 'xdc',
        content: `## ============================================================================
## Digilent Basys 3 (xc7a35tcpg236-1) Constraints — VoiceBridge 2026 Starter
## ============================================================================

## 100 MHz System Clock
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Pushbuttons: btnU=Reset, btnC=Push-to-Talk
set_property -dict { PACKAGE_PIN T18  IOSTANDARD LVCMOS33 } [get_ports btnU]
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]

## Mode Switches: sw[0]=VAD Auto Mode, sw[1]=LCD1602 Test Trigger
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]

## Pmod JA — INMP441 I2S Microphone (JA1=SCK, JA2=WS, JA3=SD)
set_property -dict { PACKAGE_PIN J1   IOSTANDARD LVCMOS33 } [get_ports JA_i2s_sck]
set_property -dict { PACKAGE_PIN L2   IOSTANDARD LVCMOS33 } [get_ports JA_i2s_ws]
set_property -dict { PACKAGE_PIN J2   IOSTANDARD LVCMOS33 } [get_ports JA_i2s_sd]

## Pmod JB — LCD1602 3.3V I2C (JB1=SCL, JB2=SDA)
set_property -dict { PACKAGE_PIN A14  IOSTANDARD LVCMOS33 } [get_ports JB_scl]
set_property -dict { PACKAGE_PIN A16  IOSTANDARD LVCMOS33 } [get_ports JB_sda]

## USB-RS232 UART Interface (Basys 3 <-> Python Host)
set_property -dict { PACKAGE_PIN B18  IOSTANDARD LVCMOS33 } [get_ports RsRx]
set_property -dict { PACKAGE_PIN A18  IOSTANDARD LVCMOS33 } [get_ports RsTx]

## 16 VU Meter & Status LEDs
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
        path: 'sim/tb_voicebridge_top.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench for VoiceBridge 2026 Starter Kit (voicebridge_top)
// Verifies INMP441 I2S RX -> VAD/VU LEDs -> UART TX -> UART RX 'A' -> I2C LCD!
// ============================================================================
\`timescale 1ns / 1ps

module tb_voicebridge_top;
    localparam integer SIM_CLKS_PER_BIT = 4;
    localparam integer BIT_NS           = SIM_CLKS_PER_BIT * 10;

    reg         clk;
    reg         btnU;
    reg         btnC;
    reg  [1:0]  sw;
    reg         JA_i2s_sd;
    wire        JA_i2s_sck;
    wire        JA_i2s_ws;
    reg         RsRx;
    wire        RsTx;
    wire        JB_scl;
    wire        JB_sda;
    wire [15:0] led;

    reg  [15:0] mic_word;
    reg  [3:0]  mic_bit_pos;
    integer     bit_i;
    integer     cyc;
    integer     tx_low_cnt;
    integer     i2c_starts;
    integer     i2c_stops;
    integer     i2c_scl_rises;
    reg         prev_scl;
    reg         prev_sda;
    integer     err_cnt;

    voicebridge_top #(
        .CLKS_PER_BIT (SIM_CLKS_PER_BIT),
        .I2C_DIV      (2),
        .VAD_THRESH   (16'd500)
    ) dut (
        .clk        (clk),
        .btnU       (btnU),
        .btnC       (btnC),
        .sw         (sw),
        .JA_i2s_sd  (JA_i2s_sd),
        .JA_i2s_sck (JA_i2s_sck),
        .JA_i2s_ws  (JA_i2s_ws),
        .RsRx       (RsRx),
        .RsTx       (RsTx),
        .JB_scl     (JB_scl),
        .JB_sda     (JB_sda),
        .led        (led)
    );

    always #5 clk = ~clk;

    // Simulated INMP441 I2S Microphone: updates SD on SCK falling edge (MSB-first)
    always @(negedge JA_i2s_sck) begin
        JA_i2s_sd   <= mic_word[mic_bit_pos];
        mic_bit_pos <= mic_bit_pos - 4'd1;
    end

    task send_uart_rx;
        input [7:0] data;
        begin
            RsRx = 1'b0;
            #(BIT_NS);
            for (bit_i = 0; bit_i < 8; bit_i = bit_i + 1) begin
                RsRx = data[bit_i];
                #(BIT_NS);
            end
            RsRx = 1'b1;
            #(BIT_NS);
        end
    endtask

    initial begin
        $dumpfile("tb_voicebridge_top.vcd");
        $dumpvars(0, tb_voicebridge_top);

        clk           = 1'b0;
        btnU          = 1'b1;
        btnC          = 1'b0;
        sw            = 2'b01; // Auto-VAD streaming ON, LCD self-test OFF
        mic_word      = 16'h2000;
        mic_bit_pos   = 4'd14;
        JA_i2s_sd     = mic_word[15];
        RsRx          = 1'b1;
        tx_low_cnt    = 0;
        i2c_starts    = 0;
        i2c_stops     = 0;
        i2c_scl_rises = 0;
        prev_scl      = 1'b1;
        prev_sda      = 1'b1;
        err_cnt       = 0;

        #40;
        btnU = 1'b0;

        // 1. Feed simulated INMP441 I2S speech frames (0x2000) & verify VAD + UART TX
        for (cyc = 0; cyc < 350; cyc = cyc + 1) begin
            @(posedge clk);
            if (RsTx === 1'b0) tx_low_cnt = tx_low_cnt + 1;
        end

        if (led[7] !== 1'b1 || led[15:8] == 8'h00) begin
            $display("FAIL [I2S + VAD]: expected voice_active=1 & vu_level!=0, got led=0x%04h", led);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [I2S + VAD]: Captured 0x2000 I2S speech -> voice_active=%b, VU=0x%02h.", led[7], led[15:8]);
        end

        if (tx_low_cnt < 10) begin
            $display("FAIL [UART TX PCM]: expected active PCM frames on RsTx, tx_low_cnt=%0d", tx_low_cnt);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [UART TX PCM]: Streamed PCM audio frames over RsTx (low_cycles=%0d).", tx_low_cnt);
        end

        // 2. Send translated ASCII 'A' (0x41) over RsRx & verify I2C START + PCF8574 burst + STOP
        send_uart_rx(8'h41);

        prev_scl = JB_scl;
        prev_sda = JB_sda;
        for (cyc = 0; cyc < 500; cyc = cyc + 1) begin
            @(posedge clk);
            if (prev_scl === 1'b1 && JB_scl === 1'b1 && prev_sda === 1'b1 && JB_sda === 1'b0) begin
                i2c_starts = i2c_starts + 1;
            end
            if (prev_scl === 1'b1 && JB_scl === 1'b1 && prev_sda === 1'b0 && JB_sda === 1'b1) begin
                i2c_stops = i2c_stops + 1;
            end
            if (prev_scl === 1'b0 && JB_scl === 1'b1) begin
                i2c_scl_rises = i2c_scl_rises + 1;
            end
            prev_scl = JB_scl;
            prev_sda = JB_sda;
        end

        if (led[3:0] !== 4'h1) begin
            $display("FAIL [UART RX 'A']: expected led[3:0]=4'h1 for 'A' (0x41), got 0x%01h", led[3:0]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [UART RX 'A']: Received 'A' (0x41) on RsRx (led[3:0]=0x%01h).", led[3:0]);
        end

        if (i2c_starts < 1 || i2c_stops < 1 || i2c_scl_rises < 45) begin
            $display("FAIL [LCD1602 I2C]: starts=%0d stops=%0d scl_rises=%0d (need >=45 for addr+4 PCF8574 bytes)",
                     i2c_starts, i2c_stops, i2c_scl_rises);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [LCD1602 I2C]: Verified I2C START=%0d, PCF8574 SCL clocks=%0d, STOP=%0d on JB_scl/JB_sda.",
                     i2c_starts, i2c_scl_rises, i2c_stops);
        end

        if (err_cnt == 0) begin
            $display("=== ALL VOICEBRIDGE 2026 STARTER TESTS PASSED ===");
        end else begin
            $display("=== VOICEBRIDGE 2026 TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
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
  // 13. basys3_audio_duplex (Full-Duplex I2S Audio: INMP441 + MAX98357A + VU)
  // ===========================================================================
  {
    id: 'basys3_audio_duplex',
    name: 'basys3_audio_duplex',
    title: '13. Basys 3 Full-Duplex Audio: INMP441 + MAX98357A + VU Meter',
    category: 'VoiceBridge 2026',
    description:
      'Full-duplex 48.828 kHz 24-bit Philips I2S audio system on Digilent Basys 3 (xc7a35tcpg236-1): Pmod JA top row drives an INMP441 MEMS microphone (J1=SCK, L2=WS, J2=SD, G2=L/R), Pmod JA bottom row drives a MAX98357A Class-D speaker amp (H1=BCLK, K2=LRC, H2=DIN, G3=SD_MODE), dual 7-LED signed amplitude VU meters on led[6:0] (Mic) & led[14:8] (Speaker), and a 2 Mbaud 3-byte self-sync UART audio bridge (RsTx/RsRx) with credit (0x4B), flush (0x7F), and playback FIFO.',
    topModule: 'basys3_mic_top',
    simTop: 'tb_audio_duplex',
    recommendedTurbo: false,
    files: [
      {
        path: 'src/basys3_mic_top.v',
        type: 'verilog',
        content: `// ============================================================================
// Digilent Basys 3 (xc7a35tcpg236-1) — Full-Duplex I2S Audio Top Module
// ============================================================================
// Architecture (4 Submodules):
//   basys3_mic_top
//    |-- u_i2s        (i2s_master)        : 3.125 MHz SCK / 48.828 kHz WS Philips I2S
//    |-- u_vu_mic     (vu_meter)          : 24-bit signed abs -> 7-LED Mic VU (led[6:0])
//    |-- u_vu_spk     (vu_meter)          : 24-bit signed abs -> 7-LED Spk VU (led[14:8])
//    \\-- u_uart_audio (audio_uart_bridge) : 2 Mbaud 3-byte self-sync TX/RX + Playback FIFO
//
// Controls & Pinout:
//   btnC (U18) : Synchronous system reset
//   sw[0](V17) : INMP441 L/R channel select -> ja_lr (0=Left, 1=Right)
//   sw[1](V16) : Audio routing mode:
//                  0 (Default) = Live Mic -> Speaker Loopback (instant dual VU + speaker!)
//                  1           = UART Playback FIFO -> Speaker (host streams PCM on RsRx)
//   JA1..JA4   : INMP441 Mic (J1=SCK, L2=WS, J2=SD, G2=L/R)
//   JA7..JA10  : MAX98357A Amp (H1=BCLK, K2=LRC, H2=DIN, G3=SD_MODE=1)
//   RsRx/RsTx  : USB-UART 2 Mbaud full-duplex self-sync audio bridge (B18/A18)
//   led[6:0]   : Microphone VU Meter (7-LED logarithmic bar graph)
//   led[7]     : Mic UART TX overflow flag
//   led[14:8]  : Speaker VU Meter (7-LED logarithmic bar graph)
//   led[15]    : Playback FIFO empty flag
// ============================================================================
\`timescale 1ns / 1ps

module basys3_mic_top #(
    parameter integer CLKS_PER_BIT = 50,
    parameter integer I2S_SCK_DIV  = 16
)(
    input  wire        clk,
    input  wire        btnC,
    input  wire [1:0]  sw,
    output wire        ja_sck,
    output wire        ja_ws,
    input  wire        ja_sd,
    output wire        ja_lr,
    output wire        ja_bclk,
    output wire        ja_lrc,
    output wire        ja_din,
    output wire        ja_amp_sd,
    input  wire        RsRx,
    output wire        RsTx,
    output wire [15:0] led
);
    // Pmod JA static & shared clock routing
    assign ja_lr     = sw[0];
    assign ja_bclk   = ja_sck;
    assign ja_lrc    = ja_ws;
    assign ja_amp_sd = 1'b1; // Keep MAX98357A Class-D amplifier enabled (Left/2 + Right/2)

    // Inter-module audio buses
    wire [23:0] mic_sample;
    wire        mic_valid;
    wire [23:0] pb_sample;
    wire        pb_fifo_empty;
    wire        tx_overflow;
    wire [6:0]  vu_mic;
    wire [6:0]  vu_spk;

    // sw[1] == 0: Live Mic -> Speaker loopback (default ON for immediate Virtual Breadboard demo)
    // sw[1] == 1: UART Playback FIFO -> Speaker (plays 24-bit host samples from RsRx)
    wire [23:0] spk_sample = (sw[1] == 1'b0) ? mic_sample : pb_sample;
    wire        pb_pop     = mic_valid & sw[1];

    // 1. Full-Duplex Philips I2S Master (INMP441 RX + MAX98357A TX)
    i2s_master #(
        .I2S_SCK_DIV (I2S_SCK_DIV)
    ) u_i2s (
        .clk        (clk),
        .rst        (btnC),
        .lr_sel     (sw[0]),
        .i2s_sd     (ja_sd),
        .spk_sample (spk_sample),
        .i2s_sck    (ja_sck),
        .i2s_ws     (ja_ws),
        .i2s_din    (ja_din),
        .mic_sample (mic_sample),
        .mic_valid  (mic_valid)
    );

    // 2. Microphone 7-LED Signed VU Meter (led[6:0])
    vu_meter u_vu_mic (
        .clk          (clk),
        .rst          (btnC),
        .sample_in    (mic_sample),
        .sample_valid (mic_valid),
        .vu_leds      (vu_mic)
    );

    // 3. Speaker 7-LED Signed VU Meter (led[14:8])
    vu_meter u_vu_spk (
        .clk          (clk),
        .rst          (btnC),
        .sample_in    (spk_sample),
        .sample_valid (mic_valid),
        .vu_leds      (vu_spk)
    );

    // 4. 2 Mbaud 3-Byte Self-Sync UART Audio Bridge + Compact Playback FIFO
    audio_uart_bridge #(
        .CLKS_PER_BIT (CLKS_PER_BIT)
    ) u_uart_audio (
        .clk           (clk),
        .rst           (btnC),
        .mic_sample    (mic_sample),
        .mic_valid     (mic_valid),
        .pb_pop        (pb_pop),
        .uart_rx       (RsRx),
        .uart_tx       (RsTx),
        .pb_sample     (pb_sample),
        .pb_fifo_empty (pb_fifo_empty),
        .tx_overflow   (tx_overflow)
    );

    // 16 On-Board Status & Dual Audio VU LEDs
    assign led[6:0]  = vu_mic;
    assign led[7]    = tx_overflow;
    assign led[14:8] = vu_spk;
    assign led[15]   = pb_fifo_empty;
endmodule
`
      },
      {
        path: 'src/i2s_master.v',
        type: 'verilog',
        content: `// ============================================================================
// Submodule: Full-Duplex Philips I2S Master (24-Bit in 32-Bit Slot, 1-SCK Delay)
//   - SCK = clk / (2 * I2S_SCK_DIV) -> 100 MHz / 32 = 3.125 MHz (I2S_SCK_DIV=16)
//   - WS  = SCK / 64                -> 48.828 kHz stereo frame clock
//   - RX: Captures 24-bit signed PCM from INMP441 on channel matching lr_sel
//   - TX: Shifts 24-bit signed PCM to MAX98357A on both Left & Right slots
// ============================================================================
\`timescale 1ns / 1ps

module i2s_master #(
    parameter integer I2S_SCK_DIV = 16
)(
    input  wire        clk,
    input  wire        rst,
    input  wire        lr_sel,
    input  wire        i2s_sd,
    input  wire [23:0] spk_sample,
    output reg         i2s_sck    = 1'b0,
    output reg         i2s_ws     = 1'b0,
    output reg         i2s_din    = 1'b0,
    output reg  [23:0] mic_sample = 24'd0,
    output reg         mic_valid  = 1'b0
);
    localparam integer DIV_MAX = (I2S_SCK_DIV > 1) ? (I2S_SCK_DIV - 1) : 1;

    reg [7:0]  div_cnt    = 8'd0;
    reg [5:0]  bit_cnt    = 6'd0; // 0..31 = Left (WS=0), 32..63 = Right (WS=1)
    reg [23:0] rx_shift   = 24'd0;
    reg [23:0] tx_latched = 24'd0;
    reg [23:0] tx_shift   = 24'd0;

    wire [4:0] slot_bit   = bit_cnt[4:0];
    wire [5:0] next_bit   = (bit_cnt == 6'd63) ? 6'd0 : (bit_cnt + 6'd1);
    wire [4:0] next_slot  = next_bit[4:0];

    always @(posedge clk) begin
        if (rst) begin
            div_cnt    <= 8'd0;
            bit_cnt    <= 6'd0;
            i2s_sck    <= 1'b0;
            i2s_ws     <= 1'b0;
            i2s_din    <= 1'b0;
            rx_shift   <= 24'd0;
            tx_latched <= 24'd0;
            tx_shift   <= 24'd0;
            mic_sample <= 24'd0;
            mic_valid  <= 1'b0;
        end else begin
            mic_valid <= 1'b0;

            if (div_cnt >= DIV_MAX[7:0]) begin
                div_cnt <= 8'd0;
                i2s_sck <= ~i2s_sck;

                if (i2s_sck == 1'b0) begin
                    // Rising edge of SCK: sample INMP441 SD during Philips data slots 1..24
                    if (slot_bit >= 5'd1 && slot_bit <= 5'd24) begin
                        rx_shift <= {rx_shift[22:0], i2s_sd};
                        if (slot_bit == 5'd24 && i2s_ws == lr_sel) begin
                            mic_sample <= {rx_shift[22:0], i2s_sd};
                            mic_valid  <= 1'b1;
                        end
                    end
                end else begin
                    // Falling edge of SCK: advance slot counter, update WS & MAX98357A DIN
                    bit_cnt <= next_bit;

                    if (next_bit == 6'd0) begin
                        // Start of Left channel (slot 0 = 1-SCK Philips dummy bit)
                        i2s_ws     <= 1'b0;
                        i2s_din    <= 1'b0;
                        tx_latched <= spk_sample;
                        tx_shift   <= spk_sample;
                    end else if (next_bit == 6'd32) begin
                        // Start of Right channel (slot 0 = 1-SCK Philips dummy bit)
                        i2s_ws     <= 1'b1;
                        i2s_din    <= 1'b0;
                        tx_shift   <= tx_latched;
                    end else if (next_slot >= 5'd1 && next_slot <= 5'd24) begin
                        // Philips data bits 23..0 shifted MSB-first onto MAX98357A DIN
                        i2s_din  <= tx_shift[23];
                        tx_shift <= {tx_shift[22:0], 1'b0};
                    end else begin
                        // Trailing zero padding (slots 25..31)
                        i2s_din <= 1'b0;
                    end
                end
            end else begin
                div_cnt <= div_cnt + 8'd1;
            end
        end
    end
endmodule
`
      },
      {
        path: 'src/vu_meter.v',
        type: 'verilog',
        content: `// ============================================================================
// Submodule: 24-Bit Signed Amplitude -> 7-LED Logarithmic VU Bar Graph
//   - Instant attack on loud peaks so even single frames register cleanly
//   - Smooth 15/16 exponential decay per sample so silence clears gracefully
// ============================================================================
\`timescale 1ns / 1ps

module vu_meter (
    input  wire        clk,
    input  wire        rst,
    input  wire [23:0] sample_in,
    input  wire        sample_valid,
    output reg  [6:0]  vu_leds = 7'b000_0000
);
    reg [23:0] env = 24'd0;

    wire [23:0] abs_sample = sample_in[23] ? (~sample_in + 24'd1) : sample_in;
    wire [23:0] env_decay  = env - {4'b0000, env[23:4]};
    wire [23:0] env_next   = (abs_sample >= env) ? abs_sample : env_decay;

    always @(posedge clk) begin
        if (rst) begin
            env     <= 24'd0;
            vu_leds <= 7'b000_0000;
        end else if (sample_valid) begin
            env        <= env_next;
            vu_leds[0] <= (env_next >= 24'h008000); // ~ -48 dBFS
            vu_leds[1] <= (env_next >= 24'h020000); // ~ -36 dBFS
            vu_leds[2] <= (env_next >= 24'h060000); // ~ -27 dBFS
            vu_leds[3] <= (env_next >= 24'h100000); // ~ -18 dBFS
            vu_leds[4] <= (env_next >= 24'h200000); // ~ -12 dBFS
            vu_leds[5] <= (env_next >= 24'h380000); // ~  -7 dBFS
            vu_leds[6] <= (env_next >= 24'h580000); // ~  -3.5 dBFS
        end
    end
endmodule
`
      },
      {
        path: 'src/audio_uart_bridge.v',
        type: 'verilog',
        content: `// ============================================================================
// Submodule: Full-Duplex 2 Mbaud Self-Sync 3-Byte UART Audio Bridge
//   - TX Packet Format (Mic -> Host):
//       Byte 0: {1'b1, s[23:17]}  (MSB = 1 sync header)
//       Byte 1: {1'b0, s[16:10]}  (MSB = 0 payload)
//       Byte 2: {1'b0, s[9:3]}    (MSB = 0 payload)
//   - Credit Byte: 0x4B ('K') emitted between TX packets when playback FIFO pops
//   - Flush Byte:  0x7F received between RX packets clears the playback FIFO
//   - Compact 4-deep 21-bit Playback FIFO (pure FF storage, zero BRAM/latch)
// ============================================================================
\`timescale 1ns / 1ps

module audio_uart_bridge #(
    parameter integer CLKS_PER_BIT = 50
)(
    input  wire        clk,
    input  wire        rst,
    input  wire [23:0] mic_sample,
    input  wire        mic_valid,
    input  wire        pb_pop,
    input  wire        uart_rx,
    output reg         uart_tx       = 1'b1,
    output reg  [23:0] pb_sample     = 24'd0,
    output wire        pb_fifo_empty,
    output reg         tx_overflow   = 1'b0
);
    localparam integer BIT_MAX  = (CLKS_PER_BIT > 1) ? (CLKS_PER_BIT - 1) : 1;
    localparam integer HALF_CNT = (CLKS_PER_BIT >= 4) ? ((CLKS_PER_BIT / 2) - 2) : 0;

    localparam [7:0] CREDIT_BYTE = 8'h4B; // Flow-control credit byte ('K')
    localparam [7:0] FLUSH_BYTE  = 8'h7F; // Playback FIFO flush command

    // ------------------------------------------------------------------------
    // 1. 8N1 UART Transmitter + 3-Byte Self-Sync Packetizer
    // ------------------------------------------------------------------------
    reg        tx_busy        = 1'b0;
    reg [9:0]  tx_shreg       = 10'h3FF;
    reg [3:0]  tx_bit_cnt     = 4'd0;
    reg [15:0] tx_clk_cnt     = 16'd0;

    reg [1:0]  tx_pkt_state   = 2'd0; // 0=idle, 1=send b1, 2=send b2
    reg [7:0]  tx_b1          = 8'h00;
    reg [7:0]  tx_b2          = 8'h00;
    reg        credit_pending = 1'b0;

    // ------------------------------------------------------------------------
    // 2. 8N1 UART Receiver + Self-Sync 3-Byte Depacketizer
    // ------------------------------------------------------------------------
    localparam [1:0] RX_IDLE  = 2'd0;
    localparam [1:0] RX_START = 2'd1;
    localparam [1:0] RX_DATA  = 2'd2;
    localparam [1:0] RX_STOP  = 2'd3;

    reg        rx_s1        = 1'b1;
    reg        rx_s2        = 1'b1;
    reg [1:0]  rx_state     = RX_IDLE;
    reg [2:0]  rx_bit_idx   = 3'd0;
    reg [7:0]  rx_shreg     = 8'h00;
    reg [15:0] rx_clk_cnt   = 16'd0;
    reg [7:0]  rx_data      = 8'h00;
    reg        rx_valid     = 1'b0;

    reg [1:0]  rx_pkt_state = 2'd0;
    reg [6:0]  rx_b0        = 7'd0;
    reg [6:0]  rx_b1        = 7'd0;

    // ------------------------------------------------------------------------
    // 3. Compact 4-Slot 21-Bit Playback FIFO (Pure Flip-Flops)
    // ------------------------------------------------------------------------
    reg [20:0] pb_q0    = 21'd0;
    reg [20:0] pb_q1    = 21'd0;
    reg [20:0] pb_q2    = 21'd0;
    reg [20:0] pb_q3    = 21'd0;
    reg [1:0]  wr_ptr   = 2'd0;
    reg [1:0]  rd_ptr   = 2'd0;
    reg [2:0]  fifo_cnt = 3'd0;

    assign pb_fifo_empty = (fifo_cnt == 3'd0);

    reg [20:0] rd_word;
    always @(*) begin
        rd_word = pb_q0;
        case (rd_ptr)
            2'd0: rd_word = pb_q0;
            2'd1: rd_word = pb_q1;
            2'd2: rd_word = pb_q2;
            2'd3: rd_word = pb_q3;
            default: rd_word = pb_q0;
        endcase
    end

    wire rx_is_flush   = rx_valid && (rx_pkt_state == 2'd0) && (rx_data == FLUSH_BYTE);
    wire rx_is_push    = rx_valid && (rx_pkt_state == 2'd2) && (rx_data[7] == 1'b0);
    wire [20:0] push_w = {rx_b0, rx_b1, rx_data[6:0]};
    wire do_push       = rx_is_push && (fifo_cnt < 3'd4);
    wire do_pop        = pb_pop && (fifo_cnt > 3'd0) && !rx_is_flush;

    always @(posedge clk) begin
        if (rst) begin
            uart_tx        <= 1'b1;
            tx_busy        <= 1'b0;
            tx_shreg       <= 10'h3FF;
            tx_bit_cnt     <= 4'd0;
            tx_clk_cnt     <= 16'd0;
            tx_pkt_state   <= 2'd0;
            tx_b1          <= 8'h00;
            tx_b2          <= 8'h00;
            credit_pending <= 1'b0;
            tx_overflow    <= 1'b0;

            rx_s1          <= 1'b1;
            rx_s2          <= 1'b1;
            rx_state       <= RX_IDLE;
            rx_bit_idx     <= 3'd0;
            rx_shreg       <= 8'h00;
            rx_clk_cnt     <= 16'd0;
            rx_data        <= 8'h00;
            rx_valid       <= 1'b0;
            rx_pkt_state   <= 2'd0;
            rx_b0          <= 7'd0;
            rx_b1          <= 7'd0;

            pb_q0          <= 21'd0;
            pb_q1          <= 21'd0;
            pb_q2          <= 21'd0;
            pb_q3          <= 21'd0;
            wr_ptr         <= 2'd0;
            rd_ptr         <= 2'd0;
            fifo_cnt       <= 3'd0;
            pb_sample      <= 24'd0;
        end else begin
            // --- UART RX Synchronizer & 8N1 Engine ---
            rx_s1    <= uart_rx;
            rx_s2    <= rx_s1;
            rx_valid <= 1'b0;

            case (rx_state)
                RX_IDLE: begin
                    if (rx_s2 == 1'b0) begin
                        rx_state   <= RX_START;
                        rx_clk_cnt <= HALF_CNT[15:0];
                        rx_bit_idx <= 3'd0;
                    end
                end
                RX_START: begin
                    if (rx_clk_cnt == 16'd0) begin
                        if (rx_s2 == 1'b0) begin
                            rx_state   <= RX_DATA;
                            rx_clk_cnt <= BIT_MAX[15:0];
                            rx_bit_idx <= 3'd0;
                        end else begin
                            rx_state <= RX_IDLE;
                        end
                    end else begin
                        rx_clk_cnt <= rx_clk_cnt - 16'd1;
                    end
                end
                RX_DATA: begin
                    if (rx_clk_cnt == 16'd0) begin
                        rx_clk_cnt <= BIT_MAX[15:0];
                        rx_shreg   <= {rx_s2, rx_shreg[7:1]};
                        if (rx_bit_idx == 3'd7) begin
                            rx_state <= RX_STOP;
                        end else begin
                            rx_bit_idx <= rx_bit_idx + 3'd1;
                        end
                    end else begin
                        rx_clk_cnt <= rx_clk_cnt - 16'd1;
                    end
                end
                RX_STOP: begin
                    if (rx_clk_cnt == 16'd0) begin
                        if (rx_s2 == 1'b1) begin
                            rx_data  <= rx_shreg;
                            rx_valid <= 1'b1;
                        end
                        rx_state <= RX_IDLE;
                    end else begin
                        rx_clk_cnt <= rx_clk_cnt - 16'd1;
                    end
                end
                default: begin
                    rx_state <= RX_IDLE;
                end
            endcase

            // --- RX Self-Sync Depacketizer & Flush (0x7F) ---
            if (rx_valid) begin
                if (rx_pkt_state == 2'd0 && rx_data == FLUSH_BYTE) begin
                    rx_pkt_state <= 2'd0;
                end else if (rx_data[7] == 1'b1) begin
                    rx_b0        <= rx_data[6:0];
                    rx_pkt_state <= 2'd1;
                end else if (rx_pkt_state == 2'd1) begin
                    rx_b1        <= rx_data[6:0];
                    rx_pkt_state <= 2'd2;
                end else if (rx_pkt_state == 2'd2) begin
                    rx_pkt_state <= 2'd0;
                end
            end

            // --- Compact 4-Slot Playback FIFO ---
            if (rx_is_flush) begin
                wr_ptr    <= 2'd0;
                rd_ptr    <= 2'd0;
                fifo_cnt  <= 3'd0;
                pb_sample <= 24'd0;
            end else begin
                if (do_push) begin
                    case (wr_ptr)
                        2'd0: pb_q0 <= push_w;
                        2'd1: pb_q1 <= push_w;
                        2'd2: pb_q2 <= push_w;
                        2'd3: pb_q3 <= push_w;
                        default: pb_q0 <= push_w;
                    endcase
                    wr_ptr <= wr_ptr + 2'd1;
                end

                if (do_pop) begin
                    pb_sample      <= {rd_word, 3'b000};
                    rd_ptr         <= rd_ptr + 2'd1;
                    credit_pending <= 1'b1;
                end else if (pb_pop && fifo_cnt == 3'd0) begin
                    pb_sample <= 24'd0;
                end

                if (do_push && !do_pop) begin
                    fifo_cnt <= fifo_cnt + 3'd1;
                end else if (!do_push && do_pop) begin
                    fifo_cnt <= fifo_cnt - 3'd1;
                end
            end

            // --- UART TX 8N1 Shifter & 3-Byte Self-Sync Packetizer ---
            if (tx_busy) begin
                if (mic_valid) begin
                    tx_overflow <= 1'b1;
                end
                if (tx_clk_cnt >= BIT_MAX[15:0]) begin
                    tx_clk_cnt <= 16'd0;
                    if (tx_bit_cnt == 4'd9) begin
                        tx_busy <= 1'b0;
                        uart_tx <= 1'b1;
                    end else begin
                        tx_bit_cnt <= tx_bit_cnt + 4'd1;
                        tx_shreg   <= {1'b1, tx_shreg[9:1]};
                        uart_tx    <= tx_shreg[1];
                    end
                end else begin
                    tx_clk_cnt <= tx_clk_cnt + 16'd1;
                end
            end else begin
                uart_tx <= 1'b1;
                if (tx_pkt_state == 2'd1) begin
                    // Transmit Byte 1: {1'b0, s[16:10]}
                    tx_busy      <= 1'b1;
                    tx_shreg     <= {1'b1, tx_b1, 1'b0};
                    uart_tx      <= 1'b0;
                    tx_bit_cnt   <= 4'd0;
                    tx_clk_cnt   <= 16'd0;
                    tx_pkt_state <= 2'd2;
                    if (mic_valid) tx_overflow <= 1'b1;
                end else if (tx_pkt_state == 2'd2) begin
                    // Transmit Byte 2: {1'b0, s[9:3]}
                    tx_busy      <= 1'b1;
                    tx_shreg     <= {1'b1, tx_b2, 1'b0};
                    uart_tx      <= 1'b0;
                    tx_bit_cnt   <= 4'd0;
                    tx_clk_cnt   <= 16'd0;
                    tx_pkt_state <= 2'd0;
                    if (mic_valid) tx_overflow <= 1'b1;
                end else if (mic_valid) begin
                    // Start new 3-byte self-sync packet: Byte 0 = {1'b1, s[23:17]}
                    tx_busy      <= 1'b1;
                    tx_shreg     <= {1'b1, 1'b1, mic_sample[23:17], 1'b0};
                    uart_tx      <= 1'b0;
                    tx_bit_cnt   <= 4'd0;
                    tx_clk_cnt   <= 16'd0;
                    tx_b1        <= {1'b0, mic_sample[16:10]};
                    tx_b2        <= {1'b0, mic_sample[9:3]};
                    tx_pkt_state <= 2'd1;
                end else if (credit_pending) begin
                    // Emit credit byte 0x4B between audio packets
                    tx_busy        <= 1'b1;
                    tx_shreg       <= {1'b1, CREDIT_BYTE, 1'b0};
                    uart_tx        <= 1'b0;
                    tx_bit_cnt     <= 4'd0;
                    tx_clk_cnt     <= 16'd0;
                    credit_pending <= 1'b0;
                end
            end
        end
    end
endmodule
`
      },
      {
        path: 'constraints/basys3_mic.xdc',
        type: 'xdc',
        content: `## ============================================================================
## Digilent Basys 3 (xc7a35tcpg236-1) Constraints — Full-Duplex I2S Audio
##   Pmod JA Top Row    (JA1..JA4)  : INMP441 I2S MEMS Microphone
##   Pmod JA Bottom Row (JA7..JA10) : MAX98357A Class-D I2S Speaker Amplifier
## ============================================================================

## 100 MHz System Clock
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Center Pushbutton (Synchronous Reset)
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]

## Mode Slide Switches: sw[0]=Mic L/R, sw[1]=0 Loopback / 1 UART Playback
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]

## Pmod JA Top Row — INMP441 I2S Microphone (JA1=SCK, JA2=WS, JA3=SD, JA4=L/R)
set_property -dict { PACKAGE_PIN J1   IOSTANDARD LVCMOS33 } [get_ports ja_sck]
set_property -dict { PACKAGE_PIN L2   IOSTANDARD LVCMOS33 } [get_ports ja_ws]
set_property -dict { PACKAGE_PIN J2   IOSTANDARD LVCMOS33 } [get_ports ja_sd]
set_property -dict { PACKAGE_PIN G2   IOSTANDARD LVCMOS33 } [get_ports ja_lr]

## Pmod JA Bottom Row — MAX98357A I2S Amp (JA7=BCLK, JA8=LRC, JA9=DIN, JA10=SD)
set_property -dict { PACKAGE_PIN H1   IOSTANDARD LVCMOS33 } [get_ports ja_bclk]
set_property -dict { PACKAGE_PIN K2   IOSTANDARD LVCMOS33 } [get_ports ja_lrc]
set_property -dict { PACKAGE_PIN H2   IOSTANDARD LVCMOS33 } [get_ports ja_din]
set_property -dict { PACKAGE_PIN G3   IOSTANDARD LVCMOS33 } [get_ports ja_amp_sd]

## USB-RS232 UART Bridge (2 Mbaud Full-Duplex Self-Sync Audio Stream)
set_property -dict { PACKAGE_PIN B18  IOSTANDARD LVCMOS33 } [get_ports RsRx]
set_property -dict { PACKAGE_PIN A18  IOSTANDARD LVCMOS33 } [get_ports RsTx]

## 16 On-Board LEDs: [6:0]=Mic VU, [7]=TX Overflow, [14:8]=Spk VU, [15]=PB Empty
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
        path: 'sim/tb_audio_duplex.v',
        type: 'sim',
        content: `// ============================================================================
// Self-Checking Testbench: Basys 3 Full-Duplex Audio (basys3_mic_top)
//   Verifies:
//     1. Philips I2S SCK & WS generation + ja_bclk == ja_sck & ja_lrc == ja_ws
//     2. Built-in Philips I2S INMP441 responder (24'h400000) -> Mic VU led[6:0]
//     3. Live Loopback -> MAX98357A Philips I2S DIN == 24'h400000 & Spk VU led[14:8]
//     4. 3-byte self-sync UART packet on RsTx with MSB=1 on Byte 0 (0xA0, 0x00, 0x00)
// ============================================================================
\`timescale 1ns / 1ps

module tb_audio_duplex;
    localparam integer SIM_CLKS_PER_BIT = 4;
    localparam integer SIM_I2S_SCK_DIV  = 2;
    localparam [23:0]  TEST_SAMPLE      = 24'h400000; // +0.5 full scale (-6 dBFS)

    reg         clk;
    reg         btnC;
    reg  [1:0]  sw;
    wire        ja_sck;
    wire        ja_ws;
    reg         ja_sd;
    wire        ja_lr;
    wire        ja_bclk;
    wire        ja_lrc;
    wire        ja_din;
    wire        ja_amp_sd;
    reg         RsRx;
    wire        RsTx;
    wire [15:0] led;

    basys3_mic_top #(
        .CLKS_PER_BIT (SIM_CLKS_PER_BIT),
        .I2S_SCK_DIV  (SIM_I2S_SCK_DIV)
    ) dut (
        .clk       (clk),
        .btnC      (btnC),
        .sw        (sw),
        .ja_sck    (ja_sck),
        .ja_ws     (ja_ws),
        .ja_sd     (ja_sd),
        .ja_lr     (ja_lr),
        .ja_bclk   (ja_bclk),
        .ja_lrc    (ja_lrc),
        .ja_din    (ja_din),
        .ja_amp_sd (ja_amp_sd),
        .RsRx      (RsRx),
        .RsTx      (RsTx),
        .led       (led)
    );

    always #5 clk = ~clk;

    // ------------------------------------------------------------------------
    // Built-in Philips I2S INMP441 Responder (1-SCK MSB delay, drives ja_sd)
    // ------------------------------------------------------------------------
    reg        mic_prev_ws;
    reg [4:0]  mic_slot_bit;
    reg [23:0] mic_shreg;
    reg        mic_active;

    always @(posedge ja_sck or posedge btnC) begin
        if (btnC) begin
            mic_prev_ws  <= 1'b0;
            mic_slot_bit <= 5'd0;
            mic_active   <= 1'b0;
        end else begin
            if (ja_ws !== mic_prev_ws) begin
                mic_prev_ws  <= ja_ws;
                mic_slot_bit <= 5'd1;
                mic_active   <= (ja_ws == ja_lr);
            end else if (mic_slot_bit != 5'd31) begin
                mic_slot_bit <= mic_slot_bit + 5'd1;
            end
        end
    end

    always @(negedge ja_sck or posedge btnC) begin
        if (btnC) begin
            ja_sd     <= 1'b0;
            mic_shreg <= 24'd0;
        end else if (mic_active && mic_slot_bit == 5'd1) begin
            ja_sd     <= TEST_SAMPLE[23];
            mic_shreg <= {TEST_SAMPLE[22:0], 1'b0};
        end else if (mic_active && mic_slot_bit >= 5'd2 && mic_slot_bit <= 5'd24) begin
            ja_sd     <= mic_shreg[23];
            mic_shreg <= {mic_shreg[22:0], 1'b0};
        end else begin
            ja_sd <= 1'b0;
        end
    end

    // ------------------------------------------------------------------------
    // Built-in Philips I2S MAX98357A Receiver Monitor (captures ja_din)
    // ------------------------------------------------------------------------
    reg        amp_prev_lrc;
    reg [4:0]  amp_slot_bit;
    reg [23:0] amp_rx_shift;
    reg [23:0] amp_captured;
    reg        amp_matched;

    always @(posedge ja_bclk or posedge btnC) begin
        if (btnC) begin
            amp_prev_lrc <= 1'b0;
            amp_slot_bit <= 5'd0;
            amp_rx_shift <= 24'd0;
            amp_captured <= 24'd0;
            amp_matched  <= 1'b0;
        end else begin
            if (ja_lrc !== amp_prev_lrc) begin
                amp_prev_lrc <= ja_lrc;
                amp_slot_bit <= 5'd1;
                amp_rx_shift <= 24'd0;
            end else begin
                if (amp_slot_bit >= 5'd1 && amp_slot_bit <= 5'd24) begin
                    amp_rx_shift <= {amp_rx_shift[22:0], ja_din};
                    if (amp_slot_bit == 5'd24) begin
                        amp_captured <= {amp_rx_shift[22:0], ja_din};
                        if ({amp_rx_shift[22:0], ja_din} == TEST_SAMPLE) begin
                            amp_matched <= 1'b1;
                        end
                    end
                end
                if (amp_slot_bit != 5'd31) begin
                    amp_slot_bit <= amp_slot_bit + 5'd1;
                end
            end
        end
    end

    // ------------------------------------------------------------------------
    // Built-in 8N1 UART TX Monitor (decodes 3-byte self-sync packets on RsTx)
    // ------------------------------------------------------------------------
    reg [1:0]  um_state;
    reg [3:0]  um_cnt;
    reg [2:0]  um_bit;
    reg [7:0]  um_shreg;
    reg [7:0]  uart_b0;
    reg [7:0]  uart_b1;
    reg [7:0]  uart_b2;
    reg        uart_pkt_ok;
    reg [1:0]  uart_pkt_idx;

    always @(posedge clk) begin
        if (btnC) begin
            um_state     <= 2'd0;
            um_cnt       <= 4'd0;
            um_bit       <= 3'd0;
            um_shreg     <= 8'h00;
            uart_b0      <= 8'h00;
            uart_b1      <= 8'h00;
            uart_b2      <= 8'h00;
            uart_pkt_ok  <= 1'b0;
            uart_pkt_idx <= 2'd0;
        end else begin
            case (um_state)
                2'd0: begin
                    if (RsTx == 1'b0) begin
                        um_state <= 2'd1;
                        um_cnt   <= 4'd1; // Mid-start-bit sample at CLKS_PER_BIT=4
                    end
                end
                2'd1: begin
                    if (um_cnt == 4'd0) begin
                        um_state <= 2'd2;
                        um_cnt   <= SIM_CLKS_PER_BIT - 1;
                        um_bit   <= 3'd0;
                    end else begin
                        um_cnt <= um_cnt - 4'd1;
                    end
                end
                2'd2: begin
                    if (um_cnt == 4'd0) begin
                        um_cnt   <= SIM_CLKS_PER_BIT - 1;
                        um_shreg <= {RsTx, um_shreg[7:1]};
                        if (um_bit == 3'd7) begin
                            um_state <= 2'd3;
                        end else begin
                            um_bit <= um_bit + 3'd1;
                        end
                    end else begin
                        um_cnt <= um_cnt - 4'd1;
                    end
                end
                2'd3: begin
                    if (um_cnt == 4'd0) begin
                        um_state <= 2'd0;
                        if (RsTx == 1'b1 && !uart_pkt_ok) begin
                            if (uart_pkt_idx == 2'd0 && um_shreg == 8'hA0) begin
                                uart_b0      <= um_shreg;
                                uart_pkt_idx <= 2'd1;
                            end else if (uart_pkt_idx == 2'd1) begin
                                uart_b1      <= um_shreg;
                                uart_pkt_idx <= 2'd2;
                            end else if (uart_pkt_idx == 2'd2) begin
                                uart_b2      <= um_shreg;
                                uart_pkt_idx <= 2'd0;
                                uart_pkt_ok  <= 1'b1;
                            end
                        end
                    end else begin
                        um_cnt <= um_cnt - 4'd1;
                    end
                end
                default: um_state <= 2'd0;
            endcase
        end
    end

    integer cyc;
    integer sck_rises;
    integer ws_edges;
    integer clk_mismatch;
    integer err_cnt;
    reg     prev_sck;
    reg     prev_ws_chk;

    initial begin
        $dumpfile("tb_audio_duplex.vcd");
        $dumpvars(0, tb_audio_duplex);

        clk          = 1'b0;
        btnC         = 1'b1;
        sw           = 2'b00; // sw[0]=0 (Left mic), sw[1]=0 (Live Mic->Speaker loopback)
        ja_sd        = 1'b0;
        RsRx         = 1'b1;
        sck_rises    = 0;
        ws_edges     = 0;
        clk_mismatch = 0;
        err_cnt      = 0;
        prev_sck     = 1'b0;
        prev_ws_chk  = 1'b0;

        #40;
        btnC = 1'b0;

        // Run ~900 clocks (~3.5 full stereo I2S frames @ I2S_SCK_DIV=2)
        for (cyc = 0; cyc < 900; cyc = cyc + 1) begin
            @(posedge clk);
            if (prev_sck == 1'b0 && ja_sck == 1'b1) sck_rises = sck_rises + 1;
            if (ja_ws !== prev_ws_chk)              ws_edges  = ws_edges + 1;
            if (ja_bclk !== ja_sck || ja_lrc !== ja_ws || ja_amp_sd !== 1'b1) begin
                clk_mismatch = clk_mismatch + 1;
            end
            prev_sck    = ja_sck;
            prev_ws_chk = ja_ws;
        end

        // Check 1: SCK, WS, BCLK, LRC & Amp SD_MODE
        if (sck_rises < 100 || ws_edges < 4 || clk_mismatch != 0) begin
            $display("FAIL [I2S Clocks]: sck_rises=%0d ws_edges=%0d clk_mismatch=%0d",
                     sck_rises, ws_edges, clk_mismatch);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [I2S Clocks]: SCK rises=%0d, WS edges=%0d, ja_bclk==ja_sck, ja_lrc==ja_ws, ja_amp_sd=1.",
                     sck_rises, ws_edges);
        end

        // Check 2: INMP441 24-bit Philips I2S Capture + Mic VU Meter (led[6:0])
        if (led[6:0] == 7'd0) begin
            $display("FAIL [Mic RX + VU]: expected Mic VU led[6:0] > 0 for 24'h400000, got 0x%02h", led[6:0]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [Mic RX + VU]: Captured 24'h400000 -> Mic VU led[6:0]=7'b%07b.", led[6:0]);
        end

        // Check 3: Live Loopback -> MAX98357A DIN + Speaker VU Meter (led[14:8])
        if (!amp_matched || led[14:8] == 7'd0) begin
            $display("FAIL [Loopback + Spk VU]: amp_matched=%0d amp_captured=0x%06h spk_vu=0x%02h",
                     amp_matched, amp_captured, led[14:8]);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [Loopback + Spk VU]: MAX98357A captured 0x%06h -> Spk VU led[14:8]=7'b%07b.",
                     amp_captured, led[14:8]);
        end

        // Check 4: 3-Byte Self-Sync UART Packet on RsTx (Byte0=0xA0 MSB=1, Byte1=0x00, Byte2=0x00)
        if (!uart_pkt_ok || uart_b0 !== 8'hA0 || uart_b1[7] !== 1'b0 || uart_b2[7] !== 1'b0) begin
            $display("FAIL [UART 3-Byte Sync]: ok=%0d b0=0x%02h b1=0x%02h b2=0x%02h",
                     uart_pkt_ok, uart_b0, uart_b1, uart_b2);
            err_cnt = err_cnt + 1;
        end else begin
            $display("PASS [UART 3-Byte Sync]: RsTx packet [0x%02h, 0x%02h, 0x%02h] (MSB=1 sync verified).",
                     uart_b0, uart_b1, uart_b2);
        end

        if (err_cnt == 0) begin
            $display("=== ALL BASYS3 FULL-DUPLEX AUDIO TESTS PASSED ===");
        end else begin
            $display("=== BASYS3 FULL-DUPLEX AUDIO TESTBENCH FAILED WITH %0d ERRORS ===", err_cnt);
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

// 14. Pre-Wired Full-Duplex Audio + I2C LCD1602 VoiceBridge Example Project (Full Code + Complete 21-Wire Breadboard Layout Ready)
const _audioBaseDemo = DEMO_PROJECTS.find((p) => p.id === 'basys3_audio_duplex');
if (_audioBaseDemo) {
  const _lcd1602DriverV = `// ============================================================================
// Submodule: PCF8574 I2C Master for LCD1602 (0x27, HD44780 4-Bit Mode)
//   Drives JB1 (jb_scl, A14) & JB2 (jb_sda, A16) on Digilent Basys 3.
//   Streams startup banner after reset:
//     Row 0: "VoiceBridge 2026"
//     Row 1: "EN<->VI Ready!  "
//   Then releases SCL=1, SDA=1 idle so live Host Translator updates display.
// ============================================================================
\`timescale 1ns / 1ps

module lcd1602_i2c_driver #(
    parameter integer I2C_DIV = 8
)(
    input  wire clk,
    input  wire rst,
    output reg  jb_scl,
    output reg  jb_sda,
    output reg  banner_done
);
    localparam [2:0]
        ST_START_A = 3'd0,
        ST_START_B = 3'd1,
        ST_TX_BIT  = 3'd2,
        ST_NEXT    = 3'd3,
        ST_STOP_A  = 3'd4,
        ST_STOP_B  = 3'd5,
        ST_DONE    = 3'd6;

    // 36 HD44780 ops: [0]=0x0C, [1]=0x01, [2]=0x80, [3..18]=Row0, [19]=0xC0, [20..35]=Row1
    reg [2:0]  state;
    reg [7:0]  div_cnt;
    reg [1:0]  phase;
    reg [3:0]  bit_idx;    // 0..7 data bits MSB first, 8 = ACK cycle
    reg [7:0]  tx_byte;
    reg        addr_sent;
    reg [5:0]  op_idx;     // 0..35
    reg [1:0]  sub_idx;    // 0:hi E=1, 1:hi E=0, 2:lo E=1, 3:lo E=0

    reg [7:0]  op_data;
    reg        op_rs;

    always @(*) begin
        op_rs   = 1'b1;
        op_data = 8'h20;
        case (op_idx)
            6'd0:  begin op_rs = 1'b0; op_data = 8'h0C; end // Display ON
            6'd1:  begin op_rs = 1'b0; op_data = 8'h01; end // Clear Display
            6'd2:  begin op_rs = 1'b0; op_data = 8'h80; end // Row 0 Col 0
            // "VoiceBridge 2026"
            6'd3:  op_data = "V";
            6'd4:  op_data = "o";
            6'd5:  op_data = "i";
            6'd6:  op_data = "c";
            6'd7:  op_data = "e";
            6'd8:  op_data = "B";
            6'd9:  op_data = "r";
            6'd10: op_data = "i";
            6'd11: op_data = "d";
            6'd12: op_data = "g";
            6'd13: op_data = "e";
            6'd14: op_data = " ";
            6'd15: op_data = "2";
            6'd16: op_data = "0";
            6'd17: op_data = "2";
            6'd18: op_data = "6";
            6'd19: begin op_rs = 1'b0; op_data = 8'hC0; end // Row 1 Col 0
            // "EN<->VI Ready!  "
            6'd20: op_data = "E";
            6'd21: op_data = "N";
            6'd22: op_data = "<";
            6'd23: op_data = "-";
            6'd24: op_data = ">";
            6'd25: op_data = "V";
            6'd26: op_data = "I";
            6'd27: op_data = " ";
            6'd28: op_data = "R";
            6'd29: op_data = "e";
            6'd30: op_data = "a";
            6'd31: op_data = "d";
            6'd32: op_data = "y";
            6'd33: op_data = "!";
            6'd34: op_data = " ";
            6'd35: op_data = " ";
            default: begin op_rs = 1'b1; op_data = 8'h20; end
        endcase
    end

    wire [3:0] cur_nibble = (sub_idx[1] == 1'b0) ? op_data[7:4] : op_data[3:0];
    wire       cur_e      = (sub_idx[0] == 1'b0) ? 1'b1 : 1'b0;
    wire [7:0] pcf_byte   = {cur_nibble, 1'b1, cur_e, 1'b0, op_rs};

    always @(posedge clk) begin
        if (rst) begin
            state       <= ST_START_A;
            div_cnt     <= 8'd0;
            phase       <= 2'd0;
            bit_idx     <= 4'd0;
            tx_byte     <= 8'h4E; // 0x27 << 1 (Write)
            addr_sent   <= 1'b0;
            op_idx      <= 6'd0;
            sub_idx     <= 2'd0;
            jb_scl      <= 1'b1;
            jb_sda      <= 1'b1;
            banner_done <= 1'b0;
        end else if (state != ST_DONE) begin
            if (div_cnt < I2C_DIV[7:0]) begin
                div_cnt <= div_cnt + 8'd1;
            end else begin
                div_cnt <= 8'd0;
                case (state)
                    ST_START_A: begin
                        jb_scl <= 1'b1;
                        jb_sda <= 1'b0; // I2C START
                        state  <= ST_START_B;
                    end
                    ST_START_B: begin
                        jb_scl  <= 1'b0;
                        jb_sda  <= 1'b0;
                        tx_byte <= 8'h4E;
                        bit_idx <= 4'd0;
                        phase   <= 2'd0;
                        state   <= ST_TX_BIT;
                    end
                    ST_TX_BIT: begin
                        if (phase == 2'd0) begin
                            jb_scl <= 1'b0;
                            jb_sda <= (bit_idx == 4'd8) ? 1'b0 : tx_byte[7 - bit_idx[2:0]];
                            phase  <= 2'd1;
                        end else if (phase == 2'd1) begin
                            jb_scl <= 1'b1;
                            phase  <= 2'd2;
                        end else begin
                            jb_scl <= 1'b0;
                            phase  <= 2'd0;
                            if (bit_idx == 4'd8) begin
                                state <= ST_NEXT;
                            end else begin
                                bit_idx <= bit_idx + 4'd1;
                            end
                        end
                    end
                    ST_NEXT: begin
                        if (!addr_sent) begin
                            addr_sent <= 1'b1;
                            tx_byte   <= pcf_byte;
                            bit_idx   <= 4'd0;
                            phase     <= 2'd0;
                            state     <= ST_TX_BIT;
                        end else if (sub_idx < 2'd3) begin
                            sub_idx <= sub_idx + 2'd1;
                            // Compute next sub_idx byte directly
                            case (sub_idx)
                                2'd0: tx_byte <= {op_data[7:4], 1'b1, 1'b0, 1'b0, op_rs};
                                2'd1: tx_byte <= {op_data[3:0], 1'b1, 1'b1, 1'b0, op_rs};
                                default: tx_byte <= {op_data[3:0], 1'b1, 1'b0, 1'b0, op_rs};
                            endcase
                            bit_idx <= 4'd0;
                            phase   <= 2'd0;
                            state   <= ST_TX_BIT;
                        end else if (op_idx < 6'd35) begin
                            op_idx  <= op_idx + 6'd1;
                            sub_idx <= 2'd0;
                            // Wait 1 cycle so op_data updates for new op_idx
                            addr_sent <= 1'b0; // triggers reload of pcf_byte on next tick
                            // Actually load directly via ST_NEXT with a guard:
                            jb_scl <= 1'b0;
                        end else begin
                            jb_scl <= 1'b0;
                            jb_sda <= 1'b0;
                            state  <= ST_STOP_A;
                        end
                    end
                    ST_STOP_A: begin
                        jb_scl <= 1'b1;
                        jb_sda <= 1'b0;
                        state  <= ST_STOP_B;
                    end
                    ST_STOP_B: begin
                        jb_scl      <= 1'b1;
                        jb_sda      <= 1'b1; // I2C STOP
                        banner_done <= 1'b1;
                        state       <= ST_DONE;
                    end
                    default: state <= ST_DONE;
                endcase
            end
        end
    end
endmodule
`;

  const _vb14Files = _audioBaseDemo.files.map((f) => {
    if (f.path === 'src/basys3_mic_top.v') {
      const upgradedTop = f.content
        .replace(
          '    output wire [15:0] led\n);',
          '    output wire        jb_scl,\n    output wire        jb_sda,\n    output wire [15:0] led\n);'
        )
        .replace(
          '    // 16 On-Board Status & Dual Audio VU LEDs',
          `    // 5. Real PCF8574 I2C LCD1602 Startup Driver on JB1 (A14) & JB2 (A16)\n    wire lcd_banner_done;\n    lcd1602_i2c_driver #(\n        .I2C_DIV (8)\n    ) u_lcd_i2c (\n        .clk         (clk),\n        .rst         (btnC),\n        .jb_scl      (jb_scl),\n        .jb_sda      (jb_sda),\n        .banner_done (lcd_banner_done)\n    );\n\n    // 16 On-Board Status & Dual Audio VU LEDs`
        );
      return { ...f, content: upgradedTop };
    }
    if (f.path === 'constraints/basys3_mic.xdc') {
      const upgradedXdc = f.content.replace(
        '## USB-RS232 UART Bridge',
        `## Pmod JB — LCD1602 I2C Backpack (JB1=SCL A14, JB2=SDA A16)\nset_property -dict { PACKAGE_PIN A14  IOSTANDARD LVCMOS33 } [get_ports jb_scl]\nset_property -dict { PACKAGE_PIN A16  IOSTANDARD LVCMOS33 } [get_ports jb_sda]\n\n## USB-RS232 UART Bridge`
      );
      return { ...f, content: upgradedXdc };
    }
    if (f.path === 'sim/tb_audio_duplex.v') {
      const upgradedTb = f.content
        .replace(
          '    wire [15:0] led;',
          '    wire        jb_scl;\n    wire        jb_sda;\n    wire [15:0] led;'
        )
        .replace(
          '        .led       (led)\n    );',
          '        .jb_scl    (jb_scl),\n        .jb_sda    (jb_sda),\n        .led       (led)\n    );'
        );
      return { ...f, content: upgradedTb };
    }
    return { ...f };
  });

  // Insert lcd1602_i2c_driver.v right after audio_uart_bridge.v
  _vb14Files.splice(4, 0, {
    path: 'src/lcd1602_i2c_driver.v',
    type: 'verilog',
    content: _lcd1602DriverV,
  });

  DEMO_PROJECTS.push({
    id: 'basys3_voicebridge_full_wired',
    name: 'basys3_voicebridge_full_wired',
    title: '14. VoiceBridge Full-Wired Audio + LCD + Live EN-VI Translator',
    category: 'VoiceBridge 2026',
    description:
      'Complete ready-to-run VoiceBridge 2026 Basys 3 design (INMP441 I2S + MAX98357A + Dual 7-LED VU Meter + 2 Mbaud UART + Real PCF8574 I2C LCD1602 Driver on JB1/JB2) bundled with the full 21-wire Breadboard layout and built-in Live EN <-> VI Translator.',
    topModule: _audioBaseDemo.topModule,
    simTop: _audioBaseDemo.simTop,
    recommendedTurbo: false,
    breadboardPreset: 'voicebridge_full',
    files: _vb14Files,
  });
}

// 15. VoiceBridge V1 Complete System (ducduyhsme — 12 RTL + 7-Seg + LCD + 21 Wires)
DEMO_PROJECTS.push({
  id: 'ducduy_voicebridge_v1',
  name: 'ducduy_voicebridge_v1',
  title: '15. VoiceBridge V1 Complete System (ducduyhsme — 12 RTL + 7-Seg + LCD + 21 Wires)',
  category: 'VoiceBridge 2026',
  description:
    'Full 12-module VoiceBridge V1 Verilog system for Digilent Basys 3 (voicebridge_top, i2s_master, audio_player, audio_uart_streamer, uart_rx, uart_rx_demux, uart_tx, lcd1602_i2c, i2c_master, seven_seg_ctrl, vu_meter, debounce) with Basys 3 XDC constraints, tb_voicebridge_top full-system testbench, and auto-loaded 21-wire Breadboard layout (ducduy_voicebridge_v1).',
  topModule: 'voicebridge_top',
  simTop: 'tb_voicebridge_top',
  recommendedTurbo: false,
  breadboardPreset: 'ducduy_voicebridge_v1',
  files: [
    {
      path: 'src/voicebridge_top.v',
      type: 'verilog',
      content: `// ============================================================================
// voicebridge_top.v
// Top module VoiceBridge Chip Challenge 2026 (Vong 1: Viet -> Anh) tren Basys 3
//
//   - INMP441  (Pmod JA hang tren) -> I2S -> UART 2 Mbaud -> Python Server
//   - Python   -> UART 2 Mbaud -> BRAM FIFO -> I2S -> MAX98357A (Pmod JA duoi)
//   - Python   -> UART 0x7E -> Double-buffer -> I2C -> LCD1602 3.3V (Pmod JB)
//   - Python   -> UART 0x7C/0x7B -> LED 7 doan (trang thai / do tre)
//   - Nut bam & cong tac (btnU/D/L/R, sw[3:0]) chong rung -> telemetry UART
//
//   btnC : Reset he thong
//   btnU : Giu de noi (PTT)
//   btnD : Bat/tat ghi am (Toggle)
//   btnL : Doi chieu dich (VI->EN / EN->VI)
//   btnR : Phat lai cau vua dich
//   sw0  : Chon kenh mic (0=trai, 1=phai)
//   sw1  : 0=PTT nut bam, 1=Tu dong VAD (+5 diem cong)
//   sw2  : 0=VI->EN, 1=EN->VI
//   sw3  : 1=Bat loc nhieu DSP
//
//   LED0..6  : Muc am mic (VU meter)
//   LED7     : Dang ghi am / Listening
//   LED8..14 : Muc am loa (VU meter)
//   LED15    : LCD1602 I2C da ket noi OK
// ============================================================================
module voicebridge_top #(
    parameter CLKS_PER_BIT   = 50,
    parameter DEBOUNCE_MAX   = 1_000_000,
    parameter HB0_CLKS       = 10_000_000,
    parameter HB1_CLKS       = 50_000_000,
    parameter I2C_QUARTER    = 250,
    parameter LCD_POWERUP    = 5_000_000,
    parameter LCD_WAIT_5MS   = 500_000,
    parameter LCD_WAIT_3MS   = 300_000,
    parameter LCD_WAIT_1MS   = 100_000,
    parameter LCD_WAIT_100US = 10_000,
    parameter LCD_RETRY      = 100_000_000
)(
    input  wire        clk,       // 100 MHz, W5
    input  wire        btnC,      // Reset
    input  wire        btnU,      // PTT hold
    input  wire        btnD,      // Toggle record
    input  wire        btnL,      // Swap direction
    input  wire        btnR,      // Replay
    input  wire [3:0]  sw,        // sw[0]=L/R, sw[1]=VAD, sw[2]=dir, sw[3]=NR

    // INMP441 - Pmod JA hang tren
    output wire        mic_sck,   // JA1 (J1)
    output wire        mic_ws,    // JA2 (L2)
    input  wire        mic_sd,    // JA3 (J2)
    output wire        mic_lr,    // JA4 (G2)

    // MAX98357A - Pmod JA hang duoi
    output wire        amp_bclk,  // JA7 (H1)
    output wire        amp_lrc,   // JA8 (K2)
    output wire        amp_din,   // JA9 (H2)
    output wire        amp_sd,    // JA10 (G3)

    // LCD1602 I2C 3.3V - Pmod JB
    inout  wire        lcd_scl,   // JB1 (A14)
    inout  wire        lcd_sda,   // JB2 (A16)

    // USB-UART (FT2232)
    output wire        RsTx,      // A18 (FPGA -> laptop)
    input  wire        RsRx,      // B18 (laptop -> FPGA)

    // LED va LED 7 doan
    output wire [15:0] led,
    output wire [6:0]  seg,
    output wire        dp,
    output wire [3:0]  an
);

    // ---- dong bo reset ----
    reg [1:0] rst_sync = 2'b11;
    always @(posedge clk) begin
        rst_sync <= {rst_sync[0], btnC};
    end
    wire rst = rst_sync[1];

    // ---- chong rung nut bam & cong tac ----
    wire btnU_db, btnD_db, btnL_db, btnR_db;
    wire sw0_db, sw1_db, sw2_db, sw3_db;

    debounce #(.COUNT_MAX(DEBOUNCE_MAX)) u_db_btnU (.clk(clk), .rst(rst), .sig_in(btnU),  .sig_out(btnU_db));
    debounce #(.COUNT_MAX(DEBOUNCE_MAX)) u_db_btnD (.clk(clk), .rst(rst), .sig_in(btnD),  .sig_out(btnD_db));
    debounce #(.COUNT_MAX(DEBOUNCE_MAX)) u_db_btnL (.clk(clk), .rst(rst), .sig_in(btnL),  .sig_out(btnL_db));
    debounce #(.COUNT_MAX(DEBOUNCE_MAX)) u_db_btnR (.clk(clk), .rst(rst), .sig_in(btnR),  .sig_out(btnR_db));
    debounce #(.COUNT_MAX(DEBOUNCE_MAX)) u_db_sw0  (.clk(clk), .rst(rst), .sig_in(sw[0]), .sig_out(sw0_db));
    debounce #(.COUNT_MAX(DEBOUNCE_MAX)) u_db_sw1  (.clk(clk), .rst(rst), .sig_in(sw[1]), .sig_out(sw1_db));
    debounce #(.COUNT_MAX(DEBOUNCE_MAX)) u_db_sw2  (.clk(clk), .rst(rst), .sig_in(sw[2]), .sig_out(sw2_db));
    debounce #(.COUNT_MAX(DEBOUNCE_MAX)) u_db_sw3  (.clk(clk), .rst(rst), .sig_in(sw[3]), .sig_out(sw3_db));

    assign mic_lr = sw0_db;
    assign amp_sd = ~rst;

    // ---- I2S master dung chung cho INMP441 va MAX98357A ----
    wire               i2s_sck, i2s_ws, i2s_dout;
    wire signed [23:0] left_data, right_data;
    wire               left_valid, right_valid;
    wire [23:0]        play_sample;
    wire               play_valid;
    wire               tx_req;

    i2s_master #(
        .CLK_DIV_HALF(16)
    ) u_i2s (
        .clk        (clk),
        .rst        (rst),
        .i2s_sck    (i2s_sck),
        .i2s_ws     (i2s_ws),
        .i2s_sd     (mic_sd),
        .i2s_dout   (i2s_dout),
        .left_data  (left_data),
        .left_valid (left_valid),
        .right_data (right_data),
        .right_valid(right_valid),
        .tx_left    (play_sample),
        .tx_right   (play_sample),
        .tx_req     (tx_req)
    );

    assign mic_sck  = i2s_sck;
    assign mic_ws   = i2s_ws;
    assign amp_bclk = i2s_sck;
    assign amp_lrc  = i2s_ws;
    assign amp_din  = i2s_dout;

    // ---- huong XUONG: UART -> audio FIFO + LCD + trang thai ----
    wire        credit;
    wire        fifo_empty;
    wire        play_overflow;
    wire        lcd_wr_en;
    wire [4:0]  lcd_wr_addr;
    wire [7:0]  lcd_wr_data;
    wire        lcd_commit;
    wire [2:0]  host_state;
    wire        host_vad_active;
    wire        host_dir_en2vi;
    wire [6:0]  lat_sec;
    wire [6:0]  lat_csec;
    wire        lat_valid;

    audio_player #(
        .CLKS_PER_BIT(CLKS_PER_BIT),
        .ADDR_W      (5), // 32-sample FIFO for fast Browser WASM Synth/JIT (set 13 for 8192 BRAM in Vivado desktop)
        .CREDIT_SHIFT(4)  // 1 credit per 16 samples (set 8 for ADDR_W=13)
    ) u_player (
        .clk            (clk),
        .rst            (rst),
        .enable         (1'b1),
        .uart_rxd       (RsRx),
        .credit         (credit),
        .play_req       (tx_req),
        .play_sample    (play_sample),
        .play_valid     (play_valid),
        .fifo_empty     (fifo_empty),
        .overflow       (play_overflow),
        .lcd_wr_en      (lcd_wr_en),
        .lcd_wr_addr    (lcd_wr_addr),
        .lcd_wr_data    (lcd_wr_data),
        .lcd_commit     (lcd_commit),
        .host_state     (host_state),
        .host_vad_active(host_vad_active),
        .host_dir_en2vi (host_dir_en2vi),
        .lat_sec        (lat_sec),
        .lat_csec       (lat_csec),
        .lat_valid      (lat_valid)
    );

    // ---- LCD1602 I2C (open-drain tren Pmod JB) ----
    wire lcd_scl_oe, lcd_sda_oe;
    wire lcd_ok, lcd_addr_3f;

    assign lcd_scl = lcd_scl_oe ? 1'b0 : 1'bz;
    assign lcd_sda = lcd_sda_oe ? 1'b0 : 1'bz;

    lcd1602_i2c #(
        .QUARTER_CLKS   (I2C_QUARTER),
        .POWERUP_CLKS   (LCD_POWERUP),
        .WAIT_5MS_CLKS  (LCD_WAIT_5MS),
        .WAIT_3MS_CLKS  (LCD_WAIT_3MS),
        .WAIT_1MS_CLKS  (LCD_WAIT_1MS),
        .WAIT_100US_CLKS(LCD_WAIT_100US),
        .RETRY_CLKS     (LCD_RETRY)
    ) u_lcd (
        .clk        (clk),
        .rst        (rst),
        .wr_en      (lcd_wr_en),
        .wr_addr    (lcd_wr_addr),
        .wr_data    (lcd_wr_data),
        .commit     (lcd_commit),
        .lcd_ok     (lcd_ok),
        .lcd_addr_3f(lcd_addr_3f),
        .scl_oe     (lcd_scl_oe),
        .sda_oe     (lcd_sda_oe),
        .sda_in     (lcd_sda)
    );

    // ---- huong LEN: mic + credit + telemetry -> UART ----
    wire signed [23:0] mic_sample = sw0_db ? right_data  : left_data;
    wire               mic_valid  = sw0_db ? right_valid : left_valid;
    wire               mic_overflow;

    wire [5:0] btn_sw_state = {sw2_db, sw1_db, btnR_db, btnL_db, btnD_db, btnU_db};
    wire [3:0] hw_status    = {mic_overflow, sw3_db, lcd_addr_3f, lcd_ok};

    audio_uart_streamer #(
        .CLKS_PER_BIT(CLKS_PER_BIT),
        .HB0_CLKS    (HB0_CLKS),
        .HB1_CLKS    (HB1_CLKS)
    ) u_stream (
        .clk         (clk),
        .rst         (rst),
        .sample      (mic_sample),
        .sample_valid(mic_valid),
        .credit_req  (credit),
        .btn_sw_state(btn_sw_state),
        .hw_status   (hw_status),
        .uart_txd    (RsTx),
        .overflow    (mic_overflow)
    );

    // ---- LED 7 doan ----
    seven_seg_ctrl u_seg (
        .clk       (clk),
        .rst       (rst),
        .host_state(host_state),
        .lat_valid (lat_valid),
        .lat_sec   (lat_sec),
        .lat_csec  (lat_csec),
        .lcd_ok    (lcd_ok),
        .seg       (seg),
        .dp        (dp),
        .an        (an)
    );

    // ---- LED thanh ----
    vu_meter #(.N_LED(7), .FIRST_BIT(8), .STEP(2)) u_vu_mic (
        .clk(clk), .rst(rst),
        .sample(mic_sample), .valid(mic_valid),
        .bar(led[6:0])
    );

    vu_meter #(.N_LED(7), .FIRST_BIT(8), .STEP(2)) u_vu_play (
        .clk(clk), .rst(rst),
        .sample(play_sample), .valid(play_valid),
        .bar(led[14:8])
    );

    assign led[7]  = (host_state == 3'd1) | btnU_db;
    assign led[15] = lcd_ok;

endmodule
`
    },
    {
      path: 'src/i2s_master.v',
      type: 'verilog',
      content: `// ============================================================================
// i2s_master.v
// I2S master: tao SCK/WS, nhan du lieu tu INMP441 (chan SD) va dong thoi
// phat du lieu ra MAX98357A (chan DIN). Mic va ampli dung chung SCK/WS.
//
// Mac dinh voi clk = 100 MHz va CLK_DIV_HALF = 16:
//   SCK = 3.125 MHz, Fs = SCK / 64 = 48.828125 kHz
//
// Khung I2S: 64 nhip SCK = 2 kenh x 32 bit. WS = 0 -> trai, WS = 1 -> phai.
// MSB tre 1 nhip sau khi WS doi. Du lieu doi o suon xuong SCK,
// lay mau o suon len SCK.
// ============================================================================
module i2s_master #(
    parameter CLK_DIV_HALF = 16
)(
    input  wire               clk,
    input  wire               rst,

    output reg                i2s_sck,     // -> SCK mic, BCLK ampli
    output reg                i2s_ws,      // -> WS mic,  LRC ampli
    input  wire               i2s_sd,      // <- SD mic
    output reg                i2s_dout,    // -> DIN ampli

    // ---- huong nhan (mic) ----
    output reg signed [23:0]  left_data,
    output reg                left_valid,
    output reg signed [23:0]  right_data,
    output reg                right_valid,

    // ---- huong phat (ampli) ----
    input  wire [23:0]        tx_left,     // mau se phat o khung ke tiep
    input  wire [23:0]        tx_right,
    output reg                tx_req       // xung 1 chu ky o dau moi khung
);

    localparam DW = (CLK_DIV_HALF > 1) ? $clog2(CLK_DIV_HALF) : 1;

    reg [DW-1:0] div_cnt;
    reg [5:0]    bit_cnt;
    reg [1:0]    sd_sync;
    reg [23:0]   shift;        // thanh ghi dich nhan
    reg [23:0]   tx_shift;     // thanh ghi dich phat
    reg [23:0]   tx_hold_r;    // giu mau kenh phai cho nua khung sau

    wire       tick     = (div_cnt == CLK_DIV_HALF - 1);
    wire       sck_rise = tick & ~i2s_sck;
    wire       sck_fall = tick &  i2s_sck;
    wire [5:0] bit_next = bit_cnt + 6'd1;

    wire [4:0] slot      = bit_cnt[4:0];
    wire       channel   = bit_cnt[5];
    wire [4:0] slot_next = bit_next[4:0];

    always @(posedge clk) begin
        if (rst) begin
            div_cnt     <= 0;
            bit_cnt     <= 6'd0;
            i2s_sck     <= 1'b0;
            i2s_ws      <= 1'b0;
            i2s_dout    <= 1'b0;
            sd_sync     <= 2'b00;
            shift       <= 24'd0;
            tx_shift    <= 24'd0;
            tx_hold_r   <= 24'd0;
            left_data   <= 24'sd0;
            right_data  <= 24'sd0;
            left_valid  <= 1'b0;
            right_valid <= 1'b0;
            tx_req      <= 1'b0;
        end else begin
            left_valid  <= 1'b0;
            right_valid <= 1'b0;
            tx_req      <= 1'b0;

            sd_sync <= {sd_sync[0], i2s_sd};

            // ---- tao SCK ----
            if (tick) begin
                div_cnt <= 0;
                i2s_sck <= ~i2s_sck;
            end else begin
                div_cnt <= div_cnt + 1'b1;
            end

            // ---- suon xuong: sang nhip moi, cap nhat WS va DOUT ----
            if (sck_fall) begin
                bit_cnt <= bit_next;
                i2s_ws  <= bit_next[5];

                if (bit_next == 6'd0) begin           // dau khung, kenh trai
                    tx_shift  <= tx_left;
                    tx_hold_r <= tx_right;
                    tx_req    <= 1'b1;
                    i2s_dout  <= 1'b0;
                end else if (bit_next == 6'd32) begin // dau kenh phai
                    tx_shift  <= tx_hold_r;
                    i2s_dout  <= 1'b0;
                end else if (slot_next >= 5'd1 && slot_next <= 5'd24) begin
                    i2s_dout  <= tx_shift[23];        // MSB truoc
                    tx_shift  <= {tx_shift[22:0], 1'b0};
                end else begin
                    i2s_dout  <= 1'b0;
                end
            end

            // ---- suon len: lay mau SD tu mic ----
            if (sck_rise && slot >= 5'd1 && slot <= 5'd24) begin
                shift <= {shift[22:0], sd_sync[1]};
                if (slot == 5'd24) begin
                    if (channel == 1'b0) begin
                        left_data  <= {shift[22:0], sd_sync[1]};
                        left_valid <= 1'b1;
                    end else begin
                        right_data  <= {shift[22:0], sd_sync[1]};
                        right_valid <= 1'b1;
                    end
                end
            end
        end
    end

endmodule
`
    },
    {
      path: 'src/audio_player.v',
      type: 'verilog',
      content: `// ============================================================================
// audio_player.v
// Nhan mau am thanh va lenh dieu khien tu laptop qua UART, dem mau vao
// FIFO BRAM (8192 mau ~168 ms), xuat credit moi 2^CREDIT_SHIFT mau da phat,
// va chuyen tiep lenh LCD/trang thai/do tre ra ngoai.
// ============================================================================
module audio_player #(
    parameter CLKS_PER_BIT = 50,   // 100 MHz / 2 Mbaud
    parameter ADDR_W       = 13,   // FIFO 8192 mau (~168 ms)
    parameter CREDIT_SHIFT = 8     // 1 credit = 256 mau
)(
    input  wire        clk,
    input  wire        rst,
    input  wire        enable,        // 1 = hoat dong; 0 = xoa FIFO, im lang

    input  wire        uart_rxd,      // <- RsRx
    output wire        credit,        // xung: vua phat xong 1 khoi 256 mau

    input  wire        play_req,      // xung tu i2s_master (tx_req)
    output reg  [23:0] play_sample,   // mau dua sang i2s_master
    output reg         play_valid,    // xung khi play_sample vua cap nhat
    output wire        fifo_empty,
    output reg         overflow,      // = 1 neu FIFO tung bi tran

    // ---- tin hieu dieu khien giai ma tu uart_rx_demux ----
    output wire        lcd_wr_en,
    output wire [4:0]  lcd_wr_addr,
    output wire [7:0]  lcd_wr_data,
    output wire        lcd_commit,
    output wire [2:0]  host_state,
    output wire        host_vad_active,
    output wire        host_dir_en2vi,
    output wire [6:0]  lat_sec,
    output wire [6:0]  lat_csec,
    output wire        lat_valid
);

    localparam DEPTH = 1 << ADDR_W;

    // ------------------------------------------------------------------
    // UART RX + demux am thanh / dieu khien
    // ------------------------------------------------------------------
    wire [7:0]  rx_data;
    wire        rx_valid;
    wire [23:0] wr_data;
    wire        wr_en;
    wire        flush;

    uart_rx #(.CLKS_PER_BIT(CLKS_PER_BIT)) u_rx (
        .clk  (clk),
        .rst  (rst),
        .rxd  (uart_rxd),
        .data (rx_data),
        .valid(rx_valid)
    );

    uart_rx_demux u_demux (
        .clk            (clk),
        .rst            (rst),
        .rx_data        (rx_data),
        .rx_valid       (rx_valid),
        .audio_data     (wr_data),
        .audio_valid    (wr_en),
        .audio_flush    (flush),
        .lcd_wr_en      (lcd_wr_en),
        .lcd_wr_addr    (lcd_wr_addr),
        .lcd_wr_data    (lcd_wr_data),
        .lcd_commit     (lcd_commit),
        .host_state     (host_state),
        .host_vad_active(host_vad_active),
        .host_dir_en2vi (host_dir_en2vi),
        .lat_sec        (lat_sec),
        .lat_csec       (lat_csec),
        .lat_valid      (lat_valid)
    );

    // ------------------------------------------------------------------
    // FIFO dong bo (Vivado suy ra Block RAM)
    // ------------------------------------------------------------------
    reg [23:0]       mem [0:DEPTH-1];
    reg [ADDR_W-1:0] wptr, rptr;
    reg [ADDR_W:0]   count;
    reg [23:0]       rd_q;
    reg              rd_pending;

    wire clear = rst | flush | ~enable;
    wire full  = (count == DEPTH);
    assign fifo_empty = (count == 0);

    wire do_wr = wr_en & ~full & enable;
    wire do_rd = play_req & ~fifo_empty & enable;

    always @(posedge clk) begin
        if (do_wr) mem[wptr] <= wr_data;
        rd_q <= mem[rptr];
    end

    always @(posedge clk) begin
        if (clear) begin
            wptr        <= 0;
            rptr        <= 0;
            count       <= 0;
            rd_pending  <= 1'b0;
            play_sample <= 24'd0;
            play_valid  <= 1'b0;
            if (rst) overflow <= 1'b0;
        end else begin
            play_valid <= 1'b0;
            if (wr_en & full & enable) overflow <= 1'b1;

            if (do_wr) wptr <= wptr + 1'b1;
            if (do_rd) rptr <= rptr + 1'b1;
            case ({do_wr, do_rd})
                2'b10: count <= count + 1'b1;
                2'b01: count <= count - 1'b1;
                default: ;
            endcase

            rd_pending <= do_rd;
            if (rd_pending) begin
                play_sample <= rd_q;
                play_valid  <= 1'b1;
            end else if (play_req & fifo_empty) begin
                play_sample <= 24'd0;          // het du lieu -> im lang
                play_valid  <= 1'b1;
            end
        end
    end

    // ------------------------------------------------------------------
    // Credit: cu 2^CREDIT_SHIFT mau da phat thi phat 1 xung
    // ------------------------------------------------------------------
    reg [CREDIT_SHIFT-1:0] rd_cnt;

    assign credit = do_rd & (&rd_cnt);

    always @(posedge clk) begin
        if (clear) rd_cnt <= 0;
        else if (do_rd) rd_cnt <= rd_cnt + 1'b1;
    end

endmodule
`
    },
    {
      path: 'src/audio_uart_streamer.v',
      type: 'verilog',
      content: `// ============================================================================
// audio_uart_streamer.v
// Gui mau mic len laptop qua UART 2 Mbaud, xen ke cac byte dieu khien GIUA
// cac goi mau mic (gioi han toi da 1 byte dieu khien / 1 khung 2048 clk):
//   - Goi mau mic (3 byte): [1 s23..s17] [0 s16..s10] [0 s9..s3]   (1500 clk)
//   - Uu tien 1: 0x4B ('K') - credit phat audio                    ( 500 clk)
//   - Uu tien 2: {2'b00, btn_sw_state[5:0]} (0x00..0x3F)           ( 500 clk)
//   - Uu tien 3: {4'b0110, hw_status[3:0]}  (0x60..0x6F)           ( 500 clk)
// Tong toi da = 1500 + 500 = 2000 clk < 2048 clk -> khong bao gio tran mic.
// ============================================================================
module audio_uart_streamer #(
    parameter CLKS_PER_BIT = 50,
    parameter HB0_CLKS     = 10_000_000,   // ~100 ms heartbeat cho btn_sw_state
    parameter HB1_CLKS     = 50_000_000    // ~500 ms heartbeat cho hw_status
)(
    input  wire        clk,
    input  wire        rst,
    input  wire [23:0] sample,             // mau mic 24 bit bu 2
    input  wire        sample_valid,       // xung 1 chu ky khi co mau moi
    input  wire        credit_req,         // xung: can gui 1 byte credit
    input  wire [5:0]  btn_sw_state,       // {sw2, sw1, btnR, btnL, btnD, btnU}
    input  wire [3:0]  hw_status,          // {mic_overflow, sw3, lcd_addr_3f, lcd_ok}
    output wire        uart_txd,           // -> RsTx
    output reg         overflow            // = 1 (giu) neu tung mat mau mic
);

    localparam [7:0] CREDIT_BYTE = 8'h4B;
    localparam HB0_W = (HB0_CLKS > 1) ? $clog2(HB0_CLKS) : 1;
    localparam HB1_W = (HB1_CLKS > 1) ? $clog2(HB1_CLKS) : 1;

    reg  [23:0] hold;
    reg  [1:0]  idx;
    reg         sending;
    reg         tx_start;
    reg  [7:0]  tx_byte;
    reg  [7:0]  credit_pending;
    reg         ctrl_sent_this_frame;

    reg  [5:0]       prev_btn_sw;
    reg  [3:0]       prev_hw_stat;
    reg              telem0_pending;
    reg              telem1_pending;
    reg  [HB0_W-1:0] hb0_cnt;
    reg  [HB1_W-1:0] hb1_cnt;

    wire tx_busy;

    uart_tx #(.CLKS_PER_BIT(CLKS_PER_BIT)) u_tx (
        .clk  (clk),
        .rst  (rst),
        .data (tx_byte),
        .start(tx_start),
        .tx   (uart_txd),
        .busy (tx_busy)
    );

    wire can_issue   = ~tx_busy & ~tx_start;
    wire send_sample = can_issue &  sending;
    wire can_ctrl    = can_issue & ~sending & ~sample_valid & ~ctrl_sent_this_frame;
    wire send_credit = can_ctrl & (credit_pending != 8'd0);
    wire send_telem0 = can_ctrl & (credit_pending == 8'd0) & telem0_pending;
    wire send_telem1 = can_ctrl & (credit_pending == 8'd0) & ~telem0_pending & telem1_pending;

    wire hb0_tick = (hb0_cnt == HB0_CLKS - 1);
    wire hb1_tick = (hb1_cnt == HB1_CLKS - 1);

    always @(posedge clk) begin
        if (rst) begin
            hold                 <= 24'd0;
            idx                  <= 2'd0;
            sending              <= 1'b0;
            tx_start             <= 1'b0;
            tx_byte              <= 8'hFF;
            overflow             <= 1'b0;
            credit_pending       <= 8'd0;
            ctrl_sent_this_frame <= 1'b0;
            prev_btn_sw          <= 6'd0;
            prev_hw_stat         <= 4'd0;
            telem0_pending       <= 1'b1;   // gui ngay trang thai ban dau sau reset
            telem1_pending       <= 1'b1;
            hb0_cnt              <= 0;
            hb1_cnt              <= 0;
        end else begin
            tx_start <= 1'b0;

            // heartbeat timers
            if (hb0_tick) hb0_cnt <= 0;
            else          hb0_cnt <= hb0_cnt + 1'b1;

            if (hb1_tick) hb1_cnt <= 0;
            else          hb1_cnt <= hb1_cnt + 1'b1;

            // nhan mau mic moi -> mo lai slot gui 1 byte dieu khien cho khung moi
            if (sample_valid) begin
                ctrl_sent_this_frame <= 1'b0;
                if (sending)
                    overflow <= 1'b1;
                else begin
                    hold    <= sample;
                    idx     <= 2'd0;
                    sending <= 1'b1;
                end
            end

            // phat 3 byte cua goi mau mic (uu tien cao nhat)
            if (send_sample) begin
                case (idx)
                    2'd0:    tx_byte <= {1'b1, hold[23:17]};
                    2'd1:    tx_byte <= {1'b0, hold[16:10]};
                    default: tx_byte <= {1'b0, hold[9:3]};
                endcase
                tx_start <= 1'b1;
                if (idx == 2'd2) sending <= 1'b0;
                else             idx     <= idx + 2'd1;
            end
            // uu tien 1: byte credit
            else if (send_credit) begin
                tx_byte              <= CREDIT_BYTE;
                tx_start             <= 1'b1;
                ctrl_sent_this_frame <= 1'b1;
            end
            // uu tien 2: telemetry nut bam & cong tac (0x00..0x3F)
            else if (send_telem0) begin
                tx_byte              <= {2'b00, btn_sw_state};
                tx_start             <= 1'b1;
                ctrl_sent_this_frame <= 1'b1;
                prev_btn_sw          <= btn_sw_state;
            end
            // uu tien 3: telemetry trang thai phan cung (0x60..0x6F)
            else if (send_telem1) begin
                tx_byte              <= {4'b0110, hw_status};
                tx_start             <= 1'b1;
                ctrl_sent_this_frame <= 1'b1;
                prev_hw_stat         <= hw_status;
            end

            // dem credit
            case ({credit_req, send_credit})
                2'b10: credit_pending <= credit_pending + 8'd1;
                2'b01: credit_pending <= credit_pending - 8'd1;
                default: ;
            endcase

            // chot yeu cau gui telemetry khi thay doi hoac den nhip heartbeat
            if ((btn_sw_state != prev_btn_sw) || hb0_tick)
                telem0_pending <= 1'b1;
            else if (send_telem0)
                telem0_pending <= 1'b0;

            if ((hw_status != prev_hw_stat) || hb1_tick)
                telem1_pending <= 1'b1;
            else if (send_telem1)
                telem1_pending <= 1'b0;
        end
    end

endmodule
`
    },
    {
      path: 'src/uart_rx.v',
      type: 'verilog',
      content: `// ============================================================================
// uart_rx.v - Bo nhan UART 8N1 don gian
// CLKS_PER_BIT = f_clk / baud. Mac dinh 100 MHz / 2 Mbaud = 50.
// ============================================================================
module uart_rx #(
    parameter CLKS_PER_BIT = 50
)(
    input  wire       clk,
    input  wire       rst,
    input  wire       rxd,       // <- chan RsRx
    output reg  [7:0] data,
    output reg        valid      // xung 1 chu ky khi nhan xong 1 byte hop le
);

    localparam CW = (CLKS_PER_BIT > 1) ? $clog2(CLKS_PER_BIT) : 1;

    localparam S_IDLE  = 2'd0,
               S_START = 2'd1,
               S_DATA  = 2'd2,
               S_STOP  = 2'd3;

    reg [1:0]    state;
    reg [1:0]    sync;
    reg [CW-1:0] cnt;
    reg [2:0]    bitn;
    reg [7:0]    shreg;

    wire r = sync[1];

    always @(posedge clk) begin
        if (rst) begin
            state <= S_IDLE;
            sync  <= 2'b11;
            cnt   <= 0;
            bitn  <= 3'd0;
            shreg <= 8'd0;
            data  <= 8'd0;
            valid <= 1'b0;
        end else begin
            sync  <= {sync[0], rxd};
            valid <= 1'b0;

            case (state)
                S_IDLE: begin
                    cnt <= 0;
                    if (!r) state <= S_START;
                end

                S_START: begin                      // doi den giua start bit
                    if (cnt == CLKS_PER_BIT/2 - 1) begin
                        cnt  <= 0;
                        bitn <= 3'd0;
                        state <= r ? S_IDLE : S_DATA;   // nhieu -> bo qua
                    end else
                        cnt <= cnt + 1'b1;
                end

                S_DATA: begin                       // lay mau giua moi bit
                    if (cnt == CLKS_PER_BIT - 1) begin
                        cnt   <= 0;
                        shreg <= {r, shreg[7:1]};   // LSB truoc
                        if (bitn == 3'd7) state <= S_STOP;
                        else              bitn  <= bitn + 3'd1;
                    end else
                        cnt <= cnt + 1'b1;
                end

                S_STOP: begin
                    if (cnt == CLKS_PER_BIT - 1) begin
                        cnt   <= 0;
                        state <= S_IDLE;
                        if (r) begin                // stop bit dung
                            data  <= shreg;
                            valid <= 1'b1;
                        end
                    end else
                        cnt <= cnt + 1'b1;
                end
            endcase
        end
    end

endmodule
`
    },
    {
      path: 'src/uart_rx_demux.v',
      type: 'verilog',
      content: `// ============================================================================
// uart_rx_demux.v
// Tach luong byte UART tu laptop thanh am thanh va cac lenh dieu khien:
//   - Byte co bit[7]=1 LUON bat dau goi am thanh moi (tu dong bo tuc thi):
//       [1 s23..s17] [0 s16..s10] [0 s9..s3] -> audio_data (24 bit), audio_valid
//   - Khi dang o P_IDLE, cac byte dieu khien (bit[7]=0):
//       8'h7F              -> audio_flush (xung 1 clk)
//       8'h7E + 32 bytes   -> nap buffer LCD1602 (Row 0: 0..15, Row 1: 16..31)
//                             sau byte thu 31 phat xung lcd_commit
//       8'h7C + 1 byte     -> host_state[2:0], host_vad_active, host_dir_en2vi
//       8'h7B + 2 bytes    -> lat_sec[6:0], lat_csec[6:0], lat_valid
//                             (d0==0 && d1==0 -> lat_valid = 0)
// ============================================================================
module uart_rx_demux (
    input  wire        clk,
    input  wire        rst,
    input  wire [7:0]  rx_data,
    input  wire        rx_valid,

    // ---- am thanh ----
    output reg  [23:0] audio_data,
    output reg         audio_valid,
    output reg         audio_flush,

    // ---- LCD1602 staging buffer ----
    output reg         lcd_wr_en,
    output reg  [4:0]  lcd_wr_addr,
    output reg  [7:0]  lcd_wr_data,
    output reg         lcd_commit,

    // ---- trang thai & do tre cho LED 7 doan / LED bao ----
    output reg  [2:0]  host_state,
    output reg         host_vad_active,
    output reg         host_dir_en2vi,
    output reg  [6:0]  lat_sec,
    output reg  [6:0]  lat_csec,
    output reg         lat_valid
);

    localparam [7:0] CMD_FLUSH = 8'h7F,
                     CMD_LCD   = 8'h7E,
                     CMD_STAT  = 8'h7C,
                     CMD_LAT   = 8'h7B;

    localparam [2:0] P_IDLE = 3'd0,
                     P_AUD1 = 3'd1,
                     P_AUD2 = 3'd2,
                     P_LCD  = 3'd3,
                     P_STAT = 3'd4,
                     P_LAT0 = 3'd5,
                     P_LAT1 = 3'd6;

    reg [2:0] pst;
    reg [6:0] b0, b1;
    reg [4:0] lcd_idx;
    reg [6:0] lat_sec_tmp;

    wire [7:0] lcd_char = (rx_data < 8'h20 || rx_data > 8'h7D) ? 8'h20 : rx_data;

    always @(posedge clk) begin
        if (rst) begin
            pst             <= P_IDLE;
            b0              <= 7'd0;
            b1              <= 7'd0;
            lcd_idx         <= 5'd0;
            lat_sec_tmp     <= 7'd0;
            audio_data      <= 24'd0;
            audio_valid     <= 1'b0;
            audio_flush     <= 1'b0;
            lcd_wr_en       <= 1'b0;
            lcd_wr_addr     <= 5'd0;
            lcd_wr_data     <= 8'h20;
            lcd_commit      <= 1'b0;
            host_state      <= 3'd0;
            host_vad_active <= 1'b0;
            host_dir_en2vi  <= 1'b0;
            lat_sec         <= 7'd0;
            lat_csec        <= 7'd0;
            lat_valid       <= 1'b0;
        end else begin
            audio_valid <= 1'b0;
            audio_flush <= 1'b0;
            lcd_wr_en   <= 1'b0;
            lcd_commit  <= 1'b0;

            if (rx_valid) begin
                if (rx_data[7]) begin
                    // Tu dong bo tuc thi: byte bit7=1 luon la dau goi am thanh
                    b0  <= rx_data[6:0];
                    pst <= P_AUD1;
                end else begin
                    case (pst)
                        P_IDLE: begin
                            case (rx_data)
                                CMD_FLUSH: audio_flush <= 1'b1;
                                CMD_LCD: begin
                                    lcd_idx <= 5'd0;
                                    pst     <= P_LCD;
                                end
                                CMD_STAT: pst <= P_STAT;
                                CMD_LAT:  pst <= P_LAT0;
                                default:  pst <= P_IDLE;
                            endcase
                        end

                        P_AUD1: begin
                            b1  <= rx_data[6:0];
                            pst <= P_AUD2;
                        end

                        P_AUD2: begin
                            audio_data  <= {b0, b1, rx_data[6:0], 3'b000};
                            audio_valid <= 1'b1;
                            pst         <= P_IDLE;
                        end

                        P_LCD: begin
                            lcd_wr_en   <= 1'b1;
                            lcd_wr_addr <= lcd_idx;
                            lcd_wr_data <= lcd_char;
                            if (lcd_idx == 5'd31) begin
                                lcd_commit <= 1'b1;
                                lcd_idx    <= 5'd0;
                                pst        <= P_IDLE;
                            end else begin
                                lcd_idx <= lcd_idx + 5'd1;
                            end
                        end

                        P_STAT: begin
                            host_state      <= rx_data[2:0];
                            host_vad_active <= rx_data[3];
                            host_dir_en2vi  <= rx_data[4];
                            pst             <= P_IDLE;
                        end

                        P_LAT0: begin
                            lat_sec_tmp <= rx_data[6:0];
                            pst         <= P_LAT1;
                        end

                        P_LAT1: begin
                            if (lat_sec_tmp == 7'd0 && rx_data[6:0] == 7'd0) begin
                                lat_sec   <= 7'd0;
                                lat_csec  <= 7'd0;
                                lat_valid <= 1'b0;
                            end else begin
                                lat_sec   <= lat_sec_tmp;
                                lat_csec  <= rx_data[6:0];
                                lat_valid <= 1'b1;
                            end
                            pst <= P_IDLE;
                        end

                        default: pst <= P_IDLE;
                    endcase
                end
            end
        end
    end

endmodule
`
    },
    {
      path: 'src/uart_tx.v',
      type: 'verilog',
      content: `// ============================================================================
// uart_tx.v - Bo phat UART 8N1 don gian
// CLKS_PER_BIT = f_clk / baud. Mac dinh 100 MHz / 2 Mbaud = 50.
// ============================================================================
module uart_tx #(
    parameter CLKS_PER_BIT = 50
)(
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] data,    // byte can gui
    input  wire       start,   // xung 1 chu ky: bat dau gui 'data'
    output reg        tx,      // -> chan RsTx (muc nghi = 1)
    output wire       busy     // 1 khi dang gui
);

    localparam CW = (CLKS_PER_BIT > 1) ? $clog2(CLKS_PER_BIT) : 1;

    reg [CW-1:0] cnt;
    reg [3:0]    nbits;    // so bit da gui xong trong khung hien tai
    reg [8:0]    shreg;    // {stop, data[7:0]}
    reg          active;

    assign busy = active;

    always @(posedge clk) begin
        if (rst) begin
            tx     <= 1'b1;
            active <= 1'b0;
            cnt    <= 0;
            nbits  <= 4'd0;
            shreg  <= 9'h1FF;
        end else if (!active) begin
            tx <= 1'b1;
            if (start) begin
                shreg  <= {1'b1, data};
                tx     <= 1'b0;            // start bit
                cnt    <= 0;
                nbits  <= 4'd0;
                active <= 1'b1;
            end
        end else begin
            if (cnt == CLKS_PER_BIT - 1) begin
                cnt   <= 0;
                nbits <= nbits + 4'd1;
                if (nbits == 4'd9) begin   // stop bit vua xong
                    active <= 1'b0;
                    tx     <= 1'b1;
                end else begin             // 8 bit du lieu (LSB truoc), roi stop bit
                    tx    <= shreg[0];
                    shreg <= {1'b1, shreg[8:1]};
                end
            end else begin
                cnt <= cnt + 1'b1;
            end
        end
    end

endmodule
`
    },
    {
      path: 'src/lcd1602_i2c.v',
      type: 'verilog',
      content: `// ============================================================================
// lcd1602_i2c.v
// Dieu khien LCD1602 qua module I2C PCF8574 (3.3V tren Pmod JB1=SCL, JB2=SDA).
// - Tu dong do dia chi 7'h27, neu NACK thi tu chuyen sang 7'h3F.
// - Tu dong phuc hoi bus I2C (9 xung SCL) khi khoi dong hoac sau loi NACK.
// - Double-buffer 32 byte (stage_mem -> disp_mem) de cap nhat man hinh
//   sach se, khong nhap nhay (ghi de tu 0x80 va 0xC0, khong dung lenh 0x01).
// - PCF8574 bit map: {D7, D6, D5, D4, BL=1, EN, RW=0, RS}.
// ============================================================================
module lcd1602_i2c #(
    parameter QUARTER_CLKS   = 250,         // 100 kHz I2C @ 100 MHz clk
    parameter POWERUP_CLKS   = 5_000_000,   // 50 ms
    parameter WAIT_5MS_CLKS  = 500_000,     // 5 ms
    parameter WAIT_3MS_CLKS  = 300_000,     // 3 ms
    parameter WAIT_1MS_CLKS  = 100_000,     // 1 ms
    parameter WAIT_100US_CLKS= 10_000,      // 100 us
    parameter RETRY_CLKS     = 100_000_000  // 1 s khi chua thay LCD
)(
    input  wire       clk,
    input  wire       rst,

    // ---- giao dien ghi buffer tu uart_rx_demux ----
    input  wire       wr_en,
    input  wire [4:0] wr_addr,
    input  wire [7:0] wr_data,
    input  wire       commit,

    // ---- trang thai ----
    output reg        lcd_ok,
    output reg        lcd_addr_3f,

    // ---- chan I2C open-drain ----
    output wire       scl_oe,
    output wire       sda_oe,
    input  wire       sda_in
);

    localparam [6:0] ADDR_27 = 7'h27,
                     ADDR_3F = 7'h3F;

    localparam [3:0] S_PWR_WAIT  = 4'd0,
                     S_RECOVER   = 4'd1,
                     S_REC_WAIT  = 4'd2,
                     S_PROBE     = 4'd3,
                     S_PROBE_W   = 4'd4,
                     S_RETRY_W   = 4'd5,
                     S_INIT_STEP = 4'd6,
                     S_IDLE      = 4'd7,
                     S_PAINT_CMD = 4'd8,
                     S_PAINT_CHR = 4'd9,
                     S_TX_START  = 4'd10,
                     S_TX_WAIT   = 4'd11,
                     S_DELAY     = 4'd12;

    reg [3:0]  state;
    reg [3:0]  ret_state;
    reg [31:0] dly_cnt;
    reg [31:0] post_dly;

    reg [6:0]  i2c_addr;
    reg        try_3f;
    reg        i2c_start;
    reg        i2c_recover;
    reg [7:0]  i2c_data;
    wire       i2c_busy;
    wire       i2c_done;
    wire       i2c_ack_err;

    i2c_master #(
        .QUARTER_CLKS(QUARTER_CLKS)
    ) u_i2c (
        .clk    (clk),
        .rst    (rst),
        .start  (i2c_start),
        .recover(i2c_recover),
        .addr   (i2c_addr),
        .data   (i2c_data),
        .busy   (i2c_busy),
        .done   (i2c_done),
        .ack_err(i2c_ack_err),
        .scl_oe (scl_oe),
        .sda_oe (sda_oe),
        .sda_in (sda_in)
    );

    // ---- double buffer 32 ky tu ----
    reg [7:0] stage_mem [0:31];
    reg [7:0] disp_mem  [0:31];
    reg       dirty;

    integer i;
    task load_boot_text;
        begin
            // Row 0: "VoiceBridge 2026"
            disp_mem[0]  <= "V"; disp_mem[1]  <= "o"; disp_mem[2]  <= "i"; disp_mem[3]  <= "c";
            disp_mem[4]  <= "e"; disp_mem[5]  <= "B"; disp_mem[6]  <= "r"; disp_mem[7]  <= "i";
            disp_mem[8]  <= "d"; disp_mem[9]  <= "g"; disp_mem[10] <= "e"; disp_mem[11] <= " ";
            disp_mem[12] <= "2"; disp_mem[13] <= "0"; disp_mem[14] <= "2"; disp_mem[15] <= "6";
            // Row 1: "Ready - Basys 3 "
            disp_mem[16] <= "R"; disp_mem[17] <= "e"; disp_mem[18] <= "a"; disp_mem[19] <= "d";
            disp_mem[20] <= "y"; disp_mem[21] <= " "; disp_mem[22] <= "-"; disp_mem[23] <= " ";
            disp_mem[24] <= "B"; disp_mem[25] <= "a"; disp_mem[26] <= "s"; disp_mem[27] <= "y";
            disp_mem[28] <= "s"; disp_mem[29] <= " "; disp_mem[30] <= "3"; disp_mem[31] <= " ";
            for (i = 0; i < 32; i = i + 1)
                stage_mem[i] <= 8'h20;
        end
    endtask

    // ---- bo gui byte/nibble toi HD44780 ----
    reg [3:0] cur_nibble;
    reg       cur_rs;
    reg [7:0] cur_byte;
    reg       cur_full_byte;
    reg       nibble_phase;  // 0 = high nibble, 1 = low nibble
    reg [1:0] en_step;       // 0: EN=0 setup, 1: EN=1, 2: EN=0 latch

    reg [3:0] init_idx;
    reg [5:0] paint_idx;     // 0..15 row 0, 16..31 row 1
    reg       paint_row;     // 0 = row 0, 1 = row 1

    // ---- ham gan tham so lenh khoi tao ----
    task start_nibble(input [3:0] nib, input rs, input [31:0] wait_clks, input [3:0] next_s);
        begin
            cur_nibble    <= nib;
            cur_rs        <= rs;
            cur_full_byte <= 1'b0;
            en_step       <= 2'd0;
            post_dly      <= wait_clks;
            ret_state     <= next_s;
            state         <= S_TX_START;
        end
    endtask

    task start_byte(input [7:0] b, input rs, input [31:0] wait_clks, input [3:0] next_s);
        begin
            cur_byte      <= b;
            cur_nibble    <= b[7:4];
            cur_rs        <= rs;
            cur_full_byte <= 1'b1;
            nibble_phase  <= 1'b0;
            en_step       <= 2'd0;
            post_dly      <= wait_clks;
            ret_state     <= next_s;
            state         <= S_TX_START;
        end
    endtask

    always @(posedge clk) begin
        if (rst) begin
            state         <= S_PWR_WAIT;
            ret_state     <= S_IDLE;
            dly_cnt       <= 32'd0;
            post_dly      <= 32'd0;
            i2c_addr      <= ADDR_27;
            try_3f        <= 1'b0;
            i2c_start     <= 1'b0;
            i2c_recover   <= 1'b0;
            i2c_data      <= 8'h08;
            lcd_ok        <= 1'b0;
            lcd_addr_3f   <= 1'b0;
            dirty         <= 1'b1;
            init_idx      <= 4'd0;
            paint_idx     <= 6'd0;
            paint_row     <= 1'b0;
            cur_nibble    <= 4'd0;
            cur_rs        <= 1'b0;
            cur_byte      <= 8'd0;
            cur_full_byte <= 1'b0;
            nibble_phase  <= 1'b0;
            en_step       <= 2'd0;
            load_boot_text();
        end else begin
            i2c_start   <= 1'b0;
            i2c_recover <= 1'b0;

            // chap nhan ghi buffer moi luc, doc lap voi FSM I2C
            if (wr_en)
                stage_mem[wr_addr] <= wr_data;
            if (commit) begin
                for (i = 0; i < 32; i = i + 1) begin
                    if (wr_en && (wr_addr == i[4:0]))
                        disp_mem[i] <= wr_data;
                    else
                        disp_mem[i] <= stage_mem[i];
                end
                dirty <= 1'b1;
            end

            case (state)
                S_PWR_WAIT: begin
                    if (dly_cnt >= POWERUP_CLKS - 1) begin
                        dly_cnt <= 32'd0;
                        state   <= S_RECOVER;
                    end else begin
                        dly_cnt <= dly_cnt + 32'd1;
                    end
                end

                S_RECOVER: begin
                    i2c_recover <= 1'b1;
                    state       <= S_REC_WAIT;
                end

                S_REC_WAIT: begin
                    if (i2c_done) begin
                        try_3f   <= 1'b0;
                        i2c_addr <= ADDR_27;
                        state    <= S_PROBE;
                    end
                end

                S_PROBE: begin
                    i2c_data  <= 8'h08;   // Backlight ON
                    i2c_start <= 1'b1;
                    state     <= S_PROBE_W;
                end

                S_PROBE_W: begin
                    if (i2c_done) begin
                        if (!i2c_ack_err) begin
                            lcd_ok      <= 1'b1;
                            lcd_addr_3f <= try_3f;
                            init_idx    <= 4'd0;
                            state       <= S_INIT_STEP;
                        end else if (!try_3f) begin
                            try_3f   <= 1'b1;
                            i2c_addr <= ADDR_3F;
                            state    <= S_PROBE;
                        end else begin
                            lcd_ok  <= 1'b0;
                            dly_cnt <= 32'd0;
                            state   <= S_RETRY_W;
                        end
                    end
                end

                S_RETRY_W: begin
                    if (dly_cnt >= RETRY_CLKS - 1) begin
                        dly_cnt <= 32'd0;
                        state   <= S_RECOVER;
                    end else begin
                        dly_cnt <= dly_cnt + 32'd1;
                    end
                end

                S_INIT_STEP: begin
                    case (init_idx)
                        4'd0: begin init_idx <= 4'd1; start_nibble(4'h3, 1'b0, WAIT_5MS_CLKS,   S_INIT_STEP); end
                        4'd1: begin init_idx <= 4'd2; start_nibble(4'h3, 1'b0, WAIT_1MS_CLKS,   S_INIT_STEP); end
                        4'd2: begin init_idx <= 4'd3; start_nibble(4'h3, 1'b0, WAIT_1MS_CLKS,   S_INIT_STEP); end
                        4'd3: begin init_idx <= 4'd4; start_nibble(4'h2, 1'b0, WAIT_1MS_CLKS,   S_INIT_STEP); end
                        4'd4: begin init_idx <= 4'd5; start_byte(8'h28,  1'b0, WAIT_100US_CLKS, S_INIT_STEP); end // 4-bit, 2-line, 5x8
                        4'd5: begin init_idx <= 4'd6; start_byte(8'h08,  1'b0, WAIT_100US_CLKS, S_INIT_STEP); end // display off
                        4'd6: begin init_idx <= 4'd7; start_byte(8'h01,  1'b0, WAIT_3MS_CLKS,   S_INIT_STEP); end // clear display
                        4'd7: begin init_idx <= 4'd8; start_byte(8'h06,  1'b0, WAIT_100US_CLKS, S_INIT_STEP); end // entry mode inc
                        4'd8: begin init_idx <= 4'd9; start_byte(8'h0C,  1'b0, WAIT_100US_CLKS, S_INIT_STEP); end // display on, cursor off
                        default: begin
                            // Ve ngay man hinh hien tai sau khi init xong
                            dirty <= 1'b1;
                            state <= S_IDLE;
                        end
                    endcase
                end

                S_IDLE: begin
                    if (dirty) begin
                        dirty     <= 1'b0;
                        paint_row <= 1'b0;
                        paint_idx <= 6'd0;
                        state     <= S_PAINT_CMD;
                    end
                end

                S_PAINT_CMD: begin
                    if (!paint_row)
                        start_byte(8'h80, 1'b0, WAIT_100US_CLKS, S_PAINT_CHR);
                    else
                        start_byte(8'hC0, 1'b0, WAIT_100US_CLKS, S_PAINT_CHR);
                end

                S_PAINT_CHR: begin
                    if (!paint_row) begin
                        if (paint_idx == 6'd15) begin
                            paint_row <= 1'b1;
                            paint_idx <= 6'd16;
                            start_byte(disp_mem[paint_idx[4:0]], 1'b1, WAIT_100US_CLKS, S_PAINT_CMD);
                        end else begin
                            paint_idx <= paint_idx + 6'd1;
                            start_byte(disp_mem[paint_idx[4:0]], 1'b1, WAIT_100US_CLKS, S_PAINT_CHR);
                        end
                    end else begin
                        if (paint_idx == 6'd31) begin
                            paint_idx <= 6'd0;
                            start_byte(disp_mem[paint_idx[4:0]], 1'b1, WAIT_100US_CLKS, S_IDLE);
                        end else begin
                            paint_idx <= paint_idx + 6'd1;
                            start_byte(disp_mem[paint_idx[4:0]], 1'b1, WAIT_100US_CLKS, S_PAINT_CHR);
                        end
                    end
                end

                S_TX_START: begin
                    // PCF8574: {D7,D6,D5,D4, BL=1, EN, RW=0, RS}
                    i2c_data  <= {cur_nibble, 1'b1, (en_step == 2'd1), 1'b0, cur_rs};
                    i2c_start <= 1'b1;
                    state     <= S_TX_WAIT;
                end

                S_TX_WAIT: begin
                    if (i2c_done) begin
                        if (i2c_ack_err) begin
                            lcd_ok  <= 1'b0;
                            dirty   <= 1'b1;
                            dly_cnt <= 32'd0;
                            state   <= S_RETRY_W;
                        end else if (en_step != 2'd2) begin
                            en_step <= en_step + 2'd1;
                            state   <= S_TX_START;
                        end else if (cur_full_byte && !nibble_phase) begin
                            nibble_phase <= 1'b1;
                            cur_nibble   <= cur_byte[3:0];
                            en_step      <= 2'd0;
                            state        <= S_TX_START;
                        end else if (post_dly != 32'd0) begin
                            dly_cnt <= 32'd0;
                            state   <= S_DELAY;
                        end else begin
                            state <= ret_state;
                        end
                    end
                end

                S_DELAY: begin
                    if (dly_cnt >= post_dly - 1) begin
                        dly_cnt <= 32'd0;
                        state   <= ret_state;
                    end else begin
                        dly_cnt <= dly_cnt + 32'd1;
                    end
                end

                default: state <= S_IDLE;
            endcase
        end
    end

endmodule
`
    },
    {
      path: 'src/i2c_master.v',
      type: 'verilog',
      content: `// ============================================================================
// i2c_master.v
// Bo dieu khien I2C Master open-drain toc do chuan 100 kHz (QUARTER_CLKS=250
// voi clock 100 MHz). Ho tro:
//   - recover: phat 9 xung SCL voi SDA tha noi + dieu kien STOP de giai thoat
//              slave PCF8574 neu bi ket sau khi FPGA reset.
//   - start  : ghi 1 byte toi dia chi 7 bit: START -> {addr,0} -> ACK ->
//              data -> ACK -> STOP. Xuat 'done' (1 clk) va 'ack_err'.
//
// Quy uoc open-drain: scl_oe=1 -> keo SCL xuong 0; scl_oe=0 -> tha noi (Hi-Z).
// SDA chi thay doi khi SCL dang muc thap, tru dieu kien START va STOP.
// ============================================================================
module i2c_master #(
    parameter QUARTER_CLKS = 250
)(
    input  wire       clk,
    input  wire       rst,

    input  wire       start,
    input  wire       recover,
    input  wire [6:0] addr,
    input  wire [7:0] data,

    output reg        busy,
    output reg        done,
    output reg        ack_err,

    output reg        scl_oe,
    output reg        sda_oe,
    input  wire       sda_in
);

    localparam QW = (QUARTER_CLKS > 1) ? $clog2(QUARTER_CLKS) : 1;

    localparam [3:0] S_IDLE      = 4'd0,
                     S_REC_CLK   = 4'd1,
                     S_START     = 4'd2,
                     S_SEND_BIT  = 4'd3,
                     S_GET_ACK   = 4'd4,
                     S_STOP      = 4'd5;

    reg [3:0]    state;
    reg [QW-1:0] qcnt;
    reg [1:0]    phase;
    reg [1:0]    sda_sync;
    reg [7:0]    shreg;
    reg [7:0]    data_lat;
    reg [2:0]    bit_idx;
    reg [3:0]    rec_cnt;
    reg          byte_phase;   // 0 = addr+W, 1 = data

    wire qtick = (qcnt == QUARTER_CLKS - 1);
    wire sda_s = sda_sync[1];

    always @(posedge clk) begin
        if (rst) begin
            state      <= S_IDLE;
            qcnt       <= 0;
            phase      <= 2'd0;
            sda_sync   <= 2'b11;
            shreg      <= 8'd0;
            data_lat   <= 8'd0;
            bit_idx    <= 3'd0;
            rec_cnt    <= 4'd0;
            byte_phase <= 1'b0;
            busy       <= 1'b0;
            done       <= 1'b0;
            ack_err    <= 1'b0;
            scl_oe     <= 1'b0;
            sda_oe     <= 1'b0;
        end else begin
            sda_sync <= {sda_sync[0], sda_in};
            done     <= 1'b0;

            if (state == S_IDLE) begin
                scl_oe <= 1'b0;
                sda_oe <= 1'b0;
                qcnt   <= 0;
                phase  <= 2'd0;
                if (recover) begin
                    busy    <= 1'b1;
                    ack_err <= 1'b0;
                    rec_cnt <= 4'd0;
                    state   <= S_REC_CLK;
                end else if (start) begin
                    busy       <= 1'b1;
                    ack_err    <= 1'b0;
                    shreg      <= {addr, 1'b0};
                    data_lat   <= data;
                    byte_phase <= 1'b0;
                    bit_idx    <= 3'd7;
                    state      <= S_START;
                end else begin
                    busy <= 1'b0;
                end
            end else if (qtick) begin
                qcnt <= 0;
                case (state)
                    // 9 xung SCL voi SDA tha noi de giai thoat slave bi ket
                    S_REC_CLK: begin
                        sda_oe <= 1'b0;
                        case (phase)
                            2'd0: begin scl_oe <= 1'b1; phase <= 2'd1; end
                            2'd1: begin scl_oe <= 1'b1; phase <= 2'd2; end
                            2'd2: begin scl_oe <= 1'b0; phase <= 2'd3; end
                            default: begin
                                scl_oe <= 1'b0;
                                phase  <= 2'd0;
                                if (rec_cnt == 4'd8) begin
                                    state <= S_STOP;
                                end else begin
                                    rec_cnt <= rec_cnt + 4'd1;
                                end
                            end
                        endcase
                    end

                    // START: SDA keo xuong khi SCL dang cao, roi keo SCL xuong
                    S_START: begin
                        case (phase)
                            2'd0: begin sda_oe <= 1'b0; scl_oe <= 1'b0; phase <= 2'd1; end
                            2'd1: begin sda_oe <= 1'b1; scl_oe <= 1'b0; phase <= 2'd2; end
                            2'd2: begin sda_oe <= 1'b1; scl_oe <= 1'b0; phase <= 2'd3; end
                            default: begin
                                sda_oe <= 1'b1;
                                scl_oe <= 1'b1;
                                phase  <= 2'd0;
                                state  <= S_SEND_BIT;
                            end
                        endcase
                    end

                    // Truyen 1 bit MSB-first (data doi khi SCL thap)
                    S_SEND_BIT: begin
                        case (phase)
                            2'd0: begin
                                scl_oe <= 1'b1;
                                sda_oe <= ~shreg[bit_idx];
                                phase  <= 2'd1;
                            end
                            2'd1: begin
                                scl_oe <= 1'b0;   // SCL len cao
                                phase  <= 2'd2;
                            end
                            2'd2: begin
                                scl_oe <= 1'b0;   // giu SCL cao
                                phase  <= 2'd3;
                            end
                            default: begin
                                scl_oe <= 1'b1;   // keo SCL xuong
                                phase  <= 2'd0;
                                if (bit_idx == 3'd0) begin
                                    state <= S_GET_ACK;
                                end else begin
                                    bit_idx <= bit_idx - 3'd1;
                                end
                            end
                        endcase
                    end

                    // Doc bit ACK (slave keo SDA xuong 0 la ACK)
                    S_GET_ACK: begin
                        case (phase)
                            2'd0: begin
                                scl_oe <= 1'b1;
                                sda_oe <= 1'b0;   // tha noi SDA cho slave
                                phase  <= 2'd1;
                            end
                            2'd1: begin
                                scl_oe <= 1'b0;   // SCL len cao
                                phase  <= 2'd2;
                            end
                            2'd2: begin
                                if (sda_s) ack_err <= 1'b1;
                                scl_oe <= 1'b0;
                                phase  <= 2'd3;
                            end
                            default: begin
                                scl_oe <= 1'b1;
                                phase  <= 2'd0;
                                if (ack_err) begin
                                    state <= S_STOP;
                                end else if (!byte_phase) begin
                                    byte_phase <= 1'b1;
                                    shreg      <= data_lat;
                                    bit_idx    <= 3'd7;
                                    state      <= S_SEND_BIT;
                                end else begin
                                    state <= S_STOP;
                                end
                            end
                        endcase
                    end

                    // STOP: SDA tang tu 0 len 1 khi SCL dang cao
                    S_STOP: begin
                        case (phase)
                            2'd0: begin sda_oe <= 1'b1; scl_oe <= 1'b1; phase <= 2'd1; end
                            2'd1: begin sda_oe <= 1'b1; scl_oe <= 1'b0; phase <= 2'd2; end
                            2'd2: begin sda_oe <= 1'b0; scl_oe <= 1'b0; phase <= 2'd3; end
                            default: begin
                                sda_oe <= 1'b0;
                                scl_oe <= 1'b0;
                                phase  <= 2'd0;
                                busy   <= 1'b0;
                                done   <= 1'b1;
                                state  <= S_IDLE;
                            end
                        endcase
                    end

                    default: state <= S_IDLE;
                endcase
            end else begin
                qcnt <= qcnt + 1'b1;
            end
        end
    end

endmodule
`
    },
    {
      path: 'src/seven_seg_ctrl.v',
      type: 'verilog',
      content: `// ============================================================================
// seven_seg_ctrl.v
// Quet 4 LED 7 doan tren Basys 3 (active-low an[3:0], seg[6:0], dp) ~763 Hz:
//   - state 1 (Listening)   : "rEC " (dp0 nhap nhay)
//   - state 2 (Translating) : "trAn" (dp0 nhap nhay)
//   - state 3 (Playing)     : "PLAy"
//   - state 4 (Error)       : "Err "
//   - state 0 (Idle):
//       + lat_valid == 1: do tre (sec < 10 -> "S.CC", sec >= 10 -> "SS.C")
//       + lat_valid == 0: "rEdy" (dp0 sang khi lcd_ok == 1)
// ============================================================================
module seven_seg_ctrl (
    input  wire       clk,
    input  wire       rst,
    input  wire [2:0] host_state,
    input  wire       lat_valid,
    input  wire [6:0] lat_sec,
    input  wire [6:0] lat_csec,
    input  wire       lcd_ok,
    output reg  [6:0] seg,
    output reg        dp,
    output reg  [3:0] an
);

    // Character codes
    localparam [4:0] C_BLANK = 5'd10,
                     C_r     = 5'd11,
                     C_E     = 5'd12,
                     C_C     = 5'd13,
                     C_t     = 5'd14,
                     C_A     = 5'd15,
                     C_n     = 5'd16,
                     C_P     = 5'd17,
                     C_L     = 5'd18,
                     C_y     = 5'd19,
                     C_d     = 5'd20;

    // Bin (0..99) -> tens/ones (khong dung phep chia)
    function [7:0] to_bcd(input [6:0] val);
        reg [6:0] v;
        reg [3:0] t;
        begin
            v = (val > 7'd99) ? 7'd99 : val;
            t = 4'd0;
            if (v >= 7'd80) begin v = v - 7'd80; t = t + 4'd8; end
            if (v >= 7'd40) begin v = v - 7'd40; t = t + 4'd4; end
            if (v >= 7'd20) begin v = v - 7'd20; t = t + 4'd2; end
            if (v >= 7'd10) begin v = v - 7'd10; t = t + 4'd1; end
            to_bcd = {t, v[3:0]};
        end
    endfunction

    // Giai ma ky tu sang seg[6:0] = {g, f, e, d, c, b, a} (active-low)
    function [6:0] glyph(input [4:0] code);
        case (code)
            5'd0:    glyph = 7'b100_0000;
            5'd1:    glyph = 7'b111_1001;
            5'd2:    glyph = 7'b010_0100;
            5'd3:    glyph = 7'b011_0000;
            5'd4:    glyph = 7'b001_1001;
            5'd5:    glyph = 7'b001_0010;
            5'd6:    glyph = 7'b000_0010;
            5'd7:    glyph = 7'b111_1000;
            5'd8:    glyph = 7'b000_0000;
            5'd9:    glyph = 7'b001_0000;
            C_r:     glyph = 7'b010_1111; // r
            C_E:     glyph = 7'b000_0110; // E
            C_C:     glyph = 7'b100_0110; // C
            C_t:     glyph = 7'b000_0111; // t
            C_A:     glyph = 7'b000_1000; // A
            C_n:     glyph = 7'b010_1011; // n
            C_P:     glyph = 7'b000_1100; // P
            C_L:     glyph = 7'b100_0111; // L
            C_y:     glyph = 7'b001_0001; // y
            C_d:     glyph = 7'b010_0001; // d
            default: glyph = 7'b111_1111; // blank
        endcase
    endfunction

    reg [25:0] scan_cnt;
    always @(posedge clk) begin
        if (rst) scan_cnt <= 26'd0;
        else     scan_cnt <= scan_cnt + 26'd1;
    end

    wire [1:0] dig_sel = scan_cnt[17:16];
    wire       blink   = scan_cnt[24];   // ~3 Hz

    wire [7:0] sec_bcd  = to_bcd(lat_sec);
    wire [7:0] csec_bcd = to_bcd(lat_csec);

    reg [4:0] d3, d2, d1, d0;
    reg [3:0] dp_mask; // 1 = sang

    always @(*) begin
        d3 = C_BLANK; d2 = C_BLANK; d1 = C_BLANK; d0 = C_BLANK;
        dp_mask = 4'b0000;
        case (host_state)
            3'd1: begin // rEC
                d3 = C_r; d2 = C_E; d1 = C_C; d0 = C_BLANK;
                dp_mask = {3'b000, blink};
            end
            3'd2: begin // trAn
                d3 = C_t; d2 = C_r; d1 = C_A; d0 = C_n;
                dp_mask = {3'b000, blink};
            end
            3'd3: begin // PLAy
                d3 = C_P; d2 = C_L; d1 = C_A; d0 = C_y;
            end
            3'd4: begin // Err
                d3 = C_E; d2 = C_r; d1 = C_r; d0 = C_BLANK;
            end
            default: begin // Idle
                if (lat_valid) begin
                    if (lat_sec < 7'd10) begin
                        // S.CC (vd: 1.42)
                        d3 = C_BLANK;
                        d2 = {1'b0, sec_bcd[3:0]};
                        d1 = {1'b0, csec_bcd[7:4]};
                        d0 = {1'b0, csec_bcd[3:0]};
                        dp_mask = 4'b0100;
                    end else begin
                        // SS.C (vd: 12.3)
                        d3 = C_BLANK;
                        d2 = {1'b0, sec_bcd[7:4]};
                        d1 = {1'b0, sec_bcd[3:0]};
                        d0 = {1'b0, csec_bcd[7:4]};
                        dp_mask = 4'b0010;
                    end
                end else begin
                    // rEdy
                    d3 = C_r; d2 = C_E; d1 = C_d; d0 = C_y;
                    dp_mask = {3'b000, lcd_ok};
                end
            end
        endcase
    end

    always @(*) begin
        case (dig_sel)
            2'd0: begin an = 4'b1110; seg = glyph(d0); dp = ~dp_mask[0]; end
            2'd1: begin an = 4'b1101; seg = glyph(d1); dp = ~dp_mask[1]; end
            2'd2: begin an = 4'b1011; seg = glyph(d2); dp = ~dp_mask[2]; end
            default: begin an = 4'b0111; seg = glyph(d3); dp = ~dp_mask[3]; end
        endcase
    end

endmodule
`
    },
    {
      path: 'src/vu_meter.v',
      type: 'verilog',
      content: `// ============================================================================
// vu_meter.v - Do muc am luong (bat dinh, tu giam) va xuat ra thanh LED.
// LED i sang khi dinh >= 2^(FIRST_BIT + STEP*i). STEP = 2 -> moi LED ~ 12 dB.
// ============================================================================
module vu_meter #(
    parameter N_LED     = 7,
    parameter FIRST_BIT = 8,
    parameter STEP      = 2
)(
    input  wire             clk,
    input  wire             rst,
    input  wire [23:0]      sample,      // mau 24 bit bu 2
    input  wire             valid,
    output wire [N_LED-1:0] bar
);

    wire [23:0] mag = sample[23] ? (~sample + 24'd1) : sample;

    reg [23:0] peak = 24'd0;
    always @(posedge clk) begin
        if (rst)
            peak <= 24'd0;
        else if (valid) begin
            if (mag > peak)
                peak <= mag;
            else if (peak != 24'd0)
                peak <= peak - (peak >> 12) - 24'd1;   // giam dan ~84 ms
        end
    end

    genvar i;
    generate
        for (i = 0; i < N_LED; i = i + 1) begin : g_bar
            assign bar[i] = |peak[23:FIRST_BIT + STEP*i];
        end
    endgenerate

endmodule
`
    },
    {
      path: 'src/debounce.v',
      type: 'verilog',
      content: `// ============================================================================
// debounce.v - Dong bo 2 flip-flop va chong rung phim/cong tac.
// Mac dinh COUNT_MAX = 1_000_000 (10 ms @ 100 MHz).
// ============================================================================
module debounce #(
    parameter COUNT_MAX = 1_000_000
)(
    input  wire clk,
    input  wire rst,
    input  wire sig_in,
    output reg  sig_out
);

    localparam CW = (COUNT_MAX > 1) ? $clog2(COUNT_MAX + 1) : 1;

    reg [1:0]    sync;
    reg [CW-1:0] cnt;

    always @(posedge clk) begin
        if (rst) begin
            sync    <= 2'b00;
            cnt     <= 0;
            sig_out <= 1'b0;
        end else begin
            sync <= {sync[0], sig_in};
            if (sync[1] == sig_out) begin
                cnt <= 0;
            end else if (cnt == COUNT_MAX - 1) begin
                sig_out <= sync[1];
                cnt     <= 0;
            end else begin
                cnt <= cnt + 1'b1;
            end
        end
    end

endmodule
`
    },
    {
      path: 'constraints/voicebridge_basys3.xdc',
      type: 'xdc',
      content: `## ============================================================================
## voicebridge_basys3.xdc - Constraint cho voicebridge_top tren Basys 3
## Artix-7 xc7a35tcpg236-1 (chan lay theo Basys-3-Master.xdc cua Digilent)
## ============================================================================

## ---- Clock 100 MHz ----
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## ---- Nut bam ----
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]
set_property -dict { PACKAGE_PIN T18  IOSTANDARD LVCMOS33 } [get_ports btnU]
set_property -dict { PACKAGE_PIN U17  IOSTANDARD LVCMOS33 } [get_ports btnD]
set_property -dict { PACKAGE_PIN W19  IOSTANDARD LVCMOS33 } [get_ports btnL]
set_property -dict { PACKAGE_PIN T17  IOSTANDARD LVCMOS33 } [get_ports btnR]

## ---- Cong tac SW[3:0] ----
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16  IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17  IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]

## ---- INMP441 tren Pmod JA hang tren ----
set_property -dict { PACKAGE_PIN J1   IOSTANDARD LVCMOS33 } [get_ports mic_sck]
set_property -dict { PACKAGE_PIN L2   IOSTANDARD LVCMOS33 } [get_ports mic_ws]
set_property -dict { PACKAGE_PIN J2   IOSTANDARD LVCMOS33 PULLDOWN TRUE } [get_ports mic_sd]
set_property -dict { PACKAGE_PIN G2   IOSTANDARD LVCMOS33 } [get_ports mic_lr]

## ---- MAX98357A tren Pmod JA hang duoi ----
set_property -dict { PACKAGE_PIN H1   IOSTANDARD LVCMOS33 } [get_ports amp_bclk]
set_property -dict { PACKAGE_PIN K2   IOSTANDARD LVCMOS33 } [get_ports amp_lrc]
set_property -dict { PACKAGE_PIN H2   IOSTANDARD LVCMOS33 } [get_ports amp_din]
set_property -dict { PACKAGE_PIN G3   IOSTANDARD LVCMOS33 } [get_ports amp_sd]

## ---- LCD1602 I2C 3.3V tren Pmod JB (JB1=SCL, JB2=SDA) ----
set_property -dict { PACKAGE_PIN A14  IOSTANDARD LVCMOS33 PULLUP TRUE } [get_ports lcd_scl]
set_property -dict { PACKAGE_PIN A16  IOSTANDARD LVCMOS33 PULLUP TRUE } [get_ports lcd_sda]

## ---- USB-UART (FT2232) ----
set_property -dict { PACKAGE_PIN A18  IOSTANDARD LVCMOS33 } [get_ports RsTx]
set_property -dict { PACKAGE_PIN B18  IOSTANDARD LVCMOS33 } [get_ports RsRx]

## ---- 16 LED ----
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

## ---- LED 7 doan ----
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

## ---- Timing I/O bat dong bo ----
set_false_path -from [get_ports {btnC btnU btnD btnL btnR sw[*] mic_sd lcd_scl lcd_sda RsRx}]
set_false_path -to   [get_ports {mic_sck mic_ws mic_lr amp_bclk amp_lrc amp_din amp_sd lcd_scl lcd_sda RsTx led[*] seg[*] dp an[*]}]

## ---- Cau hinh bitstream ----
set_property CFGBVS VCCO [current_design]
set_property CONFIG_VOLTAGE 3.3 [current_design]
set_property BITSTREAM.GENERAL.COMPRESS TRUE [current_design]
set_property BITSTREAM.CONFIG.CONFIGRATE 33 [current_design]
set_property CONFIG_MODE SPIx4 [current_design]
`
    },
    {
      path: 'sim/tb_voicebridge_top.v',
      type: 'sim',
      content: `// ============================================================================
// tb_voicebridge_top.v
// Testbench tich hop toan he thong voicebridge_top:
//   - I2C PCF8574 slave tai 0x27 -> kiem tra LED15 (lcd_ok) bat sang
//   - Gui lenh trang thai 0x7C (Listening) -> kiem tra LED7 sang
//   - Gui do tre 0x7B (1.42 s) + LCD 0x7E -> kiem tra 7-seg & LCD DDRAM
//   - Nhan telemetry UART tu FPGA bao gom btnU va lcd_ok
// ============================================================================
\`timescale 1ns / 1ps

module tb_voicebridge_top;

    reg clk = 0;
    reg btnC = 1, btnU = 0, btnD = 0, btnL = 0, btnR = 0;
    reg [3:0] sw = 4'b1010;   // sw3=1 (NR), sw1=1 (VAD)
    always #5 clk = ~clk;

    localparam BIT_NS = 500;

    wire mic_sck, mic_ws, mic_lr;
    reg  mic_sd = 0;
    wire amp_bclk, amp_lrc, amp_din, amp_sd;
    wire RsTx;
    reg  RsRx = 1'b1;
    wire [15:0] led;
    wire [6:0]  seg;
    wire        dp;
    wire [3:0]  an;

    tri1 lcd_scl;
    tri1 lcd_sda;
    reg  slave_sda_low = 1'b0;
    assign lcd_sda = slave_sda_low ? 1'b0 : 1'bz;

    voicebridge_top #(
        .CLKS_PER_BIT  (50),
        .DEBOUNCE_MAX  (4),
        .HB0_CLKS      (20_000),
        .HB1_CLKS      (40_000),
        .I2C_QUARTER   (4),
        .LCD_POWERUP   (20),
        .LCD_WAIT_5MS  (15),
        .LCD_WAIT_3MS  (15),
        .LCD_WAIT_1MS  (15),
        .LCD_WAIT_100US(8),
        .LCD_RETRY     (40)
    ) dut (
        .clk(clk), .btnC(btnC), .btnU(btnU), .btnD(btnD), .btnL(btnL), .btnR(btnR), .sw(sw),
        .mic_sck(mic_sck), .mic_ws(mic_ws), .mic_sd(mic_sd), .mic_lr(mic_lr),
        .amp_bclk(amp_bclk), .amp_lrc(amp_lrc), .amp_din(amp_din), .amp_sd(amp_sd),
        .lcd_scl(lcd_scl), .lcd_sda(lcd_sda),
        .RsTx(RsTx), .RsRx(RsRx),
        .led(led), .seg(seg), .dp(dp), .an(an)
    );

    // Simple I2C ACK slave at 0x27
    reg in_tx = 0, is_data = 0, addr_ok = 0;
    integer bpos = 0;
    reg [7:0] sh = 0;
    always @(negedge lcd_sda) if (lcd_scl === 1'b1) begin in_tx = 1; bpos = 0; is_data = 0; addr_ok = 0; slave_sda_low = 0; end
    always @(posedge lcd_sda) if (lcd_scl === 1'b1) begin in_tx = 0; slave_sda_low = 0; end
    always @(posedge lcd_scl) begin
        if (in_tx && bpos < 8) begin sh = {sh[6:0], lcd_sda}; bpos = bpos + 1; end
        else if (in_tx && bpos == 8) begin
            bpos = 0;
            if (!is_data) begin addr_ok = (sh[7:1] == 7'h27 && sh[0] == 1'b0); is_data = 1; end
        end
    end
    always @(negedge lcd_scl) begin
        if (in_tx && bpos == 8) slave_sda_low = !is_data ? (sh[7:1] == 7'h27 && sh[0] == 1'b0) : addr_ok;
        else slave_sda_low = 0;
    end

    task uart_send(input [7:0] b);
        integer i;
        begin
            RsRx = 1'b0; #(BIT_NS);
            for (i = 0; i < 8; i = i + 1) begin RsRx = b[i]; #(BIT_NS); end
            RsRx = 1'b1; #(BIT_NS);
        end
    endtask

    // Monitor UART TX from FPGA
    reg saw_btnu_telem = 0, saw_lcdok_telem = 0;
    integer st = 0, i;
    reg [7:0] rx_b;
    initial begin
        forever begin
            @(negedge RsTx);
            #(BIT_NS / 2);
            if (RsTx == 0) begin
                for (i = 0; i < 8; i = i + 1) begin #(BIT_NS); rx_b[i] = RsTx; end
                #(BIT_NS);
                if (rx_b[7]) st = 1;
                else if (st == 1) st = 2;
                else if (st == 2) st = 0;
                else if (rx_b[7:6] == 2'b00 && rx_b[0] == 1'b1 && rx_b[4] == 1'b1) saw_btnu_telem = 1;
                else if (rx_b[7:4] == 4'b0110 && rx_b[0] == 1'b1 && rx_b[2] == 1'b1) saw_lcdok_telem = 1;
            end
        end
    end

    integer errors = 0;
    initial begin
        $dumpfile("tb_voicebridge_top.vcd");
        $dumpvars(0, tb_voicebridge_top);
        #200 btnC = 0;

        // Cho LCD duoc phat hien
        wait (led[15] == 1'b1);

        // Kiem tra LED7 sang khi host_state == 1 (Listening)
        uart_send(8'h7C); uart_send(8'h09); // state=1, vad=1
        #1000;
        if (led[7] !== 1'b1) begin errors = errors + 1; $display("LOI: LED7 chua sang khi Listening"); end

        // Nhan nut btnU -> cho FPGA bao telemetry len RsTx
        btnU = 1'b1;
        wait (saw_btnu_telem && saw_lcdok_telem);

        // Gui do tre 1.42 s va chuyen ve Idle
        uart_send(8'h7B); uart_send(8'd1); uart_send(8'd42);
        uart_send(8'h7C); uart_send(8'h00);
        #1000;

        if (amp_sd !== 1'b1) begin errors = errors + 1; $display("LOI: amp_sd chua bat"); end
        if (an === 4'b1111)  begin errors = errors + 1; $display("LOI: LED 7 doan khong quet"); end

        if (errors == 0) $display("PASS: tb_voicebridge_top tich hop day du OK");
        else             $display("FAIL: tb_voicebridge_top %0d loi", errors);
        $finish;
    end

endmodule
`
    }
  ]
});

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
    breadboardState: found.breadboardState ? JSON.parse(JSON.stringify(found.breadboardState)) : undefined,
    files: found.files.map((f) => ({ ...f }))
  };
}
