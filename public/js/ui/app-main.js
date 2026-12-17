/* ============================================================================
 * WEBverilog.FPGA — Vivado 2025.2 Web Studio Main Application Controller
 * File: public/js/ui/app-main.js
 * Wires all Core EDA Engines, Virtual Basys 3 Hardware, and Vivado 2025.2 UI.
 * ============================================================================ */

import {
  BASYS3_PART,
  BASYS3_PINS,
  PIN_BY_PACKAGE,
  parseXdc,
  generateXdc,
  autoAssignBasys3Pins,
  runVivadoDrc,
} from '../core/basys3-db.js';
import {
  analyzeVerilogSources,
  detectBackend,
  runLinter,
  runFullSynthesis,
} from '../core/yosys-compile.js';
import { Basys3JitSimulator } from '../core/jit-sim-engine.js';
import {
  parseVcd,
  runBehavioralSimulation,
} from '../core/behavioral-sim.js';
import { VirtualBasys3Board } from '../hardware/basys3-board-ui.js';
import {
  Basys3VgaMonitor,
  Basys3UartTerminal,
  Basys3PmodInspector,
} from '../hardware/basys3-vga-uart.js';
import { VivadoSchematicViewer } from './schematic-viewer.js';
import { VivadoWaveformViewer } from './waveform-viewer.js';
import {
  VivadoPinPlanner,
  VivadoTclConsole,
  renderReportsPanel,
  openTemplatesModal,
  openIpCatalogModal,
} from './pin-planner-tcl.js';
import {
  DEMO_PROJECTS,
  DEFAULT_DEMO_PROJECT_ID,
  getDemoProjectById,
} from '../examples/demo-projects.js';

const STORAGE_KEY_PREFIX = 'webverilog_fpga_v2025_2_';
const THEME_STORAGE_KEY = 'webverilog_fpga_theme';

/* ----------------------------------------------------------------------------
 * Utility Helpers
 * -------------------------------------------------------------------------- */
function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 250);
}

function fmtNum(val, digits = 3, fallback = '—') {
  if (val === undefined || val === null || Number.isNaN(Number(val))) return fallback;
  return Number(val).toFixed(digits);
}

function cloneDemoProject(demo) {
  return {
    id: demo.id,
    name: demo.name || 'project_1',
    title: demo.title || demo.name,
    description: demo.description || '',
    topModule: demo.topModule || '',
    simTop: demo.simTop || '',
    recommendedTurbo: Boolean(demo.recommendedTurbo),
    files: (demo.files || []).map((f) => ({
      path: f.path,
      type: f.type || (f.path.endsWith('.xdc') ? 'xdc' : f.path.startsWith('sim/') ? 'sim' : 'verilog'),
      content: f.content || '',
      dirty: false,
    })),
  };
}

function getFileCategory(file) {
  if (file.type === 'xdc' || file.path.toLowerCase().endsWith('.xdc')) return 'xdc';
  if (file.type === 'sim' || /(^|\/)(sim\/|tb_)/i.test(file.path)) return 'sim';
  return 'verilog';
}

/* ----------------------------------------------------------------------------
 * Vivado 2025.2 Web Application Class
 * -------------------------------------------------------------------------- */
class VivadoWebStudioApp {
  constructor() {
    this.project = null;
    this.openTabs = [];
    this.activeFilePath = null;
    this.activeWorkspacePanel = 'panel-summary';
    this.activeDockPanel = 'dock-runs';
    this.sourcesView = 'hierarchy';
    this.sourcesExpanded = true;
    this.summaryView = 'overview';

    this.backendInfo = { available: false, engines: {} };
    this.ws = null;
    this.isBusy = false;

    this.analysis = null;
    this.synthesisResult = null;
    this.implComplete = false;
    this.bitstreamReady = false;
    this.simResult = null;
    this.messages = [];
    this.severityFilter = {
      ERROR: true,
      'CRITICAL WARNING': true,
      WARNING: true,
      INFO: true,
    };

    // Sub-components
    this.schematicViewer = null;
    this.waveformViewer = null;
    this.pinPlanner = null;
    this.tclConsole = null;
    this.virtualBoard = null;
    this.vgaMonitor = null;
    this.uartTerminal = null;
    this.pmodInspector = null;
    this.jitSim = null;

    // Editor DOM refs
    this.editorTextarea = null;
    this.editorGutter = null;
  }

  async init() {
    this._applySavedTheme();
    this._initDemoSelector();
    this._initEditorWidget();
    this._initSubViewers();
    this._bindGlobalMenusAndButtons();
    this._bindFlowNavigator();
    this._bindWorkspaceTabs();
    this._bindBottomDockTabs();
    this._bindSourcesPane();
    this._bindMessagesFilters();
    this._bindResizers();
    this._bindKeyboardShortcuts();

    // Load default project (restoring local edits if present)
    this.loadProjectById(DEFAULT_DEMO_PROJECT_ID, { tryLocalStorage: true });

    // Detect hybrid backend & attach optional WebSocket log stream
    this._detectBackendAndWs();

    // Print authentic Vivado 2025.2 startup banner in Tcl Console
    this.tclConsole?.print(
      '****** Vivado v2025.2 Web Studio (64-bit WASM / Hybrid Codespace Engine)',
      'info'
    );
    this.tclConsole?.print(
      `  **** Target Device: ${BASYS3_PART.part} (${BASYS3_PART.family} — Digilent Basys 3, 100 MHz W5)`,
      'info'
    );
    this.tclConsole?.print(
      '  **** Type "help" for Tcl commands, or click Run Synthesis / Open Hardware Manager in Flow Navigator.',
      'info'
    );

    this._setStatusHint('Ready — Select a flow step in Flow Navigator or switch demo projects in the top bar.');
  }

  /* --------------------------------------------------------------------------
   * Backend Detection & WebSocket Streaming
   * ------------------------------------------------------------------------ */
  async _detectBackendAndWs() {
    const badgeEl = $('statusbar-engine');
    try {
      this.backendInfo = await detectBackend();
    } catch {
      this.backendInfo = { available: false, engines: {} };
    }

    if (this.backendInfo?.available) {
      const eng = this.backendInfo.engines || {};
      const activeList = [
        eng.yosys ? 'Native Yosys' : 'Yosys WASM',
        eng.iverilog ? 'Native Icarus' : 'JS IEEE-1364',
        eng.vivado ? '+Vivado CLI' : '',
      ].filter(Boolean).join(' • ');
      if (badgeEl) badgeEl.textContent = `Engine: Hybrid Server (${activeList})`;
      const simEl = $('summary-simulator');
      if (simEl) simEl.textContent = eng.iverilog ? 'Icarus Verilog (Native) + JS Fallback' : 'IEEE-1364 Web Simulator';
      this._connectWebSocket();
    } else {
      if (badgeEl) badgeEl.textContent = 'Engine: 100% Browser WebAssembly (Offline / GitHub Pages)';
      const simEl = $('summary-simulator');
      if (simEl) simEl.textContent = 'IEEE-1364 Browser Simulator (WASM/JS)';
    }
  }

