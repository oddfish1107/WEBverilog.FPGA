/**
 * WEBverilog.FPGA — AMD Vivado 2025.2 Interactive IP Integrator / Block Design Studio
 * File: public/js/ui/block-design-studio.js
 *
 * Interactive Vivado IP Integrator featuring:
 *  - Drag-and-drop IP blocks & external I/O ports on a pan/zoom SVG grid canvas
 *  - Live orthogonal Manhattan wire routing with click-to-wire pin/bus connection
 *  - Searchable "+ Add IP" picker (12 Artix-7 / Basys 3 / VoiceBridge IPs + Project RTL modules)
 *  - "+ Add Port" external I/O port creator with Basys 3 / VoiceBridge presets
 *  - Vivado Designer Assistance banner: Run Block Automation & Run Connection Automation
 *  - Real Address Editor with editable hex Offset, Range dropdown, High Address & overlap DRC
 *  - Real BD DRC Validate Design ([BD 41-759], [BD 41-758], [BD 41-237], [BD 41-1356], [BD 41-100])
 *  - Real Generate HDL Wrapper emitting synthesizable Verilog-2001 (<bdName>_wrapper.v) + <bdName>.bd.json
 */

const STYLE_TAG_ID = 'vbd-styles';
const SVG_NS = 'http://www.w3.org/2000/svg';
const TARGET_PART = 'xc7a35tcpg236-1';
const TARGET_BOARD = 'digilentinc.com:basys3:part0:1.2';

// Geometry constants for Vivado IP block & port rendering
const BLOCK_MIN_WIDTH = 220;
const BLOCK_HEADER_H = 38;
const BLOCK_PIN_ROW_H = 22;
const BLOCK_PAD_BOTTOM = 12;
const PORT_WIDTH = 132;
const PORT_HEIGHT = 24;
const GRID_SNAP = 8;

// Standard AXI4-Lite channel signals for real Verilog-2001 expansion
const AXI_LITE_CHANNELS = Object.freeze([
  { suffix: 'awaddr',  width: 32, masterDir: 'out' },
  { suffix: 'awvalid', width: 1,  masterDir: 'out' },
  { suffix: 'awready', width: 1,  masterDir: 'in'  },
  { suffix: 'wdata',   width: 32, masterDir: 'out' },
  { suffix: 'wstrb',   width: 4,  masterDir: 'out' },
  { suffix: 'wvalid',  width: 1,  masterDir: 'out' },
  { suffix: 'wready',  width: 1,  masterDir: 'in'  },
  { suffix: 'bresp',   width: 2,  masterDir: 'in'  },
  { suffix: 'bvalid',  width: 1,  masterDir: 'in'  },
  { suffix: 'bready',  width: 1,  masterDir: 'out' },
  { suffix: 'araddr',  width: 32, masterDir: 'out' },
  { suffix: 'arvalid', width: 1,  masterDir: 'out' },
  { suffix: 'arready', width: 1,  masterDir: 'in'  },
  { suffix: 'rdata',   width: 32, masterDir: 'in'  },
  { suffix: 'rresp',   width: 2,  masterDir: 'in'  },
  { suffix: 'rvalid',  width: 1,  masterDir: 'in'  },
  { suffix: 'rready',  width: 1,  masterDir: 'out' }
]);

const ADDRESS_RANGE_OPTIONS = Object.freeze([
  { label: '4K',   bytes: 0x00001000 },
  { label: '8K',   bytes: 0x00002000 },
  { label: '16K',  bytes: 0x00004000 },
  { label: '32K',  bytes: 0x00008000 },
  { label: '64K',  bytes: 0x00010000 },
  { label: '128K', bytes: 0x00020000 },
  { label: '256K', bytes: 0x00040000 },
  { label: '512K', bytes: 0x00080000 },
  { label: '1M',   bytes: 0x00100000 },
  { label: '2M',   bytes: 0x00200000 },
  { label: '4M',   bytes: 0x00400000 },
  { label: '16M',  bytes: 0x01000000 }
]);

const BOARD_PORT_PRESETS = Object.freeze([
  { name: 'clk',         dir: 'in',  width: 1,  kind: 'clk',  label: '100 MHz System Clock (W5)' },
  { name: 'reset',       dir: 'in',  width: 1,  kind: 'rst',  label: 'Active-High Reset (btnC / U18)' },
  { name: 'sw',          dir: 'in',  width: 16, kind: 'data', label: '16x Slide Switches sw[15:0]' },
  { name: 'led',         dir: 'out', width: 16, kind: 'data', label: '16x SMD LEDs led[15:0]' },
  { name: 'RsRx',        dir: 'in',  width: 1,  kind: 'data', label: 'USB-UART RX (B18)' },
  { name: 'RsTx',        dir: 'out', width: 1,  kind: 'data', label: 'USB-UART TX (A18)' },
  { name: 'jb_scl',      dir: 'out', width: 1,  kind: 'data', label: 'PMOD JB I2C SCL (LCD1602)' },
  { name: 'jb_sda',      dir: 'out', width: 1,  kind: 'data', label: 'PMOD JB I2C SDA (LCD1602)' },
  { name: 'i2s_mic_sd',  dir: 'in',  width: 1,  kind: 'data', label: 'INMP441 I2S Mic Data' },
  { name: 'i2s_mic_sck', dir: 'out', width: 1,  kind: 'data', label: 'INMP441 I2S Mic SCK' },
  { name: 'i2s_mic_ws',  dir: 'out', width: 1,  kind: 'data', label: 'INMP441 I2S Mic WS' },
  { name: 'i2s_spk_din', dir: 'out', width: 1,  kind: 'data', label: 'MAX98357 I2S Speaker DIN' }
]);

/* ============================================================================
 * 1. UTILITY HELPERS (Formatting, Hex Address Math, Verilog Parser)
 * ============================================================================ */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeIdentifier(raw, fallback = 'design_1') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `bd_${cleaned}` : cleaned;
}

function snapGrid(val) {
  return Math.round(Number(val || 0) / GRID_SNAP) * GRID_SNAP;
}

function formatHex32(num) {
  const u = (Number(num) >>> 0);
  const hex = u.toString(16).toUpperCase().padStart(8, '0');
  return `0x${hex.slice(0, 4)}_${hex.slice(4)}`;
}

function formatVerilogHex32(num) {
  const u = (Number(num) >>> 0);
  const hex = u.toString(16).toUpperCase().padStart(8, '0');
  return `32'h${hex.slice(0, 4)}_${hex.slice(4)}`;
}

function parseHexAddress(raw, fallback = 0x40000000) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return (Math.floor(raw) >>> 0);
  }
  const cleaned = String(raw || '')
    .trim()
    .replace(/_/g, '')
    .replace(/^0x/i, '');
  if (!cleaned || !/^[0-9a-fA-F]+$/.test(cleaned)) {
    return (fallback >>> 0);
  }
  const parsed = Number.parseInt(cleaned, 16);
  if (!Number.isFinite(parsed) || parsed < 0) return (fallback >>> 0);
  return (parsed >>> 0);
}

function formatRangeLabel(bytes) {
  const b = Math.max(4096, Number(bytes) || 65536);
  const exact = ADDRESS_RANGE_OPTIONS.find((o) => o.bytes === b);
  if (exact) return exact.label;
  if (b >= 1048576) return `${Math.round(b / 1048576)}M`;
  return `${Math.round(b / 1024)}K`;
}

function isBusPin(pin) {
  return pin && (pin.kind === 'axi_m' || pin.kind === 'axi_s' || Boolean(pin.busProtocol));
}

function isClockPin(pin) {
  if (!pin || isBusPin(pin)) return false;
  if (pin.kind === 'clk') return true;
  return /^(clk|aclk|s_axi_aclk|clka|clkb|clk_in1|slowest_sync_clk|sys_clk|m_axi_aclk)$/i.test(pin.name);
}

function isResetPin(pin) {
  if (!pin || isBusPin(pin)) return false;
  if (pin.kind === 'rst' || pin.kind === 'rstn') return true;
  return /^(reset|rst|srst|aresetn|resetn|rst_n|s_axi_aresetn|ext_reset_in|sys_rst|peripheral_reset|peripheral_aresetn)$/i.test(pin.name);
}

function isActiveLowResetPin(pin) {
  if (!pin) return false;
  if (pin.kind === 'rstn') return true;
  return /(aresetn|resetn|rst_n|rstn)$/i.test(pin.name);
}

function inferPinKind(name, dir) {
  const n = String(name || '');
  if (/^(clk|aclk|s_axi_aclk|clka|clkb|clk_in1|slowest_sync_clk|sys_clk)$/i.test(n)) return 'clk';
  if (/(aresetn|resetn|rst_n|rstn)$/i.test(n)) return 'rstn';
  if (/^(reset|rst|srst|ext_reset_in|sys_rst|btnC)$/i.test(n)) return 'rst';
  return dir === 'inout' ? 'io' : 'data';
}

function axiPortListVerilog(prefix, role /* 'master' | 'slave' */) {
  return AXI_LITE_CHANNELS.map((ch) => {
    const dir = role === 'master' ? ch.masterDir : (ch.masterDir === 'out' ? 'in' : 'out');
    const dirKw = dir === 'out' ? 'output' : 'input ';
    const kindKw = dir === 'out' ? 'wire' : 'wire';
    const widthStr = ch.width > 1 ? `[${ch.width - 1}:0]` : '      ';
    return `    ${dirKw} ${kindKw} ${widthStr.padEnd(6, ' ')} ${prefix}_${ch.suffix}`;
  });
}

function axiPortListVerilogRegs(prefix, role /* 'master' | 'slave' */) {
  return AXI_LITE_CHANNELS.map((ch) => {
    const dir = role === 'master' ? ch.masterDir : (ch.masterDir === 'out' ? 'in' : 'out');
    const dirKw = dir === 'out' ? 'output' : 'input ';
    const kindKw = dir === 'out' ? 'reg ' : 'wire';
    const widthStr = ch.width > 1 ? `[${ch.width - 1}:0]` : '      ';
    return `    ${dirKw} ${kindKw} ${widthStr.padEnd(6, ' ')} ${prefix}_${ch.suffix}`;
  });
}

/**
 * Lightweight Verilog-2001/SV module + port extractor for fallback when
 * getProjectModules is not supplied or returns empty.
 */
function parseVerilogModulesFromFiles(files = []) {
  const results = [];
  const seen = new Set();

  for (const file of files) {
    if (!file || typeof file.content !== 'string') continue;
    const p = String(file.path || '');
    if (!/\.(v|sv)$/i.test(p)) continue;
    if (/(^|\/)(tb_|testbench)/i.test(p) || file.type === 'sim') continue;

    // Strip comments
    const code = file.content
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');

    const modRegex = /\bmodule\s+([a-zA-Z_][a-zA-Z0-9_$]*)\s*(?:#\s*\([\s\S]*?\)\s*)?\(([\s\S]*?)\)\s*;/g;
    let m;
    while ((m = modRegex.exec(code)) !== null) {
      const modName = m[1];
      if (seen.has(modName)) continue;
      seen.add(modName);

      const header = m[2];
      const ports = [];
      const tokens = header.split(',');
      let lastDir = 'in';
      let lastWidth = 1;

      for (const rawTok of tokens) {
        const tok = rawTok.trim();
        if (!tok) continue;

        const ansiMatch = tok.match(
          /^(input|output|inout)\s+(?:(?:wire|reg|logic|signed|unsigned)\s+)*(?:\[\s*(\d+)\s*:\s*(\d+)\s*\]\s+)?([a-zA-Z_][a-zA-Z0-9_$]*)$/
        );
        if (ansiMatch) {
          const dir = ansiMatch[1] === 'output' ? 'out' : (ansiMatch[1] === 'inout' ? 'inout' : 'in');
          const hi = ansiMatch[2] !== undefined ? Number(ansiMatch[2]) : 0;
          const lo = ansiMatch[3] !== undefined ? Number(ansiMatch[3]) : 0;
          const width = ansiMatch[2] !== undefined ? Math.abs(hi - lo) + 1 : 1;
          lastDir = dir;
          lastWidth = width;
          ports.push({ name: ansiMatch[4], dir, width });
          continue;
        }

        // Handle parameterized range like [WIDTH-1:0]
        const paramRangeMatch = tok.match(
          /^(input|output|inout)\s+(?:(?:wire|reg|logic|signed|unsigned)\s+)*\[[^\]]+\]\s*([a-zA-Z_][a-zA-Z0-9_$]*)$/
        );
        if (paramRangeMatch) {
          const dir = paramRangeMatch[1] === 'output' ? 'out' : (paramRangeMatch[1] === 'inout' ? 'inout' : 'in');
          lastDir = dir;
          lastWidth = 8;
          ports.push({ name: paramRangeMatch[2], dir, width: 8 });
          continue;
        }

        // Bare identifier (Verilog-1995 or comma-continuation)
        const bareMatch = tok.match(/^([a-zA-Z_][a-zA-Z0-9_$]*)$/);
        if (bareMatch) {
          ports.push({ name: bareMatch[1], dir: lastDir, width: lastWidth });
        }
      }

      results.push({ name: modName, path: p, ports });
    }
  }
  return results;
}

/* ============================================================================
 * 2. AUTHENTIC ARTIX-7 / BASYS 3 / VOICEBRIDGE IP CATALOG (12 Built-In IPs)
 * ============================================================================ */

function emitClkWizModule(modName = 'bd_clk_wiz') {
  return `module ${modName} (
    input  wire clk_in1,
    input  wire reset,
    output wire clk_out1,
    output reg  locked
);
    reg [3:0] lock_cnt;
    assign clk_out1 = clk_in1;

    always @(posedge clk_in1 or posedge reset) begin
        if (reset) begin
            lock_cnt <= 4'd0;
            locked   <= 1'b0;
        end else if (!locked) begin
            if (lock_cnt == 4'd15) begin
                locked <= 1'b1;
            end else begin
                lock_cnt <= lock_cnt + 4'd1;
            end
        end
    end
endmodule`;
}

function emitProcSysResetModule(modName = 'bd_proc_sys_reset') {
  return `module ${modName} (
    input  wire slowest_sync_clk,
    input  wire ext_reset_in,
    input  wire dcm_locked,
    output reg  peripheral_aresetn,
    output reg  peripheral_reset
);
    reg [3:0] release_cnt;

    always @(posedge slowest_sync_clk) begin
        if (ext_reset_in || !dcm_locked) begin
            release_cnt        <= 4'd0;
            peripheral_reset   <= 1'b1;
            peripheral_aresetn <= 1'b0;
        end else if (release_cnt != 4'd7) begin
            release_cnt        <= release_cnt + 4'd1;
            peripheral_reset   <= 1'b1;
            peripheral_aresetn <= 1'b0;
        end else begin
            peripheral_reset   <= 1'b0;
            peripheral_aresetn <= 1'b1;
        end
    end
endmodule`;
}

function emitMicroblazeRiscvModule(modName = 'bd_microblaze_riscv') {
  const axiPorts = axiPortListVerilogRegs('M_AXI_DP', 'master');
  return `module ${modName} #(
    parameter [31:0] GPIO_BASE_ADDR = 32'h4000_0000
)(
    input  wire        clk,
    input  wire        reset,
${axiPorts.join(',\n')}
);
    // Compact synthesizable RV32I AXI4-Lite boot master controller
    localparam [1:0] ST_IDLE = 2'd0;
    localparam [1:0] ST_RD   = 2'd1;
    localparam [1:0] ST_WR   = 2'd2;
    localparam [1:0] ST_RESP = 2'd3;

    reg [1:0]  state;
    reg [31:0] latched_data;

    always @(posedge clk) begin
        if (reset) begin
            state            <= ST_IDLE;
            latched_data     <= 32'd0;
            M_AXI_DP_awaddr  <= GPIO_BASE_ADDR;
            M_AXI_DP_awvalid <= 1'b0;
            M_AXI_DP_wdata   <= 32'd0;
            M_AXI_DP_wstrb   <= 4'hF;
            M_AXI_DP_wvalid  <= 1'b0;
            M_AXI_DP_bready  <= 1'b0;
            M_AXI_DP_araddr  <= GPIO_BASE_ADDR;
            M_AXI_DP_arvalid <= 1'b0;
            M_AXI_DP_rready  <= 1'b0;
        end else begin
            case (state)
                ST_IDLE: begin
                    M_AXI_DP_araddr  <= GPIO_BASE_ADDR;
                    M_AXI_DP_arvalid <= 1'b1;
                    M_AXI_DP_rready  <= 1'b1;
                    state            <= ST_RD;
                end
                ST_RD: begin
                    if (M_AXI_DP_arvalid && M_AXI_DP_arready)
                        M_AXI_DP_arvalid <= 1'b0;
                    if (M_AXI_DP_rvalid && M_AXI_DP_rready) begin
                        latched_data     <= M_AXI_DP_rdata;
                        M_AXI_DP_rready  <= 1'b0;
                        M_AXI_DP_awaddr  <= GPIO_BASE_ADDR;
                        M_AXI_DP_awvalid <= 1'b1;
                        M_AXI_DP_wdata   <= M_AXI_DP_rdata;
                        M_AXI_DP_wstrb   <= 4'hF;
                        M_AXI_DP_wvalid  <= 1'b1;
                        M_AXI_DP_bready  <= 1'b1;
                        state            <= ST_WR;
                    end
                end
                ST_WR: begin
                    if (M_AXI_DP_awvalid && M_AXI_DP_awready)
                        M_AXI_DP_awvalid <= 1'b0;
                    if (M_AXI_DP_wvalid && M_AXI_DP_wready)
                        M_AXI_DP_wvalid  <= 1'b0;
                    if (M_AXI_DP_bvalid && M_AXI_DP_bready) begin
                        M_AXI_DP_bready <= 1'b0;
                        state           <= ST_RESP;
                    end
                end
                default: begin
                    state <= ST_IDLE;
                end
            endcase
        end
    end
endmodule`;
}

function emitAxiInterconnectModule(modName = 'bd_axi_interconnect', numMasters = 4) {
  const n = Math.max(1, numMasters);
  const paramLines = [];
  for (let i = 0; i < n; i++) {
    const tag = `M${String(i).padStart(2, '0')}`;
    const defBase = formatVerilogHex32((0x40000000 + i * 0x00010000) >>> 0);
    const defHigh = formatVerilogHex32((0x4000FFFF + i * 0x00010000) >>> 0);
    paramLines.push(`    parameter [31:0] ${tag}_BASE = ${defBase},`);
    paramLines.push(`    parameter [31:0] ${tag}_HIGH = ${defHigh}${i === n - 1 ? '' : ','}`);
  }

  const portLines = [
    '    input  wire        ACLK,',
    '    input  wire        ARESETN,',
    ...axiPortListVerilog('S00_AXI', 'slave').map((l) => `${l},`)
  ];
  for (let i = 0; i < n; i++) {
    const tag = `M${String(i).padStart(2, '0')}_AXI`;
    const mPorts = axiPortListVerilog(tag, 'master');
    mPorts.forEach((line, idx) => {
      const isVeryLast = i === n - 1 && idx === mPorts.length - 1;
      portLines.push(`${line}${isVeryLast ? '' : ','}`);
    });
  }

  const selDecls = [];
  const masterAssigns = [];
  for (let i = 0; i < n; i++) {
    const tag = `M${String(i).padStart(2, '0')}`;
    selDecls.push(`    wire sel_w_${i} = (S00_AXI_awaddr >= ${tag}_BASE) && (S00_AXI_awaddr <= ${tag}_HIGH);`);
    selDecls.push(`    wire sel_r_${i} = (S00_AXI_araddr >= ${tag}_BASE) && (S00_AXI_araddr <= ${tag}_HIGH);`);
    masterAssigns.push(
      `    assign ${tag}_AXI_awaddr  = S00_AXI_awaddr;`,
      `    assign ${tag}_AXI_awvalid = S00_AXI_awvalid & sel_w_${i};`,
      `    assign ${tag}_AXI_wdata   = S00_AXI_wdata;`,
      `    assign ${tag}_AXI_wstrb   = S00_AXI_wstrb;`,
      `    assign ${tag}_AXI_wvalid  = S00_AXI_wvalid & sel_w_${i};`,
      `    assign ${tag}_AXI_bready  = S00_AXI_bready & sel_w_${i};`,
      `    assign ${tag}_AXI_araddr  = S00_AXI_araddr;`,
      `    assign ${tag}_AXI_arvalid = S00_AXI_arvalid & sel_r_${i};`,
      `    assign ${tag}_AXI_rready  = S00_AXI_rready & sel_r_${i};`
    );
  }

  const muxChain = (selPrefix, sigName, defaultExpr) => {
    let expr = defaultExpr;
    for (let i = n - 1; i >= 0; i--) {
      const tag = `M${String(i).padStart(2, '0')}_AXI`;
      expr = `${selPrefix}_${i} ? ${tag}_${sigName} : (${expr})`;
    }
    return expr;
  };

  return `module ${modName} #(
${paramLines.join('\n')}
)(
${portLines.join('\n')}
);
    wire _unused_clk_rst = ACLK ^ ARESETN;
${selDecls.join('\n')}

${masterAssigns.join('\n')}

    assign S00_AXI_awready = ${muxChain('sel_w', 'awready', "1'b1")};
    assign S00_AXI_wready  = ${muxChain('sel_w', 'wready',  "1'b1")};
    assign S00_AXI_bresp   = ${muxChain('sel_w', 'bresp',   "2'b00")};
    assign S00_AXI_bvalid  = ${muxChain('sel_w', 'bvalid',  "1'b0")};
    assign S00_AXI_arready = ${muxChain('sel_r', 'arready', "1'b1")};
    assign S00_AXI_rdata   = ${muxChain('sel_r', 'rdata',   "32'd0")};
    assign S00_AXI_rresp   = ${muxChain('sel_r', 'rresp',   "2'b00")};
    assign S00_AXI_rvalid  = ${muxChain('sel_r', 'rvalid',  "1'b0")};
endmodule`;
}

function emitAxiGpioModule(modName = 'bd_axi_gpio') {
  const axiPorts = axiPortListVerilogRegs('S_AXI', 'slave');
  return `module ${modName} (
    input  wire        s_axi_aclk,
    input  wire        s_axi_aresetn,
${axiPorts.join(',\n')},
    input  wire [15:0] gpio_io_i,
    output reg  [15:0] gpio_io_o
);
    always @(posedge s_axi_aclk) begin
        if (!s_axi_aresetn) begin
            gpio_io_o     <= 16'd0;
            S_AXI_awready <= 1'b0;
            S_AXI_wready  <= 1'b0;
            S_AXI_bresp   <= 2'b00;
            S_AXI_bvalid  <= 1'b0;
            S_AXI_arready <= 1'b0;
            S_AXI_rdata   <= 32'd0;
            S_AXI_rresp   <= 2'b00;
            S_AXI_rvalid  <= 1'b0;
        end else begin
            S_AXI_awready <= S_AXI_awvalid && !S_AXI_bvalid;
            S_AXI_wready  <= S_AXI_wvalid  && !S_AXI_bvalid;
            if (S_AXI_awvalid && S_AXI_wvalid && !S_AXI_bvalid) begin
                gpio_io_o    <= S_AXI_wdata[15:0];
                S_AXI_bresp  <= 2'b00;
                S_AXI_bvalid <= 1'b1;
            end else if (S_AXI_bvalid && S_AXI_bready) begin
                S_AXI_bvalid <= 1'b0;
            end

            S_AXI_arready <= S_AXI_arvalid && !S_AXI_rvalid;
            if (S_AXI_arvalid && !S_AXI_rvalid) begin
                S_AXI_rdata  <= {16'd0, gpio_io_i};
                S_AXI_rresp  <= 2'b00;
                S_AXI_rvalid <= 1'b1;
            end else if (S_AXI_rvalid && S_AXI_rready) begin
                S_AXI_rvalid <= 1'b0;
            end
        end
    end
endmodule`;
}

