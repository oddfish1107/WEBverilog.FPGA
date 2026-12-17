# WEBverilog.FPGA — Vivado 2025.2 Web IDE + Virtual Digilent Basys 3
## Master Architecture & Module Interface Contracts

All modules use standard Browser/Node ES Modules (`import` / `export`).
Target FPGA Board: **Digilent Basys 3** — AMD Artix-7 **`xc7a35tcpg236-1`** (`cpg236` package, speed grade `-1`, 100 MHz clock on `W5`, `LVCMOS33`).

---

## 1. File Ownership & Strict Non-Overlap Rules
Each subagent MUST ONLY create/modify its assigned files:

- **Agent 01**: `public/js/core/basys3-db.js`
- **Agent 02**: `public/js/core/yosys-compile.js`
- **Agent 03**: `public/js/core/jit-sim-engine.js`
- **Agent 04**: `public/js/core/behavioral-sim.js`
- **Agent 05**: `public/js/hardware/basys3-board-ui.js`, `public/styles/basys3-board.css`
- **Agent 06**: `public/js/hardware/basys3-vga-uart.js`
- **Agent 07**: `public/index.html`, `public/styles/vivado-theme.css`
- **Agent 08**: `public/js/ui/schematic-viewer.js`
- **Agent 09**: `public/js/ui/waveform-viewer.js`
- **Agent 10**: `public/js/ui/pin-planner-tcl.js`
- **Agent 11**: `server/index.js`, `server/toolchains.js`
- **Agent 12**: `.devcontainer/devcontainer.json`, `.github/workflows/ci-verify.yml`, `.github/workflows/deploy-pages.yml`, `1_CLICK_VIVADO_WEB.bat`, `1_click_vivado_web.sh`, `README.md`
- **Agent 13**: `public/js/examples/demo-projects.js`
- **Agent 14**: `public/js/ui/app-main.js`, `tests/verify-all.mjs`

---

## 2. Exact ES Module Export Signatures

### 2.1 `public/js/core/basys3-db.js` (Agent 01)
Must work in BOTH Browser and Node.js (zero DOM dependency):
- `export const BASYS3_PART = { part: 'xc7a35tcpg236-1', device: 'xc7a35t_0', family: 'Artix-7', package: 'cpg236', speed: '-1', maxLut: 20800, maxFf: 41600, maxSlices: 5200, maxBram: 50, maxDsp: 90, maxIo: 106, clockPin: 'W5', clockMhz: 100 };`
- `export const BASYS3_PINS` — Array of `{ pin: string, role: string, group: 'CLK'|'SW'|'LED'|'SEG'|'AN'|'BTN'|'VGA'|'UART'|'JA'|'JB'|'JC'|'JXADC'|'USB_HID'|'QSPI', index: number|null, canonicalPort: string, activeLow: boolean, iostandard: 'LVCMOS33', bank: number, desc: string }` covering ALL official Digilent Basys 3 pins:
  - `clk`: `W5`
  - `sw[0..15]`: `V17, V16, W16, W17, W15, V15, W14, W13, V2, T3, T2, R3, W2, U1, T1, R2`
  - `led[0..15]`: `U16, E19, U19, V19, W18, U15, U14, V14, V13, V3, W3, U3, P3, N3, P1, L1`
  - `seg[0..6]`: `W7, W6, U8, V8, U5, V5, U7`, `dp`: `V7` (`activeLow: true`)
  - `an[0..3]`: `U2, U4, V4, W4` (`activeLow: true`)
  - `btnC`: `U18`, `btnU`: `T18`, `btnL`: `W19`, `btnR`: `T17`, `btnD`: `U17`
  - `vgaRed[0..3]`: `G19, H19, J19, N19`; `vgaBlue[0..3]`: `N18, L18, K18, J18`; `vgaGreen[0..3]`: `J17, H17, G17, D17`; `Hsync`: `P19`; `Vsync`: `R19`
  - `RsRx`: `B18`, `RsTx`: `A18`
  - `JA[0..7]`: `J1, L2, J2, G2, H1, K2, H2, G3`
  - `JB[0..7]`: `A14, A16, B15, B16, A15, A17, C15, C16`
  - `JC[0..7]`: `K17, M18, N17, P18, L17, M19, P17, R18`
  - `JXADC[0..7]`: `J3, L3, M2, N2, K3, M3, M1, N1`
  - `PS2Clk`: `C17`, `PS2Data`: `B17`