  _connectWebSocket() {
    try {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${location.host}/ws`);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'log' && msg.line) {
            this._appendCompilerLog(msg.line);
          }
        } catch {
          /* ignore non-JSON frames */
        }
      };
      ws.onerror = () => {
        /* graceful silent fallback */
      };
      this.ws = ws;
    } catch {
      /* ignore */
    }
  }

  /* --------------------------------------------------------------------------
   * Theme & Layout
   * ------------------------------------------------------------------------ */
  _applySavedTheme() {
    const saved = localStorage.getItem(THEME_STORAGE_KEY) || 'light';
    this.setTheme(saved);
  }

  setTheme(theme) {
    const normalized = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
    $('vivado-app')?.setAttribute('data-theme', normalized);
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
    const btn = $('theme-toggle-btn');
    if (btn) {
      btn.textContent = normalized === 'dark' ? '☀ Light' : '☾ Dark';
    }
  }

  setLayoutPreset(preset) {
    const valid = ['default', 'io-planning', 'simulation', 'schematic', 'hardware'];
    const next = valid.includes(preset) ? preset : 'default';
    $('vivado-app')?.setAttribute('data-layout', next);
    const sel = $('layout-preset-select');
    if (sel) sel.value = next;

    if (next === 'io-planning') this.activateWorkspacePanel('panel-io-planning');
    else if (next === 'simulation') this.activateWorkspacePanel('panel-waveform');
    else if (next === 'schematic') this.activateWorkspacePanel('panel-schematic');
    else if (next === 'hardware') this.activateWorkspacePanel('panel-hardware');
    this._setStatusHint(`Layout switched to: ${next}`);
  }

  /* --------------------------------------------------------------------------
   * Sub-Viewers Initialization
   * ------------------------------------------------------------------------ */
  _initSubViewers() {
    const schematicMount = $('schematic-mount');
    if (schematicMount) {
      this.schematicViewer = new VivadoSchematicViewer(schematicMount, {
        onSelectObject: (obj) => this._showProperties(obj),
        onModeChange: (mode) => {
          this._setContextBanner(
            mode === 'xc7'
              ? `SYNTHESIZED DESIGN (Artix-7 XC7) - ${this.project?.name || 'project_1'}`
              : `ELABORATED RTL DESIGN - ${this.project?.name || 'project_1'}`
          );
        },
      });
    }

    const waveformMount = $('waveform-mount');
    if (waveformMount) {
      this.waveformViewer = new VivadoWaveformViewer(waveformMount, {
        onSelectSignal: (sig) => this._showProperties({
          kind: 'signal',
          name: sig?.fullName || sig?.name || 'signal',
          type: `Waveform Signal (${sig?.width || 1}-bit)`,
          properties: {
            Scope: sig?.scope || 'top',
            Width: `${sig?.width || 1} bit(s)`,
            Value: sig?.value ?? '—',
            Radix: sig?.radix || 'hex',
            Transitions: sig?.transitions?.length ?? 0,
          },
        }),
      });
    }

    const pinPlannerMount = $('pin-planner-mount');
    if (pinPlannerMount) {
      this.pinPlanner = new VivadoPinPlanner(pinPlannerMount, {
        onUpdateXdc: (newXdcText) => {
          this._setProjectXdcText(newXdcText);
          this._refreshPinPlannerAndDrc();
          this.tclConsole?.print('INFO: [Constraints] Updated constraints/basys3.xdc from I/O Pin Planner.', 'info');
        },
        onSelectObject: (obj) => this._showProperties(obj),
      });
    }

    const tclMount = $('tcl-console-mount');
    if (tclMount) {
      this.tclConsole = new VivadoTclConsole(tclMount, {
        getState: () => ({
          project: this.project,
          synthesisResult: this.synthesisResult,
          topPorts: this._getTopPorts(),
          xdcText: this._getProjectXdcText(),
        }),
        synth_design: async () => this.runSynthesisFlow({ switchToSchematic: false }),
        launch_runs: async (args) => {
          const joined = Array.isArray(args) ? args.join(' ') : String(args || '');
          if (/impl_1/i.test(joined)) {
            await this.runImplementationFlow();
            if (/write_bitstream/i.test(joined)) await this.runGenerateBitstreamFlow();
          } else {
            await this.runSynthesisFlow({ switchToSchematic: false });
          }
        },
        onRunImplementation: async () => this.runImplementationFlow(),
        write_bitstream: async () => this.runGenerateBitstreamFlow(),
        launch_simulation: async () => this.runSimulationFlow(),
        open_hw_manager: async () => this.openHardwareManagerFlow(),
        program_hw_devices: async () => this.openHardwareManagerFlow({ autoProgram: true }),
        onUpdateXdc: (xdcText) => {
          this._setProjectXdcText(xdcText);
          this._refreshPinPlannerAndDrc();
        },
        onSetPortProperty: ({ xdcText }) => {
          if (typeof xdcText === 'string') {
            this._setProjectXdcText(xdcText);
            this._refreshPinPlannerAndDrc();
          }
        },
        reset_run: () => this.resetDesignRuns(),
      });
    }

    const hwMount = $('virtual-basys3-mount');
    if (hwMount) {
      this.virtualBoard = new VirtualBasys3Board(hwMount, {
        onPinClick: ({ role, pin }) => {
          const pinMeta = pin ? PIN_BY_PACKAGE.get(pin) : null;
          this._showProperties({
            kind: 'package_pin',
            name: `${role || pin} (${pin || '—'})`,
            type: 'Digilent Basys 3 Physical Pin',
            properties: {
              'Package Pin': pin || '—',
              'Basys 3 Role': role || pinMeta?.role || '—',
              Group: pinMeta?.group || '—',
              'I/O Standard': pinMeta?.iostandard || 'LVCMOS33',
              'I/O Bank': pinMeta?.bank ? `Bank ${pinMeta.bank}` : '—',
              'Active Low': pinMeta?.activeLow ? 'YES (0 = Active)' : 'No (Active High)',
              Description: pinMeta?.desc || 'Artix-7 xc7a35tcpg236-1 Bonded Pad',
            },
          });
        },
        onLog: (msg) => {
          this.tclConsole?.print(`[Hardware Manager] ${msg}`, 'info');
        },
      });

      const mounts = this.virtualBoard.getMounts?.() || {};
      if (mounts.vgaMount) {
        this.vgaMonitor = new Basys3VgaMonitor(mounts.vgaMount);
      }
      if (mounts.uartMount) {
        this.uartTerminal = new Basys3UartTerminal(mounts.uartMount, {
          defaultBaud: 115200,
          onSendBytes: (bytes, baudRate) => {
            if (this.jitSim) {
              this.jitSim.enqueueUartRxBytes(bytes, baudRate || 115200, 100_000_000);
            }
          },
        });
      }
      if (mounts.pmodMount) {
        this.pmodInspector = new Basys3PmodInspector(mounts.pmodMount, {
          onToggleInput: (header, bitIndex, val) => {
            if (this.jitSim) this.jitSim.setPmodInput(header, bitIndex, val);
          },
        });
      }

      if (typeof this.virtualBoard.attachPeripherals === 'function') {
        this.virtualBoard.attachPeripherals({
          vgaMonitor: this.vgaMonitor,
          uartTerminal: this.uartTerminal,
          pmodInspector: this.pmodInspector,
        });
      }
    }
  }

  /* --------------------------------------------------------------------------
   * Multi-File Line-Numbered Verilog / XDC Code Editor
   * ------------------------------------------------------------------------ */
  _initEditorWidget() {
    const mount = $('code-editor-mount');
    if (!mount) return;
    mount.innerHTML = '';

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;width:100%;height:100%;overflow:hidden;background:var(--viv-bg-code);';

    const gutter = document.createElement('pre');
    gutter.className = 'vivado-editor-gutter';
    gutter.style.cssText =
      'margin:0;padding:10px 8px 10px 6px;min-width:46px;text-align:right;user-select:none;' +
      'background:var(--viv-bg-code-gutter);color:var(--viv-text-muted);border-right:1px solid var(--viv-border-subtle);' +
      'font-family:var(--viv-font-mono);font-size:13px;line-height:1.55;overflow:hidden;flex-shrink:0;';

    const ta = document.createElement('textarea');
    ta.spellcheck = false;
    ta.setAttribute('autocomplete', 'off');
    ta.setAttribute('autocorrect', 'off');
    ta.setAttribute('autocapitalize', 'off');
    ta.setAttribute('aria-label', 'Verilog and XDC Source Editor');
    ta.style.cssText =
      'flex:1;width:100%;height:100%;border:0;resize:none;padding:10px 12px;margin:0;' +
      'background:var(--viv-bg-code);color:var(--viv-text-primary);font-family:var(--viv-font-mono);' +
      'font-size:13px;line-height:1.55;tab-size:2;white-space:pre;overflow:auto;outline:none;';

    wrap.appendChild(gutter);
    wrap.appendChild(ta);
    mount.appendChild(wrap);

    this.editorTextarea = ta;
    this.editorGutter = gutter;

    ta.addEventListener('scroll', () => {
      gutter.scrollTop = ta.scrollTop;
    });

    ta.addEventListener('input', () => {
      const file = this._getActiveFile();
      if (file) {
        file.content = ta.value;
        file.dirty = true;
        this._renderEditorTabs();
        this._updateLineNumbers();
        this._scheduleLightweightAnalysis();
      }
    });

    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        ta.value = ta.value.slice(0, start) + '  ' + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = start + 2;
        ta.dispatchEvent(new Event('input'));
      }
    });

    const updateCursor = () => {
      const pos = ta.selectionStart || 0;
      const before = ta.value.slice(0, pos);
      const lines = before.split('\n');
      const ln = lines.length;
      const col = lines[lines.length - 1].length + 1;
      const status = $('editor-cursor-status');
      if (status) status.textContent = `Ln ${ln}, Col ${col}`;
    };
    ta.addEventListener('keyup', updateCursor);
    ta.addEventListener('click', updateCursor);

    const fontSel = $('editor-font-size');
    fontSel?.addEventListener('change', () => {
      const px = `${fontSel.value}px`;
      ta.style.fontSize = px;
      gutter.style.fontSize = px;
    });

    $('btn-editor-add-file')?.addEventListener('click', () => this._openAddSourceModal());
    $('btn-editor-lint')?.addEventListener('click', () => this.runLinterFlow());
  }

  _updateLineNumbers() {
    if (!this.editorTextarea || !this.editorGutter) return;
    const lineCount = Math.max(1, this.editorTextarea.value.split('\n').length);
    let out = '';
    for (let i = 1; i <= lineCount; i++) out += i + '\n';
    this.editorGutter.textContent = out;
  }

  _scheduleLightweightAnalysis() {
    clearTimeout(this._analysisTimer);
    this._analysisTimer = setTimeout(() => {
      this._refreshStaticAnalysis();
    }, 350);
  }

  /* --------------------------------------------------------------------------
   * Demo Selector & Project Loading / Saving
   * ------------------------------------------------------------------------ */
  _initDemoSelector() {
    const sel = $('demo-project-select');
    if (!sel) return;
    sel.innerHTML = '';
    for (const demo of DEMO_PROJECTS) {
      const opt = document.createElement('option');
      opt.value = demo.id;
      opt.textContent = demo.title || demo.name;
      sel.appendChild(opt);
    }
    sel.addEventListener('change', () => {
      this.loadProjectById(sel.value, { tryLocalStorage: true });
    });
  }

  loadProjectById(demoId, { tryLocalStorage = false } = {}) {
    const demo = getDemoProjectById(demoId) || DEMO_PROJECTS[0];
    let loaded = null;

    if (tryLocalStorage) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_PREFIX + demo.id);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.files) && parsed.files.length > 0) {
            loaded = parsed;
          }
        }
      } catch {
        /* ignore corrupted storage */
      }
    }

    this.project = loaded || cloneDemoProject(demo);
    const sel = $('demo-project-select');
    if (sel) sel.value = demo.id;

    // Pause running simulation cleanly when changing project
    this.virtualBoard?.pause?.();
    this.virtualBoard?.setBitfileLoaded?.(false, '');
    this.vgaMonitor?.reset?.();
    this.uartTerminal?.clearScreen?.();
    this.jitSim = null;
    this.synthesisResult = null;
    this.implComplete = false;
    this.bitstreamReady = false;
    this.simResult = null;
    this.messages = [];

    // Open primary Verilog file + basys3.xdc in tabs
    const primaryV = this.project.files.find((f) => getFileCategory(f) === 'verilog') || this.project.files[0];
    const xdcFile = this.project.files.find((f) => getFileCategory(f) === 'xdc');
    this.openTabs = [];
    if (primaryV) this.openTabs.push(primaryV.path);
    if (xdcFile && xdcFile.path !== primaryV?.path) this.openTabs.push(xdcFile.path);
    this.activeFilePath = primaryV?.path || null;

    this._refreshStaticAnalysis();
    this._renderAllProjectViews();
    this._renderEditorContent();
    this._renderBlockDesignCanvas();
    this._updateTopStatusBadge('Ready', 'neutral');
    this._setContextBanner(`PROJECT MANAGER - ${this.project.name} (${BASYS3_PART.part})`);

    this.tclConsole?.print(
      `INFO: [Project] Loaded "${this.project.title}" (top: ${this.project.topModule}, sim: ${this.project.simTop}, ${this.project.files.length} files).`,
      'info'
    );
  }

  saveProjectToStorage() {
    if (!this.project) return;
    this.project.files.forEach((f) => (f.dirty = false));
    try {
      localStorage.setItem(STORAGE_KEY_PREFIX + this.project.id, JSON.stringify(this.project));
    } catch {
      /* ignore quota */
    }
    this._renderEditorTabs();
    this._setStatusHint(`Project "${this.project.name}" saved to browser workspace.`);
    this.tclConsole?.print(`INFO: [Project] Saved "${this.project.name}" to workspace storage.`, 'info');
  }

  _getActiveFile() {
    if (!this.project || !this.activeFilePath) return null;
    return this.project.files.find((f) => f.path === this.activeFilePath) || null;
  }

  _getProjectXdcFile() {
    if (!this.project) return null;
    return this.project.files.find((f) => getFileCategory(f) === 'xdc') || null;
  }

  _getProjectXdcText() {
    return this._getProjectXdcFile()?.content || '';
  }

  _setProjectXdcText(newText) {
    if (!this.project) return;
    let xdc = this._getProjectXdcFile();
    if (!xdc) {
      xdc = { path: 'constraints/basys3.xdc', type: 'xdc', content: newText, dirty: true };
      this.project.files.push(xdc);
    } else {
      xdc.content = newText;
      xdc.dirty = true;
    }
    if (this.activeFilePath === xdc.path && this.editorTextarea) {
      this.editorTextarea.value = newText;
      this._updateLineNumbers();
    }
    this._renderSourcesTree();
    this._renderEditorTabs();
  }

  _getTopPorts() {
    if (this.synthesisResult?.topPorts?.length) return this.synthesisResult.topPorts;
    const mod = this.analysis?.modules?.find((m) => m.name === this.project?.topModule)
      || this.analysis?.modules?.[0];
    return mod?.ports || [];
  }

  _refreshStaticAnalysis() {
    if (!this.project) return;
    const designFiles = this.project.files.filter((f) => getFileCategory(f) === 'verilog');
    try {
      this.analysis = analyzeVerilogSources(designFiles);
      if (!this.project.topModule && this.analysis?.topModule) {
        this.project.topModule = this.analysis.topModule;
      }
    } catch {
      this.analysis = { modules: [], topModule: this.project.topModule, hierarchy: {} };
    }
    this._renderSourcesTree();
    this._refreshPinPlannerAndDrc();
    this._renderProjectSummary();
  }

  _refreshPinPlannerAndDrc() {
    const topPorts = this._getTopPorts();
    const xdcText = this._getProjectXdcText();
    const parsed = parseXdc(xdcText, topPorts);
    const drc = runVivadoDrc(topPorts, parsed, this.synthesisResult?.utilization || {});
    this.pinPlanner?.setDesignContext({
      topPorts,
      xdcText,
      drcList: drc,
      synthStats: this.synthesisResult?.utilization || {},
    });
    return { parsed, drc };
  }

  openFileInEditor(filePath, lineNumber = null) {
    const file = this.project?.files.find((f) => f.path === filePath);
    if (!file) return;
    if (!this.openTabs.includes(filePath)) this.openTabs.push(filePath);
    this.activeFilePath = filePath;
    this.activateWorkspacePanel('panel-editor');
    this._renderEditorTabs();
    this._renderEditorContent();
    this._renderSourcesTree();

    if (lineNumber && this.editorTextarea) {
      const lines = file.content.split('\n');
      const targetIdx = Math.max(0, Math.min(lines.length - 1, lineNumber - 1));
      let offset = 0;
      for (let i = 0; i < targetIdx; i++) offset += lines[i].length + 1;
      this.editorTextarea.focus();
      this.editorTextarea.setSelectionRange(offset, offset + (lines[targetIdx]?.length || 0));
      const approxLineHeight = 20;
      this.editorTextarea.scrollTop = Math.max(0, targetIdx * approxLineHeight - 120);
      if (this.editorGutter) this.editorGutter.scrollTop = this.editorTextarea.scrollTop;
    }

    this._showProperties({
      kind: 'source_file',
      name: file.path,
      type: getFileCategory(file) === 'xdc' ? 'XDC Constraints File' : getFileCategory(file) === 'sim' ? 'Verilog Testbench' : 'Verilog Design Source',
      properties: {
        Path: file.path,
        Category: getFileCategory(file).toUpperCase(),
        Lines: file.content.split('\n').length,
        Bytes: file.content.length,
        Modified: file.dirty ? 'Yes (unsaved)' : 'Clean',
      },
    });
  }

  _renderEditorTabs() {
    const bar = $('editor-file-tabs');
    if (!bar || !this.project) return;
    bar.innerHTML = '';

    for (const path of this.openTabs) {
      const file = this.project.files.find((f) => f.path === path);
      if (!file) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-file-tab' + (path === this.activeFilePath ? ' active' : '');
      const base = path.split('/').pop();
      btn.innerHTML = `<span>${escapeHtml(base)}${file.dirty ? ' ●' : ''}</span><span class="editor-file-close" title="Close">×</span>`;
      btn.addEventListener('click', (e) => {
        if (e.target.classList.contains('editor-file-close')) {
          this.openTabs = this.openTabs.filter((p) => p !== path);
          if (this.activeFilePath === path) {
            this.activeFilePath = this.openTabs[this.openTabs.length - 1] || null;
          }
          this._renderEditorTabs();
          this._renderEditorContent();
        } else {
          this.activeFilePath = path;
          this._renderEditorTabs();
          this._renderEditorContent();
        }
      });
      bar.appendChild(btn);
    }
  }

  _renderEditorContent() {
    const file = this._getActiveFile();
    const label = $('editor-active-filename');
    if (label) label.textContent = file ? file.path : 'No file open';
    if (!this.editorTextarea) return;
    this.editorTextarea.value = file ? file.content : '';
    this._updateLineNumbers();
  }

  /* --------------------------------------------------------------------------
   * Render All Vivado Views (Summary, Sources, Design Runs, Messages, Block Design)
   * ------------------------------------------------------------------------ */
  _renderAllProjectViews() {
    const titleEl = $('window-project-title');
    if (titleEl && this.project) {
      titleEl.textContent = `${this.project.name} - [/codespace/WEBverilog.FPGA/${this.project.name}.xpr] - Vivado 2025.2 Web Studio`;
    }
    this._renderSourcesTree();
    this._renderEditorTabs();
    this._renderProjectSummary();
    this._renderDesignRunsTable();
    this._renderMessagesList();
    if (this.synthesisResult) {
      const rptMount = $('reports-mount');
      if (rptMount) renderReportsPanel(rptMount, this.synthesisResult);
    }
  }

  _renderSourcesTree() {
    const container = $('sources-tree');
    if (!container || !this.project) return;
    const query = ($('sources-search-input')?.value || '').trim().toLowerCase();

    const designFiles = this.project.files.filter((f) => getFileCategory(f) === 'verilog');
    const xdcFiles = this.project.files.filter((f) => getFileCategory(f) === 'xdc');
    const simFiles = this.project.files.filter((f) => getFileCategory(f) === 'sim');

    const matchesQuery = (txt) => !query || txt.toLowerCase().includes(query);

    const makeGroup = (title, count, itemsHtml) => `
      <div class="sources-group" style="margin-bottom:4px;">
        <div class="sources-group-title" style="padding:3px 6px;font-weight:600;color:var(--viv-text-primary);display:flex;align-items:center;gap:5px;">
          <span>${this.sourcesExpanded ? '▾' : '▸'}</span>
          <span>📁 ${escapeHtml(title)} (${count})</span>
        </div>
        <div class="sources-group-items" style="display:${this.sourcesExpanded ? 'block' : 'none'};padding-left:16px;">
          ${itemsHtml || '<div style="padding:2px 6px;color:var(--viv-text-muted);font-style:italic;">(empty)</div>'}
        </div>
      </div>
    `;

    const renderFileRow = (f, icon, badge = '') => {
      if (!matchesQuery(f.path)) return '';
      const active = f.path === this.activeFilePath;
      return `
        <div class="sources-node" data-open-file="${escapeHtml(f.path)}"
          style="padding:3px 6px;cursor:pointer;border-radius:2px;display:flex;align-items:center;justify-content:space-between;gap:6px;background:${active ? 'var(--viv-bg-row-selected)' : 'transparent'};">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${icon} ${escapeHtml(f.path)}${f.dirty ? ' ●' : ''}</span>
          ${badge ? `<span style="font-size:10px;padding:0 4px;border-radius:2px;background:var(--viv-accent-soft);color:var(--viv-link);font-weight:700;">${escapeHtml(badge)}</span>` : ''}
        </div>`;
    };

    let html = '';
    if (this.sourcesView === 'compile-order') {
      const ordered = [...designFiles, ...xdcFiles, ...simFiles];
      html = makeGroup(
        'Compile Order (Synthesis & Simulation)',
        ordered.length,
        ordered.map((f, i) => renderFileRow(f, `${i + 1}.`, getFileCategory(f).toUpperCase())).join('')
      );
    } else if (this.sourcesView === 'libraries') {
      html = makeGroup(
        'xil_defaultlib',
        designFiles.length + simFiles.length,
        [...designFiles, ...simFiles].map((f) => renderFileRow(f, '📄', getFileCategory(f) === 'sim' ? 'SIM' : 'SYNTH')).join('')
      ) + makeGroup(
        'constrs_1',
        xdcFiles.length,
        xdcFiles.map((f) => renderFileRow(f, '📌', 'XDC')).join('')
      );
    } else {
      // Hierarchy view
      const topModName = this.project.topModule;
      const modRows = (this.analysis?.modules || [])
        .filter((m) => matchesQuery(m.name) || matchesQuery(m.file || ''))
        .map((m) => {
          const isTop = m.name === topModName;
          return `
            <div class="sources-node" data-open-file="${escapeHtml(m.file || designFiles[0]?.path || '')}" data-select-mod="${escapeHtml(m.name)}"
              style="padding:3px 6px;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:6px;${isTop ? 'font-weight:700;' : 'padding-left:18px;'}">
              <span>${isTop ? '🟩' : '🔹'} ${escapeHtml(m.name)} <span style="color:var(--viv-text-muted);font-weight:400;">(${escapeHtml((m.file || '').split('/').pop())})</span></span>
              ${isTop
                ? '<span style="font-size:10px;padding:0 4px;border-radius:2px;background:var(--viv-green-bg);color:var(--viv-green-ok);">TOP</span>'
                : `<button type="button" class="vivado-btn" data-set-top="${escapeHtml(m.name)}" style="height:17px;padding:0 5px;font-size:9.5px;" title="Set ${escapeHtml(m.name)} as Top Module">Set Top</button>`}
            </div>`;
        }).join('');

      const designRows = modRows || designFiles.map((f) => renderFileRow(f, '📄')).join('');
      const xdcRows = xdcFiles.map((f) => renderFileRow(f, '📌', 'Active')).join('');
      const simRows = simFiles.map((f) => renderFileRow(f, '🧪', f.path.includes(this.project.simTop) ? 'SIM TOP' : '')).join('');

      html =
        makeGroup('Design Sources', designFiles.length, designRows) +
        makeGroup('Constraints (constrs_1)', xdcFiles.length, xdcRows) +
        makeGroup('Simulation Sources (sim_1)', simFiles.length, simRows);
    }

    container.innerHTML = html;
    container.querySelectorAll('[data-set-top]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const modName = btn.getAttribute('data-set-top');
        if (!modName || !this.project) return;
        this.project.topModule = modName;
        this.resetDesignRuns();
        this._refreshStaticAnalysis();
        this._renderAllProjectViews();
        this.tclConsole?.print(`INFO: [Project] Set Top Synthesis Module = "${modName}".`, 'info');
      });
    });

    container.querySelectorAll('[data-open-file]').forEach((el) => {
      el.addEventListener('click', () => {
        const fpath = el.getAttribute('data-open-file');
        const modName = el.getAttribute('data-select-mod');
        if (fpath) this.openFileInEditor(fpath);
        if (modName) {
          const mod = this.analysis?.modules?.find((m) => m.name === modName);
          if (mod) {
            this._showProperties({
              kind: 'module',
              name: mod.name,
              type: mod.name === this.project.topModule ? 'Top Verilog Module' : 'Submodule',
              properties: {
                File: mod.file || '—',
                Ports: `${mod.ports?.length || 0} (${(mod.ports || []).map((p) => `${p.name}${p.width > 1 ? `[${p.msb}:${p.lsb}]` : ''}`).join(', ')})`,
                Instances: `${mod.instances?.length || 0}`,
                Target: BASYS3_PART.part,
              },
            });
          }
        }
      });
    });
  }

  _renderProjectSummary() {
    if (!this.project) return;
    const setText = (id, text) => {
      const el = $(id);
      if (el) el.textContent = text;
    };

    setText('summary-project-name', this.project.name);
    setText('summary-part', BASYS3_PART.part);
    setText('summary-top-module', this.project.topModule || '(auto)');

    const s = this.synthesisResult;
    const u = s?.utilization || {};
    const t = s?.timing || {};
    const drcList = s?.drc || runVivadoDrc(this._getTopPorts(), parseXdc(this._getProjectXdcText(), this._getTopPorts()), u);
    const drcErr = drcList.filter((d) => d.severity === 'ERROR').length;
    const drcCrit = drcList.filter((d) => d.severity === 'CRITICAL WARNING').length;
    const drcWarn = drcList.filter((d) => d.severity === 'WARNING').length;

    const synthStatusEl = $('summary-synth-status');
    if (synthStatusEl) {
      if (!s) {
        synthStatusEl.innerHTML = '<span style="color:var(--viv-text-muted);">Not started</span>';
      } else if (s.ok) {
        synthStatusEl.innerHTML = `<span class="status-ok">✓ Complete (${s.durationMs || 0} ms)</span>`;
      } else {
        synthStatusEl.innerHTML = '<span class="status-err">✖ Failed</span>';
      }
    }

    const msgErr = (s?.messages || []).filter((m) => m.severity === 'ERROR').length;
    const msgWarn = (s?.messages || []).filter((m) => m.severity === 'WARNING').length;
    setText('summary-synth-msgs', s ? `${msgErr} errors, ${msgWarn} warnings` : 'No errors or warnings');

    const implStatusEl = $('summary-impl-status');
    if (implStatusEl) {
      if (this.bitstreamReady) {
        implStatusEl.innerHTML = '<span class="status-ok">✓ write_bitstream Complete (Virtual Basys 3 Ready)</span>';
      } else if (this.implComplete) {
        implStatusEl.innerHTML = '<span class="status-ok">✓ Implementation Complete</span>';
      } else {
        implStatusEl.innerHTML = '<span style="color:var(--viv-text-muted);">Not started</span>';
      }
    }
    setText('summary-impl-msgs', this.implComplete ? `${drcErr} DRC errors, ${drcCrit} critical warnings` : 'Not run yet');
    setText('summary-impl-xdc', this._getProjectXdcFile()?.path || 'constraints/basys3.xdc');

    // Timing KPIs
    const wnsEl = $('summary-wns');
    if (wnsEl) {
      wnsEl.textContent = s?.ok && t.wns !== undefined ? `${fmtNum(t.wns, 3)} ns` : '—';
      wnsEl.style.color = t.wns < 0 ? 'var(--viv-red-err)' : 'var(--viv-green-ok)';
    }
    setText('summary-tns', s?.ok && t.tns !== undefined ? `${fmtNum(t.tns, 3)} ns` : '—');
    setText('summary-whs', s?.ok && t.whs !== undefined ? `${fmtNum(t.whs, 3)} ns` : '—');
    setText('summary-fmax', s?.ok && t.fmaxMhz !== undefined ? `${fmtNum(t.fmaxMhz, 1)} MHz` : '—');
    setText('summary-logic-depth', s?.ok && t.logicLevels !== undefined ? `${t.logicLevels} levels` : '—');

    // DRC card
    const drcStatusEl = $('summary-drc-status');
    if (drcStatusEl) {
      drcStatusEl.innerHTML = drcErr === 0
        ? '<span class="status-ok">✓ Clean (Bitgen Ready)</span>'
        : `<span class="status-err">✖ ${drcErr} Blocking Error(s)</span>`;
    }
    setText('summary-drc-errors', String(drcErr));
    setText('summary-drc-crit', String(drcCrit));
    setText('summary-drc-warnings', String(drcWarn));

    // Utilization Bars
    const updateBar = (key, used, max) => {
      const pct = max > 0 ? Math.min(100, (used / max) * 100) : 0;
      setText(`util-${key}-used`, `${used} / ${max}`);
      setText(`util-${key}-pct`, `${pct.toFixed(2)}%`);
      const bar = $(`util-${key}-bar`);
      if (bar) {
        bar.style.width = `${Math.max(used > 0 ? 1.5 : 0, pct)}%`;
        bar.classList.toggle('is-warn', pct >= 70 && pct < 90);
        bar.classList.toggle('is-high', pct >= 90);
      }
    };

    updateBar('lut', u.lut || 0, BASYS3_PART.maxLut);
    updateBar('ff', u.ff || 0, BASYS3_PART.maxFf);
    updateBar('bram', u.bram || 0, BASYS3_PART.maxBram);
    updateBar('dsp', u.dsp || 0, BASYS3_PART.maxDsp);
    updateBar('io', u.iob || 0, BASYS3_PART.maxIo);
  }

  _renderDesignRunsTable() {
    const tbody = $('design-runs-tbody');
    if (!tbody) return;
    const s = this.synthesisResult;
    const u = s?.utilization || {};
    const t = s?.timing || {};
    const p = s?.power || {};

    const synthStatus = !s
      ? 'Not started'
      : s.ok
        ? 'synth_design Complete!'
        : 'synth_design Failed';
    const synthIcon = s?.ok ? '<span class="run-check">✓</span>' : s && !s.ok ? '<span style="color:var(--viv-red-err);font-weight:700;margin-right:4px;">✖</span>' : '';

    const implStatus = this.bitstreamReady
      ? 'write_bitstream Complete!'
      : this.implComplete
        ? 'route_design Complete!'
        : 'Not started';
    const implIcon = this.implComplete ? '<span class="run-check">✓</span>' : '';

    tbody.innerHTML = `
      <tr>
        <td>▾ ${synthIcon}<strong>synth_1</strong></td>
        <td>constrs_1</td>
        <td>${escapeHtml(synthStatus)}</td>
        <td class="num">${s?.ok ? fmtNum(t.wns, 3) : '—'}</td>
        <td class="num">${s?.ok ? fmtNum(t.tns, 3) : '—'}</td>
        <td class="num">${s?.ok ? fmtNum(t.whs, 3) : '—'}</td>
        <td class="num">${s?.ok ? fmtNum(t.ths, 3) : '—'}</td>
        <td class="num">${s?.ok ? `${fmtNum(p.totalW, 3)} W` : '—'}</td>
        <td class="num">${s?.ok ? (t.logicLevels ?? '—') : '—'}</td>
        <td class="num">${s?.ok ? (u.lut ?? 0) : 0}</td>
        <td class="num">${s?.ok ? (u.ff ?? 0) : 0}</td>
        <td class="num">${s?.ok ? (u.bram ?? 0) : 0}</td>
        <td class="num">${s?.ok ? (u.dsp ?? 0) : 0}</td>
      </tr>
      <tr>
        <td class="run-child-indent">▸ ${implIcon}impl_1</td>
        <td>constrs_1</td>
        <td>${escapeHtml(implStatus)}</td>
        <td class="num">${this.implComplete ? fmtNum(t.wns, 3) : '—'}</td>
        <td class="num">${this.implComplete ? fmtNum(t.tns, 3) : '—'}</td>
        <td class="num">${this.implComplete ? fmtNum(t.whs, 3) : '—'}</td>
        <td class="num">${this.implComplete ? fmtNum(t.ths, 3) : '—'}</td>
        <td class="num">${this.implComplete ? `${fmtNum(p.totalW, 3)} W` : '—'}</td>
        <td class="num">${this.implComplete ? (t.logicLevels ?? '—') : '—'}</td>
        <td class="num">${this.implComplete ? (u.lut ?? 0) : '—'}</td>
        <td class="num">${this.implComplete ? (u.ff ?? 0) : '—'}</td>
        <td class="num">${this.implComplete ? (u.bram ?? 0) : '—'}</td>
        <td class="num">${this.implComplete ? (u.dsp ?? 0) : '—'}</td>
      </tr>
    `;
  }

  _setMessages(newMsgs) {
    this.messages = Array.isArray(newMsgs) ? newMsgs : [];
    this._renderMessagesList();
  }

  _renderMessagesList() {
    const list = $('messages-list');
    if (!list) return;
    const query = ($('messages-search-input')?.value || '').trim().toLowerCase();

    const counts = { ERROR: 0, 'CRITICAL WARNING': 0, WARNING: 0, INFO: 0 };
    for (const m of this.messages) {
      const sev = (m.severity || 'INFO').toUpperCase();
      if (counts[sev] !== undefined) counts[sev]++;
      else counts.INFO++;
    }

    if ($('msg-count-error')) $('msg-count-error').textContent = String(counts.ERROR);
    if ($('msg-count-crit')) $('msg-count-crit').textContent = String(counts['CRITICAL WARNING']);
    if ($('msg-count-warn')) $('msg-count-warn').textContent = String(counts.WARNING);
    if ($('msg-count-info')) $('msg-count-info').textContent = String(counts.INFO);

    const filtered = this.messages.filter((m) => {
      const sev = (m.severity || 'INFO').toUpperCase();
      if (!this.severityFilter[sev] && this.severityFilter[sev] !== undefined) return false;
      if (query && !(`${m.code || ''} ${m.message || ''} ${m.file || ''}`).toLowerCase().includes(query)) return false;
      return true;
    });

    if (filtered.length === 0) {
      list.innerHTML = '<div style="padding:10px;color:var(--viv-text-muted);">No matching messages. Run Linter, Simulation, or Synthesis to populate diagnostics.</div>';
      return;
    }

    const sevIcon = {
      ERROR: '<span style="color:var(--viv-red-err);font-weight:700;">✖ ERROR</span>',
      'CRITICAL WARNING': '<span style="color:var(--viv-orange-crit);font-weight:700;">⚠ CRIT</span>',
      WARNING: '<span style="color:var(--viv-amber-warn);font-weight:700;">▲ WARN</span>',
      INFO: '<span style="color:var(--viv-info-blue);font-weight:600;">ℹ INFO</span>',
    };

    list.innerHTML = filtered.map((m, i) => {
      const sev = (m.severity || 'INFO').toUpperCase();
      const loc = m.file ? `${m.file}${m.line ? ':' + m.line : ''}` : '';
      return `
        <div class="msg-item" data-msg-idx="${i}" style="cursor:${loc ? 'pointer' : 'default'};">
          <span style="min-width:68px;">${sevIcon[sev] || sevIcon.INFO}</span>
          <span class="msg-code">[${escapeHtml(m.code || m.id || 'Vivado')}]</span>
          <span style="flex:1;">${escapeHtml(m.message || '')}</span>
          ${loc ? `<span style="font-family:var(--viv-font-mono);font-size:11px;color:var(--viv-link);">${escapeHtml(loc)}</span>` : ''}
        </div>
      `;
    }).join('');

    list.querySelectorAll('.msg-item').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.getAttribute('data-msg-idx'));
        const m = filtered[idx];
        if (!m?.file) return;
        const match = this.project?.files.find(
          (f) => f.path === m.file || f.path.endsWith('/' + m.file) || f.path.split('/').pop() === m.file
        );
        if (match) this.openFileInEditor(match.path, m.line || 1);
      });
    });
  }

  _appendCompilerLog(text, replace = false) {
    const pre = $('compiler-log-output');
    if (!pre) return;
    if (replace) pre.textContent = text || '';
    else pre.textContent += (pre.textContent ? '\n' : '') + (text || '');
    pre.scrollTop = pre.scrollHeight;
  }

  _showProperties(obj) {
    const title = $('properties-object-title');
    const body = $('properties-content');
    if (!body) return;
    if (!obj) {
      if (title) title.textContent = 'Properties';
      body.innerHTML = '<div style="padding:16px;color:var(--viv-text-muted);text-align:center;">Select an object to see properties</div>';
      return;
    }
    if (title) title.textContent = obj.name || 'Properties';

    const rows = [];
    if (obj.type) rows.push(['Type', obj.type]);
    if (obj.kind) rows.push(['Class', obj.kind]);
    if (obj.properties && typeof obj.properties === 'object') {
      for (const [k, v] of Object.entries(obj.properties)) rows.push([k, v]);
    }
    if (obj.parameters && typeof obj.parameters === 'object') {
      for (const [k, v] of Object.entries(obj.parameters)) rows.push([`param.${k}`, v]);
    }
    if (obj.connections && typeof obj.connections === 'object') {
      for (const [k, v] of Object.entries(obj.connections)) {
        rows.push([`pin.${k}`, Array.isArray(v) ? v.join(', ') : v]);
      }
    }

    body.innerHTML = `
      <table class="vivado-grid-table" style="width:100%;">
        <thead><tr><th>Property</th><th>Value</th></tr></thead>
        <tbody>
          ${rows.map(([k, v]) => `<tr><td style="font-weight:600;color:var(--viv-text-secondary);">${escapeHtml(k)}</td><td class="mono" style="white-space:normal;word-break:break-word;">${escapeHtml(typeof v === 'object' ? JSON.stringify(v) : String(v))}</td></tr>`).join('')}
        </tbody>
      </table>
    `;
  }

  _renderBlockDesignCanvas() {
    const mount = $('block-design-mount');
    if (!mount || !this.project) return;
    const topPorts = this._getTopPorts();
    const mods = this.analysis?.modules || [];
    const subMods = mods.filter((m) => m.name !== this.project.topModule);
    const hasVga = topPorts.some((p) => /vga|hsync|vsync/i.test(p.name));
    const hasUart = topPorts.some((p) => /rstx|rsrx|uart/i.test(p.name));
    const hasSeg = topPorts.some((p) => /seg|an/i.test(p.name));

    mount.innerHTML = `
      <div class="bd-canvas-wrap">
        <div class="bd-toolbar">
          <span style="font-weight:600;">Vivado IP Integrator — Block Design (${escapeHtml(this.project.name)}_bd.bd)</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="vivado-btn" id="bd-btn-add-ip">+ Add IP Core</button>
            <button type="button" class="vivado-btn" id="bd-btn-open-schematic">Open RTL Schematic</button>
            <button type="button" class="vivado-btn vivado-btn-primary" id="bd-btn-validate">Validate Design</button>
          </div>
        </div>
        <div class="bd-diagram-stage">
          <svg viewBox="0 0 920 420" width="900" height="410" style="max-width:100%;height:auto;font-family:var(--viv-font-ui);">
            <defs>
              <marker id="bd-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#1d6fd8"/>
              </marker>
            </defs>
            <!-- Left Basys 3 Input Interfaces -->
            <g transform="translate(24,42)">
              <rect width="190" height="330" rx="4" fill="var(--viv-bg-panel)" stroke="#1d6fd8" stroke-width="1.6"/>
              <rect width="190" height="28" rx="3" fill="#1d6fd8"/>
              <text x="10" y="18" fill="#fff" font-size="12" font-weight="700">Basys 3 Board Inputs</text>
              <text x="14" y="62" fill="var(--viv-text-primary)" font-size="12">• 100 MHz Clock (W5)</text>
              <text x="14" y="102" fill="var(--viv-text-primary)" font-size="12">• 16× Slide Switches (sw[15:0])</text>
              <text x="14" y="142" fill="var(--viv-text-primary)" font-size="12">• 5× Pushbuttons (btnC/U/D/L/R)</text>
              <text x="14" y="182" fill="${hasUart ? 'var(--viv-text-primary)' : 'var(--viv-text-muted)'}" font-size="12">• USB-UART RX (B18)</text>
              <text x="14" y="222" fill="var(--viv-text-muted)" font-size="12">• PMOD JA/JB/JC/JXADC</text>
            </g>
            <!-- Center Top Module -->
            <g transform="translate(290,32)">
              <rect width="340" height="350" rx="5" fill="var(--viv-bg-panel)" stroke="#25a23a" stroke-width="2"/>
              <rect width="340" height="32" rx="4" fill="#25a23a"/>
              <text x="12" y="21" fill="#fff" font-size="13" font-weight="700">${escapeHtml(this.project.topModule || 'top')} (xc7a35tcpg236-1)</text>
              <text x="14" y="56" fill="var(--viv-text-secondary)" font-size="11.5">RTL Top Module • ${topPorts.length} Logical Ports</text>
              ${subMods.length
                ? subMods.slice(0, 4).map((m, idx) => `
                  <g transform="translate(18, ${76 + idx * 62})">
                    <rect width="304" height="48" rx="3" fill="var(--viv-bg-panel-alt)" stroke="var(--viv-border-strong)"/>
                    <text x="12" y="20" fill="var(--viv-link)" font-size="12" font-weight="700">${escapeHtml(m.name)}</text>
                    <text x="12" y="38" fill="var(--viv-text-muted)" font-size="11">${escapeHtml((m.file || '').split('/').pop())} • ${m.ports?.length || 0} ports</text>
                  </g>`).join('')
                : `<g transform="translate(18, 95)">
                    <rect width="304" height="72" rx="3" fill="var(--viv-bg-panel-alt)" stroke="var(--viv-border-strong)"/>
                    <text x="14" y="30" fill="var(--viv-text-primary)" font-size="12" font-weight="600">Single-Module Synthesizable Core</text>
                    <text x="14" y="52" fill="var(--viv-text-muted)" font-size="11">Click "+ Add IP Core" to instantiate clk_wiz / BRAM / UART</text>
                  </g>`
              }
            </g>
            <!-- Right Basys 3 Output Peripherals -->
            <g transform="translate(706,42)">
              <rect width="190" height="330" rx="4" fill="var(--viv-bg-panel)" stroke="#0f766e" stroke-width="1.6"/>
              <rect width="190" height="28" rx="3" fill="#0f766e"/>
              <text x="10" y="18" fill="#fff" font-size="12" font-weight="700">Basys 3 Peripherals</text>
              <text x="14" y="62" fill="var(--viv-text-primary)" font-size="12">• 16× SMD LEDs (led[15:0])</text>
              <text x="14" y="102" fill="${hasSeg ? 'var(--viv-text-primary)' : 'var(--viv-text-muted)'}" font-size="12">• 4-Digit 7-Seg (Active-Low)</text>
              <text x="14" y="142" fill="${hasVga ? 'var(--viv-text-primary)' : 'var(--viv-text-muted)'}" font-size="12">• VGA 640×480 @ 60Hz</text>
              <text x="14" y="182" fill="${hasUart ? 'var(--viv-text-primary)' : 'var(--viv-text-muted)'}" font-size="12">• USB-UART TX (A18)</text>
            </g>
            <!-- Interconnect Arrows -->
            <line x1="214" y1="100" x2="288" y2="100" stroke="#1d6fd8" stroke-width="2" marker-end="url(#bd-arrow)"/>
            <line x1="214" y1="160" x2="288" y2="160" stroke="#1d6fd8" stroke-width="2" marker-end="url(#bd-arrow)"/>
            <line x1="214" y1="220" x2="288" y2="220" stroke="#1d6fd8" stroke-width="2" marker-end="url(#bd-arrow)"/>
            <line x1="630" y1="100" x2="704" y2="100" stroke="#0f766e" stroke-width="2" marker-end="url(#bd-arrow)"/>
            <line x1="630" y1="160" x2="704" y2="160" stroke="#0f766e" stroke-width="2" marker-end="url(#bd-arrow)"/>
            <line x1="630" y1="220" x2="704" y2="220" stroke="#0f766e" stroke-width="2" marker-end="url(#bd-arrow)"/>
          </svg>
        </div>
      </div>
    `;

    $('bd-btn-add-ip')?.addEventListener('click', () => this._openIpCatalog());
    $('bd-btn-open-schematic')?.addEventListener('click', () => this.openSchematicFlow('rtl'));
    $('bd-btn-validate')?.addEventListener('click', () => this.runLinterFlow());
  }

  /* --------------------------------------------------------------------------
   * Core Vivado Flows (Linter, Simulation, Synthesis, Implementation, Bitstream, HW)
   * ------------------------------------------------------------------------ */
  _updateTopStatusBadge(text, state = 'neutral') {
    const el = $('top-status-badge');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('is-ok', 'is-running', 'is-err');
    if (state === 'ok') el.classList.add('is-ok');
    else if (state === 'running') el.classList.add('is-running');
    else if (state === 'err') el.classList.add('is-err');
  }

  _setStatusHint(text) {
    const el = $('statusbar-hint');
    if (el) el.textContent = text;
  }

  _setContextBanner(text) {
    const el = $('workspace-context-banner-title');
    if (el) el.textContent = text;
  }

  resetDesignRuns() {
    this.synthesisResult = null;
    this.implComplete = false;
    this.bitstreamReady = false;
    this.virtualBoard?.setBitfileLoaded?.(false, '');
    this._updateTopStatusBadge('Ready', 'neutral');
    this._renderAllProjectViews();
    this.tclConsole?.print('INFO: [Runs] Reset synth_1 and impl_1 successfully.', 'info');
  }

  async runLinterFlow() {
    if (this.isBusy || !this.project) return null;
    this.isBusy = true;
    this._updateTopStatusBadge('Running RTL Linter...', 'running');
    this._setStatusHint('Running Yosys RTL Linter on Design Sources...');
    this.tclConsole?.print(`INFO: [RTL Linter] Checking ${this.project.topModule}...`, 'info');

    try {
      const designFiles = this.project.files.filter((f) => getFileCategory(f) === 'verilog');
      const res = await runLinter(designFiles, { topModule: this.project.topModule });
      this._appendCompilerLog(res.log || '', true);
      this._setMessages(res.messages || []);
      if (res.ok) {
        this._updateTopStatusBadge('RTL Linter Clean', 'ok');
        this.tclConsole?.print(`INFO: [RTL Linter] Passed with 0 errors (${res.messages?.length || 0} messages).`, 'info');
      } else {
        this._updateTopStatusBadge('RTL Linter Failed ✖', 'err');
        this.activateDockPanel('dock-messages');
        this.tclConsole?.print('ERROR: [RTL Linter] Errors found — inspect Messages tab.', 'error');
      }
      return res;
    } catch (err) {
      this._updateTopStatusBadge('Linter Error', 'err');
      this.tclConsole?.print(`ERROR: [RTL Linter] ${err?.message || err}`, 'error');
      return null;
    } finally {
      this.isBusy = false;
    }
  }

  async runSimulationFlow() {
    if (this.isBusy || !this.project) return null;
    this.isBusy = true;
    this._updateTopStatusBadge('Running Simulation...', 'running');
    this._setStatusHint('Compiling & running IEEE-1364 Behavioral Simulation...');
    this.tclConsole?.print(`launch_simulation -simset sim_1 -top ${this.project.simTop || '(auto)'}`, 'info');

    try {
      const simFiles = this.project.files.filter((f) => getFileCategory(f) !== 'xdc');
      const res = await runBehavioralSimulation({
        files: simFiles,
        simTop: this.project.simTop,
        maxTimeNs: 200000,
        preferBackend: this.backendInfo?.available === true,
      });

      this.simResult = res;
      const logLines = [
        `=== Behavioral Simulation (${res.engine}) — ${res.durationMs || 0} ms ===`,
        ...(res.consoleOutput || []),
      ].join('\n');
      this._appendCompilerLog(logLines, true);

      for (const line of (res.consoleOutput || []).slice(0, 60)) {
        this.tclConsole?.print(line, 'info');
      }
      if (res.messages?.length) {
        this._setMessages([...this.messages.filter((m) => !String(m.code || '').startsWith('SIM')), ...res.messages]);
      }

      if (res.ok && (res.waveform || res.vcdText)) {
        const parsed = res.waveform || parseVcd(res.vcdText);
        this.waveformViewer?.loadWaveform(parsed, res.vcdText || '');
        this.activateWorkspacePanel('panel-waveform');
        this._setContextBanner(`SIMULATION (Behavioral) - ${this.project.simTop || this.project.name}`);
        this._updateTopStatusBadge('Simulation Complete', 'ok');
        this._setStatusHint(`Simulation complete (${parsed?.signals?.length || 0} signals captured via ${res.engine}).`);
      } else {
        this._updateTopStatusBadge('Simulation Failed ✖', 'err');
        this.activateDockPanel('dock-messages');
        this.tclConsole?.print('ERROR: [Simulation] Simulation failed. Check Messages / Log.', 'error');
      }
      return res;
    } catch (err) {
      this._updateTopStatusBadge('Simulation Error', 'err');
      this.tclConsole?.print(`ERROR: [Simulation] ${err?.message || err}`, 'error');
      return null;
    } finally {
      this.isBusy = false;
    }
  }

  async runSynthesisFlow({ switchToSchematic = false, schematicMode = 'xc7' } = {}) {
    if (this.isBusy || !this.project) return null;
    this.isBusy = true;
    this._updateTopStatusBadge('Synthesizing (XC7)...', 'running');
    this._setStatusHint('Running Artix-7 (xc7a35tcpg236-1) Synthesis + Static Timing Analysis...');
    this.tclConsole?.print(`launch_runs synth_1 -part ${BASYS3_PART.part} -top ${this.project.topModule}`, 'info');

    try {
      const designFiles = this.project.files.filter((f) => getFileCategory(f) === 'verilog');
      const xdcText = this._getProjectXdcText();
      const res = await runFullSynthesis(designFiles, xdcText, {
        topModule: this.project.topModule,
        preferBackend: this.backendInfo?.available === true,
        onProgress: (ev) => {
          if (!ev?.message) return;
          if (ev.stage === 'fetch' && typeof ev.percent === 'number') {
            this._updateTopStatusBadge(`Loading WASM ${ev.percent}%`, 'running');
          }
          this._setStatusHint(ev.message);
        },
      });

      this.synthesisResult = res;
      this.implComplete = false;
      this.bitstreamReady = false;
      this._appendCompilerLog(res.log || '', true);

      const allMsgs = [...(res.messages || []), ...(res.drc || [])];
      this._setMessages(allMsgs);
      this._renderAllProjectViews();
      this._refreshPinPlannerAndDrc();

      if (res.ok) {
        this._updateTopStatusBadge('Synthesis Complete', 'ok');
        const u = res.utilization || {};
        const t = res.timing || {};
        this.tclConsole?.print(
          `INFO: [Synth] synth_1 Complete (${res.engine}, ${res.durationMs || 0} ms) — LUT: ${u.lut || 0}, FF: ${u.ff || 0}, CARRY4: ${u.carry4 || 0}, WNS: ${fmtNum(t.wns, 3)} ns, Fmax: ${fmtNum(t.fmaxMhz, 1)} MHz.`,
          'info'
        );

        if (this.schematicViewer) {
          this.schematicViewer.setNetlists({
            rtlJson: res.rtlJson,
            xc7Json: res.xc7Json,
            topModule: res.topModule || this.project.topModule,
            defaultMode: schematicMode,
          });
        }

        const rptMount = $('reports-mount');
        if (rptMount) renderReportsPanel(rptMount, res);

        if (switchToSchematic) {
          this.activateWorkspacePanel('panel-schematic');
          await this.schematicViewer?.renderNetlist(
            schematicMode === 'rtl' ? res.rtlJson : res.xc7Json,
            {
              mode: schematicMode,
              topModule: res.topModule || this.project.topModule,
              rtlJson: res.rtlJson,
              xc7Json: res.xc7Json,
            }
          );
        }
        this._setStatusHint(`Synthesis Complete — LUTs: ${u.lut || 0}, FFs: ${u.ff || 0}, Est. Fmax: ${fmtNum(t.fmaxMhz, 1)} MHz.`);
      } else {
        this._updateTopStatusBadge('Synthesis Failed ✖', 'err');
        this.activateDockPanel('dock-messages');
        this.tclConsole?.print('ERROR: [Synth] Synthesis failed. Check Messages / Compiler Log.', 'error');
      }
      return res;
    } catch (err) {
      this._updateTopStatusBadge('Synthesis Error', 'err');
      this.tclConsole?.print(`ERROR: [Synth] ${err?.message || err}`, 'error');
      return null;
    } finally {
      this.isBusy = false;
    }
  }

  async openSchematicFlow(mode = 'rtl') {
    if (!this.synthesisResult?.ok) {
      const res = await this.runSynthesisFlow({ switchToSchematic: true, schematicMode: mode });
      if (!res?.ok) return;
      return;
    }
    this.activateWorkspacePanel('panel-schematic');
    const json = mode === 'rtl' ? this.synthesisResult.rtlJson : this.synthesisResult.xc7Json;
    await this.schematicViewer?.renderNetlist(json, {
      mode,
      topModule: this.synthesisResult.topModule || this.project.topModule,
      rtlJson: this.synthesisResult.rtlJson,
      xc7Json: this.synthesisResult.xc7Json,
    });
    this._setContextBanner(
      mode === 'rtl'
        ? `ELABORATED RTL DESIGN - ${this.project.name}`
        : `SYNTHESIZED DESIGN (Artix-7 XC7) - ${this.project.name}`
    );
  }

  async runImplementationFlow() {
    if (!this.synthesisResult?.ok) {
      const synth = await this.runSynthesisFlow({ switchToSchematic: false });
      if (!synth?.ok) return false;
    }
    const { drc } = this._refreshPinPlannerAndDrc();
    const blockingErrors = drc.filter((d) => d.severity === 'ERROR');
    this._setMessages([...(this.synthesisResult.messages || []), ...drc]);

    if (blockingErrors.length > 0) {
      this._updateTopStatusBadge(`DRC Failed (${blockingErrors.length} Errors)`, 'err');
      this.activateDockPanel('dock-messages');
      this.tclConsole?.print(
        `ERROR: [DRC] Implementation blocked by ${blockingErrors.length} pin/IOSTANDARD error(s). Auto-assigning Basys 3 pins...`,
        'error'
      );
      // Offer immediate 1-click Auto-Assign Basys 3 Pins modal so users never get stuck on UCIO-1/NSTD-1
      const autoFixed = await new Promise((resolve) => {
        this._openModal(
          `Vivado DRC Blocked (${blockingErrors.length} Unconstrained Port Errors)`,
          `<p>Top module <strong>${escapeHtml(this.project.topModule)}</strong> có <strong>${blockingErrors.length}</strong> lỗi gán chân (<code>DRC UCIO-1 / NSTD-1</code>) trong <code>constraints/basys3.xdc</code>.</p>
           <p>Bấm nút bên dưới để tự động gán chuẩn toàn bộ chân <strong>Digilent Basys 3 (xc7a35tcpg236-1)</strong> và tiếp tục chạy ngay:</p>`,
          [
            { label: 'Để tôi tự sửa XDC', onClick: () => resolve(false) },
            {
              label: '✨ Auto-Assign Basys 3 Pins & Tiếp tục',
              primary: true,
              onClick: () => {
                const assigned = autoAssignBasys3Pins(this._getTopPorts());
                const xdc = generateXdc(assigned, [{ name: 'sys_clk_pin', port: 'clk', periodNs: 10.0 }]);
                this._setProjectXdcText(xdc);
                this._refreshPinPlannerAndDrc();
                this.tclConsole?.print('INFO: [DRC] Auto-assigned Basys 3 pins to constraints/basys3.xdc.', 'info');
                resolve(true);
              },
            },
          ]
        );
      });
      if (!autoFixed) return false;
      const recheck = this._refreshPinPlannerAndDrc();
      if (recheck.drc.filter((d) => d.severity === 'ERROR').length > 0) return false;
    }

    this.implComplete = true;
    this._updateTopStatusBadge('Implementation Complete', 'ok');
    this._renderAllProjectViews();
    this.tclConsole?.print(
      `INFO: [Impl] impl_1 Complete — 0 DRC errors, cpg236 I/O constraints verified for ${BASYS3_PART.part}.`,
      'info'
    );
    return true;
  }

  async runGenerateBitstreamFlow() {
    const implOk = await this.runImplementationFlow();
    if (!implOk) return false;

    if (!this.synthesisResult?.simJson) {
      this.tclConsole?.print('ERROR: [Bitgen] Simulation netlist missing from synthesis result.', 'error');
      return false;
    }

    const topPorts = this._getTopPorts();
    const parsedXdc = parseXdc(this._getProjectXdcText(), topPorts);
    const pinMap = {};
    for (const [portBit, cfg] of Object.entries(parsedXdc.ports || {})) {
      if (cfg.pin) pinMap[portBit] = cfg.pin;
    }

    const sim = new Basys3JitSimulator();
    sim.compile(
      this.synthesisResult.simJson,
      this.synthesisResult.topModule || this.project.topModule,
      pinMap
    );
    this.jitSim = sim;
    this.bitstreamReady = true;

    this.virtualBoard?.attachSimulator(sim, this.synthesisResult);
    this.virtualBoard?.setBitfileLoaded(true, this.project.topModule);
    this.virtualBoard?.setTurboMode?.(Boolean(this.project.recommendedTurbo));

    this._updateTopStatusBadge('Bitstream Ready', 'ok');
    this._renderAllProjectViews();
    const nGates = sim.info?.numCombCells ?? sim.info?.cells ?? 0;
    const nFfs = sim.info?.numFfCells ?? sim.info?.ffs ?? 0;
    this.tclConsole?.print(
      `INFO: [Bitgen] Virtual Bitstream "${this.project.topModule}.bit" generated & compiled to JIT (${nGates} gates, ${nFfs} FFs). Ready to run on Virtual Basys 3!`,
      'info'
    );
    return true;
  }

  async openHardwareManagerFlow({ autoProgram = true } = {}) {
    this.activateWorkspacePanel('panel-hardware');
    this._setContextBanner(`HARDWARE MANAGER - Virtual Digilent Basys 3 (${BASYS3_PART.device})`);

    if (autoProgram && !this.bitstreamReady) {
      const ok = await this.runGenerateBitstreamFlow();
      if (!ok) return;
    }
    if (this.bitstreamReady && this.virtualBoard) {
      this.virtualBoard.start();
      this._setStatusHint(`Virtual Basys 3 running "${this.project.topModule}.bit" — flip switches, press buttons, or observe 7-Seg / VGA / UART!`);
    }
  }

  async exportToRealVivadoFlow() {
    if (!this.project) return;
    const xdcText = this._getProjectXdcText();

    if (this.backendInfo?.available) {
      try {
        const resp = await fetch('/api/export-vivado', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectName: this.project.name,
            topModule: this.project.topModule,
            files: this.project.files,
            xdcText,
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          const tcl = data?.files?.['build_basys3_bitstream.tcl'] || data?.tcl || JSON.stringify(data, null, 2);
          downloadTextFile(`${this.project.name}_vivado2025_2_bundle.tcl`, tcl);
          this.tclConsole?.print(`INFO: [Export] Downloaded Vivado 2025.2 build script for "${this.project.name}".`, 'info');
          return;
        }
      } catch {
        /* fallback to client-side generator */
      }
    }

    // Pure browser offline export: single self-contained Vivado 2025.2 Tcl script
    const vFiles = this.project.files.filter((f) => getFileCategory(f) === 'verilog');
    const lines = [
      `# ==============================================================================`,
      `# AMD Vivado 2025.2 Self-Contained Build Script (Generated by WEBverilog.FPGA)`,
      `# Target Board: Digilent Basys 3 (${BASYS3_PART.part})`,
      `# Usage: vivado -mode batch -source ${this.project.name}_vivado2025_2.tcl`,
      `# ==============================================================================`,
      `file mkdir src constraints out`,
    ];
    for (const f of vFiles) {
      const safePath = f.path.replace(/^\/+/, '');
      const dir = safePath.includes('/') ? safePath.slice(0, safePath.lastIndexOf('/')) : '.';
      if (dir !== '.') lines.push(`file mkdir "${dir}"`);
      lines.push(`set fp [open "${safePath}" w]`, `puts $fp {${f.content}}`, `close $fp`);
    }
    lines.push(
      `set fp [open "constraints/basys3.xdc" w]`,
      `puts $fp {${xdcText}}`,
      `close $fp`,
      `create_project -force ${this.project.name} ./vivado_proj -part ${BASYS3_PART.part}`,
      ...vFiles.map((f) => `add_files -norecurse "${f.path}"`),
      `add_files -fileset constrs_1 -norecurse "constraints/basys3.xdc"`,
      `set_property top ${this.project.topModule} [current_fileset]`,
      `launch_runs impl_1 -to_step write_bitstream -jobs 4`,
      `wait_on_run impl_1`,
      `puts "BITSTREAM READY: ./vivado_proj/${this.project.name}.runs/impl_1/${this.project.topModule}.bit"`
    );
    downloadTextFile(`${this.project.name}_vivado2025_2.tcl`, lines.join('\n'));
    this.tclConsole?.print(`INFO: [Export] Downloaded offline Vivado 2025.2 self-contained Tcl script for "${this.project.name}".`, 'info');
  }