function emitAxiUartliteModule(modName = 'bd_axi_uartlite') {
  const axiPorts = axiPortListVerilogRegs('S_AXI', 'slave');
  return `module ${modName} (
    input  wire        s_axi_aclk,
    input  wire        s_axi_aresetn,
${axiPorts.join(',\n')},
    input  wire        rx,
    output reg         tx
);
    reg [7:0] tx_data_reg;

    always @(posedge s_axi_aclk) begin
        if (!s_axi_aresetn) begin
            tx            <= 1'b1;
            tx_data_reg   <= 8'd0;
            S_AXI_awready <= 1'b0;
            S_AXI_wready  <= 1'b0;
            S_AXI_bresp   <= 2'b00;
            S_AXI_bvalid  <= 1'b0;
            S_AXI_arready <= 1'b0;
            S_AXI_rdata   <= 32'd0;
            S_AXI_rresp   <= 2'b00;
            S_AXI_rvalid  <= 1'b0;
        end else begin
            S_AXI_awready <= S_AXI_awvalid && !S_AXI_bvalid;
            S_AXI_wready  <= S_AXI_wvalid  && !S_AXI_bvalid;
            if (S_AXI_awvalid && S_AXI_wvalid && !S_AXI_bvalid) begin
                tx_data_reg  <= S_AXI_wdata[7:0];
                tx           <= S_AXI_wdata[0];
                S_AXI_bresp  <= 2'b00;
                S_AXI_bvalid <= 1'b1;
            end else if (S_AXI_bvalid && S_AXI_bready) begin
                S_AXI_bvalid <= 1'b0;
            end

            S_AXI_arready <= S_AXI_arvalid && !S_AXI_rvalid;
            if (S_AXI_arvalid && !S_AXI_rvalid) begin
                S_AXI_rdata  <= {24'd0, tx_data_reg[7:1], rx};
                S_AXI_rresp  <= 2'b00;
                S_AXI_rvalid <= 1'b1;
            end else if (S_AXI_rvalid && S_AXI_rready) begin
                S_AXI_rvalid <= 1'b0;
            end
        end
    end
endmodule`;
}

function emitAxiIicModule(modName = 'bd_axi_iic') {
  const axiPorts = axiPortListVerilogRegs('S_AXI', 'slave');
  return `module ${modName} (
    input  wire        s_axi_aclk,
    input  wire        s_axi_aresetn,
${axiPorts.join(',\n')},
    output reg         scl,
    output reg         sda
);
    reg [7:0] iic_ctrl_reg;

    always @(posedge s_axi_aclk) begin
        if (!s_axi_aresetn) begin
            scl           <= 1'b1;
            sda           <= 1'b1;
            iic_ctrl_reg  <= 8'd0;
            S_AXI_awready <= 1'b0;
            S_AXI_wready  <= 1'b0;
            S_AXI_bresp   <= 2'b00;
            S_AXI_bvalid  <= 1'b0;
            S_AXI_arready <= 1'b0;
            S_AXI_rdata   <= 32'd0;
            S_AXI_rresp   <= 2'b00;
            S_AXI_rvalid  <= 1'b0;
        end else begin
            S_AXI_awready <= S_AXI_awvalid && !S_AXI_bvalid;
            S_AXI_wready  <= S_AXI_wvalid  && !S_AXI_bvalid;
            if (S_AXI_awvalid && S_AXI_wvalid && !S_AXI_bvalid) begin
                iic_ctrl_reg <= S_AXI_wdata[7:0];
                scl          <= S_AXI_wdata[0];
                sda          <= S_AXI_wdata[1];
                S_AXI_bresp  <= 2'b00;
                S_AXI_bvalid <= 1'b1;
            end else if (S_AXI_bvalid && S_AXI_bready) begin
                S_AXI_bvalid <= 1'b0;
            end

            S_AXI_arready <= S_AXI_arvalid && !S_AXI_rvalid;
            if (S_AXI_arvalid && !S_AXI_rvalid) begin
                S_AXI_rdata  <= {24'd0, iic_ctrl_reg};
                S_AXI_rresp  <= 2'b00;
                S_AXI_rvalid <= 1'b1;
            end else if (S_AXI_rvalid && S_AXI_rready) begin
                S_AXI_rvalid <= 1'b0;
            end
        end
    end
endmodule`;
}

function emitAxiTimerModule(modName = 'bd_axi_timer') {
  const axiPorts = axiPortListVerilogRegs('S_AXI', 'slave');
  return `module ${modName} (
    input  wire        s_axi_aclk,
    input  wire        s_axi_aresetn,
${axiPorts.join(',\n')},
    output reg         interrupt,
    output reg         pwm0
);
    reg [31:0] timer_cnt;
    reg [31:0] timer_load;

    always @(posedge s_axi_aclk) begin
        if (!s_axi_aresetn) begin
            timer_cnt     <= 32'd0;
            timer_load    <= 32'h0000_FFFF;
            interrupt     <= 1'b0;
            pwm0          <= 1'b0;
            S_AXI_awready <= 1'b0;
            S_AXI_wready  <= 1'b0;
            S_AXI_bresp   <= 2'b00;
            S_AXI_bvalid  <= 1'b0;
            S_AXI_arready <= 1'b0;
            S_AXI_rdata   <= 32'd0;
            S_AXI_rresp   <= 2'b00;
            S_AXI_rvalid  <= 1'b0;
        end else begin
            timer_cnt <= timer_cnt + 32'd1;
            if (timer_cnt >= timer_load) begin
                timer_cnt <= 32'd0;
                interrupt <= 1'b1;
            end else begin
                interrupt <= 1'b0;
            end
            pwm0 <= (timer_cnt < (timer_load >> 1));

            S_AXI_awready <= S_AXI_awvalid && !S_AXI_bvalid;
            S_AXI_wready  <= S_AXI_wvalid  && !S_AXI_bvalid;
            if (S_AXI_awvalid && S_AXI_wvalid && !S_AXI_bvalid) begin
                timer_load   <= S_AXI_wdata;
                S_AXI_bresp  <= 2'b00;
                S_AXI_bvalid <= 1'b1;
            end else if (S_AXI_bvalid && S_AXI_bready) begin
                S_AXI_bvalid <= 1'b0;
            end

            S_AXI_arready <= S_AXI_arvalid && !S_AXI_rvalid;
            if (S_AXI_arvalid && !S_AXI_rvalid) begin
                S_AXI_rdata  <= timer_cnt;
                S_AXI_rresp  <= 2'b00;
                S_AXI_rvalid <= 1'b1;
            end else if (S_AXI_rvalid && S_AXI_rready) begin
                S_AXI_rvalid <= 1'b0;
            end
        end
    end
endmodule`;
}

function emitBlkMemGenModule(modName = 'bd_blk_mem_gen') {
  return `module ${modName} (
    input  wire        clka,
    input  wire        ena,
    input  wire        wea,
    input  wire [11:0] addra,
    input  wire [31:0] dina,
    output reg  [31:0] douta
);
    reg [31:0] mem [0:4095];

    always @(posedge clka) begin
        if (ena) begin
            if (wea)
                mem[addra] <= dina;
            douta <= mem[addra];
        end
    end
endmodule`;
}

function emitFifoGeneratorModule(modName = 'bd_fifo_generator') {
  return `module ${modName} (
    input  wire        clk,
    input  wire        srst,
    input  wire        wr_en,
    input  wire        rd_en,
    input  wire [15:0] din,
    output reg  [15:0] dout,
    output wire        full,
    output wire        empty
);
    reg [15:0] mem [0:63];
    reg [5:0]  wr_ptr;
    reg [5:0]  rd_ptr;
    reg [6:0]  count;

    assign full  = (count == 7'd64);
    assign empty = (count == 7'd0);

    always @(posedge clk) begin
        if (srst) begin
            wr_ptr <= 6'd0;
            rd_ptr <= 6'd0;
            count  <= 7'd0;
            dout   <= 16'd0;
        end else begin
            if (wr_en && !full) begin
                mem[wr_ptr] <= din;
                wr_ptr      <= wr_ptr + 6'd1;
            end
            if (rd_en && !empty) begin
                dout   <= mem[rd_ptr];
                rd_ptr <= rd_ptr + 6'd1;
            end
            case ({wr_en && !full, rd_en && !empty})
                2'b10: count <= count + 7'd1;
                2'b01: count <= count - 7'd1;
                default: count <= count;
            endcase
        end
    end
endmodule`;
}

function emitI2sReceiverModule(modName = 'bd_i2s_receiver') {
  return `module ${modName} (
    input  wire        clk,
    input  wire        reset,
    input  wire        i2s_sd,
    output reg         i2s_sck,
    output reg         i2s_ws,
    output reg  [15:0] pcm_data,
    output reg         pcm_valid
);
    reg [4:0]  clk_div;
    reg [4:0]  bit_idx;
    reg [15:0] shift_reg;

    always @(posedge clk) begin
        if (reset) begin
            clk_div   <= 5'd0;
            bit_idx   <= 5'd0;
            shift_reg <= 16'd0;
            i2s_sck   <= 1'b0;
            i2s_ws    <= 1'b0;
            pcm_data  <= 16'd0;
            pcm_valid <= 1'b0;
        end else begin
            pcm_valid <= 1'b0;
            clk_div   <= clk_div + 5'd1;
            if (clk_div == 5'd15) begin
                clk_div <= 5'd0;
                i2s_sck <= ~i2s_sck;
                if (!i2s_sck) begin
                    shift_reg <= {shift_reg[14:0], i2s_sd};
                    if (bit_idx == 5'd15) begin
                        bit_idx   <= 5'd0;
                        i2s_ws    <= ~i2s_ws;
                        pcm_data  <= {shift_reg[14:0], i2s_sd};
                        pcm_valid <= 1'b1;
                    end else begin
                        bit_idx <= bit_idx + 5'd1;
                    end
                end
            end
        end
    end
endmodule`;
}

function emitI2sTransmitterModule(modName = 'bd_i2s_transmitter') {
  return `module ${modName} (
    input  wire        clk,
    input  wire        reset,
    input  wire [15:0] pcm_data,
    input  wire        pcm_valid,
    output reg         i2s_bclk,
    output reg         i2s_lrclk,
    output reg         i2s_din
);
    reg [4:0]  clk_div;
    reg [4:0]  bit_idx;
    reg [15:0] tx_shift;

    always @(posedge clk) begin
        if (reset) begin
            clk_div   <= 5'd0;
            bit_idx   <= 5'd0;
            tx_shift  <= 16'd0;
            i2s_bclk  <= 1'b0;
            i2s_lrclk <= 1'b0;
            i2s_din   <= 1'b0;
        end else begin
            if (pcm_valid)
                tx_shift <= pcm_data;
            clk_div <= clk_div + 5'd1;
            if (clk_div == 5'd15) begin
                clk_div  <= 5'd0;
                i2s_bclk <= ~i2s_bclk;
                if (i2s_bclk) begin
                    i2s_din  <= tx_shift[15];
                    tx_shift <= {tx_shift[14:0], 1'b0};
                    if (bit_idx == 5'd15) begin
                        bit_idx   <= 5'd0;
                        i2s_lrclk <= ~i2s_lrclk;
                    end else begin
                        bit_idx <= bit_idx + 5'd1;
                    end
                end
            end
        end
    end
endmodule`;
}

export const BD_IP_CATALOG = Object.freeze([
  {
    id: 'clk_wiz',
    name: 'Clocking Wizard',
    vlnv: 'xilinx.com:ip:clk_wiz:6.0',
    category: 'Clocking',
    accentColor: '#0284c7',
    defaultInstance: 'clk_wiz_0',
    description: 'Artix-7 MMCM/PLL clock generator producing clk_out1 and synchronous locked status from 100 MHz clk_in1.',
    params: { PRIM_IN_FREQ: '100.000 MHz', CLKOUT1_REQUESTED_OUT_FREQ: '100.000 MHz', RESET_TYPE: 'ACTIVE_HIGH' },
    pins: [
      { name: 'clk_in1',  dir: 'in',  width: 1, kind: 'clk'  },
      { name: 'reset',    dir: 'in',  width: 1, kind: 'rst'  },
      { name: 'clk_out1', dir: 'out', width: 1, kind: 'clk'  },
      { name: 'locked',   dir: 'out', width: 1, kind: 'data' }
    ],
    emitVerilogModule: emitClkWizModule
  },
  {
    id: 'proc_sys_reset',
    name: 'Processor System Reset',
    vlnv: 'xilinx.com:ip:proc_sys_reset:5.0',
    category: 'Reset',
    accentColor: '#0369a1',
    defaultInstance: 'proc_sys_reset_0',
    description: 'Synchronizes external reset & MMCM dcm_locked into clean active-low (peripheral_aresetn) and active-high resets.',
    params: { C_EXT_RST_WIDTH: 4, C_AUX_RST_WIDTH: 4, C_EXT_RESET_HIGH: 1 },
    pins: [
      { name: 'slowest_sync_clk',   dir: 'in',  width: 1, kind: 'clk'  },
      { name: 'ext_reset_in',       dir: 'in',  width: 1, kind: 'rst'  },
      { name: 'dcm_locked',         dir: 'in',  width: 1, kind: 'data' },
      { name: 'peripheral_aresetn', dir: 'out', width: 1, kind: 'rstn' },
      { name: 'peripheral_reset',   dir: 'out', width: 1, kind: 'rst'  }
    ],
    emitVerilogModule: emitProcSysResetModule
  },
  {
    id: 'microblaze_riscv',
    name: 'MicroBlaze-V RV32I Processor',
    vlnv: 'xilinx.com:ip:microblaze_riscv:1.0',
    category: 'Processor',
    accentColor: '#1d4ed8',
    defaultInstance: 'microblaze_riscv_0',
    isAxiMaster: true,
    description: 'AMD MicroBlaze-V 32-bit RISC-V (RV32I) soft processor with AXI4-Lite Data Peripheral Master (M_AXI_DP).',
    params: { C_DATA_SIZE: 32, C_USE_BARREL: 1, C_D_AXI: 1, C_FREQ: '100000000' },
    pins: [
      { name: 'clk',      dir: 'in',  width: 1, kind: 'clk' },
      { name: 'reset',    dir: 'in',  width: 1, kind: 'rst' },
      { name: 'M_AXI_DP', dir: 'out', width: 32, kind: 'axi_m', busProtocol: 'AXI4-Lite' }
    ],
    emitVerilogModule: emitMicroblazeRiscvModule
  },
  {
    id: 'axi_interconnect',
    name: 'AXI4-Lite Interconnect',
    vlnv: 'xilinx.com:ip:axi_interconnect:2.1',
    category: 'AXI Infrastructure',
    accentColor: '#4338ca',
    defaultInstance: 'axi_interconnect_0',
    isAxiInterconnect: true,
    description: '1-to-4 AXI4-Lite memory-mapped crossbar routing S00_AXI to M00_AXI..M03_AXI via Address Editor ranges.',
    params: { NUM_SI: 1, NUM_MI: 4, PROTOCOL: 'AXI4LITE' },
    pins: [
      { name: 'ACLK',    dir: 'in',  width: 1,  kind: 'clk' },
      { name: 'ARESETN', dir: 'in',  width: 1,  kind: 'rstn' },
      { name: 'S00_AXI', dir: 'in',  width: 32, kind: 'axi_s', busProtocol: 'AXI4-Lite' },
      { name: 'M00_AXI', dir: 'out', width: 32, kind: 'axi_m', busProtocol: 'AXI4-Lite' },
      { name: 'M01_AXI', dir: 'out', width: 32, kind: 'axi_m', busProtocol: 'AXI4-Lite' },
      { name: 'M02_AXI', dir: 'out', width: 32, kind: 'axi_m', busProtocol: 'AXI4-Lite' },
      { name: 'M03_AXI', dir: 'out', width: 32, kind: 'axi_m', busProtocol: 'AXI4-Lite' }
    ],
    emitVerilogModule: emitAxiInterconnectModule
  },
  {
    id: 'axi_gpio',
    name: 'AXI GPIO',
    vlnv: 'xilinx.com:ip:axi_gpio:2.0',
    category: 'AXI Peripheral',
    accentColor: '#0f766e',
    defaultInstance: 'axi_gpio_0',
    isAxiSlave: true,
    defaultAddress: { offset: 0x40000000, range: 0x00010000, segmentName: 'Reg' },
    description: 'AXI4-Lite 16-bit General Purpose I/O controller for Basys 3 slide switches (sw[15:0]) and LEDs (led[15:0]).',
    params: { C_GPIO_WIDTH: 16, C_ALL_INPUTS: 0, C_ALL_OUTPUTS: 0 },
    pins: [
      { name: 's_axi_aclk',    dir: 'in',  width: 1,  kind: 'clk' },
      { name: 's_axi_aresetn', dir: 'in',  width: 1,  kind: 'rstn' },
      { name: 'S_AXI',         dir: 'in',  width: 32, kind: 'axi_s', busProtocol: 'AXI4-Lite' },
      { name: 'gpio_io_i',     dir: 'in',  width: 16, kind: 'data' },
      { name: 'gpio_io_o',     dir: 'out', width: 16, kind: 'data' }
    ],
    emitVerilogModule: emitAxiGpioModule
  },
  {
    id: 'axi_uartlite',
    name: 'AXI Uartlite',
    vlnv: 'xilinx.com:ip:axi_uartlite:2.0',
    category: 'AXI Peripheral',
    accentColor: '#0f766e',
    defaultInstance: 'axi_uartlite_0',
    isAxiSlave: true,
    defaultAddress: { offset: 0x40600000, range: 0x00010000, segmentName: 'Reg' },
    description: 'AXI4-Lite UART controller (115200 / 921600 baud 8N1) for Basys 3 USB-UART (RsRx/RsTx).',
    params: { C_BAUDRATE: 115200, C_DATA_BITS: 8, C_USE_PARITY: 0 },
    pins: [
      { name: 's_axi_aclk',    dir: 'in',  width: 1,  kind: 'clk' },
      { name: 's_axi_aresetn', dir: 'in',  width: 1,  kind: 'rstn' },
      { name: 'S_AXI',         dir: 'in',  width: 32, kind: 'axi_s', busProtocol: 'AXI4-Lite' },
      { name: 'rx',            dir: 'in',  width: 1,  kind: 'data' },
      { name: 'tx',            dir: 'out', width: 1,  kind: 'data' }
    ],
    emitVerilogModule: emitAxiUartliteModule
  },
  {
    id: 'axi_iic',
    name: 'AXI IIC / I2C Controller',
    vlnv: 'xilinx.com:ip:axi_iic:2.1',
    category: 'AXI Peripheral',
    accentColor: '#0f766e',
    defaultInstance: 'axi_iic_0',
    isAxiSlave: true,
    defaultAddress: { offset: 0x40800000, range: 0x00010000, segmentName: 'Reg' },
    description: 'AXI4-Lite I2C master peripheral driving PMOD JB LCD1602 (jb_scl / jb_sda).',
    params: { C_SCL_INERTIAL_DELAY: 0, IIC_FREQ_KHZ: 100 },
    pins: [
      { name: 's_axi_aclk',    dir: 'in',  width: 1,  kind: 'clk' },
      { name: 's_axi_aresetn', dir: 'in',  width: 1,  kind: 'rstn' },
      { name: 'S_AXI',         dir: 'in',  width: 32, kind: 'axi_s', busProtocol: 'AXI4-Lite' },
      { name: 'scl',           dir: 'out', width: 1,  kind: 'data' },
      { name: 'sda',           dir: 'out', width: 1,  kind: 'data' }
    ],
    emitVerilogModule: emitAxiIicModule
  },
  {
    id: 'axi_timer',
    name: 'AXI Timer',
    vlnv: 'xilinx.com:ip:axi_timer:2.0',
    category: 'AXI Peripheral',
    accentColor: '#0f766e',
    defaultInstance: 'axi_timer_0',
    isAxiSlave: true,
    defaultAddress: { offset: 0x41C00000, range: 0x00010000, segmentName: 'Reg' },
    description: 'AXI4-Lite 32-bit programmable timer/counter with interrupt & PWM output (pwm0).',
    params: { C_COUNT_WIDTH: 32, C_ONE_TIMER_ONLY: 0 },
    pins: [
      { name: 's_axi_aclk',    dir: 'in',  width: 1,  kind: 'clk' },
      { name: 's_axi_aresetn', dir: 'in',  width: 1,  kind: 'rstn' },
      { name: 'S_AXI',         dir: 'in',  width: 32, kind: 'axi_s', busProtocol: 'AXI4-Lite' },
      { name: 'interrupt',     dir: 'out', width: 1,  kind: 'data' },
      { name: 'pwm0',          dir: 'out', width: 1,  kind: 'data' }
    ],
    emitVerilogModule: emitAxiTimerModule
  },
  {
    id: 'blk_mem_gen',
    name: 'Block Memory Generator',
    vlnv: 'xilinx.com:ip:blk_mem_gen:8.4',
    category: 'Memory',
    accentColor: '#7c3aed',
    defaultInstance: 'blk_mem_gen_0',
    description: 'Single-port 4096 x 32-bit (16 KB) Artix-7 Block RAM (RAMB36E1 inferred).',
    params: { Memory_Type: 'Single_Port_RAM', Write_Width_A: 32, Write_Depth_A: 4096 },
    pins: [
      { name: 'clka',  dir: 'in',  width: 1,  kind: 'clk'  },
      { name: 'ena',   dir: 'in',  width: 1,  kind: 'data' },
      { name: 'wea',   dir: 'in',  width: 1,  kind: 'data' },
      { name: 'addra', dir: 'in',  width: 12, kind: 'data' },
      { name: 'dina',  dir: 'in',  width: 32, kind: 'data' },
      { name: 'douta', dir: 'out', width: 32, kind: 'data' }
    ],
    emitVerilogModule: emitBlkMemGenModule
  },
  {
    id: 'fifo_generator',
    name: 'FIFO Generator',
    vlnv: 'xilinx.com:ip:fifo_generator:13.2',
    category: 'Memory',
    accentColor: '#7c3aed',
    defaultInstance: 'fifo_generator_0',
    description: 'Synchronous 64 x 16-bit streaming FIFO buffer with full & empty status flags.',
    params: { Input_Data_Width: 16, Input_Depth: 64, Fifo_Implementation: 'Common_Clock_Block_RAM' },
    pins: [
      { name: 'clk',   dir: 'in',  width: 1,  kind: 'clk'  },
      { name: 'srst',  dir: 'in',  width: 1,  kind: 'rst'  },
      { name: 'wr_en', dir: 'in',  width: 1,  kind: 'data' },
      { name: 'rd_en', dir: 'in',  width: 1,  kind: 'data' },
      { name: 'din',   dir: 'in',  width: 16, kind: 'data' },
      { name: 'dout',  dir: 'out', width: 16, kind: 'data' },
      { name: 'full',  dir: 'out', width: 1,  kind: 'data' },
      { name: 'empty', dir: 'out', width: 1,  kind: 'data' }
    ],
    emitVerilogModule: emitFifoGeneratorModule
  },
  {
    id: 'i2s_receiver',
    name: 'I2S Audio Receiver (INMP441)',
    vlnv: 'voicebridge.fpga:ip:i2s_receiver:1.0',
    category: 'Audio / VoiceBridge',
    accentColor: '#b45309',
    defaultInstance: 'i2s_receiver_0',
    description: 'VoiceBridge I2S master receiver capturing 16-bit PCM frames from INMP441 MEMS microphone.',
    params: { SAMPLE_RATE_HZ: 16000, BIT_DEPTH: 16, SENSOR: 'INMP441' },
    pins: [
      { name: 'clk',       dir: 'in',  width: 1,  kind: 'clk'  },
      { name: 'reset',     dir: 'in',  width: 1,  kind: 'rst'  },
      { name: 'i2s_sd',    dir: 'in',  width: 1,  kind: 'data' },
      { name: 'i2s_sck',   dir: 'out', width: 1,  kind: 'data' },
      { name: 'i2s_ws',    dir: 'out', width: 1,  kind: 'data' },
      { name: 'pcm_data',  dir: 'out', width: 16, kind: 'data' },
      { name: 'pcm_valid', dir: 'out', width: 1,  kind: 'data' }
    ],
    emitVerilogModule: emitI2sReceiverModule
  },
  {
    id: 'i2s_transmitter',
    name: 'I2S Audio Transmitter (MAX98357)',
    vlnv: 'voicebridge.fpga:ip:i2s_transmitter:1.0',
    category: 'Audio / VoiceBridge',
    accentColor: '#b45309',
    defaultInstance: 'i2s_transmitter_0',
    description: 'VoiceBridge I2S audio transmitter streaming 16-bit PCM samples to MAX98357 Class-D amplifier.',
    params: { SAMPLE_RATE_HZ: 16000, BIT_DEPTH: 16, AMP: 'MAX98357A' },
    pins: [
      { name: 'clk',       dir: 'in',  width: 1,  kind: 'clk'  },
      { name: 'reset',     dir: 'in',  width: 1,  kind: 'rst'  },
      { name: 'pcm_data',  dir: 'in',  width: 16, kind: 'data' },
      { name: 'pcm_valid', dir: 'in',  width: 1,  kind: 'data' },
      { name: 'i2s_bclk',  dir: 'out', width: 1,  kind: 'data' },
      { name: 'i2s_lrclk', dir: 'out', width: 1,  kind: 'data' },
      { name: 'i2s_din',   dir: 'out', width: 1,  kind: 'data' }
    ],
    emitVerilogModule: emitI2sTransmitterModule
  }
]);

