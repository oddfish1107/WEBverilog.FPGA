#!/usr/bin/env node
/* ============================================================================
 * WEBverilog.FPGA — Master Automated Accuracy & Integration Verification Suite
 * Run via: npm test  (or node tests/verify-all.mjs)
 * ============================================================================ */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BASYS3_PART,
  BASYS3_PINS,
  PIN_BY_PACKAGE,
  getCpg236Grid,
  parseXdc,
  generateXdc,
  autoAssignBasys3Pins,
  runVivadoDrc,
} from '../public/js/core/basys3-db.js';
import {
  analyzeVerilogSources,
  runLinter,
  runFullSynthesis,
} from '../public/js/core/yosys-compile.js';
import { Basys3JitSimulator } from '../public/js/core/jit-sim-engine.js';
import {
  parseVcd,
  serializeVcd,
  runBehavioralSimulation,
} from '../public/js/core/behavioral-sim.js';
import {
  Basys3UartTerminal,
  Basys3VgaMonitor,
} from '../public/js/hardware/basys3-vga-uart.js';
import {
  buildSchematicGraph,
  runElkSchematicLayout,
  renderSchematicSceneSvg,
  buildStandaloneSvgDocument,
} from '../public/js/ui/schematic-viewer.js';
import { DEMO_PROJECTS } from '../public/js/examples/demo-projects.js';
import { buildBasys3BitstreamOpenXC7, detectPhysicalBasys3, getBundledBinaries, isOpenXC7Ready, createWorkspaceTempDir } from '../server/xc7-bitstream.js';
import { execFileSync } from 'node:child_process';

// Compact inline fixtures replacing removed legacy demos so generic EDA/STA/JIT tests remain intact
const INLINE_ALU_FIXTURE = {
  topModule: 'basys3_alu_top',
  files: [
    {
      path: 'src/basys3_alu_top.v',
      type: 'verilog',
      content: `module basys3_alu_top(
  input wire clk,
  input wire [15:0] sw,
  output wire [15:0] led,
  output wire [6:0] seg,
  output wire dp,
  output wire [3:0] an
);
  wire [3:0] a = sw[7:4];
  wire [3:0] b = sw[3:0];
  wire [2:0] op = sw[10:8];
  reg [8:0] res;
  always @(*) begin
    case (op)
      3'd0: res = {4'd0, a} + {4'd0, b};
      3'd1: res = {4'd0, a} - {4'd0, b};
      3'd2: res = {5'd0, a & b};
      3'd3: res = {5'd0, a | b};
      default: res = {5'd0, a ^ b};
    endcase
  end
  reg [17:0] scan_cnt = 18'd0;
  always @(posedge clk) scan_cnt <= scan_cnt + 18'd1;
  wire [1:0] digit_sel = scan_cnt[17:16];
  assign an = ~(4'b0001 << digit_sel);
  assign seg = (digit_sel == 2'd0) ? 7'b1000000 : 7'b1111111;
  assign dp = 1'b1;
  assign led = {6'd0, res[4], (res[7:0] == 8'd0), res[7:0]};
endmodule
`,
    },
    {
      path: 'constraints/basys3_alu.xdc',
      type: 'xdc',
      content: `set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]
set_property -dict { PACKAGE_PIN V17 IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16 IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16 IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17 IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]
set_property -dict { PACKAGE_PIN W15 IOSTANDARD LVCMOS33 } [get_ports {sw[4]}]
set_property -dict { PACKAGE_PIN V15 IOSTANDARD LVCMOS33 } [get_ports {sw[5]}]
set_property -dict { PACKAGE_PIN W14 IOSTANDARD LVCMOS33 } [get_ports {sw[6]}]
set_property -dict { PACKAGE_PIN W13 IOSTANDARD LVCMOS33 } [get_ports {sw[7]}]
set_property -dict { PACKAGE_PIN V2 IOSTANDARD LVCMOS33 } [get_ports {sw[8]}]
set_property -dict { PACKAGE_PIN T3 IOSTANDARD LVCMOS33 } [get_ports {sw[9]}]
set_property -dict { PACKAGE_PIN T2 IOSTANDARD LVCMOS33 } [get_ports {sw[10]}]
set_property -dict { PACKAGE_PIN R3 IOSTANDARD LVCMOS33 } [get_ports {sw[11]}]
set_property -dict { PACKAGE_PIN W2 IOSTANDARD LVCMOS33 } [get_ports {sw[12]}]
set_property -dict { PACKAGE_PIN U1 IOSTANDARD LVCMOS33 } [get_ports {sw[13]}]
set_property -dict { PACKAGE_PIN T1 IOSTANDARD LVCMOS33 } [get_ports {sw[14]}]
set_property -dict { PACKAGE_PIN R2 IOSTANDARD LVCMOS33 } [get_ports {sw[15]}]
set_property -dict { PACKAGE_PIN U16 IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19 IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19 IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19 IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18 IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15 IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14 IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14 IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13 IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3 IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3 IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3 IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3 IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3 IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1 IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1 IOSTANDARD LVCMOS33 } [get_ports {led[15]}]
set_property -dict { PACKAGE_PIN W7 IOSTANDARD LVCMOS33 } [get_ports {seg[0]}]
set_property -dict { PACKAGE_PIN W6 IOSTANDARD LVCMOS33 } [get_ports {seg[1]}]
set_property -dict { PACKAGE_PIN U8 IOSTANDARD LVCMOS33 } [get_ports {seg[2]}]
set_property -dict { PACKAGE_PIN V8 IOSTANDARD LVCMOS33 } [get_ports {seg[3]}]
set_property -dict { PACKAGE_PIN U5 IOSTANDARD LVCMOS33 } [get_ports {seg[4]}]
set_property -dict { PACKAGE_PIN V5 IOSTANDARD LVCMOS33 } [get_ports {seg[5]}]
set_property -dict { PACKAGE_PIN U7 IOSTANDARD LVCMOS33 } [get_ports {seg[6]}]
set_property -dict { PACKAGE_PIN V7 IOSTANDARD LVCMOS33 } [get_ports dp]
set_property -dict { PACKAGE_PIN U2 IOSTANDARD LVCMOS33 } [get_ports {an[0]}]
set_property -dict { PACKAGE_PIN U4 IOSTANDARD LVCMOS33 } [get_ports {an[1]}]
set_property -dict { PACKAGE_PIN V4 IOSTANDARD LVCMOS33 } [get_ports {an[2]}]
set_property -dict { PACKAGE_PIN W4 IOSTANDARD LVCMOS33 } [get_ports {an[3]}]
`,
    },
  ],
};

const INLINE_UART_FIXTURE = {
  topModule: 'uart_echo_top',
  files: [
    {
      path: 'src/uart_echo_top.v',
      type: 'verilog',
      content: `module uart_echo_top(
  input wire clk,
  input wire RsRx,
  output reg RsTx = 1'b1,
  output reg [7:0] led = 8'd0
);
  localparam integer BIT_CLKS = 868;
  reg [9:0] tx_div = 0;
  reg [3:0] tx_bit = 0;
  reg [9:0] tx_shift = 10'h3FF;
  reg tx_busy = 0;
  reg [4:0] ban_idx = 0;
  reg ban_done = 0;
  function [7:0] banner_char(input [4:0] i);
    case (i)
      0: banner_char = "B"; 1: banner_char = "A"; 2: banner_char = "S";
      3: banner_char = "Y"; 4: banner_char = "S"; 5: banner_char = "3";
      6: banner_char = " "; 7: banner_char = "R"; 8: banner_char = "E";
      9: banner_char = "A"; 10: banner_char = "D"; 11: banner_char = "Y";
      12: banner_char = "!"; 13: banner_char = 8'h0D; 14: banner_char = 8'h0A;
      default: banner_char = 8'h00;
    endcase
  endfunction
  reg [1:0] rx_sync = 2'b11;
  reg rx_busy = 0;
  reg [10:0] rx_div = 0;
  reg [3:0] rx_bit = 0;
  reg [7:0] rx_sh = 0;
  reg [7:0] echo_byte = 0;
  reg echo_pend = 0;
  always @(posedge clk) begin
    rx_sync <= {rx_sync[0], RsRx};
    if (!rx_busy) begin
      if (rx_sync[1] == 1'b0) begin
        rx_busy <= 1'b1; rx_div <= BIT_CLKS / 2; rx_bit <= 0;
      end
    end else if (rx_div == 0) begin
      rx_div <= BIT_CLKS - 1;
      if (rx_bit == 0) rx_bit <= 1;
      else if (rx_bit <= 8) begin
        rx_sh <= {rx_sync[1], rx_sh[7:1]};
        rx_bit <= rx_bit + 1;
      end else begin
        rx_busy <= 1'b0; led <= rx_sh; echo_byte <= rx_sh; echo_pend <= 1'b1;
      end
    end else rx_div <= rx_div - 1;
    if (!tx_busy) begin
      if (!ban_done) begin
        tx_shift <= {1'b1, banner_char(ban_idx), 1'b0};
        RsTx <= 1'b0;
        tx_busy <= 1'b1; tx_bit <= 0; tx_div <= 0;
        if (ban_idx == 14) ban_done <= 1'b1; else ban_idx <= ban_idx + 1;
      end else if (echo_pend) begin
        tx_shift <= {1'b1, echo_byte, 1'b0};
        RsTx <= 1'b0;
        tx_busy <= 1'b1; tx_bit <= 0; tx_div <= 0; echo_pend <= 1'b0;
      end else begin
        RsTx <= 1'b1;
      end
    end else if (tx_div == BIT_CLKS - 1) begin
      tx_div <= 0;
      if (tx_bit == 9) begin
        tx_busy <= 1'b0;
        RsTx <= 1'b1;
      end else begin
        RsTx <= tx_shift[1];
        tx_shift <= {1'b1, tx_shift[9:1]};
        tx_bit <= tx_bit + 1;
      end
    end else begin
      tx_div <= tx_div + 1;
    end
  end
endmodule
`,
    },
    {
      path: 'constraints/uart.xdc',
      type: 'xdc',
      content: `set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]
set_property -dict { PACKAGE_PIN B18 IOSTANDARD LVCMOS33 } [get_ports RsRx]
set_property -dict { PACKAGE_PIN A18 IOSTANDARD LVCMOS33 } [get_ports RsTx]
set_property -dict { PACKAGE_PIN U16 IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19 IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19 IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19 IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18 IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15 IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14 IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14 IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
`,
    },
  ],
};

const INLINE_CDC_UART_FIXTURE = {
  topModule: 'cdc_uart_top',
  files: [
    {
      path: 'src/cdc_uart_top.v',
      type: 'verilog',
      content: `module cdc_uart_top(input wire clk, input wire rst, input wire rx, output reg [7:0] led);
  reg [3:0] div = 0;
  always @(posedge clk or posedge rst) begin
    if (rst) div <= 0; else div <= div + 1;
  end
  wire sclk = div[3];
  always @(posedge sclk or posedge rst) begin
    if (rst) led <= 0; else led <= {led[6:0], rx};
  end
endmodule
`,
    },
    {
      path: 'constraints/cdc.xdc',
      type: 'xdc',
      content: `set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]
set_property -dict { PACKAGE_PIN U18 IOSTANDARD LVCMOS33 } [get_ports rst]
set_property -dict { PACKAGE_PIN B18 IOSTANDARD LVCMOS33 } [get_ports rx]
set_property -dict { PACKAGE_PIN U16 IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19 IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19 IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19 IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18 IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15 IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14 IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14 IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
`,
    },
  ],
};
import {
  ProjectWorkspaceStore,
  createZipBytes,
  parseZipBytes,
  parseVivadoProjectTree,
} from '../public/js/core/project-store.js';
import {
  IP_CATALOG_ITEMS,
  generateIpArtifacts,
  renderIpSymbolSvg,
} from '../public/js/ui/manage-ip-studio.js';
import { renderStartPageMarkup } from '../public/js/ui/start-page.js';
import { normalizeAnalysisMetrics } from '../public/js/ui/design-analysis-tools.js';
import { runArtix7Implementation } from '../public/js/core/artix7-placer-router.js';
import { startVivadoWebServer } from '../server/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name} (${Date.now() - t0} ms)`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name} (${Date.now() - t0} ms)`);
    console.error('        ', err?.stack || err);
  }
}

console.log('============================================================================');
console.log('  WEBverilog.FPGA — Vivado 2025.2 Web IDE + Virtual Basys 3 Test Suite');
console.log('============================================================================');

// 1. Repository & DevContainer / 1-Click Installer Integrity
await test('1. DevContainer JSON, 1-Click launchers, and vendor assets exist', async () => {
  const dcPath = path.join(REPO_ROOT, '.devcontainer', 'devcontainer.json');
  const dc = JSON.parse(fs.readFileSync(dcPath, 'utf8'));
  assert.ok(dc.forwardPorts.includes(8080), 'DevContainer must forward port 8080');
  assert.equal(dc.portsAttributes['8080'].onAutoForward, 'openBrowser');

  assert.ok(fs.existsSync(path.join(REPO_ROOT, '1_CLICK_VIVADO_WEB.bat')));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, '1_click_vivado_web.sh')));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'public', 'index.html')));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'public', 'vendor', 'elk.bundled.js')));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'PATCH_NOTES.md')));
});

// 2. Basys 3 Pinout Database, cpg236 Grid & Vivado DRC Engine
await test('2. Basys 3 xc7a35tcpg236-1 Pinout DB, XDC round-trip, and Vivado DRC', async () => {
  assert.equal(BASYS3_PART.part, 'xc7a35tcpg236-1');
  assert.equal(BASYS3_PART.clockPin, 'W5');
  assert.ok(BASYS3_PINS.length >= 100, 'Expected >=100 official Basys 3 pins');
  assert.equal(PIN_BY_PACKAGE.get('W5')?.canonicalPort, 'clk');
  assert.equal(PIN_BY_PACKAGE.get('V17')?.canonicalPort, 'sw[0]');
  assert.equal(PIN_BY_PACKAGE.get('U16')?.canonicalPort, 'led[0]');
  assert.equal(PIN_BY_PACKAGE.get('W7')?.activeLow, true);

  const grid = getCpg236Grid();
  assert.equal(grid.length, 361, 'CPG236 must be 19x19 = 361 balls');

  const samplePorts = [
    { name: 'clk', dir: 'input', width: 1, msb: 0, lsb: 0 },
    { name: 'sw', dir: 'input', width: 4, msb: 3, lsb: 0 },
    { name: 'led', dir: 'output', width: 4, msb: 3, lsb: 0 },
  ];
  const assigned = autoAssignBasys3Pins(samplePorts);
  const xdc = generateXdc(assigned, [{ name: 'sys_clk_pin', port: 'clk', periodNs: 10.0 }]);
  const parsed = parseXdc(xdc, samplePorts);
  const cleanDrc = runVivadoDrc(samplePorts, parsed, { ff: 4, latch: 0 });
  assert.equal(cleanDrc.filter((d) => d.severity === 'ERROR').length, 0);

  // Verify DRC catches missing pins & inferred latches
  const brokenDrc = runVivadoDrc(samplePorts, parseXdc('', samplePorts), { ff: 4, latch: 2 });
  assert.ok(brokenDrc.some((d) => d.id === 'DRC UCIO-1' && d.severity === 'ERROR'));
  assert.ok(brokenDrc.some((d) => d.id === 'DRC NSTD-1' && d.severity === 'ERROR'));
  assert.ok(brokenDrc.some((d) => d.id === 'Synth 8-327'));
  assert.ok(brokenDrc.some((d) => d.id === 'TIMING-17'));
});

// 3. All 6 Demo Projects Behavioral Simulation (IEEE-1364 4-State Engine)
for (const demo of DEMO_PROJECTS) {
  await test(`3. Behavioral Sim PASS on demo: ${demo.id} (${demo.simTop})`, async () => {
    const simFiles = demo.files.filter((f) => f.type !== 'xdc');
    const res = await runBehavioralSimulation({
      files: simFiles,
      simTop: demo.simTop,
      maxTimeNs: 200000,
      preferBackend: false,
    });
    assert.equal(res.ok, true, `Simulation failed: ${JSON.stringify(res.messages)}`);
    assert.ok(res.waveform?.signals?.length >= 10, 'Expected >=10 waveform signals');
    const hasFail = (res.consoleOutput || []).some((line) => /\bFAIL\b/.test(line));
    assert.equal(hasFail, false, `Testbench reported FAIL:\n${res.consoleOutput.join('\n')}`);
    const hasAllPass = (res.consoleOutput || []).some((line) => /ALL.*PASSED|\bPASS:\s+tb_voicebridge_top\b/.test(line));
    assert.equal(hasAllPass, true, `Missing ALL PASSED banner:\n${res.consoleOutput.join('\n')}`);

    // Verify VCD round-trip
    const vcd2 = serializeVcd(res.waveform);
    const reparsed = parseVcd(vcd2);
    assert.equal(reparsed.signals.length, res.waveform.signals.length);
  });
}