  /* --------------------------------------------------------------------------
   * Modals (Settings, Add Sources, Templates, IP Catalog, Pinout Ref, About)
   * ------------------------------------------------------------------------ */
  _openModal(title, bodyHtml, footerButtons = []) {
    const root = $('vivado-modal-root');
    if (!root) return;
    root.innerHTML = `
      <div class="vivado-modal" role="dialog" aria-modal="true">
        <div class="vivado-modal-header">
          <span>${escapeHtml(title)}</span>
          <button type="button" class="vivado-btn" id="modal-close-x" style="height:22px;padding:0 7px;">×</button>
        </div>
        <div class="vivado-modal-body">${bodyHtml}</div>
        <div class="vivado-modal-footer" id="modal-footer-btns"></div>
      </div>
    `;
    const close = () => {
      root.innerHTML = '';
    };
    $('modal-close-x')?.addEventListener('click', close);
    root.onclick = (e) => {
      if (e.target === root) close();
    };
    const footer = $('modal-footer-btns');
    for (const btnCfg of footerButtons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vivado-btn' + (btnCfg.primary ? ' vivado-btn-primary' : '');
      b.textContent = btnCfg.label;
      b.addEventListener('click', () => {
        const keepOpen = btnCfg.onClick?.(close);
        if (!keepOpen) close();
      });
      footer?.appendChild(b);
    }
    return { close };
  }