- `export const PIN_BY_PACKAGE` — `Map<string, object>` (`'W5' -> entry`)
- `export const CPG236_ROWS = ['A','B','C','D','E','F','G','H','J','K','L','M','N','P','R','T','U','V','W'];`
- `export const CPG236_COLS = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19];`
- `export function getCpg236Grid()` -> 2D/flat metadata of all `19x19` balls (`user-io`, `vcc`, `gnd`, `config`, `nc`).
- `export function parseXdc(xdcText = '')` -> `{ ports: Record<string, { pin?: string, iostandard?: string, pullup?: boolean, line: number }>, clocks: Array<{ name: string, port: string, periodNs: number, line: number }>, syntaxWarnings: Array<{ code: string, severity: string, message: string, line: number }> }`
  - Must parse both single-line `-dict { PACKAGE_PIN V17 IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]` and separate `set_property PACKAGE_PIN ...` / `set_property IOSTANDARD ...` lines, ignoring `#` comments.
- `export function generateXdc(portAssignments, clockSpecs = [])` -> clean valid Vivado `.xdc` string.
- `export function autoAssignBasys3Pins(topPorts)` -> returns `Record<signalBitName, { pin: string, iostandard: 'LVCMOS33', role: string }>` matching `clk/clock`, `sw/switch`, `led/ld`, `seg`, `dp`, `an`, `btnC/U/L/R/D` or `btn[0..4]`, `vgaRed/Green/Blue`, `Hsync/hsync`, `Vsync/vsync`, `RsRx/rx/uart_rx`, `RsTx/tx/uart_tx`, `JA/JB/JC/JXADC`, `rst/reset -> U18 (btnC)`.
- `export function runVivadoDrc(topPorts, parsedXdc, synthStats = {})` -> returns `Array<{ id: string, severity: 'ERROR'|'CRITICAL WARNING'|'WARNING'|'INFO', category: string, message: string, file?: string, line?: number }>` checking `DRC NSTD-1`, `DRC UCIO-1`, `DRC B3IO-1` (duplicate or invalid pin), `Synth 8-327` (inferred latches), `TIMING-17` (missing clock constraint when `ff > 0`).

---

### 2.2 `public/js/core/yosys-compile.js` (Agent 02)
Must work in BOTH Browser and Node.js:
- `export const GATE2LUT_TECHMAP_V` — The verified Yosys techmap string mapping `$_NOT_`, `$_AND_`, `$_NAND_`, `$_OR_`, `$_NOR_`, `$_XOR_`, `$_XNOR_`, `$_ANDNOT_`, `$_ORNOT_`, `$_MUX_` to `\$lut` so `@yowasp/yosys` runs 100% in-process without calling external `/yosys-abc`!
- `export const XILINX_IP_STUBS_V` — Synthesizable behavioral Verilog modules for common Xilinx primitives/IPs if not already defined by user (`clk_wiz_0`, `blk_mem_gen_0`, `ODDR`, `IBUFDS`).
- `export function analyzeVerilogSources(files)` -> `{ modules: Array<{ name, file, line, ports: Array<{ name, dir, width, msb, lsb, signed }>, instances: Array<{ moduleType, instanceName, line }> }>, topModule: string, hierarchy: object }`
- `export async function detectBackend()` -> `{ available: boolean, engines: object }` (caches `GET /api/health` with 1.5s timeout; returns `{ available: false }` in Node tests or GitHub Pages).
- `export async function runLinter(files, options = {})` -> `{ ok: boolean, topModule: string, analysis: object, messages: Array<{ severity, code, file, line, message }>, log: string }`
- `export async function runFullSynthesis(files, xdcText = '', options = {})` ->
  Uses `/api/synthesize` if `options.preferBackend !== false` and backend is online; otherwise runs `@yowasp/yosys` directly (in Node: `import('@yowasp/yosys')`; in Browser: tries `/vendor/yowasp-yosys/bundle.js` then `https://cdn.jsdelivr.net/npm/@yowasp/yosys@0.71.188-dev.1267/gen/bundle.js`).
  - Verified Yosys scripts:
    1. **RTL Elaboration JSON**: `read_verilog -sv ...; hierarchy -check -top <top>; proc; opt_expr; opt_clean; check; write_json rtl.json`
    2. **Simulation Gate/Word Netlist JSON**: `read_verilog -sv ...; hierarchy -check -top <top>; proc; flatten; opt_expr; opt_clean; memory_nordff; memory_map; opt -fast; simplemap; opt_clean; write_json sim.json`
    3. **Artix-7 XC7 Synthesis + STA + JSON**:
       `read_verilog -sv ...; synth_xilinx -family xc7 -top <top> -run :map_luts; simplemap; techmap -map __gate2lut.v; opt_lut; clean; techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=6; xilinx_dffopt; opt_lut_ins -tech xilinx; ltp; sta; synth_xilinx -family xc7 -top <top> -run finalize:edif; stat -tech xilinx -json; write_json xc7.json`
  - Returns:
    `{ ok, engine, topModule, topPorts, hierarchy, rtlJson, xc7Json, simJson, utilization, timing, power, drc, messages, log, durationMs }`

