/**
 * WEBverilog.FPGA — AMD Vivado 2025.2 Manage IP Studio
 * File: public/js/ui/manage-ip-studio.js
 *
 * Authentic Vivado IP Catalog & 2-Pane Customize IP Wizard generating
 * 100% Yosys-synthesizable Verilog-2001 (.v), Vivado Instantiation
 * Templates (.veo), and IP configuration metadata (.xci).
 */

const TARGET_PART = 'xc7a35tcpg236-1';
const TARGET_BOARD = 'Digilent Basys 3';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeIdentifier(raw, fallback) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '_');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `ip_${cleaned}` : cleaned;
}

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampFloat(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clog2(n) {
  const v = Math.max(1, Math.floor(Number(n) || 1));
  if (v <= 1) return 1;
  return Math.ceil(Math.log2(v));
}

function formatPortDecl(port, isLast) {
  const comma = isLast ? '' : ',';
  const dir = port.dir === 'output' ? 'output' : 'input ';
  const kind = port.kind || 'wire';
  const widthStr = port.width > 1 ? `[${port.width - 1}:0]` : '';
  const kindPad = kind.padEnd(4, ' ');
  const widthPad = widthStr ? widthStr.padEnd(7, ' ') : '       ';
  return `    ${dir} ${kindPad} ${widthPad} ${port.name}${comma}`;
}

function buildVeoTemplate(componentName, vlnv, ports) {
  const maxName = ports.reduce((m, p) => Math.max(m, p.name.length), 8);
  const lines = ports.map((p, idx) => {
    const comma = idx === ports.length - 1 ? '' : ',';
    const comment = p.width > 1
      ? `// ${p.dir} wire [${p.width - 1}:0] ${p.name}`
      : `// ${p.dir} wire ${p.name}`;
    return `    .${p.name.padEnd(maxName, ' ')} (${p.name})${comma.padEnd(2, ' ')} ${comment}`;
  });
  return [
    `// ============================================================================`,
    `// Vivado 2025.2 IP Instantiation Template (.veo)`,
    `// Component : ${componentName}`,
    `// VLNV      : ${vlnv} (Web Emulated)`,
    `// Part      : ${TARGET_PART} (${TARGET_BOARD})`,
    `// ============================================================================`,
    `// Copy and paste the following instantiation into your top-level RTL module:`,
    ``,
    `${componentName} u_${componentName} (`,
    ...lines,
    `);`,
    ``,
  ].join('\n');
}

/* ============================================================================
 * 1. IP CATALOG DEFINITIONS (9 Authentic Vivado Taxonomy IP Cores)
 * ============================================================================ */

export const IP_CATALOG_ITEMS = [
  // 1. Clocking Wizard
  {
    id: 'clk_wiz',
    name: 'Clocking Wizard',
    defaultComponentName: 'clk_wiz_0',
    category: 'FPGA Features and Design',
    subCategory: 'Clocking',
    taxonomy: 'FPGA Features and Design / Clocking',
    vlnv: 'xilinx.com:ip:clk_wiz:6.0',
    version: '6.0',
    license: 'Included',
    shortDesc: 'Generates 1 to 3 derived clocks from the 100 MHz Basys 3 oscillator with synchronous locked status.',
    description:
      'Configures a synthesizable Artix-7 clock divider network from the 100 MHz system clock (pin W5) supporting up to 3 independent output clocks (50 MHz, 25 MHz, 1 MHz, 1 kHz, 115200 Hz, or custom Hz), selectable reset polarity, and a locked indicator.',
    defaults: {
      inFreqMhz: 100,
      numClocks: 1,
      out1Preset: '25000000',
      out1CustomHz: 25000000,
      out2Preset: '1000000',
      out2CustomHz: 1000000,
      out3Preset: '1000',
      out3CustomHz: 1000,
      resetType: 'active_high',
      useLocked: true,
      lockCycles: 16,
    },
    configFields: [
      { key: 'inFreqMhz', label: 'Primary Input Clock (MHz)', type: 'number', min: 1, max: 400, step: 1, tab: 'config' },
      {
        key: 'numClocks',
        label: 'Number of Output Clocks',
        type: 'select',
        tab: 'config',
        options: [
          { value: 1, label: '1 Output Clock (clk_out1)' },
          { value: 2, label: '2 Output Clocks (clk_out1, clk_out2)' },
          { value: 3, label: '3 Output Clocks (clk_out1..clk_out3)' },
        ],
      },
      {
        key: 'out1Preset',
        label: 'clk_out1 Frequency Preset',
        type: 'select',
        tab: 'config',
        options: [
          { value: '50000000', label: '50 MHz (50,000,000 Hz)' },
          { value: '25000000', label: '25 MHz — VGA Pixel Clock' },
          { value: '1000000', label: '1 MHz (1,000,000 Hz)' },
          { value: '115200', label: '115,200 Hz — UART Baud' },
          { value: '1000', label: '1 kHz — 7-Segment Refresh' },
          { value: 'custom', label: 'Custom Frequency (Hz)...' },
        ],
      },
      { key: 'out1CustomHz', label: 'clk_out1 Custom Freq (Hz)', type: 'number', min: 1, max: 100000000, step: 1, tab: 'config', showWhen: (p) => p.out1Preset === 'custom' },
      {
        key: 'out2Preset',
        label: 'clk_out2 Frequency Preset',
        type: 'select',
        tab: 'config',
        showWhen: (p) => Number(p.numClocks) >= 2,
        options: [
          { value: '50000000', label: '50 MHz (50,000,000 Hz)' },
          { value: '25000000', label: '25 MHz (25,000,000 Hz)' },
          { value: '1000000', label: '1 MHz (1,000,000 Hz)' },
          { value: '115200', label: '115,200 Hz' },
          { value: '1000', label: '1 kHz (1,000 Hz)' },
          { value: 'custom', label: 'Custom Frequency (Hz)...' },
        ],
      },
      { key: 'out2CustomHz', label: 'clk_out2 Custom Freq (Hz)', type: 'number', min: 1, max: 100000000, step: 1, tab: 'config', showWhen: (p) => Number(p.numClocks) >= 2 && p.out2Preset === 'custom' },
      {
        key: 'out3Preset',
        label: 'clk_out3 Frequency Preset',
        type: 'select',
        tab: 'config',
        showWhen: (p) => Number(p.numClocks) >= 3,
        options: [
          { value: '25000000', label: '25 MHz (25,000,000 Hz)' },
          { value: '1000000', label: '1 MHz (1,000,000 Hz)' },
          { value: '115200', label: '115,200 Hz' },
          { value: '1000', label: '1 kHz (1,000 Hz)' },
          { value: '1', label: '1 Hz — 1 Second Tick' },
          { value: 'custom', label: 'Custom Frequency (Hz)...' },
        ],
      },
      { key: 'out3CustomHz', label: 'clk_out3 Custom Freq (Hz)', type: 'number', min: 1, max: 100000000, step: 1, tab: 'config', showWhen: (p) => Number(p.numClocks) >= 3 && p.out3Preset === 'custom' },
      {
        key: 'resetType',
        label: 'Reset Polarity',
        type: 'select',
        tab: 'ports',
        options: [
          { value: 'active_high', label: 'Active High (reset)' },
          { value: 'active_low', label: 'Active Low (resetn)' },
        ],
      },
      { key: 'useLocked', label: 'Enable locked status output port', type: 'checkbox', tab: 'ports' },
      { key: 'lockCycles', label: 'Startup Lock Delay (input cycles)', type: 'number', min: 2, max: 1024, step: 1, tab: 'ports', showWhen: (p) => Boolean(p.useLocked) },
    ],
    build(mod, rawParams) {
      const p = { ...this.defaults, ...rawParams };
      const inHz = Math.max(1000, Math.round(clampFloat(p.inFreqMhz, 1, 400, 100) * 1_000_000));
      const numClocks = clampInt(p.numClocks, 1, 3, 1);
      const activeLow = p.resetType === 'active_low';
      const rstName = activeLow ? 'resetn' : 'reset';
      const rstCond = activeLow ? `!${rstName}` : rstName;
      const useLocked = Boolean(p.useLocked);
      const lockCycles = clampInt(p.lockCycles, 2, 1024, 16);

      const getHz = (presetKey, customKey, fallback) => {
        const preset = p[presetKey];
        const raw = preset === 'custom' ? p[customKey] : preset;
        return clampInt(raw, 1, inHz, fallback);
      };
      const outFreqs = [
        getHz('out1Preset', 'out1CustomHz', 25_000_000),
        getHz('out2Preset', 'out2CustomHz', 1_000_000),
        getHz('out3Preset', 'out3CustomHz', 1_000),
      ].slice(0, numClocks);

      const ports = [
        { name: 'clk_in1', dir: 'input', width: 1, kind: 'wire', isClock: true },
        { name: rstName, dir: 'input', width: 1, kind: 'wire', isReset: true, isActiveLow: activeLow },
      ];
      for (let i = 0; i < numClocks; i++) {
        ports.push({ name: `clk_out${i + 1}`, dir: 'output', width: 1, kind: 'wire', isClock: true });
      }
      if (useLocked) {
        ports.push({ name: 'locked', dir: 'output', width: 1, kind: 'reg' });
      }

      const bodyLines = [];
      const actualSpecs = [];
      outFreqs.forEach((reqHz, idx) => {
        const ch = idx + 1;
        const fullDiv = Math.max(1, Math.round(inHz / reqHz));
        const halfDiv = Math.max(1, Math.floor(fullDiv / 2));
        if (fullDiv <= 1) {
          actualSpecs.push(`clk_out${ch}=${(inHz / 1e6).toFixed(3)} MHz`);
          bodyLines.push(`    // Output clock ${ch}: passthrough (${inHz} Hz)`);
          bodyLines.push(`    assign clk_out${ch} = clk_in1;`);
          bodyLines.push('');
        } else {
          const actualHz = inHz / (halfDiv * 2);
          actualSpecs.push(`clk_out${ch}=${actualHz >= 1e6 ? `${(actualHz / 1e6).toFixed(3)} MHz` : `${Math.round(actualHz)} Hz`}`);
          const cntWidth = Math.max(1, clog2(halfDiv));
          const maxTerm = halfDiv - 1;
          bodyLines.push(`    // Output clock ${ch}: requested ${reqHz} Hz, actual ~${actualHz.toFixed(2)} Hz (half-period=${halfDiv})`);
          if (cntWidth === 1) {
            bodyLines.push(`    reg clk_div_cnt_${ch} = 1'b0;`);
          } else {
            bodyLines.push(`    reg [${cntWidth - 1}:0] clk_div_cnt_${ch} = ${cntWidth}'d0;`);
          }
          bodyLines.push(`    reg clk_out_reg_${ch} = 1'b0;`);
          bodyLines.push(`    assign clk_out${ch} = clk_out_reg_${ch};`);
          bodyLines.push('');
          bodyLines.push(`    always @(posedge clk_in1) begin`);
          bodyLines.push(`        if (${rstCond}) begin`);
          bodyLines.push(`            clk_div_cnt_${ch} <= ${cntWidth}'d0;`);
          bodyLines.push(`            clk_out_reg_${ch} <= 1'b0;`);
          bodyLines.push(`        end else if (clk_div_cnt_${ch} == ${cntWidth}'d${maxTerm}) begin`);
          bodyLines.push(`            clk_div_cnt_${ch} <= ${cntWidth}'d0;`);
          bodyLines.push(`            clk_out_reg_${ch} <= ~clk_out_reg_${ch};`);
          bodyLines.push(`        end else begin`);
          bodyLines.push(`            clk_div_cnt_${ch} <= clk_div_cnt_${ch} + ${cntWidth}'d1;`);
          bodyLines.push(`        end`);
          bodyLines.push(`    end`);
          bodyLines.push('');
        }
      });

      if (useLocked) {
        const lockW = Math.max(2, clog2(lockCycles + 1));
        bodyLines.push(`    // Startup lock monitor (${lockCycles} input cycles)`);
        bodyLines.push(`    reg [${lockW - 1}:0] lock_cnt = ${lockW}'d0;`);
        bodyLines.push(`    always @(posedge clk_in1) begin`);
        bodyLines.push(`        if (${rstCond}) begin`);
        bodyLines.push(`            lock_cnt <= ${lockW}'d0;`);
        bodyLines.push(`            locked   <= 1'b0;`);
        bodyLines.push(`        end else if (lock_cnt < ${lockW}'d${lockCycles}) begin`);
        bodyLines.push(`            lock_cnt <= lock_cnt + ${lockW}'d1;`);
        bodyLines.push(`            locked   <= 1'b0;`);
        bodyLines.push(`        end else begin`);
        bodyLines.push(`            locked   <= 1'b1;`);
        bodyLines.push(`        end`);
        bodyLines.push(`    end`);
      }

      const verilogContent = [
        `// ============================================================================`,
        `// AMD Vivado 2025.2 IP Core — Clocking Wizard (${mod})`,
        `// VLNV   : ${this.vlnv} (Web Emulated Synthesizable Divider)`,
        `// Target : ${TARGET_PART} (${TARGET_BOARD})`,
        `// Clocks : Input ${(inHz / 1e6).toFixed(3)} MHz -> ${actualSpecs.join(', ')}`,
        `// ============================================================================`,
        `\`timescale 1ns / 1ps`,
        ``,
        `module ${mod} (`,
        ...ports.map((pt, i) => formatPortDecl(pt, i === ports.length - 1)),
        `);`,
        ...bodyLines,
        `endmodule`,
        ``,
      ].join('\n');

      const estFfs = numClocks * 20 + (useLocked ? 12 : 0);
      return {
        ports,
        verilogContent,
        summary: {
          headline: `${numClocks} output clock(s): ${actualSpecs.join(', ')}`,
          luts: numClocks * 24 + 8,
          ffs: estFfs,
          brams: 0,
          dsps: 0,
        },
      };
    },
  },

  // 2. Block Memory Generator
  {
    id: 'blk_mem_gen',
    name: 'Block Memory Generator',
    defaultComponentName: 'blk_mem_gen_0',
    category: 'Memories & Storage Elements',
    subCategory: 'RAMs & ROMs',
    taxonomy: 'Memories & Storage Elements / RAMs & ROMs',
    vlnv: 'xilinx.com:ip:blk_mem_gen:8.4',
    version: '8.4',
    license: 'Included',
    shortDesc: 'Synchronous Single-Port RAM, Simple Dual-Port RAM, or Single-Port ROM inferrable to Artix-7 BRAM.',
    description:
      'Creates a synchronous memory array with configurable mode (Single-Port RAM, Simple Dual-Port RAM, Single-Port ROM), data width (4/8/16/32 bits), depth (16 to 1024 words), optional port enable, and optional output pipeline register.',
    defaults: {
      mode: 'sp_ram',
      dataWidth: 16,
      depth: 256,
      useEnable: true,
      outputReg: false,
      romPattern: 'ramp',
    },
    configFields: [
      {
        key: 'mode',
        label: 'Memory Type',
        type: 'select',
        tab: 'config',
        options: [
          { value: 'sp_ram', label: 'Single Port RAM' },
          { value: 'sdp_ram', label: 'Simple Dual Port RAM' },
          { value: 'sp_rom', label: 'Single Port ROM' },
        ],
      },
      {
        key: 'dataWidth',
        label: 'Data Width (bits)',
        type: 'select',
        tab: 'config',
        options: [
          { value: 4, label: '4-bit' },
          { value: 8, label: '8-bit (Byte)' },
          { value: 16, label: '16-bit (Half-Word)' },
          { value: 32, label: '32-bit (Word)' },
        ],
      },
      {
        key: 'depth',
        label: 'Memory Depth (words)',
        type: 'select',
        tab: 'config',
        options: [
          { value: 16, label: '16 words (4-bit addr)' },
          { value: 32, label: '32 words (5-bit addr)' },
          { value: 64, label: '64 words (6-bit addr)' },
          { value: 128, label: '128 words (7-bit addr)' },
          { value: 256, label: '256 words (8-bit addr)' },
          { value: 512, label: '512 words (9-bit addr)' },
          { value: 1024, label: '1024 words (10-bit addr)' },
        ],
      },
      {
        key: 'romPattern',
        label: 'ROM Initial Pattern',
        type: 'select',
        tab: 'config',
        showWhen: (p) => p.mode === 'sp_rom',
        options: [
          { value: 'ramp', label: 'Linear Index Ramp (addr)' },
          { value: 'sine', label: 'Quarter/Full Sine Lookup Table' },
          { value: 'zeros', label: 'Zero-Initialized' },
        ],
      },
      { key: 'useEnable', label: 'Add Port Enable pin (ena / enb)', type: 'checkbox', tab: 'ports' },
      { key: 'outputReg', label: 'Add Output Pipeline Register (1 extra latency cycle)', type: 'checkbox', tab: 'ports' },
    ],
    build(mod, rawParams) {
      const p = { ...this.defaults, ...rawParams };
      const mode = ['sp_ram', 'sdp_ram', 'sp_rom'].includes(p.mode) ? p.mode : 'sp_ram';
      const width = clampInt(p.dataWidth, 4, 32, 16);
      const depth = clampInt(p.depth, 16, 1024, 256);
      const addrW = clog2(depth);
      const useEnable = Boolean(p.useEnable);
      const outputReg = Boolean(p.outputReg);
      const romPattern = p.romPattern || 'ramp';

      const ports = [];
      let body = '';

      if (mode === 'sp_ram') {
        ports.push({ name: 'clka', dir: 'input', width: 1, kind: 'wire', isClock: true });
        if (useEnable) ports.push({ name: 'ena', dir: 'input', width: 1, kind: 'wire' });
        ports.push({ name: 'wea', dir: 'input', width: 1, kind: 'wire' });
        ports.push({ name: 'addra', dir: 'input', width: addrW, kind: 'wire' });
        ports.push({ name: 'dina', dir: 'input', width, kind: 'wire' });
        ports.push({ name: 'douta', dir: 'output', width, kind: 'reg' });

        const enGuard = useEnable ? 'if (ena) begin\n            ' : '';
        const enEnd = useEnable ? '\n        end' : '';
        if (outputReg) {
          body = [
            `    reg [${width - 1}:0] mem [0:${depth - 1}];`,
            `    reg [${width - 1}:0] ram_data = ${width}'d0;`,
            ``,
            `    always @(posedge clka) begin`,
            `        ${enGuard}if (wea) begin`,
            `                mem[addra] <= dina;`,
            `            end`,
            `            ram_data <= mem[addra];${enEnd}`,
            `        douta <= ram_data;`,
            `    end`,
          ].join('\n');
        } else {
          body = [
            `    reg [${width - 1}:0] mem [0:${depth - 1}];`,
            ``,
            `    always @(posedge clka) begin`,
            `        ${enGuard}if (wea) begin`,
            `                mem[addra] <= dina;`,
            `            end`,
            `            douta <= mem[addra];${enEnd}`,
            `    end`,
          ].join('\n');
        }
      } else if (mode === 'sdp_ram') {
        ports.push({ name: 'clka', dir: 'input', width: 1, kind: 'wire', isClock: true });
        if (useEnable) ports.push({ name: 'ena', dir: 'input', width: 1, kind: 'wire' });
        ports.push({ name: 'wea', dir: 'input', width: 1, kind: 'wire' });
        ports.push({ name: 'addra', dir: 'input', width: addrW, kind: 'wire' });
        ports.push({ name: 'dina', dir: 'input', width, kind: 'wire' });
        ports.push({ name: 'clkb', dir: 'input', width: 1, kind: 'wire', isClock: true });
        if (useEnable) ports.push({ name: 'enb', dir: 'input', width: 1, kind: 'wire' });
        ports.push({ name: 'addrb', dir: 'input', width: addrW, kind: 'wire' });
        ports.push({ name: 'doutb', dir: 'output', width, kind: 'reg' });

        const wrCond = useEnable ? 'ena && wea' : 'wea';
        const rdLine = useEnable ? 'if (enb) begin\n            ' : '';
        const rdEnd = useEnable ? '\n        end' : '';
        if (outputReg) {
          body = [
            `    reg [${width - 1}:0] mem [0:${depth - 1}];`,
            `    reg [${width - 1}:0] ram_data_b = ${width}'d0;`,
            ``,
            `    always @(posedge clka) begin`,
            `        if (${wrCond}) begin`,
            `            mem[addra] <= dina;`,
            `        end`,
            `    end`,
            ``,
            `    always @(posedge clkb) begin`,
            `        ${rdLine}ram_data_b <= mem[addrb];${rdEnd}`,
            `        doutb <= ram_data_b;`,
            `    end`,
          ].join('\n');
        } else {
          body = [
            `    reg [${width - 1}:0] mem [0:${depth - 1}];`,
            ``,
            `    always @(posedge clka) begin`,
            `        if (${wrCond}) begin`,
            `            mem[addra] <= dina;`,
            `        end`,
            `    end`,
            ``,
            `    always @(posedge clkb) begin`,
            `        ${rdLine}doutb <= mem[addrb];${rdEnd}`,
            `    end`,
          ].join('\n');
        }
      } else {
        // Single Port ROM
        ports.push({ name: 'clka', dir: 'input', width: 1, kind: 'wire', isClock: true });
        if (useEnable) ports.push({ name: 'ena', dir: 'input', width: 1, kind: 'wire' });
        ports.push({ name: 'addra', dir: 'input', width: addrW, kind: 'wire' });
        ports.push({ name: 'douta', dir: 'output', width, kind: 'reg' });

        const maxVal = (1 << Math.min(width, 30)) - 1;
        const initEntries = [];
        const initCount = Math.min(depth, 1024);
        if (romPattern === 'zeros') {
          initEntries.push(`        for (idx = 0; idx < ${depth}; idx = idx + 1) begin`);
          initEntries.push(`            rom[idx] = ${width}'d0;`);
          initEntries.push(`        end`);
        } else if (romPattern === 'ramp') {
          initEntries.push(`        for (idx = 0; idx < ${depth}; idx = idx + 1) begin`);
          initEntries.push(`            rom[idx] = idx[${width - 1}:0];`);
          initEntries.push(`        end`);
        } else {
          // Sine wave lookup table
          const half = Math.floor(maxVal / 2);
          for (let i = 0; i < initCount; i++) {
            const sample = Math.max(0, Math.min(maxVal, Math.round(half + half * Math.sin((2 * Math.PI * i) / initCount))));
            initEntries.push(`        rom[${i}] = ${width}'d${sample};`);
          }
        }

        const rdLine = useEnable ? 'if (ena) begin\n            ' : '';
        const rdEnd = useEnable ? '\n        end' : '';
        body = [
          `    reg [${width - 1}:0] rom [0:${depth - 1}];`,
          romPattern !== 'sine' ? `    integer idx;` : '',
          `    initial begin`,
          ...initEntries,
          `    end`,
          ``,
          outputReg ? `    reg [${width - 1}:0] rom_stage = ${width}'d0;` : '',
          `    always @(posedge clka) begin`,
          outputReg
            ? `        ${rdLine}rom_stage <= rom[addra];${rdEnd}\n        douta <= rom_stage;`
            : `        ${rdLine}douta <= rom[addra];${rdEnd}`,
          `    end`,
        ].filter(Boolean).join('\n');
      }

      const modeLabel = mode === 'sp_ram' ? 'Single Port RAM' : mode === 'sdp_ram' ? 'Simple Dual Port RAM' : 'Single Port ROM';
      const verilogContent = [
        `// ============================================================================`,
        `// AMD Vivado 2025.2 IP Core — Block Memory Generator (${mod})`,
        `// VLNV   : ${this.vlnv} (Web Emulated Synthesizable BRAM)`,
        `// Target : ${TARGET_PART} (${TARGET_BOARD})`,
        `// Config : ${modeLabel}, ${depth} x ${width}-bit (${depth * width} bits)`,
        `// ============================================================================`,
        `\`timescale 1ns / 1ps`,
        ``,
        `module ${mod} (`,
        ...ports.map((pt, i) => formatPortDecl(pt, i === ports.length - 1)),
        `);`,
        body,
        `endmodule`,
        ``,
      ].join('\n');

      const totalBits = depth * width;
      const brams = Math.max(1, Math.ceil(totalBits / 18432));
      return {
        ports,
        verilogContent,
        summary: {
          headline: `${modeLabel} — ${depth} x ${width}-bit (${(totalBits / 1024).toFixed(1)} Kb)`,
          luts: 4,
          ffs: outputReg ? width * 2 : width,
          brams,
          dsps: 0,
        },
      };
    },
  },

  // 3. FIFO Generator
  {
    id: 'fifo_generator',
    name: 'FIFO Generator',
    defaultComponentName: 'fifo_generator_0',
    category: 'Memories & Storage Elements',
    subCategory: 'FIFOs',
    taxonomy: 'Memories & Storage Elements / FIFOs',
    vlnv: 'xilinx.com:ip:fifo_generator:13.2',
    version: '13.2',
    license: 'Included',
    shortDesc: 'Synchronous circular-buffer FIFO with full, empty, optional almost_full, and data_count flags.',
    description:
      'Implements a single-clock synchronous circular-buffer FIFO supporting simultaneous read and write operations, configurable data width (8/16/32), depth (16/32/64/128), selectable reset polarity, almost_full flag, and live occupancy counter.',
    defaults: {
      dataWidth: 8,
      depth: 32,
      useAlmostFull: true,
      useDataCount: true,
      resetType: 'active_high',
    },
    configFields: [
      {
        key: 'dataWidth',
        label: 'Data Width (bits)',
        type: 'select',
        tab: 'config',
        options: [
          { value: 8, label: '8-bit' },
          { value: 16, label: '16-bit' },
          { value: 32, label: '32-bit' },
        ],
      },
      {
        key: 'depth',
        label: 'FIFO Depth (words)',
        type: 'select',
        tab: 'config',
        options: [
          { value: 16, label: '16 words' },
          { value: 32, label: '32 words' },
          { value: 64, label: '64 words' },
          { value: 128, label: '128 words' },
        ],
      },
      {
        key: 'resetType',
        label: 'Reset Polarity',
        type: 'select',
        tab: 'ports',
        options: [
          { value: 'active_high', label: 'Active High (srst)' },
          { value: 'active_low', label: 'Active Low (srst_n)' },
        ],
      },
      { key: 'useAlmostFull', label: 'Include almost_full status flag', type: 'checkbox', tab: 'ports' },
      { key: 'useDataCount', label: 'Include data_count occupancy output', type: 'checkbox', tab: 'ports' },
    ],
    build(mod, rawParams) {
      const p = { ...this.defaults, ...rawParams };
      const width = clampInt(p.dataWidth, 8, 32, 8);
      const depth = [16, 32, 64, 128].includes(Number(p.depth)) ? Number(p.depth) : 32;
      const ptrW = clog2(depth);
      const cntW = ptrW + 1;
      const activeLow = p.resetType === 'active_low';
      const rstName = activeLow ? 'srst_n' : 'srst';
      const rstCond = activeLow ? `!${rstName}` : rstName;
      const useAlmostFull = Boolean(p.useAlmostFull);
      const useDataCount = Boolean(p.useDataCount);

      const ports = [
        { name: 'clk', dir: 'input', width: 1, kind: 'wire', isClock: true },
        { name: rstName, dir: 'input', width: 1, kind: 'wire', isReset: true, isActiveLow: activeLow },
        { name: 'din', dir: 'input', width, kind: 'wire' },
        { name: 'wr_en', dir: 'input', width: 1, kind: 'wire' },
        { name: 'rd_en', dir: 'input', width: 1, kind: 'wire' },
        { name: 'dout', dir: 'output', width, kind: 'reg' },
        { name: 'full', dir: 'output', width: 1, kind: 'wire' },
        { name: 'empty', dir: 'output', width: 1, kind: 'wire' },
      ];
      if (useAlmostFull) ports.push({ name: 'almost_full', dir: 'output', width: 1, kind: 'wire' });
      if (useDataCount) ports.push({ name: 'data_count', dir: 'output', width: cntW, kind: 'wire' });

      const verilogContent = [
        `// ============================================================================`,
        `// AMD Vivado 2025.2 IP Core — FIFO Generator (${mod})`,
        `// VLNV   : ${this.vlnv} (Web Emulated Synchronous FIFO)`,
        `// Target : ${TARGET_PART} (${TARGET_BOARD})`,
        `// Config : ${depth} x ${width}-bit Circular Buffer`,
        `// ============================================================================`,
        `\`timescale 1ns / 1ps`,
        ``,
        `module ${mod} (`,
        ...ports.map((pt, i) => formatPortDecl(pt, i === ports.length - 1)),
        `);`,
        `    reg [${width - 1}:0] mem [0:${depth - 1}];`,
        `    reg [${ptrW - 1}:0] wr_ptr = ${ptrW}'d0;`,
        `    reg [${ptrW - 1}:0] rd_ptr = ${ptrW}'d0;`,
        `    reg [${cntW - 1}:0] count  = ${cntW}'d0;`,
        ``,
        `    assign full  = (count == ${cntW}'d${depth});`,
        `    assign empty = (count == ${cntW}'d0);`,
        useAlmostFull ? `    assign almost_full = (count >= ${cntW}'d${depth - 1});` : '',
        useDataCount ? `    assign data_count  = count;` : '',
        ``,
        `    wire do_write = wr_en && !full;`,
        `    wire do_read  = rd_en && !empty;`,
        ``,
        `    always @(posedge clk) begin`,
        `        if (${rstCond}) begin`,
        `            wr_ptr <= ${ptrW}'d0;`,
        `            rd_ptr <= ${ptrW}'d0;`,
        `            count  <= ${cntW}'d0;`,
        `            dout   <= ${width}'d0;`,
        `        end else begin`,
        `            if (do_write) begin`,
        `                mem[wr_ptr] <= din;`,
        `                wr_ptr      <= wr_ptr + ${ptrW}'d1;`,
        `            end`,
        `            if (do_read) begin`,
        `                dout   <= mem[rd_ptr];`,
        `                rd_ptr <= rd_ptr + ${ptrW}'d1;`,
        `            end`,
        `            case ({do_write, do_read})`,
        `                2'b10: count <= count + ${cntW}'d1;`,
        `                2'b01: count <= count - ${cntW}'d1;`,
        `                default: count <= count;`,
        `            endcase`,
        `        end`,
        `    end`,
        `endmodule`,
        ``,
      ].filter((line) => line !== '').join('\n');

      return {
        ports,
        verilogContent,
        summary: {
          headline: `Synchronous FIFO — ${depth} x ${width}-bit`,
          luts: Math.round(width * 2.5 + 32),
          ffs: width + ptrW * 2 + cntW,
          brams: depth * width >= 2048 ? 1 : 0,
          dsps: 0,
        },
      };
    },
  },

  // 4. AXI UART Lite / UART 8N1
  {
    id: 'axi_uartlite',
    name: 'AXI UART Lite / UART 8N1',
    defaultComponentName: 'axi_uartlite_0',
    category: 'Communication & Networking',
    subCategory: 'Serial Interfaces',
    taxonomy: 'Communication & Networking / Serial Interfaces',
    vlnv: 'xilinx.com:ip:axi_uartlite:2.0',
    version: '2.0',
    license: 'Included',
    shortDesc: 'Full-duplex UART serial transceiver (Basys 3 USB-UART B18/A18) with configurable baud & parity.',
    description:
      'Generates a clean synthesizable UART transceiver for the Basys 3 USB-RS232 bridge (rx=B18, tx=A18). Supports 9600/19200/57600/115200 baud at 100 MHz system clock, optional Even/Odd parity bit, and independent TX/RX channel enables.',
    defaults: {
      sysClkMhz: 100,
      baudRate: 115200,
      parity: 'none',
      enableTx: true,
      enableRx: true,
      resetType: 'active_high',
    },
    configFields: [
      { key: 'sysClkMhz', label: 'System Clock (MHz)', type: 'number', min: 1, max: 200, step: 1, tab: 'config' },
      {
        key: 'baudRate',
        label: 'Baud Rate (bps)',
        type: 'select',
        tab: 'config',
        options: [
          { value: 9600, label: '9,600 bps' },
          { value: 19200, label: '19,200 bps' },
          { value: 57600, label: '57,600 bps' },
          { value: 115200, label: '115,200 bps (Default)' },
        ],
      },
      {
        key: 'parity',
        label: 'Parity Mode',
        type: 'select',
        tab: 'config',
        options: [
          { value: 'none', label: 'None (8N1)' },
          { value: 'even', label: 'Even Parity (8E1)' },
          { value: 'odd', label: 'Odd Parity (8O1)' },
        ],
      },
      { key: 'enableTx', label: 'Enable Transmitter (tx / tx_data / tx_start)', type: 'checkbox', tab: 'ports' },
      { key: 'enableRx', label: 'Enable Receiver (rx / rx_data / rx_valid)', type: 'checkbox', tab: 'ports' },
      {
        key: 'resetType',
        label: 'Reset Polarity',
        type: 'select',
        tab: 'ports',
        options: [
          { value: 'active_high', label: 'Active High (rst)' },
          { value: 'active_low', label: 'Active Low (rst_n)' },
        ],
      },
    ],
    build(mod, rawParams) {
      const p = { ...this.defaults, ...rawParams };
      const clkHz = Math.round(clampFloat(p.sysClkMhz, 1, 200, 100) * 1_000_000);
      const baud = [9600, 19200, 57600, 115200].includes(Number(p.baudRate)) ? Number(p.baudRate) : 115200;
      const parity = ['none', 'even', 'odd'].includes(p.parity) ? p.parity : 'none';
      const hasParity = parity !== 'none';
      const enableTx = p.enableTx !== false || !p.enableRx;
      const enableRx = p.enableRx !== false;
      const activeLow = p.resetType === 'active_low';
      const rstName = activeLow ? 'rst_n' : 'rst';
      const rstCond = activeLow ? `!${rstName}` : rstName;
      const clocksPerBit = Math.max(4, Math.round(clkHz / baud));
      const halfBit = Math.floor(clocksPerBit / 2);
      const bitCntW = Math.max(4, clog2(clocksPerBit + 1));

      const ports = [
        { name: 'clk', dir: 'input', width: 1, kind: 'wire', isClock: true },
        { name: rstName, dir: 'input', width: 1, kind: 'wire', isReset: true, isActiveLow: activeLow },
      ];
      if (enableTx) {
        ports.push({ name: 'tx_data', dir: 'input', width: 8, kind: 'wire' });
        ports.push({ name: 'tx_start', dir: 'input', width: 1, kind: 'wire' });
        ports.push({ name: 'tx', dir: 'output', width: 1, kind: 'reg' });
        ports.push({ name: 'tx_busy', dir: 'output', width: 1, kind: 'reg' });
      }
      if (enableRx) {
        ports.push({ name: 'rx', dir: 'input', width: 1, kind: 'wire' });
        ports.push({ name: 'rx_data', dir: 'output', width: 8, kind: 'reg' });
        ports.push({ name: 'rx_valid', dir: 'output', width: 1, kind: 'reg' });
        if (hasParity) {
          ports.push({ name: 'rx_parity_err', dir: 'output', width: 1, kind: 'reg' });
        }
      }

      const sections = [];
      sections.push(`    localparam [${bitCntW - 1}:0] CLKS_PER_BIT = ${bitCntW}'d${clocksPerBit};`);
      sections.push(`    localparam [${bitCntW - 1}:0] HALF_BIT     = ${bitCntW}'d${halfBit};`);
      sections.push('');

      if (enableTx) {
        const txTotalBits = hasParity ? 11 : 10; // start + 8 data + [parity] + stop
        const parityExpr = parity === 'even' ? '^tx_data' : '~(^tx_data)';
        const frameLoad = hasParity
          ? `{1'b1, (${parityExpr}), tx_data, 1'b0}`
          : `{1'b1, tx_data, 1'b0}`;
        sections.push(`    // ---------------- UART Transmitter ----------------`);
        sections.push(`    reg [${bitCntW - 1}:0] tx_clk_cnt = ${bitCntW}'d0;`);
        sections.push(`    reg [3:0] tx_bit_idx = 4'd0;`);
        sections.push(`    reg [${txTotalBits - 1}:0] tx_shift = ${txTotalBits}'h${(1 << txTotalBits) - 1 > 0 ? ((1 << txTotalBits) - 1).toString(16) : '3ff'};`);
        sections.push('');
        sections.push(`    always @(posedge clk) begin`);
        sections.push(`        if (${rstCond}) begin`);
        sections.push(`            tx         <= 1'b1;`);
        sections.push(`            tx_busy    <= 1'b0;`);
        sections.push(`            tx_clk_cnt <= ${bitCntW}'d0;`);
        sections.push(`            tx_bit_idx <= 4'd0;`);
        sections.push(`            tx_shift   <= {${txTotalBits}{1'b1}};`);
        sections.push(`        end else if (!tx_busy) begin`);
        sections.push(`            tx <= 1'b1;`);
        sections.push(`            if (tx_start) begin`);
        sections.push(`                tx_shift   <= ${frameLoad};`);
        sections.push(`                tx_busy    <= 1'b1;`);
        sections.push(`                tx_clk_cnt <= ${bitCntW}'d0;`);
        sections.push(`                tx_bit_idx <= 4'd0;`);
        sections.push(`            end`);
        sections.push(`        end else begin`);
        sections.push(`            tx <= tx_shift[0];`);
        sections.push(`            if (tx_clk_cnt == CLKS_PER_BIT - ${bitCntW}'d1) begin`);
        sections.push(`                tx_clk_cnt <= ${bitCntW}'d0;`);
        sections.push(`                tx_shift   <= {1'b1, tx_shift[${txTotalBits - 1}:1]};`);
        sections.push(`                if (tx_bit_idx == 4'd${txTotalBits - 1}) begin`);
        sections.push(`                    tx_busy    <= 1'b0;`);
        sections.push(`                    tx_bit_idx <= 4'd0;`);
        sections.push(`                end else begin`);
        sections.push(`                    tx_bit_idx <= tx_bit_idx + 4'd1;`);
        sections.push(`                end`);
        sections.push(`            end else begin`);
        sections.push(`                tx_clk_cnt <= tx_clk_cnt + ${bitCntW}'d1;`);
        sections.push(`            end`);
        sections.push(`        end`);
        sections.push(`    end`);
        sections.push('');
      }

      if (enableRx) {
        const expectedParity = parity === 'even' ? '^rx_shift' : '~(^rx_shift)';
        sections.push(`    // ---------------- UART Receiver ----------------`);
        sections.push(`    localparam [2:0] RX_IDLE   = 3'd0;`);
        sections.push(`    localparam [2:0] RX_START  = 3'd1;`);
        sections.push(`    localparam [2:0] RX_DATA   = 3'd2;`);
        if (hasParity) sections.push(`    localparam [2:0] RX_PARITY = 3'd3;`);
        sections.push(`    localparam [2:0] RX_STOP   = 3'd4;`);
        sections.push('');
        sections.push(`    reg rx_sync_0 = 1'b1;`);
        sections.push(`    reg rx_sync_1 = 1'b1;`);
        sections.push(`    reg [2:0] rx_state = RX_IDLE;`);
        sections.push(`    reg [${bitCntW - 1}:0] rx_clk_cnt = ${bitCntW}'d0;`);
        sections.push(`    reg [2:0] rx_bit_idx = 3'd0;`);
        sections.push(`    reg [7:0] rx_shift = 8'd0;`);
        if (hasParity) sections.push(`    reg rx_par_bit = 1'b0;`);
        sections.push('');
        sections.push(`    always @(posedge clk) begin`);
        sections.push(`        if (${rstCond}) begin`);
        sections.push(`            rx_sync_0  <= 1'b1;`);
        sections.push(`            rx_sync_1  <= 1'b1;`);
        sections.push(`            rx_state   <= RX_IDLE;`);
        sections.push(`            rx_clk_cnt <= ${bitCntW}'d0;`);
        sections.push(`            rx_bit_idx <= 3'd0;`);
        sections.push(`            rx_shift   <= 8'd0;`);
        sections.push(`            rx_data    <= 8'd0;`);
        sections.push(`            rx_valid   <= 1'b0;`);
        if (hasParity) {
          sections.push(`            rx_par_bit    <= 1'b0;`);
          sections.push(`            rx_parity_err <= 1'b0;`);
        }
        sections.push(`        end else begin`);
        sections.push(`            rx_sync_0 <= rx;`);
        sections.push(`            rx_sync_1 <= rx_sync_0;`);
        sections.push(`            rx_valid  <= 1'b0;`);
        sections.push(`            case (rx_state)`);
        sections.push(`                RX_IDLE: begin`);
        sections.push(`                    rx_clk_cnt <= ${bitCntW}'d0;`);
        sections.push(`                    rx_bit_idx <= 3'd0;`);
        sections.push(`                    if (rx_sync_1 == 1'b0) begin`);
        sections.push(`                        rx_state <= RX_START;`);
        sections.push(`                    end`);
        sections.push(`                end`);
        sections.push(`                RX_START: begin`);
        sections.push(`                    if (rx_clk_cnt == HALF_BIT) begin`);
        sections.push(`                        rx_clk_cnt <= ${bitCntW}'d0;`);
        sections.push(`                        if (rx_sync_1 == 1'b0) begin`);
        sections.push(`                            rx_state <= RX_DATA;`);
        sections.push(`                        end else begin`);
        sections.push(`                            rx_state <= RX_IDLE;`);
        sections.push(`                        end`);
        sections.push(`                    end else begin`);
        sections.push(`                        rx_clk_cnt <= rx_clk_cnt + ${bitCntW}'d1;`);
        sections.push(`                    end`);
        sections.push(`                end`);
        sections.push(`                RX_DATA: begin`);
        sections.push(`                    if (rx_clk_cnt == CLKS_PER_BIT - ${bitCntW}'d1) begin`);
        sections.push(`                        rx_clk_cnt <= ${bitCntW}'d0;`);
        sections.push(`                        rx_shift[rx_bit_idx] <= rx_sync_1;`);
        sections.push(`                        if (rx_bit_idx == 3'd7) begin`);
        sections.push(`                            rx_bit_idx <= 3'd0;`);
        sections.push(`                            rx_state   <= ${hasParity ? 'RX_PARITY' : 'RX_STOP'};`);
        sections.push(`                        end else begin`);
        sections.push(`                            rx_bit_idx <= rx_bit_idx + 3'd1;`);
        sections.push(`                        end`);
        sections.push(`                    end else begin`);
        sections.push(`                        rx_clk_cnt <= rx_clk_cnt + ${bitCntW}'d1;`);
        sections.push(`                    end`);
        sections.push(`                end`);
        if (hasParity) {
          sections.push(`                RX_PARITY: begin`);
          sections.push(`                    if (rx_clk_cnt == CLKS_PER_BIT - ${bitCntW}'d1) begin`);
          sections.push(`                        rx_clk_cnt <= ${bitCntW}'d0;`);
          sections.push(`                        rx_par_bit <= rx_sync_1;`);
          sections.push(`                        rx_state   <= RX_STOP;`);
          sections.push(`                    end else begin`);
          sections.push(`                        rx_clk_cnt <= rx_clk_cnt + ${bitCntW}'d1;`);
          sections.push(`                    end`);
          sections.push(`                end`);
        }
        sections.push(`                RX_STOP: begin`);
        sections.push(`                    if (rx_clk_cnt == CLKS_PER_BIT - ${bitCntW}'d1) begin`);
        sections.push(`                        rx_clk_cnt <= ${bitCntW}'d0;`);
        sections.push(`                        rx_data    <= rx_shift;`);
        sections.push(`                        rx_valid   <= 1'b1;`);
        if (hasParity) {
          sections.push(`                        rx_parity_err <= (rx_par_bit != (${expectedParity}));`);
        }
        sections.push(`                        rx_state   <= RX_IDLE;`);
        sections.push(`                    end else begin`);
        sections.push(`                        rx_clk_cnt <= rx_clk_cnt + ${bitCntW}'d1;`);
        sections.push(`                    end`);
        sections.push(`                end`);
        sections.push(`                default: rx_state <= RX_IDLE;`);
        sections.push(`            endcase`);
        sections.push(`        end`);
        sections.push(`    end`);
      }

      const modeTag = parity === 'none' ? '8N1' : parity === 'even' ? '8E1' : '8O1';
      const verilogContent = [
        `// ============================================================================`,
        `// AMD Vivado 2025.2 IP Core — AXI UART Lite / UART ${modeTag} (${mod})`,
        `// VLNV   : ${this.vlnv} (Web Emulated Synthesizable UART)`,
        `// Target : ${TARGET_PART} (${TARGET_BOARD})`,
        `// Config : ${baud} bps @ ${(clkHz / 1e6).toFixed(2)} MHz (${clocksPerBit} clks/bit, ${modeTag})`,
        `// ============================================================================`,
        `\`timescale 1ns / 1ps`,
        ``,
        `module ${mod} (`,
        ...ports.map((pt, i) => formatPortDecl(pt, i === ports.length - 1)),
        `);`,
        ...sections,
        `endmodule`,
        ``,
      ].join('\n');

      return {
        ports,
        verilogContent,
        summary: {
          headline: `UART ${modeTag} @ ${baud} bps (${clocksPerBit} clks/bit)`,
          luts: (enableTx ? 42 : 0) + (enableRx ? 58 : 0),
          ffs: (enableTx ? 28 : 0) + (enableRx ? 36 : 0),
          brams: 0,
          dsps: 0,
        },
      };
    },
  },

  // 5. Binary Counter
  {
    id: 'c_counter_binary',
    name: 'Binary Counter',
    defaultComponentName: 'c_counter_binary_0',
    category: 'BaseIP',
    subCategory: 'Math Functions',
    taxonomy: 'BaseIP / Math Functions',
    vlnv: 'xilinx.com:ip:c_counter_binary:12.0',
    version: '12.0',
    license: 'Included',
    shortDesc: 'Configurable Up / Down / Up-Down binary counter with load, clock enable, reset, and threshold.',
    description:
      'Implements an Artix-7 fabric binary counter from 4 to 32 bits wide with selectable count direction, parallel load, clock enable (ce), synchronous or asynchronous reset, and terminal count threshold detector (thresh0).',
    defaults: {
      width: 16,
      direction: 'up',
      loadable: false,
      useCe: true,
      resetSync: 'sync',
      resetPolarity: 'active_high',
      useThreshold: true,
      thresholdValue: 255,
    },
    configFields: [
      { key: 'width', label: 'Output Width (4..32 bits)', type: 'number', min: 4, max: 32, step: 1, tab: 'config' },
      {
        key: 'direction',
        label: 'Count Direction',
        type: 'select',
        tab: 'config',
        options: [
          { value: 'up', label: 'Up Counter' },
          { value: 'down', label: 'Down Counter' },
          { value: 'updown', label: 'Up / Down Counter (up input)' },
        ],
      },
      { key: 'useThreshold', label: 'Enable Terminal Count Threshold (thresh0)', type: 'checkbox', tab: 'config' },
      { key: 'thresholdValue', label: 'Threshold Value (unsigned)', type: 'number', min: 0, max: 2147483647, step: 1, tab: 'config', showWhen: (p) => Boolean(p.useThreshold) },
      { key: 'loadable', label: 'Parallel Load (load + l[W-1:0])', type: 'checkbox', tab: 'ports' },
      { key: 'useCe', label: 'Clock Enable (ce)', type: 'checkbox', tab: 'ports' },
      {
        key: 'resetSync',
        label: 'Reset Style',
        type: 'select',
        tab: 'ports',
        options: [
          { value: 'sync', label: 'Synchronous Reset' },
          { value: 'async', label: 'Asynchronous Reset' },
        ],
      },
      {
        key: 'resetPolarity',
        label: 'Reset Polarity',
        type: 'select',
        tab: 'ports',
        options: [
          { value: 'active_high', label: 'Active High (sclr / aclr)' },
          { value: 'active_low', label: 'Active Low (sclr_n / aclr_n)' },
        ],
      },
    ],
    build(mod, rawParams) {
      const p = { ...this.defaults, ...rawParams };
      const width = clampInt(p.width, 4, 32, 16);
      const direction = ['up', 'down', 'updown'].includes(p.direction) ? p.direction : 'up';
      const loadable = Boolean(p.loadable);
      const useCe = Boolean(p.useCe);
      const isAsync = p.resetSync === 'async';
      const activeLow = p.resetPolarity === 'active_low';
      const rstName = isAsync ? (activeLow ? 'aclr_n' : 'aclr') : (activeLow ? 'sclr_n' : 'sclr');
      const rstCond = activeLow ? `!${rstName}` : rstName;
      const useThreshold = Boolean(p.useThreshold);
      const maxVal = width >= 31 ? 0x7fffffff : (1 << width) - 1;
      const threshVal = clampInt(p.thresholdValue, 0, maxVal, Math.min(255, maxVal));

      const ports = [
        { name: 'clk', dir: 'input', width: 1, kind: 'wire', isClock: true },
        { name: rstName, dir: 'input', width: 1, kind: 'wire', isReset: true, isActiveLow: activeLow },
      ];
      if (useCe) ports.push({ name: 'ce', dir: 'input', width: 1, kind: 'wire' });
      if (direction === 'updown') ports.push({ name: 'up', dir: 'input', width: 1, kind: 'wire' });
      if (loadable) {
        ports.push({ name: 'load', dir: 'input', width: 1, kind: 'wire' });
        ports.push({ name: 'l', dir: 'input', width, kind: 'wire' });
      }
      ports.push({ name: 'q', dir: 'output', width, kind: 'reg' });
      if (useThreshold) ports.push({ name: 'thresh0', dir: 'output', width: 1, kind: 'wire' });

      const sens = isAsync
        ? (activeLow ? `posedge clk or negedge ${rstName}` : `posedge clk or posedge ${rstName}`)
        : 'posedge clk';

      const stepExpr =
        direction === 'up'
          ? `q <= q + ${width}'d1;`
          : direction === 'down'
          ? `q <= q - ${width}'d1;`
          : `q <= up ? (q + ${width}'d1) : (q - ${width}'d1);`;

      const updateLines = loadable
        ? [
            `if (load) begin`,
            `                q <= l;`,
            `            end else begin`,
            `                ${stepExpr}`,
            `            end`,
          ]
        : [stepExpr];

      const bodyLines = [];
      if (useThreshold) {
        bodyLines.push(`    assign thresh0 = (q == ${width}'d${threshVal});`);
        bodyLines.push('');
      }
      bodyLines.push(`    always @(${sens}) begin`);
      bodyLines.push(`        if (${rstCond}) begin`);
      bodyLines.push(`            q <= ${width}'d0;`);
      if (useCe) {
        bodyLines.push(`        end else if (ce) begin`);
        bodyLines.push(`            ${updateLines.join('\n            ')}`);
      } else {
        bodyLines.push(`        end else begin`);
        bodyLines.push(`            ${updateLines.join('\n            ')}`);
      }
      bodyLines.push(`        end`);
      bodyLines.push(`    end`);

      const verilogContent = [
        `// ============================================================================`,
        `// AMD Vivado 2025.2 IP Core — Binary Counter (${mod})`,
        `// VLNV   : ${this.vlnv} (Web Emulated Synthesizable Counter)`,
        `// Target : ${TARGET_PART} (${TARGET_BOARD})`,
        `// Config : ${width}-bit ${direction.toUpperCase()} Counter (${isAsync ? 'Async' : 'Sync'} Reset)`,
        `// ============================================================================`,
        `\`timescale 1ns / 1ps`,
        ``,
        `module ${mod} (`,
        ...ports.map((pt, i) => formatPortDecl(pt, i === ports.length - 1)),
        `);`,
        ...bodyLines,
        `endmodule`,
        ``,
      ].join('\n');

      return {
        ports,
        verilogContent,
        summary: {
          headline: `${width}-bit ${direction.toUpperCase()} Binary Counter`,
          luts: width + (useThreshold ? Math.ceil(width / 4) : 0) + (loadable ? width : 0),
          ffs: width,
          brams: 0,
          dsps: 0,
        },
      };
    },
  },

  // 6. PWM Generator
  {
    id: 'pwm_gen',
    name: 'PWM Generator',
    defaultComponentName: 'pwm_gen_0',
    category: 'Basys 3 Peripherals',
    subCategory: 'Timing & Control',
    taxonomy: 'Basys 3 Peripherals / Timing & Control',
    vlnv: 'digilent.com:ip:pwm_gen:1.0',
    version: '1.0',
    license: 'Included',
    shortDesc: 'Multi-channel glitch-free Pulse Width Modulation controller for Basys 3 LEDs, servos, and Pmod.',
    description:
      'Generates 1 to 4 independent PWM channels sharing a configurable clock prescaler and resolution counter (8, 10, or 12 bits) with registered outputs for glitch-free hardware operation.',
    defaults: {
      resolution: 8,
      prescaler: 4,
      channels: 2,
      resetType: 'active_high',
    },
    configFields: [
      {
        key: 'resolution',
        label: 'PWM Resolution (bits)',
        type: 'select',
        tab: 'config',
        options: [
          { value: 8, label: '8-bit (256 steps)' },
          { value: 10, label: '10-bit (1024 steps)' },
          { value: 12, label: '12-bit (4096 steps)' },
        ],
      },
      { key: 'prescaler', label: 'Clock Prescaler Divider (1..65535)', type: 'number', min: 1, max: 65535, step: 1, tab: 'config' },
      {
        key: 'channels',
        label: 'Number of PWM Channels',
        type: 'select',
        tab: 'config',
        options: [
          { value: 1, label: '1 Channel' },
          { value: 2, label: '2 Channels' },
          { value: 3, label: '3 Channels' },
          { value: 4, label: '4 Channels' },
        ],
      },
      {
        key: 'resetType',
        label: 'Reset Polarity',
        type: 'select',
        tab: 'ports',
        options: [
          { value: 'active_high', label: 'Active High (rst)' },
          { value: 'active_low', label: 'Active Low (rst_n)' },
        ],
      },
    ],
    build(mod, rawParams) {
      const p = { ...this.defaults, ...rawParams };
      const res = [8, 10, 12].includes(Number(p.resolution)) ? Number(p.resolution) : 8;
      const prescaler = clampInt(p.prescaler, 1, 65535, 4);
      const channels = clampInt(p.channels, 1, 4, 2);
      const activeLow = p.resetType === 'active_low';
      const rstName = activeLow ? 'rst_n' : 'rst';
      const rstCond = activeLow ? `!${rstName}` : rstName;
      const preW = Math.max(1, clog2(prescaler));

      const ports = [
        { name: 'clk', dir: 'input', width: 1, kind: 'wire', isClock: true },
        { name: rstName, dir: 'input', width: 1, kind: 'wire', isReset: true, isActiveLow: activeLow },
        { name: 'en', dir: 'input', width: 1, kind: 'wire' },
      ];
      for (let i = 0; i < channels; i++) {
        ports.push({ name: `duty${i}`, dir: 'input', width: res, kind: 'wire' });
      }
      ports.push({ name: 'pwm_out', dir: 'output', width: channels, kind: 'reg' });

      const cmpLines = [];
      for (let i = 0; i < channels; i++) {
        const target = channels === 1 ? 'pwm_out' : `pwm_out[${i}]`;
        cmpLines.push(`            ${target} <= en && (pwm_cnt < duty${i});`);
      }

      const prescaleLogic =
        prescaler <= 1
          ? [
              `    wire tick = en;`,
            ]
          : [
              preW === 1
                ? `    reg pre_cnt = 1'b0;`
                : `    reg [${preW - 1}:0] pre_cnt = ${preW}'d0;`,
              `    wire tick = en && (pre_cnt == ${preW}'d${prescaler - 1});`,
              ``,
              `    always @(posedge clk) begin`,
              `        if (${rstCond}) begin`,
              `            pre_cnt <= ${preW}'d0;`,
              `        end else if (en) begin`,
              `            if (pre_cnt == ${preW}'d${prescaler - 1}) begin`,
              `                pre_cnt <= ${preW}'d0;`,
              `            end else begin`,
              `                pre_cnt <= pre_cnt + ${preW}'d1;`,
              `            end`,
              `        end`,
              `    end`,
            ];

      const pwmFreqHz = 100_000_000 / (prescaler * (1 << res));
      const verilogContent = [
        `// ============================================================================`,
        `// AMD Vivado 2025.2 IP Core — PWM Generator (${mod})`,
        `// VLNV   : ${this.vlnv} (Basys 3 Peripheral IP)`,
        `// Target : ${TARGET_PART} (${TARGET_BOARD})`,
        `// Config : ${channels} ch, ${res}-bit, prescaler=${prescaler} (~${pwmFreqHz >= 1000 ? `${(pwmFreqHz / 1000).toFixed(2)} kHz` : `${pwmFreqHz.toFixed(1)} Hz`} @ 100 MHz)`,
        `// ============================================================================`,
        `\`timescale 1ns / 1ps`,
        ``,
        `module ${mod} (`,
        ...ports.map((pt, i) => formatPortDecl(pt, i === ports.length - 1)),
        `);`,
        `    reg [${res - 1}:0] pwm_cnt = ${res}'d0;`,
        ...prescaleLogic,
        ``,
        `    always @(posedge clk) begin`,
        `        if (${rstCond}) begin`,
        `            pwm_cnt <= ${res}'d0;`,
        `            pwm_out <= ${channels}'d0;`,
        `        end else begin`,
        `            if (tick) begin`,
        `                pwm_cnt <= pwm_cnt + ${res}'d1;`,
        `            end`,
        ...cmpLines,
        `        end`,
        `    end`,
        `endmodule`,
        ``,
      ].join('\n');

      return {
        ports,
        verilogContent,
        summary: {
          headline: `${channels}-ch ${res}-bit PWM (~${pwmFreqHz >= 1000 ? `${(pwmFreqHz / 1000).toFixed(1)} kHz` : `${pwmFreqHz.toFixed(1)} Hz`})`,
          luts: res * (channels + 1) + preW,
          ffs: res + preW + channels,
          brams: 0,
          dsps: 0,
        },
      };
    },
  },

  // 7. Multiplier
  {
    id: 'mult_gen',
    name: 'Multiplier',
    defaultComponentName: 'mult_gen_0',
    category: 'Math Functions',
    subCategory: 'Multipliers',
    taxonomy: 'Math Functions / Multipliers',
    vlnv: 'xilinx.com:ip:mult_gen:12.0',
    version: '12.0',
    license: 'Included',
    shortDesc: 'DSP48E1-inferrable signed or unsigned hardware multiplier with 0 to 2 pipeline stages.',
    description:
      'Creates a configurable A x B multiplier targeting Artix-7 DSP48E1 slices with independent operand widths (4..32 bits), Signed or Unsigned arithmetic, and selectable pipeline latency (0 combinational, 1 or 2 registered stages).',
    defaults: {
      widthA: 16,
      widthB: 16,
      signed: false,
      pipelineStages: 1,
      useCe: false,
    },
    configFields: [
      { key: 'widthA', label: 'Operand A Width (4..32 bits)', type: 'number', min: 4, max: 32, step: 1, tab: 'config' },
      { key: 'widthB', label: 'Operand B Width (4..32 bits)', type: 'number', min: 4, max: 32, step: 1, tab: 'config' },
      {
        key: 'signed',
        label: 'Data Type',
        type: 'select',
        tab: 'config',
        options: [
          { value: 'false', label: 'Unsigned' },
          { value: 'true', label: 'Signed (2s Complement)' },
        ],
      },
      {
        key: 'pipelineStages',
        label: 'Pipeline Stages',
        type: 'select',
        tab: 'config',
        options: [
          { value: 0, label: '0 Stages (Combinational)' },
          { value: 1, label: '1 Stage (Registered Output)' },
          { value: 2, label: '2 Stages (Input + Output Registered)' },
        ],
      },
      { key: 'useCe', label: 'Clock Enable (ce)', type: 'checkbox', tab: 'ports', showWhen: (p) => Number(p.pipelineStages) > 0 },
    ],
    build(mod, rawParams) {
      const p = { ...this.defaults, ...rawParams };
      const wA = clampInt(p.widthA, 4, 32, 16);
      const wB = clampInt(p.widthB, 4, 32, 16);
      const wP = wA + wB;
      const isSigned = p.signed === true || p.signed === 'true';
      const stages = clampInt(p.pipelineStages, 0, 2, 1);
      const useCe = stages > 0 && Boolean(p.useCe);
      const signKw = isSigned ? 'signed ' : '';

      const ports = [];
      if (stages > 0) {
        ports.push({ name: 'clk', dir: 'input', width: 1, kind: 'wire', isClock: true });
        if (useCe) ports.push({ name: 'ce', dir: 'input', width: 1, kind: 'wire' });
      }
      ports.push({ name: 'a', dir: 'input', width: wA, kind: 'wire' });
      ports.push({ name: 'b', dir: 'input', width: wB, kind: 'wire' });
      ports.push({ name: 'p', dir: 'output', width: wP, kind: stages > 0 ? 'reg' : 'wire' });

      const portLines = ports.map((pt, i) => {
        const comma = i === ports.length - 1 ? '' : ',';
        const dir = pt.dir === 'output' ? 'output' : 'input ';
        const isDataPort = pt.name === 'a' || pt.name === 'b' || pt.name === 'p';
        const sTag = isDataPort ? signKw : '';
        const widthStr = pt.width > 1 ? `[${pt.width - 1}:0]` : '';
        return `    ${dir} ${pt.kind.padEnd(4, ' ')} ${sTag}${widthStr.padEnd(7, ' ')} ${pt.name}${comma}`;
      });

      let body = '';
      const ceGuard = useCe ? 'if (ce) begin\n            ' : '';
      const ceEnd = useCe ? '\n        end' : '';
      if (stages === 0) {
        body = `    assign p = a * b;`;
      } else if (stages === 1) {
        body = [
          `    always @(posedge clk) begin`,
          `        ${ceGuard}p <= a * b;${ceEnd}`,
          `    end`,
        ].join('\n');
      } else {
        body = [
          `    reg ${signKw}[${wA - 1}:0] a_reg = ${wA}'d0;`,
          `    reg ${signKw}[${wB - 1}:0] b_reg = ${wB}'d0;`,
          ``,
          `    always @(posedge clk) begin`,
          `        ${ceGuard}a_reg <= a;`,
          `            b_reg <= b;`,
          `            p     <= a_reg * b_reg;${ceEnd}`,
          `    end`,
        ].join('\n');
      }

      const verilogContent = [
        `// ============================================================================`,
        `// AMD Vivado 2025.2 IP Core — Multiplier (${mod})`,
        `// VLNV   : ${this.vlnv} (DSP48E1-Inferrable Multiplier)`,
        `// Target : ${TARGET_PART} (${TARGET_BOARD})`,
        `// Config : ${wA}-bit x ${wB}-bit -> ${wP}-bit (${isSigned ? 'Signed' : 'Unsigned'}, ${stages} pipeline stage(s))`,
        `// ============================================================================`,
        `\`timescale 1ns / 1ps`,
        ``,
        `module ${mod} (`,
        ...portLines,
        `);`,
        body,
        `endmodule`,
        ``,
      ].join('\n');

      const dsps = wA <= 25 && wB <= 18 ? 1 : Math.ceil((wA * wB) / 450);
      return {
        ports,
        verilogContent,
        summary: {
          headline: `${wA}x${wB} ${isSigned ? 'Signed' : 'Unsigned'} Multiplier (${stages}-stage)`,
          luts: 0,
          ffs: stages === 0 ? 0 : stages === 1 ? wP : wA + wB + wP,
          brams: 0,
          dsps,
        },
      };
    },
  },

  // 8. Button Debouncer
  {
    id: 'basys3_debouncer',
    name: 'Button Debouncer',
    defaultComponentName: 'basys3_debouncer_0',
    category: 'Basys 3 Peripherals',
    subCategory: 'Input Conditioning',
    taxonomy: 'Basys 3 Peripherals / Input Conditioning',
    vlnv: 'digilent.com:ip:basys3_debouncer:1.0',
    version: '1.0',
    license: 'Included',
    shortDesc: '2-FF metastability synchronizer + hardware debouncer for Basys 3 pushbuttons (btnC/U/D/L/R).',
    description:
      'Conditions 1 to 5 mechanical pushbuttons on the Digilent Basys 3 board using dual flip-flop synchronization, a configurable millisecond stability timer at 100 MHz, and an optional single-cycle rising-edge pulse output.',
    defaults: {
      channels: 5,
      debounceMs: 10,
      usePulse: true,
      resetType: 'active_high',
    },
    configFields: [
      {
        key: 'channels',
        label: 'Number of Button Channels (1..5)',
        type: 'select',
        tab: 'config',
        options: [
          { value: 1, label: '1 Channel (Single Button)' },
          { value: 2, label: '2 Channels' },
          { value: 3, label: '3 Channels' },
          { value: 4, label: '4 Channels' },
          { value: 5, label: '5 Channels (btnC, btnU, btnD, btnL, btnR)' },
        ],
      },
      { key: 'debounceMs', label: 'Debounce Time (ms @ 100 MHz)', type: 'number', min: 1, max: 100, step: 1, tab: 'config' },
      { key: 'usePulse', label: 'Generate single-cycle rising-edge pulse (btn_pulse)', type: 'checkbox', tab: 'ports' },
      {
        key: 'resetType',
        label: 'Reset Polarity',
        type: 'select',
        tab: 'ports',
        options: [
          { value: 'active_high', label: 'Active High (rst)' },
          { value: 'active_low', label: 'Active Low (rst_n)' },
        ],
      },
    ],
    build(mod, rawParams) {
      const p = { ...this.defaults, ...rawParams };
      const ch = clampInt(p.channels, 1, 5, 5);
      const debounceMs = clampInt(p.debounceMs, 1, 100, 10);
      const usePulse = Boolean(p.usePulse);
      const activeLow = p.resetType === 'active_low';
      const rstName = activeLow ? 'rst_n' : 'rst';
      const rstCond = activeLow ? `!${rstName}` : rstName;
      const limit = debounceMs * 100_000;
      const cntW = clog2(limit + 1);

      const ports = [
        { name: 'clk', dir: 'input', width: 1, kind: 'wire', isClock: true },
        { name: rstName, dir: 'input', width: 1, kind: 'wire', isReset: true, isActiveLow: activeLow },
        { name: 'btn_in', dir: 'input', width: ch, kind: 'wire' },
        { name: 'btn_out', dir: 'output', width: ch, kind: 'reg' },
      ];
      if (usePulse) {
        ports.push({ name: 'btn_pulse', dir: 'output', width: ch, kind: 'reg' });
      }

      const channelBlocks = [];
      for (let i = 0; i < ch; i++) {
        const inRef = ch === 1 ? 'btn_in' : `btn_in[${i}]`;
        const outRef = ch === 1 ? 'btn_out' : `btn_out[${i}]`;
        const pulseRef = ch === 1 ? 'btn_pulse' : `btn_pulse[${i}]`;
        channelBlocks.push([
          `    // Debounce channel ${i}`,
          `    reg sync0_${i} = 1'b0;`,
          `    reg sync1_${i} = 1'b0;`,
          `    reg prev_${i}  = 1'b0;`,
          `    reg [${cntW - 1}:0] cnt_${i} = ${cntW}'d0;`,
          ``,
          `    always @(posedge clk) begin`,
          `        if (${rstCond}) begin`,
          `            sync0_${i} <= 1'b0;`,
          `            sync1_${i} <= 1'b0;`,
          `            prev_${i}  <= 1'b0;`,
          `            cnt_${i}   <= ${cntW}'d0;`,
          `            ${outRef}  <= 1'b0;`,
          usePulse ? `            ${pulseRef} <= 1'b0;` : '',
          `        end else begin`,
          `            sync0_${i} <= ${inRef};`,
          `            sync1_${i} <= sync0_${i};`,
          `            prev_${i}  <= ${outRef};`,
          usePulse ? `            ${pulseRef} <= 1'b0;` : '',
          `            if (sync1_${i} != ${outRef}) begin`,
          `                if (cnt_${i} == ${cntW}'d${limit - 1}) begin`,
          `                    ${outRef} <= sync1_${i};`,
          usePulse ? `                    if (sync1_${i} && !prev_${i}) ${pulseRef} <= 1'b1;` : '',
          `                    cnt_${i}  <= ${cntW}'d0;`,
          `                end else begin`,
          `                    cnt_${i}  <= cnt_${i} + ${cntW}'d1;`,
          `                end`,
          `            end else begin`,
          `                cnt_${i} <= ${cntW}'d0;`,
          `            end`,
          `        end`,
          `    end`,
          ``,
        ].filter(Boolean).join('\n'));
      }

      const verilogContent = [
        `// ============================================================================`,
        `// AMD Vivado 2025.2 IP Core — Button Debouncer (${mod})`,
        `// VLNV   : ${this.vlnv} (Basys 3 Input Conditioning IP)`,
        `// Target : ${TARGET_PART} (${TARGET_BOARD})`,
        `// Config : ${ch} channel(s), ${debounceMs} ms debounce @ 100 MHz (${limit} cycles)`,
        `// ============================================================================`,
        `\`timescale 1ns / 1ps`,
        ``,
        `module ${mod} (`,
        ...ports.map((pt, i) => formatPortDecl(pt, i === ports.length - 1)),
        `);`,
        ...channelBlocks,
        `endmodule`,
        ``,
      ].join('\n');

      return {
        ports,
        verilogContent,
        summary: {
          headline: `${ch}-ch Debouncer (${debounceMs} ms @ 100 MHz)`,
          luts: ch * (cntW + 6),
          ffs: ch * (cntW + (usePulse ? 5 : 4)),
          brams: 0,
          dsps: 0,
        },
      };
    },
  },

  // 9. 4-Digit 7-Segment Controller
  {
    id: 'basys3_7seg_ctrl',
    name: '4-Digit 7-Segment Controller',
    defaultComponentName: 'basys3_7seg_ctrl_0',
    category: 'Basys 3 Peripherals',
    subCategory: 'Display',
    taxonomy: 'Basys 3 Peripherals / Display',
    vlnv: 'digilent.com:ip:basys3_7seg_ctrl:1.0',
    version: '1.0',
    license: 'Included',
    shortDesc: 'Active-low time-multiplexed 4-digit hexadecimal 7-segment display driver for Digilent Basys 3.',
    description:
      'Drives the Digilent Basys 3 4-digit common-anode 7-segment display (an[3:0] on W4/V4/U4/U2, seg[6:0] = {g,f,e,d,c,b,a} on U7..W7, dp on V7) with active-low polarity, hex decoding, decimal point control, and configurable refresh rate.',
    defaults: {
      refreshHz: 1000,
      activeLowPolarity: true,
      useBlankMask: false,
      resetType: 'active_high',
    },
    configFields: [
      {
        key: 'refreshHz',
        label: 'Digit Refresh Rate (Hz)',
        type: 'select',
        tab: 'config',
        options: [
          { value: 250, label: '250 Hz (62.5 Hz per digit)' },
          { value: 500, label: '500 Hz (125 Hz per digit)' },
          { value: 1000, label: '1,000 Hz (250 Hz per digit — Recommended)' },
          { value: 2000, label: '2,000 Hz (500 Hz per digit)' },
        ],
      },
      { key: 'activeLowPolarity', label: 'Active-Low Basys 3 Polarity (an/seg/dp = 0 turns ON)', type: 'checkbox', tab: 'config' },
      { key: 'useBlankMask', label: 'Add 4-bit Digit Blank Mask input (blank[3:0])', type: 'checkbox', tab: 'ports' },
      {
        key: 'resetType',
        label: 'Reset Polarity',
        type: 'select',
        tab: 'ports',
        options: [
          { value: 'active_high', label: 'Active High (rst)' },
          { value: 'active_low', label: 'Active Low (rst_n)' },
        ],
      },
    ],
    build(mod, rawParams) {
      const p = { ...this.defaults, ...rawParams };
      const refreshHz = clampInt(p.refreshHz, 100, 10000, 1000);
      const activeLowPol = p.activeLowPolarity !== false;
      const useBlank = Boolean(p.useBlankMask);
      const activeLowRst = p.resetType === 'active_low';
      const rstName = activeLowRst ? 'rst_n' : 'rst';
      const rstCond = activeLowRst ? `!${rstName}` : rstName;
      const divLimit = Math.max(4, Math.round(100_000_000 / refreshHz));
      const divW = clog2(divLimit);

      const ports = [
        { name: 'clk', dir: 'input', width: 1, kind: 'wire', isClock: true },
        { name: rstName, dir: 'input', width: 1, kind: 'wire', isReset: true, isActiveLow: activeLowRst },
        { name: 'hex_value', dir: 'input', width: 16, kind: 'wire' },
        { name: 'dp_in', dir: 'input', width: 4, kind: 'wire' },
      ];
      if (useBlank) ports.push({ name: 'blank', dir: 'input', width: 4, kind: 'wire' });
      ports.push({ name: 'an', dir: 'output', width: 4, kind: 'wire' });
      ports.push({ name: 'seg', dir: 'output', width: 7, kind: 'wire' });
      ports.push({ name: 'dp', dir: 'output', width: 1, kind: 'wire' });

      const anExpr = activeLowPol
        ? (useBlank ? '~(an_hot & ~blank)' : '~an_hot')
        : (useBlank ? '(an_hot & ~blank)' : 'an_hot');
      const segExpr = activeLowPol ? '~seg_hi' : 'seg_hi';
      const dpExpr = activeLowPol ? '~cur_dp' : 'cur_dp';

      const verilogContent = [
        `// ============================================================================`,
        `// AMD Vivado 2025.2 IP Core — 4-Digit 7-Segment Controller (${mod})`,
        `// VLNV   : ${this.vlnv} (Digilent Basys 3 Display Controller)`,
        `// Target : ${TARGET_PART} (${TARGET_BOARD})`,
        `// Config : ${refreshHz} Hz scan (${divLimit} cycles @ 100 MHz), ${activeLowPol ? 'Active-Low' : 'Active-High'}`,
        `// Pinout : seg[6:0] = {g,f,e,d,c,b,a} (U7..W7), an[3:0] (W4,V4,U4,U2), dp (V7)`,
        `// ============================================================================`,
        `\`timescale 1ns / 1ps`,
        ``,
        `module ${mod} (`,
        ...ports.map((pt, i) => formatPortDecl(pt, i === ports.length - 1)),
        `);`,
        `    reg [${divW - 1}:0] scan_cnt = ${divW}'d0;`,
        `    reg [1:0] digit_sel = 2'd0;`,
        ``,
        `    always @(posedge clk) begin`,
        `        if (${rstCond}) begin`,
        `            scan_cnt  <= ${divW}'d0;`,
        `            digit_sel <= 2'd0;`,
        `        end else if (scan_cnt == ${divW}'d${divLimit - 1}) begin`,
        `            scan_cnt  <= ${divW}'d0;`,
        `            digit_sel <= digit_sel + 2'd1;`,
        `        end else begin`,
        `            scan_cnt  <= scan_cnt + ${divW}'d1;`,
        `        end`,
        `    end`,
        ``,
        `    reg [3:0] cur_nibble;`,
        `    reg [3:0] an_hot;`,
        `    reg       cur_dp;`,
        ``,
        `    always @(*) begin`,
        `        cur_nibble = 4'h0;`,
        `        an_hot     = 4'b0001;`,
        `        cur_dp     = 1'b0;`,
        `        case (digit_sel)`,
        `            2'd0: begin cur_nibble = hex_value[3:0];   an_hot = 4'b0001; cur_dp = dp_in[0]; end`,
        `            2'd1: begin cur_nibble = hex_value[7:4];   an_hot = 4'b0010; cur_dp = dp_in[1]; end`,
        `            2'd2: begin cur_nibble = hex_value[11:8];  an_hot = 4'b0100; cur_dp = dp_in[2]; end`,
        `            2'd3: begin cur_nibble = hex_value[15:12]; an_hot = 4'b1000; cur_dp = dp_in[3]; end`,
        `            default: begin cur_nibble = 4'h0; an_hot = 4'b0001; cur_dp = 1'b0; end`,
        `        endcase`,
        `    end`,
        ``,
        `    // Active-high hex to {g,f,e,d,c,b,a} decoder`,
        `    reg [6:0] seg_hi;`,
        `    always @(*) begin`,
        `        case (cur_nibble)`,
        `            4'h0: seg_hi = 7'b0111111;`,
        `            4'h1: seg_hi = 7'b0000110;`,
        `            4'h2: seg_hi = 7'b1011011;`,
        `            4'h3: seg_hi = 7'b1001111;`,
        `            4'h4: seg_hi = 7'b1100110;`,
        `            4'h5: seg_hi = 7'b1101101;`,
        `            4'h6: seg_hi = 7'b1111101;`,
        `            4'h7: seg_hi = 7'b0000111;`,
        `            4'h8: seg_hi = 7'b1111111;`,
        `            4'h9: seg_hi = 7'b1101111;`,
        `            4'hA: seg_hi = 7'b1110111;`,
        `            4'hB: seg_hi = 7'b1111100;`,
        `            4'hC: seg_hi = 7'b0111001;`,
        `            4'hD: seg_hi = 7'b1011110;`,
        `            4'hE: seg_hi = 7'b1111001;`,
        `            4'hF: seg_hi = 7'b1110001;`,
        `            default: seg_hi = 7'b0000000;`,
        `        endcase`,
        `    end`,
        ``,
        `    assign an  = ${anExpr};`,
        `    assign seg = ${segExpr};`,
        `    assign dp  = ${dpExpr};`,
        `endmodule`,
        ``,
      ].join('\n');

      return {
        ports,
        verilogContent,
        summary: {
          headline: `4-Digit Hex 7-Seg Driver (${refreshHz} Hz, ${activeLowPol ? 'Active-Low' : 'Active-High'})`,
          luts: divW + 18,
          ffs: divW + 2,
          brams: 0,
          dsps: 0,
        },
      };
    },
  },
];

/* ============================================================================
 * 2. ARTIFACT GENERATOR — generateIpArtifacts(ipId, componentName, params)
 * ============================================================================ */

export function generateIpArtifacts(ipId, componentName, params = {}) {
  const ip = IP_CATALOG_ITEMS.find((item) => item.id === ipId);
  if (!ip) {
    throw new Error(`Unknown IP core ID: ${ipId}`);
  }
  const cleanName = sanitizeIdentifier(componentName, ip.defaultComponentName);
  const mergedParams = { ...ip.defaults, ...(params || {}) };
  const built = ip.build(cleanName, mergedParams);

  const verilogPath = `ip/${cleanName}/${cleanName}.v`;
  const veoPath = `ip/${cleanName}/${cleanName}.veo`;
  const xciPath = `ip/${cleanName}/${cleanName}.xci`;
  const veoContent = buildVeoTemplate(cleanName, ip.vlnv, built.ports);

  const xciPayload = {
    schema: 'vivado-web-xci/1.0',
    ipId: ip.id,
    ipName: ip.name,
    componentName: cleanName,
    vlnv: ip.vlnv,
    version: ip.version,
    taxonomy: ip.taxonomy,
    part: TARGET_PART,
    board: TARGET_BOARD,
    params: mergedParams,
    ports: built.ports,
    summary: built.summary,
    files: {
      verilog: verilogPath,
      veo: veoPath,
      xci: xciPath,
    },
    generatedAt: new Date().toISOString(),
  };

  return {
    ipId: ip.id,
    ipName: ip.name,
    componentName: cleanName,
    vlnv: ip.vlnv,
    verilogPath,
    verilogContent: built.verilogContent,
    veoPath,
    veoContent,
    xciPath,
    xciContent: `${JSON.stringify(xciPayload, null, 2)}\n`,
    ports: built.ports,
    summary: built.summary,
    params: mergedParams,
  };
}

/* ============================================================================
 * 3. AUTHENTIC VIVADO IP BLOCK SYMBOL SVG — renderIpSymbolSvg()
 * ============================================================================ */

export function renderIpSymbolSvg(componentName, vlnv, ports = []) {
  const inputs = ports.filter((p) => p.dir !== 'output');
  const outputs = ports.filter((p) => p.dir === 'output');
  const maxPins = Math.max(inputs.length, outputs.length, 3);
  const rowPitch = 22;
  const headerH = 30;
  const footerH = 26;
  const bodyPadY = 14;
  const boxH = headerH + bodyPadY * 2 + maxPins * rowPitch + footerH;
  const svgW = 316;
  const svgH = Math.max(196, boxH + 24);
  const boxX = 36;
  const boxY = 12;
  const boxW = svgW - boxX * 2;

  const pinMarkup = [];

  inputs.forEach((pt, idx) => {
    const y = boxY + headerH + bodyPadY + idx * rowPitch + 10;
    const isBus = pt.width > 1;
    const label = isBus ? `${pt.name}[${pt.width - 1}:0]` : pt.name;
    pinMarkup.push(
      `<line x1="8" y1="${y}" x2="${boxX}" y2="${y}" stroke="var(--vip-symbol-pin-stroke, #334155)" stroke-width="${isBus ? 2.2 : 1.3}" />`
    );
    if (isBus) {
      pinMarkup.push(
        `<line x1="17" y1="${y + 4}" x2="23" y2="${y - 4}" stroke="var(--vip-symbol-pin-stroke, #334155)" stroke-width="1.2" />`
      );
    }
    if (pt.isActiveLow) {
      pinMarkup.push(
        `<circle cx="${boxX - 4}" cy="${y}" r="3.2" fill="var(--vip-symbol-bg, #f6f9fd)" stroke="var(--vip-symbol-body-stroke, #2c649d)" stroke-width="1.3" />`
      );
    }
    if (pt.isClock) {
      pinMarkup.push(
        `<polygon points="${boxX},${y - 4.5} ${boxX + 7},${y} ${boxX},${y + 4.5}" fill="none" stroke="var(--vip-symbol-body-stroke, #2c649d)" stroke-width="1.3" />`
      );
    }
    const textX = pt.isClock ? boxX + 11 : boxX + 7;
    pinMarkup.push(
      `<text x="${textX}" y="${y + 3.5}" font-family="var(--viv-font-mono, monospace)" font-size="9.5" fill="var(--vip-symbol-text, #10243a)">${escapeHtml(label)}</text>`
    );
  });

  outputs.forEach((pt, idx) => {
    const y = boxY + headerH + bodyPadY + idx * rowPitch + 10;
    const isBus = pt.width > 1;
    const label = isBus ? `${pt.name}[${pt.width - 1}:0]` : pt.name;
    const rightX = boxX + boxW;
    pinMarkup.push(
      `<line x1="${rightX}" y1="${y}" x2="${svgW - 8}" y2="${y}" stroke="var(--vip-symbol-pin-stroke, #334155)" stroke-width="${isBus ? 2.2 : 1.3}" />`
    );
    if (isBus) {
      pinMarkup.push(
        `<line x1="${rightX + 12}" y1="${y + 4}" x2="${rightX + 18}" y2="${y - 4}" stroke="var(--vip-symbol-pin-stroke, #334155)" stroke-width="1.2" />`
      );
    }
    pinMarkup.push(
      `<text x="${rightX - 7}" y="${y + 3.5}" text-anchor="end" font-family="var(--viv-font-mono, monospace)" font-size="9.5" fill="var(--vip-symbol-text, #10243a)">${escapeHtml(label)}</text>`
    );
  });

  const shortVlnv = String(vlnv || '').replace(/^[^:]+:ip:/, '');

  return `
    <svg class="vip-symbol-svg" viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="IP Symbol ${escapeHtml(componentName)}">
      <defs>
        <pattern id="vip-grid-dots" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.6" fill="var(--vip-symbol-muted, #52657a)" opacity="0.22" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="url(#vip-grid-dots)" />
      <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="2" fill="var(--vip-symbol-body-fill, #e3effb)" stroke="var(--vip-symbol-body-stroke, #2c649d)" stroke-width="1.5" />
      <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${headerH}" rx="2" fill="var(--vip-symbol-header-fill, #24578a)" />
      <text x="${boxX + boxW / 2}" y="${boxY + 19}" text-anchor="middle" font-family="var(--viv-font-sans, sans-serif)" font-size="11.5" font-weight="700" fill="#ffffff">${escapeHtml(componentName)}</text>
      ${pinMarkup.join('\n      ')}
      <line x1="${boxX}" y1="${boxY + boxH - footerH}" x2="${boxX + boxW}" y2="${boxY + boxH - footerH}" stroke="var(--vip-symbol-body-stroke, #2c649d)" stroke-width="0.9" opacity="0.55" />
      <text x="${boxX + boxW / 2}" y="${boxY + boxH - 9}" text-anchor="middle" font-family="var(--viv-font-mono, monospace)" font-size="9" fill="var(--vip-symbol-muted, #52657a)">${escapeHtml(shortVlnv)} (XC7)</text>
    </svg>
  `.trim();
}

/* ============================================================================
 * 4. HELPER: DISCOVER INSTALLED PROJECT IPS (.xci)
 * ============================================================================ */

function resolveInstalledIps(callbacks) {
  if (typeof callbacks?.getInstalledIps === 'function') {
    const list = callbacks.getInstalledIps();
    if (Array.isArray(list)) return list;
  }
  const files = typeof callbacks?.getProjectFiles === 'function' ? callbacks.getProjectFiles() : [];
  if (!Array.isArray(files)) return [];
  const results = [];
  for (const f of files) {
    const path = String(f?.path || '');
    if (!path.toLowerCase().endsWith('.xci')) continue;
    try {
      const parsed = JSON.parse(String(f.content || '{}'));
      if (parsed && parsed.ipId && parsed.componentName) {
        results.push({ ...parsed, xciPath: path });
      }
    } catch {
      // Ignore malformed xci files
    }
  }
  return results;
}

/* ============================================================================
 * 5. CUSTOMIZE IP 2-PANE DIALOG — openCustomizeIpModal()
 * ============================================================================ */

export function openCustomizeIpModal(modalRoot, ipId, existingConfig = null, callbacks = {}) {
  const host = modalRoot || (typeof document !== 'undefined' ? document.body : null);
  if (!host || typeof document === 'undefined') return null;

  const ip = IP_CATALOG_ITEMS.find((item) => item.id === ipId) || IP_CATALOG_ITEMS[0];
  let componentName = existingConfig?.componentName || ip.defaultComponentName;
  const params = { ...ip.defaults, ...(existingConfig?.params || {}) };
  let activeTab = 'config';
  let previewFile = 'verilog'; // 'verilog' | 'veo' | 'xci'

  const close = () => {
    document.removeEventListener('keydown', onKeyDown);
    host.innerHTML = '';
    if (typeof callbacks?.onClose === 'function') callbacks.onClose();
  };

  const onKeyDown = (ev) => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKeyDown);

  const renderField = (field) => {
    if (typeof field.showWhen === 'function' && !field.showWhen(params)) {
      return '';
    }
    const val = params[field.key];
    if (field.type === 'checkbox') {
      return `
        <label class="vip-check-row">
          <input type="checkbox" data-vip-field="${escapeHtml(field.key)}" ${val ? 'checked' : ''} />
          <span>${escapeHtml(field.label)}</span>
        </label>
      `;
    }
    if (field.type === 'select') {
      const opts = (field.options || [])
        .map(
          (o) =>
            `<option value="${escapeHtml(o.value)}" ${String(o.value) === String(val) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`
        )
        .join('');
      return `
        <div class="vsp-field-group">
          <label class="vsp-field-label">${escapeHtml(field.label)}</label>
          <select class="vsp-select" data-vip-field="${escapeHtml(field.key)}">${opts}</select>
        </div>
      `;
    }
    return `
      <div class="vsp-field-group">
        <label class="vsp-field-label">${escapeHtml(field.label)}</label>
        <input
          type="${field.type || 'text'}"
          class="vsp-input vsp-input-mono"
          data-vip-field="${escapeHtml(field.key)}"
          value="${escapeHtml(val)}"
          ${field.min != null ? `min="${field.min}"` : ''}
          ${field.max != null ? `max="${field.max}"` : ''}
          ${field.step != null ? `step="${field.step}"` : ''}
        />
      </div>
    `;
  };

  const render = () => {
    const artifacts = generateIpArtifacts(ip.id, componentName, params);
    const symbolSvg = renderIpSymbolSvg(artifacts.componentName, ip.vlnv, artifacts.ports);

    const configFields = ip.configFields.filter((f) => (f.tab || 'config') === 'config');
    const portFields = ip.configFields.filter((f) => f.tab === 'ports');

    const portRows = artifacts.ports
      .map(
        (pt) => `
        <tr>
          <td class="vip-vlnv-code">${escapeHtml(pt.name)}</td>
          <td>${escapeHtml(pt.dir)}</td>
          <td class="vip-vlnv-code">${pt.width > 1 ? `[${pt.width - 1}:0]` : '1'}</td>
        </tr>`
      )
      .join('');

    let rightTabHtml = '';
    if (activeTab === 'config') {
      rightTabHtml = `
        <div class="vip-notice-banner" style="margin-bottom:14px;">
          <strong>${escapeHtml(ip.name)}</strong> &mdash; ${escapeHtml(ip.description)}
        </div>
        <div class="vip-form-grid">
          <div class="vip-form-section-title">Core Parameters</div>
          ${configFields.map(renderField).join('')}
        </div>
      `;
    } else if (activeTab === 'ports') {
      rightTabHtml = `
        <div class="vip-form-grid" style="margin-bottom:16px;">
          <div class="vip-form-section-title">Optional Ports &amp; Reset Configuration</div>
          ${portFields.length ? portFields.map(renderField).join('') : '<div style="grid-column:1/-1;color:var(--vsp-text-muted);">This IP core uses fixed standard ports.</div>'}
        </div>
        <div class="vip-form-section-title" style="margin-bottom:8px;">Active Port Interface (${artifacts.ports.length} ports)</div>
        <table class="vsp-doc-table">
          <thead>
            <tr><th>Port Name</th><th>Direction</th><th>Width</th></tr>
          </thead>
          <tbody>${portRows}</tbody>
        </table>
      `;
    } else {
      const codeText =
        previewFile === 'veo'
          ? artifacts.veoContent
          : previewFile === 'xci'
          ? artifacts.xciContent
          : artifacts.verilogContent;
      const filePathLabel =
        previewFile === 'veo'
          ? artifacts.veoPath
          : previewFile === 'xci'
          ? artifacts.xciPath
          : artifacts.verilogPath;

      rightTabHtml = `
        <div class="vip-code-preview-wrap">
          <div class="vip-code-toolbar">
            <div class="vip-tab-strip">
              <button type="button" class="vip-tab-btn ${previewFile === 'verilog' ? 'is-active' : ''}" data-vip-preview="verilog">Synthesizable Verilog (.v)</button>
              <button type="button" class="vip-tab-btn ${previewFile === 'veo' ? 'is-active' : ''}" data-vip-preview="veo">Instantiation Template (.veo)</button>
              <button type="button" class="vip-tab-btn ${previewFile === 'xci' ? 'is-active' : ''}" data-vip-preview="xci">IP Config (.xci)</button>
            </div>
            <button type="button" class="vsp-btn vsp-btn-sm" data-vip-copy-code>Copy to Clipboard</button>
          </div>
          <div style="font-size:11px;color:var(--vsp-text-muted);font-family:var(--viv-font-mono,monospace);">${escapeHtml(filePathLabel)}</div>
          <pre class="vip-code-pre"><code>${escapeHtml(codeText)}</code></pre>
        </div>
      `;
    }

    host.innerHTML = `
      <div class="vip-backdrop" data-vip-backdrop>
        <div class="vip-dialog vip-dialog--customize" role="dialog" aria-label="Customize IP - ${escapeHtml(ip.name)}">
          <div class="vip-header">
            <span class="vip-title">Customize IP &mdash; ${escapeHtml(ip.name)}</span>
            <button type="button" class="vip-close" data-vip-close title="Close">&times;</button>
          </div>

          <div class="vip-comp-bar">
            <div class="vip-comp-input-group">
              <label class="vsp-field-label" for="vip-comp-name-input">Component Name:</label>
              <input id="vip-comp-name-input" type="text" class="vsp-input vsp-input-mono" style="width:220px;" value="${escapeHtml(componentName)}" data-vip-comp-name />
            </div>
            <span class="vip-vlnv-badge">${escapeHtml(ip.vlnv)} (Web Emulated)</span>
          </div>

          <div class="vip-customize-split">
            <aside class="vip-symbol-pane">
              <div class="vip-symbol-header">IP Symbol</div>
              <div class="vip-symbol-canvas" data-vip-symbol-wrap>${symbolSvg}</div>
              <div class="vip-ports-summary">
                <div style="font-size:11.5px;font-weight:600;color:var(--vsp-text);">${escapeHtml(artifacts.summary.headline)}</div>
                <div class="vip-resource-row">
                  <div class="vip-res-chip">
                    <div class="vip-res-val">${artifacts.summary.luts}</div>
                    <div class="vip-res-lbl">Est. LUTs</div>
                  </div>
                  <div class="vip-res-chip">
                    <div class="vip-res-val">${artifacts.summary.ffs}</div>
                    <div class="vip-res-lbl">Est. FFs</div>
                  </div>
                  <div class="vip-res-chip">
                    <div class="vip-res-val">${artifacts.summary.brams > 0 ? `${artifacts.summary.brams} BRAM` : `${artifacts.summary.dsps} DSP`}</div>
                    <div class="vip-res-lbl">${artifacts.summary.brams > 0 ? 'RAMB18/36' : 'DSP48E1'}</div>
                  </div>
                </div>
                <div style="font-size:11px;color:var(--vsp-text-muted);">
                  Target Device: <code>${TARGET_PART}</code> (${TARGET_BOARD})
                </div>
              </div>
            </aside>

            <section class="vip-config-pane">
              <div class="vip-config-tabs">
                <button type="button" class="vip-config-tab ${activeTab === 'config' ? 'is-active' : ''}" data-vip-tab="config">Configuration</button>
                <button type="button" class="vip-config-tab ${activeTab === 'ports' ? 'is-active' : ''}" data-vip-tab="ports">Ports &amp; Reset</button>
                <button type="button" class="vip-config-tab ${activeTab === 'preview' ? 'is-active' : ''}" data-vip-tab="preview">Preview HDL / .veo</button>
              </div>
              <div class="vip-config-body">
                ${rightTabHtml}
              </div>
            </section>
          </div>

          <div class="vip-footer">
            <div style="font-size:11px;color:var(--vsp-text-secondary);font-family:var(--viv-font-mono,monospace);">
              Outputs: ${escapeHtml(artifacts.verilogPath)}, ${escapeHtml(artifacts.veoPath)}, ${escapeHtml(artifacts.xciPath)}
            </div>
            <div class="vsp-footer-actions">
              ${callbacks?._returnToCatalog ? '<button type="button" class="vsp-btn" data-vip-back>Back to IP Catalog</button>' : ''}
              <button type="button" class="vsp-btn" data-vip-close>Cancel</button>
              <button type="button" class="vsp-btn vsp-btn-primary" data-vip-generate>Generate Output Products (OK)</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Wire events
    host.querySelectorAll('[data-vip-close]').forEach((el) => el.addEventListener('click', close));
    const backdrop = host.querySelector('[data-vip-backdrop]');
    if (backdrop) {
      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) close();
      });
    }

    const backBtn = host.querySelector('[data-vip-back]');
    if (backBtn && typeof callbacks?._returnToCatalog === 'function') {
      backBtn.addEventListener('click', () => {
        document.removeEventListener('keydown', onKeyDown);
        callbacks._returnToCatalog();
      });
    }

    const compInput = host.querySelector('[data-vip-comp-name]');
    if (compInput) {
      compInput.addEventListener('input', () => {
        componentName = compInput.value;
        const next = generateIpArtifacts(ip.id, componentName, params);
        const symWrap = host.querySelector('[data-vip-symbol-wrap]');
        if (symWrap) symWrap.innerHTML = renderIpSymbolSvg(next.componentName, ip.vlnv, next.ports);
      });
    }

    host.querySelectorAll('[data-vip-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-vip-tab');
        render();
      });
    });

    host.querySelectorAll('[data-vip-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        previewFile = btn.getAttribute('data-vip-preview');
        render();
      });
    });

    host.querySelectorAll('[data-vip-field]').forEach((el) => {
      const key = el.getAttribute('data-vip-field');
      const isCheck = el.type === 'checkbox';
      const evName = isCheck || el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evName, () => {
        if (isCheck) {
          params[key] = el.checked;
        } else if (el.type === 'number') {
          params[key] = Number(el.value);
        } else {
          params[key] = el.value;
        }
        // Re-render live (preserve focus on text/number inputs by updating symbol & footer or re-rendering on select/checkbox)
        if (isCheck || el.tagName === 'SELECT') {
          render();
        } else {
          const next = generateIpArtifacts(ip.id, componentName, params);
          const symWrap = host.querySelector('[data-vip-symbol-wrap]');
          if (symWrap) symWrap.innerHTML = renderIpSymbolSvg(next.componentName, ip.vlnv, next.ports);
          const headlineEl = host.querySelector('.vip-ports-summary > div');
          if (headlineEl) headlineEl.textContent = next.summary.headline;
        }
      });
    });

    const copyBtn = host.querySelector('[data-vip-copy-code]');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        const cur = generateIpArtifacts(ip.id, componentName, params);
        const txt = previewFile === 'veo' ? cur.veoContent : previewFile === 'xci' ? cur.xciContent : cur.verilogContent;
        try {
          await navigator.clipboard.writeText(txt);
          copyBtn.textContent = 'Copied';
          setTimeout(() => {
            copyBtn.textContent = 'Copy to Clipboard';
          }, 1200);
        } catch {
          copyBtn.textContent = 'Copy Unavailable';
        }
      });
    }

    const genBtn = host.querySelector('[data-vip-generate]');
    if (genBtn) {
      genBtn.addEventListener('click', () => {
        const finalArtifacts = generateIpArtifacts(ip.id, componentName, params);
        if (typeof callbacks?.onGenerateIp === 'function') {
          callbacks.onGenerateIp(finalArtifacts);
        }
        close();
      });
    }
  };

  render();
  return { close };
}

/* ============================================================================
 * 6. VIVADO IP CATALOG MODAL — openManageIpModal()
 * ============================================================================ */

export function openManageIpModal(modalRoot, callbacks = {}) {
  const host = modalRoot || (typeof document !== 'undefined' ? document.body : null);
  if (!host || typeof document === 'undefined') return null;

  let activeView = 'catalog'; // 'catalog' | 'installed'
  let searchQuery = '';
  let selectedCategory = 'ALL';
  let selectedIpId = IP_CATALOG_ITEMS[0].id;
  let selectedInstalledName = null;

  const close = () => {
    document.removeEventListener('keydown', onKeyDown);
    host.innerHTML = '';
    if (typeof callbacks?.onClose === 'function') callbacks.onClose();
  };

  const onKeyDown = (ev) => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKeyDown);

  const launchCustomize = (ipId, existingConfig = null) => {
    document.removeEventListener('keydown', onKeyDown);
    openCustomizeIpModal(host, ipId, existingConfig, {
      ...callbacks,
      _returnToCatalog: () => openManageIpModal(host, callbacks),
    });
  };

  const getFilteredItems = () => {
    const q = searchQuery.trim().toLowerCase();
    return IP_CATALOG_ITEMS.filter((item) => {
      if (selectedCategory !== 'ALL' && item.category !== selectedCategory && item.taxonomy !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.vlnv.toLowerCase().includes(q) ||
        item.taxonomy.toLowerCase().includes(q) ||
        item.shortDesc.toLowerCase().includes(q)
      );
    });
  };

  const render = () => {
    const installedIps = resolveInstalledIps(callbacks);
    const categories = [...new Set(IP_CATALOG_ITEMS.map((i) => i.category))];
    const filtered = getFilteredItems();
    if (!filtered.some((i) => i.id === selectedIpId) && filtered.length > 0) {
      selectedIpId = filtered[0].id;
    }
    const activeIp = IP_CATALOG_ITEMS.find((i) => i.id === selectedIpId) || IP_CATALOG_ITEMS[0];

    let bodyHtml = '';
    if (activeView === 'catalog') {
      const treeItems = [
        `<button type="button" class="vip-tree-btn ${selectedCategory === 'ALL' ? 'is-active' : ''}" data-vip-cat="ALL"><span>All Vivado IP Cores</span><span>${IP_CATALOG_ITEMS.length}</span></button>`,
        ...categories.flatMap((cat) => {
          const catCores = IP_CATALOG_ITEMS.filter((i) => i.category === cat);
          const subCats = [...new Set(catCores.map((i) => i.taxonomy))];
          return [
            `<button type="button" class="vip-tree-btn ${selectedCategory === cat ? 'is-active' : ''}" data-vip-cat="${escapeHtml(cat)}"><span>${escapeHtml(cat)}</span><span>${catCores.length}</span></button>`,
            ...subCats.map((tax) => {
              const subName = tax.split('/').slice(1).join('/').trim() || tax;
              const subCount = catCores.filter((i) => i.taxonomy === tax).length;
              return `<button type="button" class="vip-tree-btn vip-tree-sub ${selectedCategory === tax ? 'is-active' : ''}" data-vip-cat="${escapeHtml(tax)}"><span>${escapeHtml(subName)}</span><span>${subCount}</span></button>`;
            }),
          ];
        }),
      ].join('');

      const rowsHtml = filtered.length
        ? filtered
            .map(
              (item) => `
              <tr class="${item.id === selectedIpId ? 'is-selected' : ''}" data-vip-row="${escapeHtml(item.id)}">
                <td><strong>${escapeHtml(item.name)}</strong></td>
                <td class="vip-vlnv-code">${escapeHtml(item.vlnv)}</td>
                <td>${escapeHtml(item.version)}</td>
                <td><span class="vip-license-pill">${escapeHtml(item.license)}</span></td>
                <td>${escapeHtml(item.taxonomy)}</td>
              </tr>`
            )
            .join('')
        : `<tr><td colspan="5" style="padding:24px;text-align:center;color:var(--vsp-text-muted);">No IP cores match "${escapeHtml(searchQuery)}".</td></tr>`;

      bodyHtml = `
        <div class="vip-catalog-split">
          <aside class="vip-tree-pane">${treeItems}</aside>
          <div class="vip-table-pane">
            <div class="vip-table-scroll">
              <table class="vip-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>VLNV</th>
                    <th>Version</th>
                    <th>License</th>
                    <th>Category</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
            <div class="vip-desc-bar">
              <div class="vip-desc-title">${escapeHtml(activeIp.name)} &mdash; <span class="vip-vlnv-code">${escapeHtml(activeIp.vlnv)}</span></div>
              <div class="vip-desc-text">${escapeHtml(activeIp.description)}</div>
            </div>
          </div>
        </div>
      `;
    } else {
      // Installed Project IPs tab
      if (!selectedInstalledName && installedIps.length > 0) {
        selectedInstalledName = installedIps[0].componentName;
      }
      const installedRows = installedIps.length
        ? installedIps
            .map(
              (inst) => `
              <tr class="${inst.componentName === selectedInstalledName ? 'is-selected' : ''}" data-vip-inst="${escapeHtml(inst.componentName)}">
                <td><strong>${escapeHtml(inst.componentName)}</strong></td>
                <td>${escapeHtml(inst.ipName || inst.ipId)}</td>
                <td class="vip-vlnv-code">${escapeHtml(inst.vlnv || '')}</td>
                <td class="vip-vlnv-code">${escapeHtml(inst.xciPath || `ip/${inst.componentName}/${inst.componentName}.xci`)}</td>
                <td>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="vsp-btn vsp-btn-sm" data-vip-recustomize="${escapeHtml(inst.componentName)}">Re-customize IP...</button>
                    <button type="button" class="vsp-btn vsp-btn-sm vsp-btn-danger" data-vip-delete-inst="${escapeHtml(inst.componentName)}">Delete IP</button>
                  </div>
                </td>
              </tr>`
            )
            .join('')
        : `<tr><td colspan="5" style="padding:36px;text-align:center;color:var(--vsp-text-muted);">No generated IP cores (.xci) exist in the active project yet. Switch to the IP Catalog tab and customize an IP core to add it.</td></tr>`;

      bodyHtml = `
        <div class="vip-table-pane" style="flex:1 1 auto;">
          <div class="vip-table-scroll">
            <table class="vip-table">
              <thead>
                <tr>
                  <th>Component Name</th>
                  <th>IP Core</th>
                  <th>VLNV</th>
                  <th>XCI Location</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>${installedRows}</tbody>
            </table>
          </div>
        </div>
      `;
    }

    host.innerHTML = `
      <div class="vip-backdrop" data-vip-backdrop>
        <div class="vip-dialog vip-dialog--catalog" role="dialog" aria-label="Vivado Manage IP Catalog">
          <div class="vip-header">
            <span class="vip-title">Manage IP &mdash; Vivado 2025.2 IP Catalog (${TARGET_PART})</span>
            <button type="button" class="vip-close" data-vip-close title="Close">&times;</button>
          </div>

          <div class="vip-subbar">
            <div class="vip-tab-strip">
              <button type="button" class="vip-tab-btn ${activeView === 'catalog' ? 'is-active' : ''}" data-vip-view="catalog">IP Catalog (${IP_CATALOG_ITEMS.length})</button>
              <button type="button" class="vip-tab-btn ${activeView === 'installed' ? 'is-active' : ''}" data-vip-view="installed">Installed Project IPs (${installedIps.length})</button>
            </div>
            ${
              activeView === 'catalog'
                ? `<input type="search" class="vsp-search-input" style="width:260px;" placeholder="Search IP cores, VLNV, or category..." value="${escapeHtml(searchQuery)}" data-vip-search />`
                : ''
            }
          </div>

          ${bodyHtml}

          <div class="vip-footer">
            <span style="font-size:11px;color:var(--vsp-text-muted);">Double-click any IP core to launch the Customize IP wizard and generate .v, .veo, and .xci files.</span>
            <div class="vsp-footer-actions">
              <button type="button" class="vsp-btn" data-vip-close>Close</button>
              ${
                activeView === 'catalog'
                  ? `<button type="button" class="vsp-btn vsp-btn-primary" data-vip-open-customize ${!activeIp ? 'disabled' : ''}>Customize IP...</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>
    `;

    // Wire events
    host.querySelectorAll('[data-vip-close]').forEach((el) => el.addEventListener('click', close));
    const backdrop = host.querySelector('[data-vip-backdrop]');
    if (backdrop) {
      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) close();
      });
    }

    host.querySelectorAll('[data-vip-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeView = btn.getAttribute('data-vip-view');
        render();
      });
    });

    const searchInput = host.querySelector('[data-vip-search]');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        searchQuery = searchInput.value;
        render();
        const nextInput = host.querySelector('[data-vip-search]');
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(searchQuery.length, searchQuery.length);
        }
      });
    }

    host.querySelectorAll('[data-vip-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCategory = btn.getAttribute('data-vip-cat');
        render();
      });
    });

    host.querySelectorAll('[data-vip-row]').forEach((row) => {
      const id = row.getAttribute('data-vip-row');
      row.addEventListener('click', () => {
        selectedIpId = id;
        render();
      });
      row.addEventListener('dblclick', () => {
        launchCustomize(id, null);
      });
    });

    const customizeBtn = host.querySelector('[data-vip-open-customize]');
    if (customizeBtn) {
      customizeBtn.addEventListener('click', () => {
        if (activeIp) launchCustomize(activeIp.id, null);
      });
    }

    host.querySelectorAll('[data-vip-recustomize]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const comp = btn.getAttribute('data-vip-recustomize');
        const entry = installedIps.find((i) => i.componentName === comp);
        if (entry) launchCustomize(entry.ipId, entry);
      });
    });

    host.querySelectorAll('[data-vip-delete-inst]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const comp = btn.getAttribute('data-vip-delete-inst');
        const entry = installedIps.find((i) => i.componentName === comp);
        if (entry && typeof callbacks?.onDeleteIp === 'function') {
          callbacks.onDeleteIp(entry);
          render();
        }
      });
    });
  };

  render();
  return { close };
}