  _openSettingsModal() {
    if (!this.project) return;
    this._openModal(
      'Project Settings — Vivado 2025.2 Web Studio',
      `
        <table class="summary-kv-table" style="width:100%;">
          <tr><td>Project Name:</td><td><input id="set-proj-name" type="text" value="${escapeHtml(this.project.name)}" style="width:100%;padding:4px 6px;"/></td></tr>
          <tr><td>Target Device:</td><td><strong>${BASYS3_PART.part}</strong> (Digilent Basys 3 — Artix-7, 100 MHz W5)</td></tr>
          <tr><td>Top Synthesis Module:</td><td><input id="set-top-mod" type="text" value="${escapeHtml(this.project.topModule)}" style="width:100%;padding:4px 6px;"/></td></tr>
          <tr><td>Top Simulation Module:</td><td><input id="set-sim-top" type="text" value="${escapeHtml(this.project.simTop)}" style="width:100%;padding:4px 6px;"/></td></tr>
        </table>
      `,
      [
        {
          label: 'Reset Current Demo to Defaults',
          onClick: () => {
            localStorage.removeItem(STORAGE_KEY_PREFIX + this.project.id);
            this.loadProjectById(this.project.id, { tryLocalStorage: false });
          },
        },
        { label: 'Cancel' },
        {
          label: 'Apply & Save',
          primary: true,
          onClick: () => {
            this.project.name = ($('set-proj-name')?.value || '').trim() || this.project.name;
            this.project.topModule = ($('set-top-mod')?.value || '').trim() || this.project.topModule;
            this.project.simTop = ($('set-sim-top')?.value || '').trim() || this.project.simTop;
            this._refreshStaticAnalysis();
            this._renderAllProjectViews();
            this.saveProjectToStorage();
          },
        },
      ]
    );
  }

