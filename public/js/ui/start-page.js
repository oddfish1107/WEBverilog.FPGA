/**
 * WEBverilog.FPGA — AMD Vivado 2025.2 ML Edition Start Page
 * File: public/js/ui/start-page.js
 *
 * Authentic Vivado 2025.2 Start Page with Quick Start, Tasks, Learning Center,
 * Recent Projects (with right-click context menu & full drag-and-drop restore),
 * collapsible Tcl Console, 4-Step New Project Wizard, Open Project dialog,
 * Categorized Example Project Gallery, and Learning Center Modals.
 */

import { ARTIX7_TARGET_CATALOG, getTargetBoardById } from '../core/project-store.js';

const DEFAULT_BOARD = getTargetBoardById('basys3');

const BASYS3_SPECS = {
  board: DEFAULT_BOARD.boardName,
  boardPart: DEFAULT_BOARD.boardPart,
  part: DEFAULT_BOARD.part,
  family: DEFAULT_BOARD.family,
  luts: DEFAULT_BOARD.luts.toLocaleString('en-US'),
  ffs: DEFAULT_BOARD.ffs.toLocaleString('en-US'),
  brams: `${DEFAULT_BOARD.brams} (${(DEFAULT_BOARD.brams * 36).toLocaleString('en-US')} Kb)`,
  dsps: `${DEFAULT_BOARD.dsps} DSP48E1`,
  ios: `${DEFAULT_BOARD.ios} User I/O`,
  clock: `${DEFAULT_BOARD.clockMhz}.000 MHz (W5)`,
};

function formatProjectTypeLabel(type) {
  const key = String(type || 'rtl').trim().toLowerCase();
  if (key === 'io-planning' || key === 'io_planning') return 'I/O Planning Project';
  if (key === 'post-synth' || key === 'post_synth' || key === 'post-synthesis') return 'Post-Synthesis Project';
  return 'RTL Project';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeProjectName(raw, fallback = 'project_1') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `proj_${cleaned}` : cleaned;
}

function sanitizeModuleName(raw, fallback = 'top') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '_');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `m_${cleaned}` : cleaned;
}