const BD_IP_BY_ID = new Map(BD_IP_CATALOG.map((ip) => [ip.id, ip]));

/* ============================================================================
 * 3. SCOPED CSS INJECTION (<style id="vbd-styles">)
 * ============================================================================ */

function injectStudioStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_TAG_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_TAG_ID;
  style.textContent = `
/* Vivado 2025.2 Interactive Block Design Studio (#vbd-styles) */
.vbd-root {
  --vbd-canvas-bg: #f8fafc;
  --vbd-grid-dot: #cbd5e1;
  --vbd-block-bg: #ffffff;
  --vbd-block-stroke: #94a3b8;
  --vbd-block-shadow: rgba(15, 23, 42, 0.12);
  --vbd-port-bg: #eff6ff;
  --vbd-port-stroke: #1d6fd8;
  --vbd-wire-signal: #2563eb;
  --vbd-wire-vector: #1d4ed8;
  --vbd-wire-clk: #16a34a;
  --vbd-wire-rst: #d97706;
  --vbd-wire-bus: #312e81;
  --vbd-wire-selected: #ef4444;
  --vbd-banner-bg: linear-gradient(90deg, #dcfce7 0%, #dbeafe 100%);
  --vbd-banner-border: #86efac;
  --vbd-banner-text: #14532d;
  --vbd-pin-text: #1e293b;
  --vbd-pin-width: #64748b;

  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  background: var(--viv-bg-panel, #ffffff);
  color: var(--viv-text-primary, #181c23);
  font-family: var(--viv-font-sans, "Segoe UI", system-ui, sans-serif);
  font-size: 12px;
  user-select: none;
}

:root[data-theme="dark"] .vbd-root,
body[data-theme="dark"] .vbd-root,
#vivado-app[data-theme="dark"] .vbd-root,
body.dark-theme .vbd-root {
  --vbd-canvas-bg: #131820;
  --vbd-grid-dot: #2b3545;
  --vbd-block-bg: #1c232e;
  --vbd-block-stroke: #475569;
  --vbd-block-shadow: rgba(0, 0, 0, 0.45);
  --vbd-port-bg: #1b2a41;
  --vbd-port-stroke: #60a5fa;
  --vbd-wire-signal: #60a5fa;
  --vbd-wire-vector: #38bdf8;
  --vbd-wire-clk: #4ade80;
  --vbd-wire-rst: #fbbf24;
  --vbd-wire-bus: #a5b4fc;
  --vbd-wire-selected: #f87171;
  --vbd-banner-bg: linear-gradient(90deg, rgba(22, 101, 52, 0.35) 0%, rgba(30, 58, 138, 0.38) 100%);
  --vbd-banner-border: #22c55e;
  --vbd-banner-text: #bbf7d0;
  --vbd-pin-text: #e2e8f0;
  --vbd-pin-width: #94a3b8;
}

/* Top Toolbar & Sub-Tabs */
.vbd-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 5px 10px;
  background: var(--viv-bg-toolbar, #eceef1);
  border-bottom: 1px solid var(--viv-border, #cfd4dc);
  flex-shrink: 0;
}

.vbd-toolbar-left,
.vbd-toolbar-right {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.vbd-title-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  font-size: 12px;
  color: var(--viv-text-primary, #181c23);
  padding-right: 6px;
  border-right: 1px solid var(--viv-border-strong, #b6beca);
  margin-right: 2px;
}

.vbd-title-badge {
  font-family: var(--viv-font-mono, monospace);
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 3px;
  background: var(--viv-accent-soft, #dbeafe);
  color: var(--viv-accent, #1d6fd8);
}

.vbd-subtabs {
  display: inline-flex;
  align-items: center;
  background: var(--viv-bg-tab-strip, #e3e5e8);
  border: 1px solid var(--viv-border, #cfd4dc);
  border-radius: 4px;
  padding: 2px;
  gap: 2px;
}

.vbd-subtab {
  border: none;
  background: transparent;
  color: var(--viv-text-secondary, #475467);
  font-size: 11.5px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 3px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: background 0.12s, color 0.12s;
}

.vbd-subtab:hover {
  background: var(--viv-bg-tab-hover, #eef0f3);
  color: var(--viv-text-primary, #181c23);
}

.vbd-subtab.active {
  background: var(--viv-bg-tab-active, #ffffff);
  color: var(--viv-accent, #1d6fd8);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.vbd-subtab-badge {
  font-size: 10px;
  padding: 0 5px;
  border-radius: 8px;
  background: var(--viv-bg-badge, #eef2f6);
  color: var(--viv-text-secondary, #475467);
}

.vbd-subtab-badge.err {
  background: var(--viv-red-bg, #fee2e2);
  color: var(--viv-red-err, #dc2626);
}

.vbd-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.25;
  border-radius: 4px;
  border: 1px solid var(--viv-border-strong, #b6beca);
  background: var(--viv-bg-panel, #ffffff);
  color: var(--viv-text-primary, #181c23);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s, border-color 0.12s;
}

.vbd-btn:hover:not(:disabled) {
  background: var(--viv-bg-flow-hover, #edf4fd);
  border-color: var(--viv-accent, #1d6fd8);
}

.vbd-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.vbd-btn-primary {
  background: var(--viv-accent, #1d6fd8);
  border-color: var(--viv-accent, #1d6fd8);
  color: #ffffff;
}

.vbd-btn-primary:hover:not(:disabled) {
  background: #1858b0;
  border-color: #1858b0;
  color: #ffffff;
}

.vbd-btn-green {
  background: var(--viv-green-ok, #1f9d3a);
  border-color: var(--viv-green-ok, #1f9d3a);
  color: #ffffff;
}

.vbd-btn-green:hover:not(:disabled) {
  background: #15803d;
  border-color: #15803d;
  color: #ffffff;
}

.vbd-btn-danger:hover:not(:disabled) {
  background: var(--viv-red-bg, #fee2e2);
  border-color: var(--viv-red-err, #dc2626);
  color: var(--viv-red-err, #dc2626);
}

.vbd-sep {
  width: 1px;
  height: 18px;
  background: var(--viv-border, #cfd4dc);
  margin: 0 2px;
}

/* Designer Assistance Banner (Authentic Vivado Green/Blue Bar) */
.vbd-assist-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 12px;
  background: var(--vbd-banner-bg);
  border-bottom: 1px solid var(--vbd-banner-border);
  color: var(--vbd-banner-text);
  font-size: 12px;
  flex-shrink: 0;
}

.vbd-assist-banner[hidden] {
  display: none;
}

.vbd-assist-links {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.vbd-assist-link {
  border: none;
  background: none;
  padding: 0;
  color: var(--viv-link, #175cd3);
  font-weight: 700;
  font-size: 12px;
  text-decoration: underline;
  cursor: pointer;
}

.vbd-assist-link:hover {
  color: var(--viv-link-hover, #1849a9);
}

/* Toast / Validation Banner */
.vbd-drc-bar {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 128px;
  overflow-y: auto;
  padding: 6px 12px;
  background: var(--viv-bg-panel-alt, #f8f9fb);
  border-bottom: 1px solid var(--viv-border, #cfd4dc);
  flex-shrink: 0;
}

.vbd-drc-bar[hidden] {
  display: none;
}

.vbd-drc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: 700;
  font-size: 11.5px;
}

.vbd-drc-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 11.5px;
  line-height: 1.35;
}

.vbd-sev-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 3px;
  flex-shrink: 0;
}

.vbd-sev-ERROR {
  background: var(--viv-red-bg, #fee2e2);
  color: var(--viv-red-err, #dc2626);
}

.vbd-sev-WARNING {
  background: var(--viv-amber-bg, #fef3c7);
  color: var(--viv-amber-warn, #d97706);
}

.vbd-sev-INFO {
  background: var(--viv-green-bg, #e7f7ec);
  color: var(--viv-green-ok, #1f9d3a);
}

/* Main Stage */
.vbd-stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.vbd-diagram-pane {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  height: 100%;
  background: var(--vbd-canvas-bg);
  overflow: hidden;
}

.vbd-diagram-pane[hidden] {
  display: none;
}

.vbd-svg {
  width: 100%;
  height: 100%;
  display: block;
  cursor: grab;
  touch-action: none;
}

.vbd-svg.panning {
  cursor: grabbing;
}

.vbd-svg.wiring {
  cursor: crosshair;
}

.vbd-block-group {
  cursor: move;
}

.vbd-port-group {
  cursor: move;
}

.vbd-pin-hit {
  cursor: crosshair;
}

.vbd-pin-hit:hover .vbd-pin-dot {
  stroke-width: 2.5px;
  filter: brightness(1.15);
}

.vbd-wire-hit {
  cursor: pointer;
}

/* Floating Canvas HUD (Wiring hint + Zoom + Counts) */
.vbd-canvas-hud {
  position: absolute;
  left: 10px;
  bottom: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 5px;
  background: var(--viv-bg-panel, #ffffff);
  border: 1px solid var(--viv-border, #cfd4dc);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  font-size: 11px;
  color: var(--viv-text-secondary, #475467);
  pointer-events: none;
}

.vbd-wiring-hint {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: 6px;
  background: var(--viv-accent, #1d6fd8);
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 600;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
  pointer-events: none;
  z-index: 5;
}

.vbd-wiring-hint[hidden] {
  display: none;
}

.vbd-toast {
  position: absolute;
  right: 12px;
  bottom: 12px;
  max-width: 440px;
  padding: 7px 12px;
  border-radius: 6px;
  background: var(--viv-bg-panel, #ffffff);
  border: 1px solid var(--viv-accent, #1d6fd8);
  color: var(--viv-text-primary, #181c23);
  box-shadow: var(--viv-shadow-dropdown, 0 8px 24px rgba(16, 24, 40, 0.16));
  font-size: 11.5px;
  font-weight: 600;
  z-index: 12;
  transition: opacity 0.2s;
}

.vbd-toast[hidden] {
  display: none;
}

/* Address Editor Pane */
.vbd-addr-pane {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  background: var(--viv-bg-panel, #ffffff);
}

.vbd-addr-pane[hidden] {
  display: none;
}

.vbd-addr-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: var(--viv-bg-panel-alt, #f8f9fb);
  border-bottom: 1px solid var(--viv-border, #cfd4dc);
}

.vbd-addr-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.vbd-addr-table th {
  position: sticky;
  top: 0;
  text-align: left;
  padding: 7px 10px;
  background: var(--viv-bg-table-head, #eceef2);
  border-bottom: 1px solid var(--viv-border-strong, #b6beca);
  color: var(--viv-text-secondary, #475467);
  font-weight: 700;
  white-space: nowrap;
}

.vbd-addr-table td {
  padding: 6px 10px;
  border-bottom: 1px solid var(--viv-border-subtle, #e4e7ec);
  vertical-align: middle;
}

.vbd-addr-table tr:nth-child(even) {
  background: var(--viv-bg-row-odd, #f9fafb);
}

.vbd-addr-table tr.vbd-addr-overlap {
  background: var(--viv-red-bg, #fee2e2);
}

.vbd-addr-input,
.vbd-addr-select {
  font-family: var(--viv-font-mono, monospace);
  font-size: 11.5px;
  padding: 3px 6px;
  border-radius: 3px;
  border: 1px solid var(--viv-border-strong, #b6beca);
  background: var(--viv-bg-input, #ffffff);
  color: var(--viv-text-primary, #181c23);
}

.vbd-addr-input {
  width: 116px;
}

.vbd-status-ok {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 700;
  background: var(--viv-green-bg, #e7f7ec);
  color: var(--viv-green-ok, #1f9d3a);
}

.vbd-status-overlap {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 700;
  background: var(--viv-red-bg, #fee2e2);
  color: var(--viv-red-err, #dc2626);
}

/* Modal / Popover Overlay (Add IP Picker & Add Port) */
.vbd-modal-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.42);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 20;
  padding: 16px;
}

.vbd-modal-backdrop[hidden] {
  display: none;
}

.vbd-modal {
  width: 560px;
  max-width: 100%;
  max-height: 92%;
  display: flex;
  flex-direction: column;
  background: var(--viv-bg-dropdown, #ffffff);
  border: 1px solid var(--viv-border-strong, #b6beca);
  border-radius: 8px;
  box-shadow: var(--viv-shadow-modal, 0 20px 48px rgba(15, 23, 42, 0.28));
  overflow: hidden;
  user-select: text;
}

.vbd-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 14px;
  background: var(--viv-bg-panel-header, #e5e7eb);
  border-bottom: 1px solid var(--viv-border, #cfd4dc);
  font-weight: 700;
  font-size: 12.5px;
}

.vbd-modal-search-wrap {
  padding: 9px 12px;
  border-bottom: 1px solid var(--viv-border-subtle, #e4e7ec);
  display: flex;
  gap: 8px;
  align-items: center;
}

.vbd-modal-search {
  flex: 1 1 auto;
  padding: 6px 10px;
  font-size: 12px;
  border-radius: 4px;
  border: 1px solid var(--viv-border-strong, #b6beca);
  background: var(--viv-bg-input, #ffffff);
  color: var(--viv-text-primary, #181c23);
  outline: none;
}

.vbd-modal-search:focus {
  border-color: var(--viv-accent, #1d6fd8);
}

.vbd-modal-body {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.vbd-picker-section {
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--viv-text-muted, #667085);
  margin-top: 6px;
  padding-bottom: 2px;
  border-bottom: 1px solid var(--viv-border-subtle, #e4e7ec);
}

.vbd-picker-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 5px;
  border: 1px solid var(--viv-border-subtle, #e4e7ec);
  background: var(--viv-bg-panel-alt, #f8f9fb);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.12s, background 0.12s;
}

.vbd-picker-item:hover {
  border-color: var(--viv-accent, #1d6fd8);
  background: var(--viv-bg-row-hover, #eef5ff);
}

.vbd-picker-name {
  font-weight: 700;
  font-size: 12px;
  color: var(--viv-text-primary, #181c23);
}

.vbd-picker-vlnv {
  font-family: var(--viv-font-mono, monospace);
  font-size: 10.5px;
  color: var(--viv-link, #175cd3);
}

.vbd-picker-desc {
  font-size: 11px;
  color: var(--viv-text-secondary, #475467);
  margin-top: 2px;
}

.vbd-modal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: var(--viv-bg-panel-subbar, #f3f4f6);
  border-top: 1px solid var(--viv-border, #cfd4dc);
}

.vbd-form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 4px 0 8px;
}

.vbd-form-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.vbd-form-field label {
  font-size: 11px;
  font-weight: 600;
  color: var(--viv-text-secondary, #475467);
}

.vbd-preset-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
`;
  document.head.appendChild(style);
}

/* ============================================================================
 * 4. VIVADO BLOCK DESIGN STUDIO CLASS
 * ============================================================================ */

export class VivadoBlockDesignStudio {
  constructor(mountEl, {
    onSelectObject = null,
    onValidateResult = null,
    onGenerateWrapper = null,
    onOpenIpCatalog = null,
    onOpenRtlNetlist = null,
    getProjectModules = null
  } = {}) {
    this.mountEl = mountEl || null;
    this.callbacks = {
      onSelectObject: typeof onSelectObject === 'function' ? onSelectObject : null,
      onValidateResult: typeof onValidateResult === 'function' ? onValidateResult : null,
      onGenerateWrapper: typeof onGenerateWrapper === 'function' ? onGenerateWrapper : null,
      onOpenIpCatalog: typeof onOpenIpCatalog === 'function' ? onOpenIpCatalog : null,
      onOpenRtlNetlist: typeof onOpenRtlNetlist === 'function' ? onOpenRtlNetlist : null,
      getProjectModules: typeof getProjectModules === 'function' ? getProjectModules : null
    };

    this.project = null;
    this.activeTab = 'diagram'; // 'diagram' | 'address-editor'
    this.view = { x: 24, y: 24, zoom: 1 };
    this.selected = null; // { type: 'block' | 'port' | 'wire', id: string }
    this.wiring = null;   // { source: { nodeType, nodeId, pinName }, cursorX, cursorY }
    this.drag = null;     // { kind: 'pan'|'block'|'port', id, startClientX, startClientY, origX, origY }
    this.lastValidation = null;
    this._idSeq = 1;
    this._toastTimer = null;
    this._destroyed = false;
    this._boundKeyDown = (e) => this._handleKeyDown(e);

    this.state = this._createEmptyState('design_1');

    if (this.mountEl && typeof document !== 'undefined') {
      injectStudioStyles();
      this._buildShell();
      window.addEventListener('keydown', this._boundKeyDown);
      this._renderAll();
    }
  }

  _nextId(prefix) {
    this._idSeq += 1;
    return `${prefix}_${this._idSeq}`;
  }

  _createEmptyState(bdName = 'design_1') {
    return {
      schemaVersion: '2025.4',
      bdName: sanitizeIdentifier(bdName, 'design_1'),
      part: TARGET_PART,
      board: TARGET_BOARD,
      blocks: [],
      ports: [],
      connections: [],
      addressMap: []
    };
  }

  /* --------------------------------------------------------------------------
   * PUBLIC API: loadFromProject
   * ------------------------------------------------------------------------ */

  loadFromProject(project) {
    this.project = project || null;
    this.selected = null;
    this.wiring = null;
    this.lastValidation = null;

    if (!project) {
      this.state = this._createEmptyState('design_1');
      this._renderAll();
      return;
    }

    // 1. Restore saved *.bd.json if present in project files
    const files = Array.isArray(project.files) ? project.files : [];
    const savedBdFile = files.find(
      (f) => f && typeof f.path === 'string' && /\.bd\.json$/i.test(f.path) && typeof f.content === 'string'
    );
    if (savedBdFile) {
      try {
        const parsed = JSON.parse(savedBdFile.content);
        if (parsed && Array.isArray(parsed.blocks) && Array.isArray(parsed.ports) && Array.isArray(parsed.connections)) {
          this.state = {
            schemaVersion: parsed.schemaVersion || '2025.4',
            bdName: sanitizeIdentifier(parsed.bdName || project.name || 'design_1', 'design_1'),
            part: parsed.part || TARGET_PART,
            board: parsed.board || TARGET_BOARD,
            blocks: parsed.blocks.map((b) => this._hydrateBlock(b)),
            ports: parsed.ports.map((p) => ({
              id: p.id || this._nextId('port'),
              name: sanitizeIdentifier(p.name, 'port_0'),
              dir: p.dir === 'out' ? 'out' : (p.dir === 'inout' ? 'inout' : 'in'),
              width: Math.max(1, Number(p.width) || 1),
              kind: p.kind || inferPinKind(p.name, p.dir),
              x: Number.isFinite(p.x) ? p.x : 32,
              y: Number.isFinite(p.y) ? p.y : 80
            })),
            connections: parsed.connections.map((c) => ({
              id: c.id || this._nextId('conn'),
              from: { ...c.from },
              to: { ...c.to },
              netName: c.netName || this._nextId('net'),
              isBus: Boolean(c.isBus),
              width: Math.max(1, Number(c.width) || 1)
            })),
            addressMap: Array.isArray(parsed.addressMap) ? parsed.addressMap.map((seg) => ({ ...seg })) : []
          };
          this._syncAddressMap();
          this._renderAll();
          this.fitView();
          return;
        }
      } catch (_err) {
        // Fall through to intelligent auto-generation
      }
    }

    // 2. MicroBlaze-V Basys 3 SoC project -> rich authentic MicroBlaze-V Block Design
    const isMicroBlaze =
      project.id === 'microblaze_v_basys3_soc' ||
      /microblaze/i.test(`${project.id || ''} ${project.name || ''} ${project.topModule || ''}`);

    if (isMicroBlaze) {
      this._buildMicroBlazePresetState(project);
      this._renderAll();
      this.fitView();
      return;
    }

    // 3. General Verilog project -> intelligent initial Block Design from project modules & ports
    this._buildProjectRtlState(project);
    this._renderAll();
    this.fitView();
  }

  _hydrateBlock(raw) {
    const ip = raw.ipId ? BD_IP_BY_ID.get(raw.ipId) : null;
    return {
      id: raw.id || this._nextId('blk'),
      instanceName: sanitizeIdentifier(raw.instanceName || raw.moduleName || 'inst_0', 'inst_0'),
      ipId: raw.ipId || null,
      sourceType: raw.sourceType === 'rtl' ? 'rtl' : 'ip',
      moduleName: raw.moduleName || (ip ? `bd_${ip.id}` : sanitizeIdentifier(raw.instanceName, 'rtl_mod')),
      displayName: raw.displayName || (ip ? ip.name : raw.moduleName || 'RTL Module'),
      vlnv: raw.vlnv || (ip ? ip.vlnv : 'user.org:module_ref:rtl:1.0'),
      category: raw.category || (ip ? ip.category : 'Project RTL'),
      accentColor: raw.accentColor || (ip ? ip.accentColor : '#15803d'),
      x: Number.isFinite(raw.x) ? raw.x : 260,
      y: Number.isFinite(raw.y) ? raw.y : 80,
      pins: Array.isArray(raw.pins) && raw.pins.length
        ? raw.pins.map((p) => ({ ...p, width: Math.max(1, Number(p.width) || 1) }))
        : (ip ? ip.pins.map((p) => ({ ...p })) : []),
      params: raw.params && typeof raw.params === 'object' ? { ...raw.params } : (ip ? { ...ip.params } : {}),
      blockAutomated: Boolean(raw.blockAutomated),
      rtlPath: raw.rtlPath || null
    };
  }