  _openAddSourceModal() {
    this._openModal(
      'Add Sources — Create Design / Constraints / Simulation File',
      `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <label>File Category:
            <select id="new-file-type" style="width:100%;padding:5px;margin-top:4px;">
              <option value="verilog">Design Source (src/*.v)</option>
              <option value="sim">Simulation Testbench (sim/tb_*.v)</option>
              <option value="xdc">Constraints File (constraints/*.xdc)</option>
            </select>
          </label>
          <label>File Name:
            <input id="new-file-name" type="text" value="my_module.v" style="width:100%;padding:5px;margin-top:4px;"/>
          </label>
        </div>
      `,
      [
        { label: 'Cancel' },
        {
          label: 'Create File',
          primary: true,
          onClick: () => {
            const type = $('new-file-type')?.value || 'verilog';
            let rawName = ($('new-file-name')?.value || '').trim();
            if (!rawName) return;
            const prefix = type === 'xdc' ? 'constraints/' : type === 'sim' ? 'sim/' : 'src/';
            const path = rawName.includes('/') ? rawName : prefix + rawName;
            if (this.project.files.some((f) => f.path === path)) {
              this.openFileInEditor(path);
              return;
            }
            const modName = path.split('/').pop().replace(/\.(v|sv|xdc)$/i, '').replace(/[^a-zA-Z0-9_]/g, '_');
            const template = type === 'xdc'
              ? `# Constraints for Digilent Basys 3 (xc7a35tcpg236-1)\n`
              : type === 'sim'
                ? `\`timescale 1ns / 1ps\nmodule ${modName};\n  reg clk = 0;\n  always #5 clk = ~clk;\n  initial begin\n    #200 $display("Simulation finished at %0t", $time);\n    $finish;\n  end\nendmodule\n`
                : `module ${modName} (\n  input  wire clk,\n  input  wire [3:0] sw,\n  output reg  [3:0] led\n);\n  always @(posedge clk) begin\n    led <= sw;\n  end\nendmodule\n`;
            this.project.files.push({ path, type, content: template, dirty: true });
            this._refreshStaticAnalysis();
            this.openFileInEditor(path);
          },
        },
      ]
    );
  }

