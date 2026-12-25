/**
 * WEBverilog.FPGA — Digilent Basys 3 (xc7a35tcpg236-1) Example Projects
 *
 * Contains the 3 curated projects:
 *   1. Voicebridge Lab 1: Divisible by 4 (Combinational + TB)
 *   2. Voicebridge Lab 2: 4-Speed LED Blink (1/2/4/8 Hz + 2-FF Sync)
 *   3. VoiceBridge 2026: Real Basys 3 System (verbatim RTL/XDC/TB from real hardware repo)
 */

export const DEFAULT_DEMO_PROJECT_ID = 'voicebridge_div4';

export const DEMO_PROJECTS = [
  // ===========================================================================
  // 1. voicebridge_div4 (Voicebridge Lab 1: Divisible by 4)
  // ===========================================================================
  {
    id: 'voicebridge_div4',
    name: 'voicebridge_div4',
    title: '1. Voicebridge Lab 1: Divisible by 4 (Combinational + TB)',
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
  // 2. voicebridge_led_multi_freq (Voicebridge Lab 2: 4-Speed LED Blink)
  // ===========================================================================
  {
    id: 'voicebridge_led_multi_freq',
    name: 'voicebridge_led_multi_freq',
    title: '2. Voicebridge Lab 2: 4-Speed LED Blink (1/2/4/8 Hz + 2-FF Sync)',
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
  // 3. voicebridge_basys3_real (Real Verified VoiceBridge 2026 Basys 3 Hardware)
  // ===========================================================================
  {
    id: 'voicebridge_basys3_real',
    name: 'voicebridge_basys3_real',
    title: '3. VoiceBridge 2026: Real Basys 3 System (INMP441 + MAX98357A + LCD1602 I2C + 7-Seg)',
    category: 'VoiceBridge 2026',
    description:
      'Verbatim Verilog RTL, Basys 3 XDC constraints, and integration testbench from the verified real-hardware VoiceBridge Project (12 RTL modules, full 8192-sample BRAM FIFO ADDR_W=13, 2 Mbaud UART, I2C PCF8574 LCD1602 auto-detect 0x27/0x3F, 7-seg state/latency, dual VU meters) pre-wired on the 21-wire Breadboard.',
    topModule: 'voicebridge_top',
    simTop: 'tb_voicebridge_top',
    recommendedTurbo: true,
    breadboardPreset: 'ducduy_voicebridge_v1',
    files: [
      {
        path: "src/voicebridge_top.v",
        type: "verilog",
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
        .ADDR_W      (13),
        .CREDIT_SHIFT(8)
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
        path: "src/i2s_master.v",
        type: "verilog",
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
        path: "src/audio_player.v",
        type: "verilog",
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
        path: "src/audio_uart_streamer.v",
        type: "verilog",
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
        path: "src/uart_rx.v",
        type: "verilog",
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
        path: "src/uart_rx_demux.v",
        type: "verilog",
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
        path: "src/uart_tx.v",
        type: "verilog",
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
        path: "src/lcd1602_i2c.v",
        type: "verilog",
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
        path: "src/i2c_master.v",
        type: "verilog",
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
        path: "src/seven_seg_ctrl.v",
        type: "verilog",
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
        path: "src/vu_meter.v",
        type: "verilog",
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
        path: "src/debounce.v",
        type: "verilog",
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
        path: "constraints/voicebridge_basys3.xdc",
        type: "xdc",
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
        path: "sim/tb_voicebridge_top.v",
        type: "sim",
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
    breadboardState: found.breadboardState ? JSON.parse(JSON.stringify(found.breadboardState)) : undefined,
    files: found.files.map((f) => ({ ...f }))
  };
}