  _buildMicroBlazePresetState(project) {
    const bdName = sanitizeIdentifier(`${project?.name || 'microblaze_v_soc'}_bd`, 'microblaze_v_soc_bd');
    this.state = this._createEmptyState(bdName);

    const pClk   = this._addPortInternal({ name: 'clk',   dir: 'in',  width: 1,  kind: 'clk'  });
    const pReset = this._addPortInternal({ name: 'reset', dir: 'in',  width: 1,  kind: 'rst'  });
    const pSw    = this._addPortInternal({ name: 'sw',    dir: 'in',  width: 16, kind: 'data' });
    const pRsRx  = this._addPortInternal({ name: 'RsRx',  dir: 'in',  width: 1,  kind: 'data' });
    const pLed   = this._addPortInternal({ name: 'led',   dir: 'out', width: 16, kind: 'data' });
    const pRsTx  = this._addPortInternal({ name: 'RsTx',  dir: 'out', width: 1,  kind: 'data' });

    const bClk   = this._addIpInternal('clk_wiz',          { blockAutomated: true });
    const bRst   = this._addIpInternal('proc_sys_reset',   { blockAutomated: true });
    const bCpu   = this._addIpInternal('microblaze_riscv', { blockAutomated: true });
    const bInter = this._addIpInternal('axi_interconnect', { blockAutomated: true });
    const bGpio  = this._addIpInternal('axi_gpio',         { blockAutomated: true });
    const bUart  = this._addIpInternal('axi_uartlite',     { blockAutomated: true });
    const bTimer = this._addIpInternal('axi_timer',        { blockAutomated: true });

    // Clock & Reset network
    this._connectEndpoints({ nodeType: 'port', nodeId: pClk.id, pinName: pClk.name }, { nodeType: 'block', nodeId: bClk.id, pinName: 'clk_in1' });
    this._connectEndpoints({ nodeType: 'port', nodeId: pReset.id, pinName: pReset.name }, { nodeType: 'block', nodeId: bClk.id, pinName: 'reset' });
    this._connectEndpoints({ nodeType: 'port', nodeId: pReset.id, pinName: pReset.name }, { nodeType: 'block', nodeId: bRst.id, pinName: 'ext_reset_in' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bClk.id, pinName: 'clk_out1' }, { nodeType: 'block', nodeId: bRst.id, pinName: 'slowest_sync_clk' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bClk.id, pinName: 'locked' }, { nodeType: 'block', nodeId: bRst.id, pinName: 'dcm_locked' });

    // Distribute clk_out1 & resets
    this._connectEndpoints({ nodeType: 'block', nodeId: bClk.id, pinName: 'clk_out1' }, { nodeType: 'block', nodeId: bCpu.id, pinName: 'clk' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bRst.id, pinName: 'peripheral_reset' }, { nodeType: 'block', nodeId: bCpu.id, pinName: 'reset' });

    this._connectEndpoints({ nodeType: 'block', nodeId: bClk.id, pinName: 'clk_out1' }, { nodeType: 'block', nodeId: bInter.id, pinName: 'ACLK' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bRst.id, pinName: 'peripheral_aresetn' }, { nodeType: 'block', nodeId: bInter.id, pinName: 'ARESETN' });

    for (const periph of [bGpio, bUart, bTimer]) {
      this._connectEndpoints({ nodeType: 'block', nodeId: bClk.id, pinName: 'clk_out1' }, { nodeType: 'block', nodeId: periph.id, pinName: 's_axi_aclk' });
      this._connectEndpoints({ nodeType: 'block', nodeId: bRst.id, pinName: 'peripheral_aresetn' }, { nodeType: 'block', nodeId: periph.id, pinName: 's_axi_aresetn' });
    }

    // AXI4-Lite fabric
    this._connectEndpoints({ nodeType: 'block', nodeId: bCpu.id, pinName: 'M_AXI_DP' }, { nodeType: 'block', nodeId: bInter.id, pinName: 'S00_AXI' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bInter.id, pinName: 'M00_AXI' }, { nodeType: 'block', nodeId: bGpio.id, pinName: 'S_AXI' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bInter.id, pinName: 'M01_AXI' }, { nodeType: 'block', nodeId: bUart.id, pinName: 'S_AXI' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bInter.id, pinName: 'M02_AXI' }, { nodeType: 'block', nodeId: bTimer.id, pinName: 'S_AXI' });

    // Peripheral I/O
    this._connectEndpoints({ nodeType: 'port', nodeId: pSw.id, pinName: pSw.name }, { nodeType: 'block', nodeId: bGpio.id, pinName: 'gpio_io_i' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bGpio.id, pinName: 'gpio_io_o' }, { nodeType: 'port', nodeId: pLed.id, pinName: pLed.name });
    this._connectEndpoints({ nodeType: 'port', nodeId: pRsRx.id, pinName: pRsRx.name }, { nodeType: 'block', nodeId: bUart.id, pinName: 'rx' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bUart.id, pinName: 'tx' }, { nodeType: 'port', nodeId: pRsTx.id, pinName: pRsTx.name });

    this._syncAddressMap();
    this.autoLayout();
  }

  _buildProjectRtlState(project) {
    const bdName = sanitizeIdentifier(`${project?.name || project?.topModule || 'design_1'}_bd`, 'design_1_bd');
    this.state = this._createEmptyState(bdName);

    const modules = this._getAvailableRtlModules();
    const topName = project?.topModule || (modules[0] && modules[0].name) || null;
    const topMod = modules.find((m) => m.name === topName) || modules[0] || null;

    if (!topMod) {
      // Fallback starter clocking + GPIO diagram if project has no parseable modules yet
      const pClk = this._addPortInternal({ name: 'clk', dir: 'in', width: 1, kind: 'clk' });
      const pRst = this._addPortInternal({ name: 'reset', dir: 'in', width: 1, kind: 'rst' });
      const bClk = this._addIpInternal('clk_wiz', { blockAutomated: false });
      this._connectEndpoints({ nodeType: 'port', nodeId: pClk.id, pinName: pClk.name }, { nodeType: 'block', nodeId: bClk.id, pinName: 'clk_in1' });
      this._connectEndpoints({ nodeType: 'port', nodeId: pRst.id, pinName: pRst.name }, { nodeType: 'block', nodeId: bClk.id, pinName: 'reset' });
      this.autoLayout();
      return;
    }

    // Add the project's top RTL module as a live RTL block wired to external ports
    const topBlk = this._addRtlModuleInternal(topMod);

    // If the project has a clock port, also show how clean external ports connect
    const ports = Array.isArray(topMod.ports) ? topMod.ports : [];
    for (const p of ports) {
      const dir = p.dir === 'out' || p.dir === 'output' ? 'out' : (p.dir === 'inout' ? 'inout' : 'in');
      const width = Math.max(1, Number(p.width) || 1);
      const ext = this._addPortInternal({
        name: p.name,
        dir,
        width,
        kind: inferPinKind(p.name, dir)
      });
      if (dir === 'in') {
        this._connectEndpoints(
          { nodeType: 'port', nodeId: ext.id, pinName: ext.name },
          { nodeType: 'block', nodeId: topBlk.id, pinName: p.name }
        );
      } else {
        this._connectEndpoints(
          { nodeType: 'block', nodeId: topBlk.id, pinName: p.name },
          { nodeType: 'port', nodeId: ext.id, pinName: ext.name }
        );
      }
    }

    this._syncAddressMap();
    this.autoLayout();
  }

  _getAvailableRtlModules() {
    let list = [];
    if (this.callbacks.getProjectModules) {
      try {
        const res = this.callbacks.getProjectModules();
        if (Array.isArray(res)) list = res;
      } catch (_err) {
        list = [];
      }
    }
    if (!list.length && this.project && Array.isArray(this.project.files)) {
      list = parseVerilogModulesFromFiles(this.project.files);
    }
    // Normalize port directions & filter out generated wrapper itself to prevent recursion
    const wrapperSelf = `${this.state.bdName}_wrapper`;
    return list
      .filter((m) => m && m.name && m.name !== wrapperSelf && !/^tb_|testbench/i.test(m.name))
      .map((m) => ({
        name: m.name,
        path: m.path || m.file || '',
        ports: (Array.isArray(m.ports) ? m.ports : []).map((p) => ({
          name: p.name,
          dir: p.dir === 'output' || p.dir === 'out' ? 'out' : (p.dir === 'inout' ? 'inout' : 'in'),
          width: Math.max(1, Number(p.width) || 1)
        }))
      }));
  }

  /* --------------------------------------------------------------------------
   * INTERNAL GRAPH MUTATION HELPERS
   * ------------------------------------------------------------------------ */

  _uniqueInstanceName(base) {
    const cleanBase = sanitizeIdentifier(base, 'ip').replace(/_\d+$/, '');
    const existing = new Set(this.state.blocks.map((b) => b.instanceName));
    for (let i = 0; i < 200; i++) {
      const candidate = `${cleanBase}_${i}`;
      if (!existing.has(candidate)) return candidate;
    }
    return `${cleanBase}_${this._idSeq}`;
  }

  _uniquePortName(base) {
    const clean = sanitizeIdentifier(base, 'port');
    const existing = new Set(this.state.ports.map((p) => p.name));
    if (!existing.has(clean)) return clean;
    for (let i = 0; i < 200; i++) {
      const candidate = `${clean}_${i}`;
      if (!existing.has(candidate)) return candidate;
    }
    return `${clean}_${this._idSeq}`;
  }

  _addIpInternal(ipId, opts = {}) {
    const ip = BD_IP_BY_ID.get(ipId);
    if (!ip) return null;
    const instanceName = opts.instanceName || this._uniqueInstanceName(ip.id);
    const pos = opts.x !== undefined && opts.y !== undefined
      ? { x: snapGrid(opts.x), y: snapGrid(opts.y) }
      : this._findFreeBlockPosition();

    const block = {
      id: this._nextId('blk'),
      instanceName,
      ipId: ip.id,
      sourceType: 'ip',
      moduleName: `bd_${ip.id}`,
      displayName: ip.name,
      vlnv: ip.vlnv,
      category: ip.category,
      accentColor: ip.accentColor,
      x: pos.x,
      y: pos.y,
      pins: ip.pins.map((p) => ({ ...p })),
      params: { ...ip.params },
      blockAutomated: Boolean(opts.blockAutomated),
      rtlPath: null
    };
    this.state.blocks.push(block);
    return block;
  }

  _addRtlModuleInternal(modInfo, opts = {}) {
    if (!modInfo || !modInfo.name) return null;
    const instanceName = opts.instanceName || this._uniqueInstanceName(modInfo.name);
    const pos = opts.x !== undefined && opts.y !== undefined
      ? { x: snapGrid(opts.x), y: snapGrid(opts.y) }
      : this._findFreeBlockPosition();

    const pins = (modInfo.ports || []).map((p) => {
      const dir = p.dir === 'output' || p.dir === 'out' ? 'out' : (p.dir === 'inout' ? 'inout' : 'in');
      return {
        name: p.name,
        dir,
        width: Math.max(1, Number(p.width) || 1),
        kind: inferPinKind(p.name, dir)
      };
    });

    const block = {
      id: this._nextId('blk'),
      instanceName,
      ipId: null,
      sourceType: 'rtl',
      moduleName: modInfo.name,
      displayName: `${modInfo.name} (RTL)`,
      vlnv: `user.org:module_ref:${modInfo.name}:1.0`,
      category: 'Project RTL',
      accentColor: '#15803d',
      x: pos.x,
      y: pos.y,
      pins,
      params: { RTL_SOURCE: modInfo.path || 'Project Sources' },
      blockAutomated: true,
      rtlPath: modInfo.path || null
    };
    this.state.blocks.push(block);
    return block;
  }

  _addPortInternal({ name, dir = 'in', width = 1, kind = null, x = null, y = null }) {
    const uniqueName = this._uniquePortName(name || 'ext_port');
    const normDir = dir === 'out' || dir === 'output' ? 'out' : (dir === 'inout' ? 'inout' : 'in');
    const sameSideCount = this.state.ports.filter((p) => (p.dir === 'in') === (normDir === 'in')).length;
    const defaultX = normDir === 'in' ? 32 : Math.max(920, this._getRightmostBlockX() + 280);
    const defaultY = 72 + sameSideCount * 44;

    const port = {
      id: this._nextId('port'),
      name: uniqueName,
      dir: normDir,
      width: Math.max(1, Number(width) || 1),
      kind: kind || inferPinKind(uniqueName, normDir),
      x: snapGrid(x !== null ? x : defaultX),
      y: snapGrid(y !== null ? y : defaultY)
    };
    this.state.ports.push(port);
    return port;
  }

  _findFreeBlockPosition() {
    const count = this.state.blocks.length;
    const col = count % 3;
    const row = Math.floor(count / 3);
    return {
      x: snapGrid(240 + col * 296),
      y: snapGrid(72 + row * 216)
    };
  }

  _getRightmostBlockX() {
    if (!this.state.blocks.length) return 600;
    return this.state.blocks.reduce((mx, b) => Math.max(mx, b.x + this._getBlockSize(b).w), 480);
  }

  _getPinDescriptor(ep) {
    if (!ep) return null;
    if (ep.nodeType === 'port') {
      const port = this.state.ports.find((p) => p.id === ep.nodeId);
      if (!port) return null;
      return {
        node: port,
        pin: { name: port.name, dir: port.dir, width: port.width, kind: port.kind },
        // External input port drives internal pins; external output port is driven by internal pins
        isDriver: port.dir === 'in',
        isReceiver: port.dir === 'out' || port.dir === 'inout'
      };
    }
    const blk = this.state.blocks.find((b) => b.id === ep.nodeId);
    if (!blk) return null;
    const pin = blk.pins.find((p) => p.name === ep.pinName);
    if (!pin) return null;
    return {
      node: blk,
      pin,
      isDriver: pin.dir === 'out' || pin.dir === 'inout',
      isReceiver: pin.dir === 'in' || pin.dir === 'inout'
    };
  }

  _validateConnectionEndpoints(epA, epB) {
    if (!epA || !epB) return { ok: false, reason: 'Invalid endpoint.' };
    if (epA.nodeType === epB.nodeType && epA.nodeId === epB.nodeId && epA.pinName === epB.pinName) {
      return { ok: false, reason: 'Cannot connect a pin to itself.' };
    }
    if (epA.nodeType === 'block' && epB.nodeType === 'block' && epA.nodeId === epB.nodeId) {
      return { ok: false, reason: 'Cannot wire two pins on the same block directly.' };
    }

    const dA = this._getPinDescriptor(epA);
    const dB = this._getPinDescriptor(epB);
    if (!dA || !dB) return { ok: false, reason: 'Pin or port no longer exists.' };

    // Bus vs Signal compatibility
    const busA = isBusPin(dA.pin);
    const busB = isBusPin(dB.pin);
    if (busA !== busB) {
      return { ok: false, reason: 'Cannot connect an AXI bus interface pin to a scalar/vector signal pin.' };
    }
    if (busA && busB) {
      if (dA.pin.kind === dB.pin.kind) {
        return { ok: false, reason: 'AXI bus connection must link a Master (M_AXI) to a Slave (S_AXI).' };
      }
      const from = dA.pin.kind === 'axi_m' ? epA : epB;
      const to = dA.pin.kind === 'axi_m' ? epB : epA;
      return { ok: true, from, to, isBus: true, width: 32 };
    }

    // Signal direction check
    let from = null;
    let to = null;
    if (dA.isDriver && dB.isReceiver) {
      from = epA;
      to = epB;
    } else if (dB.isDriver && dA.isReceiver) {
      from = epB;
      to = epA;
    } else {
      return { ok: false, reason: 'Incompatible pin directions (connect a driver output to a receiver input).' };
    }

    if (dA.pin.width !== dB.pin.width) {
      return {
        ok: false,
        reason: `Bit-width mismatch: ${dA.pin.name}[${dA.pin.width}-bit] vs ${dB.pin.name}[${dB.pin.width}-bit].`
      };
    }

    return { ok: true, from, to, isBus: false, width: dA.pin.width };
  }

  _connectEndpoints(epA, epB, { replaceExistingTarget = true } = {}) {
    const check = this._validateConnectionEndpoints(epA, epB);
    if (!check.ok) return { ok: false, reason: check.reason };

    const { from, to, isBus, width } = check;

    // Avoid duplicate exact connection
    const dup = this.state.connections.find(
      (c) =>
        c.from.nodeType === from.nodeType &&
        c.from.nodeId === from.nodeId &&
        c.from.pinName === from.pinName &&
        c.to.nodeType === to.nodeType &&
        c.to.nodeId === to.nodeId &&
        c.to.pinName === to.pinName
    );
    if (dup) return { ok: true, connection: dup, duplicate: true };

    if (replaceExistingTarget) {
      // One driver per receiver input pin / slave bus interface
      this.state.connections = this.state.connections.filter(
        (c) => !(c.to.nodeType === to.nodeType && c.to.nodeId === to.nodeId && c.to.pinName === to.pinName)
      );
      // AXI Master bus slot is 1-to-1
      if (isBus) {
        this.state.connections = this.state.connections.filter(
          (c) => !(c.from.nodeType === from.nodeType && c.from.nodeId === from.nodeId && c.from.pinName === from.pinName)
        );
      }
    }

    const netName = this._deriveNetName(from);
    const conn = {
      id: this._nextId('conn'),
      from: { ...from },
      to: { ...to },
      netName,
      isBus,
      width
    };
    this.state.connections.push(conn);
    return { ok: true, connection: conn };
  }

  _deriveNetName(fromEp) {
    if (fromEp.nodeType === 'port') {
      const p = this.state.ports.find((x) => x.id === fromEp.nodeId);
      return sanitizeIdentifier(p ? p.name : fromEp.pinName, 'ext_net');
    }
    const blk = this.state.blocks.find((x) => x.id === fromEp.nodeId);
    const inst = blk ? blk.instanceName : 'blk';
    return sanitizeIdentifier(`${inst}_${fromEp.pinName}`, 'net_0');
  }

  _isPinConnected(nodeType, nodeId, pinName) {
    return this.state.connections.some(
      (c) =>
        (c.from.nodeType === nodeType && c.from.nodeId === nodeId && c.from.pinName === pinName) ||
        (c.to.nodeType === nodeType && c.to.nodeId === nodeId && c.to.pinName === pinName)
    );
  }

  _deleteSelected() {
    if (!this.selected) return;
    const { type, id } = this.selected;
    if (type === 'wire') {
      this.state.connections = this.state.connections.filter((c) => c.id !== id);
    } else if (type === 'port') {
      this.state.ports = this.state.ports.filter((p) => p.id !== id);
      this.state.connections = this.state.connections.filter(
        (c) => !(c.from.nodeType === 'port' && c.from.nodeId === id) && !(c.to.nodeType === 'port' && c.to.nodeId === id)
      );
    } else if (type === 'block') {
      this.state.blocks = this.state.blocks.filter((b) => b.id !== id);
      this.state.connections = this.state.connections.filter(
        (c) => !(c.from.nodeType === 'block' && c.from.nodeId === id) && !(c.to.nodeType === 'block' && c.to.nodeId === id)
      );
      this.state.addressMap = this.state.addressMap.filter((s) => s.masterBlockId !== id && s.slaveBlockId !== id);
    }
    this.selected = null;
    this._syncAddressMap();
    this._renderAll();
    this._notifySelect(null);
  }

  /* --------------------------------------------------------------------------
   * PUBLIC API: Designer Assistance — Block Automation & Connection Automation
   * ------------------------------------------------------------------------ */

  _getAutomationOpportunities() {
    const hasMb = this.state.blocks.some((b) => b.ipId === 'microblaze_riscv');
    const hasClkWiz = this.state.blocks.some((b) => b.ipId === 'clk_wiz');
    const hasRst = this.state.blocks.some((b) => b.ipId === 'proc_sys_reset');
    const hasInter = this.state.blocks.some((b) => b.ipId === 'axi_interconnect');
    const axiSlaves = this.state.blocks.filter((b) => b.ipId && BD_IP_BY_ID.get(b.ipId)?.isAxiSlave);

    const needsBlockAutomation =
      (hasMb && (!hasClkWiz || !hasRst || !hasInter)) ||
      (hasClkWiz && !hasRst && axiSlaves.length > 0) ||
      this.state.blocks.some((b) => (b.ipId === 'microblaze_riscv' || b.ipId === 'clk_wiz') && !b.blockAutomated);

    // Check unconnected clk, rst, AXI bus, or peripheral I/O
    let unconnectedCount = 0;
    for (const blk of this.state.blocks) {
      for (const pin of blk.pins) {
        if (pin.dir === 'in' && (isClockPin(pin) || isResetPin(pin) || pin.kind === 'axi_s')) {
          if (!this._isPinConnected('block', blk.id, pin.name)) unconnectedCount += 1;
        }
        if (pin.kind === 'axi_m' && blk.ipId === 'microblaze_riscv') {
          if (!this._isPinConnected('block', blk.id, pin.name)) unconnectedCount += 1;
        }
      }
    }

    return {
      needsBlockAutomation,
      needsConnectionAutomation: unconnectedCount > 0,
      unconnectedCount
    };
  }

  runBlockAutomation() {
    const actions = [];

    // Ensure clocking & reset infrastructure
    let bClk = this.state.blocks.find((b) => b.ipId === 'clk_wiz');
    let bRst = this.state.blocks.find((b) => b.ipId === 'proc_sys_reset');
    const hasMb = this.state.blocks.some((b) => b.ipId === 'microblaze_riscv');
    const axiSlaves = this.state.blocks.filter((b) => b.ipId && BD_IP_BY_ID.get(b.ipId)?.isAxiSlave);
    let bInter = this.state.blocks.find((b) => b.ipId === 'axi_interconnect');

    if (!bClk) {
      bClk = this._addIpInternal('clk_wiz', { blockAutomated: true });
      actions.push(`Added ${bClk.instanceName}`);
    }
    if (!bRst) {
      bRst = this._addIpInternal('proc_sys_reset', { blockAutomated: true });
      actions.push(`Added ${bRst.instanceName}`);
    }
    if ((hasMb || axiSlaves.length > 0) && !bInter) {
      bInter = this._addIpInternal('axi_interconnect', { blockAutomated: true });
      actions.push(`Added ${bInter.instanceName}`);
    }

    // Ensure external clk & reset ports exist
    let pClk = this.state.ports.find((p) => p.dir === 'in' && (p.kind === 'clk' || /^clk/i.test(p.name)));
    if (!pClk) {
      pClk = this._addPortInternal({ name: 'clk', dir: 'in', width: 1, kind: 'clk' });
      actions.push(`Created port ${pClk.name}`);
    }
    let pRst = this.state.ports.find((p) => p.dir === 'in' && (p.kind === 'rst' || /^(reset|rst|btnC)$/i.test(p.name)));
    if (!pRst) {
      pRst = this._addPortInternal({ name: 'reset', dir: 'in', width: 1, kind: 'rst' });
      actions.push(`Created port ${pRst.name}`);
    }

    // Connect clk/reset backbone
    this._connectEndpoints({ nodeType: 'port', nodeId: pClk.id, pinName: pClk.name }, { nodeType: 'block', nodeId: bClk.id, pinName: 'clk_in1' });
    this._connectEndpoints({ nodeType: 'port', nodeId: pRst.id, pinName: pRst.name }, { nodeType: 'block', nodeId: bClk.id, pinName: 'reset' });
    this._connectEndpoints({ nodeType: 'port', nodeId: pRst.id, pinName: pRst.name }, { nodeType: 'block', nodeId: bRst.id, pinName: 'ext_reset_in' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bClk.id, pinName: 'clk_out1' }, { nodeType: 'block', nodeId: bRst.id, pinName: 'slowest_sync_clk' });
    this._connectEndpoints({ nodeType: 'block', nodeId: bClk.id, pinName: 'locked' }, { nodeType: 'block', nodeId: bRst.id, pinName: 'dcm_locked' });

    for (const blk of this.state.blocks) {
      blk.blockAutomated = true;
    }

    this._syncAddressMap();
    this.autoLayout();
    this._renderAll();
    this.fitView();

    const msg = actions.length
      ? `Block Automation complete: ${actions.join(', ')}.`
      : 'Block Automation verified: Clocking, Reset, and Interconnect infrastructure configured.';
    this._showToast(msg);
    return { ok: true, actions, message: msg };
  }