  _openTemplates() {
    const modalRoot = $('vivado-modal-root');
    if (!modalRoot) return;
    openTemplatesModal(modalRoot, (snippet) => {
      if (!snippet) return;
      const text = typeof snippet === 'string' ? snippet : snippet.code || snippet.content || '';
      if (!this.editorTextarea) return;
      this.activateWorkspacePanel('panel-editor');
      const start = this.editorTextarea.selectionStart || 0;
      const cur = this.editorTextarea.value;
      this.editorTextarea.value = cur.slice(0, start) + text + cur.slice(start);
      this.editorTextarea.dispatchEvent(new Event('input'));
    });
  }

  _openIpCatalog() {
    const modalRoot = $('vivado-modal-root');
    if (!modalRoot) return;
    openIpCatalogModal(modalRoot, (ipFile) => {
      if (!ipFile?.content) return;
      const path = ipFile.path || `src/${ipFile.name || 'ip_core'}.v`;
      const existing = this.project.files.find((f) => f.path === path);
      if (existing) existing.content = ipFile.content;
      else this.project.files.push({ path, type: 'verilog', content: ipFile.content, dirty: true });
      this._refreshStaticAnalysis();
      this._renderBlockDesignCanvas();
      this.openFileInEditor(path);
      this.tclConsole?.print(`INFO: [IP Catalog] Generated synthesizable IP core "${path}".`, 'info');
    });
  }