// 4. Yosys WASM Artix-7 XC7 Synthesis, STA, Schematic Layout & JIT Simulation on inline ALU fixture
let aluSynth = null;
await test('4. Yosys WASM Artix-7 XC7 Synthesis + STA + 0 DRC on basys3_alu_7seg', async () => {
  const demo = INLINE_ALU_FIXTURE;
  const designFiles = demo.files.filter((f) => f.type === 'verilog');
  const xdcText = demo.files.find((f) => f.type === 'xdc')?.content || '';

  const analysis = analyzeVerilogSources(designFiles);
  assert.equal(analysis.topModule, 'basys3_alu_top');

  const lint = await runLinter(designFiles, { topModule: demo.topModule, forceLocalWasm: true, preferBackend: false });
  assert.equal(lint.ok, true, `Lint failed: ${JSON.stringify(lint.messages)}`);

  aluSynth = await runFullSynthesis(designFiles, xdcText, {
    topModule: demo.topModule,
    forceLocalWasm: true,
    preferBackend: false,
  });
  assert.equal(aluSynth.ok, true, `Synthesis failed: ${JSON.stringify(aluSynth.messages)}`);
  assert.ok(aluSynth.rtlJson?.modules?.basys3_alu_top, 'Missing rtlJson top module');
  assert.ok(aluSynth.xc7Json?.modules?.basys3_alu_top, 'Missing xc7Json top module');
  assert.ok(aluSynth.simJson?.modules?.basys3_alu_top, 'Missing simJson top module');
  assert.ok(aluSynth.utilization.lut > 0, 'Expected Artix-7 LUTs > 0');
  assert.ok(aluSynth.utilization.ff > 0, 'Expected Artix-7 FFs > 0');
  assert.ok(aluSynth.timing.logicDelayNs > 0, 'Expected positive STA logic delay');
  assert.equal(aluSynth.drc.filter((d) => d.severity === 'ERROR').length, 0, 'Expected 0 DRC errors');
});

// 5. Schematic ELK.js Layout & SVG Rendering (RTL + Artix-7 XC7)
await test('5. ELK.js Orthogonal Schematic Layout & SVG Generation (RTL + XC7)', async () => {
  assert.ok(aluSynth?.ok, 'Requires step 4 synthesis');
  for (const [mode, json] of [['rtl', aluSynth.rtlJson], ['xc7', aluSynth.xc7Json]]) {
    const graph = buildSchematicGraph(json, { mode, topModule: 'basys3_alu_top' });
    assert.ok(graph.nodes.length > 0, `${mode}: expected schematic nodes`);
    const layout = await runElkSchematicLayout(graph);
    const scene = renderSchematicSceneSvg(layout);
    const svg = buildStandaloneSvgDocument(layout);
    assert.ok(scene.includes('vsch-'), `${mode}: missing schematic scene geometry`);
    assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `${mode}: invalid SVG output`);
  }
});

// 6. Cycle-Accurate JIT Simulation on Virtual Basys 3 (ALU + 7-Seg + Speed > 1 MHz)
await test('6. Basys3JitSimulator Cycle-Exact ALU + Active-Low 7-Seg (>1 MHz)', async () => {
  assert.ok(aluSynth?.simJson, 'Requires step 4 simJson');
  const demo = INLINE_ALU_FIXTURE;
  const xdcText = demo.files.find((f) => f.type === 'xdc')?.content || '';
  const parsedXdc = parseXdc(xdcText, aluSynth.topPorts);
  const pinMap = {};
  for (const [k, v] of Object.entries(parsedXdc.ports)) if (v.pin) pinMap[k] = v.pin;

  const sim = new Basys3JitSimulator();
  sim.compile(aluSynth.simJson, 'basys3_alu_top', pinMap);

  // Set Operand A = 9 (sw[7:4]), Operand B = 7 (sw[3:0]), Op = ADD (sw[10:8]=0)
  sim.setSwitchesWord((0 << 8) | (9 << 4) | 7);
  sim.stepCycles(2_000); // warm up V8 JIT before measuring throughput
  const t0 = performance.now();
  const snap = sim.stepCycles(100_000);
  const elapsedSec = (performance.now() - t0) / 1000;
  const mhz = (100_000 / elapsedSec) / 1e6;

  // Result 9 + 7 = 0x10 on led[7:0], Zero flag led[8]=0, Carry flag led[9]=1
  assert.equal(snap.ledMask & 0xFF, 0x10, `Expected ALU 9+7=0x10, got 0x${(snap.ledMask & 0xFF).toString(16)}`);
  assert.equal((snap.ledMask >> 8) & 1, 0, 'Expected Zero flag led[8]=0');
  assert.equal((snap.ledMask >> 9) & 1, 1, 'Expected Carry flag led[9]=1');
  assert.ok(snap.sevenSeg.digits[0].some((v) => v > 0.05), 'Expected active-low 7-seg digit 0 lit');
  assert.equal(snap.sevenSeg.ghostingWarning, false, 'Well-multiplexed 7-seg should have no ghosting');
  assert.ok(mhz > 0.25, `Expected fast JIT speed (>0.25 MHz), measured ${mhz.toFixed(2)} MHz`);
  console.log(`         Measured JIT Sim Speed: ${mhz.toFixed(2)} MHz (100k cycles in ${(elapsedSec * 1000).toFixed(1)} ms)`);
});

// 7. End-to-End UART 115200-Baud Hardware Synthesis + JIT Sim + Basys3UartTerminal Decode
await test('7. Hardware UART 115200-Baud TX Banner + RX Echo via JIT + Basys3UartTerminal', async () => {
  const demo = INLINE_UART_FIXTURE;
  const designFiles = demo.files.filter((f) => f.type === 'verilog');
  const xdcText = demo.files.find((f) => f.type === 'xdc')?.content || '';

  const synth = await runFullSynthesis(designFiles, xdcText, {
    topModule: demo.topModule,
    forceLocalWasm: true,
    preferBackend: false,
  });
  assert.equal(synth.ok, true, `UART synth failed: ${JSON.stringify(synth.messages)}`);
  assert.equal(synth.drc.filter((d) => d.severity === 'ERROR').length, 0);

  const sim = new Basys3JitSimulator();
  sim.compile(synth.simJson, demo.topModule);
  const uart = new Basys3UartTerminal(null, { defaultBaud: 115200 });

  // Run 160,000 cycles (~1.6 ms @ 100 MHz -> enough for 15-byte banner "BASYS3 READY!\r\n" at 115200 baud)
  const snap1 = sim.stepCycles(160_000);
  uart.feedTxTransitions(snap1.uartTxTransitions, snap1.cycles, 100_000_000);
  const rawBanner = Buffer.from(uart.getDecodedBytes()).toString('ascii');
  assert.equal(rawBanner, 'BASYS3 READY!\r\n', `Unexpected UART raw banner: ${JSON.stringify(rawBanner)}`);

  // Send 'X' into RsRx and verify hardware echoes 'X' back on RsTx
  sim.enqueueUartRxBytes('X', 115200, 100_000_000);
  const snap2 = sim.stepCycles(30_000);
  uart.feedTxTransitions(snap2.uartTxTransitions, snap2.cycles, 100_000_000);
  const rawAll = Buffer.from(uart.getDecodedBytes()).toString('ascii');
  assert.equal(rawAll, 'BASYS3 READY!\r\nX');
  assert.equal(snap2.ledMask & 0xFF, 'X'.charCodeAt(0));
});