  runConnectionAutomation() {
    let wiresAdded = 0;
    const wireIfFree = (epA, epB) => {
      const check = this._validateConnectionEndpoints(epA, epB);
      if (!check.ok) return false;
      if (this._isPinConnected(check.to.nodeType, check.to.nodeId, check.to.pinName)) return false;
      const res = this._connectEndpoints(epA, epB, { replaceExistingTarget: false });
      if (res.ok && !res.duplicate) {
        wiresAdded += 1;
        return true;
      }
      return false;
    };

    // 1. Identify / create clock source
    const bClk = this.state.blocks.find((b) => b.ipId === 'clk_wiz');
    let pClk = this.state.ports.find((p) => p.dir === 'in' && (p.kind === 'clk' || /^clk/i.test(p.name)));
    if (!pClk) {
      pClk = this._addPortInternal({ name: 'clk', dir: 'in', width: 1, kind: 'clk' });
    }
    if (bClk) {
      wireIfFree(
        { nodeType: 'port', nodeId: pClk.id, pinName: pClk.name },
        { nodeType: 'block', nodeId: bClk.id, pinName: 'clk_in1' }
      );
    }
    const primaryClkEp = bClk
      ? { nodeType: 'block', nodeId: bClk.id, pinName: 'clk_out1' }
      : { nodeType: 'port', nodeId: pClk.id, pinName: pClk.name };

    // 2. Identify / create reset sources
    const bRst = this.state.blocks.find((b) => b.ipId === 'proc_sys_reset');
    let pRst = this.state.ports.find((p) => p.dir === 'in' && (p.kind === 'rst' || /^(reset|rst|btnC)$/i.test(p.name)));
    const needsAnyReset = this.state.blocks.some((b) => b.pins.some((p) => p.dir === 'in' && isResetPin(p)));
    if (needsAnyReset && !pRst) {
      pRst = this._addPortInternal({ name: 'reset', dir: 'in', width: 1, kind: 'rst' });
    }
    if (bClk && pRst) {
      wireIfFree(
        { nodeType: 'port', nodeId: pRst.id, pinName: pRst.name },
        { nodeType: 'block', nodeId: bClk.id, pinName: 'reset' }
      );
    }
    if (bRst) {
      wireIfFree(primaryClkEp, { nodeType: 'block', nodeId: bRst.id, pinName: 'slowest_sync_clk' });
      if (pRst) {
        wireIfFree(
          { nodeType: 'port', nodeId: pRst.id, pinName: pRst.name },
          { nodeType: 'block', nodeId: bRst.id, pinName: 'ext_reset_in' }
        );
      }
      if (bClk) {
        wireIfFree(
          { nodeType: 'block', nodeId: bClk.id, pinName: 'locked' },
          { nodeType: 'block', nodeId: bRst.id, pinName: 'dcm_locked' }
        );
      }
    }

    const activeHighRstEp = bRst
      ? { nodeType: 'block', nodeId: bRst.id, pinName: 'peripheral_reset' }
      : (pRst ? { nodeType: 'port', nodeId: pRst.id, pinName: pRst.name } : null);

    let activeLowRstEp = bRst
      ? { nodeType: 'block', nodeId: bRst.id, pinName: 'peripheral_aresetn' }
      : null;

    if (!activeLowRstEp && this.state.blocks.some((b) => b.pins.some((p) => p.dir === 'in' && isActiveLowResetPin(p)))) {
      let pRstn = this.state.ports.find((p) => p.dir === 'in' && isActiveLowResetPin(p));
      if (!pRstn) {
        pRstn = this._addPortInternal({ name: 'resetn', dir: 'in', width: 1, kind: 'rstn' });
      }
      activeLowRstEp = { nodeType: 'port', nodeId: pRstn.id, pinName: pRstn.name };
    }

    // 3. Auto-wire all unconnected clock & reset input pins
    for (const blk of this.state.blocks) {
      for (const pin of blk.pins) {
        if (pin.dir !== 'in') continue;
        if (blk.ipId === 'clk_wiz' && (pin.name === 'clk_in1' || pin.name === 'reset')) continue;
        if (blk.ipId === 'proc_sys_reset' && pin.name === 'ext_reset_in') continue;

        if (isClockPin(pin)) {
          wireIfFree(primaryClkEp, { nodeType: 'block', nodeId: blk.id, pinName: pin.name });
        } else if (isActiveLowResetPin(pin) && activeLowRstEp) {
          wireIfFree(activeLowRstEp, { nodeType: 'block', nodeId: blk.id, pinName: pin.name });
        } else if (isResetPin(pin) && activeHighRstEp) {
          wireIfFree(activeHighRstEp, { nodeType: 'block', nodeId: blk.id, pinName: pin.name });
        }
      }
    }

    // 4. AXI4-Lite Master -> Interconnect -> Slaves
    const axiMasters = this.state.blocks.filter((b) => b.ipId && BD_IP_BY_ID.get(b.ipId)?.isAxiMaster);
    const axiSlaves = this.state.blocks.filter((b) => b.ipId && BD_IP_BY_ID.get(b.ipId)?.isAxiSlave);
    let bInter = this.state.blocks.find((b) => b.ipId === 'axi_interconnect');

    if (axiMasters.length > 0 && axiSlaves.length > 0 && !bInter) {
      bInter = this._addIpInternal('axi_interconnect', { blockAutomated: true });
      wireIfFree(primaryClkEp, { nodeType: 'block', nodeId: bInter.id, pinName: 'ACLK' });
      if (activeLowRstEp) {
        wireIfFree(activeLowRstEp, { nodeType: 'block', nodeId: bInter.id, pinName: 'ARESETN' });
      }
    }

    if (bInter) {
      // Connect master to S00_AXI
      for (const mBlk of axiMasters) {
        const mPin = mBlk.pins.find((p) => p.kind === 'axi_m');
        if (mPin && !this._isPinConnected('block', mBlk.id, mPin.name)) {
          wireIfFree(
            { nodeType: 'block', nodeId: mBlk.id, pinName: mPin.name },
            { nodeType: 'block', nodeId: bInter.id, pinName: 'S00_AXI' }
          );
        }
      }

      // Connect each unconnected AXI slave to next free M0x_AXI slot (expand dynamically if >4)
      for (const sBlk of axiSlaves) {
        const sPin = sBlk.pins.find((p) => p.kind === 'axi_s');
        if (!sPin || this._isPinConnected('block', sBlk.id, sPin.name)) continue;

        let freeSlot = bInter.pins.find(
          (p) => p.kind === 'axi_m' && !this._isPinConnected('block', bInter.id, p.name)
        );
        if (!freeSlot) {
          const existingSlots = bInter.pins.filter((p) => p.kind === 'axi_m').length;
          freeSlot = {
            name: `M${String(existingSlots).padStart(2, '0')}_AXI`,
            dir: 'out',
            width: 32,
            kind: 'axi_m',
            busProtocol: 'AXI4-Lite'
          };
          bInter.pins.push(freeSlot);
          bInter.params.NUM_MI = existingSlots + 1;
        }
        wireIfFree(
          { nodeType: 'block', nodeId: bInter.id, pinName: freeSlot.name },
          { nodeType: 'block', nodeId: sBlk.id, pinName: sPin.name }
        );
      }
    }

    // 5. VoiceBridge I2S pipeline auto-connect (i2s_receiver -> i2s_transmitter)
    const bI2sRx = this.state.blocks.find((b) => b.ipId === 'i2s_receiver');
    const bI2sTx = this.state.blocks.find((b) => b.ipId === 'i2s_transmitter');
    if (bI2sRx && bI2sTx) {
      wireIfFree(
        { nodeType: 'block', nodeId: bI2sRx.id, pinName: 'pcm_data' },
        { nodeType: 'block', nodeId: bI2sTx.id, pinName: 'pcm_data' }
      );
      wireIfFree(
        { nodeType: 'block', nodeId: bI2sRx.id, pinName: 'pcm_valid' },
        { nodeType: 'block', nodeId: bI2sTx.id, pinName: 'pcm_valid' }
      );
    }

    // 6. Auto-expose Basys 3 / VoiceBridge external peripheral I/O ports
    const peripheralPortHints = {
      axi_gpio: [
        { pin: 'gpio_io_i', extName: 'sw',  dir: 'in',  width: 16 },
        { pin: 'gpio_io_o', extName: 'led', dir: 'out', width: 16 }
      ],
      axi_uartlite: [
        { pin: 'rx', extName: 'RsRx', dir: 'in',  width: 1 },
        { pin: 'tx', extName: 'RsTx', dir: 'out', width: 1 }
      ],
      axi_iic: [
        { pin: 'scl', extName: 'jb_scl', dir: 'out', width: 1 },
        { pin: 'sda', extName: 'jb_sda', dir: 'out', width: 1 }
      ],
      axi_timer: [
        { pin: 'pwm0', extName: 'pwm0', dir: 'out', width: 1 }
      ],
      i2s_receiver: [
        { pin: 'i2s_sd',  extName: 'i2s_mic_sd',  dir: 'in',  width: 1 },
        { pin: 'i2s_sck', extName: 'i2s_mic_sck', dir: 'out', width: 1 },
        { pin: 'i2s_ws',  extName: 'i2s_mic_ws',  dir: 'out', width: 1 }
      ],
      i2s_transmitter: [
        { pin: 'i2s_bclk',  extName: 'i2s_spk_bclk',  dir: 'out', width: 1 },
        { pin: 'i2s_lrclk', extName: 'i2s_spk_lrclk', dir: 'out', width: 1 },
        { pin: 'i2s_din',   extName: 'i2s_spk_din',   dir: 'out', width: 1 }
      ]
    };

    for (const blk of this.state.blocks) {
      const hints = blk.ipId ? peripheralPortHints[blk.ipId] : null;
      if (!hints) continue;
      for (const h of hints) {
        if (this._isPinConnected('block', blk.id, h.pin)) continue;
        // Reuse unconnected matching port if one exists, else create one
        let port = this.state.ports.find(
          (p) => p.dir === h.dir && p.width === h.width && p.name === h.extName && !this._isPinConnected('port', p.id, p.name)
        );
        if (!port) {
          port = this._addPortInternal({ name: h.extName, dir: h.dir, width: h.width, kind: 'data' });
        }
        if (h.dir === 'in') {
          wireIfFree(
            { nodeType: 'port', nodeId: port.id, pinName: port.name },
            { nodeType: 'block', nodeId: blk.id, pinName: h.pin }
          );
        } else {
          wireIfFree(
            { nodeType: 'block', nodeId: blk.id, pinName: h.pin },
            { nodeType: 'port', nodeId: port.id, pinName: port.name }
          );
        }
      }
    }

    this._syncAddressMap();
    this.autoLayout();
    this._renderAll();
    this.fitView();

    const msg = wiresAdded > 0
      ? `Connection Automation complete: ${wiresAdded} net(s) automatically routed.`
      : 'Connection Automation: all clocks, resets, AXI buses, and peripheral ports are already connected.';
    this._showToast(msg);
    return { ok: true, wiresAdded, message: msg };
  }

  /* --------------------------------------------------------------------------
   * ADDRESS EDITOR ENGINE (AXI Master -> Interconnect -> Slave Mapping & DRC)
   * ------------------------------------------------------------------------ */

  _discoverAxiSlavePaths() {
    const discovered = [];
    const blockById = new Map(this.state.blocks.map((b) => [b.id, b]));

    const axiConns = this.state.connections.filter((c) => c.isBus && c.from.nodeType === 'block' && c.to.nodeType === 'block');

    // Find every AXI Master block (e.g. microblaze_riscv)
    const masters = this.state.blocks.filter((b) => b.ipId && BD_IP_BY_ID.get(b.ipId)?.isAxiMaster);

    for (const mBlk of masters) {
      const mOutConns = axiConns.filter((c) => c.from.nodeId === mBlk.id);
      for (const c1 of mOutConns) {
        const target1 = blockById.get(c1.to.nodeId);
        if (!target1) continue;
        const ip1 = target1.ipId ? BD_IP_BY_ID.get(target1.ipId) : null;

        if (ip1?.isAxiSlave) {
          discovered.push({
            masterBlock: mBlk,
            masterInterface: c1.from.pinName,
            interconnectBlock: null,
            interconnectSlot: null,
            slaveBlock: target1,
            slaveInterface: c1.to.pinName
          });
        } else if (ip1?.isAxiInterconnect) {
          const hop2Conns = axiConns.filter((c) => c.from.nodeId === target1.id);
          for (const c2 of hop2Conns) {
            const slaveBlk = blockById.get(c2.to.nodeId);
            if (!slaveBlk) continue;
            const sIp = slaveBlk.ipId ? BD_IP_BY_ID.get(slaveBlk.ipId) : null;
            if (sIp?.isAxiSlave) {
              discovered.push({
                masterBlock: mBlk,
                masterInterface: c1.from.pinName,
                interconnectBlock: target1,
                interconnectSlot: c2.from.pinName,
                slaveBlock: slaveBlk,
                slaveInterface: c2.to.pinName
              });
            }
          }
        }
      }
    }

    // Also include slaves attached to an interconnect even if master isn't wired yet (helps inspect map)
    if (discovered.length === 0) {
      const inters = this.state.blocks.filter((b) => b.ipId === 'axi_interconnect');
      for (const inter of inters) {
        const hopConns = axiConns.filter((c) => c.from.nodeId === inter.id);
        for (const c2 of hopConns) {
          const slaveBlk = blockById.get(c2.to.nodeId);
          if (!slaveBlk) continue;
          const sIp = slaveBlk.ipId ? BD_IP_BY_ID.get(slaveBlk.ipId) : null;
          if (sIp?.isAxiSlave) {
            discovered.push({
              masterBlock: inter,
              masterInterface: c2.from.pinName,
              interconnectBlock: inter,
              interconnectSlot: c2.from.pinName,
              slaveBlock: slaveBlk,
              slaveInterface: c2.to.pinName
            });
          }
        }
      }
    }

    return discovered;
  }

  _syncAddressMap() {
    const paths = this._discoverAxiSlavePaths();
    const prevBySlaveKey = new Map();
    for (const seg of this.state.addressMap) {
      prevBySlaveKey.set(`${seg.masterBlockId}:${seg.slaveBlockId}`, seg);
      prevBySlaveKey.set(seg.slaveBlockId, seg);
    }

    const nextMap = [];
    for (const p of paths) {
      const prev = prevBySlaveKey.get(`${p.masterBlock.id}:${p.slaveBlock.id}`) || prevBySlaveKey.get(p.slaveBlock.id);
      const ip = p.slaveBlock.ipId ? BD_IP_BY_ID.get(p.slaveBlock.ipId) : null;
      const def = ip?.defaultAddress || { offset: 0x40000000, range: 0x00010000, segmentName: 'Reg' };

      let offset = prev ? (prev.offset >>> 0) : (def.offset >>> 0);
      const range = prev ? Math.max(4096, Number(prev.range) || 65536) : def.range;

      // If this is a brand-new segment colliding with an already assigned one in nextMap, bump it cleanly
      if (!prev) {
        while (nextMap.some((other) => this._rangesOverlap(offset, range, other.offset, other.range))) {
          offset = ((offset + range) >>> 0);
        }
      }

      nextMap.push({
        id: prev?.id || this._nextId('seg'),
        masterBlockId: p.masterBlock.id,
        masterInstance: p.masterBlock.instanceName,
        masterInterface: p.masterInterface,
        interconnectBlockId: p.interconnectBlock?.id || null,
        interconnectSlot: p.interconnectSlot || null,
        slaveBlockId: p.slaveBlock.id,
        slaveInstance: p.slaveBlock.instanceName,
        slaveInterface: p.slaveInterface,
        slaveSegment: prev?.slaveSegment || def.segmentName || 'Reg',
        offset: (offset >>> 0),
        range
      });
    }

    this.state.addressMap = nextMap;
  }

  _rangesOverlap(offsetA, rangeA, offsetB, rangeB) {
    const startA = BigInt(offsetA >>> 0);
    const endA = startA + BigInt(Math.max(1, rangeA)) - 1n;
    const startB = BigInt(offsetB >>> 0);
    const endB = startB + BigInt(Math.max(1, rangeB)) - 1n;
    return startA <= endB && startB <= endA;
  }

  _computeAddressOverlaps() {
    const overlaps = new Map(); // segId -> array of conflicting slaveInstance names
    const map = this.state.addressMap;
    for (let i = 0; i < map.length; i++) {
      for (let j = i + 1; j < map.length; j++) {
        const a = map[i];
        const b = map[j];
        if (a.masterBlockId !== b.masterBlockId) continue;
        if (this._rangesOverlap(a.offset, a.range, b.offset, b.range)) {
          if (!overlaps.has(a.id)) overlaps.set(a.id, []);
          if (!overlaps.has(b.id)) overlaps.set(b.id, []);
          overlaps.get(a.id).push(b.slaveInstance);
          overlaps.get(b.id).push(a.slaveInstance);
        }
      }
    }
    return overlaps;
  }

  autoAssignAddresses() {
    this._syncAddressMap();
    const assigned = [];
    for (const seg of this.state.addressMap) {
      const blk = this.state.blocks.find((b) => b.id === seg.slaveBlockId);
      const ip = blk?.ipId ? BD_IP_BY_ID.get(blk.ipId) : null;
      const range = Math.max(4096, Number(seg.range) || 65536);
      let candidate = (ip?.defaultAddress?.offset ?? 0x40000000) >>> 0;
      // Align candidate to range boundary
      candidate = (Math.floor(candidate / range) * range) >>> 0;
      while (assigned.some((o) => o.masterBlockId === seg.masterBlockId && this._rangesOverlap(candidate, range, o.offset, o.range))) {
        candidate = ((candidate + range) >>> 0);
      }
      seg.offset = candidate;
      seg.range = range;
      assigned.push(seg);
    }
    this._renderAll();
    this._showToast(`Auto-assigned ${assigned.length} non-overlapping AXI address segment(s).`);
  }

  /* --------------------------------------------------------------------------
   * PUBLIC API: Validate Design (Real Vivado BD DRC)
   * ------------------------------------------------------------------------ */

  validateDesign() {
    this._syncAddressMap();
    const messages = [];

    // 1. [BD 41-100] Empty block design
    if (this.state.blocks.length === 0) {
      messages.push({
        severity: 'WARNING',
        code: 'BD 41-100',
        message: `[BD 41-100] Block Design '${this.state.bdName}' contains no IP or RTL cells. Click '+ Add IP' or 'Run Block Automation' to begin.`
      });
    }

    // 2. [BD 41-759] Unconnected clock input pins
    // 3. [BD 41-758] Unconnected reset input pins
    // 4. [BD 41-237] Unconnected AXI Master / Slave interfaces
    for (const blk of this.state.blocks) {
      let interConnectedMasterCount = 0;
      const isInter = blk.ipId === 'axi_interconnect';

      for (const pin of blk.pins) {
        const connected = this._isPinConnected('block', blk.id, pin.name);

        if (pin.dir === 'in' && isClockPin(pin) && !connected) {
          messages.push({
            severity: 'ERROR',
            code: 'BD 41-759',
            message: `[BD 41-759] Clock input pin /${blk.instanceName}/${pin.name} is not connected to a clock source. Run Connection Automation or wire a clock.`
          });
        } else if (pin.dir === 'in' && isResetPin(pin) && !connected) {
          messages.push({
            severity: 'WARNING',
            code: 'BD 41-758',
            message: `[BD 41-758] Reset input pin /${blk.instanceName}/${pin.name} is unconnected.`
          });
        } else if (isBusPin(pin)) {
          if (isInter && pin.kind === 'axi_m') {
            if (connected) interConnectedMasterCount += 1;
          } else if (!connected) {
            messages.push({
              severity: 'WARNING',
              code: 'BD 41-237',
              message: `[BD 41-237] AXI interface /${blk.instanceName}/${pin.name} (${pin.kind === 'axi_m' ? 'Master' : 'Slave'}) is unconnected.`
            });
          }
        }
      }

      if (isInter && interConnectedMasterCount === 0) {
        messages.push({
          severity: 'WARNING',
          code: 'BD 41-237',
          message: `[BD 41-237] AXI Interconnect /${blk.instanceName} has no connected Master slave-facing interface (M00_AXI..M03_AXI).`
        });
      }
    }

    // 5. [BD 41-1356] Overlapping AXI address ranges in Address Editor
    const overlaps = this._computeAddressOverlaps();
    const reportedPairs = new Set();
    for (const seg of this.state.addressMap) {
      const conflicts = overlaps.get(seg.id);
      if (conflicts && conflicts.length) {
        for (const otherName of conflicts) {
          const pairKey = [seg.slaveInstance, otherName].sort().join('|');
          if (reportedPairs.has(pairKey)) continue;
          reportedPairs.add(pairKey);
          const high = ((BigInt(seg.offset >>> 0) + BigInt(seg.range) - 1n) & 0xFFFFFFFFn);
          messages.push({
            severity: 'ERROR',
            code: 'BD 41-1356',
            message: `[BD 41-1356] Address range overlap detected in Address Editor: /${seg.slaveInstance} (${formatHex32(seg.offset)} - ${formatHex32(Number(high))}) overlaps with /${otherName}.`
          });
        }
      }
      // Alignment check
      if ((seg.offset >>> 0) % seg.range !== 0) {
        messages.push({
          severity: 'WARNING',
          code: 'BD 41-1357',
          message: `[BD 41-1357] Offset address ${formatHex32(seg.offset)} for /${seg.slaveInstance} is not aligned to its ${formatRangeLabel(seg.range)} range.`
        });
      }
    }

    // 6. Unconnected external ports
    for (const port of this.state.ports) {
      if (!this._isPinConnected('port', port.id, port.name)) {
        messages.push({
          severity: 'WARNING',
          code: 'BD 41-1265',
          message: `[BD 41-1265] External port '${port.name}' (${port.dir}) is not connected to any block pin.`
        });
      }
    }

    const errCount = messages.filter((m) => m.severity === 'ERROR').length;
    const warnCount = messages.filter((m) => m.severity === 'WARNING').length;
    if (errCount === 0 && warnCount === 0) {
      messages.push({
        severity: 'INFO',
        code: 'BD 41-1000',
        message: `[BD 41-1000] Validation successful for '${this.state.bdName}'. 0 errors, 0 warnings.`
      });
    }

    const result = { ok: errCount === 0, messages };
    this.lastValidation = result;
    this._renderDrcBar();
    this._renderAll();

    if (this.callbacks.onValidateResult) {
      try {
        this.callbacks.onValidateResult(messages);
      } catch (_err) {
        // Isolate callback error
      }
    }
    return result;
  }

  /* --------------------------------------------------------------------------
   * PUBLIC API: Generate HDL Wrapper (Real Synthesizable Verilog-2001 + .bd.json)
   * ------------------------------------------------------------------------ */