---

### 2.3 `public/js/core/jit-sim-engine.js` (Agent 03)
Must work in BOTH Browser and Node.js:
- `export class Basys3JitSimulator`:
  - `constructor()`
  - `compile(simJson, topModule, pinAssignments = {})` -> compiles Yosys `simJson` (supporting ALL `simplemap` cells: `$_NOT_`, `$_BUF_`, `$_AND_`, `$_NAND_`, `$_OR_`, `$_NOR_`, `$_XOR_`, `$_XNOR_`, `$_ANDNOT_`, `$_ORNOT_`, `$_MUX_`, `$_AOI3_`, `$_OAI3_`, `$_AOI4_`, `$_OAI4_`, `$_TBUF_`, AND ALL `$_DFF_*`, `$_DFFE_*`, `$_SDFF_*`, `$_SDFFE_*`, `$_DFFSR_*`, `$_DFFSRE_*`, `$_ALDFF*`, `$_DLATCH_*` polarity combinations `[P/N][P/N][0/1]`, plus any word-level fallback `$add/$sub/$and/$or/$xor/$not/$mux/$pmux/$eq/$ne/$lt/$le/$gt/$ge/$shl/$shr/$dff/$adff/$sdff` if unmapped!) into a topologically sorted JS `new Function(...)` evaluator!
  - Handles combinational feedback loops gracefully (iterative relaxation up to 4 passes if SCC detected instead of crashing).
  - **Board State & Peripherals**:
    - `reset()`
    - `setSwitch(index, on)` / `setSwitchesWord(uint16)` / `getSwitchesWord()`
    - `setButton(nameOrIndex, pressed, { bounce = false } = {})` (`'btnC'|'btnU'|'btnL'|'btnR'|'btnD'`, when `bounce: true` injects realistic deterministic/pseudo-random 2.5ms chatter bursts across ~250,000 cycles at 100MHz or proportional to batch speed!)
    - `enqueueUartRxBytes(bytesOrString, baudRate = 115200, clockHz = 100_000_000)` -> schedules bit-level start(`0`), 8 data bits LSB-first, stop(`1`) on `RsRx` (`B18`)!
    - `setPmodInput(header, bitIndex, val)` (`JA/JB/JC/JXADC`)
    - `setTurboMode(enabled, prescaleFactor = 1000)` -> when enabled, detects wide counter chains or runs accelerated clock bursts / fast-forwards constant comparator thresholds safely so slow human blinkers (`24..32` bit counters) toggle visibly!
    - `stepCycles(count, options = {})` -> runs `count` full clock cycles (`clk=0` -> eval comb -> `clk=1` rising edge FF update -> eval comb) and returns snapshot:
      ```js
      {
        cycles: number,             // total simulated cycles
        simTimeNs: number,          // cycles * 10
        ledDuty: Float32Array(16),  // 0.0 .. 1.0 brightness for LD0..LD15 over this batch
        ledMask: number,            // instantaneous 16-bit integer
        sevenSeg: {                 // Active-low integrated across batch + 16ms EMA persistence!
          digits: [Float32Array(8), Float32Array(8), Float32Array(8), Float32Array(8)], // [digit 0..3][seg a..g, dp] brightness 0..1
          rawAn: number,            // instantaneous 4-bit an[3:0]
          rawSeg: number,           // instantaneous 8-bit {dp, seg[6:0]}
          multiplexHz: number,      // detected AN scan rate
          ghostingWarning: boolean  // true if >1 AN bit held low simultaneously with changing/active segments
        },
        vgaSamples: Uint32Array | null, // packed (hsync<<13 | vsync<<12 | r<<8 | g<<4 | b) sampled every 4 cycles (25 MHz) when vgaConnected
        uartTxTransitions: Array<[number, number]>, // [cycle, bitVal] transitions on RsTx (A18)
        pmod: { JA: number, JB: number, JC: number, JXADC: number },
        ilaSamples: Array | null    // sampled internal/port watch signals
      }
      ```
    - `listProbes()` / `setWatchedProbes(signalNames)` -> lets Virtual ILA watch any top port or internal named wire!