function formatTimestamp(ts) {
  if (!ts) return 'Just now';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildStarterVerilog(moduleName, withStarterLogic, targetBoard = DEFAULT_BOARD) {
  const board = targetBoard || DEFAULT_BOARD;
  if (!withStarterLogic) {
    return [
      `// ============================================================================`,
      `// Project RTL Top Module: ${moduleName}`,
      `// Target: ${board.boardName} (${board.part})`,
      `// ============================================================================`,
      `\`timescale 1ns / 1ps`,
      ``,
      `module ${moduleName} (`,
      `    input  wire        clk,`,
      `    input  wire        btnC,`,
      `    input  wire [15:0] sw,`,
      `    output wire [15:0] led`,
      `);`,
      `    assign led = sw;`,
      `endmodule`,
      ``,
    ].join('\n');
  }
  return [
    `// ============================================================================`,
    `// ${board.boardName} Starter Template: ${moduleName}`,
    `// Target: ${board.boardName} (${board.part})`,
    `// Maps switches to LEDs with synchronous heartbeat counter on led[15]`,
    `// ============================================================================`,
    `\`timescale 1ns / 1ps`,
    ``,
    `module ${moduleName} (`,
    `    input  wire        clk,`,
    `    input  wire        btnC,`,
    `    input  wire [15:0] sw,`,
    `    output wire [15:0] led`,
    `);`,
    `    reg [25:0] hb_cnt = 26'd0;`,
    ``,
    `    always @(posedge clk) begin`,
    `        if (btnC) begin`,
    `            hb_cnt <= 26'd0;`,
    `        end else begin`,
    `            hb_cnt <= hb_cnt + 26'd1;`,
    `        end`,
    `    end`,
    ``,
    `    assign led[14:0] = sw[14:0];`,
    `    assign led[15]   = sw[15] ^ hb_cnt[25];`,
    `endmodule`,
    ``,
  ].join('\n');
}

function buildStarterXdc(targetBoard = DEFAULT_BOARD) {
  const board = targetBoard || DEFAULT_BOARD;
  if (board.id !== 'basys3') {
    const periodNs = (1000 / (Number(board.clockMhz) || 100)).toFixed(2);
    const halfNs = (Number(periodNs) / 2).toFixed(2);
    return [
      `## ${board.boardName} Starter XDC Constraints (${board.part})`,
      `## Board Part: ${board.boardPart}`,
      `## Reference Clock: ${board.clockMhz} MHz`,
      `create_clock -add -name sys_clk_pin -period ${periodNs} -waveform {0 ${halfNs}} [get_ports clk]`,
      ``,
      `## Assign PACKAGE_PIN and IOSTANDARD constraints in I/O Pin Planner or XDC editor`,
      `## Example:`,
      `## set_property -dict { PACKAGE_PIN E3 IOSTANDARD LVCMOS33 } [get_ports clk]`,
      ``,
    ].join('\n');
  }
  return [
    `## Digilent Basys 3 Master XDC Subset (${BASYS3_SPECS.part})`,
    `set_property -dict { PACKAGE_PIN W5 IOSTANDARD LVCMOS33 } [get_ports clk]`,
    `create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]`,
    `set_property -dict { PACKAGE_PIN U18 IOSTANDARD LVCMOS33 } [get_ports btnC]`,
    ``,
    `## Switches sw[15:0]`,
    `set_property -dict { PACKAGE_PIN V17 IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]`,
    `set_property -dict { PACKAGE_PIN V16 IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]`,
    `set_property -dict { PACKAGE_PIN W16 IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]`,
    `set_property -dict { PACKAGE_PIN W17 IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]`,
    `set_property -dict { PACKAGE_PIN W15 IOSTANDARD LVCMOS33 } [get_ports {sw[4]}]`,
    `set_property -dict { PACKAGE_PIN V15 IOSTANDARD LVCMOS33 } [get_ports {sw[5]}]`,
    `set_property -dict { PACKAGE_PIN W14 IOSTANDARD LVCMOS33 } [get_ports {sw[6]}]`,
    `set_property -dict { PACKAGE_PIN W13 IOSTANDARD LVCMOS33 } [get_ports {sw[7]}]`,
    `set_property -dict { PACKAGE_PIN V2  IOSTANDARD LVCMOS33 } [get_ports {sw[8]}]`,
    `set_property -dict { PACKAGE_PIN T3  IOSTANDARD LVCMOS33 } [get_ports {sw[9]}]`,
    `set_property -dict { PACKAGE_PIN T2  IOSTANDARD LVCMOS33 } [get_ports {sw[10]}]`,
    `set_property -dict { PACKAGE_PIN R3  IOSTANDARD LVCMOS33 } [get_ports {sw[11]}]`,
    `set_property -dict { PACKAGE_PIN W2  IOSTANDARD LVCMOS33 } [get_ports {sw[12]}]`,
    `set_property -dict { PACKAGE_PIN U1  IOSTANDARD LVCMOS33 } [get_ports {sw[13]}]`,
    `set_property -dict { PACKAGE_PIN T1  IOSTANDARD LVCMOS33 } [get_ports {sw[14]}]`,
    `set_property -dict { PACKAGE_PIN R2  IOSTANDARD LVCMOS33 } [get_ports {sw[15]}]`,
    ``,
    `## LEDs led[15:0]`,
    `set_property -dict { PACKAGE_PIN U16 IOSTANDARD LVCMOS33 } [get_ports {led[0]}]`,
    `set_property -dict { PACKAGE_PIN E19 IOSTANDARD LVCMOS33 } [get_ports {led[1]}]`,
    `set_property -dict { PACKAGE_PIN U19 IOSTANDARD LVCMOS33 } [get_ports {led[2]}]`,
    `set_property -dict { PACKAGE_PIN V19 IOSTANDARD LVCMOS33 } [get_ports {led[3]}]`,
    `set_property -dict { PACKAGE_PIN W18 IOSTANDARD LVCMOS33 } [get_ports {led[4]}]`,
    `set_property -dict { PACKAGE_PIN U15 IOSTANDARD LVCMOS33 } [get_ports {led[5]}]`,
    `set_property -dict { PACKAGE_PIN U14 IOSTANDARD LVCMOS33 } [get_ports {led[6]}]`,
    `set_property -dict { PACKAGE_PIN V14 IOSTANDARD LVCMOS33 } [get_ports {led[7]}]`,
    `set_property -dict { PACKAGE_PIN V13 IOSTANDARD LVCMOS33 } [get_ports {led[8]}]`,
    `set_property -dict { PACKAGE_PIN V3  IOSTANDARD LVCMOS33 } [get_ports {led[9]}]`,
    `set_property -dict { PACKAGE_PIN W3  IOSTANDARD LVCMOS33 } [get_ports {led[10]}]`,
    `set_property -dict { PACKAGE_PIN U3  IOSTANDARD LVCMOS33 } [get_ports {led[11]}]`,
    `set_property -dict { PACKAGE_PIN P3  IOSTANDARD LVCMOS33 } [get_ports {led[12]}]`,
    `set_property -dict { PACKAGE_PIN N3  IOSTANDARD LVCMOS33 } [get_ports {led[13]}]`,
    `set_property -dict { PACKAGE_PIN P1  IOSTANDARD LVCMOS33 } [get_ports {led[14]}]`,
    `set_property -dict { PACKAGE_PIN L1  IOSTANDARD LVCMOS33 } [get_ports {led[15]}]`,
    ``,
  ].join('\n');
}

function classifyDemoCategory(demo) {
  const explicit = String(demo?.category || '').trim();
  if (explicit) {
    return explicit;
  }
  const hay = `${demo?.id || ''} ${demo?.name || ''} ${demo?.title || ''}`.toLowerCase();
  if (hay.includes('voicebridge 2026') || hay.includes('voicebridge_2026') || hay.includes('voicebridge2026')) {
    return 'VoiceBridge 2026';
  }
  if (hay.includes('vivado classic') || hay.includes('vivado_classic') || hay.includes('bft') || hay.includes('wavegen') || hay.includes('cpu_hdl')) {
    return 'Vivado Classic';
  }
  if (hay.includes('voicebridge') || hay.includes('lab 1') || hay.includes('lab 2') || hay.includes('lab 3') || hay.includes('lab1') || hay.includes('lab2') || hay.includes('lab3')) {
    return 'Voicebridge Competition Labs';
  }
  if (hay.includes('microblaze') || hay.includes('riscv') || hay.includes('rv32')) {
    return 'RISC-V SoC';
  }
  return 'Basys 3 Reference Designs';
}

function renderBannerMeshSvg(variant) {
  if (variant === 'quickstart') {
    return `
      <svg class="vsp-banner-mesh" viewBox="0 0 420 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0,48 C90,12 190,62 290,22 C350,0 390,18 420,8 L420,60 L0,60 Z" fill="#ffffff" opacity="0.22" />
        <path d="M0,34 C110,58 210,8 320,38 C365,50 395,30 420,24" fill="none" stroke="#ffffff" stroke-width="1.2" opacity="0.45" />
        <polygon points="315,0 385,0 355,60 285,60" fill="#ffffff" opacity="0.12" />
      </svg>`;
  }
  if (variant === 'tasks') {
    return `
      <svg class="vsp-banner-mesh" viewBox="0 0 420 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0,52 C110,16 230,56 340,16 C378,2 400,12 420,6 L420,60 L0,60 Z" fill="#ffffff" opacity="0.34" />
        <path d="M0,26 C90,48 180,10 290,34 C350,48 390,26 420,18" fill="none" stroke="#ffffff" stroke-width="1.3" opacity="0.55" />
      </svg>`;
  }
  return `
    <svg class="vsp-banner-mesh" viewBox="0 0 420 60" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0,44 C130,6 240,56 360,18 C390,8 408,16 420,12 L420,60 L0,60 Z" fill="#ffffff" opacity="0.28" />
      <polygon points="270,0 340,0 305,60 235,60" fill="#ffffff" opacity="0.14" />
    </svg>`;
}

const CHEVRON_SVG = `<svg class="vsp-action-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const PROJECT_ICON_SVG = `<svg class="vsp-recent-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.5" y="2" width="13" height="12" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M4.5 5.5H11.5M4.5 8.5H9.5M4.5 11.2H8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`;

/* ============================================================================
 * 1. EXPORTED MARKUP HELPER — renderStartPageMarkup()
 * ============================================================================ */

export function renderStartPageMarkup({
  storageLabel = 'Workspace: Browser IndexedDB + Portable ZIP',
  isLocalDisk = false,
  supportsLocalFs = false,
  recentCount = 0,
} = {}) {
  return `
    <div class="vsp-root" data-vsp-root>
      <!-- Top Minimal Branding Bar -->
      <header class="vsp-header">
        <div class="vsp-brand-lockup">
          <svg class="vsp-amd-vivado-svg" viewBox="0 0 218 32" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="AMD Vivado">
            <!-- AMD Arrow Mark -->
            <g transform="translate(0,4)">
              <polygon points="0,0 24,0 17.5,6.5 6.5,6.5" fill="currentColor"/>
              <polygon points="24,0 24,24 17.5,17.5 17.5,6.5" fill="currentColor"/>
              <polygon points="0,24 0,10.5 6.5,10.5 6.5,17.5 13.5,17.5 13.5,24" fill="currentColor"/>
            </g>
            <text x="32" y="23" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="800" letter-spacing="0.04em" fill="currentColor">AMD</text>
            <line x1="88" y1="6" x2="88" y2="26" stroke="currentColor" stroke-opacity="0.28" stroke-width="1.2"/>
            <text x="99" y="23" font-family="Segoe UI, Arial, sans-serif" font-size="21" font-weight="300" letter-spacing="0.01em" fill="currentColor">Vivado</text>
          </svg>
          <div class="vsp-edition-meta">
            <span class="vsp-edition-title">ML Edition</span>
            <span class="vsp-edition-version">v2025.2 (64-bit Web Studio)</span>
          </div>
        </div>

        <div class="vsp-header-actions">
          <span class="vsp-storage-badge" data-vsp-storage-badge>
            <span class="vsp-storage-dot ${isLocalDisk ? '' : 'is-browser'}"></span>
            <span data-vsp-storage-label>${escapeHtml(storageLabel)}</span>
          </span>
          <button type="button" class="vsp-btn" data-vsp-action="backup-workspace">Backup All Projects (.zip)</button>
          ${
            supportsLocalFs
              ? `<button type="button" class="vsp-btn" data-vsp-action="link-local-folder">Link Local projects/ Folder</button>`
              : ''
          }
        </div>
      </header>

      <!-- Two-Column Start Page Body -->
      <div class="vsp-body-scroll">
        <div class="vsp-grid">
          <!-- Left Column: Quick Start, Tasks, Learning Center -->
          <div class="vsp-left-col">
            <!-- Card 1: Quick Start -->
            <section class="vsp-card" aria-label="Quick Start">
              <div class="vsp-card-banner vsp-card-banner--quickstart">
                ${renderBannerMeshSvg('quickstart')}
                <span class="vsp-card-banner-title">Quick Start</span>
                <span class="vsp-card-banner-sub">RTL &amp; Reference Flows</span>
              </div>
              <div class="vsp-card-links">
                <button type="button" class="vsp-action-link" data-vsp-action="create-project">
                  <span class="vsp-action-link-main">
                    <span class="vsp-action-link-label">Create Project</span>
                    <span class="vsp-action-link-desc">Launch the 4-step Vivado New Project Wizard for Artix-7 Boards &amp; Parts</span>
                  </span>
                  ${CHEVRON_SVG}
                </button>
                <button type="button" class="vsp-action-link" data-vsp-action="open-project">
                  <span class="vsp-action-link-main">
                    <span class="vsp-action-link-label">Open Project</span>
                    <span class="vsp-action-link-desc">Open a saved workspace project, local folder (.xpr), or .zip archive</span>
                  </span>
                  ${CHEVRON_SVG}
                </button>
                <button type="button" class="vsp-action-link" data-vsp-action="open-example">
                  <span class="vsp-action-link-main">
                    <span class="vsp-action-link-label">Open Example Project</span>
                    <span class="vsp-action-link-desc">Browse VoiceBridge 2026, Vivado Classic, MicroBlaze-V RV32I SoC, and Basys 3 designs</span>
                  </span>
                  ${CHEVRON_SVG}
                </button>
              </div>
            </section>

            <!-- Card 2: Tasks -->
            <section class="vsp-card" aria-label="Tasks">
              <div class="vsp-card-banner vsp-card-banner--tasks">
                ${renderBannerMeshSvg('tasks')}
                <span class="vsp-card-banner-title">Tasks</span>
                <span class="vsp-card-banner-sub">IP &amp; Target Hardware</span>
              </div>
              <div class="vsp-card-links">
                <button type="button" class="vsp-action-link" data-vsp-action="manage-ip">
                  <span class="vsp-action-link-main">
                    <span class="vsp-action-link-label">Manage IP</span>
                    <span class="vsp-action-link-desc">Configure and generate synthesizable Artix-7 IP cores (.v, .veo, .xci)</span>
                  </span>
                  ${CHEVRON_SVG}
                </button>
                <button type="button" class="vsp-action-link" data-vsp-action="open-hardware-manager">
                  <span class="vsp-action-link-main">
                    <span class="vsp-action-link-label">Open Hardware Manager</span>
                    <span class="vsp-action-link-desc">Connect directly to the Virtual Digilent Basys 3 (xc7a35tcpg236-1)</span>
                  </span>
                  ${CHEVRON_SVG}
                </button>
              </div>
            </section>

            <!-- Card 3: Learning Center -->
            <section class="vsp-card" aria-label="Learning Center">
              <div class="vsp-card-banner vsp-card-banner--learning">
                ${renderBannerMeshSvg('learning')}
                <span class="vsp-card-banner-title">Learning Center</span>
                <span class="vsp-card-banner-sub">Documentation &amp; Guides</span>
              </div>
              <div class="vsp-card-links">
                <button type="button" class="vsp-action-link" data-vsp-action="learning-docs">
                  <span class="vsp-action-link-main">
                    <span class="vsp-action-link-label">Documentation and Tutorials</span>
                    <span class="vsp-action-link-desc">Basys 3 pinout reference, Voicebridge Labs 1-3, RV32I memory map</span>
                  </span>
                  ${CHEVRON_SVG}
                </button>
                <button type="button" class="vsp-action-link" data-vsp-action="learning-videos">
                  <span class="vsp-action-link-main">
                    <span class="vsp-action-link-label">Quick Take Videos</span>
                    <span class="vsp-action-link-desc">Interactive guided workflows from RTL creation to bitstream programming</span>
                  </span>
                  ${CHEVRON_SVG}
                </button>
                <button type="button" class="vsp-action-link" data-vsp-action="learning-whats-new">
                  <span class="vsp-action-link-main">
                    <span class="vsp-action-link-label">What's New in 2025.2</span>
                    <span class="vsp-action-link-desc">Release highlights for Vivado 2025.2 Web Studio &amp; Portable Workspaces</span>
                  </span>
                  ${CHEVRON_SVG}
                </button>
              </div>
            </section>
          </div>

          <!-- Right Column: Recent Projects Panel -->
          <section class="vsp-recent-panel" aria-label="Recent Projects" data-vsp-recent-panel>
            <div class="vsp-recent-header">
              <div class="vsp-recent-title-group">
                <h2 class="vsp-recent-title">Recent Projects</h2>
                <span class="vsp-recent-count" data-vsp-recent-count>${recentCount}</span>
              </div>
              <div class="vsp-recent-tools">
                <input
                  type="search"
                  class="vsp-search-input"
                  placeholder="Filter recent projects..."
                  aria-label="Filter recent projects"
                  data-vsp-recent-search
                />
                <button type="button" class="vsp-btn vsp-btn-sm" data-vsp-action="restore-drop-trigger">
                  Restore / Drop projects/ or .zip
                </button>
              </div>
            </div>

            <div class="vsp-recent-list" data-vsp-recent-list></div>

            <div class="vsp-recent-footer-drop">
              <span>Drag and drop a <code>projects/</code> folder, a Vivado project folder (<code>.xpr</code>), or a <code>.zip</code> backup anywhere on this page.</span>
              <span>Right-click any project for options</span>
            </div>
          </section>
        </div>
      </div>

      <!-- Bottom Collapsible Tcl Console Tab Bar -->
      <div class="vsp-tcl-dock" data-vsp-tcl-dock>
        <div class="vsp-tcl-bar">
          <button type="button" class="vsp-tcl-tab-btn" data-vsp-action="toggle-tcl">
            <span>Tcl Console</span>
            <span data-vsp-tcl-caret>&#9652;</span>
          </button>
          <span class="vsp-tcl-bar-hint">Commands: list_projects | create_project &lt;name&gt; | open_project &lt;name&gt; | help</span>
        </div>
        <div class="vsp-tcl-body">
          <div class="vsp-tcl-output" data-vsp-tcl-output>Vivado v2025.2 ML Edition (Web Studio) — Start Page Tcl Console
Type 'help' for available Start Page Tcl commands.</div>
          <form class="vsp-tcl-input-row" data-vsp-tcl-form>
            <span class="vsp-tcl-prompt">Tcl&gt;</span>
            <input type="text" class="vsp-tcl-input" placeholder="Enter Tcl command (e.g. create_project my_alu)..." autocomplete="off" data-vsp-tcl-input />
          </form>
        </div>
      </div>

      <!-- Full Drag-and-Drop Restore Overlay -->
      <div class="vsp-drop-overlay" aria-hidden="true">
        <div class="vsp-drop-card">
          <div class="vsp-drop-card-title">Drop projects/ folder, Vivado project folder, or .zip backup to restore all projects</div>
          <div class="vsp-drop-card-sub">Supports multi-project workspace backups, .xpr project directories, and standalone .v / .sv / .xdc sources</div>
        </div>
      </div>

      <input type="file" hidden multiple accept=".zip,.xpr,.v,.sv,.vh,.xdc,.mem,.hex,.xci" data-vsp-hidden-restore-input />
    </div>
  `.trim();
}

/* ============================================================================
 * 2. VIVADO START PAGE CLASS
 * ============================================================================ */

export class VivadoStartPage {
  constructor(containerEl, modalRootEl, callbacks = {}) {
    this.containerEl = containerEl;
    this.modalRootEl = modalRootEl || (typeof document !== 'undefined' ? document.body : null);
    this.callbacks = callbacks || {};
    this._projects = [];
    this._storageMeta = null;
    this._filterText = '';
    this._dragDepth = 0;
    this._contextMenuEl = null;
    this._boundCloseContext = () => this._closeContextMenu();
    this._mounted = false;

    if (this.containerEl && typeof document !== 'undefined') {
      if (!this.containerEl.id) this.containerEl.id = 'vivado-start-page';
      this._mount();
    }
  }

  _supportsLocalFs() {
    return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
  }

  _getStorageMeta() {
    if (this._storageMeta) return this._storageMeta;
    if (typeof this.callbacks.getStorageInfo === 'function') {
      return this.callbacks.getStorageInfo() || {};
    }
    return {};
  }

  _formatStorageLabel(meta) {
    if (meta?.label) return meta.label;
    if (meta?.mode === 'disk' || meta?.mode === 'local-disk') {
      const folder = meta.storageDir || 'projects/';
      return `Workspace: ${folder} (Local Disk)`;
    }
    if (meta?.mode === 'linked-folder' || meta?.linkedDirName || meta?.linkedFolder) {
      const folder = meta.linkedDirName || meta.linkedFolder || 'projects/';
      return `Workspace: ${folder} (Linked Folder)`;
    }
    return 'Workspace: Browser IndexedDB + Portable ZIP';
  }

  _mount() {
    const meta = this._getStorageMeta();
    const isLocalDisk = Boolean(
      meta?.mode === 'disk' ||
      meta?.mode === 'local-disk' ||
      meta?.mode === 'linked-folder' ||
      meta?.linkedDirName ||
      meta?.linkedFolder
    );
    this.containerEl.innerHTML = renderStartPageMarkup({
      storageLabel: this._formatStorageLabel(meta),
      isLocalDisk,
      supportsLocalFs: this._supportsLocalFs(),
      recentCount: this._projects.length,
    });
    this._rootEl = this.containerEl.querySelector('[data-vsp-root]');
    this._bindEvents();
    this._mounted = true;

    const initialProjects =
      typeof this.callbacks.getProjects === 'function' ? this.callbacks.getProjects() : [];
    this.refreshRecentProjects(initialProjects || [], meta);
  }

  _bindEvents() {
    if (!this._rootEl) return;

    this._rootEl.addEventListener('click', (ev) => {
      this._closeContextMenu();
      const actionBtn = ev.target.closest('[data-vsp-action]');
      if (actionBtn) {
        const action = actionBtn.getAttribute('data-vsp-action');
        this._handleAction(action);
        return;
      }
      const recentRow = ev.target.closest('[data-vsp-project-id]');
      if (recentRow) {
        const projId = recentRow.getAttribute('data-vsp-project-id');
        if (projId && typeof this.callbacks.onOpenProject === 'function') {
          this.callbacks.onOpenProject(projId);
        }
      }
    });

    // Right-click context menu on Start Page (project row menu or minimal Clear List menu)
    this._rootEl.addEventListener('contextmenu', (ev) => {
      // Allow Shift + Alt + Right-Click for browser DevTools
      if (ev.shiftKey && ev.altKey) {
        this._closeContextMenu();
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();

      const recentRow = ev.target.closest('[data-vsp-project-id]');
      if (recentRow) {
        const projId = recentRow.getAttribute('data-vsp-project-id');
        const project = this._projects.find((p) => String(p.id || p.name) === String(projId));
        if (project) {
          this._openContextMenu(ev.clientX, ev.clientY, project);
          return;
        }
      }

      this._openStartPageContextMenu(ev.clientX, ev.clientY);
    });

    // Recent Projects live search
    const searchInput = this._rootEl.querySelector('[data-vsp-recent-search]');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        this._filterText = searchInput.value;
        this._renderRecentList();
      });
    }

    // Hidden file restore input
    const restoreInput = this._rootEl.querySelector('[data-vsp-hidden-restore-input]');
    if (restoreInput) {
      restoreInput.addEventListener('change', () => {
        if (restoreInput.files && restoreInput.files.length > 0) {
          if (typeof this.callbacks.onImportFiles === 'function') {
            this.callbacks.onImportFiles(restoreInput.files);
          } else if (typeof this.callbacks.onImportDrop === 'function') {
            this.callbacks.onImportDrop({ files: restoreInput.files, items: [] });
          }
          restoreInput.value = '';
        }
      });
    }

    // Full Start Page Drag-and-Drop Portable Workspace Restore
    this._rootEl.addEventListener('dragenter', (ev) => {
      ev.preventDefault();
      this._dragDepth += 1;
      this._rootEl.classList.add('is-drag-over');
    });

    this._rootEl.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    });

    this._rootEl.addEventListener('dragleave', (ev) => {
      ev.preventDefault();
      this._dragDepth = Math.max(0, this._dragDepth - 1);
      if (this._dragDepth === 0) {
        this._rootEl.classList.remove('is-drag-over');
      }
    });

    this._rootEl.addEventListener('drop', (ev) => {
      ev.preventDefault();
      this._dragDepth = 0;
      this._rootEl.classList.remove('is-drag-over');
      if (ev.dataTransfer && typeof this.callbacks.onImportDrop === 'function') {
        this.callbacks.onImportDrop(ev.dataTransfer);
      }
    });

    // Bottom Tcl Console form
    const tclForm = this._rootEl.querySelector('[data-vsp-tcl-form]');
    if (tclForm) {
      tclForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const input = this._rootEl.querySelector('[data-vsp-tcl-input]');
        if (!input) return;
        const cmd = input.value.trim();
        if (!cmd) return;
        input.value = '';
        this._executeStartPageTcl(cmd);
      });
    }

    document.addEventListener('click', this._boundCloseContext);
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') this._closeContextMenu();
    });
  }

  _handleAction(action) {
    switch (action) {
      case 'create-project':
        this.openCreateProjectWizard();
        break;
      case 'open-project':
        this.openProjectDialog();
        break;
      case 'open-example':
        this.openExampleProjectDialog();
        break;
      case 'manage-ip':
        if (typeof this.callbacks.onOpenManageIp === 'function') {
          this.callbacks.onOpenManageIp();
        }
        break;
      case 'open-hardware-manager':
        if (typeof this.callbacks.onOpenHardwareManager === 'function') {
          this.callbacks.onOpenHardwareManager();
        }
        break;
      case 'learning-docs':
        this.openLearningModal('docs');
        break;
      case 'learning-videos':
        this.openLearningModal('videos');
        break;
      case 'learning-whats-new':
        this.openLearningModal('whats-new');
        break;
      case 'backup-workspace':
        if (typeof this.callbacks.onExportWorkspaceZip === 'function') {
          this.callbacks.onExportWorkspaceZip();
        }
        break;
      case 'link-local-folder':
        if (typeof this.callbacks.onLinkLocalFolder === 'function') {
          this.callbacks.onLinkLocalFolder();
        }
        break;
      case 'restore-drop-trigger': {
        const input = this._rootEl?.querySelector('[data-vsp-hidden-restore-input]');
        if (input) input.click();
        break;
      }
      case 'toggle-tcl': {
        const dock = this._rootEl?.querySelector('[data-vsp-tcl-dock]');
        const caret = this._rootEl?.querySelector('[data-vsp-tcl-caret]');
        if (dock) {
          const isOpen = dock.classList.toggle('is-open');
          if (caret) caret.innerHTML = isOpen ? '&#9662;' : '&#9652;';
          if (isOpen) {
            const input = dock.querySelector('[data-vsp-tcl-input]');
            if (input) input.focus();
          }
        }
        break;
      }
      default:
        break;
    }
  }

  /* --------------------------------------------------------------------------
   * Public Visibility & Refresh API
   * -------------------------------------------------------------------------- */

  show() {
    if (!this.containerEl) return;
    this.containerEl.classList.remove('vsp-hidden');
    this.containerEl.removeAttribute('hidden');
    if (typeof this.callbacks.getProjects === 'function') {
      const latest = this.callbacks.getProjects();
      const meta = typeof this.callbacks.getStorageInfo === 'function' ? this.callbacks.getStorageInfo() : this._storageMeta;
      this.refreshRecentProjects(latest || [], meta);
    }
  }

  hide() {
    this._closeContextMenu();
    if (!this.containerEl) return;
    this.containerEl.classList.add('vsp-hidden');
    this.containerEl.setAttribute('hidden', '');
  }

  isVisible() {
    if (!this.containerEl) return false;
    return !this.containerEl.classList.contains('vsp-hidden') && !this.containerEl.hasAttribute('hidden');
  }

  refreshRecentProjects(projects = [], storageMeta = null) {
    this._projects = Array.isArray(projects) ? [...projects] : [];
    if (storageMeta) {
      this._storageMeta = storageMeta;
      const lbl = this._rootEl?.querySelector('[data-vsp-storage-label]');
      const dot = this._rootEl?.querySelector('.vsp-storage-dot');
      const isLocal = Boolean(
        storageMeta.mode === 'disk' ||
        storageMeta.mode === 'local-disk' ||
        storageMeta.mode === 'linked-folder' ||
        storageMeta.linkedDirName ||
        storageMeta.linkedFolder
      );
      if (lbl) lbl.textContent = this._formatStorageLabel(storageMeta);
      if (dot) dot.classList.toggle('is-browser', !isLocal);
    }
    this._renderRecentList();
  }

  _renderRecentList() {
    const listEl = this._rootEl?.querySelector('[data-vsp-recent-list]');
    const countEl = this._rootEl?.querySelector('[data-vsp-recent-count]');
    if (!listEl) return;

    const q = this._filterText.trim().toLowerCase();
    const sorted = [...this._projects].sort(
      (a, b) => Number(new Date(b.updatedAt || b.lastModified || 0)) - Number(new Date(a.updatedAt || a.lastModified || 0))
    );
    const filtered = sorted.filter((p) => {
      if (!q) return true;
      const hay = `${p.name || ''} ${p.path || ''} ${p.part || ''} ${p.boardName || ''} ${p.boardPart || ''} ${p.projectType || ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (countEl) countEl.textContent = String(this._projects.length);

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="vsp-recent-empty">
          <div class="vsp-recent-empty-title">${this._projects.length ? 'No matching projects found' : 'No saved projects in workspace yet'}</div>
          <div>Use <strong>Create Project</strong>, open a built-in <strong>Example Project</strong>, or drop a <code>projects/</code> folder or <code>.zip</code> backup here.</div>
          <div style="display:flex;gap:8px;margin-top:4px;">
            <button type="button" class="vsp-btn vsp-btn-primary" data-vsp-action="create-project">Create Project...</button>
            <button type="button" class="vsp-btn" data-vsp-action="open-example">Open Example Project...</button>
          </div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map((proj) => {
        const id = proj.id || proj.name;
        const name = proj.name || id;
        const xprPath = proj.xprPath || proj.path || `projects/${name}/${name}.xpr`;
        const part = proj.part || BASYS3_SPECS.part;
        const fileCount = Array.isArray(proj.files) ? proj.files.length : Number(proj.fileCount || 0);
        const modified = formatTimestamp(proj.updatedAt || proj.lastModified);
        return `
          <div class="vsp-recent-item" role="button" tabindex="0" data-vsp-project-id="${escapeHtml(id)}" title="Click to open ${escapeHtml(name)} (Right-click for more options)">
            <div class="vsp-recent-item-main">
              <div class="vsp-recent-name-row">
                ${PROJECT_ICON_SVG}
                <span class="vsp-recent-name">${escapeHtml(name)}</span>
              </div>
              <div class="vsp-recent-path">${escapeHtml(xprPath)}</div>
            </div>
            <div class="vsp-recent-meta">
              <span class="vsp-recent-part">${escapeHtml(part)}</span>
              <span class="vsp-recent-stats">${fileCount} file${fileCount === 1 ? '' : 's'} &middot; ${escapeHtml(modified)}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  /* --------------------------------------------------------------------------
   * Right-Click Context Menu on Recent Projects
   * -------------------------------------------------------------------------- */

  _closeContextMenu() {
    if (this._contextMenuEl) {
      this._contextMenuEl.remove();
      this._contextMenuEl = null;
    }
  }

  _openContextMenu(clientX, clientY, project) {
    this._closeContextMenu();
    const id = project.id || project.name;
    const menu = document.createElement('div');
    menu.className = 'vsp-context-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = `
      <button type="button" class="vsp-context-item" data-ctx="open">Open Project</button>
      <div class="vsp-context-sep"></div>
      <button type="button" class="vsp-context-item" data-ctx="rename">Rename Project...</button>
      <button type="button" class="vsp-context-item" data-ctx="duplicate">Duplicate Project</button>
      <button type="button" class="vsp-context-item" data-ctx="export-zip">Export Vivado Project (.zip)</button>
      <div class="vsp-context-sep"></div>
      <button type="button" class="vsp-context-item is-danger" data-ctx="delete">Remove from Recent / Delete Project</button>
    `;

    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const left = Math.min(clientX, window.innerWidth - rect.width - 8);
    const top = Math.min(clientY, window.innerHeight - rect.height - 8);
    menu.style.left = `${Math.max(6, left)}px`;
    menu.style.top = `${Math.max(6, top)}px`;

    menu.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });

    menu.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const item = ev.target.closest('[data-ctx]');
      if (!item) return;
      const cmd = item.getAttribute('data-ctx');
      this._closeContextMenu();
      if (cmd === 'open') {
        this.callbacks.onOpenProject?.(id);
      } else if (cmd === 'rename') {
        this._openRenameModal(project);
      } else if (cmd === 'duplicate') {
        this.callbacks.onDuplicateProject?.(id);
      } else if (cmd === 'export-zip') {
        this.callbacks.onExportProjectZip?.(id);
      } else if (cmd === 'delete') {
        this._openDeleteConfirmModal(project);
      }
    });

    this._contextMenuEl = menu;
  }

  _openStartPageContextMenu(clientX, clientY) {
    this._closeContextMenu();
    const isEmpty = !Array.isArray(this._projects) || this._projects.length === 0;
    const menu = document.createElement('div');
    menu.className = 'vsp-context-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Start Page Context Menu');
    menu.innerHTML = `
      <button
        type="button"
        class="vsp-context-item${isEmpty ? ' is-disabled' : ''}"
        data-ctx="clear-list"
        ${isEmpty ? 'disabled aria-disabled="true" style="opacity:0.45;cursor:default;pointer-events:none;"' : ''}
      >Clear List</button>
    `;

    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const left = Math.min(clientX, window.innerWidth - rect.width - 8);
    const top = Math.min(clientY, window.innerHeight - rect.height - 8);
    menu.style.left = `${Math.max(6, left)}px`;
    menu.style.top = `${Math.max(6, top)}px`;

    menu.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });

    menu.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const item = ev.target.closest('[data-ctx]');
      if (!item || item.disabled || item.getAttribute('aria-disabled') === 'true') return;
      const cmd = item.getAttribute('data-ctx');
      this._closeContextMenu();
      if (cmd === 'clear-list') {
        if (typeof this.callbacks.onClearRecentList === 'function') {
          const res = this.callbacks.onClearRecentList();
          if (res && typeof res.then === 'function') {
            res
              .then(() => {
                if (typeof this.callbacks.getProjects === 'function') {
                  this.refreshRecentProjects(this.callbacks.getProjects() || [], this._storageMeta);
                } else {
                  this.refreshRecentProjects([], this._storageMeta);
                }
              })
              .catch(() => {});
          } else if (typeof this.callbacks.getProjects === 'function') {
            this.refreshRecentProjects(this.callbacks.getProjects() || [], this._storageMeta);
          } else if (res !== false) {
            this.refreshRecentProjects([], this._storageMeta);
          }
        } else {
          this.refreshRecentProjects([], this._storageMeta);
        }
      }
    });

    this._contextMenuEl = menu;
  }

  _openRenameModal(project) {
    const id = project.id || project.name;
    const currentName = project.name || id;
    this._renderModal((close) => {
      this.modalRootEl.innerHTML = `
        <div class="vsp-modal-backdrop" data-vsp-backdrop>
          <div class="vsp-modal-dialog vsp-modal-dialog--compact" role="dialog" aria-label="Rename Project">
            <div class="vsp-modal-header">
              <span class="vsp-modal-title">Rename Project</span>
              <button type="button" class="vsp-modal-close" data-vsp-close>&times;</button>
            </div>
            <form data-vsp-rename-form>
              <div class="vsp-wizard-content">
                <div class="vsp-field-group">
                  <label class="vsp-field-label" for="vsp-rename-input">New Project Name</label>
                  <input id="vsp-rename-input" type="text" class="vsp-input vsp-input-mono" value="${escapeHtml(currentName)}" required />
                </div>
                <div style="font-size:11.5px;color:var(--vsp-text-muted);">
                  New path: <code data-vsp-rename-preview>projects/${escapeHtml(currentName)}/${escapeHtml(currentName)}.xpr</code>
                </div>
              </div>
              <div class="vsp-modal-footer">
                <span></span>
                <div class="vsp-footer-actions">
                  <button type="button" class="vsp-btn" data-vsp-close>Cancel</button>
                  <button type="submit" class="vsp-btn vsp-btn-primary">Rename</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      `;
      const input = this.modalRootEl.querySelector('#vsp-rename-input');
      const preview = this.modalRootEl.querySelector('[data-vsp-rename-preview]');
      if (input) {
        input.focus();
        input.select();
        input.addEventListener('input', () => {
          const clean = sanitizeProjectName(input.value, currentName);
          if (preview) preview.textContent = `projects/${clean}/${clean}.xpr`;
        });
      }
      const form = this.modalRootEl.querySelector('[data-vsp-rename-form]');
      form?.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const nextName = sanitizeProjectName(input?.value, currentName);
        close();
        this.callbacks.onRenameProject?.(id, nextName);
      });
    });
  }

  _openDeleteConfirmModal(project) {
    const id = project.id || project.name;
    const name = project.name || id;
    this._renderModal((close) => {
      this.modalRootEl.innerHTML = `
        <div class="vsp-modal-backdrop" data-vsp-backdrop>
          <div class="vsp-modal-dialog vsp-modal-dialog--compact" role="dialog" aria-label="Delete Project">
            <div class="vsp-modal-header">
              <span class="vsp-modal-title">Remove / Delete Project</span>
              <button type="button" class="vsp-modal-close" data-vsp-close>&times;</button>
            </div>
            <div class="vsp-wizard-content">
              <p style="margin:0;">Are you sure you want to permanently remove project <strong>${escapeHtml(name)}</strong> from your workspace?</p>
              <p style="margin:0;font-size:11.5px;color:var(--vsp-text-muted);">Tip: You can export a portable <code>.zip</code> backup before deleting.</p>
            </div>
            <div class="vsp-modal-footer">
              <button type="button" class="vsp-btn" data-vsp-export-first>Export .zip First</button>
              <div class="vsp-footer-actions">
                <button type="button" class="vsp-btn" data-vsp-close>Cancel</button>
                <button type="button" class="vsp-btn vsp-btn-danger" data-vsp-confirm-del>Delete Project</button>
              </div>
            </div>
          </div>
        </div>
      `;
      this.modalRootEl.querySelector('[data-vsp-export-first]')?.addEventListener('click', () => {
        this.callbacks.onExportProjectZip?.(id);
      });
      this.modalRootEl.querySelector('[data-vsp-confirm-del]')?.addEventListener('click', () => {
        close();
        this.callbacks.onDeleteProject?.(id);
      });
    });
  }

  /* --------------------------------------------------------------------------
   * Start Page Mini Tcl Console
   * -------------------------------------------------------------------------- */

  _appendTcl(text, cls = '') {
    const out = this._rootEl?.querySelector('[data-vsp-tcl-output]');
    if (!out) return;
    const span = document.createElement('div');
    if (cls) span.className = cls;
    span.textContent = text;
    out.appendChild(span);
    out.scrollTop = out.scrollHeight;
  }

  _executeStartPageTcl(rawCmd) {
    this._appendTcl(`Tcl> ${rawCmd}`, 'vsp-tcl-line-cmd');
    const tokens = rawCmd.trim().split(/\s+/);
    const cmd = (tokens[0] || '').toLowerCase();
    const arg = tokens.slice(1).join(' ').replace(/^["']|["']$/g, '');

    if (cmd === 'clear') {
      const out = this._rootEl?.querySelector('[data-vsp-tcl-output]');
      if (out) out.textContent = '';
      return;
    }
    if (cmd === 'help') {
      this._appendTcl(
        [
          'Start Page Tcl Commands:',
          '  list_projects             List all projects in the current workspace',
          '  create_project <name>     Create and open a new Basys 3 RTL project',
          '  open_project <name|id>    Open an existing project by name or ID',
          '  clear                     Clear Tcl Console output',
        ].join('\n')
      );
      return;
    }
    if (cmd === 'list_projects') {
      if (!this._projects.length) {
        this._appendTcl('No projects currently stored in workspace.');
        return;
      }
      const lines = this._projects.map(
        (p) => `  ${p.name || p.id}  [${p.part || BASYS3_SPECS.part}]  ${p.xprPath || p.path || `projects/${p.name}/${p.name}.xpr`}`
      );
      this._appendTcl(`Workspace Projects (${this._projects.length}):\n${lines.join('\n')}`, 'vsp-tcl-line-ok');
      return;
    }
    if (cmd === 'create_project') {
      const name = sanitizeProjectName(arg, `project_${this._projects.length + 1}`);
      const topModule = 'top';
      this._appendTcl(`INFO: Creating RTL project '${name}' for ${DEFAULT_BOARD.part} (${DEFAULT_BOARD.boardName})...`, 'vsp-tcl-line-ok');
      this.callbacks.onCreateProject?.({
        name,
        location: `projects/${name}/${name}.xpr`,
        projectType: 'rtl',
        topModule,
        part: DEFAULT_BOARD.part,
        board: DEFAULT_BOARD.boardName,
        boardName: DEFAULT_BOARD.boardName,
        boardPart: DEFAULT_BOARD.boardPart,
        boardId: DEFAULT_BOARD.id,
        files: [
          { path: `src/${topModule}.v`, type: 'verilog', content: buildStarterVerilog(topModule, true, DEFAULT_BOARD) },
          { path: 'constrs/basys3.xdc', type: 'xdc', content: buildStarterXdc(DEFAULT_BOARD) },
        ],
      });
      return;
    }
    if (cmd === 'open_project') {
      if (!arg) {
        this._appendTcl('ERROR: Usage: open_project <project_name>', 'vsp-tcl-line-err');
        return;
      }
      const match = this._projects.find(
        (p) =>
          String(p.id).toLowerCase() === arg.toLowerCase() ||
          String(p.name).toLowerCase() === arg.toLowerCase()
      );
      if (!match) {
        this._appendTcl(`ERROR: Project '${arg}' not found. Run 'list_projects' to inspect workspace.`, 'vsp-tcl-line-err');
        return;
      }
      this._appendTcl(`INFO: Opening project '${match.name || match.id}'...`, 'vsp-tcl-line-ok');
      this.callbacks.onOpenProject?.(match.id || match.name);
      return;
    }

    if (typeof this.callbacks.onRunTcl === 'function') {
      const res = this.callbacks.onRunTcl(rawCmd);
      if (typeof res === 'string' && res.trim()) {
        this._appendTcl(res);
      } else {
        this._appendTcl(`Forwarded '${rawCmd}' to Vivado Tcl engine.`);
      }
    } else {
      this._appendTcl(`ERROR: Unknown command '${cmd}'. Type 'help' for Start Page Tcl commands.`, 'vsp-tcl-line-err');
    }
  }

  /* --------------------------------------------------------------------------
   * Shared Modal Lifecycle Helper
   * -------------------------------------------------------------------------- */

  _renderModal(renderBody) {
    if (!this.modalRootEl || typeof document === 'undefined') return;
    const onEsc = (ev) => {
      if (ev.key === 'Escape') close();
    };
    const close = () => {
      document.removeEventListener('keydown', onEsc);
      this.modalRootEl.innerHTML = '';
    };
    document.addEventListener('keydown', onEsc);

    const wireCommon = () => {
      this.modalRootEl.querySelectorAll('[data-vsp-close]').forEach((b) => b.addEventListener('click', close));
      // Modals close only on explicit X / Cancel / Close / Finish buttons or Esc (never on backdrop click)
    };

    renderBody(close, wireCommon);
    wireCommon();
  }

  /* --------------------------------------------------------------------------
   * 3. NEW PROJECT WIZARD (4-Step Vivado Dialog)
   * -------------------------------------------------------------------------- */

  openCreateProjectWizard() {
    const defaultNum = this._projects.length + 1;
    const state = {
      step: 1,
      name: `project_${defaultNum}`,
      projectType: 'rtl', // 'rtl' | 'io-planning' | 'post-synth'
      withStarterTemplate: true,
      createTopModule: true,
      topModule: 'top',
      includeBoardXdc: true,
      selectedBoardId: DEFAULT_BOARD.id,
      boardSearch: '',
      importedFiles: [],
    };

    const stepLabels = [
      'Project Name & Type',
      'Add Sources',
      'Default Part / Board',
      'New Project Summary',
    ];

    const filterBoards = (query) => {
      const q = String(query || '').trim().toLowerCase();
      if (!q) return ARTIX7_TARGET_CATALOG;
      return ARTIX7_TARGET_CATALOG.filter((b) => {
        const hay = `${b.id} ${b.boardName} ${b.boardPart} ${b.part} ${b.family} ${b.package} ${b.speed} ${b.description}`.toLowerCase();
        return hay.includes(q);
      });
    };

    const renderBoardRows = (boards, selectedId) => {
      if (!boards.length) {
        return `<tr><td colspan="8" style="padding:18px;text-align:center;color:var(--vsp-text-muted);">No matching AMD Artix-7 boards or parts found. Clear the filter to view all ${ARTIX7_TARGET_CATALOG.length} targets.</td></tr>`;
      }
      return boards
        .map((b) => {
          const isSel = b.id === selectedId;
          const recBadge = b.recommended
            ? `<span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:2px;font-size:10px;font-weight:700;background:var(--vsp-accent-soft);color:var(--vsp-link);vertical-align:middle;">Recommended / Virtual PCB</span>`
            : '';
          const hwBadge = b.virtualBoardSupported
            ? `<span style="display:inline-block;padding:1px 6px;border-radius:2px;font-size:10px;font-weight:700;background:rgba(31,157,58,0.14);color:var(--viv-green-ok, #1f9d3a);white-space:nowrap;">&#10003; Virtual PCB</span>`
            : `<span style="font-size:10.5px;color:var(--vsp-text-muted);white-space:nowrap;">Synth / STA / Sim</span>`;
          return `
            <tr class="${isSel ? 'is-selected' : ''}" data-wiz-board-id="${escapeHtml(b.id)}" role="option" aria-selected="${isSel ? 'true' : 'false'}">
              <td><strong>${escapeHtml(b.boardName)}</strong>${recBadge}</td>
              <td class="vip-vlnv-code">${escapeHtml(b.part)}</td>
              <td>${escapeHtml(b.family)}</td>
              <td class="vip-vlnv-code">${b.luts.toLocaleString('en-US')}</td>
              <td class="vip-vlnv-code">${b.ffs.toLocaleString('en-US')}</td>
              <td class="vip-vlnv-code">${b.brams}</td>
              <td class="vip-vlnv-code">${b.dsps}</td>
              <td>${hwBadge}</td>
            </tr>
          `;
        })
        .join('');
    };

    const renderSelectedBoardDetails = (board) => `
      <div class="vsp-radio-card is-selected" style="cursor:default;">
        <div style="width:100%;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <strong>${escapeHtml(board.boardName)} &mdash; <code>${escapeHtml(board.part)}</code></strong>
            <span class="vip-vlnv-code">${escapeHtml(board.boardPart)}</span>
          </div>
          <div style="font-size:11.5px;color:var(--vsp-text-secondary);margin-top:3px;">
            AMD ${escapeHtml(board.family)} FPGA &middot; Package ${escapeHtml(board.package.toUpperCase())} &middot; Speed Grade ${escapeHtml(board.speed)} &middot; ${board.clockMhz}.000 MHz System Clock
          </div>
          <div style="font-size:11px;color:var(--vsp-text-muted);margin-top:4px;">${escapeHtml(board.description)}</div>
        </div>
      </div>

      <div class="vsp-spec-grid">
        <div class="vsp-spec-box"><div class="vsp-spec-val">${board.luts.toLocaleString('en-US')}</div><div class="vsp-spec-lbl">6-Input LUTs</div></div>
        <div class="vsp-spec-box"><div class="vsp-spec-val">${board.ffs.toLocaleString('en-US')}</div><div class="vsp-spec-lbl">Flip-Flops</div></div>
        <div class="vsp-spec-box"><div class="vsp-spec-val">${board.brams}</div><div class="vsp-spec-lbl">Block RAMs (36Kb)</div></div>
        <div class="vsp-spec-box"><div class="vsp-spec-val">${board.dsps}</div><div class="vsp-spec-lbl">DSP48E1 Slices</div></div>
        <div class="vsp-spec-box"><div class="vsp-spec-val">${board.ios}</div><div class="vsp-spec-lbl">User I/O Pins</div></div>
      </div>
    `;

    this._renderModal((close, wireCommon) => {
      const draw = () => {
        const cleanName = sanitizeProjectName(state.name, `project_${defaultNum}`);
        const cleanTop = sanitizeModuleName(state.topModule, 'top');
        const location = `projects/${cleanName}/${cleanName}.xpr`;
        const selectedBoard = getTargetBoardById(state.selectedBoardId);
        const xdcFilename = selectedBoard.id === 'basys3' ? 'constrs/basys3.xdc' : `constrs/${selectedBoard.id}.xdc`;

        const railHtml = stepLabels
          .map((label, idx) => {
            const num = idx + 1;
            const cls = num === state.step ? 'is-active' : num < state.step ? 'is-done' : '';
            return `
              <div class="vsp-wizard-step ${cls}">
                <span class="vsp-step-num">${num < state.step ? '&#10003;' : num}</span>
                <span>${escapeHtml(label)}</span>
              </div>
            `;
          })
          .join('');

        let contentHtml = '';
        if (state.step === 1) {
          contentHtml = `
            <h3 class="vsp-wizard-heading">Project Name and Type</h3>
            <p class="vsp-wizard-sub">Specify a name and Vivado project flow type. All projects are stored cleanly inside <code>projects/&lt;name&gt;/</code> for portable migration.</p>

            <div class="vsp-field-group">
              <label class="vsp-field-label" for="vsp-wiz-name">Project Name</label>
              <input id="vsp-wiz-name" type="text" class="vsp-input vsp-input-mono" value="${escapeHtml(state.name)}" data-wiz-name />
            </div>

            <div class="vsp-field-group">
              <label class="vsp-field-label">Project Location</label>
              <input type="text" class="vsp-input vsp-input-mono" value="${escapeHtml(location)}" readonly data-wiz-loc />
            </div>

            <div class="vsp-field-group">
              <label class="vsp-field-label">Project Type</label>
              <label class="vsp-radio-card ${state.projectType === 'rtl' ? 'is-selected' : ''}">
                <input type="radio" name="vsp_proj_type" value="rtl" ${state.projectType === 'rtl' ? 'checked' : ''} data-wiz-type />
                <div>
                  <strong>RTL Project</strong>
                  <div style="font-size:11px;color:var(--vsp-text-muted);margin-top:2px;">Add Verilog/SystemVerilog sources, generate Artix-7 IP, run behavioral simulation, synthesis, implementation, and timing analysis.</div>
                </div>
              </label>
              <label class="vsp-radio-card ${state.projectType === 'io-planning' ? 'is-selected' : ''}">
                <input type="radio" name="vsp_proj_type" value="io-planning" ${state.projectType === 'io-planning' ? 'checked' : ''} data-wiz-type />
                <div>
                  <strong>I/O Planning Project</strong>
                  <div style="font-size:11px;color:var(--vsp-text-muted);margin-top:2px;">Do not require RTL sources upfront. Inspect Artix-7 package resources, assign I/O banks/pins, and author XDC constraints.</div>
                </div>
              </label>
              <label class="vsp-radio-card ${state.projectType === 'post-synth' ? 'is-selected' : ''}">
                <input type="radio" name="vsp_proj_type" value="post-synth" ${state.projectType === 'post-synth' ? 'checked' : ''} data-wiz-type />
                <div>
                  <strong>Post-Synthesis Project</strong>
                  <div style="font-size:11px;color:var(--vsp-text-muted);margin-top:2px;">Target post-synthesis netlist analysis, placement/routing implementation, static timing closure, and bitstream generation.</div>
                </div>
              </label>
            </div>

            ${
              state.projectType === 'rtl'
                ? `
                  <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;">
                    <input type="checkbox" ${state.withStarterTemplate ? 'checked' : ''} data-wiz-starter-tpl />
                    <span>Pre-populate top module with starter switches/LEDs heartbeat logic</span>
                  </label>
                `
                : ''
            }
          `;
        } else if (state.step === 2) {
          const fileRows = state.importedFiles.length
            ? state.importedFiles
                .map(
                  (f, idx) => `
                  <div class="vsp-source-row">
                    <span>${escapeHtml(f.path)} (${f.content.length} bytes)</span>
                    <button type="button" class="vsp-btn vsp-btn-sm vsp-btn-danger" data-wiz-remove-file="${idx}">Remove</button>
                  </div>`
                )
                .join('')
            : `<div style="padding:14px;text-align:center;color:var(--vsp-text-muted);font-size:11.5px;">No external source files imported yet (optional).</div>`;

          contentHtml = `
            <h3 class="vsp-wizard-heading">Add Sources (Optional)</h3>
            <p class="vsp-wizard-sub">Create an initial top-level Verilog module and/or import existing local <code>.v</code>, <code>.sv</code>, or <code>.xdc</code> files.</p>

            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
              <input type="checkbox" ${state.createTopModule ? 'checked' : ''} data-wiz-create-top />
              <span>Create top-level Verilog source file</span>
            </label>

            ${
              state.createTopModule
                ? `
                  <div class="vsp-field-group">
                    <label class="vsp-field-label" for="vsp-wiz-top">Top Module Name</label>
                    <input id="vsp-wiz-top" type="text" class="vsp-input vsp-input-mono" value="${escapeHtml(state.topModule)}" data-wiz-top />
                  </div>
                `
                : ''
            }

            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
              <input type="checkbox" ${state.includeBoardXdc ? 'checked' : ''} data-wiz-include-xdc />
              <span>Include ${escapeHtml(selectedBoard.boardName)} constraint file (<code>${escapeHtml(xdcFilename)}</code>)</span>
            </label>

            <div class="vsp-field-group">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <label class="vsp-field-label">Imported Local Files (${state.importedFiles.length})</label>
                <button type="button" class="vsp-btn vsp-btn-sm" data-wiz-add-files>Add Files (.v / .sv / .xdc)...</button>
                <input type="file" hidden multiple accept=".v,.sv,.vh,.xdc,.mem,.hex" data-wiz-file-input />
              </div>
              <div class="vsp-source-list">${fileRows}</div>
            </div>
          `;
        } else if (state.step === 3) {
          const visibleBoards = filterBoards(state.boardSearch);
          contentHtml = `
            <h3 class="vsp-wizard-heading">Default Part / Board</h3>
            <p class="vsp-wizard-sub">Select an AMD Artix-7 development board or FPGA part for Yosys XC7 synthesis, implementation, STA, and Vivado <code>.xpr</code> generation.</p>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <input
                type="search"
                class="vsp-input"
                style="flex:1 1 260px;"
                placeholder="Search boards, parts, family, or package (e.g. Basys 3, Arty, Nexys, AC701, xc7a100t)..."
                aria-label="Search Artix-7 boards and parts"
                value="${escapeHtml(state.boardSearch)}"
                data-wiz-board-search
              />
              <span style="font-size:11px;color:var(--vsp-text-muted);" data-wiz-board-count>Showing ${visibleBoards.length} of ${ARTIX7_TARGET_CATALOG.length} Artix-7 targets</span>
            </div>

            <div style="border:1px solid var(--vsp-border);border-radius:3px;max-height:215px;overflow:auto;">
              <table class="vip-table" aria-label="Artix-7 Boards and Parts Selector">
                <thead>
                  <tr>
                    <th>Board</th>
                    <th>Part</th>
                    <th>Family</th>
                    <th>LUTs</th>
                    <th>FFs</th>
                    <th>BRAM</th>
                    <th>DSP</th>
                    <th>Virtual HW</th>
                  </tr>
                </thead>
                <tbody data-wiz-board-tbody>${renderBoardRows(visibleBoards, selectedBoard.id)}</tbody>
              </table>
            </div>

            <div data-wiz-board-details style="display:flex;flex-direction:column;gap:10px;">
              ${renderSelectedBoardDetails(selectedBoard)}
            </div>
          `;
        } else {
          const totalFiles =
            (state.createTopModule ? 1 : 0) +
            (state.includeBoardXdc ? 1 : 0) +
            state.importedFiles.length;
          contentHtml = `
            <h3 class="vsp-wizard-heading">New Project Summary</h3>
            <p class="vsp-wizard-sub">Review your project settings below and click <strong>Finish</strong> to create and open the project in Vivado 2025.2.</p>

            <table class="vsp-summary-table">
              <tbody>
                <tr><th>Project Name</th><td><code>${escapeHtml(cleanName)}</code></td></tr>
                <tr><th>Project Location</th><td><code>${escapeHtml(location)}</code></td></tr>
                <tr><th>Project Type</th><td>${escapeHtml(formatProjectTypeLabel(state.projectType))}${state.projectType === 'rtl' && state.withStarterTemplate ? ' (Starter Template)' : ''}</td></tr>
                <tr><th>Target Board</th><td>${escapeHtml(selectedBoard.boardName)}${selectedBoard.virtualBoardSupported ? ' &mdash; <strong>Virtual PCB Supported</strong>' : ''}</td></tr>
                <tr><th>Target Part</th><td><code>${escapeHtml(selectedBoard.part)}</code> &middot; <code>${escapeHtml(selectedBoard.boardPart)}</code></td></tr>
                <tr><th>Top Module</th><td><code>${escapeHtml(cleanTop)}</code></td></tr>
                <tr><th>Initial Source Files</th><td>${totalFiles} file(s)</td></tr>
              </tbody>
            </table>
          `;
        }

        this.modalRootEl.innerHTML = `
          <div class="vsp-modal-backdrop" data-vsp-backdrop>
            <div class="vsp-modal-dialog${state.step === 3 ? ' vsp-modal-dialog--wide' : ''}" role="dialog" aria-label="New Project Wizard">
              <div class="vsp-modal-header">
                <span class="vsp-modal-title">New Project &mdash; Step ${state.step} of 4: ${escapeHtml(stepLabels[state.step - 1])}</span>
                <button type="button" class="vsp-modal-close" data-vsp-close>&times;</button>
              </div>
              <div class="vsp-wizard-body">
                <aside class="vsp-wizard-rail">${railHtml}</aside>
                <div class="vsp-wizard-content">${contentHtml}</div>
              </div>
              <div class="vsp-modal-footer">
                <span style="font-size:11px;color:var(--vsp-text-muted);">AMD Vivado 2025.2 New Project Wizard</span>
                <div class="vsp-footer-actions">
                  <button type="button" class="vsp-btn" data-vsp-close>Cancel</button>
                  <button type="button" class="vsp-btn" data-wiz-back ${state.step === 1 ? 'disabled' : ''}>&lt; Back</button>
                  ${
                    state.step < 4
                      ? `<button type="button" class="vsp-btn vsp-btn-primary" data-wiz-next>Next &gt;</button>`
                      : `<button type="button" class="vsp-btn vsp-btn-primary" data-wiz-finish>Finish</button>`
                  }
                </div>
              </div>
            </div>
          </div>
        `;

        wireCommon();

        const nameInput = this.modalRootEl.querySelector('[data-wiz-name]');
        const locInput = this.modalRootEl.querySelector('[data-wiz-loc]');
        nameInput?.addEventListener('input', () => {
          state.name = nameInput.value;
          const c = sanitizeProjectName(state.name, `project_${defaultNum}`);
          if (locInput) locInput.value = `projects/${c}/${c}.xpr`;
        });

        this.modalRootEl.querySelectorAll('[data-wiz-type]').forEach((rad) => {
          rad.addEventListener('change', () => {
            state.projectType = rad.value;
            if (state.projectType === 'io-planning') {
              state.createTopModule = false;
            } else if (state.projectType === 'rtl') {
              state.createTopModule = true;
            }
            draw();
          });
        });

        this.modalRootEl.querySelector('[data-wiz-starter-tpl]')?.addEventListener('change', (ev) => {
          state.withStarterTemplate = ev.target.checked;
        });

        this.modalRootEl.querySelector('[data-wiz-create-top]')?.addEventListener('change', (ev) => {
          state.createTopModule = ev.target.checked;
          draw();
        });

        this.modalRootEl.querySelector('[data-wiz-top]')?.addEventListener('input', (ev) => {
          state.topModule = ev.target.value;
        });

        this.modalRootEl.querySelector('[data-wiz-include-xdc]')?.addEventListener('change', (ev) => {
          state.includeBoardXdc = ev.target.checked;
        });

        // Step 3: Live Board/Part Search & Row Selection
        const boardSearchInput = this.modalRootEl.querySelector('[data-wiz-board-search]');
        const boardTbody = this.modalRootEl.querySelector('[data-wiz-board-tbody]');
        const boardCountEl = this.modalRootEl.querySelector('[data-wiz-board-count]');
        const boardDetailsEl = this.modalRootEl.querySelector('[data-wiz-board-details]');

        const bindBoardRowClicks = () => {
          if (!boardTbody) return;
          boardTbody.querySelectorAll('[data-wiz-board-id]').forEach((tr) => {
            tr.addEventListener('click', () => {
              const nextId = tr.getAttribute('data-wiz-board-id');
              if (!nextId) return;
              state.selectedBoardId = nextId;
              const nextBoard = getTargetBoardById(nextId);
              boardTbody.querySelectorAll('[data-wiz-board-id]').forEach((row) => {
                const active = row.getAttribute('data-wiz-board-id') === nextBoard.id;
                row.classList.toggle('is-selected', active);
                row.setAttribute('aria-selected', active ? 'true' : 'false');
              });
              if (boardDetailsEl) {
                boardDetailsEl.innerHTML = renderSelectedBoardDetails(nextBoard);
              }
            });
          });
        };

        bindBoardRowClicks();

        boardSearchInput?.addEventListener('input', () => {
          state.boardSearch = boardSearchInput.value;
          const filtered = filterBoards(state.boardSearch);
          if (boardTbody) {
            boardTbody.innerHTML = renderBoardRows(filtered, state.selectedBoardId);
            bindBoardRowClicks();
          }
          if (boardCountEl) {
            boardCountEl.textContent = `Showing ${filtered.length} of ${ARTIX7_TARGET_CATALOG.length} Artix-7 targets`;
          }
        });

        const addFilesBtn = this.modalRootEl.querySelector('[data-wiz-add-files]');
        const fileInput = this.modalRootEl.querySelector('[data-wiz-file-input]');
        addFilesBtn?.addEventListener('click', () => fileInput?.click());
        fileInput?.addEventListener('change', async () => {
          const list = Array.from(fileInput.files || []);
          for (const file of list) {
            const text = await file.text();
            const lower = file.name.toLowerCase();
            const isXdc = lower.endsWith('.xdc');
            const folder = isXdc ? 'constrs' : 'src';
            const type = isXdc ? 'xdc' : lower.endsWith('.sv') ? 'systemverilog' : 'verilog';
            state.importedFiles.push({
              path: `${folder}/${file.name}`,
              type,
              content: text,
            });
          }
          draw();
        });

        this.modalRootEl.querySelectorAll('[data-wiz-remove-file]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-wiz-remove-file'));
            state.importedFiles.splice(idx, 1);
            draw();
          });
        });

        this.modalRootEl.querySelector('[data-wiz-back]')?.addEventListener('click', () => {
          state.step = Math.max(1, state.step - 1);
          draw();
        });

        this.modalRootEl.querySelector('[data-wiz-next]')?.addEventListener('click', () => {
          state.step = Math.min(4, state.step + 1);
          draw();
        });

        this.modalRootEl.querySelector('[data-wiz-finish]')?.addEventListener('click', () => {
          const finalName = sanitizeProjectName(state.name, `project_${defaultNum}`);
          const finalTop = sanitizeModuleName(state.topModule, 'top');
          const finalBoard = getTargetBoardById(state.selectedBoardId);
          const finalXdcPath = finalBoard.id === 'basys3' ? 'constrs/basys3.xdc' : `constrs/${finalBoard.id}.xdc`;
          const files = [];
          if (state.createTopModule) {
            files.push({
              path: `src/${finalTop}.v`,
              type: 'verilog',
              content: buildStarterVerilog(finalTop, state.projectType === 'rtl' && state.withStarterTemplate, finalBoard),
            });
          }
          if (state.includeBoardXdc && !state.importedFiles.some((f) => f.type === 'xdc')) {
            files.push({
              path: finalXdcPath,
              type: 'xdc',
              content: buildStarterXdc(finalBoard),
            });
          }
          files.push(...state.importedFiles);

          const projectSpec = {
            name: finalName,
            location: `projects/${finalName}/${finalName}.xpr`,
            projectType: state.projectType,
            topModule: finalTop,
            part: finalBoard.part,
            board: finalBoard.boardName,
            boardName: finalBoard.boardName,
            boardPart: finalBoard.boardPart,
            boardId: finalBoard.id,
            files,
          };
          close();
          this.callbacks.onCreateProject?.(projectSpec);
        });
      };

      draw();
    });
  }

  /* --------------------------------------------------------------------------
   * 4. OPEN PROJECT DIALOG
   * -------------------------------------------------------------------------- */

  openProjectDialog() {
    let selectedId = this._projects[0]?.id || this._projects[0]?.name || null;

    this._renderModal((close, wireCommon) => {
      const draw = () => {
        const rows = this._projects.length
          ? this._projects
              .map((p) => {
                const id = p.id || p.name;
                const name = p.name || id;
                const xprPath = p.xprPath || p.path || `projects/${name}/${name}.xpr`;
                return `
                  <tr class="${String(id) === String(selectedId) ? 'is-selected' : ''}" data-open-proj="${escapeHtml(id)}">
                    <td><strong>${escapeHtml(name)}</strong></td>
                    <td class="vip-vlnv-code">${escapeHtml(xprPath)}</td>
                    <td class="vip-vlnv-code">${escapeHtml(p.part || BASYS3_SPECS.part)}</td>
                    <td>${escapeHtml(formatTimestamp(p.updatedAt || p.lastModified))}</td>
                  </tr>
                `;
              })
              .join('')
          : `<tr><td colspan="4" style="padding:24px;text-align:center;color:var(--vsp-text-muted);">No saved workspace projects yet. Open a local folder or import a .zip backup below.</td></tr>`;

        this.modalRootEl.innerHTML = `
          <div class="vsp-modal-backdrop" data-vsp-backdrop>
            <div class="vsp-modal-dialog" role="dialog" aria-label="Open Project">
              <div class="vsp-modal-header">
                <span class="vsp-modal-title">Open Project</span>
                <button type="button" class="vsp-modal-close" data-vsp-close>&times;</button>
              </div>
              <div class="vsp-wizard-content">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                  <strong>Saved Workspace Projects (${this._projects.length})</strong>
                  <div style="display:flex;gap:8px;">
                    <button type="button" class="vsp-btn" data-open-local-folder>Open Local Folder (.xpr / .srcs)</button>
                    <button type="button" class="vsp-btn" data-open-import-zip>Import .zip Backup</button>
                    <input type="file" hidden multiple accept=".zip,.xpr,.v,.sv,.xdc" data-open-zip-input />
                  </div>
                </div>

                <div style="border:1px solid var(--vsp-border);max-height:230px;overflow:auto;">
                  <table class="vip-table">
                    <thead>
                      <tr><th>Project Name</th><th>Path</th><th>Part</th><th>Last Modified</th></tr>
                    </thead>
                    <tbody>${rows}</tbody>
                  </table>
                </div>

                <div class="vsp-modal-dropzone" data-open-dropzone>
                  <strong>Drop a Vivado project folder, <code>projects/</code> workspace, or <code>.zip</code> backup here</strong>
                  <span style="font-size:11px;color:var(--vsp-text-muted);">Files are restored directly into your workspace with full directory structure preserved</span>
                </div>
              </div>
              <div class="vsp-modal-footer">
                <span style="font-size:11px;color:var(--vsp-text-muted);">Double-click a saved project to open immediately</span>
                <div class="vsp-footer-actions">
                  <button type="button" class="vsp-btn" data-vsp-close>Cancel</button>
                  <button type="button" class="vsp-btn vsp-btn-primary" data-open-confirm ${!selectedId ? 'disabled' : ''}>Open Selected Project</button>
                </div>
              </div>
            </div>
          </div>
        `;

        wireCommon();

        this.modalRootEl.querySelectorAll('[data-open-proj]').forEach((tr) => {
          const id = tr.getAttribute('data-open-proj');
          tr.addEventListener('click', () => {
            selectedId = id;
            draw();
          });
          tr.addEventListener('dblclick', () => {
            close();
            this.callbacks.onOpenProject?.(id);
          });
        });

        this.modalRootEl.querySelector('[data-open-confirm]')?.addEventListener('click', () => {
          if (!selectedId) return;
          close();
          this.callbacks.onOpenProject?.(selectedId);
        });

        this.modalRootEl.querySelector('[data-open-local-folder]')?.addEventListener('click', () => {
          close();
          if (typeof this.callbacks.onOpenLocalFolder === 'function') {
            this.callbacks.onOpenLocalFolder();
          } else if (typeof this.callbacks.onLinkLocalFolder === 'function') {
            this.callbacks.onLinkLocalFolder();
          }
        });

        const zipBtn = this.modalRootEl.querySelector('[data-open-import-zip]');
        const zipInput = this.modalRootEl.querySelector('[data-open-zip-input]');
        zipBtn?.addEventListener('click', () => zipInput?.click());
        zipInput?.addEventListener('change', () => {
          if (zipInput.files && zipInput.files.length > 0) {
            close();
            if (typeof this.callbacks.onImportFiles === 'function') {
              this.callbacks.onImportFiles(zipInput.files);
            } else {
              this.callbacks.onImportDrop?.({ files: zipInput.files, items: [] });
            }
          }
        });

        const dz = this.modalRootEl.querySelector('[data-open-dropzone]');
        if (dz) {
          dz.addEventListener('dragover', (ev) => {
            ev.preventDefault();
            dz.classList.add('is-drag-over');
          });
          dz.addEventListener('dragleave', () => dz.classList.remove('is-drag-over'));
          dz.addEventListener('drop', (ev) => {
            ev.preventDefault();
            dz.classList.remove('is-drag-over');
            close();
            if (ev.dataTransfer) this.callbacks.onImportDrop?.(ev.dataTransfer);
          });
        }
      };

      draw();
    });
  }

  /* --------------------------------------------------------------------------
   * 5. OPEN EXAMPLE PROJECT GALLERY MODAL
   * -------------------------------------------------------------------------- */

  openExampleProjectDialog(demosArg = null) {
    const rawDemos =
      Array.isArray(demosArg) && demosArg.length > 0
        ? demosArg
        : typeof this.callbacks.getDemos === 'function'
        ? this.callbacks.getDemos() || []
        : [];

    const demos = rawDemos.map((d) => ({
      ...d,
      _cat: classifyDemoCategory(d),
    }));

    const preferredCategories = [
      'VoiceBridge 2026',
      'Voicebridge Competition Labs',
      'Vivado Classic',
      'RISC-V SoC',
      'Basys 3 Reference Designs',
    ];
    const discoveredCats = [];
    for (const d of demos) {
      if (d._cat && !discoveredCats.includes(d._cat)) {
        discoveredCats.push(d._cat);
      }
    }
    const categories = [
      'All',
      ...preferredCategories.filter((c) => discoveredCats.includes(c)),
      ...discoveredCats.filter((c) => !preferredCategories.includes(c)),
    ];
    let activeCat = 'All';
    let selectedId = demos[0]?.id || null;
    let copyName = demos[0] ? `${sanitizeProjectName(demos[0].name || demos[0].id)}_copy` : 'example_project';

    this._renderModal((close, wireCommon) => {
      const draw = () => {
        const visible = activeCat === 'All' ? demos : demos.filter((d) => d._cat === activeCat);
        if (!visible.some((d) => d.id === selectedId) && visible.length > 0) {
          selectedId = visible[0].id;
          copyName = `${sanitizeProjectName(visible[0].name || visible[0].id)}_copy`;
        }
        const selected = demos.find((d) => d.id === selectedId) || visible[0] || null;
        const selectedTarget = selected
          ? getTargetBoardById(selected.boardId || selected.boardPart || selected.part || DEFAULT_BOARD.id)
          : DEFAULT_BOARD;

        const tabsHtml = categories
          .map((cat) => {
            const count = cat === 'All' ? demos.length : demos.filter((d) => d._cat === cat).length;
            return `<button type="button" class="vsp-cat-pill ${activeCat === cat ? 'is-active' : ''}" data-ex-cat="${escapeHtml(cat)}">${escapeHtml(cat)} (${count})</button>`;
          })
          .join('');

        const listHtml = visible.length
          ? visible
              .map(
                (d) => `
                <button type="button" class="vsp-example-row ${d.id === selected?.id ? 'is-selected' : ''}" data-ex-id="${escapeHtml(d.id)}">
                  <span class="vsp-example-title">${escapeHtml(d.title || d.name || d.id)}</span>
                  <span class="vsp-example-meta">
                    <span>${escapeHtml(d._cat)}</span>
                    <span>&middot;</span>
                    <span>Top: <code>${escapeHtml(d.topModule || 'top')}</code></span>
                    <span>&middot;</span>
                    <span>${Array.isArray(d.files) ? d.files.length : 0} files</span>
                  </span>
                </button>`
              )
              .join('')
          : `<div style="padding:28px;text-align:center;color:var(--vsp-text-muted);">No example projects in this category.</div>`;

        const cleanCopy = sanitizeProjectName(copyName, 'example_project');
        const detailPart = selected?.part || selectedTarget.part;
        const detailBoardName = selected?.boardName || selectedTarget.boardName;
        const detailHtml = selected
          ? `
            <div style="font-size:14px;font-weight:700;color:var(--vsp-text);">${escapeHtml(selected.title || selected.name)}</div>
            <div style="font-size:12px;color:var(--vsp-text-secondary);line-height:1.5;">${escapeHtml(selected.description || 'Built-in Artix-7 reference project.')}</div>
            <table class="vsp-summary-table">
              <tbody>
                <tr><th>Category</th><td>${escapeHtml(selected._cat)}</td></tr>
                <tr><th>Top Module</th><td><code>${escapeHtml(selected.topModule || 'top')}</code></td></tr>
                <tr><th>Testbench</th><td><code>${escapeHtml(selected.simTop || 'none')}</code></td></tr>
                <tr><th>Target Part</th><td><code>${escapeHtml(detailPart)}</code> (${escapeHtml(detailBoardName)})</td></tr>
              </tbody>
            </table>
            <div class="vsp-field-group">
              <label class="vsp-field-label">Included Files (${Array.isArray(selected.files) ? selected.files.length : 0})</label>
              <div class="vsp-source-list">
                ${(selected.files || [])
                  .map((f) => `<div class="vsp-source-row"><span>${escapeHtml(f.path)}</span><span>${escapeHtml(f.type || 'rtl')}</span></div>`)
                  .join('')}
              </div>
            </div>
            <div class="vsp-field-group">
              <label class="vsp-field-label" for="vsp-ex-copy-name">Workspace Copy Project Name</label>
              <input id="vsp-ex-copy-name" type="text" class="vsp-input vsp-input-mono" value="${escapeHtml(copyName)}" data-ex-copy-name />
              <div style="font-size:11px;color:var(--vsp-text-muted);">Destination: <code data-ex-copy-path>projects/${escapeHtml(cleanCopy)}/${escapeHtml(cleanCopy)}.xpr</code></div>
            </div>
          `
          : `<div style="color:var(--vsp-text-muted);">Select an example project to inspect its files and create a writable workspace copy.</div>`;

        this.modalRootEl.innerHTML = `
          <div class="vsp-modal-backdrop" data-vsp-backdrop>
            <div class="vsp-modal-dialog vsp-modal-dialog--wide" role="dialog" aria-label="Open Example Project">
              <div class="vsp-modal-header">
                <span class="vsp-modal-title">Open Example Project &mdash; Built-In Basys 3 &amp; Competition Designs</span>
                <button type="button" class="vsp-modal-close" data-vsp-close>&times;</button>
              </div>
              <div class="vsp-gallery-body">
                <div class="vsp-gallery-list-pane">
                  <div class="vsp-cat-tabs">${tabsHtml}</div>
                  <div class="vsp-gallery-items">${listHtml}</div>
                </div>
                <div class="vsp-gallery-detail-pane">${detailHtml}</div>
              </div>
              <div class="vsp-modal-footer">
                <span style="font-size:11px;color:var(--vsp-text-muted);">Cloning creates an independent editable project in <code>projects/</code>.</span>
                <div class="vsp-footer-actions">
                  <button type="button" class="vsp-btn" data-vsp-close>Cancel</button>
                  <button type="button" class="vsp-btn vsp-btn-primary" data-ex-clone ${!selected ? 'disabled' : ''}>Create Copy &amp; Open</button>
                </div>
              </div>
            </div>
          </div>
        `;

        wireCommon();

        this.modalRootEl.querySelectorAll('[data-ex-cat]').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeCat = btn.getAttribute('data-ex-cat');
            draw();
          });
        });

        this.modalRootEl.querySelectorAll('[data-ex-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedId = btn.getAttribute('data-ex-id');
            const hit = demos.find((d) => d.id === selectedId);
            if (hit) copyName = `${sanitizeProjectName(hit.name || hit.id)}_copy`;
            draw();
          });
        });

        const nameIn = this.modalRootEl.querySelector('[data-ex-copy-name]');
        const pathOut = this.modalRootEl.querySelector('[data-ex-copy-path]');
        nameIn?.addEventListener('input', () => {
          copyName = nameIn.value;
          const c = sanitizeProjectName(copyName, 'example_project');
          if (pathOut) pathOut.textContent = `projects/${c}/${c}.xpr`;
        });

        this.modalRootEl.querySelector('[data-ex-clone]')?.addEventListener('click', () => {
          if (!selected) return;
          const finalName = sanitizeProjectName(copyName, `${selected.id}_copy`);
          close();
          this.callbacks.onCloneExample?.(selected.id, finalName, selected);
        });
      };

      draw();
    });
  }

  /* --------------------------------------------------------------------------
   * 6. LEARNING CENTER MODALS (Documentation, Quick Take Workflows, What's New)
   * -------------------------------------------------------------------------- */

  openLearningModal(section = 'docs') {
    const active = ['docs', 'videos', 'whats-new'].includes(section) ? section : 'docs';
    const titles = {
      docs: 'Documentation and Tutorials — Basys 3, Voicebridge Labs & RV32I Reference',
      videos: 'Quick Take Videos — Interactive Guided Workflows',
      'whats-new': "What's New in Vivado 2025.2 Web Studio",
    };

    this._renderModal((close, wireCommon) => {
      let bodyHtml = '';
      if (active === 'docs') {
        bodyHtml = `
          <div class="vsp-doc-section">
            <h4>1. Digilent Basys 3 (xc7a35tcpg236-1) Master Pinout Quick Reference</h4>
            <table class="vsp-doc-table">
              <thead>
                <tr><th>Peripheral</th><th>HDL Port</th><th>Package Pins</th><th>Polarity / Standard</th></tr>
              </thead>
              <tbody>
                <tr><td>100 MHz System Clock</td><td><code>clk</code></td><td><code>W5</code></td><td>LVCMOS33, 10.00 ns period</td></tr>
                <tr><td>Slide Switches (16)</td><td><code>sw[15:0]</code></td><td><code>V17..R2</code></td><td>Active-High (1 = Up)</td></tr>
                <tr><td>User LEDs (16)</td><td><code>led[15:0]</code></td><td><code>U16..L1</code></td><td>Active-High (1 = Lit)</td></tr>
                <tr><td>Pushbuttons (5)</td><td><code>btnC, btnU, btnL, btnR, btnD</code></td><td><code>U18, T18, W19, T17, U17</code></td><td>Active-High (Momentary)</td></tr>
                <tr><td>4-Digit 7-Segment Anodes</td><td><code>an[3:0]</code></td><td><code>U2, U4, V4, W4</code></td><td>Active-LOW (0 = Digit ON)</td></tr>
                <tr><td>7-Segment Cathodes + DP</td><td><code>seg[6:0], dp</code></td><td><code>W7..U7, V7</code></td><td>Active-LOW (<code>{g,f,e,d,c,b,a}</code>)</td></tr>
                <tr><td>USB-RS232 UART</td><td><code>RsRx, RsTx</code></td><td><code>B18, A18</code></td><td>3.3V TTL (115200 8N1 default)</td></tr>
                <tr><td>VGA 12-bit RGB + Sync</td><td><code>vgaRed[3:0], vgaGreen[3:0], vgaBlue[3:0], Hsync, Vsync</code></td><td><code>G19..N19, J17..D17, N18..J18, P19, R19</code></td><td>640x480 @ 60 Hz (25 MHz)</td></tr>
              </tbody>
            </table>
          </div>

          <div class="vsp-doc-section">
            <h4>2. Voicebridge Competition Labs (Labs 1 - 3) Walkthrough</h4>
            <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">
              <li><strong>Lab 1 (Combinational &amp; Display Logic):</strong> Open from Example Projects, run RTL Linter (F7) and Behavioral Simulation (F9), verify zero latches, then inspect live switches and active-low 7-segment digits in Hardware Manager.</li>
              <li><strong>Lab 2 (Sequential Counters, Debouncers &amp; FSM):</strong> Validate button edge capture and debouncing timing, synthesize to Artix-7 LUTs/FFs (F11), and inspect the synthesized gate-level schematic.</li>
              <li><strong>Lab 3 (Full System Integration &amp; Serial I/O):</strong> Integrate UART/FIFO/datapath blocks, verify testbench pass messages in Tcl Console, and stream live characters in the Virtual Basys 3 UART terminal.</li>
            </ul>
          </div>

          <div class="vsp-doc-section">
            <h4>3. MicroBlaze-V RV32I SoC Memory Map</h4>
            <table class="vsp-doc-table">
              <thead>
                <tr><th>Address Range</th><th>Region / Peripheral</th><th>Access</th></tr>
              </thead>
              <tbody>
                <tr><td><code>0x0000_0000 - 0x0000_0FFF</code></td><td>Instruction / Data BRAM (4 KB)</td><td>R / W / Exec</td></tr>
                <tr><td><code>0x4000_0000 - 0x4000_000F</code></td><td>AXI GPIO — Basys 3 LEDs &amp; Switches</td><td>R / W</td></tr>
                <tr><td><code>0x4000_0010 - 0x4000_001F</code></td><td>7-Segment Display Controller Register</td><td>W</td></tr>
                <tr><td><code>0x4060_0000 - 0x4060_000F</code></td><td>AXI UART Lite (TX/RX FIFO &amp; Status)</td><td>R / W</td></tr>
                <tr><td><code>0x41C0_0000 - 0x41C0_001F</code></td><td>AXI Timer / Cycle Counter</td><td>R / W</td></tr>
              </tbody>
            </table>
          </div>

          <div class="vsp-doc-section">
            <h4>4. Portable <code>projects/</code> Workspace Migration Guide</h4>
            <p style="margin:0;">Every project is organized as <code>projects/&lt;project_name&gt;/&lt;project_name&gt;.xpr</code> alongside its <code>src/</code>, <code>constrs/</code>, <code>sim/</code>, and <code>ip/</code> folders. To move your entire workspace to another computer, click <strong>Backup All Projects (.zip)</strong> on the Start Page, then drag and drop that <code>.zip</code> file (or an unzipped <code>projects/</code> folder) onto the Start Page on the destination machine.</p>
          </div>
        `;
      } else if (active === 'videos') {
        bodyHtml = `
          <p style="margin:0;color:var(--vsp-text-secondary);">Launch any interactive guided workflow below to walk step-by-step through standard Vivado 2025.2 FPGA development flows:</p>
          <div class="vsp-workflow-grid">
            <div class="vsp-workflow-card">
              <span class="vsp-workflow-badge">Workflow 01 &middot; 3 min</span>
              <strong>Create a New Basys 3 RTL Project</strong>
              <span style="font-size:11.5px;color:var(--vsp-text-secondary);">Step through the 4-step wizard, create a top module with XDC constraints, and run Artix-7 synthesis.</span>
              <button type="button" class="vsp-btn vsp-btn-primary vsp-btn-sm" data-wf-launch="create">Start Guided Wizard</button>
            </div>
            <div class="vsp-workflow-card">
              <span class="vsp-workflow-badge">Workflow 02 &middot; 4 min</span>
              <strong>Customize &amp; Instantiate Vivado IP</strong>
              <span style="font-size:11.5px;color:var(--vsp-text-secondary);">Configure Clocking Wizard, Block Memory Generator, or UART Lite with live IP Symbol preview and .veo templates.</span>
              <button type="button" class="vsp-btn vsp-btn-primary vsp-btn-sm" data-wf-launch="ip">Open Manage IP Studio</button>
            </div>
            <div class="vsp-workflow-card">
              <span class="vsp-workflow-badge">Workflow 03 &middot; 5 min</span>
              <strong>Clone &amp; Simulate Competition Labs</strong>
              <span style="font-size:11.5px;color:var(--vsp-text-secondary);">Browse Voicebridge Labs 1-3 and MicroBlaze-V RV32I SoC, create a local copy, and run behavioral waveforms.</span>
              <button type="button" class="vsp-btn vsp-btn-primary vsp-btn-sm" data-wf-launch="example">Open Example Gallery</button>
            </div>
            <div class="vsp-workflow-card">
              <span class="vsp-workflow-badge">Workflow 04 &middot; 3 min</span>
              <strong>Program Virtual Digilent Basys 3</strong>
              <span style="font-size:11.5px;color:var(--vsp-text-secondary);">Open Hardware Manager directly to interact with switches, buttons, LEDs, 7-segment display, VGA, and UART.</span>
              <button type="button" class="vsp-btn vsp-btn-primary vsp-btn-sm" data-wf-launch="hw">Open Hardware Manager</button>
            </div>
          </div>
        `;
      } else {
        bodyHtml = `
          <div class="vsp-doc-section">
            <h4>AMD Vivado 2025.2 ML Edition Web Studio — Release Highlights</h4>
            <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:7px;">
              <li><strong>Classic Vivado 2025.2 Start Page:</strong> Unified entry experience with Quick Start, Tasks, Learning Center, searchable Recent Projects with context menus, and collapsible Start Page Tcl Console.</li>
              <li><strong>Portable Multi-Project Workspace:</strong> Full support for saving projects in standard <code>projects/&lt;name&gt;/&lt;name&gt;.xpr</code> layout, exporting complete workspace <code>.zip</code> archives, linking a local <code>projects/</code> directory via File System Access API, and drag-and-drop folder/archive restoration.</li>
              <li><strong>Manage IP Studio (9 Artix-7 IP Cores):</strong> Full IP Catalog and 2-pane Customize IP wizard with live dynamic IP Block Symbol SVG rendering, generating Yosys-verified Verilog (<code>.v</code>), instantiation templates (<code>.veo</code>), and re-customizable <code>.xci</code> metadata.</li>
              <li><strong>Voicebridge Competition Labs &amp; MicroBlaze-V RV32I SoC:</strong> One-click cloning of all built-in reference designs into editable workspace projects with full IEEE-1364 behavioral simulation and XC7 synthesis support.</li>
              <li><strong>Streamlined Tasks Experience:</strong> Focused directly on Manage IP and Hardware Manager for rapid Basys 3 hardware iteration.</li>
            </ul>
          </div>
        `;
      }

      this.modalRootEl.innerHTML = `
        <div class="vsp-modal-backdrop" data-vsp-backdrop>
          <div class="vsp-modal-dialog vsp-modal-dialog--wide" role="dialog" aria-label="${escapeHtml(titles[active])}">
            <div class="vsp-modal-header">
              <span class="vsp-modal-title">${escapeHtml(titles[active])}</span>
              <button type="button" class="vsp-modal-close" data-vsp-close>&times;</button>
            </div>
            <div class="vsp-doc-body">${bodyHtml}</div>
            <div class="vsp-modal-footer">
              <span style="font-size:11px;color:var(--vsp-text-muted);">AMD Vivado 2025.2 Learning Center</span>
              <div class="vsp-footer-actions">
                <button type="button" class="vsp-btn vsp-btn-primary" data-vsp-close>Close</button>
              </div>
            </div>
          </div>
        </div>
      `;

      wireCommon();

      this.modalRootEl.querySelectorAll('[data-wf-launch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = btn.getAttribute('data-wf-launch');
          close();
          if (target === 'create') this.openCreateProjectWizard();
          else if (target === 'ip') this.callbacks.onOpenManageIp?.();
          else if (target === 'example') this.openExampleProjectDialog();
          else if (target === 'hw') this.callbacks.onOpenHardwareManager?.();
        });
      });
    });
  }
}