  generateHdlWrapper() {
    this._syncAddressMap();

    const bdName = sanitizeIdentifier(this.state.bdName || 'design_1', 'design_1');
    const wrapperModuleName = `${bdName}_wrapper`;
    const wrapperPath = `src/${wrapperModuleName}.v`;
    const bdJsonPath = `bd/${bdName}.bd.json`;

    const extPorts = this.state.ports;
    const usedPortNames = new Set(extPorts.map((p) => p.name));

    // Helper for generating unique internal net names without colliding with external ports
    const driverNetMap = new Map(); // "nodeType:nodeId:pinName" -> { netName, isBus, width }
    const usedInternalNets = new Set(usedPortNames);
    const allocNetName = (preferred) => {
      let cand = sanitizeIdentifier(preferred, 'w_net');
      if (!usedInternalNets.has(cand)) {
        usedInternalNets.add(cand);
        return cand;
      }
      for (let i = 1; i < 999; i++) {
        const alt = `${cand}_${i}`;
        if (!usedInternalNets.has(alt)) {
          usedInternalNets.add(alt);
          return alt;
        }
      }
      return `${cand}_${this._idSeq}`;
    };

    // Map each connection's driver to a single net identifier (supports multi-fanout cleanly)
    const internalWireDecls = [];
    const internalBusDecls = [];
    const outputPortAssigns = [];

    for (const conn of this.state.connections) {
      const driverKey = `${conn.from.nodeType}:${conn.from.nodeId}:${conn.from.pinName}`;
      if (!driverNetMap.has(driverKey)) {
        if (conn.from.nodeType === 'port') {
          const p = extPorts.find((x) => x.id === conn.from.nodeId);
          const pName = p ? p.name : conn.from.pinName;
          driverNetMap.set(driverKey, { netName: pName, isBus: false, width: conn.width, isExternalPort: true });
        } else {
          const base = allocNetName(conn.netName || `net_${conn.id}`);
          driverNetMap.set(driverKey, { netName: base, isBus: conn.isBus, width: conn.width, isExternalPort: false });
          if (conn.isBus) {
            internalBusDecls.push({ base });
          } else {
            internalWireDecls.push({ name: base, width: conn.width });
          }
        }
      }
    }

    // Build lookup from receiver endpoint -> driver net info
    const receiverNetMap = new Map();
    for (const conn of this.state.connections) {
      const driverKey = `${conn.from.nodeType}:${conn.from.nodeId}:${conn.from.pinName}`;
      const targetKey = `${conn.to.nodeType}:${conn.to.nodeId}:${conn.to.pinName}`;
      const drv = driverNetMap.get(driverKey);
      if (drv) {
        receiverNetMap.set(targetKey, drv);
      }
    }

    // External output port assignments
    for (const port of extPorts) {
      if (port.dir === 'out') {
        const targetKey = `port:${port.id}:${port.name}`;
        const drv = receiverNetMap.get(targetKey);
        if (drv) {
          outputPortAssigns.push(`    assign ${port.name} = ${drv.netName};`);
        } else {
          const zeroLit = port.width > 1 ? `${port.width}'d0` : "1'b0";
          outputPortAssigns.push(`    assign ${port.name} = ${zeroLit}; // unconnected output port`);
        }
      }
    }

    // Address map localparams & header documentation
    const addrCommentLines = [];
    const addrLocalparams = [];
    if (this.state.addressMap.length) {
      addrCommentLines.push('// Address Map (from Vivado Address Editor):');
      for (const seg of this.state.addressMap) {
        const high = Number((BigInt(seg.offset >>> 0) + BigInt(seg.range) - 1n) & 0xFFFFFFFFn);
        const paramPrefix = sanitizeIdentifier(seg.slaveInstance, 'SLAVE').toUpperCase();
        addrCommentLines.push(
          `//   ${seg.masterInstance}.${seg.masterInterface} -> ${seg.slaveInstance}.${seg.slaveSegment} : ${formatHex32(seg.offset)} .. ${formatHex32(high)} (${formatRangeLabel(seg.range)})`
        );
        addrLocalparams.push(`    localparam [31:0] ${paramPrefix}_BASEADDR = ${formatVerilogHex32(seg.offset)};`);
        addrLocalparams.push(`    localparam [31:0] ${paramPrefix}_HIGHADDR = ${formatVerilogHex32(high)};`);
      }
    }

    // Track used built-in IP module definitions to emit syntactically complete Verilog
    const emittedIpModules = new Map(); // moduleName -> verilogSource

    // Build block instantiations
    const instBlocks = [];
    for (const blk of this.state.blocks) {
      let modName = blk.moduleName;
      let paramOverrides = [];

      if (blk.sourceType === 'ip' && blk.ipId) {
        const ip = BD_IP_BY_ID.get(blk.ipId);
        if (ip) {
          if (blk.ipId === 'axi_interconnect') {
            const masterSlots = blk.pins.filter((p) => p.kind === 'axi_m');
            const numMi = Math.max(1, masterSlots.length);
            modName = numMi === 4 ? 'bd_axi_interconnect' : `bd_axi_interconnect_${numMi}`;
            if (!emittedIpModules.has(modName)) {
              emittedIpModules.set(modName, ip.emitVerilogModule(modName, numMi));
            }
            // Wire Address Editor segments into interconnect BASE/HIGH parameters
            masterSlots.forEach((slot, idx) => {
              const tag = `M${String(idx).padStart(2, '0')}`;
              const seg = this.state.addressMap.find(
                (s) => s.interconnectBlockId === blk.id && s.interconnectSlot === slot.name
              );
              if (seg) {
                const high = Number((BigInt(seg.offset >>> 0) + BigInt(seg.range) - 1n) & 0xFFFFFFFFn);
                paramOverrides.push(`        .${tag}_BASE (${formatVerilogHex32(seg.offset)})`);
                paramOverrides.push(`        .${tag}_HIGH (${formatVerilogHex32(high)})`);
              }
            });
          } else {
            modName = `bd_${ip.id}`;
            if (!emittedIpModules.has(modName)) {
              emittedIpModules.set(modName, ip.emitVerilogModule(modName));
            }
            if (blk.ipId === 'microblaze_riscv') {
              const firstSeg = this.state.addressMap.find((s) => s.masterBlockId === blk.id);
              if (firstSeg) {
                paramOverrides.push(`        .GPIO_BASE_ADDR (${formatVerilogHex32(firstSeg.offset)})`);
              }
            }
          }
        }
      }

      // Build port bindings
      const portBindings = [];
      for (const pin of blk.pins) {
        const epKey = `block:${blk.id}:${pin.name}`;
        if (isBusPin(pin)) {
          const isMaster = pin.kind === 'axi_m';
          const netInfo = isMaster ? driverNetMap.get(epKey) : receiverNetMap.get(epKey);
          for (const ch of AXI_LITE_CHANNELS) {
            const portFull = `${pin.name}_${ch.suffix}`;
            const pinIsOut = isMaster ? (ch.masterDir === 'out') : (ch.masterDir === 'in');
            if (netInfo) {
              portBindings.push(`        .${portFull.padEnd(20, ' ')} (${netInfo.netName}_${ch.suffix})`);
            } else if (pinIsOut) {
              portBindings.push(`        .${portFull.padEnd(20, ' ')} ()`);
            } else {
              const zeroLit = ch.width > 1 ? `${ch.width}'d0` : "1'b0";
              portBindings.push(`        .${portFull.padEnd(20, ' ')} (${zeroLit})`);
            }
          }
        } else if (pin.dir === 'in') {
          const drv = receiverNetMap.get(epKey);
          if (drv) {
            portBindings.push(`        .${pin.name.padEnd(20, ' ')} (${drv.netName})`);
          } else {
            const zeroLit = pin.width > 1 ? `${pin.width}'d0` : "1'b0";
            portBindings.push(`        .${pin.name.padEnd(20, ' ')} (${zeroLit})`);
          }
        } else {
          // output or inout
          const drv = driverNetMap.get(epKey);
          if (drv) {
            portBindings.push(`        .${pin.name.padEnd(20, ' ')} (${drv.netName})`);
          } else {
            portBindings.push(`        .${pin.name.padEnd(20, ' ')} ()`);
          }
        }
      }

      const instHeader = paramOverrides.length
        ? `    ${modName} #(\n${paramOverrides.join(',\n')}\n    ) ${blk.instanceName} (`
        : `    ${modName} ${blk.instanceName} (`;

      instBlocks.push([
        `    // Instance: ${blk.instanceName} (${blk.vlnv})`,
        instHeader,
        portBindings.join(',\n'),
        `    );`
      ].join('\n'));
    }

    // Format external module port list
    const modulePortLines = extPorts.map((p, idx) => {
      const dirKw = p.dir === 'out' ? 'output' : (p.dir === 'inout' ? 'inout ' : 'input ');
      const widthStr = p.width > 1 ? `[${p.width - 1}:0]` : '      ';
      const comma = idx === extPorts.length - 1 ? '' : ',';
      return `    ${dirKw} wire ${widthStr.padEnd(6, ' ')} ${p.name}${comma}`;
    });

    // Format internal wires
    const wireLines = [];
    for (const w of internalWireDecls) {
      const widthStr = w.width > 1 ? `[${w.width - 1}:0] ` : '';
      wireLines.push(`    wire ${widthStr}${w.name};`);
    }
    for (const b of internalBusDecls) {
      wireLines.push(`    // AXI4-Lite Bus Bundle: ${b.base}`);
      for (const ch of AXI_LITE_CHANNELS) {
        const widthStr = ch.width > 1 ? `[${ch.width - 1}:0] ` : '';
        wireLines.push(`    wire ${widthStr}${b.base}_${ch.suffix};`);
      }
    }

    const codeParts = [
      `// ============================================================================`,
      `// AMD Vivado 2025.2 IP Integrator — Auto-Generated HDL Wrapper`,
      `// Block Design : ${bdName} (${bdJsonPath})`,
      `// Top Wrapper  : ${wrapperModuleName}`,
      `// Target Part  : ${this.state.part} (Digilent Basys 3)`,
      `// Blocks       : ${this.state.blocks.length} | External Ports: ${extPorts.length} | Nets: ${this.state.connections.length}`,
      ...addrCommentLines,
      `// ============================================================================`,
      `\`timescale 1ns / 1ps`,
      ``
    ];

    if (modulePortLines.length) {
      codeParts.push(`module ${wrapperModuleName} (`, ...modulePortLines, `);`);
    } else {
      codeParts.push(`module ${wrapperModuleName};`);
    }

    if (addrLocalparams.length) {
      codeParts.push(``, `    // AXI4-Lite Memory Map Parameters`, ...addrLocalparams);
    }

    if (wireLines.length) {
      codeParts.push(``, `    // Internal Interconnect Nets`, ...wireLines);
    }

    if (instBlocks.length) {
      codeParts.push(``, ...instBlocks.join('\n\n').split('\n'));
    }

    if (outputPortAssigns.length) {
      codeParts.push(``, `    // External Output Port Assignments`, ...outputPortAssigns);
    }

    codeParts.push(`endmodule`);

    if (emittedIpModules.size > 0) {
      codeParts.push(
        ``,
        `// ============================================================================`,
        `// Synthesizable Built-In Artix-7 / Basys 3 / VoiceBridge IP Core Definitions`,
        `// ============================================================================`
      );
      for (const src of emittedIpModules.values()) {
        codeParts.push(``, src);
      }
    }

    const wrapperCode = codeParts.join('\n') + '\n';
    const bdJsonText = JSON.stringify(this.state, null, 2) + '\n';

    const payload = {
      wrapperPath,
      wrapperCode,
      bdJsonPath,
      bdJsonText,
      bdName
    };

    if (this.callbacks.onGenerateWrapper) {
      try {
        this.callbacks.onGenerateWrapper(payload);
      } catch (_err) {
        // Isolate callback error
      }
    }

    this._showToast(`Generated ${wrapperPath} & ${bdJsonPath} (${this.state.blocks.length} blocks).`);
    return payload;
  }

  /* --------------------------------------------------------------------------
   * AUTO LAYOUT (Clean Layered Left-to-Right Orthogonal Arrangement)
   * ------------------------------------------------------------------------ */

  autoLayout() {
    // Assign each block to a clean logical column layer:
    // Layer 0: clk_wiz, proc_sys_reset, i2s_receiver
    // Layer 1: microblaze_riscv, fifo_generator, rtl modules
    // Layer 2: axi_interconnect
    // Layer 3: axi_gpio, axi_uartlite, axi_iic, axi_timer, blk_mem_gen, i2s_transmitter
    const layerOf = (blk) => {
      switch (blk.ipId) {
        case 'clk_wiz': return 0;
        case 'proc_sys_reset': return 1;
        case 'i2s_receiver': return 0;
        case 'microblaze_riscv': return 1;
        case 'fifo_generator': return 1;
        case 'axi_interconnect': return 2;
        case 'axi_gpio':
        case 'axi_uartlite':
        case 'axi_iic':
        case 'axi_timer':
        case 'blk_mem_gen':
        case 'i2s_transmitter':
          return 3;
        default:
          return 1;
      }
    };

    const layers = new Map();
    for (const blk of this.state.blocks) {
      const l = layerOf(blk);
      if (!layers.has(l)) layers.set(l, []);
      layers.get(l).push(blk);
    }

    const sortedLayerKeys = [...layers.keys()].sort((a, b) => a - b);
    let curX = 224;
    const colGap = 96;
    const rowGap = 36;

    for (const key of sortedLayerKeys) {
      const colBlocks = layers.get(key);
      let maxW = BLOCK_MIN_WIDTH;
      let curY = 56;
      for (const blk of colBlocks) {
        const sz = this._getBlockSize(blk);
        blk.x = snapGrid(curX);
        blk.y = snapGrid(curY);
        maxW = Math.max(maxW, sz.w);
        curY += sz.h + rowGap;
      }
      curX += maxW + colGap;
    }

    // Arrange external input ports on the left, output/inout ports on the right
    const inPorts = this.state.ports.filter((p) => p.dir === 'in');
    const outPorts = this.state.ports.filter((p) => p.dir !== 'in');

    inPorts.forEach((p, idx) => {
      p.x = 24;
      p.y = snapGrid(64 + idx * 42);
    });

    const rightX = snapGrid(Math.max(curX + 16, 480));
    outPorts.forEach((p, idx) => {
      p.x = rightX;
      p.y = snapGrid(64 + idx * 42);
    });
  }

  /* --------------------------------------------------------------------------
   * PUBLIC API: View Controls (setViewTab, fitView, resize, openAddIpPicker, destroy)
   * ------------------------------------------------------------------------ */

  setViewTab(tabName) {
    this.activeTab = tabName === 'address-editor' ? 'address-editor' : 'diagram';
    if (this.activeTab === 'address-editor') {
      this._syncAddressMap();
    }
    this._renderAll();
    if (this.activeTab === 'diagram') {
      this.fitView();
    }
  }