---

### 2.4 `public/js/core/behavioral-sim.js` (Agent 04)
Must work in BOTH Browser and Node.js:
- `export function parseVcd(vcdText)` -> `{ timescale: string, timescalePs: number, endTime: number, signals: Array<{ id: string, name: string, fullName: string, scope: string, width: number, transitions: Array<[number, string]> }> }`
- `export function serializeVcd(simResult)` -> valid IEEE-1364 `.vcd` string.
- `export async function runBehavioralSimulation({ files, simTop, maxCycles = 50000, maxTimeNs = 100000, preferBackend = true })` ->
  - First checks `/api/simulate` if `preferBackend` and backend has `iverilog`/`xsim`;
  - Otherwise runs **100% Built-in IEEE-1364 Behavioral Testbench + DUT Simulator**:
    - Supports testbench constructs (`timescale`, `reg`/`wire`/`integer`/`parameter`/`localparam`, `initial begin ... end`, `always #5 clk = ~clk;`, `always @(posedge/negedge ... or *)`, `#delay`, `repeat(N)`, `for`, `while`, `if/else`, `case/casez/casex`, blocking `=` & non-blocking `<=` NBA queue, `$display`, `$write`, `$monitor`, `$time`, `$realtime`, `$dumpfile`, `$dumpvars`, `$finish`, `$stop`, `$signed`, `$unsigned`, `$random`, bit-select `x[i]`, part-select `x[7:0]`, `x[i +: 4]`, concatenation `{a, b}`, replication `{4{a}}`, ternary `?:`, arithmetic/bitwise/logical/shift operators, and instantiating DUT submodules — compiling synthesizable DUT submodules through Yosys `simJson` + `Basys3JitSimulator` OR evaluating AST directly so ANY multi-module Basys 3 design + testbench runs accurately in pure JS!).
  - Returns `{ ok: boolean, engine: string, vcdText: string, waveform: object, consoleOutput: string[], messages: Array, durationMs: number }`.

---