  _openBasys3PinoutModal() {
    const rows = BASYS3_PINS.slice(0, 80)
      .map((p) => `<tr><td class="mono"><strong>${p.pin}</strong></td><td>${escapeHtml(p.canonicalPort)}</td><td>${p.group}</td><td>${p.iostandard}</td><td>${p.activeLow ? 'Active-Low (0=ON)' : 'Active-High'}</td><td>${escapeHtml(p.desc)}</td></tr>`)
      .join('');
    this._openModal(
      'Digilent Basys 3 Master Pinout Reference (xc7a35tcpg236-1)',
      `<table class="vivado-grid-table" style="width:100%;"><thead><tr><th>Pin</th><th>Port</th><th>Group</th><th>IOSTD</th><th>Polarity</th><th>Description</th></tr></thead><tbody>${rows}</tbody></table>`,
      [{ label: 'Close', primary: true }]
    );
  }

  _openAboutModal() {
    this._openModal(
      'About Vivado 2025.2 Web Studio + Virtual Digilent Basys 3',
      `
        <p><strong>WEBverilog.FPGA v2025.2.0</strong></p>
        <p>Full-stack browser &amp; GitHub Codespaces FPGA IDE replicating AMD Vivado 2025.2 for the <strong>Digilent Basys 3 (Artix-7 xc7a35tcpg236-1)</strong>.</p>
        <ul>
          <li><strong>Artix-7 Synthesis &amp; STA</strong>: Yosys <code>synth_xilinx -family xc7</code> (Native C++ in Codespaces / 100% WebAssembly in browser)</li>
          <li><strong>Behavioral Simulation</strong>: Native Icarus Verilog + Built-in 4-State IEEE-1364 Event Simulator &amp; xsim-style Waveform Viewer</li>
          <li><strong>Virtual Hardware Manager</strong>: Cycle-accurate JIT engine with 16 SW, 16 PWM LEDs, 5 Buttons (with 2.5ms switch bounce), 4-Digit Active-Low 7-Segment Display, 640×480@60Hz VGA Monitor, 115200-Baud UART, and PMOD Inspector</li>
        </ul>
      `,
      [{ label: 'OK', primary: true }]
    );
  }