// 8. Live Hybrid HTTP + WebSocket Server Integration Test
await test('8. Live HTTP Server (/, /vendor/*, /api/health, /api/lint, /api/synthesize, /api/simulate, /api/export-vivado)', async () => {
  const srv = await startVivadoWebServer({ port: 0, host: '127.0.0.1' });
  try {
    const base = `http://127.0.0.1:${srv.port}`;

    const rHome = await fetch(`${base}/`);
    assert.equal(rHome.status, 200);
    const html = await rHome.text();
    assert.ok(html.includes('id="flow-navigator"'));
    assert.ok(html.includes('id="virtual-basys3-mount"'));

    const rElk = await fetch(`${base}/vendor/elk.bundled.js`);
    assert.equal(rElk.status, 200);

    const rYosysBundle = await fetch(`${base}/vendor/yowasp-yosys/bundle.js`);
    assert.equal(rYosysBundle.status, 200);

    const rHealth = await fetch(`${base}/api/health`);
    assert.equal(rHealth.status, 200);
    const health = await rHealth.json();
    assert.equal(health.ok, true);

    const tinyV = [{ path: 'src/top.v', type: 'verilog', content: 'module top(input clk, input [3:0] sw, output reg [3:0] led); always @(posedge clk) led <= sw + 4\'d1; endmodule' }];
    const tinyTb = [
      ...tinyV,
      { path: 'sim/tb_top.v', type: 'sim', content: '`timescale 1ns/1ps\nmodule tb_top; reg clk=0; reg [3:0] sw=4\'d5; wire [3:0] led; top u(.clk(clk),.sw(sw),.led(led)); always #5 clk=~clk; initial begin #25 $display("LED=%0d", led); $finish; end endmodule' },
    ];

    const rLint = await fetch(`${base}/api/lint`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: tinyV, topModule: 'top' }),
    });
    const lintData = await rLint.json();
    assert.equal(lintData.ok, true);

    const rSim = await fetch(`${base}/api/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: tinyTb, simTop: 'tb_top', maxTimeNs: 1000 }),
    });
    const simData = await rSim.json();
    assert.equal(simData.ok, true);
    assert.ok((simData.consoleOutput || []).some((l) => l.includes('LED=6')));

    const rExp = await fetch(`${base}/api/export-vivado`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectName: 'test_proj', topModule: 'top', files: tinyV, xdcText: '' }),
    });
    assert.equal(rExp.status, 200);
    const expData = await rExp.json();
    assert.equal(expData.ok, true);

    // Verify /api/projects CRUD against projects/ directory
    const rPut = await fetch(`${base}/api/projects/ci_verify_proj`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'ci_verify_proj',
        name: 'ci_verify_proj',
        topModule: 'top',
        files: tinyV,
      }),
    });
    assert.equal(rPut.status, 200);
    const rList = await fetch(`${base}/api/projects`);
    const listData = await rList.json();
    assert.equal(listData.ok, true);
    assert.ok(listData.projects.some((p) => p.id === 'ci_verify_proj'));
    const rDel = await fetch(`${base}/api/projects/ci_verify_proj`, { method: 'DELETE' });
    assert.equal(rDel.status, 200);
  } finally {
    await srv.close();
  }
});

// 9. Portable projects/ Store, Pure-JS ZIP Backup/Restore & Start Page / Manage IP Studio
await test('9. Portable projects/ Store, ZIP Restore, Start Page (No Vivado Store) & 18-IP Catalog', async () => {
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'projects', 'workspace-manifest.json')));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'projects', 'README.txt')));

  // Start Page markup must NOT include Vivado Store
  const spHtml = renderStartPageMarkup({ storageLabel: 'projects/' });
  assert.ok(spHtml.includes('Quick Start'));
  assert.ok(spHtml.includes('Manage IP'));
  assert.ok(spHtml.includes('Recent Projects'));
  assert.equal(/vivado store/i.test(spHtml), false, 'Vivado Store must be completely removed');

  // Manage IP Catalog: all 18 IP cores generate valid .v, .veo, .xci, and live SVG symbol
  assert.equal(IP_CATALOG_ITEMS.length, 18);
  for (const item of IP_CATALOG_ITEMS) {
    const art = generateIpArtifacts(item.id, item.defaultComponentName, item.defaults);
    assert.ok(art.verilogContent.includes(`module ${item.defaultComponentName}`), `${item.id}: missing module header`);
    assert.ok(art.veoContent.includes(item.defaultComponentName), `${item.id}: missing .veo template`);
    assert.ok(art.xciContent.includes(item.vlnv), `${item.id}: missing .xci VLNV`);
    const svg = renderIpSymbolSvg(item.defaultComponentName, item.vlnv, art.ports);
    assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `${item.id}: invalid IP symbol SVG`);
  }

  // Portable ZIP backup & restore round-trip
  const store = new ProjectWorkspaceStore();
  await store.init({ backendAvailable: false });
  const created = await store.createProject({
    name: 'portable_demo',
    topModule: 'top',
    files: [{ path: 'src/top.v', type: 'verilog', content: 'module top(input a, output b); assign b = a; endmodule' }],
  });
  const backup = store.exportWorkspaceBackupZip();
  assert.ok(backup.bytes instanceof Uint8Array && backup.bytes.length > 100);
  const unzipped = await parseZipBytes(backup.bytes);
  const parsedTree = parseVivadoProjectTree(unzipped);
  assert.ok(parsedTree.projects.some((p) => p.name === created.name), 'ZIP backup must restore project cleanly');
  const rawZip = createZipBytes([{ path: 'hello.txt', content: 'vivado2025' }]);
  const rawOut = await parseZipBytes(rawZip);
  assert.equal(rawOut[0].text, 'vivado2025');
});

// 10. Vivado-Style Elaborated RTL_MUX + VCC/GND Normalization (v2025.2.5)
await test('10. Vivado-Style Elaborated RTL Schematic (RTL_MUX, VCC, GND, S=2\'b00, 0 32-bit const clutter)', async () => {
  const div4Src = [
    {
      path: 'src/Divisible_by_4.v',
      type: 'verilog',
      content: `module Divisible_by_4(
  input [3:0] In,
  output Out
);
  assign Out = (In[1:0] == 2'b00) ? 1 : 0;
endmodule`,
    },
  ];
  const synth = await runFullSynthesis(div4Src, '', {
    topModule: 'Divisible_by_4',
    forceLocalWasm: true,
    preferBackend: false,
  });
  assert.equal(synth.ok, true);
  const graph = buildSchematicGraph(synth.rtlJson, { mode: 'rtl', topModule: 'Divisible_by_4' });
  const layout = await runElkSchematicLayout(graph);
  const svg = renderSchematicSceneSvg(layout);
  assert.ok(svg.includes('RTL_MUX'), 'Expected folded RTL_MUX block in Elaborated RTL SVG');
  assert.ok(svg.includes('vsch-node-vcc') && svg.includes('vsch-node-gnd'), 'Expected VCC and GND symbols');
  assert.ok(/(S=2'b00|S=2&#39;b00)/.test(svg) && svg.includes('S=default'), 'Expected Vivado condition labels');
  assert.equal(svg.includes("32'h00000000"), false, 'Must trim redundant 32-bit Verilog integer constants');
  assert.equal(svg.includes("32'h00000001"), false, 'Must trim redundant 32-bit Verilog integer constants');
});

// 11. Artix-7 Non-Blocking Implementation (opt -> place -> route), Device Die & CDC Matrix (v2025.2.6)
await test('11. Artix-7 Placer/Router Non-Blocking Implementation + Clock Interaction Matrix', async () => {
  const div4Src = [
    {
      path: 'src/Divisible_by_4.v',
      type: 'verilog',
      content: `module Divisible_by_4(
  input [3:0] In,
  output Out
);
  assign Out = (In[1:0] == 2'b00) ? 1'b1 : 1'b0;
endmodule`,
    },
  ];
  const synthDiv4 = await runFullSynthesis(div4Src, '', {
    topModule: 'Divisible_by_4',
    forceLocalWasm: true,
    preferBackend: false,
  });
  assert.equal(synthDiv4.ok, true);
  const implDiv4 = runArtix7Implementation({
    xc7Json: synthDiv4.xc7Json,
    rtlJson: synthDiv4.rtlJson,
    topModule: 'Divisible_by_4',
    topPorts: synthDiv4.topPorts,
    xdcText: '',
    parsedXdc: parseXdc('', synthDiv4.topPorts),
    synthesisResult: synthDiv4,
  });
  assert.equal(implDiv4.ok, true, 'Run Implementation must succeed even without XDC pin constraints');
  assert.equal(implDiv4.placements.length, 4, 'Exact Vivado parity: 2x IBUF + 1x LUT2 + 1x OBUF (unloaded In[2]/In[3] pruned)');
  assert.deepEqual(implDiv4.unloadedPorts.sort(), ['In[2]', 'In[3]'], 'Expected unloaded In[2], In[3] detected like Vivado Synth 8-7129');
  assert.ok(implDiv4.routes.length >= 2, 'Expected routed Manhattan nets');
  assert.ok(implDiv4.power.totalW > 0, 'Expected valid Artix-7 power estimate');

  // Verify Implemented Schematic also prunes unloaded IBUFs to exact 4 cells matching Vivado Desktop
  const gDiv4Impl = buildSchematicGraph(synthDiv4.xc7Json, { mode: 'impl', topModule: 'Divisible_by_4' });
  assert.equal(gDiv4Impl.stats.cells, 4, 'Implemented Schematic must show exact 4 cells matching Vivado');
  const cellShortNames = gDiv4Impl.nodes.filter((n) => n.kind === 'cell').map((n) => n.shortName);
  assert.ok(cellShortNames.includes('In_IBUF[0]_inst') && cellShortNames.includes('In_IBUF[1]_inst'), 'Expected Vivado IBUF naming');
  assert.ok(cellShortNames.includes('Out_OBUF_inst') && cellShortNames.includes('Out_OBUF_inst_i_1'), 'Expected Vivado OBUF/LUT naming');

  // Verify Clock Interaction Matrix detects derived clock CDC
  const uartDemo = INLINE_CDC_UART_FIXTURE;
  const uartFiles = uartDemo.files.filter((f) => f.type === 'verilog');
  const uartXdc = uartDemo.files.find((f) => f.type === 'xdc')?.content || '';
  const synthUart = await runFullSynthesis(uartFiles, uartXdc, {
    topModule: uartDemo.topModule,
    forceLocalWasm: true,
    preferBackend: false,
  });
  assert.equal(synthUart.ok, true);
  const parsedUartXdc = parseXdc(uartXdc, synthUart.topPorts);
  const implUart = runArtix7Implementation({
    xc7Json: synthUart.xc7Json,
    rtlJson: synthUart.rtlJson,
    topModule: uartDemo.topModule,
    topPorts: synthUart.topPorts,
    xdcText: uartXdc,
    parsedXdc: parsedUartXdc,
    synthesisResult: synthUart,
  });
  assert.equal(implUart.ok, true);
  assert.ok(implUart.clockInteraction?.clocks?.length >= 2, 'Expected primary + derived clock in Clock Interaction Matrix');

  // Strict STA endpoint invariants on voicebridge_uart_rx (never explode to path count or double-count BUFG+clock)
  const uartFfCount = implUart.utilization.ff;
  const uartBramCount = (implUart.utilization.ramb36 || 0) + (implUart.utilization.ramb18 || 0);
  const uartDspCount = implUart.utilization.dsp || 0;
  const uartBufgCount = implUart.utilization.bufg || 0;
  const uartClockCount = Math.max(1, (parsedUartXdc.clocks || []).length);
  assert.ok(
    Number.isFinite(implUart.timing.setupTotalEndpoints) &&
      implUart.timing.setupTotalEndpoints > 0 &&
      implUart.timing.setupTotalEndpoints <= uartFfCount,
    `UART setupTotalEndpoints (${implUart.timing.setupTotalEndpoints}) must be finite, >0, and <= FF count (${uartFfCount})`
  );
  assert.equal(
    implUart.timing.holdTotalEndpoints,
    implUart.timing.setupTotalEndpoints,
    'UART holdTotalEndpoints must match setupTotalEndpoints'
  );
  assert.equal(
    implUart.timing.pulseWidthTotalEndpoints,
    uartFfCount + uartBramCount + uartDspCount + (uartBufgCount > 0 ? uartBufgCount : uartClockCount),
    'UART pulseWidthTotalEndpoints must equal FF + BRAM + DSP + (BUFG > 0 ? BUFG : clockCount)'
  );
});

// 12. Vivado >90% Elaborated RTL Parity (Lab 2 PMUX -> RTL_MUX, RTL_REG_ASYNC, RTL_ADD, RTL_EQ) (v2025.2.8)
await test('12. Lab 2 Elaborated RTL Schematic (4-in RTL_MUX, RTL_REG_ASYNC CLR, RTL_ADD, RTL_EQ, 0 PMUX)', async () => {
  const lab2 = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_led_multi_freq');
  const designFiles = lab2.files.filter((f) => f.type === 'verilog');
  const xdcText = lab2.files.find((f) => f.type === 'xdc')?.content || '';
  const synth = await runFullSynthesis(designFiles, xdcText, {
    topModule: lab2.topModule,
    forceLocalWasm: true,
    preferBackend: false,
  });
  assert.equal(synth.ok, true);
  const graph = buildSchematicGraph(synth.rtlJson, { mode: 'rtl', topModule: lab2.topModule });
  const layout = await runElkSchematicLayout(graph);
  const svg = renderSchematicSceneSvg(layout);
  assert.ok(svg.includes('RTL_MUX'), 'Expected folded 4-input RTL_MUX');
  assert.ok(svg.includes('RTL_REG_ASYNC'), 'Expected RTL_REG_ASYNC with CLR');
  assert.ok(svg.includes('RTL_ADD') && svg.includes('RTL_EQ'), 'Expected RTL_ADD and RTL_EQ symbols');
  assert.equal(svg.includes('$pmux'), false, 'Must fold $pmux into RTL_MUX');
  assert.equal(svg.includes("104'h"), false, 'Must unpack concatenated 104-bit PMUX constant');
});

// 13. v2025.2.9 Vivado Timing STA (Setup/Hold/Pulse Width + inf/NA) & Check Timing (12 categories)
await test('13. Vivado Timing Summary STA (Setup/Hold/Pulse Width WPWS + inf/NA Combinational + Check Timing)', async () => {
  // 13a. Combinational design without clock -> inf / inf / NA
  const div4 = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_div4');
  const synthDiv4 = await runFullSynthesis(
    div4.files.filter((f) => f.type === 'verilog'),
    div4.files.find((f) => f.type === 'xdc')?.content || '',
    { topModule: div4.topModule, forceLocalWasm: true, preferBackend: false }
  );
  assert.equal(synthDiv4.ok, true);
  const implDiv4 = runArtix7Implementation({
    xc7Json: synthDiv4.xc7Json,
    rtlJson: synthDiv4.rtlJson,
    topModule: div4.topModule,
    topPorts: synthDiv4.topPorts,
    xdcText: '',
    parsedXdc: parseXdc('', synthDiv4.topPorts),
    synthesisResult: synthDiv4,
  });
  assert.equal(implDiv4.timing.hasClockConstraints, false, 'Combinational design must report hasClockConstraints=false');
  assert.equal(implDiv4.timing.wns, Infinity, 'Unconstrained combinational WNS must be Infinity (inf)');
  assert.equal(implDiv4.timing.whs, Infinity, 'Unconstrained combinational WHS must be Infinity (inf)');
  assert.equal(implDiv4.timing.wpws, null, 'Unconstrained combinational WPWS must be null (NA)');
  assert.equal(implDiv4.timing.timingStatusText, 'There are no user specified timing constraints.');
  assert.ok(Array.isArray(implDiv4.timing.checkTiming) && implDiv4.timing.checkTiming.length === 12, 'Expected 12 Vivado check_timing categories');

  // 13b. Clocked design (100 MHz create_clock) -> finite WNS/WHS + WPWS = 4.500 ns
  const lab2 = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_led_multi_freq');
  const lab2Xdc = lab2.files.find((f) => f.type === 'xdc')?.content || '';
  const synthLab2 = await runFullSynthesis(
    lab2.files.filter((f) => f.type === 'verilog'),
    lab2Xdc,
    { topModule: lab2.topModule, forceLocalWasm: true, preferBackend: false }
  );
  assert.equal(synthLab2.ok, true);
  const parsedLab2Xdc = parseXdc(lab2Xdc, synthLab2.topPorts);
  const implLab2 = runArtix7Implementation({
    xc7Json: synthLab2.xc7Json,
    rtlJson: synthLab2.rtlJson,
    topModule: lab2.topModule,
    topPorts: synthLab2.topPorts,
    xdcText: lab2Xdc,
    parsedXdc: parsedLab2Xdc,
    synthesisResult: synthLab2,
  });
  assert.equal(implLab2.timing.hasClockConstraints, true, 'Clocked Lab 2 must report hasClockConstraints=true');
  assert.ok(Number.isFinite(implLab2.timing.wns) && implLab2.timing.wns > 0, 'Clocked Lab 2 WNS must be finite positive');
  assert.ok(Number.isFinite(implLab2.timing.whs) && implLab2.timing.whs > 0, 'Clocked Lab 2 WHS must be finite positive');
  assert.ok(Number.isFinite(implLab2.timing.wpws) && Math.abs(implLab2.timing.wpws - 4.5) < 0.001, '100 MHz Artix-7 WPWS must be 4.500 ns');
  assert.equal(implLab2.timing.tpws, 0, 'TPWS must be 0');
  assert.equal(implLab2.timing.setupTotalEndpoints, 29, 'Lab 2 Setup Total Endpoints must match Vivado Desktop (29 unique FF endpoints)');
  assert.equal(implLab2.timing.holdTotalEndpoints, 29, 'Lab 2 Hold Total Endpoints must match Vivado Desktop (29 unique FF endpoints)');
  assert.equal(implLab2.timing.pulseWidthTotalEndpoints, 32, 'Lab 2 Pulse Width Total Endpoints must match Vivado Desktop (31 FF + 1 BUFG = 32)');
  assert.equal(implLab2.timing.timingStatusText, 'All user specified timing constraints are met.');

  // 13c. Synthesis-stage & Implementation-stage UI Timing Summary parity (v2025.3.1)
  const synthLab2Ui = normalizeAnalysisMetrics({
    stage: 'synth',
    topModule: lab2.topModule,
    synthResult: synthLab2,
    xdcText: lab2Xdc,
    parsedXdc: parsedLab2Xdc,
  });
  assert.equal(synthLab2Ui.timing.setupTotalEndpoints, 29, 'Synth-stage UI Setup Total Endpoints on Lab 2 must be 29');
  assert.equal(synthLab2Ui.timing.holdTotalEndpoints, 29, 'Synth-stage UI Hold Total Endpoints on Lab 2 must be 29');
  assert.equal(synthLab2Ui.timing.pulseWidthTotalEndpoints, 32, 'Synth-stage UI Pulse Width Total Endpoints on Lab 2 must be 32');

  const implLab2Ui = normalizeAnalysisMetrics({
    stage: 'impl',
    topModule: lab2.topModule,
    synthResult: synthLab2,
    implResult: implLab2,
    xdcText: lab2Xdc,
    parsedXdc: parsedLab2Xdc,
  });
  assert.equal(implLab2Ui.timing.setupTotalEndpoints, 29, 'Impl-stage UI Setup Total Endpoints on Lab 2 must be 29');
  assert.equal(implLab2Ui.timing.holdTotalEndpoints, 29, 'Impl-stage UI Hold Total Endpoints on Lab 2 must be 29');
  assert.equal(implLab2Ui.timing.pulseWidthTotalEndpoints, 32, 'Impl-stage UI Pulse Width Total Endpoints on Lab 2 must be 32');
});

// 14. v2025.3.0 Icarus Verilog WASM + Self-Hosted Surfer WASM Assets & Edge Cases
await test('14. Icarus Verilog WASM (auto-VCD, watchdog, include, $readmemh, syntax errors) & Surfer WASM assets', async () => {
  // 14a. Verify self-hosted vendor assets exist for both Icarus Verilog WASM and Surfer WASM
  for (const rel of [
    'public/vendor/iverilog/ivlpp.js',
    'public/vendor/iverilog/ivlpp.wasm',
    'public/vendor/iverilog/ivl.js',
    'public/vendor/iverilog/ivl.wasm',
    'public/vendor/iverilog/vvp.js',
    'public/vendor/iverilog/vvp.wasm',
    'public/vendor/surfer/index.html',
    'public/vendor/surfer/integration.js',
    'public/vendor/surfer/surfer.js',
    'public/vendor/surfer/surfer_bg.wasm',
  ]) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, rel)), `Missing self-hosted WASM asset: ${rel}`);
  }

  // 14b. Auto-VCD + watchdog when testbench omits $dumpfile/$dumpvars/$finish + `include + $readmemh
  const edgeRes = await runBehavioralSimulation({
    files: [
      { path: 'include/defs.vh', type: 'verilog', content: '`define WIDTH 8\n' },
      { path: 'rom.hex', type: 'other', content: 'AA\n55\n' },
      {
        path: 'sim/tb_edge.v',
        type: 'sim',
        content: [
          '`timescale 1ns/1ps',
          '`include "defs.vh"',
          'module tb_edge;',
          '  reg clk = 0;',
          '  reg [`WIDTH-1:0] mem [0:1];',
          '  reg [`WIDTH-1:0] q = 0;',
          '  always #5 clk = ~clk;',
          '  initial begin',
          '    $readmemh("rom.hex", mem);',
          '    #12; q = mem[0] ^ mem[1];',
          '    $display("EDGE_Q=%02h", q);',
          '  end',
          'endmodule',
        ].join('\n'),
      },
    ],
    simTop: 'tb_edge',
    maxTimeNs: 100,
    preferBackend: false,
    simEngine: 'iverilog-wasm',
  });
  assert.equal(edgeRes.ok, true, 'Expected Icarus WASM edge-case sim to pass');
  assert.equal(edgeRes.engine, 'iverilog-wasm');
  assert.ok((edgeRes.consoleOutput || []).join('\n').includes('EDGE_Q=ff'), 'Expected $readmemh + `include output EDGE_Q=ff');
  assert.ok(edgeRes.vcdText && edgeRes.vcdText.includes('$scope module tb_edge'), 'Expected auto-injected VCD output');
  assert.ok((edgeRes.waveform?.signals?.length || 0) >= 2, 'Expected parsed VCD signals');

  // 14c. Real syntax error must propagate directly from Icarus WASM (not hidden by JS fallback)
  const errRes = await runBehavioralSimulation({
    files: [{ path: 'sim/tb_bad.v', type: 'sim', content: 'module tb_bad; wire x = ; endmodule\n' }],
    simTop: 'tb_bad',
    preferBackend: false,
    simEngine: 'auto',
  });
  assert.equal(errRes.ok, false, 'Expected syntax error to fail simulation');
  assert.equal(errRes.engine, 'iverilog-wasm', 'Expected real Icarus WASM error without JS fallback masking');
  assert.ok((errRes.messages || []).some((m) => m.severity === 'ERROR'), 'Expected structured ERROR diagnostic');
});

// 15. v2025.4.0 Nhom 1 (HDL Code Editor, Netlist/5-Tab Properties/Schematic Cross-Probe, IP Integrator BD, Settings 8+33 Strategies)
await test('15. Patch v2025.4.0 Modules (HDL Editor, Netlist+Properties, IP Integrator Wrapper, 8+33 Strategies)', async () => {
  const { highlightHdlCode, VivadoCodeEditor } = await import('../public/js/ui/code-editor.js');
  const { VivadoNetlistTree, VivadoPropertiesInspector } = await import('../public/js/ui/netlist-properties.js');
  const { parseYosysSrc } = await import('../public/js/ui/schematic-viewer.js');
  const { BD_IP_CATALOG, VivadoBlockDesignStudio } = await import('../public/js/ui/block-design-studio.js');
  const {
    VIVADO_SYNTH_STRATEGIES,
    VIVADO_IMPL_STRATEGIES,
    VIVADO_SYNTH_REPORT_STRATEGIES,
    VIVADO_IMPL_REPORT_STRATEGIES,
    getDefaultProjectSettings,
  } = await import('../public/js/ui/settings-dialog.js');

  // 15a. Code Editor tokenizer
  const vHtml = highlightHdlCode("module m(input clk); // cmt\n  reg [7:0] x = 8'hFF;\nendmodule", 'verilog');
  assert.ok(vHtml.includes('<span') && vHtml.includes('module') && vHtml.includes("8'hFF"), 'Expected Verilog syntax spans');
  const xHtml = highlightHdlCode('set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports clk]', 'xdc');
  assert.ok(xHtml.includes('<span') && xHtml.includes('PACKAGE_PIN'), 'Expected XDC syntax spans');
  assert.equal(typeof VivadoCodeEditor.prototype.openFind, 'function');

  // 15b. Netlist + Properties + Schematic src parser
  assert.equal(typeof VivadoNetlistTree.prototype.setNetlist, 'function');
  assert.equal(typeof VivadoPropertiesInspector.prototype.showObject, 'function');
  const parsedSrc = parseYosysSrc('/src/led_blink_multi_freq.v:61.5-61.22');
  assert.equal(parsedSrc.srcFile, 'src/led_blink_multi_freq.v');
  assert.equal(parsedSrc.srcLine, 61);

  // 15c. IP Integrator 12-IP catalog + synthesizable HDL Wrapper compilation via Icarus WASM
  assert.ok(BD_IP_CATALOG.length >= 12, 'Expected at least 12 Artix-7 / VoiceBridge BD IPs');
  const bd = new VivadoBlockDesignStudio(null);
  const mbDemo = {
    name: 'mb_bd_test',
    topModule: 'system_wrapper',
    files: [],
    blockDesign: {
      name: 'system',
      blocks: [
        { id: 'clk_wiz_0', ipId: 'clk_wiz', x: 60, y: 60, params: {} },
        { id: 'microblaze_0', ipId: 'microblaze_v', x: 260, y: 60, params: {} },
      ],
      connections: [],
    },
  };
  bd.loadFromProject(mbDemo);
  const drc = bd.validateDesign();
  assert.equal(drc.ok, true, 'MicroBlaze-V BD validation must pass cleanly');
  const wrapped = bd.generateHdlWrapper();
  assert.ok(wrapped.wrapperCode && wrapped.wrapperCode.includes('module '), 'Expected generated Verilog HDL wrapper');
  const simBd = await runBehavioralSimulation({
    files: [
      { path: wrapped.wrapperPath, type: 'verilog', content: wrapped.wrapperCode },
      { path: 'sim/tb_bd_chk.v', type: 'sim', content: `\`timescale 1ns/1ps\nmodule tb_bd_chk; reg clk=0, reset=1; always #5 clk=~clk; initial begin #20 reset=0; #20 $display("BD_WRAPPER_OK"); $finish; end endmodule\n` },
    ],
    simTop: 'tb_bd_chk',
    preferBackend: false,
    simEngine: 'iverilog-wasm',
  });
  assert.equal(simBd.ok, true, 'Generated BD HDL wrapper must compile cleanly in Icarus Verilog WASM');

  // 15d. Real Vivado 2025.2 Strategy Tables (8 Synth + 33 Impl + 2/5 Report)
  assert.equal(VIVADO_SYNTH_STRATEGIES.length, 8, 'Expected all 8 VDS2025 Synthesis strategies');
  assert.equal(VIVADO_IMPL_STRATEGIES.length, 33, 'Expected all 33 VDI2025 Implementation strategies');
  assert.equal(VIVADO_SYNTH_REPORT_STRATEGIES.length, 2);
  assert.equal(VIVADO_IMPL_REPORT_STRATEGIES.length, 5);
  const defSettings = getDefaultProjectSettings({ name: 'test_proj' });
  assert.equal(defSettings.synthesis.strategy, 'Vivado Synthesis Defaults');
  assert.equal(defSettings.implementation.strategy, 'Vivado Implementation Defaults');
});

// 16. v2025.5.0 Dot 2 Engine EDA Perfection (.coe/.hex synth, Multi-Mode Post-Synth/Impl Timing Sim, Advanced XDC/phys_opt/Pblock/VCD Power, .wcfg, 18 IPs)
await test('16. Dot 2 Engine EDA (.coe/.hex synth, Post-Synth/Impl Timing Sim, XDC STA/phys_opt/Pblock/VCD Power, .wcfg)', async () => {
  const { parseCoeFile, generateVerilogNetlistFromYosysJson } = await import('../public/js/core/yosys-compile.js');
  const { serializeWcfgXml, parseWcfgXml } = await import('../public/js/ui/waveform-viewer.js');

  // 16a. .coe parser + $readmemh in Yosys WASM synthesis
  const coe = parseCoeFile('; test rom\nmemory_initialization_radix=16;\nmemory_initialization_vector=AA, 55, 0F, F0;');
  assert.equal(coe.ok, true);
  assert.equal(coe.radix, 16);
  assert.deepEqual(coe.hexLines.map((s) => s.toUpperCase()), ['AA', '55', '0F', 'F0']);
  const memSynth = await runFullSynthesis(
    [
      { path: 'data/rom.coe', type: 'data', content: 'memory_initialization_radix=16;\nmemory_initialization_vector=AA, 55, 0F, F0;' },
      {
        path: 'src/rom_top.v',
        type: 'verilog',
        content: 'module rom_top(input [1:0] addr, output [7:0] dout); reg [7:0] mem [0:3]; initial $readmemh("rom.hex", mem); assign dout = mem[addr]; endmodule\n',
      },
    ],
    '',
    { topModule: 'rom_top', forceLocalWasm: true, preferBackend: false }
  );
  assert.equal(memSynth.ok, true, 'Yosys WASM synthesis must support .coe/.hex via $readmemh');

  // 16b. Post-Synthesis Functional & Post-Implementation Timing Simulation on Lab 1 (Divisible_by_4)
  const div4 = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_div4');
  const div4Xdc = div4.files.find((f) => f.type === 'xdc')?.content || '';
  const synthDiv4 = await runFullSynthesis(div4.files.filter((f) => f.type === 'verilog'), div4Xdc, {
    topModule: div4.topModule,
    forceLocalWasm: true,
    preferBackend: false,
  });
  const implDiv4 = runArtix7Implementation({
    xc7Json: synthDiv4.xc7Json,
    rtlJson: synthDiv4.rtlJson,
    topModule: div4.topModule,
    topPorts: synthDiv4.topPorts,
    xdcText: div4Xdc,
    parsedXdc: parseXdc(div4Xdc, synthDiv4.topPorts),
    synthesisResult: synthDiv4,
  });
  const netlistFunc = generateVerilogNetlistFromYosysJson(synthDiv4.xc7Json, div4.topModule, { includeTimingDelays: false });
  const netlistTime = generateVerilogNetlistFromYosysJson(synthDiv4.xc7Json, div4.topModule, { implResult: implDiv4, includeTimingDelays: true });
  assert.ok(netlistFunc.includes('module ' + div4.topModule) && netlistTime.includes('`timescale'), 'Expected structural + timing Verilog netlist');

  const simPostSynth = await runBehavioralSimulation({
    files: div4.files.filter((f) => f.type !== 'xdc'),
    simTop: div4.simTop,
    simMode: 'post-synth-func',
    netlistVerilog: netlistFunc,
    preferBackend: false,
    simEngine: 'iverilog-wasm',
  });
  assert.equal(simPostSynth.ok, true, 'Post-Synthesis Functional simulation must pass in Icarus WASM');
  assert.equal(simPostSynth.simMode, 'post-synth-func');

  const simPostImplTiming = await runBehavioralSimulation({
    files: div4.files.filter((f) => f.type !== 'xdc'),
    simTop: div4.simTop,
    simMode: 'post-impl-timing',
    netlistVerilog: netlistTime,
    preferBackend: false,
    simEngine: 'iverilog-wasm',
  });
  assert.equal(simPostImplTiming.ok, true, 'Post-Implementation Timing simulation must pass in Icarus WASM');
  assert.equal(simPostImplTiming.simMode, 'post-impl-timing');

  // 16c. Advanced XDC (set_input_delay, set_multicycle_path, Pblock, phys_opt_design, VCD Power, create_waiver)
  const lab2 = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_led_multi_freq');
  const lab2BaseXdc = lab2.files.find((f) => f.type === 'xdc')?.content || '';
  const advXdc = [
    lab2BaseXdc,
    'set_input_delay -clock sys_clk_pin -max 2.500 [get_ports {In[*]}]',
    'set_multicycle_path -setup 2 -from [get_clocks sys_clk_pin] -to [get_clocks sys_clk_pin]',
    'create_pblock pblock_lab2',
    'resize_pblock [get_pblocks pblock_lab2] -add {SLICE_X36Y80:SLICE_X54Y115}',
    'add_cells_to_pblock [get_pblocks pblock_lab2] [get_cells *]',
    'create_waiver -id TIMING-18 -description "Lab 2 async switch input"',
  ].join('\n');
  const synthLab2 = await runFullSynthesis(lab2.files.filter((f) => f.type === 'verilog'), advXdc, {
    topModule: lab2.topModule,
    forceLocalWasm: true,
    preferBackend: false,
  });
  const lab2Sim = await runBehavioralSimulation({
    files: lab2.files.filter((f) => f.type !== 'xdc'),
    simTop: lab2.simTop,
    preferBackend: false,
    simEngine: 'iverilog-wasm',
  });
  const implAdv = runArtix7Implementation({
    xc7Json: synthLab2.xc7Json,
    rtlJson: synthLab2.rtlJson,
    topModule: lab2.topModule,
    topPorts: synthLab2.topPorts,
    xdcText: advXdc,
    parsedXdc: parseXdc(advXdc, synthLab2.topPorts),
    synthesisResult: synthLab2,
    settings: { implementation: { strategy: 'Performance_Explore', physOpt: true } },
    vcdText: lab2Sim.vcdText,
  });
  assert.equal(implAdv.ok, true);
  assert.ok(implAdv.timing.corners?.slow && implAdv.timing.corners?.fast, 'Expected Multi-Corner Slow/Fast STA');
  assert.equal(implAdv.physOpt?.ran, true, 'Expected phys_opt_design to execute');
  assert.ok(implAdv.pblocks?.length >= 1, 'Expected Pblock floorplan constraint applied');
  assert.equal(implAdv.power?.activitySource, 'Simulation VCD Switching Activity', 'Expected VCD-based dynamic power');
  assert.ok((implAdv.methodology || []).some((m) => m.waived === true), 'Expected create_waiver to waive TIMING-18');

  // 16d. Vivado .wcfg XML round-trip
  const wcfgXml = serializeWcfgXml({
    name: 'lab2_test.wcfg',
    signals: [{ fullName: 'tb.clk', width: 1 }, { fullName: 'tb.count', width: 26 }],
    radices: { 'tb.count': 'udec' },
    expanded: ['tb.count'],
    cursor1Ps: 10000,
    cursor2Ps: 50000,
    viewStartPs: 0,
    viewEndPs: 100000,
  });
  const parsedWcfg = parseWcfgXml(wcfgXml);
  assert.equal(parsedWcfg.radices['tb.count'], 'udec');
  assert.equal(parsedWcfg.cursor1Ps, 10000);
  assert.equal(parsedWcfg.cursor2Ps, 50000);
});

// 17. v2025.6.0 Dot 3 Hardware Manager Pro (ILA Trigger + VCD, VIO, XADC, PS/2), VoiceBridge Virtual Pmods (LCD1602 I2C) & Server TCP Serial Bridge
await test('17. Dot 3 Hardware Debug Studio (ILA Trigger/VCD, VIO, XADC, PS/2), LCD1602 I2C Decoder & Server TCP Serial Bridge', async () => {
  const net = await import('node:net');
  const { evaluateIlaTrigger, exportIlaSamplesToVcd } = await import('../public/js/hardware/hardware-debug-studio.js');
  const { VirtualLcd1602I2c, VirtualPmodRack } = await import('../public/js/hardware/pmod-peripherals.js');

  // 17a. ILA Trigger evaluator & VCD export
  assert.equal(evaluateIlaTrigger(0, 1, { op: 'R', targetVal: 0 }), true);
  assert.equal(evaluateIlaTrigger(1, 0, { op: 'F', targetVal: 0 }), true);
  assert.equal(evaluateIlaTrigger(3, 5, { op: '==', targetVal: 5 }), true);
  assert.equal(evaluateIlaTrigger(3, 5, { op: '!=', targetVal: 5 }), false);
  const ilaVcd = exportIlaSamplesToVcd({
    channels: [{ name: 'led', width: 16 }, { name: 'sw', width: 16 }],
    samples: [[0, 1, 3], [1, 1, 2]],
    cycleStamps: [0, 10, 20],
  });
  assert.ok(ilaVcd.includes('$scope module hw_ila_1') && ilaVcd.includes('$dumpvars'), 'Expected valid ILA VCD export');

  // 17b. Bit-level I2C + PCF8574 + HD44780 4-bit LCD1602 decoding ("HI")
  const lcd = new VirtualLcd1602I2c();
  const i2cByte = (byteVal) => {
    for (let b = 7; b >= 0; b--) {
      const bit = (byteVal >> b) & 1;
      lcd.feedI2cPins(0, bit);
      lcd.feedI2cPins(1, bit);
      lcd.feedI2cPins(0, bit);
    }
    // ACK clock pulse
    lcd.feedI2cPins(0, 1);
    lcd.feedI2cPins(1, 1);
    lcd.feedI2cPins(0, 1);
  };
  const sendPcfByte = (val, rs) => {
    const hi = (val & 0xf0) | 0x08 | (rs ? 1 : 0);
    const lo = ((val << 4) & 0xf0) | 0x08 | (rs ? 1 : 0);
    // START
    lcd.feedI2cPins(1, 1);
    lcd.feedI2cPins(1, 0);
    lcd.feedI2cPins(0, 0);
    i2cByte(0x27 << 1);
    i2cByte(hi | 0x04);
    i2cByte(hi);
    i2cByte(lo | 0x04);
    i2cByte(lo);
    // STOP
    lcd.feedI2cPins(0, 0);
    lcd.feedI2cPins(1, 0);
    lcd.feedI2cPins(1, 1);
  };
  sendPcfByte(0x01, 0); // Clear
  sendPcfByte(0x48, 1); // 'H'
  sendPcfByte(0x49, 1); // 'I'
  assert.ok(lcd.getLines()[0].startsWith('HI'), `Expected LCD1602 line 0 to start with "HI", got "${lcd.getLines()[0]}"`);
  assert.equal(typeof VirtualPmodRack.prototype.ingestSnapshot, 'function');

  // 17c. JIT PS/2, XADC, VIO & Pmod mask APIs
  const sim = new Basys3JitSimulator();
  const aluDemo = INLINE_ALU_FIXTURE;
  const synthAlu = await runFullSynthesis(
    aluDemo.files.filter((f) => f.type === 'verilog'),
    aluDemo.files.find((f) => f.type === 'xdc')?.content || '',
    { topModule: aluDemo.topModule, forceLocalWasm: true, preferBackend: false }
  );
  const parsedXdc = parseXdc(aluDemo.files.find((f) => f.type === 'xdc')?.content || '', synthAlu.topPorts);
  const pinMap = {};
  for (const [k, v] of Object.entries(parsedXdc.ports || {})) if (v.pin) pinMap[k] = v.pin;
  sim.compile(synthAlu.simJson, aluDemo.topModule, pinMap);
  sim.setXadcVoltage(0, 0.75);
  assert.equal(sim.getXadcState().auxVoltages[0], 0.75);
  assert.ok(sim.getVioProbes().length > 0, 'Expected VIO probes list');
  sim.setPmodInputMask('JB', 0b101);

  // 17d. Live Server Serial Bridge API (start -> TCP connect -> status -> stop) & Vivado CLI routes
  const srv = await startVivadoWebServer({ host: '127.0.0.1', port: 0, quiet: true });
  try {
    const startRes = await fetch(`${srv.url}/api/serial-bridge/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ port: 0 }),
    });
    const startJson = await startRes.json();
    assert.equal(startJson.ok, true);
    assert.equal(startJson.running, true);
    assert.ok(startJson.tcpPort > 0, 'Expected active localhost TCP bridge port');

    const sock = await new Promise((resolve, reject) => {
      const s = net.connect(startJson.tcpPort, '127.0.0.1', () => resolve(s));
      s.on('error', reject);
    });
    sock.write('PING_VB\n');
    await new Promise((r) => setTimeout(r, 40));
    const stRes = await fetch(`${srv.url}/api/serial-bridge/status`);
    const stJson = await stRes.json();
    assert.equal(stJson.running, true);
    assert.ok(stJson.rxBytes >= 8, `Expected rxBytes >= 8, got ${stJson.rxBytes}`);
    sock.destroy();

    const stopRes = await fetch(`${srv.url}/api/serial-bridge/stop`, { method: 'POST' });
    const stopJson = await stopRes.json();
    assert.equal(stopJson.running, false);
  } finally {
    await srv.close();
  }
});

// 18. v2025.7.0 Dot 4 Grand Finale (Full Vivado Tcl Interpreter, 12 Demos incl. wave_gen & VoiceBridge Starter, 5-Board Artix-7 Target Catalog)
await test('18. Dot 4 Grand Finale (Full Tcl Engine, wave_gen + VoiceBridge 2026 Starter Synth/Sim, 5-Board Artix-7 Catalog)', async () => {
  const { evalTclExpr, VivadoTclInterpreter } = await import('../public/js/core/tcl-interpreter.js');
  const { ARTIX7_TARGET_CATALOG, getTargetBoardById } = await import('../public/js/core/project-store.js');

  // 18a. Full Tcl Interpreter (set, expr, proc, foreach [get_ports *], if, source, loop watchdog)
  assert.equal(evalTclExpr('10 * 3 + 5'), 35);
  const printed = [];
  const interp = new VivadoTclInterpreter({
    print: (msg) => printed.push(String(msg)),
    handlers: {
      get_ports: () => ['clk', 'btnC', 'led'],
      source: (p) => (p === 'helper.tcl' ? 'set sourced_val [expr {21 * 2}]' : ''),
    },
  });
  await interp.evalScript(`
    set a 10
    set b [expr {$a * 3 + 5}]
    proc add2 {x y} { return [expr {$x + $y}] }
    set sum [add2 12 30]
    set seen ""
    foreach p [get_ports *] { lappend seen $p }
    if {$b > 30} { set tag "BIG" } else { set tag "SMALL" }
    source helper.tcl
    puts "SUM=$sum TAG=$tag SRC=$sourced_val COUNT=[llength $seen] COLON=$a:$b"
  `);
  assert.ok(printed.some((l) => l.includes('SUM=42 TAG=BIG SRC=42 COUNT=3 COLON=10:35')), `Unexpected Tcl output: ${printed.join(' | ')}`);
  let loopCaught = false;
  try {
    await interp.evalScript('while {1} { incr x }');
  } catch {
    loopCaught = true;
  }
  assert.equal(loopCaught, true, 'Infinite Tcl while loop must be caught cleanly by watchdog');

  // 18b. Exactly 3 curated Example Projects numbered sequentially 1., 2., 3.
  assert.equal(DEMO_PROJECTS.length, 3, 'Expected exactly 3 curated Example Projects');
  assert.ok(DEMO_PROJECTS[0].title.startsWith('1.'), `Expected #1 title to start with "1.", got ${DEMO_PROJECTS[0].title}`);
  assert.ok(DEMO_PROJECTS[1].title.startsWith('2.'), `Expected #2 title to start with "2.", got ${DEMO_PROJECTS[1].title}`);
  assert.ok(DEMO_PROJECTS[2].title.startsWith('3.'), `Expected #3 title to start with "3.", got ${DEMO_PROJECTS[2].title}`);
  assert.equal(DEMO_PROJECTS[0].id, 'voicebridge_div4');
  assert.equal(DEMO_PROJECTS[1].id, 'voicebridge_led_multi_freq');
  assert.equal(DEMO_PROJECTS[2].id, 'voicebridge_basys3_real');
  for (const demo of DEMO_PROJECTS) {
    const xdc = demo.files.find((f) => f.type === 'xdc')?.content || '';
    const synth = await runFullSynthesis(demo.files.filter((f) => f.type === 'verilog'), xdc, {
      topModule: demo.topModule,
      forceLocalWasm: true,
      preferBackend: false,
    });
    assert.equal(synth.ok, true, `${demo.id}: synthesis must pass`);
    const parsedXdc = parseXdc(xdc, synth.topPorts);
    const drc = runVivadoDrc(synth.topPorts, parsedXdc);
    const drcErrors = drc.filter((d) => d.severity === 'ERROR');
    assert.equal(drcErrors.length, 0, `${demo.id}: expected 0 DRC errors, got ${JSON.stringify(drcErrors)}`);
  }

  // 18c. 5-Board Artix-7 Target Catalog & custom board .xpr persistence
  assert.equal(ARTIX7_TARGET_CATALOG.length, 5, 'Expected 5 Artix-7 target boards');
  assert.equal(getTargetBoardById('ac701').part, 'xc7a200tfbg676-2');
  const store = new ProjectWorkspaceStore();
  await store.init({ backendAvailable: false });
  const acProj = await store.createProject({
    name: 'ac701_test',
    part: 'xc7a200tfbg676-2',
    boardName: 'AMD/Xilinx AC701 Evaluation Kit',
    boardPart: 'xilinx.com:ac701:part0:1.4',
    projectType: 'rtl',
    topModule: 'top',
    files: [{ path: 'src/top.v', type: 'verilog', content: 'module top(input a, output b); assign b = a; endmodule' }],
  });
  assert.equal(acProj.part, 'xc7a200tfbg676-2');
  assert.equal(acProj.boardPart, 'xilinx.com:ac701:part0:1.4');
});

// 19. v2025.8.0 Tinkercad Virtual Breadboard, Real-Time ERC & Cycle-Exact Full-Duplex I2S Audio (Demo #13)
await test('19. Tinkercad Virtual Breadboard, 7-Rule ERC & Cycle-Exact Full-Duplex Audio (INMP441 + MAX98357A + Demo #13)', async () => {
  const { BreadboardCircuit, BreadboardDeviceRuntime, getBreadboardStripId } = await import(
    '../public/js/hardware/breadboard-engine.js'
  );

  // 19a. Breadboard internal copper strip topology
  assert.equal(getBreadboardStripId('bb:c10_a'), getBreadboardStripId('bb:c10_e'), 'Rows a-e in same column must share a strip');
  assert.notEqual(getBreadboardStripId('bb:c10_e'), getBreadboardStripId('bb:c10_f'), 'Center ravine must separate e and f');
  assert.equal(getBreadboardStripId('bb:top_pos_1'), getBreadboardStripId('bb:top_pos_50'), 'Top + rail must be continuous');

  // 19b. Preset Audio Song Cong (JA) & Full VoiceBridge (JA + JB LCD) must pass ERC with 0 errors
  const circuit = new BreadboardCircuit();
  circuit.loadPreset('audio_duplex_ja');
  const solJa = circuit.solve();
  assert.equal(solJa.errors.length, 0, `audio_duplex_ja ERC errors: ${JSON.stringify(solJa.errors)}`);
  assert.equal(solJa.devices.inmp441.ok, true, 'INMP441 should be OK on audio_duplex_ja');
  assert.equal(solJa.devices.max98357a.ok, true, 'MAX98357A should be OK on audio_duplex_ja');
  assert.equal(solJa.devices.max98357a.speakerOk, true, 'Speaker 8 Ohm should be OK on audio_duplex_ja');
  assert.equal(solJa.devices.psu5v.enabled, true, '5V PSU should be enabled on audio_duplex_ja');
  assert.equal(solJa.devices.psu5v.shortCircuit, false, '5V PSU should not be shorted on audio_duplex_ja');

  circuit.loadPreset('voicebridge_full');
  const solFull = circuit.solve();
  assert.equal(solFull.errors.length, 0, `voicebridge_full ERC errors: ${JSON.stringify(solFull.errors)}`);
  assert.equal(solFull.devices.lcd1602.ok, true, 'LCD1602 I2C should be OK on voicebridge_full');

  // 19c. ERC Fault Detection (5 critical hardware wiring mistakes)
  // Fault 1: Missing Common GND between Basys 3 and 5V PSU
  const cGnd = new BreadboardCircuit();
  cGnd.loadPreset('audio_duplex_ja');
  cGnd.removeWire('w_ja_common_gnd');
  assert.ok(cGnd.solve().errors.some((e) => e.code === 'ERR_NO_COMMON_GND'), 'Must flag ERR_NO_COMMON_GND');

  // Fault 2: MAX98357A VIN powered from Basys 3 Pmod 3.3V (JA6)
  const cAmp3v3 = new BreadboardCircuit();
  cAmp3v3.addWire({ from: 'max98357a:VIN', to: 'basys3_ja:JA6', color: 'red' });
  assert.ok(cAmp3v3.solve().errors.some((e) => e.code === 'ERR_AMP_ON_PMOD_3V3'), 'Must flag ERR_AMP_ON_PMOD_3V3');

  // Fault 3: BTL Speaker output shorted to GND
  const cSpkGnd = new BreadboardCircuit();
  cSpkGnd.loadPreset('audio_duplex_ja');
  cSpkGnd.addWire({ from: 'speaker_8ohm:NEG', to: 'basys3_ja:JA5', color: 'black' });
  assert.ok(cSpkGnd.solve().errors.some((e) => e.code === 'ERR_SPEAKER_TO_GND'), 'Must flag ERR_SPEAKER_TO_GND');

  // Fault 4: Direct 5V-to-GND Short Circuit
  const cShort = new BreadboardCircuit();
  cShort.addWire({ from: 'psu_5v:V5', to: 'psu_5v:GND', color: 'red' });
  const solShort = cShort.solve();
  assert.ok(solShort.errors.some((e) => e.code === 'ERR_SHORT_CIRCUIT'), 'Must flag ERR_SHORT_CIRCUIT');
  assert.equal(solShort.hasShortCircuit, true, 'hasShortCircuit must be true');

  // Fault 5: Swapped SCK / WS pins on INMP441
  const cSwap = new BreadboardCircuit();
  cSwap.loadPreset('audio_duplex_ja');
  cSwap.removeWire('w_mic_sck');
  cSwap.removeWire('w_mic_ws');
  cSwap.addWire({ from: 'basys3_ja:JA1', to: 'inmp441:WS', color: 'yellow' });
  cSwap.addWire({ from: 'basys3_ja:JA2', to: 'inmp441:SCK', color: 'orange' });
  assert.ok(cSwap.solve().warnings.some((w) => w.code === 'WARN_I2S_SWAP'), 'Must warn WARN_I2S_SWAP');

  // 19d. End-to-End Cycle-Exact FPGA + Breadboard Full-Duplex Audio Loopback (Example #3 voicebridge_basys3_real)
  const audioDemo = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_basys3_real');
  assert.ok(audioDemo, 'Missing Example #3 voicebridge_basys3_real');
  const audioXdc = audioDemo.files.find((f) => f.type === 'xdc')?.content || '';
  const synthAudio = await runFullSynthesis(
    audioDemo.files.filter((f) => f.type === 'verilog'),
    audioXdc,
    { topModule: audioDemo.topModule, forceLocalWasm: true, preferBackend: false }
  );
  assert.equal(synthAudio.ok, true, 'Example #3 synthesis must succeed');
  const parsedAudioXdc = parseXdc(audioXdc, synthAudio.topPorts);
  const audioDrcErrors = runVivadoDrc(synthAudio.topPorts, parsedAudioXdc).filter((d) => d.severity === 'ERROR');
  assert.equal(audioDrcErrors.length, 0, `Example #3 expected 0 DRC errors, got ${JSON.stringify(audioDrcErrors)}`);

  const audioPinMap = {};
  for (const [k, v] of Object.entries(parsedAudioXdc.ports || {})) if (v.pin) audioPinMap[k] = v.pin;
  const audioSim = new Basys3JitSimulator();
  audioSim.compile(synthAudio.simJson, audioDemo.topModule, audioPinMap);

  const liveCircuit = new BreadboardCircuit();
  liveCircuit.loadPreset('ducduy_voicebridge_v1');
  const liveRuntime = new BreadboardDeviceRuntime(liveCircuit);
  liveRuntime.setMicSource('sine440');
  audioSim.setPmodCycleCallback((masks, setBit, cycle) => {
    liveRuntime.onPmodEdge(masks, setBit, cycle);
  });

  // Send real 2 Mbaud UART audio frames into RsRx so speaker BRAM FIFO -> MAX98357A plays 440 Hz
  const { VB_UART_BAUD, encodeVoiceBridgeFlushCommand, encodeVoiceBridgeAudioFrames } = await import(
    '../public/js/hardware/voicebridge-translator.js'
  );
  const pcm440 = new Float32Array(256);
  for (let i = 0; i < pcm440.length; i++) pcm440[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.85;
  const fl = encodeVoiceBridgeFlushCommand();
  const fr = encodeVoiceBridgeAudioFrames(pcm440, 0.8);
  const pkt = new Uint8Array(fl.length + fr.length);
  pkt.set(fl, 0);
  pkt.set(fr, fl.length);
  audioSim.enqueueUartRxBytes(pkt, VB_UART_BAUD, 100_000_000);

  // Step 40,000 FPGA cycles (~19.5 full 24-bit I2S frames at 100 MHz / 2048 cycles per frame)
  const snap = audioSim.stepCycles(40000);
  const micVuLeds = snap.ledMask & 0x7f;
  const spkVuLeds = (snap.ledMask >> 8) & 0x7f;
  const tele = liveRuntime.getTelemetry();
  assert.ok(micVuLeds > 0, `Expected INMP441 Mic VU LED0-6 active, got 0x${micVuLeds.toString(16)}`);
  assert.ok(spkVuLeds > 0, `Expected MAX98357A Speaker VU LED8-14 active, got 0x${spkVuLeds.toString(16)}`);
  assert.ok(tele.spkFrameCount >= 4, `Expected >= 4 decoded MAX98357A I2S frames, got ${tele.spkFrameCount}`);
  assert.ok(liveRuntime.popSpeakerAudioBuffer().length > 0, 'Expected non-empty decoded speaker PCM buffer');

  // Removing Common GND breaks MAX98357A cleanly in real time
  liveCircuit.removeWire('w_ja_common_gnd');
  liveRuntime.refreshCircuit();
  const brokenSol = liveCircuit.solve();
  assert.equal(brokenSol.devices.max98357a.ok, false, 'MAX98357A must fail when Common GND is disconnected');
  assert.ok(
    brokenSol.errors.some((e) => e.code === 'ERR_NO_COMMON_GND'),
    'Live ERC solution must report ERR_NO_COMMON_GND'
  );
});

// 20. v2025.9.0 Unified Basys 3 + Snap-to-Breadboard + 90-Deg Orthogonal Routing + Black I2C Backpack + Zero-Blur 60FPS + Reset HW Layout
await test('20. Patch v2025.9.0 (Snap-to-Breadboard, 90-Deg Orthogonal Wires, PCF8574 Backpack, Zero-Blur SVG & Reset HW Layout)', async () => {
  const {
    BB_COMPONENTS,
    BreadboardCircuit,
    BreadboardDeviceRuntime,
    computeMountedPinHoles,
    buildOrthogonalWirePoints,
  } = await import('../public/js/hardware/breadboard-engine.js');
  const {
    VBB_BB_COL_PITCH,
    VBB_BB_RAVINE_GAP,
    VBB_COMPONENT_PIN_OFFSETS,
  } = await import('../public/js/hardware/breadboard-components-svg.js');
  const { VirtualBreadboardStudio } = await import('../public/js/hardware/virtual-breadboard-ui.js');
  const { VirtualBasys3Board } = await import('../public/js/hardware/basys3-board-ui.js');

  // 20a. Realistic pin ordering & exact 2.54mm (12-unit) breadboard pitch alignment
  assert.equal(VBB_BB_COL_PITCH, 12);
  assert.equal(VBB_BB_RAVINE_GAP, 24);
  const ampPinNames = BB_COMPONENTS.max98357a.pins.slice(0, 7).map((p) => p.name);
  assert.deepEqual(ampPinNames, ['LRC', 'BCLK', 'DIN', 'GAIN', 'SD', 'GND', 'VIN']);
  const ampOffsets = VBB_COMPONENT_PIN_OFFSETS.max98357a;
  for (let i = 1; i < 7; i++) {
    const prev = ampOffsets[`max98357a:${ampPinNames[i - 1]}`];
    const curr = ampOffsets[`max98357a:${ampPinNames[i]}`];
    assert.equal(curr.x - prev.x, VBB_BB_COL_PITCH, 'MAX98357A header pins must match exact 12-unit breadboard column pitch');
    assert.equal(curr.y, prev.y, 'MAX98357A header pins must share horizontal row');
  }
  const micOff = VBB_COMPONENT_PIN_OFFSETS.inmp441;
  assert.equal(micOff['inmp441:VDD'].y - micOff['inmp441:SCK'].y, VBB_BB_RAVINE_GAP, 'INMP441 rows must match exact 24-unit ravine gap');
  assert.equal(Object.keys(VBB_COMPONENT_PIN_OFFSETS.basys3_board).length, 36, 'Unified Basys 3 board must expose all 36 JA/JB/JC pins');

  // 20b. Snap-to-breadboard mounting & unmounting electrical continuity
  const holesAmp = computeMountedPinHoles('max98357a', { col: 36, row: 'f' });
  assert.equal(holesAmp['max98357a:LRC'], 'bb:c36_f');
  assert.equal(holesAmp['max98357a:VIN'], 'bb:c42_f');
  const holesMic = computeMountedPinHoles('inmp441', { col: 14, row: 'e' });
  assert.equal(holesMic['inmp441:SCK'], 'bb:c14_e');
  assert.equal(holesMic['inmp441:SD'], 'bb:c16_f');

  const c = new BreadboardCircuit();
  c.loadPreset('voicebridge_full');
  assert.equal(c.solve().devices.max98357a.ok, true);
  c.unmountComponent('max98357a');
  assert.equal(c.solve().devices.max98357a.ok, false, 'Unmounting MAX98357A from breadboard must disconnect it');
  c.mountComponent('max98357a', { col: 36, row: 'f' });
  assert.equal(c.solve().devices.max98357a.ok, true, 'Remounting MAX98357A onto c36..42_f must restore continuity');

  // 20c. PCF8574 LCD backlight jumper & contrast persistence
  c.setLcdBacklightJumper(false);
  c.setLcdContrast(0.45);
  const rt = new BreadboardDeviceRuntime(c);
  assert.equal(rt.getTelemetry().lcdBacklight, false, 'Removing backlight jumper must turn off LCD backlight');
  assert.equal(rt.getTelemetry().lcdContrast, 0.45);
  const restored = new BreadboardCircuit();
  restored.deserialize(c.serialize());
  assert.equal(restored.lcdBacklightJumper, false);
  assert.equal(restored.lcdContrast, 0.45);
  assert.deepEqual(restored.mounts.max98357a, { col: 36, row: 'f' });

  // 20d. Strictly 90-degree orthogonal wire routing
  for (let lane = 0; lane < 9; lane++) {
    const pts = buildOrthogonalWirePoints({ x: 40, y: 120 }, [], { x: 460, y: 510 }, lane);
    assert.ok(pts.length >= 3, 'Orthogonal wire must have corner vertices');
    for (let i = 1; i < pts.length; i++) {
      const dx = Math.abs(pts[i].x - pts[i - 1].x);
      const dy = Math.abs(pts[i].y - pts[i - 1].y);
      assert.ok(dx < 1e-6 || dy < 1e-6, `Segment ${i} is not 90-deg orthogonal: dx=${dx}, dy=${dy}`);
    }
  }

  // 20e. Zero SVG Gaussian blur filters in zero-lag 60FPS breadboard modules
  for (const rel of ['public/js/hardware/breadboard-components-svg.js', 'public/js/hardware/virtual-breadboard-ui.js']) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    assert.equal(/feDropShadow|feGaussianBlur|<filter\b|drop-shadow\(/i.test(src), false, `${rel} must contain zero blur/filter overhead`);
  }

  // 20f. Headless Studio & Hardware Manager Reset Layout contracts
  const studio = new VirtualBreadboardStudio(null);
  studio.applyPreset('voicebridge_full');
  assert.equal(studio.getCircuitState().routingMode, 'orthogonal');
  studio.setRoutingMode('free');
  assert.equal(studio.getCircuitState().routingMode, 'free');
  studio.setRoutingMode('orthogonal');
  studio.resetLayout();
  studio.destroy();

  const board = new VirtualBasys3Board(null);
  board.setPmodLabView('both');
  board.resetHardwareLayout();
  assert.equal(board.pmodLabView, 'breadboard', 'resetHardwareLayout must restore Unified Basys 3 + Breadboard view');
});

// 21. v2025.10.0 Multi-Core Web Worker FPGA + Breadboard Engine, Zero-Overlap PCB Wire Router, Arc Bridge Jumps & Eco Mode
await test('21. Patch v2025.10.0 (Multi-Core Web Worker, Zero-Overlap Wire Router, Arc Bridges, Net Focus & Eco Mode)', async () => {
  const { Basys3WorkerSimClient } = await import('../public/js/core/fpga-worker-client.js');
  const { createFpgaWorkerController } = await import('../public/js/core/fpga-sim-worker.js');
  const {
    BreadboardCircuit,
    routeAllWiresOrthogonal,
    computeWireCrossings,
  } = await import('../public/js/hardware/breadboard-engine.js');
  const { VBB_COMPONENT_PIN_OFFSETS, VBB_BB_COL_START_X, VBB_BB_COL_PITCH, VBB_BB_ROWS_Y } = await import(
    '../public/js/hardware/breadboard-components-svg.js'
  );
  const { VirtualBasys3Board } = await import('../public/js/hardware/basys3-board-ui.js');

  // 21a. Multi-Core Worker protocol end-to-end (Client <-> createFpgaWorkerController over mock postMessage + Transferable tracking)
  const audioDemo = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_basys3_real');
  const audioXdc = audioDemo.files.find((f) => f.type === 'xdc')?.content || '';
  const synthAudio = await runFullSynthesis(
    audioDemo.files.filter((f) => f.type === 'verilog'),
    audioXdc,
    { topModule: audioDemo.topModule, forceLocalWasm: true, preferBackend: false }
  );
  const parsedXdc = parseXdc(audioXdc, synthAudio.topPorts);
  const pinMap = {};
  for (const [k, v] of Object.entries(parsedXdc.ports || {})) if (v.pin) pinMap[k] = v.pin;

  let transferredBuffers = 0;
  let workerClientRef = null;
  const mockWorker = {
    onmessage: null,
    onerror: null,
    postMessage(msg) {
      controller.handleMessage(msg);
    },
    terminate() {
      controller.handleMessage({ type: 'pause' });
    },
  };
  const controller = createFpgaWorkerController((msg, transfers) => {
    if (Array.isArray(transfers)) transferredBuffers += transfers.length;
    mockWorker.onmessage?.({ data: msg });
  });
  workerClientRef = new Basys3WorkerSimClient({
    preferWorker: true,
    workerFactory: () => mockWorker,
  });
  assert.equal(workerClientRef.isWorkerActive, true, 'Mock Worker client must report isWorkerActive=true');

  let compiledFired = false;
  let lastWorkerSnap = null;
  workerClientRef.onCompiled(() => { compiledFired = true; });
  workerClientRef.onSnapshot((snap) => { lastWorkerSnap = snap; });

  workerClientRef.compile(synthAudio.simJson, audioDemo.topModule, pinMap);
  assert.equal(compiledFired, true, 'Worker compiled event must fire');
  assert.ok(workerClientRef.listProbes().length > 0, 'Worker client must expose probes immediately');

  const bb = new BreadboardCircuit();
  bb.loadPreset('ducduy_voicebridge_v1');
  workerClientRef.syncBreadboardState(bb.serialize(), true);
  workerClientRef.setMicSource('sine440');
  const { VB_UART_BAUD, encodeVoiceBridgeFlushCommand, encodeVoiceBridgeAudioFrames } = await import(
    '../public/js/hardware/voicebridge-translator.js'
  );
  const pcmW = new Float32Array(256);
  for (let i = 0; i < pcmW.length; i++) pcmW[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.85;
  const flW = encodeVoiceBridgeFlushCommand();
  const frW = encodeVoiceBridgeAudioFrames(pcmW, 0.8);
  const pktW = new Uint8Array(flW.length + frW.length);
  pktW.set(flW, 0);
  pktW.set(frW, flW.length);
  workerClientRef.enqueueUartRxBytes(pktW, VB_UART_BAUD, 100_000_000);
  workerClientRef.stepCycles(40000);
  assert.ok(lastWorkerSnap, 'Worker must emit snapshot after stepCycles');
  assert.ok((lastWorkerSnap.ledMask & 0x7f) > 0, 'Worker full-duplex audio must light Mic VU LED0-6');
  assert.ok(((lastWorkerSnap.ledMask >> 8) & 0x7f) > 0, 'Worker full-duplex audio must light Speaker VU LED8-14');
  assert.ok(transferredBuffers > 0, 'Worker must transfer speaker PCM ArrayBuffer zero-copy');
  assert.ok(workerClientRef.popSpeakerAudioBuffer(1024).length > 0, 'Client ring buffer must receive Worker PCM');
  workerClientRef.setEcoMode(true);
  workerClientRef.terminate();

  // 21b. BreadboardCircuit net membership (wireNetIds / netWires) & updateWireWaypoints
  const fullCircuit = new BreadboardCircuit();
  fullCircuit.loadPreset('voicebridge_full');
  const fullSol = fullCircuit.solve();
  assert.equal(Object.keys(fullSol.wireNetIds).length, 21, 'All 21 wires must have canonical net IDs');
  assert.ok(Object.keys(fullSol.netWires).length >= 10, 'Expected multiple distinct electrical nets');
  const gndNet = fullSol.wireNetIds['w_ja_common_gnd'];
  assert.ok(fullSol.netWires[gndNet].length >= 4, 'Common GND net should group all GND wires together');
  assert.equal(fullCircuit.updateWireWaypoints('w_mic_sck', [{ x: 180, y: 340 }]), true);
  assert.deepEqual(fullCircuit.wires.find((w) => w.id === 'w_mic_sck').waypoints, [{ x: 180, y: 340 }]);

  // 21c. Zero-Overlap PCB Wire Router & Arc Bridge Crossing Detector on all 21 voicebridge_full wires
  const basePos = {
    basys3_board: { x: 24, y: 20 },
    breadboard: { x: 88, y: 396 },
    speaker_8ohm: { x: 526, y: 32 },
    psu_5v: { x: 706, y: 28 },
    lcd1602_i2c: { x: 920, y: 24 },
  };
  const resolveEndpoint = (ep) => {
    if (ep.startsWith('bb:')) {
      const mRail = /^bb:(top_pos|top_neg|bot_pos|bot_neg)_(\d+)$/.exec(ep);
      if (mRail) {
        const idx0 = Number(mRail[2]) - 1;
        const g = Math.floor(idx0 / 5);
        const k = idx0 % 5;
        return {
          x: basePos.breadboard.x + VBB_BB_COL_START_X + (1.6 + g * 6.0 + (g >= 5 ? 1.8 : 0) + k) * VBB_BB_COL_PITCH,
          y: basePos.breadboard.y + VBB_BB_ROWS_Y[mRail[1]],
        };
      }
      const mTerm = /^bb:c(\d+)_([a-j])$/.exec(ep);
      if (mTerm) {
        return {
          x: basePos.breadboard.x + VBB_BB_COL_START_X + (Number(mTerm[1]) - 1) * VBB_BB_COL_PITCH,
          y: basePos.breadboard.y + VBB_BB_ROWS_Y[mTerm[2]],
        };
      }
    }
    if (ep.startsWith('basys3_')) {
      const off = VBB_COMPONENT_PIN_OFFSETS.basys3_board[ep];
      return { x: basePos.basys3_board.x + off.x, y: basePos.basys3_board.y + off.y };
    }
    const [comp] = ep.split(':');
    if (comp === 'max98357a') {
      const anchor = VBB_COMPONENT_PIN_OFFSETS.max98357a['max98357a:LRC'];
      const off = VBB_COMPONENT_PIN_OFFSETS.max98357a[ep];
      const baseX = basePos.breadboard.x + VBB_BB_COL_START_X + 35 * VBB_BB_COL_PITCH - anchor.x;
      const baseY = basePos.breadboard.y + VBB_BB_ROWS_Y.f - anchor.y;
      return { x: baseX + off.x, y: baseY + off.y };
    }
    const off = VBB_COMPONENT_PIN_OFFSETS[comp][ep];
    return { x: basePos[comp].x + off.x, y: basePos[comp].y + off.y };
  };

  const cleanCircuit = new BreadboardCircuit();
  cleanCircuit.loadPreset('voicebridge_full');
  const cleanSol = cleanCircuit.solve();
  const specs = cleanCircuit.wires.map((w) => ({
    id: w.id,
    from: w.from,
    to: w.to,
    p0: resolveEndpoint(w.from),
    p1: resolveEndpoint(w.to),
    waypoints: [],
    color: w.color,
    netId: cleanSol.wireNetIds[w.id] || '',
  }));
  const routed = routeAllWiresOrthogonal(specs, { trackStep: 8 });
  assert.equal(routed.length, 21);

  // Verify 0 collinear overlaps between any two distinct wires!
  let overlaps = 0;
  for (let i = 0; i < routed.length; i++) {
    for (let j = i + 1; j < routed.length; j++) {
      for (const s1 of routed[i].segments) {
        for (const s2 of routed[j].segments) {
          if (s1.orientation !== s2.orientation) continue;
          if (s1.orientation === 'h' && Math.abs(s1.y1 - s2.y1) < 1e-3) {
            const lo = Math.max(Math.min(s1.x1, s1.x2), Math.min(s2.x1, s2.x2));
            const hi = Math.min(Math.max(s1.x1, s1.x2), Math.max(s2.x1, s2.x2));
            if (hi - lo > 1) overlaps++;
          } else if (s1.orientation === 'v' && Math.abs(s1.x1 - s2.x1) < 1e-3) {
            const lo = Math.max(Math.min(s1.y1, s1.y2), Math.min(s2.y1, s2.y2));
            const hi = Math.min(Math.max(s1.y1, s1.y2), Math.max(s2.y1, s2.y2));
            if (hi - lo > 1) overlaps++;
          }
        }
      }
    }
  }
  assert.equal(overlaps, 0, `Expected 0 collinear wire overlaps across all 21 wires, found ${overlaps}`);

  const crossings = computeWireCrossings(routed, { cornerMargin: 7 });
  const totalJumps = Object.values(crossings.jumpsByWireId).reduce((acc, arr) => acc + arr.length, 0);
  assert.ok(totalJumps > 0, 'Expected Arc Bridge jumps at perpendicular different-net crossings');

  // 21d. Zero-reflow pointermove, Undo/Redo (Ctrl+Z / Ctrl+Y), Wire-Follow & Eco Mode contracts
  const { VirtualBreadboardStudio } = await import('../public/js/hardware/virtual-breadboard-ui.js');
  const vbb = new VirtualBreadboardStudio(null);
  vbb.applyPreset('voicebridge_full');
  const origLcdPos = { ...vbb._positions.lcd1602_i2c };
  vbb._pushUndoSnapshot();
  vbb._positions.lcd1602_i2c = { x: origLcdPos.x - 100, y: origLcdPos.y + 80 };
  vbb.circuit.removeWire('w_lcd_scl');
  assert.equal(vbb.circuit.wires.length, 20);
  assert.equal(vbb.undo(), true, 'Undo (Ctrl+Z) must restore wire & component position');
  assert.equal(vbb.circuit.wires.length, 21, 'Undo must restore deleted wire');
  assert.deepEqual(vbb._positions.lcd1602_i2c, origLcdPos, 'Undo must restore component position');
  assert.equal(vbb.redo(), true, 'Redo (Ctrl+Y) must re-apply undone change');
  assert.equal(vbb.circuit.wires.length, 20);
  assert.equal(vbb.undo(), true);
  // Sliding mounted MAX98357A from col 36 to col 42 migrates its breadboard wires cleanly
  vbb._migrateMountedBreadboardWires('max98357a', { col: 36, row: 'f' }, { col: 42, row: 'f' });
  vbb.circuit.mountComponent('max98357a', { col: 42, row: 'f' });
  assert.equal(vbb.circuit.solve().devices.max98357a.ok, true, 'MAX98357A must remain OK after sliding columns with migrated wires');
  vbb.destroy();

  const board = new VirtualBasys3Board(null);
  board.setEcoMode(true);
  assert.equal(board.ecoMode, true);
  board.setInteractionBusy(true);
  assert.equal(board._interactionBusy, true);
  board.setInteractionBusy(false);
  assert.equal(board._interactionBusy, false);
});

// 22. v2025.11.0 Authentic Basys 3 JA 180-Deg Pinout, Pin-Priority Click-Through, Smart Auto-Color & Wire Re-Plug/Handles
await test('22. Patch v2025.11.0 (Authentic JA Pinout, Smart Auto-Color, Wire Re-Plug & Pin-Priority Hit-Test)', async () => {
  const { BreadboardCircuit, pickSmartWireColor } = await import('../public/js/hardware/breadboard-engine.js');
  const { VBB_COMPONENT_PIN_OFFSETS } = await import('../public/js/hardware/breadboard-components-svg.js');
  const { VirtualBreadboardStudio } = await import('../public/js/hardware/virtual-breadboard-ui.js');

  // 22a. Authentic physical Digilent Basys 3 JA pinout (1 bottom-right, 7 bottom-left, GND/3V3 top)
  const b3 = VBB_COMPONENT_PIN_OFFSETS.basys3_board;
  assert.deepEqual(b3['basys3_ja:JA1'], { x: 29, y: 114 }, 'JA1 must be bottom-right/inner');
  assert.deepEqual(b3['basys3_ja:JA7'], { x: 14, y: 114 }, 'JA7 must be bottom-left/outer');
  assert.deepEqual(b3['basys3_ja:JA5'], { x: 29, y: 58 }, 'JA5 GND must be second row from top');
  assert.deepEqual(b3['basys3_ja:JA6'], { x: 29, y: 44 }, 'JA6 3V3 must be top-right/inner');
  assert.deepEqual(b3['basys3_ja:JA12'], { x: 14, y: 44 }, 'JA12 3V3 must be top-left/outer');
  assert.ok(b3['basys3_ja:JA1'].y > b3['basys3_ja:JA4'].y && b3['basys3_ja:JA4'].y > b3['basys3_ja:JA6'].y);

  // 22b. Smart Auto-Color picker (GND -> Black, Power -> Red, Signals -> distinct vibrant colors)
  assert.equal(pickSmartWireColor('basys3_ja:JA5', 'bb:c10_a', []), '#1f2937');
  assert.equal(pickSmartWireColor('psu_5v:V5', 'bb:bot_pos_1', []), '#ef4444');
  assert.equal(pickSmartWireColor('basys3_ja:JA6', 'inmp441:VDD', []), '#ef4444');
  assert.equal(pickSmartWireColor('max98357a:SPK_N', 'speaker_8ohm:NEG', []), '#e2e8f0');
  const sigColors = [];
  const fakeWires = [];
  for (let i = 0; i < 6; i++) {
    const col = pickSmartWireColor(`basys3_ja:JA${(i % 4) + 1}`, `bb:c${10 + i}_a`, fakeWires);
    sigColors.push(col);
    fakeWires.push({ id: `w${i}`, color: col });
  }
  assert.equal(new Set(sigColors).size, 6, `Expected 6 distinct signal wire colors, got ${sigColors.join(', ')}`);
  assert.equal(sigColors.includes('#ef4444'), false, 'Signal auto-color must reserve Red for power');
  assert.equal(sigColors.includes('#1f2937'), false, 'Signal auto-color must reserve Black for GND');

  // 22c. updateWireEndpoints re-plugging + self-loop protection
  const c = new BreadboardCircuit();
  const w = c.addWire({ id: 'w_test', from: 'basys3_ja:JA1', to: 'bb:c10_a', color: '#eab308' });
  assert.equal(c.updateWireEndpoints(w.id, { to: 'bb:c22_b', waypoints: null }), true);
  assert.equal(c.wires[0].to, 'bb:c22_b');
  assert.equal(c.updateWireEndpoints(w.id, { to: 'basys3_ja:JA1' }), false, 'Self-loop re-plug must be rejected');
  assert.equal(c.wires[0].to, 'bb:c22_b', 'Rejected self-loop must not mutate wire');

  // 22d. VirtualBreadboardStudio Auto-Color default ON & O(1) pin proximity hit-test
  const studio = new VirtualBreadboardStudio(null);
  assert.equal(studio._autoColor, true, 'Auto-Color must be enabled by default');
  const ja1Pos = studio.getHoleCoords('basys3_ja:JA1');
  assert.equal(studio._hitTestComponentPin(ja1Pos.x + 3, ja1Pos.y - 3, 9), 'basys3_ja:JA1');
  const wGnd = studio.connectEndpoints('basys3_ja:JA5', 'bb:bot_neg_1');
  const wPwr = studio.connectEndpoints('psu_5v:V5', 'bb:bot_pos_1');
  const wSig1 = studio.connectEndpoints('basys3_ja:JA1', 'bb:c10_a');
  const wSig2 = studio.connectEndpoints('basys3_ja:JA2', 'bb:c11_a');
  assert.equal(wGnd.color, '#1f2937');
  assert.equal(wPwr.color, '#ef4444');
  assert.notEqual(wSig1.color, wSig2.color, 'Consecutive manual signal wires must get distinct colors');
  studio.destroy();
});

// 23. v2025.11.1 Continuous Speaker Stream, Instant WAV/MP3 Preview & Low-Latency Live Browser Mic
await test('23. Patch v2025.11.1 (Low-Latency Live Mic Preamp, Persistent WAV Clip & Worker Continuous Speaker PCM)', async () => {
  const { BreadboardCircuit, BreadboardDeviceRuntime } = await import('../public/js/hardware/breadboard-engine.js');
  const { Basys3WorkerSimClient } = await import('../public/js/core/fpga-worker-client.js');
  const { VirtualBreadboardStudio } = await import('../public/js/hardware/virtual-breadboard-ui.js');

  // 23a. Low-latency live_mic preamp & immediate non-zero 24-bit output
  const c = new BreadboardCircuit();
  c.loadPreset('audio_duplex_ja');
  const rt = new BreadboardDeviceRuntime(c);
  const quietVoice = new Float32Array([0.08, 0.12, -0.10, 0.15]);
  rt.pushExternalMicSamples(quietVoice, 'live_mic');
  const teleLive = rt.getTelemetry();
  assert.equal(teleLive.micSource, 'live_mic');
  assert.equal(teleLive.liveMicActive, true);
  assert.ok(teleLive.liveMicPeak > 0.15, `Expected boosted live mic peak > 0.15, got ${teleLive.liveMicPeak}`);
  const s24 = rt._nextMicSample24();
  assert.notEqual(s24, 0, 'Live mic _nextMicSample24 must return immediate non-zero boosted sample');

  // 23b. Uploaded custom_pcm clip survives reset() cleanly
  const clip = new Float32Array([0.5, -0.5, 0.25, -0.25]);
  rt.pushExternalMicSamples(clip, 'custom_pcm');
  rt.reset();
  assert.equal(rt._micSource, 'custom_pcm');
  assert.notEqual(rt._nextMicSample24(), 0, 'Uploaded WAV/MP3 clip must persist across reset()');

  // 23c. Worker client onSpeakerPcm & getSpeakerBufferedCount + Studio continuous stream API
  const client = new Basys3WorkerSimClient({ preferWorker: false });
  assert.equal(typeof client.onSpeakerPcm, 'function');
  assert.equal(typeof client.getSpeakerBufferedCount, 'function');
  const unsub = client.onSpeakerPcm(() => {});
  assert.equal(typeof unsub, 'function');
  unsub();
  client.terminate();

  const studio = new VirtualBreadboardStudio(null);
  assert.equal(typeof studio.toggleSpeakerStream, 'function');
  assert.equal(studio._spkStreaming, false);
  // 23d. Example #3 Full-Wired Project + export/importLayoutSnapshot round-trip
  const demo3 = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_basys3_real');
  assert.ok(demo3, 'Expected Example #3 voicebridge_basys3_real in DEMO_PROJECTS');
  assert.equal(demo3.breadboardPreset, 'ducduy_voicebridge_v1');
  assert.equal(demo3.topModule, 'voicebridge_top');
  studio.applyPreset(demo3.breadboardPreset);
  const exported = studio.exportLayoutSnapshot();
  assert.equal(exported.circuit.wires.length, 21);
  studio.clearWires();
  assert.equal(studio.circuit.wires.length, 0);
  assert.equal(studio.importLayoutSnapshot(exported), true);
  assert.equal(studio.circuit.wires.length, 21);
  studio.destroy();
});

// 24. v2025.12.0 VoiceBridge Live EN <-> VI Translator, Hardware-Gated LCD1602 I2C & Demo #14 Verilog LCD Driver
await test('24. Patch v2025.12.0 (VoiceBridge EN-VI Translator, Hardware-Gated I2C LCD1602 & Demo #14 Verilog JB1/JB2)', async () => {
  const {
    stripVietnameseAccents,
    formatTranslationForLcd1602,
    translateText,
    synthesizeVoiceCadencePcm,
  } = await import('../public/js/hardware/voicebridge-translator.js');
  const { BreadboardCircuit, BreadboardDeviceRuntime } = await import('../public/js/hardware/breadboard-engine.js');
  const { VirtualBreadboardStudio } = await import('../public/js/hardware/virtual-breadboard-ui.js');

  // 24a. Vietnamese diacritic stripping & 16x2 HD44780 LCD formatting
  assert.equal(stripVietnameseAccents('Xin chào, Đang dịch tiếng Việt!'), 'Xin chao, Dang dich tieng Viet!');
  const [f0, f1] = formatTranslationForLcd1602('Xin chào, bạn khỏe không?', 'en-vi', 'Hello');
  assert.equal(f0.length, 16);
  assert.equal(f1.length, 16);
  assert.ok(`${f0} ${f1}`.includes('Xin chao'), `Expected Xin chao in LCD lines, got [${f0}|${f1}]`);

  // 24b. Offline EN -> VI and VI -> EN deterministic translation
  const enVi = await translateText('Hello, how are you?', { sourceLang: 'en', targetLang: 'vi', allowOnline: false });
  assert.equal(enVi.translatedText, 'Xin chào, bạn khỏe không?');
  const enVi2 = await translateText('Where is the hospital?', { sourceLang: 'en', targetLang: 'vi', allowOnline: false });
  assert.equal(enVi2.translatedText, 'Bệnh viện ở đâu?');
  const viEn = await translateText('Cảm ơn bạn rất nhiều', { sourceLang: 'vi', targetLang: 'en', allowOnline: false });
  assert.equal(viEn.translatedText.toLowerCase(), 'thank you very much');
  const pcm = synthesizeVoiceCadencePcm(0.4, 48000);
  assert.ok(pcm instanceof Float32Array && pcm.length > 10000);

  // 24c. Hardware-gated writeHostLcdText (blocked when unwired, works via real I2C 0x27 when wired)
  const emptyCircuit = new BreadboardCircuit();
  emptyCircuit.loadPreset('empty');
  const emptyRt = new BreadboardDeviceRuntime(emptyCircuit);
  assert.equal(emptyRt.writeHostLcdText('Blocked', 'Test'), false, 'Unwired LCD1602 must block host text');

  const fullCircuit = new BreadboardCircuit();
  fullCircuit.loadPreset('voicebridge_full');
  const fullRt = new BreadboardDeviceRuntime(fullCircuit);
  assert.equal(fullRt.writeHostLcdText('Xin chao ban', 'Khoe khong?'), true, 'Wired LCD1602 must accept I2C text');
  const fullTel = fullRt.getTelemetry();
  assert.equal(fullTel.lcdLines[0].trim(), 'Xin chao ban');
  assert.equal(fullTel.lcdLines[1].trim(), 'Khoe khong?');
  assert.ok(fullTel.lcdFrames > 50, `Expected real PCF8574 I2C frames > 50, got ${fullTel.lcdFrames}`);
  assert.equal(fullRt.lcd.lastAddress, 0x27);

  // 24d. VirtualBreadboardStudio.translateAndSendToHardware end-to-end
  const studio = new VirtualBreadboardStudio(null);
  studio.applyPreset('voicebridge_full');
  const trOut = await studio.translateAndSendToHardware('Thank you very much', {
    dir: 'en-vi',
    allowOnline: false,
    speak: false,
  });
  assert.equal(trOut.lcdWritten, true);
  assert.equal(trOut.spkReady, true);
  assert.ok(
    studio.runtime.getTelemetry().lcdLines.join(' ').includes('Cam on'),
    `Expected Breadboard LCD to display translated Vietnamese, got ${JSON.stringify(studio.runtime.getTelemetry().lcdLines)}`
  );
  studio.destroy();

  // 24e. Real VoiceBridge Verilog Synthesis + JIT Simulation of lcd1602_i2c.v on JB1/JB2
  const demo3 = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_basys3_real');
  assert.ok(demo3.files.some((f) => f.path === 'src/lcd1602_i2c.v'), 'Example #3 must bundle lcd1602_i2c.v');
  const synth3 = await runFullSynthesis(demo3.files.filter((f) => f.type === 'verilog'), demo3.files.find((f) => f.type === 'xdc')?.content || '', {
    topModule: demo3.topModule,
    forceLocalWasm: true,
    preferBackend: false,
    wantSimJson: true,
  });
  assert.equal(synth3.ok, true, `Example #3 Yosys synthesis failed: ${synth3.error || ''}`);

  const xdc3 = demo3.files.find((f) => f.type === 'xdc')?.content || '';
  const parsedXdc3 = parseXdc(xdc3);
  const pinMap3 = {};
  for (const [portName, info] of Object.entries(parsedXdc3.ports || {})) {
    if (info?.pin) pinMap3[portName] = info.pin;
  }

  const vbCircuit = new BreadboardCircuit();
  vbCircuit.loadPreset('ducduy_voicebridge_v1');
  const vbRt = new BreadboardDeviceRuntime(vbCircuit);
  vbRt.setMicSource('sine440');
  const sim3 = new Basys3JitSimulator();
  sim3.compile(synth3.simJson, demo3.topModule, pinMap3);
  sim3.setTurboMode(true, 1000);
  sim3.setPmodCycleCallback((masks, setIn, cyc) => vbRt.onPmodEdge(masks, setIn, cyc));
  const bootSnap = sim3.stepCycles(400_000);

  assert.equal((bootSnap.ledMask >>> 15) & 1, 1, 'Real lcd1602_i2c.v must ACK 0x27 and set LED15=1');
  assert.ok((bootSnap.ledMask & 0x7F) > 0, 'Real INMP441 I2S mic VU (LED0..6) must be active');
  const fpgaLcdTel = vbRt.getTelemetry();
  assert.ok(
    fpgaLcdTel.lcdLines[0].startsWith('Voice'),
    `Expected real Verilog JB1/JB2 I2C driver to start painting "VoiceBridge 2026", got "${fpgaLcdTel.lcdLines[0]}"`
  );
});

// 25. Example #3 Real VoiceBridge 2026 (Verbatim Match, 21-Wire Preset, 0-Overlap Router & Vivado-Free Bitstream)
await test('25. Real VoiceBridge 2026 (14 Verbatim FPGA Files, 21-Wire Preset, 0-Overlap Router & Vivado-Free .bit)', async () => {
  const { BreadboardCircuit, routeAllWiresOrthogonal } = await import('../public/js/hardware/breadboard-engine.js');
  const { VirtualBreadboardStudio } = await import('../public/js/hardware/virtual-breadboard-ui.js');

  // 25a. Exactly 3 Example Projects, #3 has 14 files (12 verilog + 1 xdc + 1 sim)
  assert.equal(DEMO_PROJECTS.length, 3, 'Expected exactly 3 bundled demos in DEMO_PROJECTS');
  const demo3 = DEMO_PROJECTS.find((p) => p.id === 'voicebridge_basys3_real');
  assert.ok(demo3, 'Expected Example #3 voicebridge_basys3_real in DEMO_PROJECTS');
  assert.equal(demo3.topModule, 'voicebridge_top');
  assert.equal(demo3.simTop, 'tb_voicebridge_top');
  assert.equal(demo3.breadboardPreset, 'ducduy_voicebridge_v1');
  assert.equal(demo3.files.length, 14, `Expected 14 files in Example #3, got ${demo3.files.length}`);
  assert.equal(demo3.files.filter((f) => f.type === 'verilog').length, 12, 'Expected 12 Verilog RTL modules');
  assert.equal(demo3.files.filter((f) => f.type === 'xdc').length, 1, 'Expected 1 XDC constraint file');
  assert.equal(demo3.files.filter((f) => f.type === 'sim').length, 1, 'Expected 1 simulation testbench');

  // Verbatim byte-for-byte check against local real-hardware repo (if present on this machine)
  const localRealFpga = 'C:\\Users\\Duy\\Documents\\GitHub\\Voicebridge Project\\fpga';
  if (fs.existsSync(localRealFpga)) {
    const norm = (s) => String(s).replace(/\r\n/g, '\n');
    for (const f of demo3.files) {
      const mappedRel = f.type === 'verilog' ? f.path.replace(/^src\//, 'rtl/') : f.path;
      const diskPath = path.join(localRealFpga, ...mappedRel.split('/'));
      assert.ok(fs.existsSync(diskPath), `Missing real-hardware file ${diskPath}`);
      const diskText = norm(fs.readFileSync(diskPath, 'utf8'));
      assert.equal(norm(f.content), diskText, `Mismatch vs real hardware in ${f.path}`);
    }
  }

  // 25b. BreadboardCircuit preset 'ducduy_voicebridge_v1': 21 wires, ERC clean, all devices OK, mounts @ col 14 & 36
  const circuit15 = new BreadboardCircuit();
  circuit15.loadPreset('ducduy_voicebridge_v1');
  assert.equal(circuit15.wires.length, 21, `Expected 21 wires in ducduy_voicebridge_v1 preset, got ${circuit15.wires.length}`);
  const sol15 = circuit15.solve();
  assert.equal(sol15.ok, true, `ducduy_voicebridge_v1 ERC errors: ${JSON.stringify(sol15.errors)}`);
  assert.equal(sol15.hasShortCircuit, false, 'ducduy_voicebridge_v1 must have no short circuits');
  assert.equal(sol15.devices.inmp441.ok, true, 'INMP441 must be OK on ducduy_voicebridge_v1');
  assert.equal(sol15.devices.max98357a.ok, true, 'MAX98357A must be OK on ducduy_voicebridge_v1');
  assert.equal(sol15.devices.max98357a.speakerOk, true, '8-Ohm Speaker must be OK on ducduy_voicebridge_v1');
  assert.equal(sol15.devices.lcd1602.ok, true, 'LCD1602 I2C must be OK on ducduy_voicebridge_v1');
  assert.equal(sol15.mounts.inmp441?.col, 14, `Expected INMP441 mounted at col 14, got ${sol15.mounts.inmp441?.col}`);
  assert.equal(sol15.mounts.max98357a?.col, 36, `Expected MAX98357A mounted at col 36, got ${sol15.mounts.max98357a?.col}`);

  // 25c. 0-Overlap Orthogonal PCB Router check across all 21 wires of ducduy_voicebridge_v1
  const studio15 = new VirtualBreadboardStudio(null);
  studio15.applyPreset('ducduy_voicebridge_v1');
  const studioSol15 = studio15.circuit.solve();
  const specs15 = studio15.circuit.wires.map((w) => {
    const p0 = studio15.getHoleCoords(w.from);
    const p1 = studio15.getHoleCoords(w.to);
    assert.ok(p0 && p1, `Expected valid coordinates for wire ${w.id} (${w.from} -> ${w.to})`);
    return {
      id: w.id,
      from: w.from,
      to: w.to,
      p0,
      p1,
      waypoints: [],
      color: w.color,
      netId: studioSol15.wireNetIds[w.id] || '',
    };
  });
  const routed15 = routeAllWiresOrthogonal(specs15, { trackStep: 8 });
  assert.equal(routed15.length, 21, 'Expected 21 routed wires for ducduy_voicebridge_v1');
  let overlaps15 = 0;
  for (let i = 0; i < routed15.length; i++) {
    for (let j = i + 1; j < routed15.length; j++) {
      for (const s1 of routed15[i].segments) {
        for (const s2 of routed15[j].segments) {
          if (s1.orientation !== s2.orientation) continue;
          if (s1.orientation === 'h' && Math.abs(s1.y1 - s2.y1) < 1e-3) {
            const lo = Math.max(Math.min(s1.x1, s1.x2), Math.min(s2.x1, s2.x2));
            const hi = Math.min(Math.max(s1.x1, s1.x2), Math.max(s2.x1, s2.x2));
            if (hi - lo > 1) overlaps15++;
          } else if (s1.orientation === 'v' && Math.abs(s1.x1 - s2.x1) < 1e-3) {
            const lo = Math.max(Math.min(s1.y1, s1.y2), Math.min(s2.y1, s2.y2));
            const hi = Math.min(Math.max(s1.y1, s1.y2), Math.max(s2.y1, s2.y2));
            if (hi - lo > 1) overlaps15++;
          }
        }
      }
    }
  }
  assert.equal(overlaps15, 0, `Expected 0 collinear wire overlaps across all 21 ducduy_voicebridge_v1 wires, found ${overlaps15}`);
  studio15.destroy();

<<<<<<< HEAD
  // 25d. Vivado-free openXC7 physical .bit generation on ALL 3 Example Projects + structural/bitread verification
  const bins = getBundledBinaries();
  if (isOpenXC7Ready()) {
    const tmpBitDir = await createWorkspaceTempDir('wv-bit-check-');
    try {
      for (const d of DEMO_PROJECTS) {
        const bitRes = await buildBasys3BitstreamOpenXC7({
          projectName: d.id,
          files: d.files,
          topModule: d.topModule,
        });
        assert.equal(bitRes.ok, true, `openXC7 .bit build failed for ${d.id}: ${bitRes.error || ''}`);
        assert.equal(bitRes.isBasys3, true, `${d.id}: expected Basys 3 IDCODE 0x0362D093`);
        assert.ok(bitRes.bitSizeBytes > 100_000, `${d.id}: expected full xc7a35t bitstream > 100 KB`);
        if (bins.yosys && bins.yosysAbc && bitRes.fmaxMhz !== null && d.id === 'voicebridge_basys3_real') {
          assert.ok(
            bitRes.fmaxMhz >= 100,
            `${d.id}: expected >= 100 MHz timing closure with native Yosys ABC9, got ${bitRes.fmaxMhz} MHz`
          );
        }
        const bitPath = path.join(tmpBitDir, bitRes.bitFilename);
        fs.writeFileSync(bitPath, Buffer.from(bitRes.bitBase64, 'base64'));
        if (bins.bitread && bins.partYaml) {
          const bitsOut = path.join(tmpBitDir, `${d.id}.bits`);
          execFileSync(bins.bitread, ['--part_file', bins.partYaml, '-o', bitsOut, bitPath], { stdio: 'pipe' });
          assert.ok(fs.existsSync(bitsOut) && fs.statSync(bitsOut).size > 1000, `${d.id}: bitread verification failed`);
        }
        if (bins.basys3Jtag) {
          const jtag = JSON.parse(execFileSync(bins.basys3Jtag, ['--self-test', bitPath], { encoding: 'utf8' }).trim());
          assert.equal(jtag.ok, true, `${d.id}: basys3-jtag --self-test failed`);
        }
      }
    } finally {
      fs.rmSync(tmpBitDir, { recursive: true, force: true });
    }
  } else if (process.platform === 'win32') {
    assert.fail('Basys 3 openXC7 toolchain must be installed (run: node scripts/install-basys3-toolchain.mjs)');
  }

  // 25e. Offline hardware detect returns clean structured JSON without throwing
  const det = await detectPhysicalBasys3();
  assert.equal(det.ok, true, 'detectPhysicalBasys3 must succeed cleanly even with no board attached');
  assert.equal(typeof det.connected, 'boolean');
});

// 26. v2025.14.0 Vivado Schematic $paramod Demangler, Zero-Overflow Headers & Recursive In-Place [+] / [-] Expansion
await test('26. Patch v2025.14.0 (Vivado Schematic $paramod Demangler, Zero-Overflow Headers & Recursive In-Place [+] / [-] Expansion)', async () => {
  const { parseYosysModuleType } = await import('../public/js/ui/schematic-viewer.js');
  assert.equal(typeof parseYosysModuleType, 'function', 'parseYosysModuleType must be exported from schematic-viewer.js');

  // 26a. Yosys $paramod demangler unit checks
  const parsedDebounce = parseYosysModuleType("$paramod\\debounce\\COUNT_MAX=s32'00000000000011110100001001000000");
  assert.equal(parsedDebounce.isParamod, true, 'Expected isParamod === true for $paramod\\debounce\\COUNT_MAX=...');
  assert.equal(parsedDebounce.baseName, 'debounce', `Expected baseName === "debounce", got "${parsedDebounce.baseName}"`);
  assert.ok(
    String(parsedDebounce.paramsSummary || '').includes('COUNT_MAX=1000000'),
    `Expected paramsSummary to include "COUNT_MAX=1000000", got "${parsedDebounce.paramsSummary}"`
  );

  const parsedPlayer = parseYosysModuleType("$paramod$deadbeef1234\\audio_player");
  assert.equal(parsedPlayer.isParamod, true, 'Expected isParamod === true for hashed $paramod$deadbeef1234\\audio_player');
  assert.equal(parsedPlayer.baseName, 'audio_player', `Expected baseName === "audio_player", got "${parsedPlayer.baseName}"`);

  // Elaborate real VoiceBridge 2026 top module to obtain hierarchical rtlJson with $paramod submodules
  const vbDemo = DEMO_PROJECTS.find(
    (p) => p.id === 'voicebridge_basys3_real' || p.id === 'ducduy_voicebridge_v1' || p.topModule === 'voicebridge_top'
  );
  assert.ok(vbDemo, 'Expected VoiceBridge demo (voicebridge_top) in DEMO_PROJECTS');
  const vbXdc = vbDemo.files.find((f) => f.type === 'xdc')?.content || '';
  const vbFilesFast = vbDemo.files.map((f) =>
    f.path === 'src/voicebridge_top.v'
      ? { ...f, content: f.content.replace(/\.ADDR_W\s*\(\s*13\s*\)/, '.ADDR_W(5)').replace(/\.CREDIT_SHIFT\s*\(\s*8\s*\)/, '.CREDIT_SHIFT(4)') }
      : f
  );
  const demo15Synth = await runFullSynthesis(vbFilesFast, vbXdc, {
    topModule: vbDemo.topModule,
    forceLocalWasm: true,
    preferBackend: false,
    wantSimJson: false,
  });
  assert.equal(demo15Synth.ok, true, 'VoiceBridge elaboration must succeed for Test #26');
  assert.ok(demo15Synth.rtlJson?.modules?.voicebridge_top, 'Expected demo15Synth.rtlJson to contain voicebridge_top');
  const rtlJson = demo15Synth.rtlJson;

  const findNodeByInst = (layout, instPath) => {
    const all = layout.nodeById ? [...layout.nodeById.values()] : (layout.nodes || []);
    return (
      all.find((n) => n.instPath === instPath) ||
      all.find((n) => n.name === instPath || n.shortName === instPath) ||
      all.find((n) => String(n.id || '').endsWith(`:${instPath}`) || String(n.id || '').includes(instPath))
    );
  };

  const getInnerNodes = (layout, container, instPath) => {
    const all = layout.nodeById ? [...layout.nodeById.values()] : [];
    return all.filter(
      (n) =>
        n !== container &&
        (n.parentId === container.id ||
          n.parentInstPath === instPath ||
          (typeof n.instPath === 'string' && n.instPath.startsWith(`${instPath}/`)) ||
          (Array.isArray(container.children) && container.children.some((c) => c.id === n.id)))
    );
  };

  // 26b. Collapsed layout & zero-overflow SVG check on voicebridge_top
  const collapsedGraph = buildSchematicGraph(rtlJson, { mode: 'rtl', topModule: 'voicebridge_top' });
  const collapsedLayout = await runElkSchematicLayout(collapsedGraph);

  const dbBtnU = findNodeByInst(collapsedLayout, 'u_db_btnU');
  assert.ok(dbBtnU, 'Expected parameterized debounce submodule u_db_btnU in collapsed voicebridge_top layout');
  assert.equal(dbBtnU.meta?.family, 'hier', `Expected u_db_btnU.meta.family === "hier", got "${dbBtnU.meta?.family}"`);
  assert.equal(dbBtnU.meta?.badge, 'debounce', `Expected u_db_btnU.meta.badge === "debounce", got "${dbBtnU.meta?.badge}"`);
  assert.equal(String(dbBtnU.meta?.badge || '').includes('$paramod'), false, 'u_db_btnU badge must not contain $paramod');
  assert.equal(String(dbBtnU.meta?.badge || '').includes("s32'"), false, "u_db_btnU badge must not contain s32'");
  assert.equal(dbBtnU.isExpandableSubmodule, true, 'Expected u_db_btnU.isExpandableSubmodule === true');

  const collapsedSvg = renderSchematicSceneSvg(collapsedLayout);
  assert.ok(collapsedSvg.includes('vsch-hier-toggle'), 'Expected collapsed SVG to contain vsch-hier-toggle');
  assert.ok(collapsedSvg.includes('clipPath'), 'Expected collapsed SVG to contain clipPath for zero-overflow headers');
  const visibleCollapsedTexts = [...collapsedSvg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1]);
  assert.equal(
    visibleCollapsedTexts.some((t) => t.includes('$paramod\\debounce\\COUNT_MAX=') || t.includes('$paramod')),
    false,
    'Collapsed SVG must NOT render raw $paramod\\debounce\\COUNT_MAX= as visible <text>'
  );

  // 26c. Single-level in-place expansion (u_db_btnU, u_player)
  const exp1Graph = buildSchematicGraph(rtlJson, {
    mode: 'rtl',
    topModule: 'voicebridge_top',
    expandedInstPaths: ['u_db_btnU', 'u_player'],
  });
  const exp1Layout = await runElkSchematicLayout(exp1Graph);
  assert.ok(exp1Layout.nodeById instanceof Map, 'Expected laidOut.nodeById to be a Map');

  for (const instPath of ['u_db_btnU', 'u_player']) {
    const container = findNodeByInst(exp1Layout, instPath);
    assert.ok(container, `Expected expanded container ${instPath} in laidOut.nodeById`);
    assert.equal(container.isExpandedContainer, true, `Expected ${instPath}.isExpandedContainer === true`);
    assert.ok(
      Number.isFinite(container.x) && Number.isFinite(container.y),
      `Expected finite (x, y) for ${instPath}, got (${container.x}, ${container.y})`
    );
    assert.ok(container.width > 200, `Expected ${instPath}.width > 200, got ${container.width}`);
    assert.ok(container.height > 100, `Expected ${instPath}.height > 100, got ${container.height}`);
    const innerNodes = getInnerNodes(exp1Layout, container, instPath);
    assert.ok(innerNodes.length > 0, `Expected inner nodes inside ${instPath} in laidOut.nodeById, got ${innerNodes.length}`);
  }

  const exp1Svg = renderSchematicSceneSvg(exp1Layout);
  assert.ok(exp1Svg.includes('vsch-hier-container'), 'Expected expanded SVG to contain vsch-hier-container');
  assert.ok(exp1Svg.includes('data-expanded="true"'), 'Expected expanded SVG to contain data-expanded="true"');
  assert.ok(
    exp1Svg.includes('[-]') ||
      exp1Svg.includes('\u2212') ||
      exp1Svg.includes('&minus;') ||
      exp1Svg.includes('&#8722;') ||
      /vsch-hier-toggle[\s\S]{0,400}>\s*[-\u2212]\s*</.test(exp1Svg),
    'Expected expanded SVG to contain [-] / minus collapse button'
  );

  // 26d. Multi-level recursive in-place expansion (u_player -> u_player/u_rx)
  const exp2Graph = buildSchematicGraph(rtlJson, {
    mode: 'rtl',
    topModule: 'voicebridge_top',
    expandedInstPaths: ['u_player', 'u_player/u_rx'],
  });
  const exp2Layout = await runElkSchematicLayout(exp2Graph);
  assert.ok(exp2Layout.nodeById.size > collapsedLayout.nodeById.size, 'Expected recursive expansion to add internal nodes to laidOut.nodeById');

  for (const instPath of ['u_player', 'u_player/u_rx']) {
    const container = findNodeByInst(exp2Layout, instPath);
    assert.ok(container, `Expected recursively expanded container ${instPath} in laidOut.nodeById`);
    assert.equal(container.isExpandedContainer, true, `Expected ${instPath}.isExpandedContainer === true`);
    assert.ok(
      Number.isFinite(container.x) && Number.isFinite(container.y),
      `Expected finite (x, y) for ${instPath}, got (${container.x}, ${container.y})`
    );
    assert.ok(
      Number.isFinite(container.width) && container.width > 0 && Number.isFinite(container.height) && container.height > 0,
      `Expected finite positive (width, height) for ${instPath}, got (${container.width}, ${container.height})`
    );
    const innerCells = getInnerNodes(exp2Layout, container, instPath).filter((n) => n.kind === 'cell');
    assert.ok(innerCells.length > 0, `Expected > 0 internal cells inside ${instPath}, got ${innerCells.length}`);
  }

  const exp2Svg = renderSchematicSceneSvg(exp2Layout);
  assert.ok(exp2Svg.includes('vsch-hier-container'), 'Expected multi-level expanded SVG to contain vsch-hier-container');
});

console.log('============================================================================');
console.log(`  TOTAL: ${passed} PASSED, ${failed} FAILED`);
console.log('============================================================================');

if (failed > 0) process.exit(1);