### 2.5 `public/js/hardware/basys3-board-ui.js` & `public/styles/basys3-board.css` (Agent 05)
- `export class VirtualBasys3Board`:
  - `constructor(containerEl, callbacks = {})` (`callbacks`: `{ onPinClick, onStateChange, onLog }`)
  - `attachSimulator(jitSim, synthesisResult)`
  - `start()`, `pause()`, `reset()`, `step(cycles = 1)`
  - `setBitfileLoaded(loaded, designName = '')` (lights green `DONE` LED on Basys 3 PCB!)
  - `destroy()`
  - Renders full Digilent Basys 3 blue PCB + toolbar (Run/Pause, Step +1, Step +1K, Reset, Clock Speed & Prescaler Turbo toggle, Mechanical Button Bounce toggle, Quick SW Hex input, DONE LED, Simulated Time & MHz meter, Virtual ILA mini-waveform strip, and hosts containers `#basys3-vga-mount`, `#basys3-uart-mount`, `#basys3-pmod-mount` for Agent 06's peripherals!).

---

### 2.6 `public/js/hardware/basys3-vga-uart.js` (Agent 06)
- `export class Basys3VgaMonitor`:
  - `constructor(containerEl)`
  - `reset()`
  - `feedPackedSamples(packedUint32Array)` — processes 25 MHz pixel samples `(hsync<<13 | vsync<<12 | r4<<8 | g4<<4 | b4)` across standard `800x525` (`640x480` active, H: front 16 / sync 96 / back 48; V: front 10 / sync 2 / back 33) frame state machine and blits `640x480` Canvas at 60fps! Shows sync status (`LOCKED 640x480@60Hz` vs `NO SIGNAL`), frame counter, scanline filter toggle, PNG snapshot.
- `export class Basys3UartTerminal`:
  - `constructor(containerEl, { onSendBytes, defaultBaud = 115200 } = {})`
  - `feedTxTransitions(transitions, totalCycles, clockHz = 100_000_000)` — bit-accurate 8N1 async state machine decoding `RsTx` transitions into bytes!
  - `reset()`, `setBaudRate(baud)`
- `export class Basys3PmodInspector`:
  - `constructor(containerEl, { onToggleInput } = {})`
  - `updateOutputs(pmodState)`

---

### 2.7 `public/index.html` & `public/styles/vivado-theme.css` (Agent 07)
Must replicate the **Vivado 2025.2 Desktop UI** cleanly with these exact canonical DOM IDs so `app-main.js` binds cleanly:
- Header / Menu / Toolbar:
  - `#vivado-menubar`, `#quick-access-input`, `#top-status-badge`, `#layout-preset-select`, `#theme-toggle-btn`, `#demo-project-select`
  - Toolbar buttons: `#btn-new-file`, `#btn-save-project`, `#btn-run-linter`, `#btn-run-sim`, `#btn-run-synth`, `#btn-run-impl`, `#btn-gen-bitstream`, `#btn-open-hw`, `#btn-export-vivado`
- Left `Flow Navigator` (`#flow-navigator`):
  - Action items with `data-flow-action="..."`:
    `settings`, `add-sources`, `language-templates`, `ip-catalog`, `open-block-design`, `run-simulation`, `run-linter`, `open-elaborated`, `run-synthesis`, `open-synthesized`, `run-implementation`, `open-implemented`, `generate-bitstream`, `open-hw-manager`
- Center-Left Dock:
  - `#sources-tree`, `#sources-tab-hierarchy`, `#sources-tab-libraries`, `#sources-tab-compile-order`, `#btn-add-source`
  - `#properties-content`
- Main Workspace Tabs (`#workspace-tabbar` + `#workspace-panels`):
  - `#panel-summary` (`Project Summary` — `Overview | Dashboard` matching Vivado 2025.2 screenshot: Settings card `xc7a35tcpg236-1`, Synthesis status card, Implementation status card, Timing card, DRC card, Resource Utilization bars & table)
  - `#panel-editor` (multi-file open tabs bar `#editor-file-tabs` + `#code-editor-mount` + line/col status)
  - `#panel-schematic` (`#schematic-mount`)
  - `#panel-waveform` (`#waveform-mount`)
  - `#panel-io-planning` (`#pin-planner-mount`)
  - `#panel-hardware` (`#virtual-basys3-mount`)
  - `#panel-block-design` (`#block-design-mount`)
- Bottom Dock (`#bottom-dock-tabs` + panels):
  - `#dock-tcl` (`#tcl-console-mount`)
  - `#dock-messages` (`#messages-list`, filter badges `#msg-count-error`, `#msg-count-crit`, `#msg-count-warn`, `#msg-count-info`)
  - `#dock-log` (`#compiler-log-output`)
  - `#dock-reports` (`#reports-mount`)
  - `#dock-runs` (`#design-runs-tbody` — exact Vivado `Design Runs` table: `synth_1`, `impl_1`, `Constraints`, `Status`, `WNS`, `TNS`, `WHS`, `THS`, `Total Power`, `Logic Depth`, `LUT`, `FF`, `BRAM`, `DSP`)
- Modals container: `#vivado-modal-root`
- Loads `<script src="./vendor/elk.bundled.js"></script>` and `<script type="module" src="./js/ui/app-main.js"></script>`.

---

### 2.8 `public/js/ui/schematic-viewer.js` (Agent 08)
- `export class VivadoSchematicViewer`:
  - `constructor(containerEl, { onSelectObject } = {})`
  - `async renderNetlist(yosysJson, { mode = 'rtl', topModule = '' } = {})` (`mode`: `'rtl' | 'xc7'`)
  - Uses `window.ELK` (or dynamic `import('elkjs/lib/elk.bundled.js')` if in Node) with `elk.layered`, `FIXED_POS` ports, `ORTHOGONAL` routing.
  - Renders authentic schematic shapes (`LUT1..6` showing `INIT` hex, `FDRE/FDCE` with clock triangle, `CARRY4`, `IBUF/OBUF/BUFG`, MUX trapezoids, IEEE gates, arithmetic blocks), T-junction dots, click-to-highlight net, search filter, RTL <-> XC7 mode switch, Zoom/Fit, Export SVG/PNG.

---

### 2.9 `public/js/ui/waveform-viewer.js` (Agent 09)
- `export class VivadoWaveformViewer`:
  - `constructor(containerEl, { onSelectSignal } = {})`
  - `loadWaveform(parsedVcd, rawVcdText = '')`
  - Interactive High-DPI Canvas with signal scope tree, value column at Primary Cursor, multi-radix (`hex`, `bin`, `udec`, `sdec`, `ascii`), expandable multi-bit bus lanes, Cursor 1 & Cursor 2 with `ΔT` + `MHz`, edge-snap buttons, zoom in/out/fit, `.vcd` download button.

---

### 2.10 `public/js/ui/pin-planner-tcl.js` (Agent 10)
- `export class VivadoPinPlanner`:
  - `constructor(containerEl, { onUpdateXdc, onSelectObject } = {})`
  - `setDesignContext({ topPorts, xdcText, drcList })`
  - Renders `cpg236` BGA Package Pin Map (`A1..W19`) + Vivado `I/O Ports` editable table + `"Auto-Assign Basys 3 Pins"` button + `"Generate clean basys3.xdc"` sync!
- `export class VivadoTclConsole`:
  - `constructor(containerEl, commandHandlers = {})`
  - `print(text, level = 'info')`
  - `execute(cmdLine)`
- `export function renderReportsPanel(containerEl, synthesisResult)`
- `export function openTemplatesModal(modalRoot, onInsertSnippet)`
- `export function openIpCatalogModal(modalRoot, onAddIpFile)`

---

### 2.11 `server/index.js` & `server/toolchains.js` (Agent 11)
- HTTP + WebSocket server on `process.env.PORT || 8080`.
- Serves `public/` statically AND serves `/vendor/yowasp-yosys/*` mapped to `node_modules/@yowasp/yosys/gen/*` with proper `application/wasm` MIME type!
- API routes:
  - `GET /api/health`
  - `POST /api/lint` (`{ files, topModule }`)
  - `POST /api/synthesize` (`{ files, xdcText, topModule }`) — uses native `yosys` binary if installed (e.g. in Codespaces Ubuntu!) OR falls back seamlessly to `runFullSynthesis` from `../public/js/core/yosys-compile.js` (`@yowasp/yosys` WASM)!
  - `POST /api/simulate` (`{ files, simTop, maxTimeNs }`) — uses native `iverilog` + `vvp` if installed (Codespaces!), or Vivado `xvlog/xelab/xsim` if present, or falls back to `runBehavioralSimulation` from `../public/js/core/behavioral-sim.js`!
  - `POST /api/export-vivado` (`{ projectName, files, xdcText, topModule }`) — returns complete Vivado 2025.2 Tcl project recreation bundle.
- Exports `createVivadoWebServer()` so `tests/verify-all.mjs` can import, start on an ephemeral port, test all endpoints, and close cleanly!

---

### 2.12 `public/js/examples/demo-projects.js` (Agent 13)
- `export const DEMO_PROJECTS` — Array of 6 complete Basys 3 project objects:
  ```js
  {
    id: string,
    name: string,
    title: string,
    description: string,
    topModule: string,
    simTop: string,
    recommendedTurbo: boolean,
    files: Array<{ path: string, type: 'verilog'|'xdc'|'sim', content: string }>
  }
  ```
  Must include:
  1. `basys3_alu_7seg` (Default project: 16-SW ALU + Hex 7-Seg + 16 LEDs)
  2. `basys3_stopwatch_debounce` (4-Digit Multiplexed Active-Low 7-Seg Stopwatch + Button Debouncer)
  3. `basys3_pwm_knight_rider` (16-LED PWM Breathing Chaser)
  4. `basys3_vga_bars_pong` (640x480 @ 60Hz 25MHz VGA Color Bars & Movable Box)
  5. `basys3_uart_echo` (115200 Baud 8N1 UART TX/RX Hardware Echo & Banner)
  6. `basys3_traffic_fsm` (Intersection Traffic Controller FSM + 7-Seg Countdown)