  /* --------------------------------------------------------------------------
   * UI Event Wiring (Menus, Flow Navigator, Tabs, Splitters, Shortcuts)
   * ------------------------------------------------------------------------ */
  activateWorkspacePanel(panelId) {
    this.activeWorkspacePanel = panelId;
    document.querySelectorAll('#workspace-tabbar .workspace-tab').forEach((btn) => {
      const target = btn.getAttribute('data-panel') || btn.getAttribute('data-tab');
      const isMatch = target === panelId;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });
    document.querySelectorAll('#workspace-panels > .workspace-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === panelId);
    });
    if (panelId === 'panel-io-planning') this._refreshPinPlannerAndDrc();
    if (panelId === 'panel-block-design') this._renderBlockDesignCanvas();
  }

  activateDockPanel(dockId) {
    this.activeDockPanel = dockId;
    document.querySelectorAll('#bottom-dock-tabs .dock-tab').forEach((btn) => {
      const target = btn.getAttribute('data-dock') || btn.getAttribute('data-panel') || btn.getAttribute('data-tab');
      const isMatch = target === dockId;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });
    document.querySelectorAll('.bottom-dock-panels > .dock-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === dockId);
    });
  }

  _executeMenuCommand(cmd) {
    switch (cmd) {
      case 'new-file': return this._openAddSourceModal();
      case 'save-project': return this.saveProjectToStorage();
      case 'export-vivado': return this.exportToRealVivadoFlow();
      case 'export-xdc': return downloadTextFile('basys3.xdc', this._getProjectXdcText());
      case 'export-vcd':
        if (this.simResult?.vcdText) downloadTextFile(`${this.project.simTop || 'sim'}.vcd`, this.simResult.vcdText);
        else this.tclConsole?.print('WARNING: Run Simulation first before exporting VCD.', 'warning');
        return;
      case 'open-editor': return this.activateWorkspacePanel('panel-editor');
      case 'language-templates': return this._openTemplates();
      case 'auto-assign-pins': {
        const assigned = autoAssignBasys3Pins(this._getTopPorts());
        const xdc = generateXdc(assigned, [{ name: 'sys_clk_pin', port: 'clk', periodNs: 10.0 }]);
        this._setProjectXdcText(xdc);
        this._refreshPinPlannerAndDrc();
        this.activateWorkspacePanel('panel-io-planning');
        return;
      }
      case 'quick-access': return $('quick-access-input')?.focus();
      case 'run-linter': return this.runLinterFlow();
      case 'run-simulation': return this.runSimulationFlow();
      case 'run-synthesis': return this.runSynthesisFlow({ switchToSchematic: false });
      case 'run-implementation': return this.runImplementationFlow();
      case 'generate-bitstream': return this.runGenerateBitstreamFlow();
      case 'open-hw-manager': return this.openHardwareManagerFlow();
      case 'settings': return this._openSettingsModal();
      case 'ip-catalog': return this._openIpCatalog();
      case 'open-io-planning': return this.activateWorkspacePanel('panel-io-planning');
      case 'focus-tcl': return this.activateDockPanel('dock-tcl');
      case 'report-utilization':
      case 'report-timing':
      case 'report-drc':
      case 'report-power':
        this.activateDockPanel('dock-reports');
        if (this.synthesisResult) renderReportsPanel($('reports-mount'), this.synthesisResult);
        return;
      case 'show-summary': return this.activateWorkspacePanel('panel-summary');
      case 'show-editor': return this.activateWorkspacePanel('panel-editor');
      case 'show-schematic': return this.openSchematicFlow('rtl');
      case 'show-waveform': return this.activateWorkspacePanel('panel-waveform');
      case 'show-io-planning': return this.activateWorkspacePanel('panel-io-planning');
      case 'show-hardware': return this.activateWorkspacePanel('panel-hardware');
      case 'show-block-design': return this.activateWorkspacePanel('panel-block-design');
      case 'layout-default': return this.setLayoutPreset('default');
      case 'layout-io-planning': return this.setLayoutPreset('io-planning');
      case 'layout-simulation': return this.setLayoutPreset('simulation');
      case 'layout-schematic': return this.setLayoutPreset('schematic');
      case 'layout-hardware': return this.setLayoutPreset('hardware');
      case 'toggle-theme': {
        const cur = document.documentElement.getAttribute('data-theme') || 'light';
        return this.setTheme(cur === 'dark' ? 'light' : 'dark');
      }
      case 'dock-tcl': return this.activateDockPanel('dock-tcl');
      case 'dock-messages': return this.activateDockPanel('dock-messages');
      case 'dock-runs': return this.activateDockPanel('dock-runs');
      case 'basys3-pinout-ref': return this._openBasys3PinoutModal();
      case 'about-vivado-web': return this._openAboutModal();
      default: break;
    }
  }

  _bindGlobalMenusAndButtons() {
    // Dropdown menus
    const menubar = $('vivado-menubar');
    menubar?.querySelectorAll('.menu-item > .menu-trigger, .vivado-menu-group > button').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const group = btn.parentElement;
        const wasOpen = group.classList.contains('open') || group.classList.contains('is-open');
        menubar.querySelectorAll('.open, .is-open').forEach((el) => el.classList.remove('open', 'is-open'));
        if (!wasOpen) {
          group.classList.add('open', 'is-open');
        }
      });
    });
    document.addEventListener('click', () => {
      menubar?.querySelectorAll('.open, .is-open').forEach((el) => el.classList.remove('open', 'is-open'));
    });

    document.querySelectorAll('[data-menu-cmd]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        menubar?.querySelectorAll('.open, .is-open').forEach((m) => m.classList.remove('open', 'is-open'));
        this._executeMenuCommand(el.getAttribute('data-menu-cmd'));
      });
    });

    // Toolbar buttons
    $('btn-new-file')?.addEventListener('click', () => this._openAddSourceModal());
    $('btn-save-project')?.addEventListener('click', () => this.saveProjectToStorage());
    $('btn-run-linter')?.addEventListener('click', () => this.runLinterFlow());
    $('btn-run-sim')?.addEventListener('click', () => this.runSimulationFlow());
    $('btn-run-synth')?.addEventListener('click', () => this.runSynthesisFlow({ switchToSchematic: false }));
    $('btn-run-impl')?.addEventListener('click', () => this.runImplementationFlow());
    $('btn-gen-bitstream')?.addEventListener('click', () => this.runGenerateBitstreamFlow());
    $('btn-open-hw')?.addEventListener('click', () => this.openHardwareManagerFlow());
    $('btn-project-summary')?.addEventListener('click', () => this.activateWorkspacePanel('panel-summary'));
    $('btn-export-vivado')?.addEventListener('click', () => this.exportToRealVivadoFlow());

    $('layout-preset-select')?.addEventListener('change', (e) => this.setLayoutPreset(e.target.value));
    $('theme-toggle-btn')?.addEventListener('click', () => this._executeMenuCommand('toggle-theme'));

    // Quick Access command runner
    const qa = $('quick-access-input');
    qa?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const q = qa.value.trim().toLowerCase();
      qa.value = '';
      if (!q) return;
      if (q.includes('synth')) this.runSynthesisFlow({ switchToSchematic: false });
      else if (q.includes('sim') || q.includes('wave')) this.runSimulationFlow();
      else if (q.includes('schem') || q.includes('rtl')) this.openSchematicFlow('rtl');
      else if (q.includes('pin') || q.includes('xdc') || q.includes('io')) this.activateWorkspacePanel('panel-io-planning');
      else if (q.includes('hw') || q.includes('basys') || q.includes('board')) this.openHardwareManagerFlow();
      else if (q.includes('bit')) this.runGenerateBitstreamFlow();
      else if (q.includes('lint')) this.runLinterFlow();
      else if (q.includes('ip')) this._openIpCatalog();
      else if (q.includes('temp')) this._openTemplates();
      else {
        const match = this.project?.files.find((f) => f.path.toLowerCase().includes(q));
        if (match) this.openFileInEditor(match.path);
        else this.tclConsole?.execute(q);
      }
    });

    // Project Summary Overview | Dashboard subtabs
    document.querySelectorAll('[data-summary-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.summaryView = btn.getAttribute('data-summary-view') || 'overview';
        document.querySelectorAll('[data-summary-view]').forEach((b) => b.classList.toggle('active', b === btn));
        const grid = document.querySelector('#panel-summary .summary-dashboard-grid');
        if (grid) grid.classList.toggle('dashboard-compact', this.summaryView === 'dashboard');
      });
    });
  }

  _bindFlowNavigator() {
    const nav = $('flow-navigator');
    if (!nav) return;

    // Collapsible Flow Navigator group headers
    nav.querySelectorAll('.flow-group-header, [data-flow-group] > button:first-child').forEach((hdr) => {
      hdr.addEventListener('click', () => {
        const group = hdr.closest('[data-flow-group]');
        if (group) group.classList.toggle('collapsed');
      });
    });

    // Flow Navigator action triggers (including links inside Project Summary)
    document.querySelectorAll('[data-flow-action]').forEach((el) => {
      el.addEventListener('click', async () => {
        const action = el.getAttribute('data-flow-action');
        const sub = el.getAttribute('data-flow-sub');
        nav.querySelectorAll('[data-flow-action]').forEach((x) => x.classList.remove('active', 'is-selected'));
        if (nav.contains(el)) el.classList.add('active', 'is-selected');

        switch (action) {
          case 'settings': return this._openSettingsModal();
          case 'add-sources': return this._openAddSourceModal();
          case 'language-templates': return this._openTemplates();
          case 'ip-catalog': return this._openIpCatalog();
          case 'open-block-design': return this.activateWorkspacePanel('panel-block-design');
          case 'run-simulation': return this.runSimulationFlow();
          case 'run-linter': return this.runLinterFlow();
          case 'open-elaborated':
            if (sub === 'methodology') {
              this.activateDockPanel('dock-messages');
              return this.runLinterFlow();
            }
            return this.openSchematicFlow('rtl');
          case 'run-synthesis': return this.runSynthesisFlow({ switchToSchematic: false });
          case 'open-synthesized':
            if (sub === 'utilization' || sub === 'timing') {
              if (!this.synthesisResult?.ok) await this.runSynthesisFlow({ switchToSchematic: false });
              this.activateDockPanel('dock-reports');
              return;
            }
            return this.openSchematicFlow('xc7');
          case 'run-implementation': return this.runImplementationFlow();
          case 'open-implemented':
            if (sub === 'drc' || sub === 'power') {
              this.activateDockPanel('dock-reports');
              if (this.synthesisResult) renderReportsPanel($('reports-mount'), this.synthesisResult);
              return;
            }
            return this.activateWorkspacePanel('panel-io-planning');
          case 'generate-bitstream': return this.runGenerateBitstreamFlow();
          case 'open-hw-manager': return this.openHardwareManagerFlow();
          default: break;
        }
      });
    });
  }

  _bindWorkspaceTabs() {
    document.querySelectorAll('#workspace-tabbar .workspace-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-panel') || btn.getAttribute('data-tab');
        if (target) this.activateWorkspacePanel(target);
      });
    });
  }

  _bindBottomDockTabs() {
    document.querySelectorAll('#bottom-dock-tabs .dock-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-dock') || btn.getAttribute('data-panel') || btn.getAttribute('data-tab');
        if (target) this.activateDockPanel(target);
      });
    });
  }

  _bindSourcesPane() {
    $('btn-add-source')?.addEventListener('click', () => this._openAddSourceModal());
    $('sources-search-input')?.addEventListener('input', () => this._renderSourcesTree());
    $('btn-sources-expand')?.addEventListener('click', () => {
      this.sourcesExpanded = true;
      this._renderSourcesTree();
    });
    $('btn-sources-collapse')?.addEventListener('click', () => {
      this.sourcesExpanded = false;
      this._renderSourcesTree();
    });

    document.querySelectorAll('[data-sources-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sourcesView = btn.getAttribute('data-sources-view') || 'hierarchy';
        document.querySelectorAll('[data-sources-view]').forEach((b) => b.classList.toggle('active', b === btn));
        this._renderSourcesTree();
      });
    });
  }

  _bindMessagesFilters() {
    $('messages-search-input')?.addEventListener('input', () => this._renderMessagesList());
    document.querySelectorAll('[data-severity]').forEach((pill) => {
      pill.addEventListener('click', () => {
        const sev = pill.getAttribute('data-severity');
        this.severityFilter[sev] = !this.severityFilter[sev];
        pill.classList.toggle('is-off', !this.severityFilter[sev]);
        this._renderMessagesList();
      });
    });
  }

  _bindResizers() {
    const rootStyle = document.documentElement.style;
    document.querySelectorAll('[data-resizer]').forEach((handle) => {
      handle.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const kind = handle.getAttribute('data-resizer');
        const startX = e.clientX;
        const startY = e.clientY;
        const computed = getComputedStyle(document.documentElement);
        const startFlowW = parseFloat(computed.getPropertyValue('--flow-nav-width')) || 228;
        const startLeftW = parseFloat(computed.getPropertyValue('--left-col-width')) || 300;
        const startDockH = parseFloat(computed.getPropertyValue('--bottom-dock-height')) || 235;
        const leftColEl = $('sources-pane')?.parentElement;
        const startRatio = parseFloat(computed.getPropertyValue('--sources-pane-ratio')) || 56;

        const onMove = (ev) => {
          if (kind === 'flow-navigator') {
            const w = Math.max(170, Math.min(360, startFlowW + (ev.clientX - startX)));
            rootStyle.setProperty('--flow-nav-width', `${w}px`);
          } else if (kind === 'left-column') {
            const w = Math.max(200, Math.min(480, startLeftW + (ev.clientX - startX)));
            rootStyle.setProperty('--left-col-width', `${w}px`);
          } else if (kind === 'bottom-dock') {
            const h = Math.max(120, Math.min(window.innerHeight * 0.65, startDockH - (ev.clientY - startY)));
            rootStyle.setProperty('--bottom-dock-height', `${h}px`);
          } else if (kind === 'sources-properties' && leftColEl) {
            const colH = leftColEl.getBoundingClientRect().height || 500;
            const deltaPct = ((ev.clientY - startY) / colH) * 100;
            const pct = Math.max(25, Math.min(78, startRatio + deltaPct));
            rootStyle.setProperty('--sources-pane-ratio', `${pct.toFixed(1)}%`);
          }
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    });
  }

  _bindKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.saveProjectToStorage();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        $('quick-access-input')?.focus();
      } else if (e.key === 'F11' && e.shiftKey) {
        e.preventDefault();
        this.runSynthesisFlow({ switchToSchematic: false });
      }
    });
  }
}

/* ----------------------------------------------------------------------------
 * Boot Application in Browser
 * -------------------------------------------------------------------------- */
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const app = new VivadoWebStudioApp();
  window.__vivadoWebStudio = app;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => app.init());
  } else {
    app.init();
  }
}

export { VivadoWebStudioApp };