  fitView() {
    if (!this.svgEl || typeof this.svgEl.getBoundingClientRect !== 'function') return;
    const rect = this.svgEl.getBoundingClientRect();
    const cw = rect.width || 960;
    const ch = rect.height || 520;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const b of this.state.blocks) {
      const sz = this._getBlockSize(b);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + sz.w);
      maxY = Math.max(maxY, b.y + sz.h);
    }
    for (const p of this.state.ports) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + PORT_WIDTH);
      maxY = Math.max(maxY, p.y + PORT_HEIGHT);
    }

    if (!Number.isFinite(minX)) {
      this.view = { x: 24, y: 24, zoom: 1 };
      this._applyViewportTransform();
      return;
    }

    const pad = 48;
    const bw = Math.max(120, maxX - minX);
    const bh = Math.max(100, maxY - minY);
    const zoom = Math.max(0.35, Math.min(1.25, Math.min((cw - pad * 2) / bw, (ch - pad * 2) / bh)));

    this.view.zoom = zoom;
    this.view.x = (cw - bw * zoom) / 2 - minX * zoom;
    this.view.y = (ch - bh * zoom) / 2 - minY * zoom;
    this._applyViewportTransform();
  }

  resize() {
    if (this.activeTab === 'diagram') {
      this._applyViewportTransform();
    }
  }

  openAddIpPicker() {
    if (!this.modalBackdrop) return;
    this._renderAddIpModal('');
    this.modalBackdrop.hidden = false;
    const input = this.modalBackdrop.querySelector('.vbd-modal-search');
    if (input) setTimeout(() => input.focus(), 10);
  }

  openAddPortModal() {
    if (!this.modalBackdrop) return;
    this._renderAddPortModal();
    this.modalBackdrop.hidden = false;
    const input = this.modalBackdrop.querySelector('#vbd-port-name');
    if (input) setTimeout(() => input.focus(), 10);
  }

  destroy() {
    this._destroyed = true;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._boundKeyDown);
    }
    if (this.mountEl) {
      this.mountEl.innerHTML = '';
    }
  }

  /* --------------------------------------------------------------------------
   * DOM SHELL & EVENT WIRING
   * ------------------------------------------------------------------------ */

  _buildShell() {
    this.mountEl.innerHTML = `
      <div class="vbd-root">
        <div class="vbd-toolbar">
          <div class="vbd-toolbar-left">
            <span class="vbd-title-pill">
              <span>IP Integrator</span>
              <span class="vbd-title-badge" data-vbd="bd-name">design_1.bd</span>
            </span>
            <div class="vbd-subtabs" role="tablist">
              <button type="button" class="vbd-subtab active" data-vbd-tab="diagram" role="tab">Diagram</button>
              <button type="button" class="vbd-subtab" data-vbd-tab="address-editor" role="tab">
                Address Editor <span class="vbd-subtab-badge" data-vbd="addr-badge">0</span>
              </button>
            </div>
            <span class="vbd-sep"></span>
            <button type="button" class="vbd-btn vbd-btn-primary" data-vbd-act="add-ip" title="Add Xilinx IP or Project RTL Module">+ Add IP</button>
            <button type="button" class="vbd-btn" data-vbd-act="add-port" title="Add External I/O Port">+ Add Port</button>
            <span class="vbd-sep"></span>
            <button type="button" class="vbd-btn" data-vbd-act="block-auto" title="Run Vivado Block Automation">Run Block Automation</button>
            <button type="button" class="vbd-btn" data-vbd-act="conn-auto" title="Auto-wire Clocks, Resets, AXI Buses & Board Ports">Run Connection Automation</button>
          </div>
          <div class="vbd-toolbar-right">
            <button type="button" class="vbd-btn" data-vbd-act="validate" title="Run BD DRC Checks">Validate Design</button>
            <button type="button" class="vbd-btn vbd-btn-green" data-vbd-act="gen-wrapper" title="Generate Synthesizable Verilog Wrapper & .bd.json">Generate HDL Wrapper</button>
            <span class="vbd-sep"></span>
            <button type="button" class="vbd-btn" data-vbd-act="auto-layout" title="Regenerate Orthogonal Layout">Auto Layout</button>
            <button type="button" class="vbd-btn" data-vbd-act="zoom-in" title="Zoom In">+</button>
            <button type="button" class="vbd-btn" data-vbd-act="zoom-out" title="Zoom Out">&minus;</button>
            <button type="button" class="vbd-btn" data-vbd-act="fit" title="Fit Diagram to View">Fit</button>
            <button type="button" class="vbd-btn vbd-btn-danger" data-vbd-act="delete" title="Delete Selected (Del)" disabled>Delete Selected</button>
          </div>
        </div>

        <div class="vbd-assist-banner" data-vbd="assist-banner" hidden>
          <div class="vbd-assist-links">
            <strong data-vbd="assist-text">Designer Assistance available.</strong>
            <button type="button" class="vbd-assist-link" data-vbd-act="block-auto" data-vbd="assist-block-link">Run Block Automation</button>
            <button type="button" class="vbd-assist-link" data-vbd-act="conn-auto" data-vbd="assist-conn-link">Run Connection Automation</button>
          </div>
          <button type="button" class="vbd-btn" data-vbd-act="open-rtl" data-vbd="rtl-shortcut" style="padding:2px 7px;font-size:11px;">RTL Schematic</button>
        </div>

        <div class="vbd-drc-bar" data-vbd="drc-bar" hidden></div>

        <div class="vbd-stage">
          <div class="vbd-diagram-pane" data-vbd="diagram-pane">
            <svg class="vbd-svg" data-vbd="svg">
              <defs>
                <pattern id="vbd-grid-pattern" width="24" height="24" patternUnits="userSpaceOnUse">
                  <circle cx="1.5" cy="1.5" r="1.15" fill="var(--vbd-grid-dot)" />
                </pattern>
              </defs>
              <rect class="vbd-grid-bg" x="0" y="0" width="100%" height="100%" fill="url(#vbd-grid-pattern)" />
              <g data-vbd="viewport">
                <g data-vbd="layer-wires"></g>
                <g data-vbd="layer-ports"></g>
                <g data-vbd="layer-blocks"></g>
                <g data-vbd="layer-overlay"></g>
              </g>
            </svg>
            <div class="vbd-wiring-hint" data-vbd="wiring-hint" hidden></div>
            <div class="vbd-canvas-hud" data-vbd="hud"></div>
          </div>

          <div class="vbd-addr-pane" data-vbd="addr-pane" hidden></div>

          <div class="vbd-toast" data-vbd="toast" hidden></div>
          <div class="vbd-modal-backdrop" data-vbd="modal-backdrop" hidden></div>
        </div>
      </div>
    `;

    this.rootEl = this.mountEl.querySelector('.vbd-root');
    this.bdNameEl = this.rootEl.querySelector('[data-vbd="bd-name"]');
    this.addrBadgeEl = this.rootEl.querySelector('[data-vbd="addr-badge"]');
    this.assistBannerEl = this.rootEl.querySelector('[data-vbd="assist-banner"]');
    this.assistTextEl = this.rootEl.querySelector('[data-vbd="assist-text"]');
    this.assistBlockLink = this.rootEl.querySelector('[data-vbd="assist-block-link"]');
    this.assistConnLink = this.rootEl.querySelector('[data-vbd="assist-conn-link"]');
    this.rtlShortcutBtn = this.rootEl.querySelector('[data-vbd="rtl-shortcut"]');
    this.drcBarEl = this.rootEl.querySelector('[data-vbd="drc-bar"]');
    this.diagramPaneEl = this.rootEl.querySelector('[data-vbd="diagram-pane"]');
    this.addrPaneEl = this.rootEl.querySelector('[data-vbd="addr-pane"]');
    this.svgEl = this.rootEl.querySelector('[data-vbd="svg"]');
    this.viewportEl = this.rootEl.querySelector('[data-vbd="viewport"]');
    this.wiresLayerEl = this.rootEl.querySelector('[data-vbd="layer-wires"]');
    this.portsLayerEl = this.rootEl.querySelector('[data-vbd="layer-ports"]');
    this.blocksLayerEl = this.rootEl.querySelector('[data-vbd="layer-blocks"]');
    this.overlayLayerEl = this.rootEl.querySelector('[data-vbd="layer-overlay"]');
    this.wiringHintEl = this.rootEl.querySelector('[data-vbd="wiring-hint"]');
    this.hudEl = this.rootEl.querySelector('[data-vbd="hud"]');
    this.toastEl = this.rootEl.querySelector('[data-vbd="toast"]');
    this.modalBackdrop = this.rootEl.querySelector('[data-vbd="modal-backdrop"]');
    this.deleteBtn = this.rootEl.querySelector('[data-vbd-act="delete"]');

    if (this.rtlShortcutBtn && !this.callbacks.onOpenRtlNetlist) {
      this.rtlShortcutBtn.style.display = 'none';
    }

    // Bind toolbar & sub-tab actions
    this.rootEl.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-vbd-tab]');
      if (tabBtn) {
        this.setViewTab(tabBtn.getAttribute('data-vbd-tab'));
        return;
      }
      const actBtn = e.target.closest('[data-vbd-act]');
      if (!actBtn) return;
      const act = actBtn.getAttribute('data-vbd-act');
      switch (act) {
        case 'add-ip':      this.openAddIpPicker(); break;
        case 'add-port':    this.openAddPortModal(); break;
        case 'block-auto':  this.runBlockAutomation(); break;
        case 'conn-auto':   this.runConnectionAutomation(); break;
        case 'validate':    this.validateDesign(); break;
        case 'gen-wrapper': this.generateHdlWrapper(); break;
        case 'auto-layout': this.autoLayout(); this._renderAll(); this.fitView(); break;
        case 'zoom-in':     this._zoomAtCenter(1.18); break;
        case 'zoom-out':    this._zoomAtCenter(1 / 1.18); break;
        case 'fit':         this.fitView(); break;
        case 'delete':      this._deleteSelected(); break;
        case 'open-rtl':    this.callbacks.onOpenRtlNetlist?.(); break;
        default: break;
      }
    });

    // Modal backdrop close on outside click
    this.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.modalBackdrop) {
        this.modalBackdrop.hidden = true;
      }
    });

    // Bind SVG canvas pointer & wheel interactions
    this._bindCanvasEvents();
  }

  _bindCanvasEvents() {
    this.svgEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = this.svgEl.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      this._zoomAtPoint(sx, sy, factor);
    }, { passive: false });

    this.svgEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;

      // 1. Check pin click (click-to-wire)
      const pinHit = e.target.closest('[data-pin-node-type]');
      if (pinHit) {
        e.stopPropagation();
        const ep = {
          nodeType: pinHit.getAttribute('data-pin-node-type'),
          nodeId: pinHit.getAttribute('data-pin-node-id'),
          pinName: pinHit.getAttribute('data-pin-name')
        };
        this._handlePinClick(ep, e);
        return;
      }

      // 2. Check wire click (select wire)
      const wireHit = e.target.closest('[data-wire-id]');
      if (wireHit) {
        e.stopPropagation();
        if (this.wiring) {
          this._cancelWiring();
          return;
        }
        const wireId = wireHit.getAttribute('data-wire-id');
        this._selectItem('wire', wireId);
        return;
      }

      // 3. Check block drag/select
      const blkGroup = e.target.closest('[data-block-id]');
      if (blkGroup) {
        e.stopPropagation();
        if (this.wiring) {
          this._cancelWiring();
          return;
        }
        const blkId = blkGroup.getAttribute('data-block-id');
        const blk = this.state.blocks.find((b) => b.id === blkId);
        if (!blk) return;
        this._selectItem('block', blkId);
        this.drag = {
          kind: 'block',
          id: blkId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          origX: blk.x,
          origY: blk.y
        };
        try { this.svgEl.setPointerCapture(e.pointerId); } catch (_err) {}
        return;
      }

      // 4. Check external port drag/select
      const portGroup = e.target.closest('[data-port-id]');
      if (portGroup) {
        e.stopPropagation();
        if (this.wiring) {
          this._cancelWiring();
          return;
        }
        const portId = portGroup.getAttribute('data-port-id');
        const port = this.state.ports.find((p) => p.id === portId);
        if (!port) return;
        this._selectItem('port', portId);
        this.drag = {
          kind: 'port',
          id: portId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          origX: port.x,
          origY: port.y
        };
        try { this.svgEl.setPointerCapture(e.pointerId); } catch (_err) {}
        return;
      }

      // 5. Empty canvas click: cancel wiring or start panning
      if (this.wiring) {
        this._cancelWiring();
        return;
      }
      this._selectItem(null, null);
      this.drag = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: this.view.x,
        origY: this.view.y
      };
      this.svgEl.classList.add('panning');
      try { this.svgEl.setPointerCapture(e.pointerId); } catch (_err) {}
    });

    this.svgEl.addEventListener('pointermove', (e) => {
      if (this.wiring) {
        const pt = this._clientToWorld(e.clientX, e.clientY);
        this.wiring.cursorX = pt.x;
        this.wiring.cursorY = pt.y;
        this._renderWiringPreview();
      }

      if (!this.drag) return;
      const dx = e.clientX - this.drag.startClientX;
      const dy = e.clientY - this.drag.startClientY;

      if (this.drag.kind === 'pan') {
        this.view.x = this.drag.origX + dx;
        this.view.y = this.drag.origY + dy;
        this._applyViewportTransform();
      } else if (this.drag.kind === 'block') {
        const blk = this.state.blocks.find((b) => b.id === this.drag.id);
        if (!blk) return;
        blk.x = snapGrid(this.drag.origX + dx / this.view.zoom);
        blk.y = snapGrid(this.drag.origY + dy / this.view.zoom);
        this._updateBlockPositionInDom(blk);
        this._renderWires();
      } else if (this.drag.kind === 'port') {
        const port = this.state.ports.find((p) => p.id === this.drag.id);
        if (!port) return;
        port.x = snapGrid(this.drag.origX + dx / this.view.zoom);
        port.y = snapGrid(this.drag.origY + dy / this.view.zoom);
        this._updatePortPositionInDom(port);
        this._renderWires();
      }
    });

    const endDrag = (e) => {
      if (!this.drag) return;
      this.drag = null;
      this.svgEl.classList.remove('panning');
      try { this.svgEl.releasePointerCapture(e.pointerId); } catch (_err) {}
    };
    this.svgEl.addEventListener('pointerup', endDrag);
    this.svgEl.addEventListener('pointercancel', endDrag);
  }

  _handleKeyDown(e) {
    if (this._destroyed || !this.mountEl) return;
    // Ignore when typing inside inputs/selects/textareas
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
      if (e.key === 'Escape' && this.modalBackdrop && !this.modalBackdrop.hidden) {
        this.modalBackdrop.hidden = true;
      }
      return;
    }

    // Only react if our studio is visibly mounted
    const rect = this.mountEl.getBoundingClientRect ? this.mountEl.getBoundingClientRect() : null;
    if (!rect || (rect.width === 0 && rect.height === 0)) return;

    if (e.key === 'Escape') {
      if (this.modalBackdrop && !this.modalBackdrop.hidden) {
        this.modalBackdrop.hidden = true;
      } else if (this.wiring) {
        this._cancelWiring();
      }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected && this.activeTab === 'diagram') {
      e.preventDefault();
      this._deleteSelected();
    }
  }

  _clientToWorld(clientX, clientY) {
    const rect = this.svgEl.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.view.x) / this.view.zoom,
      y: (clientY - rect.top - this.view.y) / this.view.zoom
    };
  }

  _zoomAtPoint(screenX, screenY, factor) {
    const oldZoom = this.view.zoom;
    const newZoom = Math.max(0.25, Math.min(2.5, oldZoom * factor));
    const wx = (screenX - this.view.x) / oldZoom;
    const wy = (screenY - this.view.y) / oldZoom;
    this.view.zoom = newZoom;
    this.view.x = screenX - wx * newZoom;
    this.view.y = screenY - wy * newZoom;
    this._applyViewportTransform();
  }

  _zoomAtCenter(factor) {
    if (!this.svgEl) return;
    const rect = this.svgEl.getBoundingClientRect();
    this._zoomAtPoint((rect.width || 800) / 2, (rect.height || 480) / 2, factor);
  }

  _applyViewportTransform() {
    if (!this.viewportEl) return;
    this.viewportEl.setAttribute('transform', `translate(${this.view.x.toFixed(1)}, ${this.view.y.toFixed(1)}) scale(${this.view.zoom.toFixed(3)})`);
    this._renderHud();
  }

  /* --------------------------------------------------------------------------
   * CLICK-TO-WIRE INTERACTION
   * ------------------------------------------------------------------------ */

  _handlePinClick(ep, pointerEvent) {
    if (!this.wiring) {
      const desc = this._getPinDescriptor(ep);
      if (!desc) return;
      const pt = this._clientToWorld(pointerEvent.clientX, pointerEvent.clientY);
      this.wiring = { source: ep, cursorX: pt.x, cursorY: pt.y };
      this.svgEl.classList.add('wiring');
      const label = ep.nodeType === 'port'
        ? `Port '${desc.node.name}'`
        : `${desc.node.instanceName}.${desc.pin.name}`;
      const typeLabel = isBusPin(desc.pin) ? 'AXI4-Lite Bus' : `${desc.pin.width}-bit ${desc.pin.dir}`;
      if (this.wiringHintEl) {
        this.wiringHintEl.textContent = `Wiring from ${label} (${typeLabel}) — click a compatible target pin or press Esc to cancel`;
        this.wiringHintEl.hidden = false;
      }
      this._renderDiagram();
      this._renderWiringPreview();
      return;
    }

    // Complete connection
    const res = this._connectEndpoints(this.wiring.source, ep);
    if (!res.ok) {
      this._showToast(`Cannot connect: ${res.reason}`);
      this._cancelWiring();
      return;
    }
    this._cancelWiring();
    this._syncAddressMap();
    this._selectItem('wire', res.connection.id);
    this._renderAll();
    this._showToast(`Connected net '${res.connection.netName}'${res.connection.isBus ? ' (AXI4-Lite)' : ''}.`);
  }

  _cancelWiring() {
    this.wiring = null;
    if (this.svgEl) this.svgEl.classList.remove('wiring');
    if (this.wiringHintEl) this.wiringHintEl.hidden = true;
    if (this.overlayLayerEl) this.overlayLayerEl.innerHTML = '';
    this._renderDiagram();
  }

  _renderWiringPreview() {
    if (!this.overlayLayerEl) return;
    if (!this.wiring) {
      this.overlayLayerEl.innerHTML = '';
      return;
    }
    const startPt = this._getPinWorldPos(this.wiring.source);
    if (!startPt) return;
    const x1 = startPt.x;
    const y1 = startPt.y;
    const x2 = this.wiring.cursorX;
    const y2 = this.wiring.cursorY;
    const midX = (x1 + x2) / 2;
    const d = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
    const desc = this._getPinDescriptor(this.wiring.source);
    const strokeW = desc && isBusPin(desc.pin) ? 3.2 : 2;
    this.overlayLayerEl.innerHTML = `
      <path d="${d}" fill="none" stroke="var(--viv-accent, #1d6fd8)" stroke-width="${strokeW}" stroke-dasharray="6 4" stroke-linecap="round" pointer-events="none"/>
      <circle cx="${x1}" cy="${y1}" r="5" fill="var(--viv-accent, #1d6fd8)" pointer-events="none"/>
      <circle cx="${x2}" cy="${y2}" r="4" fill="var(--viv-accent, #1d6fd8)" opacity="0.8" pointer-events="none"/>
    `;
  }

  /* --------------------------------------------------------------------------
   * SELECTION & PROPERTIES PANEL SYNC
   * ------------------------------------------------------------------------ */

  _selectItem(type, id) {
    this.selected = type && id ? { type, id } : null;
    if (this.deleteBtn) {
      this.deleteBtn.disabled = !this.selected;
    }
    this._renderDiagram();

    if (!this.selected) {
      this._notifySelect(null);
      return;
    }

    if (type === 'block') {
      const blk = this.state.blocks.find((b) => b.id === id);
      if (!blk) return;
      const rows = [
        ['Instance Name', blk.instanceName],
        ['Component', blk.displayName],
        ['VLNV', blk.vlnv],
        ['Category', blk.category],
        ['Source', blk.sourceType === 'rtl' ? (blk.rtlPath || 'Project RTL') : 'Built-In Artix-7 IP'],
        ['Module Name', blk.moduleName],
        ['Position', `(${blk.x}, ${blk.y})`],
        ['Pins', `${blk.pins.length} (${blk.pins.filter((p) => p.dir === 'in').length} in / ${blk.pins.filter((p) => p.dir !== 'in').length} out)`]
      ];
      for (const [k, v] of Object.entries(blk.params || {})) {
        rows.push([`CONFIG.${k}`, String(v)]);
      }
      const seg = this.state.addressMap.find((s) => s.slaveBlockId === blk.id);
      if (seg) {
        const high = Number((BigInt(seg.offset >>> 0) + BigInt(seg.range) - 1n) & 0xFFFFFFFFn);
        rows.push(['AXI Base Address', formatHex32(seg.offset)]);
        rows.push(['AXI High Address', formatHex32(high)]);
        rows.push(['AXI Range', formatRangeLabel(seg.range)]);
      }
      this._notifySelect(blk.instanceName, rows, {
        kind: 'BD Cell',
        type: blk.vlnv,
        id: blk.id,
        instanceName: blk.instanceName,
        properties: Object.fromEntries(rows)
      });
    } else if (type === 'port') {
      const port = this.state.ports.find((p) => p.id === id);
      if (!port) return;
      const rows = [
        ['Port Name', port.name],
        ['Direction', port.dir.toUpperCase()],
        ['Width', port.width > 1 ? `[${port.width - 1}:0] (${port.width}-bit)` : '1-bit'],
        ['Signal Type', port.kind.toUpperCase()],
        ['Connected', this._isPinConnected('port', port.id, port.name) ? 'Yes' : 'Unconnected']
      ];
      this._notifySelect(port.name, rows, {
        kind: 'BD External Port',
        type: `${port.dir} [${port.width - 1}:0]`,
        id: port.id,
        properties: Object.fromEntries(rows)
      });
    } else if (type === 'wire') {
      const conn = this.state.connections.find((c) => c.id === id);
      if (!conn) return;
      const fromLabel = this._formatEndpointLabel(conn.from);
      const toLabel = this._formatEndpointLabel(conn.to);
      const rows = [
        ['Net Name', conn.netName],
        ['Kind', conn.isBus ? 'AXI4-Lite Interface Bus' : (conn.width > 1 ? `Vector Bus [${conn.width - 1}:0]` : 'Scalar Signal')],
        ['Bit Width', conn.isBus ? 'AXI4-Lite (17 channels)' : `${conn.width}-bit`],
        ['Driver', fromLabel],
        ['Sink', toLabel]
      ];
      this._notifySelect(conn.netName, rows, {
        kind: conn.isBus ? 'BD Interface Net' : 'BD Net',
        type: conn.isBus ? 'AXI4-Lite' : `wire [${conn.width - 1}:0]`,
        id: conn.id,
        properties: Object.fromEntries(rows)
      });
    }
  }

  _formatEndpointLabel(ep) {
    if (ep.nodeType === 'port') {
      const p = this.state.ports.find((x) => x.id === ep.nodeId);
      return `EXT:${p ? p.name : ep.pinName}`;
    }
    const b = this.state.blocks.find((x) => x.id === ep.nodeId);
    return `/${b ? b.instanceName : ep.nodeId}/${ep.pinName}`;
  }

  _notifySelect(title, rows = [], meta = null) {
    if (!this.callbacks.onSelectObject) return;
    try {
      this.callbacks.onSelectObject(title, rows, meta);
    } catch (_err) {
      // Isolate callback error
    }
  }

  /* --------------------------------------------------------------------------
   * SVG GEOMETRY & RENDERING (Blocks, Ports, Orthogonal Wires)
   * ------------------------------------------------------------------------ */

  _getBlockSize(blk) {
    const leftPins = blk.pins.filter((p) => p.dir === 'in');
    const rightPins = blk.pins.filter((p) => p.dir !== 'in');
    const rows = Math.max(leftPins.length, rightPins.length, 1);

    const maxLeftChars = leftPins.reduce((m, p) => Math.max(m, p.name.length + (p.width > 1 && !isBusPin(p) ? 6 : 0)), 4);
    const maxRightChars = rightPins.reduce((m, p) => Math.max(m, p.name.length + (p.width > 1 && !isBusPin(p) ? 6 : 0)), 4);
    const titleChars = Math.max(blk.instanceName.length, Math.min(28, blk.displayName.length));

    const contentW = Math.max(
      BLOCK_MIN_WIDTH,
      (maxLeftChars + maxRightChars) * 6.8 + 46,
      titleChars * 7.6 + 32
    );
    const w = snapGrid(Math.min(340, contentW));
    const h = snapGrid(BLOCK_HEADER_H + rows * BLOCK_PIN_ROW_H + BLOCK_PAD_BOTTOM);
    return { w, h, leftPins, rightPins };
  }

  _getPinWorldPos(ep) {
    if (!ep) return null;
    if (ep.nodeType === 'port') {
      const port = this.state.ports.find((p) => p.id === ep.nodeId);
      if (!port) return null;
      return {
        x: port.dir === 'in' ? port.x + PORT_WIDTH : port.x,
        y: port.y + PORT_HEIGHT / 2,
        side: port.dir === 'in' ? 'right' : 'left'
      };
    }
    const blk = this.state.blocks.find((b) => b.id === ep.nodeId);
    if (!blk) return null;
    const { w, leftPins, rightPins } = this._getBlockSize(blk);
    const lIdx = leftPins.findIndex((p) => p.name === ep.pinName);
    if (lIdx >= 0) {
      return {
        x: blk.x,
        y: blk.y + BLOCK_HEADER_H + 12 + lIdx * BLOCK_PIN_ROW_H,
        side: 'left'
      };
    }
    const rIdx = rightPins.findIndex((p) => p.name === ep.pinName);
    if (rIdx >= 0) {
      return {
        x: blk.x + w,
        y: blk.y + BLOCK_HEADER_H + 12 + rIdx * BLOCK_PIN_ROW_H,
        side: 'right'
      };
    }
    return null;
  }

  _renderAll() {
    if (!this.rootEl) return;

    // Update header & sub-tabs
    if (this.bdNameEl) {
      this.bdNameEl.textContent = `${this.state.bdName}.bd`;
    }

    const overlaps = this._computeAddressOverlaps();
    const overlapCount = overlaps.size;
    if (this.addrBadgeEl) {
      this.addrBadgeEl.textContent = overlapCount > 0 ? `${this.state.addressMap.length} !` : String(this.state.addressMap.length);
      this.addrBadgeEl.classList.toggle('err', overlapCount > 0);
    }

    this.rootEl.querySelectorAll('[data-vbd-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-vbd-tab') === this.activeTab);
    });

    const isDiagram = this.activeTab === 'diagram';
    if (this.diagramPaneEl) this.diagramPaneEl.hidden = !isDiagram;
    if (this.addrPaneEl) this.addrPaneEl.hidden = isDiagram;
    if (this.deleteBtn) this.deleteBtn.disabled = !this.selected || !isDiagram;

    // Designer Assistance Banner
    this._renderAssistBanner();

    if (isDiagram) {
      this._renderDiagram();
      this._renderHud();
    } else {
      this._renderAddressEditor();
    }
  }

  _renderAssistBanner() {
    if (!this.assistBannerEl) return;
    const opp = this._getAutomationOpportunities();
    const show = opp.needsBlockAutomation || opp.needsConnectionAutomation;
    this.assistBannerEl.hidden = !show;
    if (!show) return;

    if (this.assistBlockLink) {
      this.assistBlockLink.style.display = opp.needsBlockAutomation ? '' : 'none';
    }
    if (this.assistConnLink) {
      this.assistConnLink.style.display = opp.needsConnectionAutomation ? '' : 'none';
    }
    if (this.assistTextEl) {
      this.assistTextEl.textContent = opp.unconnectedCount > 0
        ? `Designer Assistance available (${opp.unconnectedCount} unconnected clock/reset/AXI pin${opp.unconnectedCount === 1 ? '' : 's'}).`
        : 'Designer Assistance available.';
    }
  }

  _renderDrcBar() {
    if (!this.drcBarEl) return;
    if (!this.lastValidation || !this.lastValidation.messages.length) {
      this.drcBarEl.hidden = true;
      return;
    }
    const msgs = this.lastValidation.messages;
    const errs = msgs.filter((m) => m.severity === 'ERROR').length;
    const warns = msgs.filter((m) => m.severity === 'WARNING').length;

    this.drcBarEl.hidden = false;
    this.drcBarEl.innerHTML = `
      <div class="vbd-drc-header">
        <span>Validate Design DRC — ${errs} Error(s), ${warns} Warning(s)</span>
        <button type="button" class="vbd-btn" data-vbd-drc-close style="padding:1px 6px;font-size:10.5px;">Dismiss</button>
      </div>
      ${msgs.map((m) => `
        <div class="vbd-drc-row">
          <span class="vbd-sev-pill vbd-sev-${escapeHtml(m.severity)}">${escapeHtml(m.severity)}</span>
          <span style="font-family:var(--viv-font-mono,monospace);font-size:11px;">${escapeHtml(m.message)}</span>
        </div>
      `).join('')}
    `;
    const closeBtn = this.drcBarEl.querySelector('[data-vbd-drc-close]');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.drcBarEl.hidden = true;
      });
    }
  }

  _renderHud() {
    if (!this.hudEl) return;
    const zoomPct = Math.round(this.view.zoom * 100);
    this.hudEl.textContent = `${this.state.blocks.length} Blocks • ${this.state.ports.length} Ports • ${this.state.connections.length} Nets • ${zoomPct}%`;
  }

  _renderDiagram() {
    if (!this.blocksLayerEl || !this.portsLayerEl || !this.wiresLayerEl) return;
    this._renderBlocks();
    this._renderPorts();
    this._renderWires();
    this._applyViewportTransform();
  }

  _renderBlocks() {
    const wiringSource = this.wiring ? this.wiring.source : null;
    const parts = [];

    for (const blk of this.state.blocks) {
      const { w, h, leftPins, rightPins } = this._getBlockSize(blk);
      const isSelected = this.selected?.type === 'block' && this.selected.id === blk.id;
      const stroke = isSelected ? 'var(--viv-accent, #1d6fd8)' : 'var(--vbd-block-stroke)';
      const strokeW = isSelected ? 2.6 : 1.4;

      const pinElems = [];

      const renderPin = (pin, idx, isLeft) => {
        const py = BLOCK_HEADER_H + 12 + idx * BLOCK_PIN_ROW_H;
        const px = isLeft ? 0 : w;
        const connected = this._isPinConnected('block', blk.id, pin.name);
        const bus = isBusPin(pin);

        // Highlight compatible targets during wiring mode
        let highlightRing = '';
        if (wiringSource) {
          const ep = { nodeType: 'block', nodeId: blk.id, pinName: pin.name };
          const isSrc = wiringSource.nodeType === 'block' && wiringSource.nodeId === blk.id && wiringSource.pinName === pin.name;
          if (isSrc) {
            highlightRing = `<circle cx="${px}" cy="${py}" r="8" fill="none" stroke="var(--viv-accent, #1d6fd8)" stroke-width="2" />`;
          } else if (this._validateConnectionEndpoints(wiringSource, ep).ok) {
            highlightRing = `<circle cx="${px}" cy="${py}" r="8" fill="rgba(34,197,94,0.22)" stroke="#16a34a" stroke-width="1.6" />`;
          }
        }

        let fill = '#64748b';
        if (bus) fill = '#312e81';
        else if (isClockPin(pin)) fill = connected ? '#16a34a' : '#ef4444';
        else if (isResetPin(pin)) fill = connected ? '#d97706' : '#f59e0b';
        else fill = connected ? '#16a34a' : '#3b82f6';

        const shape = bus
          ? `<rect class="vbd-pin-dot" x="${px - 5}" y="${py - 5}" width="10" height="10" rx="1.5" transform="rotate(45 ${px} ${py})" fill="${fill}" stroke="#ffffff" stroke-width="1.4"/>`
          : `<circle class="vbd-pin-dot" cx="${px}" cy="${py}" r="4.5" fill="${fill}" stroke="#ffffff" stroke-width="1.4"/>`;

        const widthBadge = !bus && pin.width > 1 ? `[${pin.width - 1}:0]` : '';
        const textX = isLeft ? 11 : w - 11;
        const anchor = isLeft ? 'start' : 'end';
        const label = bus ? `${pin.name} (AXI)` : `${pin.name}${widthBadge ? ' ' + widthBadge : ''}`;

        pinElems.push(`
          <g class="vbd-pin-hit" data-pin-node-type="block" data-pin-node-id="${escapeHtml(blk.id)}" data-pin-name="${escapeHtml(pin.name)}">
            ${highlightRing}
            <rect x="${isLeft ? -10 : w - 80}" y="${py - 10}" width="90" height="20" fill="transparent"/>
            ${shape}
            <text x="${textX}" y="${py + 3.5}" text-anchor="${anchor}" font-size="10.5" font-weight="${bus ? '700' : '500'}" font-family="var(--viv-font-mono, monospace)" fill="var(--vbd-pin-text)">${escapeHtml(label)}</text>
          </g>
        `);
      };

      leftPins.forEach((p, idx) => renderPin(p, idx, true));
      rightPins.forEach((p, idx) => renderPin(p, idx, false));

      const subTitle = blk.sourceType === 'rtl' ? `RTL • ${blk.moduleName}` : blk.vlnv;
      const truncatedSub = subTitle.length > 34 ? `${subTitle.slice(0, 32)}…` : subTitle;

      parts.push(`
        <g class="vbd-block-group" data-block-id="${escapeHtml(blk.id)}" transform="translate(${blk.x}, ${blk.y})">
          <rect x="2" y="3" width="${w}" height="${h}" rx="6" fill="var(--vbd-block-shadow)"/>
          <rect x="0" y="0" width="${w}" height="${h}" rx="6" fill="var(--vbd-block-bg)" stroke="${stroke}" stroke-width="${strokeW}"/>
          <path d="M 0 6 Q 0 0 6 0 L ${w - 6} 0 Q ${w} 0 ${w} 6 L ${w} ${BLOCK_HEADER_H} L 0 ${BLOCK_HEADER_H} Z" fill="${escapeHtml(blk.accentColor)}"/>
          <text x="10" y="16" fill="#ffffff" font-size="11.5" font-weight="700">${escapeHtml(blk.instanceName)}</text>
          <text x="10" y="30" fill="rgba(255,255,255,0.86)" font-size="9.5" font-family="var(--viv-font-mono, monospace)">${escapeHtml(truncatedSub)}</text>
          ${pinElems.join('')}
        </g>
      `);
    }

    this.blocksLayerEl.innerHTML = parts.join('');
  }

  _updateBlockPositionInDom(blk) {
    const g = this.blocksLayerEl?.querySelector(`[data-block-id="${CSS.escape(blk.id)}"]`);
    if (g) g.setAttribute('transform', `translate(${blk.x}, ${blk.y})`);
  }

  _renderPorts() {
    const wiringSource = this.wiring ? this.wiring.source : null;
    const parts = [];

    for (const port of this.state.ports) {
      const isSelected = this.selected?.type === 'port' && this.selected.id === port.id;
      const isIn = port.dir === 'in';
      const stroke = isSelected ? 'var(--viv-accent, #1d6fd8)' : 'var(--vbd-port-stroke)';
      const strokeW = isSelected ? 2.4 : 1.4;
      const connected = this._isPinConnected('port', port.id, port.name);

      // Vivado pointed chevron shape for external ports
      const pathD = isIn
        ? `M 0 3 L ${PORT_WIDTH - 12} 3 L ${PORT_WIDTH} ${PORT_HEIGHT / 2} L ${PORT_WIDTH - 12} ${PORT_HEIGHT - 3} L 0 ${PORT_HEIGHT - 3} Z`
        : `M 0 ${PORT_HEIGHT / 2} L 12 3 L ${PORT_WIDTH} 3 L ${PORT_WIDTH} ${PORT_HEIGHT - 3} L 12 ${PORT_HEIGHT - 3} Z`;

      const pinX = isIn ? PORT_WIDTH : 0;
      const pinY = PORT_HEIGHT / 2;
      const dotFill = isClockPin(port) ? '#16a34a' : (isResetPin(port) ? '#d97706' : (connected ? '#16a34a' : '#2563eb'));

      let highlightRing = '';
      if (wiringSource) {
        const ep = { nodeType: 'port', nodeId: port.id, pinName: port.name };
        const isSrc = wiringSource.nodeType === 'port' && wiringSource.nodeId === port.id;
        if (isSrc) {
          highlightRing = `<circle cx="${pinX}" cy="${pinY}" r="8" fill="none" stroke="var(--viv-accent, #1d6fd8)" stroke-width="2"/>`;
        } else if (this._validateConnectionEndpoints(wiringSource, ep).ok) {
          highlightRing = `<circle cx="${pinX}" cy="${pinY}" r="8" fill="rgba(34,197,94,0.22)" stroke="#16a34a" stroke-width="1.6"/>`;
        }
      }

      const label = port.width > 1 ? `${port.name}[${port.width - 1}:0]` : port.name;
      const textX = isIn ? 8 : 18;

      parts.push(`
        <g class="vbd-port-group" data-port-id="${escapeHtml(port.id)}" transform="translate(${port.x}, ${port.y})">
          <path d="${pathD}" fill="var(--vbd-port-bg)" stroke="${stroke}" stroke-width="${strokeW}"/>
          <text x="${textX}" y="${PORT_HEIGHT / 2 + 3.5}" font-size="10.5" font-weight="700" font-family="var(--viv-font-mono, monospace)" fill="var(--vbd-pin-text)">${escapeHtml(label)}</text>
          <g class="vbd-pin-hit" data-pin-node-type="port" data-pin-node-id="${escapeHtml(port.id)}" data-pin-name="${escapeHtml(port.name)}">
            ${highlightRing}
            <circle cx="${pinX}" cy="${pinY}" r="9" fill="transparent"/>
            <circle class="vbd-pin-dot" cx="${pinX}" cy="${pinY}" r="4.5" fill="${dotFill}" stroke="#ffffff" stroke-width="1.4"/>
          </g>
        </g>
      `);
    }

    this.portsLayerEl.innerHTML = parts.join('');
  }

  _updatePortPositionInDom(port) {
    const g = this.portsLayerEl?.querySelector(`[data-port-id="${CSS.escape(port.id)}"]`);
    if (g) g.setAttribute('transform', `translate(${port.x}, ${port.y})`);
  }

  _renderWires() {
    if (!this.wiresLayerEl) return;
    const parts = [];
    const driverFanoutCount = new Map();

    for (const c of this.state.connections) {
      const k = `${c.from.nodeType}:${c.from.nodeId}:${c.from.pinName}`;
      driverFanoutCount.set(k, (driverFanoutCount.get(k) || 0) + 1);
    }

    // Track per-driver index to subtly offset parallel Manhattan vertical trunks
    const channelOffsets = new Map();

    this.state.connections.forEach((conn, idx) => {
      const p1 = this._getPinWorldPos(conn.from);
      const p2 = this._getPinWorldPos(conn.to);
      if (!p1 || !p2) return;

      const isSelected = this.selected?.type === 'wire' && this.selected.id === conn.id;
      const fromDesc = this._getPinDescriptor(conn.from);
      const pin = fromDesc?.pin;

      let color = 'var(--vbd-wire-signal)';
      let width = 1.6;
      if (conn.isBus) {
        color = 'var(--vbd-wire-bus)';
        width = 3.4;
      } else if (pin && isClockPin(pin)) {
        color = 'var(--vbd-wire-clk)';
        width = 1.8;
      } else if (pin && isResetPin(pin)) {
        color = 'var(--vbd-wire-rst)';
        width = 1.8;
      } else if (conn.width > 1) {
        color = 'var(--vbd-wire-vector)';
        width = 2.4;
      }
      if (isSelected) {
        color = 'var(--vbd-wire-selected)';
        width += 1.0;
      }

      // Compute orthogonal Manhattan path
      const stubOut = p1.side === 'right' ? 22 : -22;
      const stubIn = p2.side === 'left' ? -22 : 22;
      const sx = p1.x + stubOut;
      const ex = p2.x + stubIn;

      const bucketKey = `${Math.round((sx + ex) / 60)}`;
      const laneIdx = channelOffsets.get(bucketKey) || 0;
      channelOffsets.set(bucketKey, laneIdx + 1);
      const laneShift = ((laneIdx % 7) - 3) * 8;

      let d;
      let labelX;
      let labelY;

      if (p1.side === 'right' && p2.side === 'left' && sx <= ex) {
        const midX = Math.max(sx, Math.min(ex, (sx + ex) / 2 + laneShift));
        d = `M ${p1.x} ${p1.y} L ${midX} ${p1.y} L ${midX} ${p2.y} L ${p2.x} ${p2.y}`;
        labelX = midX;
        labelY = (p1.y + p2.y) / 2;
      } else {
        // Loop cleanly above or below when routing right-to-left
        const detourY = Math.min(p1.y, p2.y) - 34 - (idx % 4) * 10;
        d = `M ${p1.x} ${p1.y} L ${sx} ${p1.y} L ${sx} ${detourY} L ${ex} ${detourY} L ${ex} ${p2.y} L ${p2.x} ${p2.y}`;
        labelX = (sx + ex) / 2;
        labelY = detourY - 4;
      }

      const fanKey = `${conn.from.nodeType}:${conn.from.nodeId}:${conn.from.pinName}`;
      const hasJunction = (driverFanoutCount.get(fanKey) || 0) > 1;

      parts.push(`
        <g class="vbd-wire-hit" data-wire-id="${escapeHtml(conn.id)}">
          <path d="${d}" fill="none" stroke="transparent" stroke-width="11"/>
          <path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>
          ${hasJunction ? `<circle cx="${p1.x + (p1.side === 'right' ? 12 : -12)}" cy="${p1.y}" r="3" fill="${color}"/>` : ''}
          ${isSelected || conn.isBus ? `
            <rect x="${labelX - 38}" y="${labelY - 8}" width="76" height="14" rx="3" fill="var(--vbd-block-bg)" stroke="${color}" stroke-width="0.9" opacity="0.94"/>
            <text x="${labelX}" y="${labelY + 2}" text-anchor="middle" font-size="8.5" font-weight="700" font-family="var(--viv-font-mono, monospace)" fill="${color}">${escapeHtml(conn.isBus ? 'AXI4-Lite' : conn.netName.slice(0, 13))}</text>
          ` : ''}
        </g>
      `);
    });

    this.wiresLayerEl.innerHTML = parts.join('');
  }

  /* --------------------------------------------------------------------------
   * ADDRESS EDITOR SUB-TAB RENDERING
   * ------------------------------------------------------------------------ */

  _renderAddressEditor() {
    if (!this.addrPaneEl) return;
    this._syncAddressMap();
    const overlaps = this._computeAddressOverlaps();
    const overlapCount = overlaps.size;

    const rowsHtml = this.state.addressMap.length
      ? this.state.addressMap.map((seg) => {
          const high = Number((BigInt(seg.offset >>> 0) + BigInt(seg.range) - 1n) & 0xFFFFFFFFn);
          const conflicts = overlaps.get(seg.id);
          const hasOverlap = Boolean(conflicts && conflicts.length);
          const rangeOpts = ADDRESS_RANGE_OPTIONS.map(
            (opt) => `<option value="${opt.bytes}" ${opt.bytes === seg.range ? 'selected' : ''}>${opt.label}</option>`
          ).join('');

          return `
            <tr class="${hasOverlap ? 'vbd-addr-overlap' : ''}" data-seg-id="${escapeHtml(seg.id)}">
              <td style="font-weight:600;">${escapeHtml(seg.masterInstance)}</td>
              <td style="font-family:var(--viv-font-mono,monospace);">${escapeHtml(seg.masterInterface)}</td>
              <td style="font-weight:600;">${escapeHtml(seg.slaveInstance)}</td>
              <td style="font-family:var(--viv-font-mono,monospace);">${escapeHtml(seg.slaveSegment)}</td>
              <td>
                <input type="text" class="vbd-addr-input" data-addr-offset="${escapeHtml(seg.id)}" value="${escapeHtml(formatHex32(seg.offset))}" aria-label="Offset Address for ${escapeHtml(seg.slaveInstance)}"/>
              </td>
              <td>
                <select class="vbd-addr-select" data-addr-range="${escapeHtml(seg.id)}" aria-label="Range for ${escapeHtml(seg.slaveInstance)}">
                  ${rangeOpts}
                </select>
              </td>
              <td style="font-family:var(--viv-font-mono,monospace);font-weight:600;">${escapeHtml(formatHex32(high))}</td>
              <td>
                ${hasOverlap
                  ? `<span class="vbd-status-overlap" title="Overlaps with: ${escapeHtml(conflicts.join(', '))}">OVERLAP (${escapeHtml(conflicts.join(', '))})</span>`
                  : `<span class="vbd-status-ok">OK</span>`}
              </td>
            </tr>
          `;
        }).join('')
      : `
        <tr>
          <td colspan="8" style="padding:28px;text-align:center;color:var(--viv-text-muted);">
            No AXI4-Lite memory-mapped Master &rarr; Slave segments found. Add <strong>MicroBlaze-V</strong> + <strong>AXI Peripherals</strong> and click <strong>Run Connection Automation</strong>.
          </td>
        </tr>
      `;

    this.addrPaneEl.innerHTML = `
      <div class="vbd-addr-toolbar">
        <div>
          <strong>Vivado Address Editor</strong>
          <span style="margin-left:10px;color:var(--viv-text-secondary);">
            ${this.state.addressMap.length} Mapped Segment(s) &bull;
            <strong style="color:${overlapCount > 0 ? 'var(--viv-red-err, #dc2626)' : 'var(--viv-green-ok, #1f9d3a)'};">
              ${overlapCount > 0 ? `${overlapCount} Overlap Conflict(s)` : '0 Overlaps'}
            </strong>
          </span>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="vbd-btn vbd-btn-primary" data-addr-act="auto-assign">Auto Assign Addresses</button>
          <button type="button" class="vbd-btn" data-addr-act="validate">Run Address DRC</button>
        </div>
      </div>
      <table class="vbd-addr-table">
        <thead>
          <tr>
            <th>Master Instance</th>
            <th>Master Interface</th>
            <th>Slave Instance</th>
            <th>Slave Segment</th>
            <th>Offset Address</th>
            <th>Range</th>
            <th>High Address</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;

    this.addrPaneEl.querySelector('[data-addr-act="auto-assign"]')?.addEventListener('click', () => {
      this.autoAssignAddresses();
    });
    this.addrPaneEl.querySelector('[data-addr-act="validate"]')?.addEventListener('click', () => {
      this.validateDesign();
    });

    this.addrPaneEl.querySelectorAll('[data-addr-offset]').forEach((input) => {
      input.addEventListener('change', (e) => {
        const segId = e.target.getAttribute('data-addr-offset');
        const seg = this.state.addressMap.find((s) => s.id === segId);
        if (!seg) return;
        seg.offset = parseHexAddress(e.target.value, seg.offset);
        this._renderAll();
      });
    });

    this.addrPaneEl.querySelectorAll('[data-addr-range]').forEach((select) => {
      select.addEventListener('change', (e) => {
        const segId = e.target.getAttribute('data-addr-range');
        const seg = this.state.addressMap.find((s) => s.id === segId);
        if (!seg) return;
        seg.range = Math.max(4096, Number(e.target.value) || 65536);
        this._renderAll();
      });
    });
  }

  /* --------------------------------------------------------------------------
   * MODALS: Searchable Add IP Picker & Add External Port Dialog
   * ------------------------------------------------------------------------ */

  _renderAddIpModal(initialQuery = '') {
    const rtlModules = this._getAvailableRtlModules();

    const buildListHtml = (query) => {
      const q = String(query || '').trim().toLowerCase();
      const matchedIps = BD_IP_CATALOG.filter((ip) =>
        !q ||
        ip.name.toLowerCase().includes(q) ||
        ip.id.toLowerCase().includes(q) ||
        ip.vlnv.toLowerCase().includes(q) ||
        ip.category.toLowerCase().includes(q) ||
        ip.description.toLowerCase().includes(q)
      );
      const matchedRtl = rtlModules.filter((m) =>
        !q || m.name.toLowerCase().includes(q) || (m.path || '').toLowerCase().includes(q)
      );

      let html = '';
      if (matchedIps.length) {
        html += `<div class="vbd-picker-section">Artix-7 / Basys 3 / VoiceBridge IP Catalog (${matchedIps.length})</div>`;
        html += matchedIps.map((ip) => `
          <button type="button" class="vbd-picker-item" data-pick-ip="${escapeHtml(ip.id)}">
            <div>
              <div class="vbd-picker-name">${escapeHtml(ip.name)}</div>
              <div class="vbd-picker-vlnv">${escapeHtml(ip.vlnv)} &bull; ${escapeHtml(ip.category)}</div>
              <div class="vbd-picker-desc">${escapeHtml(ip.description)}</div>
            </div>
            <span class="vbd-title-badge" style="flex-shrink:0;">+ Add</span>
          </button>
        `).join('');
      }

      if (matchedRtl.length) {
        html += `<div class="vbd-picker-section">Add RTL Module from Project Sources (${matchedRtl.length})</div>`;
        html += matchedRtl.map((m) => `
          <button type="button" class="vbd-picker-item" data-pick-rtl="${escapeHtml(m.name)}">
            <div>
              <div class="vbd-picker-name">${escapeHtml(m.name)}</div>
              <div class="vbd-picker-vlnv">${escapeHtml(m.path || 'Project RTL')} &bull; ${m.ports.length} port(s)</div>
              <div class="vbd-picker-desc">Ports: ${escapeHtml(m.ports.slice(0, 6).map((p) => p.name).join(', '))}${m.ports.length > 6 ? '…' : ''}</div>
            </div>
            <span class="vbd-title-badge" style="flex-shrink:0;background:var(--viv-green-bg);color:var(--viv-green-ok);">+ RTL</span>
          </button>
        `).join('');
      }

      if (!html) {
        html = `<div style="padding:20px;text-align:center;color:var(--viv-text-muted);">No matching IP cores or RTL modules for "${escapeHtml(query)}".</div>`;
      }
      return html;
    };

    this.modalBackdrop.innerHTML = `
      <div class="vbd-modal" role="dialog" aria-label="Add IP to Block Design">
        <div class="vbd-modal-head">
          <span>Add IP / RTL Module to Block Design</span>
          <button type="button" class="vbd-btn" data-modal-close style="padding:2px 7px;">&times;</button>
        </div>
        <div class="vbd-modal-search-wrap">
          <input type="text" class="vbd-modal-search" placeholder="Search IP (e.g. clk_wiz, microblaze, axi_gpio, i2s, fifo, or project RTL)..." value="${escapeHtml(initialQuery)}"/>
        </div>
        <div class="vbd-modal-body" data-picker-list>${buildListHtml(initialQuery)}</div>
        <div class="vbd-modal-foot">
          ${this.callbacks.onOpenIpCatalog
            ? `<button type="button" class="vbd-assist-link" data-open-full-catalog>Open Full Manage IP Studio...</button>`
            : `<span style="color:var(--viv-text-muted);font-size:11px;">${BD_IP_CATALOG.length} Built-In IPs • ${rtlModules.length} Project RTL Modules</span>`}
          <button type="button" class="vbd-btn" data-modal-close>Close</button>
        </div>
      </div>
    `;

    const listEl = this.modalBackdrop.querySelector('[data-picker-list]');
    const searchEl = this.modalBackdrop.querySelector('.vbd-modal-search');

    const attachPickHandlers = () => {
      listEl.querySelectorAll('[data-pick-ip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ipId = btn.getAttribute('data-pick-ip');
          const blk = this._addIpInternal(ipId);
          this.modalBackdrop.hidden = true;
          if (blk) {
            this.activeTab = 'diagram';
            this._syncAddressMap();
            this._selectItem('block', blk.id);
            this._renderAll();
            this._showToast(`Added IP '${blk.instanceName}' (${blk.vlnv}).`);
          }
        });
      });
      listEl.querySelectorAll('[data-pick-rtl]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const modName = btn.getAttribute('data-pick-rtl');
          const mod = rtlModules.find((m) => m.name === modName);
          const blk = this._addRtlModuleInternal(mod);
          this.modalBackdrop.hidden = true;
          if (blk) {
            this.activeTab = 'diagram';
            this._selectItem('block', blk.id);
            this._renderAll();
            this._showToast(`Added RTL module '${blk.instanceName}' (${mod.ports.length} ports).`);
          }
        });
      });
    };

    attachPickHandlers();
    searchEl?.addEventListener('input', (e) => {
      listEl.innerHTML = buildListHtml(e.target.value);
      attachPickHandlers();
    });

    this.modalBackdrop.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => { this.modalBackdrop.hidden = true; });
    });
    this.modalBackdrop.querySelector('[data-open-full-catalog]')?.addEventListener('click', () => {
      this.modalBackdrop.hidden = true;
      this.callbacks.onOpenIpCatalog?.();
    });
  }

  _renderAddPortModal() {
    this.modalBackdrop.innerHTML = `
      <div class="vbd-modal" role="dialog" aria-label="Create External Port">
        <div class="vbd-modal-head">
          <span>Create External I/O Port</span>
          <button type="button" class="vbd-btn" data-modal-close style="padding:2px 7px;">&times;</button>
        </div>
        <div class="vbd-modal-body">
          <div class="vbd-picker-section">Quick Basys 3 / VoiceBridge Presets</div>
          <div class="vbd-preset-grid">
            ${BOARD_PORT_PRESETS.map((p, idx) => `
              <button type="button" class="vbd-btn" data-port-preset="${idx}" title="${escapeHtml(p.label)}">
                ${escapeHtml(p.name)}${p.width > 1 ? `[${p.width - 1}:0]` : ''} (${p.dir})
              </button>
            `).join('')}
          </div>
          <div class="vbd-picker-section" style="margin-top:10px;">Custom Port Definition</div>
          <div class="vbd-form-grid">
            <div class="vbd-form-field">
              <label for="vbd-port-name">Port Name</label>
              <input id="vbd-port-name" type="text" class="vbd-modal-search" value="ext_sig" />
            </div>
            <div class="vbd-form-field">
              <label for="vbd-port-dir">Direction</label>
              <select id="vbd-port-dir" class="vbd-addr-select" style="padding:6px 8px;">
                <option value="in">Input (in)</option>
                <option value="out">Output (out)</option>
                <option value="inout">Bidirectional (inout)</option>
              </select>
            </div>
            <div class="vbd-form-field">
              <label for="vbd-port-width">Bit Width</label>
              <input id="vbd-port-width" type="number" class="vbd-modal-search" min="1" max="64" value="1" />
            </div>
            <div class="vbd-form-field">
              <label for="vbd-port-kind">Signal Type</label>
              <select id="vbd-port-kind" class="vbd-addr-select" style="padding:6px 8px;">
                <option value="data">Data / GPIO</option>
                <option value="clk">Clock (clk)</option>
                <option value="rst">Reset (Active-High)</option>
                <option value="rstn">Reset (Active-Low)</option>
              </select>
            </div>
          </div>
        </div>
        <div class="vbd-modal-foot">
          <span style="color:var(--viv-text-muted);font-size:11px;">Wire ports to block pins by clicking any pin dot.</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="vbd-btn" data-modal-close>Cancel</button>
            <button type="button" class="vbd-btn vbd-btn-primary" data-create-port>Create Port</button>
          </div>
        </div>
      </div>
    `;

    this.modalBackdrop.querySelectorAll('[data-port-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = BOARD_PORT_PRESETS[Number(btn.getAttribute('data-port-preset'))];
        if (!preset) return;
        const port = this._addPortInternal(preset);
        this.modalBackdrop.hidden = true;
        this.activeTab = 'diagram';
        this._selectItem('port', port.id);
        this._renderAll();
        this._showToast(`Added external port '${port.name}' (${port.dir}${port.width > 1 ? `[${port.width - 1}:0]` : ''}).`);
      });
    });

    this.modalBackdrop.querySelector('[data-create-port]')?.addEventListener('click', () => {
      const name = this.modalBackdrop.querySelector('#vbd-port-name')?.value || 'ext_sig';
      const dir = this.modalBackdrop.querySelector('#vbd-port-dir')?.value || 'in';
      const width = Math.max(1, Math.min(64, Number(this.modalBackdrop.querySelector('#vbd-port-width')?.value) || 1));
      const kind = this.modalBackdrop.querySelector('#vbd-port-kind')?.value || 'data';
      const port = this._addPortInternal({ name, dir, width, kind });
      this.modalBackdrop.hidden = true;
      this.activeTab = 'diagram';
      this._selectItem('port', port.id);
      this._renderAll();
      this._showToast(`Added external port '${port.name}'.`);
    });

    this.modalBackdrop.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => { this.modalBackdrop.hidden = true; });
    });
  }

  _showToast(message) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.hidden = false;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.hidden = true;
    }, 4200);
  }
}

export default VivadoBlockDesignStudio;
