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
  generateVerilogNetlistFromYosysJson,
} from '../core/yosys-compile.js';
import { Basys3JitSimulator } from '../core/jit-sim-engine.js';
import { Basys3WorkerSimClient } from '../core/fpga-worker-client.js';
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
import { VivadoHardwareDebugStudio } from '../hardware/hardware-debug-studio.js';
import { VirtualPmodRack } from '../hardware/pmod-peripherals.js';
import { VirtualBreadboardStudio } from '../hardware/virtual-breadboard-ui.js';
import { VivadoSchematicViewer } from './schematic-viewer.js';
import { VivadoWaveformViewer } from './waveform-viewer.js';
import {
  SurferWaveformViewer,
  detectWebGL2Support,
} from './surfer-waveform-viewer.js';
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
import { ProjectWorkspaceStore } from '../core/project-store.js';
import * as projectStoreMod from '../core/project-store.js';
import { VivadoStartPage } from './start-page.js';
import {
  openManageIpModal,
  openCustomizeIpModal,
} from './manage-ip-studio.js';
import { VivadoContextMenu } from './vivado-context-menu.js';
import { runArtix7Implementation } from '../core/artix7-placer-router.js';
import { VivadoDeviceFloorplanViewer } from './device-floorplan-viewer.js';
import {
  openConstraintsWizardModal,
  openTimingConstraintsEditorModal,
  renderDataflowView,
  renderAnalysisReportView,
  renderVivadoTimingDockPanel,
} from './design-analysis-tools.js';
import { VivadoCodeEditor } from './code-editor.js';
import { VivadoNetlistTree, VivadoPropertiesInspector } from './netlist-properties.js';
import { VivadoBlockDesignStudio } from './block-design-studio.js';
import {
  openVivadoSettingsDialog,
  getDefaultProjectSettings,
} from './settings-dialog.js';

const STORAGE_KEY_PREFIX = 'webverilog_fpga_v2025_2_';
const RUN_CACHE_STORAGE_PREFIX = 'webverilog_run_cache_v1_';
const QSPI_FLASH_STORAGE_KEY = 'webverilog_qspi_flash_v1';
const CLOSABLE_DOCK_IDS = ['dock-drc', 'dock-methodology', 'dock-power', 'dock-timing'];
const THEME_STORAGE_KEY = 'webverilog_fpga_theme';
const UI_LAYOUT_STORAGE_KEY = 'webverilog_fpga_ui_layout_v1';
const EDITOR_SETTINGS_STORAGE_KEY = 'webverilog_fpga_editor_settings_v1';
const DEFAULT_UI_LAYOUT = {
  flowNavWidth: 228,
  leftColWidth: 300,
  bottomDockHeight: 235,
  sourcesPaneRatio: 56,
  hiddenFlow: false,
  hiddenSources: false,
  hiddenProperties: false,
  hiddenDock: false,
  sourcesRight: false,
};
const ALL_SOURCE_GROUP_KEYS = ['design', 'ip', 'mem', 'constraints', 'sim', 'compile', 'lib_default', 'lib_constrs'];
const IMPORTABLE_EXT_RE = /\.(v|sv|vh|xdc|mem|hex|coe|txt|xci|veo)$/i;
const DEFERRED_DRC_NOTE = '[Deferred to Bitstream] Assign PACKAGE_PIN & LVCMOS33 in .xdc before Implementation / Programming Basys 3 board.';

const XILINX_KNOWN_MODULES = new Set([
  'BUFG', 'BUFGCE', 'BUFGMUX', 'BUFGMUX_CTRL', 'BUFR', 'BUFIO', 'BUFH', 'BUFHCE',
  'IBUF', 'IBUFDS', 'IBUFG', 'IBUFGDS', 'OBUF', 'OBUFDS', 'OBUFT', 'IOBUF', 'IOBUFDS',
  'ODDR', 'IDDR', 'ISERDESE2', 'OSERDESE2', 'IDELAYE2', 'IDELAYCTRL',
  'MMCME2_BASE', 'MMCME2_ADV', 'PLLE2_BASE', 'PLLE2_ADV',
  'RAMB18E1', 'RAMB36E1', 'FIFO18E1', 'FIFO36E1', 'DSP48E1', 'XADC',
  'STARTUP2', 'STARTUPE2', 'ICAPE2', 'USR_ACCESSE2', 'DNA_PORT', 'EFUSE_USR',
  'LUT1', 'LUT2', 'LUT3', 'LUT4', 'LUT5', 'LUT6', 'LUT6_2',
  'FDRE', 'FDSE', 'FDCE', 'FDPE', 'LDCE', 'LDPE',
  'CARRY4', 'MUXF7', 'MUXF8', 'SRL16E', 'SRLC32E', 'RAM32X1S', 'RAM64X1S', 'RAM32M', 'RAM64M',
  'clk_wiz_0', 'blk_mem_gen_0', 'fifo_generator_0', 'axi_uartlite_0',
  'ila_0', 'vio_0', 'xadc_wiz_0', 'cordic_0', 'dds_compiler_0',
  'fir_compiler_0', 'xfft_0', 'mult_gen_0', 'div_gen_0',
]);

const ARTIX7_DIE_RESOURCES = {
  xc7a15t: { maxLut: 10400, maxFf: 20800, maxBram: 25, maxDsp: 45, maxIo: 106 },
  xc7a35t: { maxLut: 20800, maxFf: 41600, maxBram: 50, maxDsp: 90, maxIo: 106 },
  xc7a50t: { maxLut: 32600, maxFf: 65200, maxBram: 75, maxDsp: 120, maxIo: 150 },
  xc7a75t: { maxLut: 47200, maxFf: 94400, maxBram: 105, maxDsp: 180, maxIo: 210 },
  xc7a100t: { maxLut: 63400, maxFf: 126800, maxBram: 135, maxDsp: 240, maxIo: 210 },
  xc7a200t: { maxLut: 134600, maxFf: 269200, maxBram: 365, maxDsp: 740, maxIo: 400 },
};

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
    part: demo.part || BASYS3_PART.part,
    boardName: demo.boardName || 'Digilent Basys 3',
    boardPart: demo.boardPart || 'digilentinc.com:basys3:part0:1.2',
    projectType: demo.projectType || 'rtl',
    topModule: demo.topModule || '',
    simTop: demo.simTop || '',
    recommendedTurbo: Boolean(demo.recommendedTurbo),
    breadboardPreset: demo.breadboardPreset || null,
    breadboardState: demo.breadboardState ? JSON.parse(JSON.stringify(demo.breadboardState)) : null,
    files: (demo.files || []).map((f) => ({
      path: f.path,
      type: f.type || (f.path.endsWith('.xdc') ? 'xdc' : f.path.startsWith('sim/') ? 'sim' : 'verilog'),
      content: f.content || '',
      dirty: false,
    })),
  };
}

function downloadBinaryFile(filename, uint8Array, mime = 'application/zip') {
  const blob = new Blob([uint8Array], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 300);
}

function getFileCategory(file) {
  const lower = String(file?.path || '').toLowerCase();
  if (file?.type === 'ip' || lower.endsWith('.xci')) return 'ip';
  if (file?.type === 'ip_template' || lower.endsWith('.veo')) return 'ip_template';
  if (file?.type === 'mem' || /\.(mem|hex|coe)$/i.test(lower)) return 'mem';
  if (file?.type === 'xdc' || lower.endsWith('.xdc')) return 'xdc';
  if (file?.type === 'sim' || /(^|\/)(sim\/|tb_)/i.test(lower)) return 'sim';
  return 'verilog';
}

function detectImportCategory(fileName) {
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.xci')) return 'ip';
  if (lower.endsWith('.veo')) return 'ip_template';
  if (/\.(mem|hex|coe)$/i.test(lower)) return 'mem';
  if (lower.endsWith('.xdc')) return 'xdc';
  if (/(^|\/)(sim\/|tb_)|_tb\.|testbench/i.test(lower)) return 'sim';
  return 'verilog';
}

function extractFirstModuleName(sourceText) {
  if (typeof sourceText !== 'string' || !sourceText) return '';
  const cleaned = sourceText
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const m = /\bmodule\s+([A-Za-z_][A-Za-z0-9_$]*)/.exec(cleaned);
  return m ? m[1] : '';
}

function extractAllModuleNames(sourceText) {
  if (typeof sourceText !== 'string' || !sourceText) return [];
  const cleaned = sourceText
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const names = [];
  const re = /\bmodule\s+([A-Za-z_][A-Za-z0-9_$]*)/g;
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    if (!names.includes(m[1])) names.push(m[1]);
  }
  return names;
}

function isDeferredPinDrcMessage(msg) {
  if (!msg) return false;
  const code = String(msg.code || msg.id || '');
  const text = String(msg.message || msg.text || '');
  return /\b(?:DRC\s+)?(NSTD-1|UCIO-1)\b/i.test(code) || /\[DRC\s+(NSTD-1|UCIO-1)\]/i.test(text);
}

function isDrcDiagnosticMessage(msg) {
  if (!msg) return false;
  const code = String(msg.code || msg.id || '');
  const cat = String(msg.category || '');
  return (
    /^DRC\b/i.test(code) ||
    /^TIMING-17$/i.test(code) ||
    /^Methodology\b/i.test(code) ||
    /^XDC-SYNTAX/i.test(code) ||
    cat === 'Pin Planning'
  );
}

function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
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
    this.selectedSourcePath = null;
    this.collapsedSourceGroups = new Set();
    this.collapsedInstances = new Set();
    this.selectedInstanceKey = null;
    this._allCollapsibleInstanceKeys = new Set();
    this._lastModuleHierarchy = null;
    this.summaryView = 'overview';

    this.backendInfo = { available: false, engines: {} };
    this.ws = null;
    this.isBusy = false;

    this.analysis = null;
    this.synthesisResult = null;
    this.implResult = null;
    this.implComplete = false;
    this.bitstreamReady = false;
    this.pendingBitstream = false;
    this.simResult = null;
    this._projectRunCache = new Map();
    this.runOutOfDate = false;
    this.timingSnapshots = [];
    this.activeTimingSnapshotId = null;
    this._timingSnapshotSeq = 1;
    this.lastFocusedPaneEl = null;
    this.messages = [];
    this.bannerMode = 'project';
    this._lastAutoTopKey = '';
    this._lastAutoSimTopKey = '';
    this.uiLayout = { ...DEFAULT_UI_LAYOUT, maximizedPane: null };
    this.currentLayoutPreset = 'default';
    this.severityFilter = {
      ERROR: true,
      'CRITICAL WARNING': true,
      WARNING: true,
      INFO: true,
    };

    // Sub-components
    this.codeEditor = null;
    this.netlistTree = null;
    this.propertiesInspector = null;
    this.blockDesignStudio = null;
    this.leftSidebarTab = 'sources';
    this.editorSettings = this._loadEditorSettings();
    this._quickAccessItems = [];
    this._quickAccessActiveIdx = 0;

    this.schematicViewer = null;
    this.deviceViewer = null;
    this.waveformViewer = null;
    this.surferViewer = null;
    this.waveformMode = detectWebGL2Support() ? 'surfer' : 'classic';
    this.simEnginePref = 'auto';
    this.currentSimMode = 'behavioral';
    this.simForcedSignals = [];
    this._surferLoadedVcdRef = null;
    this.pinPlanner = null;
    this.tclConsole = null;
    this.virtualBoard = null;
    this.vgaMonitor = null;
    this.uartTerminal = null;
    this.pmodInspector = null;
    this.hwDebugStudio = null;
    this.virtualPmodRack = null;
    this.breadboardStudio = null;
    this._activeBreadboardCycleHook = null;
    this.jitSim = null;
    this._serialBridgeRunning = false;
    this._serialBridgeStatus = { running: false, host: '127.0.0.1', tcpPort: 7777, tcpClients: 0 };
    this._lastPhysicalBitJobId = null;
    this._lastPhysicalBitMeta = null;
    this._lastHwServerUrl = 'localhost:3121';
    this.contextMenu = null;
    this.projectStore = new ProjectWorkspaceStore();
    this.startPage = null;
    this.inStartPage = false;

    // Editor DOM refs
    this.editorTextarea = null;
    this.editorGutter = null;
  }

  _loadEditorSettings() {
    const defaults = {
      fontSize: 13,
      tabSize: 2,
      wordWrap: false,
      autocompleteEnabled: true,
    };
    try {
      const raw = localStorage.getItem(EDITOR_SETTINGS_STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        fontSize: Math.max(12, Math.min(18, Number(parsed.fontSize) || 13)),
        tabSize: Number(parsed.tabSize) === 4 ? 4 : 2,
        wordWrap: Boolean(parsed.wordWrap),
        autocompleteEnabled: parsed.autocompleteEnabled !== undefined ? Boolean(parsed.autocompleteEnabled) : true,
      };
    } catch {
      return defaults;
    }
  }

  _saveEditorSettings() {
    try {
      localStorage.setItem(EDITOR_SETTINGS_STORAGE_KEY, JSON.stringify(this.editorSettings));
    } catch {
      /* ignore storage quota */
    }
  }

  async init() {
    this._applySavedTheme();
    this._restoreUiLayoutState();
    this._initDemoSelector();
    this._initEditorWidget();
    this._initSubViewers();
    this._bindGlobalMenusAndButtons();
    this._bindFlowNavigator();
    this._bindWorkspaceTabs();
    this._bindBottomDockTabs();
    this._bindSourcesPane();
    this._bindDragAndDropImport();
    this._bindMessagesFilters();
    this._bindPaneControls();
    this._bindResizers();
    this._bindKeyboardShortcuts();
    this._initContextMenu();
    this._initStartPage();

    // Detect hybrid backend & initialize persistent projects/ workspace store
    await this._detectBackendAndWs();
    await this.projectStore.init({
      backendAvailable: this.backendInfo?.available === true,
      backendBaseUrl: '',
    });

    // Check optional URL query param (?demo=... or ?ide=1), otherwise show Vivado 2025.2 Start Page
    const params = new URLSearchParams(window.location.search || '');
    const requestedDemo = params.get('demo');
    const requestedProject = params.get('project');
    if (requestedProject && this.projectStore.getProject(requestedProject)) {
      this.openWorkspaceProject(this.projectStore.getProject(requestedProject));
    } else if (requestedDemo) {
      this.loadProjectById(requestedDemo, { tryLocalStorage: true });
      this.hideStartPage();
    } else if (params.get('ide') === '1') {
      this.loadProjectById(DEFAULT_DEMO_PROJECT_ID, { tryLocalStorage: true });
      this.hideStartPage();
    } else {
      // Pre-load default project into memory cleanly, then display the authentic Vivado Start Page
      this.loadProjectById(DEFAULT_DEMO_PROJECT_ID, { tryLocalStorage: true });
      this.showStartPage();
    }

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
      `  **** Workspace Storage: ${this.projectStore.getStorageInfo().storageDir} (${this.projectStore.listProjects().length} saved project(s))`,
      'info'
    );
    this.tclConsole?.print(
      '  **** Type "help" for Tcl commands, or click Run Synthesis / Open Hardware Manager in Flow Navigator.',
      'info'
    );

    this._setStatusHint('Ready — Create/Open a project from Start Page, or run any Vivado flow step.');
  }

  /* --------------------------------------------------------------------------
   * Vivado 2025.2 Start Page & Multi-Project Workspace Lifecycle
   * ------------------------------------------------------------------------ */
  _initStartPage() {
    const container = $('vivado-start-page');
    const modalRoot = $('vivado-modal-root');
    if (!container || !modalRoot) return;

    this.startPage = new VivadoStartPage(container, modalRoot, {
      getProjects: () => this.projectStore.listProjects(),
      getDemos: () => DEMO_PROJECTS,
      getStorageInfo: () => this.projectStore.getStorageInfo(),
      onOpenProject: async (projectId) => {
        const proj = this.projectStore.getProject(projectId);
        if (proj) {
          this.openWorkspaceProject(proj);
          return;
        }
        const demo = getDemoProjectById(projectId);
        if (demo) {
          this.loadProjectById(demo.id, { tryLocalStorage: true });
          this.hideStartPage();
        }
      },
      onCreateProject: async (spec) => {
        const created = await this.projectStore.createProject(spec);
        if (created && spec) {
          if (spec.part && !created.part) created.part = spec.part;
          if (spec.boardName && !created.boardName) created.boardName = spec.boardName;
          if (spec.boardPart && !created.boardPart) created.boardPart = spec.boardPart;
          if (spec.projectType && !created.projectType) created.projectType = spec.projectType;
        }
        this.openWorkspaceProject(created);
        const targetInfo = this._getTargetPartInfo(created);
        this.tclConsole?.print(
          `INFO: [Project] Created project "${created.name}" (${targetInfo.part} — ${targetInfo.boardName}) in ${created.locationPath || `projects/${created.id}`}.`,
          'info'
        );
      },
      onCloneExample: async (demoId, newName, demoObj) => {
        const demo = demoObj || getDemoProjectById(demoId) || DEMO_PROJECTS[0];
        const cloned = cloneDemoProject(demo);
        const created = await this.projectStore.createProject({
          name: newName || demo.name,
          title: newName || demo.title,
          description: demo.description,
          topModule: demo.topModule,
          simTop: demo.simTop,
          recommendedTurbo: demo.recommendedTurbo,
          breadboardPreset: demo.breadboardPreset || null,
          breadboardState: demo.breadboardState ? JSON.parse(JSON.stringify(demo.breadboardState)) : null,
          files: cloned.files,
        });
        this.openWorkspaceProject(created);
        this.tclConsole?.print(`INFO: [Project] Created example copy "${created.name}" from "${demo.id}".`, 'info');
      },
      onRenameProject: async (id, nextName) => {
        await this.projectStore.renameProject(id, nextName);
        if (this.project?.id === id) {
          this.project.name = nextName;
          this._renderAllProjectViews();
        }
        this._refreshStartPageProjects();
      },
      onDuplicateProject: async (id) => {
        const dup = await this.projectStore.duplicateProject(id);
        this._refreshStartPageProjects();
        if (dup) {
          this.tclConsole?.print(`INFO: [Project] Duplicated project -> "${dup.name}".`, 'info');
        }
      },
      onDeleteProject: async (id) => {
        this._projectRunCache.delete(id);
        try { localStorage.removeItem(RUN_CACHE_STORAGE_PREFIX + id); } catch { /* ignore */ }
        await this.projectStore.deleteProject(id);
        this._refreshStartPageProjects();
      },
      onClearRecentList: async () => {
        if (typeof this.projectStore.clearRecentProjects === 'function') {
          await this.projectStore.clearRecentProjects();
        } else {
          const all = this.projectStore.listProjects() || [];
          for (const p of all) {
            if (p?.id) {
              this._projectRunCache.delete(p.id);
              try { localStorage.removeItem(RUN_CACHE_STORAGE_PREFIX + p.id); } catch { /* ignore */ }
              await this.projectStore.deleteProject(p.id);
            }
          }
        }
        this._refreshStartPageProjects();
        this.tclConsole?.print('INFO: [StartPage] Cleared Recent Projects list.', 'info');
      },
      onExportProjectZip: async (id) => {
        const exp = this.projectStore.exportProjectZip(id);
        if (exp?.bytes) {
          downloadBinaryFile(exp.filename, exp.bytes, 'application/zip');
          this._setStatusHint(`Exported Vivado project archive: ${exp.filename}`);
        }
      },
      onExportWorkspaceZip: async () => {
        await this.backupAllProjectsToZip();
      },
      onImportDrop: async (dataTransfer) => {
        await this.restoreWorkspaceFromDrop(dataTransfer);
      },
      onImportFiles: async (fileList) => {
        await this.restoreWorkspaceFromFileList(fileList);
      },
      onOpenLocalFolder: async () => {
        await this.linkAndImportLocalFolder();
      },
      onLinkLocalFolder: async () => {
        await this.linkAndImportLocalFolder();
      },
      onOpenManageIp: () => {
        this._openIpCatalog();
      },
      onOpenHardwareManager: () => {
        if (!this.project) {
          this.loadProjectById(DEFAULT_DEMO_PROJECT_ID, { tryLocalStorage: true });
        }
        this.hideStartPage();
        this.openHardwareManagerFlow();
      },
      onRunTcl: (cmd) => {
        if (!this.tclConsole) return '';
        this.tclConsole.execute(cmd);
        return `Executed: ${cmd}`;
      },
    });
  }

  _refreshStartPageProjects() {
    this.startPage?.refreshRecentProjects(
      this.projectStore.listProjects(),
      this.projectStore.getStorageInfo()
    );
  }

  showStartPage() {
    this.inStartPage = true;
    $('vivado-app')?.classList.add('is-start-page');
    this.startPage?.show();
    this._refreshStartPageProjects();
    const titleEl = $('window-project-title');
    if (titleEl) titleEl.textContent = 'Vivado 2025.2';
    document.title = 'Vivado 2025.2 - Web Studio';
  }

  hideStartPage() {
    this.inStartPage = false;
    $('vivado-app')?.classList.remove('is-start-page');
    this.startPage?.hide();
    if (this.project) {
      const loc = this.project.locationPath || `projects/${this.project.id}/${this.project.name}.xpr`;
      const titleEl = $('window-project-title');
      if (titleEl) titleEl.textContent = `${this.project.name} - [${loc}] - Vivado 2025.2 Web Studio`;
      document.title = `${this.project.name} - Vivado 2025.2 Web Studio`;
    }
  }

  closeCurrentProject() {
    this.virtualBoard?.pause?.();
    this._saveProjectRunCache();
    if (this.project && this.projectStore.getProject(this.project.id)) {
      this.saveProjectToStorage();
    }
    this.virtualBoard?.attachSimulator?.(null);
    this._terminateHardwareSimulator();
    this.hwDebugStudio?.setSimulator?.(null);
    this._syncBreadboardSimulator(null);
    this.showStartPage();
  }

  _computeProjectSourceHash(proj) {
    if (!proj) return '';
    const relevant = (proj.files || [])
      .filter((f) => {
        const cat = getFileCategory(f);
        return cat === 'verilog' || cat === 'xdc' || cat === 'mem';
      })
      .slice()
      .sort((a, b) => String(a.path || '').localeCompare(String(b.path || '')));
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    const feed = (str) => {
      const s = String(str ?? '');
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        h1 ^= c;
        h1 = Math.imul(h1, 0x01000193);
        h2 ^= (c + i);
        h2 = Math.imul(h2, 0x85ebca6b);
      }
    };
    feed(`top:${proj.topModule || ''}|`);
    for (const f of relevant) {
      feed(`file:${f.path || ''}\0${f.content || ''}\0`);
    }
    return `${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
  }

  _buildSerializableRunCacheEntry(entry, { includeNetlists = true } = {}) {
    const s = entry.synthesisResult;
    const ir = entry.implResult;
    const synthLight = s
      ? {
          ok: Boolean(s.ok),
          engine: s.engine,
          durationMs: s.durationMs,
          topModule: s.topModule,
          topPorts: s.topPorts,
          utilization: s.utilization,
          timing: s.timing,
          power: s.power,
          rtlJson: includeNetlists ? s.rtlJson : undefined,
          xc7Json: includeNetlists ? s.xc7Json : undefined,
          messages: Array.isArray(s.messages) ? s.messages.slice(0, 250) : [],
          synthMessages: Array.isArray(s.synthMessages) ? s.synthMessages.slice(0, 250) : [],
          log: typeof s.log === 'string' ? s.log.slice(0, 32768) : '',
        }
      : null;
    const implLight = ir
      ? {
          ok: Boolean(ir.ok),
          topModule: ir.topModule,
          utilization: ir.utilization,
          timing: ir.timing,
          power: ir.power,
          placements: ir.placements,
          routes: ir.routes,
          cellPlacementsByName: ir.cellPlacementsByName,
          criticalPath: ir.criticalPath,
          warnings: Array.isArray(ir.warnings) ? ir.warnings.slice(0, 200) : [],
          clockRegions: ir.clockRegions,
          dieSummary: ir.dieSummary,
        }
      : null;
    const snapsLight = Array.isArray(entry.timingSnapshots)
      ? entry.timingSnapshots.map((sn) => ({
          id: sn.id,
          title: sn.title,
          saved: Boolean(sn.saved),
          stage: sn.stage,
          xdcText: sn.xdcText || '',
          topModule: sn.topModule || '',
          parsedXdc: sn.parsedXdc || null,
          createdAt: sn.createdAt || new Date().toISOString(),
        }))
      : [];
    return {
      sourceHash: entry.sourceHash,
      synthesisResult: synthLight,
      implResult: implLight,
      implComplete: Boolean(entry.implComplete),
      bitstreamReady: Boolean(entry.bitstreamReady),
      messages: Array.isArray(entry.messages) ? entry.messages.slice(0, 300) : [],
      timingSnapshots: snapsLight,
      activeTimingSnapshotId: entry.activeTimingSnapshotId || null,
      savedAt: entry.savedAt || Date.now(),
    };
  }

  _saveProjectRunCache(proj = this.project) {
    if (!proj?.id) return;
    if (!this.synthesisResult && !this.implResult && (!this.timingSnapshots || this.timingSnapshots.length === 0)) {
      return;
    }
    const sourceHash = this._computeProjectSourceHash(proj);
    const fullEntry = {
      sourceHash,
      synthesisResult: this.synthesisResult,
      implResult: this.implResult,
      implComplete: Boolean(this.implComplete),
      bitstreamReady: Boolean(this.bitstreamReady),
      messages: Array.isArray(this.messages) ? this.messages.slice() : [],
      timingSnapshots: Array.isArray(this.timingSnapshots) ? this.timingSnapshots.slice() : [],
      activeTimingSnapshotId: this.activeTimingSnapshotId || null,
      savedAt: Date.now(),
    };
    this._projectRunCache.set(proj.id, fullEntry);

    try {
      const storageKey = RUN_CACHE_STORAGE_PREFIX + proj.id;
      let payload = JSON.stringify(this._buildSerializableRunCacheEntry(fullEntry, { includeNetlists: true }));
      if (payload.length > 2 * 1024 * 1024) {
        payload = JSON.stringify(this._buildSerializableRunCacheEntry(fullEntry, { includeNetlists: false }));
      }
      if (payload.length <= 2 * 1024 * 1024) {
        localStorage.setItem(storageKey, payload);
      }
    } catch {
      /* Ignore localStorage quota exceeded — in-memory _projectRunCache remains authoritative */
    }
  }

  _loadProjectRunCache(proj = this.project) {
    if (!proj?.id) return null;
    const expectedHash = this._computeProjectSourceHash(proj);
    const mem = this._projectRunCache.get(proj.id);
    if (mem && mem.sourceHash === expectedHash) {
      return mem;
    }
    try {
      const raw = localStorage.getItem(RUN_CACHE_STORAGE_PREFIX + proj.id);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.sourceHash === expectedHash) {
          this._projectRunCache.set(proj.id, parsed);
          return parsed;
        }
      }
    } catch {
      /* Ignore corrupted localStorage cache */
    }
    return null;
  }

  _restoreProjectRunCache(proj = this.project) {
    const cached = this._loadProjectRunCache(proj);
    if (!cached) return false;

    this.synthesisResult = cached.synthesisResult || null;
    this.implResult = cached.implResult || null;
    this.implComplete = Boolean(cached.implComplete && this.implResult?.ok);
    this.bitstreamReady = Boolean(cached.bitstreamReady && this.implComplete);
    this.runOutOfDate = false;
    this.messages = Array.isArray(cached.messages) ? cached.messages.slice() : [];
    this.timingSnapshots = Array.isArray(cached.timingSnapshots)
      ? cached.timingSnapshots.map((sn) => ({
          ...sn,
          project: this.project,
          synthesisResult: sn.synthesisResult || this.synthesisResult,
          implResult: sn.stage === 'impl' ? (sn.implResult || this.implResult) : (sn.implResult || null),
        }))
      : [];
    this.activeTimingSnapshotId = cached.activeTimingSnapshotId || (this.timingSnapshots[0]?.id ?? null);

    if (this.synthesisResult?.ok) {
      this.schematicViewer?.setNetlists?.({
        rtlJson: this.synthesisResult.rtlJson,
        xc7Json: this.synthesisResult.xc7Json,
        topModule: this.synthesisResult.topModule || this.project.topModule,
        defaultMode: this.implComplete ? 'impl' : 'xc7',
      });
    }
    if (this.implComplete && this.implResult) {
      this.schematicViewer?.setImplPlacements?.(this.implResult.cellPlacementsByName || {}, { autoRenderIfActive: false });
      this.deviceViewer?.setImplementationResult?.(this.implResult);
    } else {
      this.schematicViewer?.setImplPlacements?.(null, { autoRenderIfActive: false });
      this.deviceViewer?.setImplementationResult?.(null);
    }
    this._syncNetlistTree();
    this.codeEditor?.setDiagnostics?.(this.messages, this.activeFilePath);

    const rptMount = $('reports-mount');
    if (rptMount && this.synthesisResult) {
      renderReportsPanel(rptMount, this.synthesisResult);
    }

    if (this.timingSnapshots.length > 0) {
      this.openClosableDockTab('dock-timing', { activate: false });
      this._renderTimingDockPanel();
    }

    if (this.bitstreamReady) {
      this._updateTopStatusBadge('Bitstream Ready', 'ok');
    } else if (this.implComplete) {
      this._updateTopStatusBadge('Implementation Complete', 'ok');
    } else if (this.synthesisResult?.ok) {
      this._updateTopStatusBadge('Synthesis Complete', 'ok');
    } else {
      this._updateTopStatusBadge('Ready', 'neutral');
    }

    this.tclConsole?.print(
      `INFO: [Project] Restored saved synth_1 / impl_1 run results for "${this.project.name}".`,
      'info'
    );
    return true;
  }

  _markRunsOutOfDate() {
    if (!this.synthesisResult && !this.implComplete) return;
    if (!this.runOutOfDate) {
      this.runOutOfDate = true;
      this._renderDesignRunsTable();
      this._updateTopStatusBadge('Runs Out-of-Date', 'warn');
    }
  }

  openWorkspaceProject(projRecord) {
    if (!projRecord) return;
    if (this.project && this.project.id !== projRecord.id) {
      this._saveProjectRunCache(this.project);
    }
    this.project = {
      ...projRecord,
      files: (projRecord.files || []).map((f) => ({
        path: f.path,
        type: f.type || getFileCategory(f),
        content: f.content || '',
        dirty: false,
      })),
    };
    this.project.settings = getDefaultProjectSettings(this.project);
    this._syncSimEngineFromSettings();

    this.virtualBoard?.pause?.();
    this.virtualBoard?.setBitfileLoaded?.(false, '');
    this.virtualBoard?.attachSimulator?.(null);
    this.vgaMonitor?.reset?.();
    this.uartTerminal?.clearScreen?.();
    this._terminateHardwareSimulator();
    this.hwDebugStudio?.setSimulator?.(null);
    this._syncBreadboardSimulator(null);
    this.synthesisResult = null;
    this.implResult = null;
    this.implComplete = false;
    this.bitstreamReady = false;
    this.pendingBitstream = false;
    this.simResult = null;
    this._surferLoadedVcdRef = null;
    this.surferViewer?.clear?.();
    this.waveformViewer?.clear?.();
    this._updateWaveformEngineBadge('Engine: Icarus Verilog', 'neutral');
    this.runOutOfDate = false;
    this.messages = [];
    this.timingSnapshots = [];
    this.activeTimingSnapshotId = null;
    this._resetClosableDockTabs();
    this.deviceViewer?.setImplementationResult?.(null);
    this.schematicViewer?.setImplPlacements?.(null, { autoRenderIfActive: false });
    this.netlistTree?.clear?.();
    this.propertiesInspector?.resetHistory?.();
    this.bannerMode = 'project';
    this._lastAutoTopKey = '';
    this._lastAutoSimTopKey = '';
    this.collapsedInstances.clear();
    this.selectedInstanceKey = null;

    const primaryV = this.project.files.find((f) => getFileCategory(f) === 'verilog') || this.project.files[0];
    const xdcFile = this.project.files.find((f) => getFileCategory(f) === 'xdc');
    this.openTabs = [];
    if (primaryV) this.openTabs.push(primaryV.path);
    if (xdcFile && xdcFile.path !== primaryV?.path) this.openTabs.push(xdcFile.path);
    this.activeFilePath = primaryV?.path || null;
    this.selectedSourcePath = this.activeFilePath;

    const sel = $('demo-project-select');
    if (sel && getDemoProjectById(this.project.id)) {
      sel.value = this.project.id;
    }

    this.hideStartPage();
    this._refreshStaticAnalysis();
    const restored = this._restoreProjectRunCache(this.project);
    this._renderAllProjectViews();
    this._renderDefaultTargetPartProperties();
    this._renderEditorContent();
    this._renderBlockDesignCanvas();
    this._applyProjectBreadboardLayout(this.project);
    this._syncHardwareDebugState();
    if (!restored) {
      this._updateTopStatusBadge('Ready', 'neutral');
    }
    this.activateWorkspacePanel('panel-summary');
    this._updateContextBanner('project');
    const partInfo = this._getTargetPartInfo();
    this._setStatusHint(`Opened project "${this.project.name}" (${partInfo.part}, ${this.project.files.length} files).`);
    this.tclConsole?.print(
      `INFO: [Project] Opened project "${this.project.name}" [${partInfo.part} / ${partInfo.boardName}] (${this.project.locationPath || `projects/${this.project.id}/${this.project.name}.xpr`}).`,
      'info'
    );
  }

  async backupAllProjectsToZip() {
    // Ensure current workspace project is saved before exporting backup
    if (this.project && this.projectStore.getProject(this.project.id)) {
      await this.projectStore.saveProject(this.project);
    }
    const list = this.projectStore.listProjects();
    if (list.length === 0 && this.project) {
      await this.projectStore.saveProject(this.project);
    }
    const exp = this.projectStore.exportWorkspaceBackupZip();
    downloadBinaryFile(exp.filename, exp.bytes, 'application/zip');
    this._setStatusHint(`Exported portable workspace backup (${exp.filename}) containing ${this.projectStore.listProjects().length} project(s).`);
    this.tclConsole?.print(`INFO: [Workspace] Exported portable backup "${exp.filename}". Drag and drop onto any new machine to restore.`, 'info');
  }

  async restoreWorkspaceFromDrop(dataTransfer) {
    try {
      const res = await this.projectStore.importFromDataTransfer(dataTransfer);
      this._refreshStartPageProjects();
      if (res.importedProjects?.length) {
        const names = res.importedProjects.map((p) => p.name).join(', ');
        this._setStatusHint(`Restored ${res.importedProjects.length} project(s): ${names}`);
        this.tclConsole?.print(`INFO: [Workspace] Restored ${res.importedProjects.length} project(s): ${names}`, 'info');
        this._openModal(
          'Workspace Restore Complete',
          `<p>Successfully restored <strong>${res.importedProjects.length}</strong> project(s) into workspace storage (<code>projects/</code>):</p>` +
          `<ul>${res.importedProjects.map((p) => `<li><strong>${escapeHtml(p.name)}</strong> (${p.files.length} files)</li>`).join('')}</ul>`,
          [
            { label: 'Stay on Start Page' },
            {
              label: `Open "${res.importedProjects[0].name}"`,
              primary: true,
              onClick: () => this.openWorkspaceProject(res.importedProjects[0]),
            },
          ]
        );
      } else {
        this._setStatusHint(res.summary || 'No importable Vivado projects or HDL files detected.');
      }
    } catch (err) {
      this._openModal('Restore Error', `<p>Failed to restore projects: ${escapeHtml(err?.message || String(err))}</p>`, [{ label: 'Close', primary: true }]);
    }
  }

  async restoreWorkspaceFromFileList(fileList) {
    try {
      const res = await this.projectStore.importFromFileList(fileList);
      this._refreshStartPageProjects();
      if (res.importedProjects?.length) {
        const names = res.importedProjects.map((p) => p.name).join(', ');
        this._setStatusHint(`Restored ${res.importedProjects.length} project(s): ${names}`);
        this.tclConsole?.print(`INFO: [Workspace] Restored ${res.importedProjects.length} project(s): ${names}`, 'info');
        if (res.importedProjects.length === 1 && !this.inStartPage) {
          this.openWorkspaceProject(res.importedProjects[0]);
        } else {
          this._openModal(
            'Projects Restored',
            `<p>Restored <strong>${res.importedProjects.length}</strong> project(s) into your workspace:</p>` +
            `<ul>${res.importedProjects.map((p) => `<li><strong>${escapeHtml(p.name)}</strong> (${p.files.length} files)</li>`).join('')}</ul>`,
            [
              { label: 'OK' },
              {
                label: `Open "${res.importedProjects[0].name}"`,
                primary: true,
                onClick: () => this.openWorkspaceProject(res.importedProjects[0]),
              },
            ]
          );
        }
      }
    } catch (err) {
      this._openModal('Import Error', `<p>Failed to import files: ${escapeHtml(err?.message || String(err))}</p>`, [{ label: 'Close', primary: true }]);
    }
  }

  async linkAndImportLocalFolder() {
    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const res = await this.projectStore.linkLocalProjectsDirectory();
        this._refreshStartPageProjects();
        if (res?.ok) {
          this._setStatusHint(`Linked local folder "${res.dirName}" (${this.projectStore.listProjects().length} projects synced).`);
          this.tclConsole?.print(`INFO: [Workspace] Linked local projects folder "${res.dirName}".`, 'info');
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          this._openModal('Local Folder Sync', `<p>${escapeHtml(err?.message || String(err))}</p>`, [{ label: 'OK', primary: true }]);
        }
      }
    } else {
      $('vivado-hidden-restore-input')?.click();
    }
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
        eng.iverilog ? 'Native Icarus' : 'Icarus WASM',
        eng.vivado ? '+Vivado CLI' : '',
      ].filter(Boolean).join(' • ');
      if (badgeEl) badgeEl.textContent = `Engine: Hybrid Server (${activeList})`;
      const simEl = $('summary-simulator');
      if (simEl) simEl.textContent = 'Icarus Verilog (WASM / Native) + Surfer';
      this._connectWebSocket();
      this._fetchSerialBridgeStatus();
    } else {
      if (badgeEl) badgeEl.textContent = 'Engine: 100% Browser WebAssembly (Offline / GitHub Pages)';
      const simEl = $('summary-simulator');
      if (simEl) simEl.textContent = 'Icarus Verilog (WASM / Native) + Surfer';
    }
    this._syncHardwareDebugState();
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
          } else if (msg.type === 'uart-rx' && typeof msg.dataBase64 === 'string') {
            const bin = atob(msg.dataBase64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) {
              bytes[i] = bin.charCodeAt(i) & 0xff;
            }
            this.uartTerminal?.injectExternalRxBytes?.(bytes, 'Python/TCP');
          } else if (msg.type === 'serial-bridge-status') {
            this._serialBridgeRunning = Boolean(msg.running);
            this._serialBridgeStatus = {
              running: Boolean(msg.running),
              host: msg.host || '127.0.0.1',
              tcpPort: Number(msg.tcpPort) || 7777,
              tcpClients: Number(msg.tcpClients) || 0,
            };
            this.uartTerminal?.setTcpBridgeStatus?.(this._serialBridgeStatus);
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

  _isDarkTheme() {
    return (document.documentElement.getAttribute('data-theme') || 'light') === 'dark';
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
    this.surferViewer?.setTheme?.(normalized === 'dark');
  }

  _isUiLayoutCustomized() {
    const l = this.uiLayout;
    const d = DEFAULT_UI_LAYOUT;
    return (
      Math.round(l.flowNavWidth) !== d.flowNavWidth ||
      Math.round(l.leftColWidth) !== d.leftColWidth ||
      Math.round(l.bottomDockHeight) !== d.bottomDockHeight ||
      Math.round(l.sourcesPaneRatio) !== d.sourcesPaneRatio ||
      Boolean(l.hiddenFlow) ||
      Boolean(l.hiddenSources) ||
      Boolean(l.hiddenProperties) ||
      Boolean(l.hiddenDock) ||
      Boolean(l.sourcesRight)
    );
  }

  _setLayoutCssVars(dims = null) {
    const rootStyle = document.documentElement.style;
    const appEl = $('vivado-app');
    const appStyle = appEl?.style;
    const vars = ['--flow-nav-width', '--left-col-width', '--bottom-dock-height', '--sources-pane-ratio'];

    if (!dims) {
      for (const v of vars) {
        rootStyle.removeProperty(v);
        appStyle?.removeProperty(v);
      }
      return;
    }

    const pairs = [
      ['--flow-nav-width', `${Math.round(dims.flowNavWidth)}px`],
      ['--left-col-width', `${Math.round(dims.leftColWidth)}px`],
      ['--bottom-dock-height', `${Math.round(dims.bottomDockHeight)}px`],
      ['--sources-pane-ratio', `${Number(dims.sourcesPaneRatio).toFixed(1)}%`],
    ];
    for (const [k, val] of pairs) {
      rootStyle.setProperty(k, val);
      appStyle?.setProperty(k, val);
    }
  }

  _saveUiLayoutState() {
    try {
      const payload = {
        flowNavWidth: Math.round(this.uiLayout.flowNavWidth),
        leftColWidth: Math.round(this.uiLayout.leftColWidth),
        bottomDockHeight: Math.round(this.uiLayout.bottomDockHeight),
        sourcesPaneRatio: Number(Number(this.uiLayout.sourcesPaneRatio).toFixed(1)),
        hiddenFlow: Boolean(this.uiLayout.hiddenFlow),
        hiddenSources: Boolean(this.uiLayout.hiddenSources),
        hiddenProperties: Boolean(this.uiLayout.hiddenProperties),
        hiddenDock: Boolean(this.uiLayout.hiddenDock),
        sourcesRight: Boolean(this.uiLayout.sourcesRight),
      };
      localStorage.setItem(UI_LAYOUT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* ignore storage quota */
    }
  }

  _restoreUiLayoutState() {
    this.uiLayout = { ...DEFAULT_UI_LAYOUT, maximizedPane: null };
    try {
      const raw = localStorage.getItem(UI_LAYOUT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (Number.isFinite(Number(parsed.flowNavWidth))) {
            this.uiLayout.flowNavWidth = Math.max(170, Math.min(360, Number(parsed.flowNavWidth)));
          }
          if (Number.isFinite(Number(parsed.leftColWidth))) {
            this.uiLayout.leftColWidth = Math.max(200, Math.min(520, Number(parsed.leftColWidth)));
          }
          if (Number.isFinite(Number(parsed.bottomDockHeight))) {
            this.uiLayout.bottomDockHeight = Math.max(115, Math.min(600, Number(parsed.bottomDockHeight)));
          }
          if (Number.isFinite(Number(parsed.sourcesPaneRatio))) {
            this.uiLayout.sourcesPaneRatio = Math.max(25, Math.min(78, Number(parsed.sourcesPaneRatio)));
          }
          this.uiLayout.hiddenFlow = Boolean(parsed.hiddenFlow);
          this.uiLayout.hiddenSources = Boolean(parsed.hiddenSources);
          this.uiLayout.hiddenProperties = Boolean(parsed.hiddenProperties);
          this.uiLayout.hiddenDock = Boolean(parsed.hiddenDock);
          this.uiLayout.sourcesRight = Boolean(parsed.sourcesRight);
        }
      }
    } catch {
      /* ignore malformed layout data */
    }
    this._applyUiLayoutState({ persist: false, markCustom: this._isUiLayoutCustomized() });
  }

  _applyUiLayoutState({ persist = false, markCustom = false, skipInlineDims = false } = {}) {
    const appEl = $('vivado-app');
    const l = this.uiLayout;

    if (!skipInlineDims) {
      this._setLayoutCssVars(l);
    }

    if (appEl) {
      appEl.classList.toggle('pane-hidden-flow', Boolean(l.hiddenFlow));
      appEl.classList.toggle('pane-hidden-sources', Boolean(l.hiddenSources));
      appEl.classList.toggle('pane-hidden-properties', Boolean(l.hiddenProperties));
      appEl.classList.toggle('pane-hidden-dock', Boolean(l.hiddenDock));
      appEl.classList.toggle('layout-sources-right', Boolean(l.sourcesRight));

      appEl.classList.toggle('pane-maximized-workspace', l.maximizedPane === 'workspace');
      appEl.classList.toggle('pane-maximized-dock', l.maximizedPane === 'dock');
      appEl.classList.toggle('pane-maximized-sources', l.maximizedPane === 'sources');
      appEl.classList.toggle('pane-maximized-properties', l.maximizedPane === 'properties');
    }

    // Sync active highlight on pane header controls
    document.querySelectorAll('[data-pane-action="maximize"]').forEach((btn) => {
      const target = btn.getAttribute('data-pane-target');
      const isMax = Boolean(l.maximizedPane && l.maximizedPane === target);
      btn.classList.toggle('is-active', isMax);
      btn.textContent = isMax ? '❐' : '□';
    });
    document.querySelectorAll('[data-pane-action="swap"]').forEach((btn) => {
      btn.classList.toggle('is-active', Boolean(l.sourcesRight));
    });

    // Sync View / Layout menu checkmarks
    const checkState = {
      flow: !l.hiddenFlow,
      sources: !l.hiddenSources,
      properties: !l.hiddenProperties,
      dock: !l.hiddenDock,
      sourcesRight: Boolean(l.sourcesRight),
    };
    document.querySelectorAll('[data-pane-check]').forEach((el) => {
      const key = el.getAttribute('data-pane-check');
      el.textContent = checkState[key] ? '✓' : '';
    });

    this._renderPaneRestoreChips();

    if (markCustom && this._isUiLayoutCustomized()) {
      const sel = $('layout-preset-select');
      if (sel && sel.value === 'default') {
        sel.value = 'custom';
      }
    }

    if (persist) {
      this._saveUiLayoutState();
    }

    if (this.activeWorkspacePanel === 'panel-hardware') {
      requestAnimationFrame(() => this.virtualBoard?.fitBoardView?.());
    } else if (this.activeWorkspacePanel === 'panel-waveform') {
      requestAnimationFrame(() => {
        if (this.waveformMode === 'surfer') this.surferViewer?.resize?.();
        else this.waveformViewer?.resize?.();
      });
    }
  }

  _renderPaneRestoreChips() {
    const container = $('statusbar-pane-chips');
    if (!container) return;
    const l = this.uiLayout;
    const chips = [];

    if (l.maximizedPane) {
      chips.push(
        `<button type="button" class="pane-restore-chip is-restore-max" data-restore-pane="unmaximize" title="Restore from maximized pane (Esc)">⤢ Restore</button>`
      );
    }
    if (l.hiddenFlow) {
      chips.push(
        `<button type="button" class="pane-restore-chip" data-restore-pane="flow" title="Show Flow Navigator">+ Flow</button>`
      );
    }
    if (l.hiddenSources) {
      chips.push(
        `<button type="button" class="pane-restore-chip" data-restore-pane="sources" title="Show Sources Pane">+ Sources</button>`
      );
    }
    if (l.hiddenProperties) {
      chips.push(
        `<button type="button" class="pane-restore-chip" data-restore-pane="properties" title="Show Properties Pane">+ Properties</button>`
      );
    }
    if (l.hiddenDock) {
      chips.push(
        `<button type="button" class="pane-restore-chip" data-restore-pane="dock" title="Show Bottom Dock">+ Dock</button>`
      );
    }

    container.innerHTML = chips.join('');
    container.querySelectorAll('[data-restore-pane]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-restore-pane');
        if (key === 'unmaximize') {
          this.uiLayout.maximizedPane = null;
          this._applyUiLayoutState({ persist: false, markCustom: false });
          return;
        }
        if (key === 'flow') this.uiLayout.hiddenFlow = false;
        else if (key === 'sources') this.uiLayout.hiddenSources = false;
        else if (key === 'properties') this.uiLayout.hiddenProperties = false;
        else if (key === 'dock') this.uiLayout.hiddenDock = false;
        this._applyUiLayoutState({ persist: true, markCustom: true });
      });
    });
  }

  _handlePaneAction(target, action) {
    if (!target || !action) return;
    if (action === 'minimize' || action === 'close') {
      if (this.uiLayout.maximizedPane === target) {
        this.uiLayout.maximizedPane = null;
      }
      if (target === 'flow') this.uiLayout.hiddenFlow = true;
      else if (target === 'sources') this.uiLayout.hiddenSources = true;
      else if (target === 'properties') this.uiLayout.hiddenProperties = true;
      else if (target === 'dock') this.uiLayout.hiddenDock = true;
      this._applyUiLayoutState({ persist: true, markCustom: true });
      this._setStatusHint(`Hidden ${target} pane — restore from status bar, View menu, or Layout → Default Layout.`);
    } else if (action === 'maximize') {
      const next = this.uiLayout.maximizedPane === target ? null : target;
      this.uiLayout.maximizedPane = next;
      if (next === 'sources') this.uiLayout.hiddenSources = false;
      else if (next === 'properties') this.uiLayout.hiddenProperties = false;
      else if (next === 'dock') this.uiLayout.hiddenDock = false;
      this._applyUiLayoutState({ persist: false, markCustom: false });
      this._setStatusHint(next ? `Maximized ${next} pane — press Esc or click ❐ to restore.` : 'Restored pane layout.');
    } else if (action === 'swap') {
      this.uiLayout.sourcesRight = !this.uiLayout.sourcesRight;
      this._applyUiLayoutState({ persist: true, markCustom: true });
      this._setStatusHint(
        this.uiLayout.sourcesRight
          ? 'Moved Sources / Properties column to right side.'
          : 'Moved Sources / Properties column to left side.'
      );
    }
  }

  togglePaneVisibility(paneKey) {
    if (paneKey === 'flow') this.uiLayout.hiddenFlow = !this.uiLayout.hiddenFlow;
    else if (paneKey === 'sources') this.uiLayout.hiddenSources = !this.uiLayout.hiddenSources;
    else if (paneKey === 'properties') this.uiLayout.hiddenProperties = !this.uiLayout.hiddenProperties;
    else if (paneKey === 'dock') this.uiLayout.hiddenDock = !this.uiLayout.hiddenDock;
    else if (paneKey === 'sourcesRight') this.uiLayout.sourcesRight = !this.uiLayout.sourcesRight;
    if (this.uiLayout.maximizedPane === paneKey) {
      this.uiLayout.maximizedPane = null;
    }
    this._applyUiLayoutState({ persist: true, markCustom: true });
  }

  _bindPaneControls() {
    document.querySelectorAll('[data-pane-target][data-pane-action]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = btn.getAttribute('data-pane-target');
        const action = btn.getAttribute('data-pane-action');
        this._handlePaneAction(target, action);
      });
    });
  }

  setLayoutPreset(preset) {
    const valid = ['default', 'io-planning', 'simulation', 'schematic', 'hardware'];
    const next = valid.includes(preset) ? preset : 'default';
    this.currentLayoutPreset = next;

    document.body?.setAttribute('data-layout', next);
    $('vivado-app')?.setAttribute('data-layout', next);
    const sel = $('layout-preset-select');
    if (sel) sel.value = next;

    if (next === 'default') {
      this.uiLayout = { ...DEFAULT_UI_LAYOUT, maximizedPane: null };
      try {
        localStorage.removeItem(UI_LAYOUT_STORAGE_KEY);
      } catch {
        /* ignore */
      }
      this._setLayoutCssVars(this.uiLayout);
      this._applyUiLayoutState({ persist: false, markCustom: false });
      requestAnimationFrame(() => this.virtualBoard?.fitBoardView?.());
      this._setStatusHint('Layout reset to Default Layout.');
      return;
    }

    // Named preset: clear transient maximize and let CSS [data-layout] preset sizes take effect
    this.uiLayout.maximizedPane = null;
    this._setLayoutCssVars(null);
    this._applyUiLayoutState({ persist: false, markCustom: false, skipInlineDims: true });

    if (next === 'io-planning') this.activateWorkspacePanel('panel-io-planning');
    else if (next === 'simulation') this.activateWorkspacePanel('panel-waveform');
    else if (next === 'schematic') this.activateWorkspacePanel('panel-schematic');
    else if (next === 'hardware') this.activateWorkspacePanel('panel-hardware');
    requestAnimationFrame(() => this.virtualBoard?.fitBoardView?.());
    this._setStatusHint(`Layout switched to: ${next}`);
  }

  /* --------------------------------------------------------------------------
   * Sub-Viewers Initialization
   * ------------------------------------------------------------------------ */
  _initSubViewers() {
    this.propertiesInspector = new VivadoPropertiesInspector({
      titleEl: $('properties-object-title'),
      contentEl: $('properties-content'),
      backBtnEl: $('btn-prop-back'),
      forwardBtnEl: $('btn-prop-forward'),
      optionsBtnEl: $('btn-prop-options'),
      onGoToSource: (info) => this._handleGoToSource(info),
      onFocusSchematic: (cellName) => this._focusCellInSchematic(cellName),
      onFocusDevice: (cellName) => this._focusCellInDevice(cellName),
    });

    const netlistMount = $('netlist-mount');
    if (netlistMount) {
      this.netlistTree = new VivadoNetlistTree(netlistMount, {
        onSelectCell: (cell) => {
          if (!cell) return;
          this._showProperties({
            kind: 'netlist_cell',
            name: cell.name || 'Cell',
            type: cell.type || 'Primitive Cell',
            properties: {
              Type: cell.type || '—',
              Module: cell.module || this.project?.topModule || '—',
              LOC: cell.loc || cell.placement?.loc || '—',
              BEL: cell.bel || cell.placement?.bel || '—',
              Source: cell.src || (cell.file ? `${cell.file}:${cell.line || 1}` : '—'),
              ...(cell.properties || {}),
            },
            parameters: cell.parameters,
            connections: cell.connections,
            meta: {
              file: cell.file,
              line: cell.line,
              cellName: cell.name,
              canFocusSchematic: true,
              canFocusDevice: Boolean(this.implComplete),
            },
          });
        },
        onSelectNet: (net) => {
          if (!net) return;
          this._showProperties({
            kind: 'netlist_net',
            name: net.name || 'Net',
            type: `Net (${net.width || 1}-bit)`,
            properties: {
              Name: net.name || '—',
              Width: `${net.width || 1} bit(s)`,
              Driver: net.driver || '—',
              Fanout: String(net.fanout ?? net.loads?.length ?? '—'),
              Source: net.src || '—',
              ...(net.properties || {}),
            },
            meta: {
              file: net.file,
              line: net.line,
              netName: net.name,
            },
          });
        },
        onSelectPort: (port) => {
          if (!port) return;
          this._showProperties({
            kind: 'netlist_port',
            name: port.name || 'Port',
            type: `Top Port (${port.direction || 'inout'})`,
            properties: {
              Direction: port.direction || '—',
              Width: `${port.width || 1} bit(s)`,
              PackagePin: port.pin || '—',
              IOStandard: port.iostandard || 'LVCMOS33',
              ...(port.properties || {}),
            },
            meta: {
              file: port.file,
              line: port.line,
              cellName: port.name,
              canFocusSchematic: true,
              canFocusDevice: Boolean(this.implComplete),
            },
          });
        },
        onGoToSource: (info) => this._handleGoToSource(info),
        onFocusSchematic: (cellName) => this._focusCellInSchematic(cellName),
        onFocusDevice: (cellName) => this._focusCellInDevice(cellName),
      });
    }

    const schematicMount = $('schematic-mount');
    if (schematicMount) {
      this.schematicViewer = new VivadoSchematicViewer(schematicMount, {
        onSelectObject: (obj) => this._showProperties(obj),
        onModeChange: (mode) => {
          this._updateContextBanner(mode === 'impl' ? 'implemented' : mode === 'xc7' ? 'synthesized' : 'elaborated');
        },
        onRequestImplPlacements: () => (this.implComplete ? (this.implResult?.cellPlacementsByName || {}) : null),
        onGoToSource: ({ file, line, cellName } = {}) => this._handleGoToSource({ file, line, cellName }),
        onHighlightInDevice: (cellName) => this._focusCellInDevice(cellName),
      });
    }

    const bdMount = $('block-design-mount');
    if (bdMount) {
      this.blockDesignStudio = new VivadoBlockDesignStudio(bdMount, {
        onSelectObject: (titleOrObj, rows, meta) => {
          if (typeof titleOrObj === 'string') {
            this._renderProperties(titleOrObj, Array.isArray(rows) ? rows : [], meta || {});
          } else if (titleOrObj) {
            this._showProperties(titleOrObj);
          }
        },
        onValidateResult: (res) => {
          const msgs = Array.isArray(res) ? res : (Array.isArray(res?.messages) ? res.messages : []);
          if (msgs.length) {
            this._setMessages([
              ...this.messages.filter((m) => !String(m.code || '').startsWith('BD ')),
              ...msgs,
            ]);
          }
          const errs = msgs.filter((m) => String(m.severity || '').toUpperCase() === 'ERROR').length;
          const warns = msgs.filter((m) => String(m.severity || '').toUpperCase() === 'WARNING').length;
          const passed = Array.isArray(res) ? errs === 0 : (res?.ok !== false && errs === 0);
          if (passed) {
            this._setStatusHint(`Block Design validation passed (${warns} warning(s)).`, 'ok');
            this.tclConsole?.print(`INFO: [BD 41-759] validate_bd_design passed (${warns} warning(s)).`, 'info');
          } else {
            this.activateDockPanel('dock-messages');
            this._setStatusHint(`Block Design validation found ${errs} error(s), ${warns} warning(s).`, 'warn');
            this.tclConsole?.print(`ERROR: [BD 41-758] validate_bd_design found ${errs} error(s). Check Messages.`, 'error');
          }
        },
        onGenerateWrapper: ({ bdName, wrapperPath, wrapperCode, wrapperContent, bdJsonPath, bdJsonText, bdJsonContent } = {}) => {
          if (!this.project) return;
          const safeBdName = bdName || `${this.project.name || 'design_1'}_bd`;
          const wPath = wrapperPath || `src/${safeBdName}_wrapper.v`;
          const jPath = bdJsonPath || `bd/${safeBdName}.bd.json`;
          const wText = typeof wrapperCode === 'string' ? wrapperCode : wrapperContent;
          const jText = typeof bdJsonText === 'string' ? bdJsonText : bdJsonContent;

          const upsert = (path, type, content) => {
            if (!path || typeof content !== 'string') return;
            const existing = this.project.files.find((f) => f.path === path);
            if (existing) {
              existing.content = content;
              existing.type = type;
              existing.dirty = true;
            } else {
              this.project.files.push({ path, type, content, dirty: true });
            }
          };

          if (typeof wText === 'string') upsert(wPath, 'verilog', wText);
          if (typeof jText === 'string') upsert(jPath, 'ip', jText);

          this._refreshStaticAnalysis();
          this._renderAllProjectViews();
          this.saveProjectToStorage();
          if (typeof wText === 'string') {
            this.openFileInEditor(wPath, 1);
          }
          this.tclConsole?.print(
            `INFO: [BD 41-1029] Generated HDL Wrapper "${wPath}"${typeof jText === 'string' ? ` and saved "${jPath}"` : ''}.`,
            'info'
          );
          this._setStatusHint(`Generated Block Design HDL wrapper: ${wPath}`, 'ok');
        },
        onOpenIpCatalog: () => this._openIpCatalog(),
        onOpenRtlNetlist: () => this.openSchematicFlow('rtl'),
        getProjectModules: () => this.analysis?.modules || [],
      });
    }

    const deviceMount = $('device-floorplan-mount');
    if (deviceMount) {
      this.deviceViewer = new VivadoDeviceFloorplanViewer(deviceMount, {
        onSelectSite: (site) => {
          if (!site) return;
          this._showProperties({
            kind: 'placed_site',
            name: site.cellName || site.name || site.loc || 'Site',
            type: `${site.cellType || site.siteType || 'Artix-7 Site'} (Placed)`,
            properties: {
              LOC: site.loc || '—',
              BEL: site.bel || '—',
              CLOCK_REGION: site.clockRegion || '—',
              BANK: site.bank ? `Bank ${site.bank}` : '—',
              PACKAGE_PIN: site.pin || '—',
              AUTO_PLACED: site.temporaryAutoPlaced ? 'Yes (Temporary - Add to .xdc)' : 'No (Constrained)',
              NETS: Array.isArray(site.nets) ? site.nets.slice(0, 6).join(', ') : (site.net || '—'),
            },
          });
        },
        onCrossProbeCell: async (site) => {
          const targetName = site?.cellName || site?.name;
          if (!targetName) return;
          await this.openSchematicFlow('impl');
          this.schematicViewer?.focusCellByName?.(targetName);
          this._setStatusHint(`Cross-probed "${targetName}" (${site.loc || ''}) in Implemented Schematic.`);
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

    const surferMount = $('surfer-waveform-mount');
    if (surferMount) {
      this.surferViewer = new SurferWaveformViewer(surferMount, {
        surferUrl: 'vendor/surfer/index.html',
        isDark: this._isDarkTheme(),
        onReady: () => {
          this.tclConsole?.print('INFO: [Waveform] Surfer WASM waveform viewer ready.', 'info');
        },
        onError: (msg) => {
          const text = typeof msg === 'string' ? msg : (msg?.message || String(msg || 'Unknown Surfer viewer error'));
          this.tclConsole?.print(`WARNING: [Waveform] Surfer viewer: ${text}`, 'warning');
        },
        onFallbackRequested: (reason) => {
          const detail = reason ? ` (${reason})` : '';
          this.tclConsole?.print(
            `WARNING: [Waveform] Surfer WASM fallback requested${detail} — switching to Vivado Classic viewer.`,
            'warning'
          );
          this._setStatusHint(`Surfer WASM unavailable${detail} — switched to Vivado Classic waveform viewer.`, 'warn');
          this.setWaveformMode('classic', { silent: true });
        },
      });
    }
    this.setWaveformMode(this.waveformMode, { silent: true });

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
        getState: () => {
          const targetInfo = this._getTargetPartInfo();
          return {
            project: this.project,
            synthesisResult: this.synthesisResult,
            implResult: this.implResult,
            topPorts: this._getTopPorts(),
            xdcText: this._getProjectXdcText(),
            part: targetInfo.part,
            boardName: targetInfo.boardName,
            files: this.project?.files || [],
          };
        },
        synth_design: async () => this.runSynthesisFlow({ switchToSchematic: false }),
        opt_design: async () => {
          const ok = await this.runImplementationFlow({ openDeviceView: false });
          return ok ? 'opt_design complete (impl_1)' : 'opt_design failed';
        },
        place_design: async () => {
          const ok = await this.runImplementationFlow({ openDeviceView: false });
          return ok ? 'place_design complete (impl_1)' : 'place_design failed';
        },
        phys_opt_design: async () => {
          const ok = await this.runImplementationFlow({ openDeviceView: false });
          return ok ? 'phys_opt_design complete (impl_1)' : 'phys_opt_design failed';
        },
        route_design: async () => {
          const ok = await this.runImplementationFlow({ openDeviceView: false });
          return ok ? 'route_design complete (impl_1)' : 'route_design failed';
        },
        launch_runs: async (args) => {
          const joined = Array.isArray(args) ? args.join(' ') : String(args || '');
          if (/impl_1/i.test(joined)) {
            await this.runImplementationFlow();
            if (/write_bitstream/i.test(joined)) await this.runGenerateBitstreamFlow();
          } else {
            await this.runSynthesisFlow({ switchToSchematic: false });
          }
        },
        open_run: async (args) => {
          const raw = Array.isArray(args)
            ? args.filter((a) => !String(a).startsWith('-')).join(' ')
            : (typeof args === 'object' && args?.run ? args.run : String(args || ''));
          if (/impl/i.test(raw)) {
            await this.openDesignToolFlow('impl', 'device');
            return 'Opened implemented design (impl_1)';
          }
          await this.openSchematicFlow('xc7');
          return 'Opened synthesized design (synth_1)';
        },
        onRunImplementation: async () => this.runImplementationFlow(),
        write_bitstream: async () => this.runGenerateBitstreamFlow(),
        launch_simulation: async () => this.runSimulationFlow(),
        run: async (args) => {
          const runTimeNs = this._parseTclSimTimeNs(args);
          await this.runSimulationFlow({ simMode: this.currentSimMode, runTimeNs });
          return runTimeNs ? `Simulation ran for ${runTimeNs} ns` : 'Simulation complete';
        },
        open_hw_manager: async () => this.openHardwareManagerFlow(),
        program_hw_devices: async () => this.programDeviceFlow(),
        run_hw_ila: async () => {
          if (typeof this.hwDebugStudio?.triggerImmediate === 'function') {
            this.hwDebugStudio.triggerImmediate();
            return 'INFO: [Labtools 27-3405] Triggered hw_ila_1 immediate capture.';
          }
          return 'WARNING: [Labtools 27-3401] hw_ila_1 is not armed. Open Hardware Manager -> ILA Debug Studio.';
        },
        refresh_hw_device: async () => {
          this._syncHardwareDebugState();
          const info = this._getTargetPartInfo();
          return `INFO: [Labtools 27-2302] Device ${info.device}_0 (${info.boardName}) refreshed successfully.`;
        },
        report_methodology: async () => {
          await this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'methodology');
          return this._formatMethodologySummary();
        },
        report_clock_interaction: async () => {
          await this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'clock-interaction');
          return this._formatClockInteractionSummary();
        },
        get_pins: (args) => this._getPinsList(args),
        get_clocks: (args) => this._getClocksList(args),
        all_inputs: () => {
          const ports = this._getTopPorts();
          return ports
            .filter((p) => /^(in|input|inout)$/i.test(String(p.direction || p.dir || '')))
            .map((p) => p.name);
        },
        all_outputs: () => {
          const ports = this._getTopPorts();
          return ports
            .filter((p) => /^(out|output|inout)$/i.test(String(p.direction || p.dir || '')))
            .map((p) => p.name);
        },
        all_registers: () => this._getRegistersList(),
        create_clock: (args, rawLine) => this._appendXdcConstraintFromTcl('create_clock', args, rawLine),
        set_false_path: (args, rawLine) => this._appendXdcConstraintFromTcl('set_false_path', args, rawLine),
        set_input_delay: (args, rawLine) => this._appendXdcConstraintFromTcl('set_input_delay', args, rawLine),
        set_output_delay: (args, rawLine) => this._appendXdcConstraintFromTcl('set_output_delay', args, rawLine),
        readFile: (filePath) => this._readProjectFileForTcl(filePath),
        source: (args) => {
          const targetPath = Array.isArray(args) ? args[0] : (typeof args === 'object' ? args?.path || args?.file : args);
          return this._readProjectFileForTcl(targetPath);
        },
        current_design: () => this.project?.topModule || '',
        current_project: () => this.project?.name || '',
        get_files: (args) => {
          const allPaths = (this.project?.files || []).map((f) => f.path);
          const pat = this._extractTclPatternArg(args);
          if (!pat || pat === '*') return allPaths;
          const re = this._globToRegex(pat);
          return allPaths.filter((p) => re.test(p) || re.test(p.split('/').pop()));
        },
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
        onConnectionChange: (connState) => {
          this._handleBoardConnectionChange(connState);
        },
        onUsbChange: (connected) => {
          this._handleBoardConnectionChange({ connected: Boolean(connected), ready: Boolean(connected) });
        },
        onProgramDevice: () => {
          this.programDeviceFlow();
        },
        onProgram: () => {
          this.programDeviceFlow();
        },
      });

      const mounts = this.virtualBoard.getPeripheralMounts?.() || this.virtualBoard.getMounts?.() || {};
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
          onToggleTcpBridge: (enable, port = 7777) => {
            return this._toggleSerialTcpBridge(enable, port);
          },
          onRequestBridgeStatus: () => {
            return this._fetchSerialBridgeStatus();
          },
          onExternalTxByte: (byteVal) => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN && this._serialBridgeRunning) {
              const dataBase64 = btoa(String.fromCharCode(Number(byteVal) & 0xff));
              this.ws.send(JSON.stringify({ type: 'uart-tx', dataBase64 }));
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
      if (mounts.debugStudioMount) {
        this.hwDebugStudio = new VivadoHardwareDebugStudio(mounts.debugStudioMount, {
          onArmIla: (cfg) => {
            this.tclConsole?.print(
              `INFO: [Labtools 27-3403] Armed hw_ila_1 (${cfg?.probes?.length || 0} probe(s), trigger: ${cfg?.triggerSignal || 'immediate'}).`,
              'info'
            );
          },
          onOpenIlaInSurfer: (vcdText, name) => {
            this._openIlaCaptureInWaveform(vcdText, name);
          },
          onDriveVioProbe: (name, val) => {
            this.jitSim?.setVioProbeValue?.(name, val);
          },
          onXadcChange: (ch, v) => {
            this.jitSim?.setXadcVoltage?.(ch, v);
          },
          onProgramQspi: () => {
            this._programQspiFlash();
          },
          onEraseQspi: () => {
            this._eraseQspiFlash();
          },
          onSendPs2Key: (scancode, label) => {
            this.jitSim?.sendPs2Scancode?.(scancode);
            const hex = '0x' + (Number(scancode) & 0xff).toString(16).toUpperCase().padStart(2, '0');
            this.tclConsole?.print(
              `INFO: [USB-HID PS/2] Queued scancode ${hex}${label ? ` (${label})` : ''} on C17/B17.`,
              'info'
            );
          },
          onBuildRealBit: () => {
            this.buildPhysicalBitstreamFlow();
          },
          onFlashRealBoard: () => {
            this.flashPhysicalBoardFlow();
          },
        });
      }
      if (mounts.virtualPmodMount) {
        this.virtualPmodRack = new VirtualPmodRack(mounts.virtualPmodMount, {
          onSetPmodInputBit: (header, bitIndex, val) => {
            this.jitSim?.setPmodInput?.(header, bitIndex, val);
          },
          onAudioActivity: () => {},
        });
      }
      if (mounts.breadboardMount) {
        this.breadboardStudio = new VirtualBreadboardStudio(mounts.breadboardMount, {
          onInteractionStateChange: (busy) => this.virtualBoard?.setInteractionBusy?.(busy),
          onAttachCycleHook: (fnOrNull) => {
            this._activeBreadboardCycleHook = typeof fnOrNull === 'function' ? fnOrNull : null;
            this.jitSim?.setPmodCycleCallback?.(this._activeBreadboardCycleHook);
          },
          onSetPmodInputBit: (header, bit, val) => {
            this.jitSim?.setPmodInput?.(header, bit, val);
          },
          onSwitchToggle: (idx) => this.virtualBoard?.toggleSwitch?.(idx),
          onButtonChange: (role, pressed) => this.virtualBoard?.setButtonInteractive?.(role, pressed),
          onUsbToggle: () => this.virtualBoard?.toggleUsbCable?.(),
          onCircuitChange: (solution) => {
            if (!solution) return;
            const shorts = Array.isArray(solution.shorts) ? solution.shorts : [];
            const ercErrors = Array.isArray(solution.ercErrors)
              ? solution.ercErrors
              : Array.isArray(solution.errors)
                ? solution.errors
                : [];
            const hasShort = Boolean(
              solution.hasShortCircuit || solution.shortCircuit || solution.hasShort || shorts.length > 0
            );
            if (hasShort) {
              const detail =
                shorts[0]?.message ||
                ercErrors[0]?.message ||
                shorts[0]?.detail ||
                (typeof shorts[0] === 'string' ? shorts[0] : 'VCC-to-GND or bus contention detected');
              this._setStatusHint(`Breadboard Short Circuit: ${detail}`, 'warn');
            } else if (ercErrors.length > 0) {
              const firstErr =
                ercErrors[0]?.message ||
                ercErrors[0]?.detail ||
                (typeof ercErrors[0] === 'string' ? ercErrors[0] : `${ercErrors.length} ERC error(s)`);
              this._setStatusHint(`Breadboard ERC: ${firstErr}`, 'warn');
            } else if (solution.wireCount > 0) {
              this._setStatusHint(`Breadboard ERC OK (${solution.wireCount} wires verified)`, 'ok');
            } else {
              this._setStatusHint('Breadboard ready (0 wires)', '');
            }
          },
          onSaveAsExample: (layoutSnap) => {
            this._saveCurrentDesignAndBreadboardAsExample(layoutSnap);
          },
          onLog: (msg, level) => {
            this.tclConsole?.print?.(
              msg,
              level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'info'
            );
          },
        });
      }

      if (typeof this.virtualBoard.attachPeripherals === 'function') {
        this.virtualBoard.attachPeripherals({
          vgaMonitor: this.vgaMonitor,
          uartTerminal: this.uartTerminal,
          pmodInspector: this.pmodInspector,
          debugStudio: this.hwDebugStudio,
          virtualPmods: this.virtualPmodRack,
          breadboard: this.breadboardStudio,
        });
      }

      this.breadboardStudio?.ingestSnapshot?.({}, this.virtualBoard?._getHwStateForBreadboard?.());
      this._syncHardwareDebugState();
    }
  }

  _applyProjectBreadboardLayout(proj) {
    if (!proj || !this.breadboardStudio) return;
    try {
      if (proj.breadboardState && typeof proj.breadboardState === 'object') {
        this.breadboardStudio.importLayoutSnapshot?.(
          proj.breadboardState,
          `Loaded saved breadboard layout for "${proj.name}"`
        );
      } else if (proj.breadboardPreset) {
        this.breadboardStudio.applyPreset?.(proj.breadboardPreset);
      }
    } catch {
      // Non-fatal
    }
  }

  async _saveCurrentDesignAndBreadboardAsExample(layoutSnap) {
    if (!this.project) return;
    const baseName = `${this.project.name || 'basys3_design'}_wired`;
    const wireCount = layoutSnap?.circuit?.wires?.length ?? 0;
    const customId = `custom_example_${Date.now()}`;
    const title = `${DEMO_PROJECTS.length + 1}. ${baseName} (${wireCount} Wires Saved)`;
    const snapshotCopy = layoutSnap ? JSON.parse(JSON.stringify(layoutSnap)) : null;

    const newExample = {
      id: customId,
      name: baseName,
      title,
      category: 'Saved Examples',
      description: `Saved snapshot of "${this.project.name}" (${this.project.topModule}) with ${wireCount} Breadboard wires and component positions.`,
      topModule: this.project.topModule,
      simTop: this.project.simTop || null,
      recommendedTurbo: Boolean(this.project.recommendedTurbo),
      breadboardState: snapshotCopy,
      files: (this.project.files || []).map((f) => ({ ...f })),
    };

    DEMO_PROJECTS.push(newExample);

    const sel = $('demo-project-select');
    if (sel) {
      const opt = document.createElement('option');
      opt.value = newExample.id;
      opt.textContent = newExample.title;
      sel.appendChild(opt);
      sel.value = newExample.id;
    }

    try {
      await this.projectStore?.createProject?.({
        name: baseName,
        title,
        description: newExample.description,
        topModule: newExample.topModule,
        simTop: newExample.simTop,
        recommendedTurbo: newExample.recommendedTurbo,
        breadboardState: snapshotCopy,
        files: newExample.files,
      });
    } catch {
      // Non-fatal in static mode
    }

    this._setStatusHint(`Saved "${title}" into Example Projects (${wireCount} wires + ${newExample.files.length} files).`, 'ok');
    this.tclConsole?.print?.(
      `INFO: [Example] Saved "${title}" with full Verilog/XDC code & ${wireCount}-wire Breadboard layout into Example Projects.`,
      'info'
    );
  }

  /* --------------------------------------------------------------------------
   * Dual Waveform Viewer Mode (Surfer WASM + Vivado Classic) & Engine Helpers
   * ------------------------------------------------------------------------ */
  _formatSimEngineLabel(engine) {
    const raw = String(engine || '').trim().toLowerCase();
    if (raw === 'native-iverilog' || raw === 'iverilog-native' || raw === 'native') {
      return 'Icarus Verilog (Native)';
    }
    if (raw === 'iverilog-wasm' || raw === 'wasm-iverilog' || raw === 'wasm') {
      return 'Icarus Verilog (WASM)';
    }
    if (raw === 'builtin-behavioral-js' || raw === 'builtin-js' || raw === 'js') {
      return 'Built-in JS';
    }
    return engine ? String(engine) : 'Icarus Verilog';
  }

  _updateWaveformEngineBadge(text, state = 'neutral') {
    const badge = $('wf-engine-badge');
    if (!badge) return;
    badge.textContent = text;
    badge.title = text;
    badge.classList.remove('is-ok', 'is-running', 'is-warn', 'is-err');
    if (state && state !== 'neutral') {
      badge.classList.add(`is-${state}`);
    }
  }

  _loadVcdIntoSurfer(simRes) {
    if (!this.surferViewer || !simRes?.vcdText) return;
    const topScope = simRes.simTop || this.project?.simTop || '';
    const scopes = Array.isArray(simRes.waveform?.scopes) ? simRes.waveform.scopes : undefined;
    const baseName = simRes.simTop || this.project?.simTop || this.project?.name || 'sim';
    const filename = `${baseName}.vcd`;
    this._surferLoadedVcdRef = simRes.vcdText;
    this.surferViewer.loadVcd(simRes.vcdText, {
      topScope,
      scopes,
      filename,
      isDark: this._isDarkTheme(),
    });
  }

  setWaveformMode(mode, { silent = false } = {}) {
    const next = mode === 'classic' ? 'classic' : 'surfer';
    this.waveformMode = next;

    const surferBtn = $('btn-wf-mode-surfer');
    const classicBtn = $('btn-wf-mode-classic');
    const surferMount = $('surfer-waveform-mount');
    const classicMount = $('waveform-mount');

    surferBtn?.classList.toggle('active', next === 'surfer');
    surferBtn?.setAttribute('aria-pressed', next === 'surfer' ? 'true' : 'false');
    classicBtn?.classList.toggle('active', next === 'classic');
    classicBtn?.setAttribute('aria-pressed', next === 'classic' ? 'true' : 'false');

    if (surferMount) {
      surferMount.hidden = next !== 'surfer';
      surferMount.classList.toggle('active', next === 'surfer');
    }
    if (classicMount) {
      classicMount.hidden = next !== 'classic';
      classicMount.classList.toggle('active', next === 'classic');
    }

    if (next === 'surfer') {
      this.surferViewer?.setTheme?.(this._isDarkTheme());
      if (this.simResult?.vcdText && this._surferLoadedVcdRef !== this.simResult.vcdText) {
        this._loadVcdIntoSurfer(this.simResult);
      }
      requestAnimationFrame(() => this.surferViewer?.resize?.());
    } else {
      requestAnimationFrame(() => this.waveformViewer?.resize?.());
    }

    if (!silent) {
      this._setStatusHint(
        next === 'surfer'
          ? 'Waveform Viewer switched to Surfer WASM.'
          : 'Waveform Viewer switched to Vivado Classic.'
      );
    }
  }

  _downloadCurrentVcd() {
    if (!this.simResult?.vcdText) {
      this.tclConsole?.print('WARNING: [Waveform] Run Behavioral Simulation first before downloading .vcd.', 'warning');
      this._setStatusHint('Run Simulation first to generate a .vcd waveform file.', 'warn');
      return;
    }
    const baseName = this.simResult.simTop || this.project?.simTop || this.project?.name || 'sim';
    const filename = `${baseName}.vcd`;
    if (this.waveformMode === 'surfer' && typeof this.surferViewer?.downloadVcd === 'function') {
      this.surferViewer.downloadVcd(filename);
    } else {
      downloadTextFile(filename, this.simResult.vcdText, 'text/plain;charset=utf-8');
    }
    this.tclConsole?.print(`INFO: [Export] Downloaded IEEE-1364 waveform "${filename}".`, 'info');
    this._setStatusHint(`Downloaded waveform file: ${filename}`);
  }

  /* --------------------------------------------------------------------------
   * Sources | Netlist Switcher & Cross-Probing Helpers
   * ------------------------------------------------------------------------ */
  setLeftSidebarTab(tab = 'sources') {
    const next = tab === 'netlist' ? 'netlist' : 'sources';
    this.leftSidebarTab = next;

    document.querySelectorAll('#sources-pane [data-sidebar-tab]').forEach((btn) => {
      const isMatch = btn.getAttribute('data-sidebar-tab') === next;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });

    const srcWrap = $('sources-view-wrap');
    const netMount = $('netlist-mount');
    if (srcWrap) {
      srcWrap.classList.toggle('active', next === 'sources');
      srcWrap.hidden = next !== 'sources';
    }
    if (netMount) {
      netMount.classList.toggle('active', next === 'netlist');
      netMount.hidden = next !== 'netlist';
    }
  }

  _syncNetlistTree() {
    if (!this.netlistTree) return;
    if (!this.synthesisResult?.ok) {
      this.netlistTree.clear?.();
      return;
    }
    this.netlistTree.setNetlist?.({
      rtlJson: this.synthesisResult.rtlJson,
      xc7Json: this.synthesisResult.xc7Json,
      topModule: this.synthesisResult.topModule || this.project?.topModule,
      stage: this.implComplete ? 'impl' : 'synth',
      implResult: this.implComplete ? this.implResult : null,
      topPorts: this._getTopPorts(),
    });
  }

  _syncSimEngineFromSettings() {
    const engine = this.project?.settings?.simulation?.engine;
    if (!engine) return;
    this.simEnginePref = engine;
    const sel = $('sim-engine-select');
    if (sel) sel.value = engine;
  }

  _handleGoToSource({ file, line, cellName } = {}) {
    if (!this.project) return;
    if (file) {
      const normalized = String(file).replace(/\\/g, '/').replace(/^\.\//, '');
      const base = normalized.split('/').pop();
      const match = this.project.files.find(
        (f) => f.path === normalized || f.path.endsWith('/' + normalized) || f.path.split('/').pop() === base
      );
      if (match) {
        this.openFileInEditor(match.path, Math.max(1, Number(line) || 1));
        this._setStatusHint(`Cross-probed source: ${match.path}:${Math.max(1, Number(line) || 1)}`);
        return;
      }
    }
    if (cellName) {
      const cleanSym = String(cellName).replace(/^\$/, '').split(/[.[\]/$]/).filter(Boolean).pop() || cellName;
      if (this._goToSymbolDefinition(cleanSym)) return;
    }
    const topFile = this.analysis?.modules?.find((m) => m.name === this.project.topModule)?.file
      || this.project.files.find((f) => getFileCategory(f) === 'verilog')?.path;
    if (topFile) {
      this.openFileInEditor(topFile, Math.max(1, Number(line) || 1));
    }
  }

  async _focusCellInSchematic(cellName) {
    if (!cellName) return;
    const mode = this.implComplete ? 'impl' : this.synthesisResult?.ok ? 'xc7' : 'rtl';
    await this.openSchematicFlow(mode);
    this.schematicViewer?.focusCellByName?.(cellName);
    this._setStatusHint(`Focused "${cellName}" in Schematic Viewer.`);
  }

  async _focusCellInDevice(cellName) {
    if (!cellName) return;
    if (!this.implComplete || !this.implResult) {
      const ok = await this.runImplementationFlow({ openDeviceView: false });
      if (!ok) return;
    }
    this.activateWorkspacePanel('panel-device');
    this._updateContextBanner('implemented');
    if (this.implResult) {
      this.deviceViewer?.setImplementationResult?.(this.implResult);
    }
    requestAnimationFrame(() => {
      const hit = this.deviceViewer?.focusCell?.(cellName);
      if (hit) {
        this._setStatusHint(`Highlighted placed cell "${cellName}" on Artix-7 Device Floorplan.`, 'ok');
      } else {
        this.deviceViewer?.fitView?.();
        this._setStatusHint(`Opened Device Floorplan ("${cellName}" not mapped to a discrete site).`, 'warn');
      }
    });
  }

  /* --------------------------------------------------------------------------
   * Multi-File Vivado Code Editor (VivadoCodeEditor — Syntax, Folding, Find)
   * ------------------------------------------------------------------------ */
  _detectEditorLanguage(file) {
    if (!file) return 'verilog';
    const lower = String(file.path || '').toLowerCase();
    if (file.type === 'xdc' || lower.endsWith('.xdc')) return 'xdc';
    if (lower.endsWith('.sv') || lower.endsWith('.svh')) return 'systemverilog';
    if (lower.endsWith('.json') || lower.endsWith('.xci')) return 'json';
    return 'verilog';
  }

  _collectProjectSymbols() {
    const out = new Set();
    if (!this.project) return [];
    for (const m of (this.analysis?.modules || [])) {
      if (m.name) out.add(m.name);
      for (const p of (m.ports || [])) {
        if (p.name) out.add(p.name);
      }
    }
    const declRe = /\b(?:module|parameter|localparam|wire|reg|logic|integer|input|output|inout|task|function)\b(?:\s+(?:wire|reg|logic|signed|unsigned))?(?:\s*\[[^\]]+\])?\s+([A-Za-z_][A-Za-z0-9_$]*)/g;
    for (const f of (this.project.files || [])) {
      if (getFileCategory(f) === 'xdc') continue;
      let m;
      declRe.lastIndex = 0;
      while ((m = declRe.exec(f.content || '')) !== null) {
        if (m[1]) out.add(m[1]);
      }
    }
    return Array.from(out);
  }

  _getWordAtEditorCursor() {
    const ta = this.editorTextarea;
    if (!ta) return '';
    const text = ta.value || '';
    const pos = ta.selectionStart ?? 0;
    const isId = (ch) => /[A-Za-z0-9_$]/.test(ch || '');
    let start = pos;
    let end = pos;
    while (start > 0 && isId(text[start - 1])) start--;
    while (end < text.length && isId(text[end])) end++;
    return text.slice(start, end).trim();
  }

  _goToSymbolDefinition(symbolName) {
    const sym = String(symbolName || '').trim();
    if (!sym || !this.project) return false;
    const esc = sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const files = (this.project.files || []).filter((f) => {
      const cat = getFileCategory(f);
      return cat === 'verilog' || cat === 'sim';
    });
    // Prioritize active file for local signals, while checking all files for modules
    const ordered = files.slice().sort((a, b) => {
      if (a.path === this.activeFilePath) return -1;
      if (b.path === this.activeFilePath) return 1;
      return 0;
    });

    const modRe = new RegExp(`^\\s*module\\s+${esc}\\b`);
    const declRe = new RegExp(`\\b(?:parameter|localparam|task|function|reg|wire|logic|integer|input|output|inout)\\b[^;\\n]*\\b${esc}\\b`);

    // Pass 1: exact module definition across all files
    for (const f of ordered) {
      const lines = (f.content || '').split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (modRe.test(lines[i])) {
          this.openFileInEditor(f.path, i + 1);
          this._setStatusHint(`Go to Definition: module "${sym}" (${f.path}:${i + 1})`, 'ok');
          return true;
        }
      }
    }

    // Pass 2: reg/wire/logic/parameter/localparam/task/function/port declaration
    for (const f of ordered) {
      const lines = (f.content || '').split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (declRe.test(lines[i])) {
          this.openFileInEditor(f.path, i + 1);
          this._setStatusHint(`Go to Definition: "${sym}" (${f.path}:${i + 1})`, 'ok');
          return true;
        }
      }
    }

    this._setStatusHint(`No definition found for symbol "${sym}" in project sources.`, 'warn');
    return false;
  }

  _initEditorWidget() {
    const mount = $('code-editor-mount');
    if (!mount) return;
    mount.innerHTML = '';

    this.codeEditor = new VivadoCodeEditor(mount, {
      onChange: (value) => {
        const file = this._getActiveFile();
        if (file) {
          file.content = value;
          file.dirty = true;
          const cat = getFileCategory(file);
          if (cat === 'verilog' || cat === 'xdc') {
            this._markRunsOutOfDate();
          }
          this._renderEditorTabs();
          this._scheduleLightweightAnalysis();
        }
      },
      onCursorChange: ({ line, col } = {}) => {
        const status = $('editor-cursor-status');
        if (status && line && col) status.textContent = `Ln ${line}, Col ${col}`;
      },
      onGoToDefinition: (symbolName) => this._goToSymbolDefinition(symbolName),
      onSave: () => this.saveProjectToStorage(),
      getProjectSymbols: () => this._collectProjectSymbols(),
      fontSize: this.editorSettings.fontSize,
      tabSize: this.editorSettings.tabSize,
      wordWrap: this.editorSettings.wordWrap,
      autocompleteEnabled: this.editorSettings.autocompleteEnabled,
    });

    this.editorTextarea = this.codeEditor.getTextarea?.() || mount.querySelector('textarea') || null;
    this.editorGutter = null;

    const fontSel = $('editor-font-size');
    if (fontSel) {
      fontSel.value = String(this.editorSettings.fontSize || 13);
      fontSel.addEventListener('change', () => {
        const px = Math.max(12, Math.min(18, Number(fontSel.value) || 13));
        this.editorSettings.fontSize = px;
        this._saveEditorSettings();
        this.codeEditor?.setFontSize?.(px);
      });
    }

    $('btn-editor-add-file')?.addEventListener('click', () => this._openAddSourceModal('create'));
    $('btn-editor-lint')?.addEventListener('click', () => this.runLinterFlow());
    $('btn-editor-find')?.addEventListener('click', () => this.codeEditor?.openFind?.({ replace: false }));
    $('btn-editor-replace')?.addEventListener('click', () => this.codeEditor?.openFind?.({ replace: true }));
    $('btn-editor-fold')?.addEventListener('click', () => this.codeEditor?.foldAll?.());
    $('btn-editor-unfold')?.addEventListener('click', () => this.codeEditor?.unfoldAll?.());
  }

  _updateLineNumbers() {
    // Maintained internally by VivadoCodeEditor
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
    if (this.project && this.project.id !== demo.id) {
      this._saveProjectRunCache(this.project);
    }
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
    if (!this.project.breadboardState && demo.breadboardState) {
      this.project.breadboardState = JSON.parse(JSON.stringify(demo.breadboardState));
    }
    if (!this.project.breadboardPreset && demo.breadboardPreset) {
      this.project.breadboardPreset = demo.breadboardPreset;
    }
    this.project.settings = getDefaultProjectSettings(this.project);
    this._syncSimEngineFromSettings();
    const sel = $('demo-project-select');
    if (sel) sel.value = demo.id;

    // Pause running simulation cleanly when changing project
    this.virtualBoard?.pause?.();
    this.virtualBoard?.setBitfileLoaded?.(false, '');
    this.virtualBoard?.attachSimulator?.(null);
    this.vgaMonitor?.reset?.();
    this.uartTerminal?.clearScreen?.();
    this._terminateHardwareSimulator();
    this.hwDebugStudio?.setSimulator?.(null);
    this._syncBreadboardSimulator(null);
    this.synthesisResult = null;
    this.implResult = null;
    this.implComplete = false;
    this.bitstreamReady = false;
    this.pendingBitstream = false;
    this.simResult = null;
    this._surferLoadedVcdRef = null;
    this.surferViewer?.clear?.();
    this.waveformViewer?.clear?.();
    this._updateWaveformEngineBadge('Engine: Icarus Verilog', 'neutral');
    this.runOutOfDate = false;
    this.messages = [];
    this.timingSnapshots = [];
    this.activeTimingSnapshotId = null;
    this._resetClosableDockTabs();
    this.deviceViewer?.setImplementationResult?.(null);
    this.schematicViewer?.setImplPlacements?.(null, { autoRenderIfActive: false });
    this.netlistTree?.clear?.();
    this.propertiesInspector?.resetHistory?.();
    this.bannerMode = 'project';
    this._lastAutoTopKey = '';
    this._lastAutoSimTopKey = '';
    this.collapsedInstances.clear();
    this.selectedInstanceKey = null;

    // Open primary Verilog file + basys3.xdc in tabs
    const primaryV = this.project.files.find((f) => getFileCategory(f) === 'verilog') || this.project.files[0];
    const xdcFile = this.project.files.find((f) => getFileCategory(f) === 'xdc');
    this.openTabs = [];
    if (primaryV) this.openTabs.push(primaryV.path);
    if (xdcFile && xdcFile.path !== primaryV?.path) this.openTabs.push(xdcFile.path);
    this.activeFilePath = primaryV?.path || null;
    this.selectedSourcePath = this.activeFilePath;

    this._refreshStaticAnalysis();
    const restored = this._restoreProjectRunCache(this.project);
    this._renderAllProjectViews();
    this._renderDefaultTargetPartProperties();
    this._renderEditorContent();
    this._renderBlockDesignCanvas();
    this._applyProjectBreadboardLayout(this.project);
    this._syncHardwareDebugState();
    if (!restored) {
      this._updateTopStatusBadge('Ready', 'neutral');
    }
    this._updateContextBanner('project');

    this.tclConsole?.print(
      `INFO: [Project] Loaded "${this.project.title}" (top: ${this.project.topModule}, sim: ${this.project.simTop}, ${this.project.files.length} files).`,
      'info'
    );
  }

  async saveProjectToStorage() {
    if (!this.project) return;
    this.project.files.forEach((f) => (f.dirty = false));
    try {
      localStorage.setItem(STORAGE_KEY_PREFIX + this.project.id, JSON.stringify(this.project));
    } catch {
      /* ignore quota */
    }
    try {
      await this.projectStore.saveProject(this.project);
      this._refreshStartPageProjects();
    } catch {
      /* graceful fallback to localStorage */
    }
    this._renderEditorTabs();
    const info = this.projectStore.getStorageInfo();
    this._setStatusHint(`Project "${this.project.name}" saved (${info.mode === 'disk' ? 'projects/ disk' : info.mode === 'linked-folder' ? `folder ${info.linkedDirName}` : 'IndexedDB'}).`);
    this.tclConsole?.print(`INFO: [Project] Saved "${this.project.name}" to workspace storage (${info.storageDir}).`, 'info');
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
    if (this.activeFilePath === xdc.path) {
      if (this.codeEditor?.setValue) {
        this.codeEditor.setValue(newText, { filePath: xdc.path, language: 'xdc', preserveScroll: true });
      } else if (this.editorTextarea) {
        this.editorTextarea.value = newText;
      }
    }
    this._markRunsOutOfDate();
    this._renderSourcesTree();
    this._renderEditorTabs();
  }

  _getTopPorts() {
    if (this.synthesisResult?.topPorts?.length) return this.synthesisResult.topPorts;
    const mod = this.analysis?.modules?.find((m) => m.name === this.project?.topModule)
      || this.analysis?.modules?.[0];
    return mod?.ports || [];
  }

  _syncProjectTopModules({ log = true } = {}) {
    if (!this.project) return;
    const designFiles = this.project.files.filter((f) => getFileCategory(f) === 'verilog');
    try {
      this.analysis = analyzeVerilogSources(designFiles);
    } catch {
      this.analysis = { modules: [], topModule: this.project.topModule || '', hierarchy: {} };
    }

    // Auto-sync Top Module if missing from analyzed design modules
    const designMods = this.analysis?.modules || [];
    const currentTopExists = Boolean(
      this.project.topModule &&
      designMods.some((m) => m.name === this.project.topModule)
    );
    const detectedTop = this.analysis?.topModule || designMods[0]?.name || '';
    if (!currentTopExists && detectedTop) {
      this.project.topModule = detectedTop;
      const topKey = `${this.project.id || this.project.name}:${detectedTop}`;
      if (log && this._lastAutoTopKey !== topKey) {
        this._lastAutoTopKey = topKey;
        this.tclConsole?.print(
          `INFO: [Project] Auto-detected Top Module = "${this.project.topModule}".`,
          'info'
        );
      }
    }

    // Auto-sync Sim Top if missing from simulation sources
    const simFiles = this.project.files.filter((f) => getFileCategory(f) === 'sim');
    const simModuleNames = [];
    for (const sf of simFiles) {
      for (const name of extractAllModuleNames(sf.content)) {
        if (!simModuleNames.includes(name)) simModuleNames.push(name);
      }
    }
    const currentSimTopExists = Boolean(
      this.project.simTop &&
      simModuleNames.includes(this.project.simTop)
    );
    if (!currentSimTopExists && simModuleNames.length > 0) {
      this.project.simTop = simModuleNames[0];
      const simKey = `${this.project.id || this.project.name}:${this.project.simTop}`;
      if (log && this._lastAutoSimTopKey !== simKey) {
        this._lastAutoSimTopKey = simKey;
        this.tclConsole?.print(
          `INFO: [Project] Auto-detected Simulation Top = "${this.project.simTop}".`,
          'info'
        );
      }
    }
  }

  _refreshStaticAnalysis() {
    if (!this.project) return;
    this._syncProjectTopModules({ log: true });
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
    this.selectedSourcePath = filePath;
    this.activateWorkspacePanel('panel-editor');
    this._renderEditorTabs();
    this._renderEditorContent();
    this._renderSourcesTree();

    if (lineNumber) {
      if (typeof this.codeEditor?.goToLine === 'function') {
        this.codeEditor.goToLine(lineNumber, 1);
      } else if (this.editorTextarea) {
        const lines = file.content.split('\n');
        const targetIdx = Math.max(0, Math.min(lines.length - 1, lineNumber - 1));
        let offset = 0;
        for (let i = 0; i < targetIdx; i++) offset += lines[i].length + 1;
        this.editorTextarea.focus();
        this.editorTextarea.setSelectionRange(offset, offset + (lines[targetIdx]?.length || 0));
        const approxLineHeight = 20;
        this.editorTextarea.scrollTop = Math.max(0, targetIdx * approxLineHeight - 120);
      }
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
    if (this.codeEditor?.setValue) {
      this.codeEditor.setValue(file ? file.content : '', {
        filePath: file?.path || '',
        language: this._detectEditorLanguage(file),
        preserveScroll: false,
      });
      this.codeEditor.setDiagnostics?.(this.messages, this.activeFilePath);
    } else if (this.editorTextarea) {
      this.editorTextarea.value = file ? file.content : '';
    }
  }

  /* --------------------------------------------------------------------------
   * Multi-Board Artix-7 Target Info & Tcl Engine Helpers
   * ------------------------------------------------------------------------ */
  _getTargetPartInfo(proj = this.project) {
    const rawPart = String(
      proj?.part || proj?.settings?.general?.targetPart || BASYS3_PART.part
    ).trim() || BASYS3_PART.part;

    const catalog = Array.isArray(projectStoreMod?.ARTIX7_TARGET_CATALOG)
      ? projectStoreMod.ARTIX7_TARGET_CATALOG
      : [];
    const byId = typeof projectStoreMod?.getTargetBoardById === 'function'
      ? (projectStoreMod.getTargetBoardById(proj?.boardId || proj?.boardPart || rawPart) || null)
      : null;
    const catMatch = byId || catalog.find((entry) => {
      if (!entry) return false;
      const pMatch = entry.part && entry.part.toLowerCase() === rawPart.toLowerCase();
      const bMatch = proj?.boardPart && entry.boardPart && entry.boardPart.toLowerCase() === String(proj.boardPart).toLowerCase();
      const nMatch = proj?.boardName && entry.boardName && entry.boardName.toLowerCase() === String(proj.boardName).toLowerCase();
      return bMatch || nMatch || pMatch;
    }) || null;

    const partLower = rawPart.toLowerCase();
    const dieMatch = /^(xc7a\d+t)/i.exec(partLower);
    const dieKey = dieMatch ? dieMatch[1].toLowerCase() : 'xc7a35t';
    const dieRes = ARTIX7_DIE_RESOURCES[dieKey] || {
      maxLut: BASYS3_PART.maxLut,
      maxFf: BASYS3_PART.maxFf,
      maxBram: BASYS3_PART.maxBram,
      maxDsp: BASYS3_PART.maxDsp,
      maxIo: BASYS3_PART.maxIo,
    };

    const pkgMatch = /^xc7a\d+ti?([a-z]{3}\d+)/i.exec(partLower);
    const spdMatch = /(-[0-9]+[a-z]*)$/i.exec(rawPart);
    const pkg = catMatch?.package || (pkgMatch ? pkgMatch[1] : BASYS3_PART.package || 'cpg236');
    const speed = catMatch?.speed || (spdMatch ? spdMatch[1] : '-1');

    const isDefaultBasys3 = partLower === BASYS3_PART.part.toLowerCase() && !proj?.boardName;
    const boardName = proj?.boardName || catMatch?.boardName || catMatch?.name || (isDefaultBasys3 ? 'Digilent Basys 3' : `Artix-7 (${rawPart})`);
    const boardPart = proj?.boardPart || catMatch?.boardPart || (isDefaultBasys3 ? 'digilentinc.com:basys3:part0:1.2' : `xilinx.com:${dieKey}:part0:1.0`);
    const shortBoard = boardName
      .replace(/^Digilent\s+/i, '')
      .replace(/^AMD\s+/i, '')
      .replace(/^Xilinx\s+/i, '');

    return {
      part: rawPart,
      device: dieKey,
      family: catMatch?.family || 'Artix-7',
      package: pkg,
      speed,
      boardName,
      boardPart,
      shortBoard,
      clockMhz: Number(catMatch?.clockMhz) || 100,
      clockPin: catMatch?.clockPin || (isDefaultBasys3 || /basys\s*3/i.test(boardName) ? 'W5' : 'E3'),
      maxLut: Number(catMatch?.maxLut ?? catMatch?.luts) || dieRes.maxLut,
      maxFf: Number(catMatch?.maxFf ?? catMatch?.ffs) || dieRes.maxFf,
      maxBram: Number(catMatch?.maxBram ?? catMatch?.bram) || dieRes.maxBram,
      maxDsp: Number(catMatch?.maxDsp ?? catMatch?.dsp) || dieRes.maxDsp,
      maxIo: Number(catMatch?.maxIo ?? catMatch?.io) || dieRes.maxIo,
    };
  }

  _updateTargetPartDisplay() {
    const info = this._getTargetPartInfo();
    const pill = $('top-part-pill') || document.querySelector('.window-part-pill');
    if (pill) {
      pill.textContent = `${info.part} • ${info.shortBoard}`;
      pill.title = `Target FPGA Part: ${info.boardName} (${info.part})`;
    }
    const bannerBoard = $('banner-board-tag') || document.querySelector('.banner-board-tag');
    if (bannerBoard) {
      bannerBoard.textContent = `${info.boardName} • ${info.clockPin} ${info.clockMhz} MHz • LVCMOS33`;
    }
    const runsPart = $('design-runs-part-label');
    if (runsPart) {
      runsPart.textContent = `Part: ${info.part} (${info.family})`;
    }
    const menuSettings = $('menu-settings-part-label');
    if (menuSettings) {
      menuSettings.textContent = `Settings (${info.part})...`;
    }
  }

  _renderDefaultTargetPartProperties() {
    const info = this._getTargetPartInfo();
    this._renderProperties(`Target Part: ${info.part}`, [
      ['NAME', info.part],
      ['ARCHITECTURE', 'artix7'],
      ['BOARD', info.boardName],
      ['BOARD_PART', info.boardPart],
      ['PACKAGE', info.package],
      ['SPEED', info.speed],
      ['AVAILABLE_LUTS', String(info.maxLut)],
      ['AVAILABLE_FFS', String(info.maxFf)],
      ['AVAILABLE_BRAMS', String(info.maxBram)],
      ['AVAILABLE_DSPS', String(info.maxDsp)],
      ['USER_IO_PINS', `${info.maxIo} (LVCMOS33)`],
      ['SYSCLK_PIN', `${info.clockPin} (${info.clockMhz.toFixed(3)} MHz)`],
    ], { kind: 'target_part' });
  }

  _globToRegex(pattern) {
    const clean = String(pattern || '*').trim().replace(/^\{|\}$/g, '').replace(/^"|"$/g, '') || '*';
    const escaped = clean.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp(`^${escaped}$`, 'i');
  }

  _extractTclPatternArg(args) {
    if (!args) return '*';
    if (typeof args === 'string') return args.trim() || '*';
    if (Array.isArray(args)) {
      for (let i = args.length - 1; i >= 0; i--) {
        const tok = String(args[i] ?? '').trim();
        if (tok && !tok.startsWith('-')) return tok;
      }
      return '*';
    }
    if (typeof args === 'object') {
      return String(args.pattern || args.arg || args.name || '*').trim() || '*';
    }
    return '*';
  }

  _parseTclSimTimeNs(args) {
    const raw = Array.isArray(args) ? args.join(' ') : String(args || '');
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed || trimmed === 'all' || trimmed === '-all') return null;
    const m = /^(\d+(?:\.\d+)?)\s*(ps|ns|us|ms|s)?$/i.exec(trimmed.replace(/\s+/g, ''));
    if (!m) return null;
    const val = Number(m[1]);
    if (!Number.isFinite(val) || val <= 0) return null;
    const unit = (m[2] || 'ns').toLowerCase();
    if (unit === 'ps') return Math.max(1, Math.round(val / 1000));
    if (unit === 'us') return Math.round(val * 1000);
    if (unit === 'ms') return Math.round(val * 1_000_000);
    if (unit === 's') return Math.round(val * 1_000_000_000);
    return Math.round(val);
  }

  _readProjectFileForTcl(rawPath) {
    if (!this.project?.files?.length) return null;
    const cleaned = String(rawPath || '')
      .trim()
      .replace(/^\{|\}$/g, '')
      .replace(/^["']|["']$/g, '')
      .replace(/\\/g, '/')
      .replace(/^\.\//, '');
    if (!cleaned) return null;
    const lower = cleaned.toLowerCase();
    const baseLower = lower.split('/').pop();
    const exact = this.project.files.find((f) => String(f.path || '').replace(/\\/g, '/') === cleaned);
    if (exact) return exact.content || '';
    const ci = this.project.files.find((f) => String(f.path || '').replace(/\\/g, '/').toLowerCase() === lower);
    if (ci) return ci.content || '';
    const byBase = this.project.files.find((f) => String(f.path || '').replace(/\\/g, '/').split('/').pop().toLowerCase() === baseLower);
    if (byBase) return byBase.content || '';
    return null;
  }

  _appendXdcConstraintFromTcl(cmdName, args, rawLine = '') {
    const argsStr = Array.isArray(args)
      ? args.map((a) => String(a)).join(' ')
      : typeof args === 'string'
        ? args
        : '';
    const line = (rawLine && String(rawLine).trim().toLowerCase().startsWith(cmdName.toLowerCase()))
      ? String(rawLine).trim()
      : `${cmdName}${argsStr ? ' ' + argsStr.trim() : ''}`.trim();
    const curXdc = this._getProjectXdcText();
    const existingLines = curXdc.split(/\r?\n/).map((l) => l.trim());
    if (!existingLines.includes(line)) {
      const nextXdc = curXdc.trimEnd() ? `${curXdc.trimEnd()}\n${line}\n` : `${line}\n`;
      this._setProjectXdcText(nextXdc);
      this._refreshPinPlannerAndDrc();
    }
    const xdcPath = this._getProjectXdcFile()?.path || 'constraints/basys3.xdc';
    return `INFO: [Constraints 18-5210] Added "${line}" to ${xdcPath}.`;
  }

  _getPinsList(args) {
    const pat = this._extractTclPatternArg(args);
    const re = this._globToRegex(pat);
    const pins = [];
    for (const p of this._getTopPorts()) {
      if (p?.name) pins.push(p.name);
    }
    const netlist = this.synthesisResult?.xc7Json || this.synthesisResult?.rtlJson;
    const mod = netlist?.modules?.[this.synthesisResult?.topModule || this.project?.topModule]
      || Object.values(netlist?.modules || {})[0];
    if (mod?.cells) {
      for (const [cellName, cellDef] of Object.entries(mod.cells)) {
        const cleanCell = cellName.replace(/^\\/, '');
        const conns = cellDef?.connections || {};
        for (const pinName of Object.keys(conns)) {
          pins.push(`${cleanCell}/${pinName}`);
        }
      }
    }
    return pins.filter((p) => re.test(p));
  }

  _getClocksList(args) {
    const pat = this._extractTclPatternArg(args);
    const re = this._globToRegex(pat);
    const xdcText = this._getProjectXdcText();
    const parsed = parseXdc(xdcText, this._getTopPorts());
    const names = [];
    for (const c of (parsed?.clocks || [])) {
      const n = c?.name || c?.clockName || c?.port;
      if (n && !names.includes(n)) names.push(n);
    }
    const reClk = /\bcreate_clock\b[^\n]*?-name\s+\{?([^\s\]}]+)\}?/gi;
    let m;
    while ((m = reClk.exec(xdcText)) !== null) {
      if (m[1] && !names.includes(m[1])) names.push(m[1]);
    }
    return names.filter((n) => re.test(n));
  }

  _getRegistersList() {
    const regs = [];
    const netlist = this.synthesisResult?.xc7Json || this.synthesisResult?.rtlJson;
    const mod = netlist?.modules?.[this.synthesisResult?.topModule || this.project?.topModule]
      || Object.values(netlist?.modules || {})[0];
    if (mod?.cells) {
      for (const [cellName, cellDef] of Object.entries(mod.cells)) {
        const t = String(cellDef?.type || '');
        if (/^(FDRE|FDSE|FDCE|FDPE|LDCE|LDPE|\$dff|\$dffe|\$sdff|\$sdffe|\$adff|\$adffe|\$dlatch)/i.test(t)) {
          regs.push(cellName.replace(/^\\/, ''));
        }
      }
    }
    if (regs.length === 0 && Array.isArray(this.implResult?.placements)) {
      for (const pl of this.implResult.placements) {
        if (/^(FDRE|FDSE|FDCE|FDPE|FF)/i.test(String(pl?.type || pl?.kind || ''))) {
          regs.push(pl.name || pl.cell || pl.site);
        }
      }
    }
    return regs;
  }

  _formatMethodologySummary() {
    const info = this._getTargetPartInfo();
    const topPorts = this._getTopPorts();
    const xdcText = this._getProjectXdcText();
    const parsed = parseXdc(xdcText, topPorts);
    const drc = runVivadoDrc(topPorts, parsed, this.synthesisResult?.utilization || {});
    const clocks = this._getClocksList('*');
    const errs = drc.filter((d) => d.severity === 'ERROR').length;
    const crits = drc.filter((d) => d.severity === 'CRITICAL WARNING').length;
    const warns = drc.filter((d) => d.severity === 'WARNING').length;
    return [
      `Methodology Report — Design: ${this.project?.topModule || '(none)'} | Part: ${info.part}`,
      `  Clocks Constrained : ${clocks.length > 0 ? clocks.join(', ') : 'None (TIMING-17)'}`,
      `  Registers Found    : ${this._getRegistersList().length}`,
      `  Findings Summary   : ${errs} Error(s), ${crits} Critical Warning(s), ${warns} Warning(s)`,
    ].join('\n');
  }

  _formatClockInteractionSummary() {
    const info = this._getTargetPartInfo();
    const xdcText = this._getProjectXdcText();
    const parsed = parseXdc(xdcText, this._getTopPorts());
    const clocks = parsed?.clocks || [];
    const lines = [
      `Clock Interaction Report — Design: ${this.project?.topModule || '(none)'} | Part: ${info.part}`,
    ];
    if (clocks.length === 0) {
      lines.push('  No clocks constrained in active .xdc (use create_clock to define primary clock).');
    } else {
      for (const clk of clocks) {
        const period = Number(clk.periodNs || clk.period || 10);
        const mhz = period > 0 ? (1000 / period).toFixed(2) : '—';
        lines.push(`  Clock "${clk.name || 'sys_clk_pin'}" on port [${clk.port || 'clk'}]: Period=${period.toFixed(3)} ns (${mhz} MHz) -> Intra-Clock: Safe`);
      }
      if (clocks.length > 1) {
        lines.push(`  Inter-Clock Pairs: ${clocks.length * (clocks.length - 1)} path group(s) analyzed (check CDC constraints).`);
      }
    }
    return lines.join('\n');
  }

  /* --------------------------------------------------------------------------
   * Render All Vivado Views (Summary, Sources, Design Runs, Messages, Block Design)
   * ------------------------------------------------------------------------ */
  _renderAllProjectViews() {
    const titleEl = $('window-project-title');
    if (titleEl && this.project && !this.inStartPage) {
      const loc = this.project.locationPath || `projects/${this.project.id}/${this.project.name}.xpr`;
      titleEl.textContent = `${this.project.name} - [${loc}] - Vivado 2025.2 Web Studio`;
    }
    this._updateTargetPartDisplay();
    this._updateContextBanner();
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

  /* --------------------------------------------------------------------------
   * Recursive Multi-Level Verilog Instantiation Hierarchy Parser
   * ------------------------------------------------------------------------ */
  _parseVerilogModuleHierarchy(verilogFiles) {
    const modulesByName = new Map();
    const moduleOrder = [];

    const stripCommentsAndStringsPreservingLines = (src) => {
      const text = String(src || '');
      let out = '';
      let i = 0;
      const n = text.length;
      while (i < n) {
        const ch = text[i];
        const next = text[i + 1];
        if (ch === '/' && next === '/') {
          out += '  ';
          i += 2;
          while (i < n && text[i] !== '\n') {
            out += ' ';
            i++;
          }
        } else if (ch === '/' && next === '*') {
          out += '  ';
          i += 2;
          while (i < n && !(text[i] === '*' && text[i + 1] === '/')) {
            out += text[i] === '\n' ? '\n' : ' ';
            i++;
          }
          if (i < n) {
            out += '  ';
            i += 2;
          }
        } else if (ch === '"') {
          out += ' ';
          i++;
          while (i < n && text[i] !== '"') {
            if (text[i] === '\\' && i + 1 < n) {
              out += text[i + 1] === '\n' ? ' \n' : '  ';
              i += 2;
            } else {
              out += text[i] === '\n' ? '\n' : ' ';
              i++;
            }
          }
          if (i < n) {
            out += ' ';
            i++;
          }
        } else {
          out += ch;
          i++;
        }
      }
      return out;
    };

    const countLinesUpTo = (str, idx) => {
      let line = 1;
      for (let i = 0; i < idx && i < str.length; i++) {
        if (str.charCodeAt(i) === 10) line++;
      }
      return line;
    };

    const skipBalanced = (str, idx, openCh, closeCh) => {
      if (str[idx] !== openCh) return -1;
      let depth = 0;
      for (let i = idx; i < str.length; i++) {
        if (str[i] === openCh) depth++;
        else if (str[i] === closeCh) {
          depth--;
          if (depth === 0) return i + 1;
        }
      }
      return -1;
    };

    const skipWs = (str, idx) => {
      let i = idx;
      while (i < str.length && /\s/.test(str[i])) i++;
      return i;
    };

    const readIdent = (str, idx) => {
      if (idx >= str.length || !/[A-Za-z_]/.test(str[idx])) return null;
      let end = idx + 1;
      while (end < str.length && /[A-Za-z0-9_$]/.test(str[end])) end++;
      return { name: str.slice(idx, end), end };
    };

    // Pass 1: Discover all module declarations and their body spans
    for (const file of (verilogFiles || [])) {
      const cleaned = stripCommentsAndStringsPreservingLines(file?.content || '');
      const modRe = /\b(?:macromodule|module)\s+(?:automatic\s+|static\s+)?([A-Za-z_][A-Za-z0-9_$]*)\b([\s\S]*?)\bendmodule\b/g;
      let m;
      while ((m = modRe.exec(cleaned)) !== null) {
        const modName = m[1];
        const declLine = countLinesUpTo(cleaned, m.index);
        const bodyRaw = m[2] || '';
        const bodyOffsetInFile = m.index + m[0].indexOf(bodyRaw);
        if (!modulesByName.has(modName)) {
          const entry = {
            name: modName,
            file: file.path,
            line: declLine,
            cleanedFile: cleaned,
            bodyRaw,
            bodyOffsetInFile,
            instances: [],
          };
          modulesByName.set(modName, entry);
          moduleOrder.push(entry);
        }
      }
    }

    // Collect known project IP module names from .xci files
    const ipModuleNames = new Set();
    for (const f of (this.project?.files || [])) {
      const p = String(f.path || '');
      if (/\.xci$/i.test(p)) {
        const base = p.split('/').pop().replace(/\.xci$/i, '');
        if (base) ipModuleNames.add(base);
      }
    }

    const VERILOG_KEYWORDS = new Set([
      'module', 'endmodule', 'macromodule', 'input', 'output', 'inout', 'wire', 'reg', 'logic',
      'integer', 'real', 'time', 'realtime', 'genvar', 'parameter', 'localparam', 'defparam',
      'assign', 'always', 'always_ff', 'always_comb', 'always_latch', 'initial', 'final',
      'begin', 'end', 'if', 'else', 'case', 'casex', 'casez', 'endcase', 'default',
      'for', 'while', 'repeat', 'forever', 'generate', 'endgenerate',
      'function', 'endfunction', 'task', 'endtask', 'typedef', 'struct', 'enum', 'union',
      'package', 'endpackage', 'import', 'export', 'interface', 'endinterface',
      'and', 'nand', 'or', 'nor', 'xor', 'xnor', 'buf', 'not', 'bufif0', 'bufif1', 'notif0', 'notif1',
      'pullup', 'pulldown', 'supply0', 'supply1', 'tri', 'tri0', 'tri1', 'wand', 'wor',
      'signed', 'unsigned', 'posedge', 'negedge', 'edge', 'return', 'break', 'continue',
    ]);

    const isKnownTargetModule = (name) =>
      !VERILOG_KEYWORDS.has(name) &&
      (modulesByName.has(name) || XILINX_KNOWN_MODULES.has(name) || ipModuleNames.has(name));

    // Pass 2: Scan each module body for child instantiations
    for (const mod of moduleOrder) {
      const body = mod.bodyRaw;
      // Skip module header (#(...) and (...) up to the first top-level ';')
      let pos = 0;
      let parenDepth = 0;
      while (pos < body.length) {
        const ch = body[pos];
        if (ch === '(') parenDepth++;
        else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
        else if (ch === ';' && parenDepth === 0) {
          pos++;
          break;
        }
        pos++;
      }

      let atStmtBoundary = true;
      while (pos < body.length) {
        const ch = body[pos];
        if (/\s/.test(ch)) {
          pos++;
          continue;
        }
        if (ch === ';' || ch === '{' || ch === '}' || ch === ':') {
          atStmtBoundary = true;
          pos++;
          continue;
        }
        if (ch === ')') {
          atStmtBoundary = true;
          pos++;
          continue;
        }
        if (ch === '(') {
          const afterParen = skipBalanced(body, pos, '(', ')');
          pos = afterParen > pos ? afterParen : pos + 1;
          atStmtBoundary = true;
          continue;
        }
        if (ch === '[') {
          const afterBr = skipBalanced(body, pos, '[', ']');
          pos = afterBr > pos ? afterBr : pos + 1;
          continue;
        }
        if (/[A-Za-z_]/.test(ch)) {
          const id = readIdent(body, pos);
          const word = id.name;

          if (atStmtBoundary && isKnownTargetModule(word)) {
            let cur = skipWs(body, id.end);
            // Optional #( ... ) parameter override
            if (body[cur] === '#') {
              cur = skipWs(body, cur + 1);
              if (body[cur] === '(') {
                const afterParam = skipBalanced(body, cur, '(', ')');
                if (afterParam < 0) {
                  pos = id.end;
                  atStmtBoundary = false;
                  continue;
                }
                cur = skipWs(body, afterParam);
              }
            }

            // Parse one or more comma-separated instances: instName [range] ( ... ) [, instName2 (...)] ;
            let parsedAny = false;
            let scanCur = cur;
            while (scanCur < body.length) {
              const instId = readIdent(body, scanCur);
              if (!instId || VERILOG_KEYWORDS.has(instId.name)) break;
              let nextCur = skipWs(body, instId.end);
              let arraySuffix = '';
              if (body[nextCur] === '[') {
                const afterArr = skipBalanced(body, nextCur, '[', ']');
                if (afterArr < 0) break;
                arraySuffix = body.slice(nextCur, afterArr).replace(/\s+/g, '');
                nextCur = skipWs(body, afterArr);
              }
              if (body[nextCur] !== '(') break;
              const afterPorts = skipBalanced(body, nextCur, '(', ')');
              if (afterPorts < 0) break;
              const afterWs = skipWs(body, afterPorts);
              const term = body[afterWs];
              if (term !== ';' && term !== ',') break;

              const targetMod = modulesByName.get(word);
              mod.instances.push({
                instName: instId.name + arraySuffix,
                modType: word,
                line: countLinesUpTo(mod.cleanedFile, mod.bodyOffsetInFile + pos),
                file: mod.file,
                targetFile: targetMod?.file || null,
                targetLine: targetMod?.line || 1,
                isIpOrPrimitive: !targetMod,
              });
              parsedAny = true;

              if (term === ',') {
                scanCur = skipWs(body, afterWs + 1);
                continue;
              }
              pos = afterWs + 1;
              atStmtBoundary = true;
              break;
            }
            if (parsedAny) continue;
          }

          pos = id.end;
          if (word === 'begin' || word === 'fork') {
            let lblCur = skipWs(body, pos);
            if (body[lblCur] === ':') {
              lblCur = skipWs(body, lblCur + 1);
              const lblId = readIdent(body, lblCur);
              if (lblId) pos = lblId.end;
            }
            atStmtBoundary = true;
          } else if (word === 'end' || word === 'join' || word === 'else' || word === 'generate') {
            atStmtBoundary = true;
          } else {
            atStmtBoundary = false;
          }
          continue;
        }

        atStmtBoundary = false;
        pos++;
      }
    }

    return { modulesByName, moduleOrder };
  }

  _renderSourcesTree() {
    const container = $('sources-tree');
    if (!container || !this.project) return;
    const query = ($('sources-search-input')?.value || '').trim().toLowerCase();

    const designFiles = this.project.files.filter((f) => getFileCategory(f) === 'verilog');
    const ipFiles = this.project.files.filter((f) => {
      const c = getFileCategory(f);
      return c === 'ip' || c === 'ip_template';
    });
    const memFiles = this.project.files.filter((f) => getFileCategory(f) === 'mem');
    const xdcFiles = this.project.files.filter((f) => getFileCategory(f) === 'xdc');
    const simFiles = this.project.files.filter((f) => getFileCategory(f) === 'sim');

    const matchesQuery = (txt) => !query || String(txt || '').toLowerCase().includes(query);

    const makeGroup = (groupKey, title, count, itemsHtml) => {
      const isCollapsed = this.collapsedSourceGroups.has(groupKey);
      return `
      <div class="sources-group${isCollapsed ? ' is-collapsed' : ''}" data-source-group="${escapeHtml(groupKey)}">
        <div class="sources-group-title" data-source-group="${escapeHtml(groupKey)}" role="button" aria-expanded="${isCollapsed ? 'false' : 'true'}">
          <span class="sources-chevron${isCollapsed ? ' is-collapsed' : ''}" aria-hidden="true">▾</span>
          <span>📁 ${escapeHtml(title)} (${count})</span>
        </div>
        <div class="sources-group-items${isCollapsed ? ' is-collapsed' : ''}">
          ${itemsHtml || '<div style="padding:2px 6px;color:var(--viv-text-muted);font-style:italic;">(empty)</div>'}
        </div>
      </div>`;
    };

    const renderDeleteBtn = (filePath) => {
      if (!filePath) return '';
      return `<button type="button" class="sources-delete-btn" data-delete-file="${escapeHtml(filePath)}" title="Remove ${escapeHtml(filePath)} from project (Del)" aria-label="Remove ${escapeHtml(filePath)} from project">🗑</button>`;
    };

    const renderFileRow = (f, icon, badge = '') => {
      if (!matchesQuery(f.path)) return '';
      const cat = getFileCategory(f);
      const isSelected = !this.selectedInstanceKey && (f.path === this.selectedSourcePath || (!this.selectedSourcePath && f.path === this.activeFilePath));
      return `
        <div class="sources-node${isSelected ? ' is-selected active' : ''}"
          data-open-file="${escapeHtml(f.path)}"
          data-file-path="${escapeHtml(f.path)}"
          data-file-category="${escapeHtml(cat)}">
          <span class="sources-node-label" title="${escapeHtml(f.path)}">${icon} ${escapeHtml(f.path)}${f.dirty ? ' ●' : ''}</span>
          <span class="sources-node-actions">
            ${badge ? `<span style="font-size:10px;padding:0 4px;border-radius:2px;background:var(--viv-accent-soft);color:var(--viv-link);font-weight:700;">${escapeHtml(badge)}</span>` : ''}
            ${renderDeleteBtn(f.path)}
          </span>
        </div>`;
    };

    let html = '';
    if (this.sourcesView === 'compile-order') {
      const ordered = [...designFiles, ...memFiles, ...xdcFiles, ...simFiles];
      html = makeGroup(
        'compile',
        'Compile Order (Synthesis & Simulation)',
        ordered.length,
        ordered.map((f, i) => renderFileRow(f, `${i + 1}.`, getFileCategory(f).toUpperCase())).join('')
      );
    } else if (this.sourcesView === 'libraries') {
      html = makeGroup(
        'lib_default',
        'xil_defaultlib',
        designFiles.length + memFiles.length + simFiles.length,
        [...designFiles, ...memFiles, ...simFiles].map((f) => {
          const cat = getFileCategory(f);
          return renderFileRow(f, cat === 'mem' ? '💾' : '📄', cat === 'sim' ? 'SIM' : cat === 'mem' ? 'MEM' : 'SYNTH');
        }).join('')
      ) + makeGroup(
        'lib_constrs',
        'constrs_1',
        xdcFiles.length,
        xdcFiles.map((f) => renderFileRow(f, '📌', 'XDC')).join('')
      );
    } else {
      // True Multi-Level Instance Hierarchy View
      const hier = this._parseVerilogModuleHierarchy(designFiles);
      this._lastModuleHierarchy = hier;
      this._allCollapsibleInstanceKeys = new Set();

      const parsedMods = this.analysis?.modules || [];
      const topModName =
        (this.project.topModule && hier.modulesByName.has(this.project.topModule) ? this.project.topModule : '') ||
        (this.analysis?.topModule && hier.modulesByName.has(this.analysis.topModule) ? this.analysis.topModule : '') ||
        hier.moduleOrder[0]?.name ||
        this.project.topModule ||
        '';

      const referencedFiles = new Set();
      const referencedModules = new Set();
      const fileMap = new Map(designFiles.map((f) => [f.path, f]));

      const subtreeMatchesQuery = (modName, instName, filePath, visited) => {
        if (!query) return true;
        if (matchesQuery(modName) || matchesQuery(instName || '') || matchesQuery(filePath || '')) return true;
        if (visited.has(modName)) return false;
        const modInfo = hier.modulesByName.get(modName);
        if (!modInfo?.instances?.length) return false;
        const nextVisited = new Set(visited);
        nextVisited.add(modName);
        return modInfo.instances.some((ch) =>
          subtreeMatchesQuery(ch.modType, ch.instName, ch.targetFile || '', nextVisited)
        );
      };

      const renderHierarchyNode = (modName, opts = {}) => {
        const {
          instName = null,
          depth = 0,
          pathKey = modName,
          ancestors = new Set(),
          isIpOrPrimitive = false,
          instLine = 1,
          parentFile = '',
        } = opts;

        const modInfo = hier.modulesByName.get(modName) || null;
        const filePath = modInfo?.file || '';
        const declLine = modInfo?.line || 1;
        if (!subtreeMatchesQuery(modName, instName, filePath, ancestors)) return '';

        const isTop = depth === 0;
        const isRecursive = ancestors.has(modName);
        const children = (!isRecursive && modInfo?.instances?.length) ? modInfo.instances : [];
        const hasChildren = children.length > 0;
        const nodeKey = pathKey || modName;

        if (hasChildren) this._allCollapsibleInstanceKeys.add(nodeKey);
        referencedModules.add(modName);
        if (filePath) referencedFiles.add(filePath);

        const isCollapsed = hasChildren && !query && this.collapsedInstances.has(nodeKey);
        const fileObj = filePath ? fileMap.get(filePath) : null;
        const baseFile = filePath
          ? filePath.split('/').pop()
          : (isIpOrPrimitive ? 'Artix-7 IP / Prim' : 'external');
        const openTargetFile = filePath || parentFile;
        const openTargetLine = filePath ? declLine : instLine;

        const isSelected = this.selectedInstanceKey
          ? this.selectedInstanceKey === nodeKey
          : (isTop && filePath && (filePath === this.selectedSourcePath || (!this.selectedSourcePath && filePath === this.activeFilePath)));

        const indentPx = 6 + depth * 14;
        const chevronHtml = hasChildren
          ? `<button type="button" class="tree-inst-chevron${isCollapsed ? ' is-collapsed' : ''}" data-toggle-inst="${escapeHtml(nodeKey)}" title="${isCollapsed ? 'Expand' : 'Collapse'} ${escapeHtml(instName || modName)}" aria-expanded="${isCollapsed ? 'false' : 'true'}">${isCollapsed ? '▸' : '▾'}</button>`
          : '<span class="tree-inst-chevron is-leaf" aria-hidden="true"></span>';

        const labelHtml = isTop
          ? `🟩 <span class="tree-inst-mod">${escapeHtml(modName)}</span> <span class="tree-inst-file">(${escapeHtml(baseFile)})${fileObj?.dirty ? ' ●' : ''}</span>`
          : `${isIpOrPrimitive ? '🧩' : '🔹'} <span class="tree-inst-name">${escapeHtml(instName)}</span><span class="tree-inst-sep">:</span><span class="tree-inst-mod">${escapeHtml(modName)}</span> <span class="tree-inst-file">(${escapeHtml(baseFile)})${fileObj?.dirty ? ' ●' : ''}${isRecursive ? ' [recursive]' : ''}</span>`;

        const titleTooltip = isTop
          ? `${modName} (${filePath || baseFile}:${declLine}) — ${children.length} child instance(s)`
          : `${instName} : ${modName} (${filePath || baseFile}:${openTargetLine}) — ${children.length} child instance(s)`;

        const actionsHtml = isTop
          ? `<span class="tree-badge-top">TOP</span>${renderDeleteBtn(filePath)}`
          : `${hasChildren ? `<span class="tree-inst-count" title="${children.length} child instance(s)">${children.length}</span>` : ''}${filePath && modName !== topModName ? `<button type="button" class="vivado-btn sources-set-top-btn" data-set-top="${escapeHtml(modName)}" title="Set ${escapeHtml(modName)} as Top Module">Set Top</button>` : ''}`;

        let rowHtml = `
          <div class="sources-node tree-inst-row${isTop ? ' is-top' : ''}${depth > 0 ? ' has-depth-guide' : ''}${isSelected ? ' is-selected active' : ''}"
            style="padding-left:${indentPx}px;--tree-depth:${depth};"
            data-inst-key="${escapeHtml(nodeKey)}"
            data-inst-name="${escapeHtml(instName || '')}"
            data-inst-depth="${depth}"
            data-child-count="${children.length}"
            data-open-file="${escapeHtml(openTargetFile)}"
            data-file-path="${escapeHtml(openTargetFile)}"
            data-open-line="${openTargetLine}"
            data-file-category="verilog"
            data-select-mod="${escapeHtml(modName)}"
            role="treeitem"
            aria-level="${depth + 1}"
            ${hasChildren ? `aria-expanded="${isCollapsed ? 'false' : 'true'}"` : ''}>
            <span class="sources-node-label" title="${escapeHtml(titleTooltip)}">${chevronHtml}${labelHtml}</span>
            <span class="sources-node-actions">${actionsHtml}</span>
          </div>`;

        if (hasChildren && !isCollapsed) {
          const nextAncestors = new Set(ancestors);
          nextAncestors.add(modName);
          const nameCounts = new Map();
          for (const ch of children) {
            const seen = nameCounts.get(ch.instName) || 0;
            nameCounts.set(ch.instName, seen + 1);
            const seg = seen > 0 ? `${ch.instName}#${seen}` : ch.instName;
            rowHtml += renderHierarchyNode(ch.modType, {
              instName: ch.instName,
              depth: depth + 1,
              pathKey: `${nodeKey}/${seg}`,
              ancestors: nextAncestors,
              isIpOrPrimitive: ch.isIpOrPrimitive,
              instLine: ch.line,
              parentFile: filePath || parentFile,
            });
          }
        }
        return rowHtml;
      };

      let hierarchyHtml = '';
      if (topModName && hier.modulesByName.has(topModName)) {
        hierarchyHtml = renderHierarchyNode(topModName, {
          instName: null,
          depth: 0,
          pathKey: topModName,
          ancestors: new Set(),
        });
      }

      // List any uninstantiated / orphan modules below the top hierarchy (with Set Top & Delete)
      const orphanMods = hier.moduleOrder.filter((m) => !referencedModules.has(m.name));
      const orphanModRows = orphanMods
        .filter((m) => matchesQuery(m.name) || matchesQuery(m.file || ''))
        .map((m) => {
          referencedFiles.add(m.file);
          const fileObj = fileMap.get(m.file);
          const nodeKey = `orphan:${m.name}`;
          const isSelected = this.selectedInstanceKey
            ? this.selectedInstanceKey === nodeKey
            : (m.file === this.selectedSourcePath || (!this.selectedSourcePath && m.file === this.activeFilePath));
          return `
            <div class="sources-node tree-inst-row${isSelected ? ' is-selected active' : ''}"
              data-inst-key="${escapeHtml(nodeKey)}"
              data-inst-name=""
              data-inst-depth="0"
              data-child-count="${m.instances.length}"
              data-open-file="${escapeHtml(m.file)}"
              data-file-path="${escapeHtml(m.file)}"
              data-open-line="${m.line || 1}"
              data-file-category="verilog"
              data-select-mod="${escapeHtml(m.name)}">
              <span class="sources-node-label" title="${escapeHtml(m.file)}:${m.line}"><span class="tree-inst-chevron is-leaf" aria-hidden="true"></span>📄 <span class="tree-inst-mod">${escapeHtml(m.name)}</span> <span class="tree-inst-file">(${escapeHtml((m.file || '').split('/').pop())})${fileObj?.dirty ? ' ●' : ''}</span></span>
              <span class="sources-node-actions">
                <button type="button" class="vivado-btn sources-set-top-btn" data-set-top="${escapeHtml(m.name)}" title="Set ${escapeHtml(m.name)} as Top Module">Set Top</button>
                ${renderDeleteBtn(m.file)}
              </span>
            </div>`;
        }).join('');

      // Always include every .v/.sv/.vh design file even if it has syntax errors or 0 parsed modules
      const unparsedDesignRows = designFiles
        .filter((f) => !referencedFiles.has(f.path))
        .map((f) => renderFileRow(f, '📄', 'HDL'))
        .join('');

      // Fallback to flat analysis modules if hierarchy parser found nothing
      let fallbackModRows = '';
      if (!hierarchyHtml && !orphanModRows && parsedMods.length > 0) {
        fallbackModRows = parsedMods
          .filter((m) => matchesQuery(m.name) || matchesQuery(m.file || ''))
          .map((m) => {
            const isTop = m.name === topModName;
            const filePath = m.file || designFiles[0]?.path || '';
            const fileObj = fileMap.get(filePath);
            const isSelected = filePath && (filePath === this.selectedSourcePath || (!this.selectedSourcePath && filePath === this.activeFilePath));
            return `
              <div class="sources-node${isSelected ? ' is-selected active' : ''}"
                data-open-file="${escapeHtml(filePath)}"
                data-file-path="${escapeHtml(filePath)}"
                data-file-category="verilog"
                data-select-mod="${escapeHtml(m.name)}"
                style="${isTop ? 'font-weight:700;' : 'padding-left:16px;'}">
                <span class="sources-node-label" title="${escapeHtml(filePath)}">${isTop ? '🟩' : '🔹'} ${escapeHtml(m.name)} <span class="tree-inst-file">(${escapeHtml((filePath || '').split('/').pop())})${fileObj?.dirty ? ' ●' : ''}</span></span>
                <span class="sources-node-actions">
                  ${isTop
                    ? '<span class="tree-badge-top">TOP</span>'
                    : `<button type="button" class="vivado-btn sources-set-top-btn" data-set-top="${escapeHtml(m.name)}" title="Set ${escapeHtml(m.name)} as Top Module">Set Top</button>`}
                  ${renderDeleteBtn(filePath)}
                </span>
              </div>`;
          }).join('');
      }

      const extraSection = (orphanModRows || unparsedDesignRows)
        ? `${hierarchyHtml ? '<div class="sources-orphan-divider">Uninstantiated / Other Sources</div>' : ''}${orphanModRows}${unparsedDesignRows}`
        : '';

      const designRows = (hierarchyHtml + extraSection) || fallbackModRows || designFiles.map((f) => renderFileRow(f, '📄')).join('');
      const xdcRows = xdcFiles.map((f) => renderFileRow(f, '📌', 'Active')).join('');
      const simRows = simFiles.map((f) => {
        const isSimTop = Boolean(
          this.project.simTop &&
          (extractFirstModuleName(f.content) === this.project.simTop || f.path.includes(this.project.simTop))
        );
        return renderFileRow(f, '🧪', isSimTop ? 'SIM TOP' : '');
      }).join('');

      const ipRows = ipFiles.map((f) => {
        if (!matchesQuery(f.path)) return '';
        const isXci = getFileCategory(f) === 'ip';
        const isSelected = !this.selectedInstanceKey && (f.path === this.selectedSourcePath || (!this.selectedSourcePath && f.path === this.activeFilePath));
        return `
          <div class="sources-node${isSelected ? ' is-selected active' : ''}"
            data-open-file="${escapeHtml(f.path)}"
            data-file-path="${escapeHtml(f.path)}"
            data-file-category="${isXci ? 'ip' : 'ip_template'}"
            ${isXci ? `data-recustomize-xci="${escapeHtml(f.path)}"` : ''}>
            <span class="sources-node-label" title="${escapeHtml(f.path)}">${isXci ? '[IP]' : '[VEO]'} ${escapeHtml(f.path)}</span>
            <span class="sources-node-actions">
              ${isXci ? `<button type="button" class="vivado-btn sources-set-top-btn" data-customize-xci="${escapeHtml(f.path)}" title="Re-customize IP">Edit IP</button>` : ''}
              ${renderDeleteBtn(f.path)}
            </span>
          </div>`;
      }).join('');

      const memRows = memFiles.map((f) => renderFileRow(f, '💾', 'MEM')).join('');

      html =
        makeGroup('design', 'Design Sources', designFiles.length, designRows) +
        (ipFiles.length > 0 ? makeGroup('ip', 'IP Sources (.xci / .veo)', ipFiles.length, ipRows) : '') +
        (memFiles.length > 0 ? makeGroup('mem', 'Memory Init (.mem / .hex / .coe)', memFiles.length, memRows) : '') +
        makeGroup('constraints', 'Constraints (constrs_1)', xdcFiles.length, xdcRows) +
        makeGroup('sim', 'Simulation Sources (sim_1)', simFiles.length, simRows);
    }

    container.innerHTML = html;

    // Collapsible Sources group headers
    container.querySelectorAll('.sources-group-title[data-source-group]').forEach((hdr) => {
      hdr.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = hdr.getAttribute('data-source-group');
        if (!key) return;
        if (this.collapsedSourceGroups.has(key)) this.collapsedSourceGroups.delete(key);
        else this.collapsedSourceGroups.add(key);
        this.sourcesExpanded = this.collapsedSourceGroups.size < ALL_SOURCE_GROUP_KEYS.length;
        this._renderSourcesTree();
      });
    });

    // Collapsible multi-level instance hierarchy chevrons
    container.querySelectorAll('[data-toggle-inst]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const instKey = btn.getAttribute('data-toggle-inst');
        if (!instKey) return;
        if (this.collapsedInstances.has(instKey)) this.collapsedInstances.delete(instKey);
        else this.collapsedInstances.add(instKey);
        this._renderSourcesTree();
      });
    });

    // Inline Delete buttons
    container.querySelectorAll('[data-delete-file]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const fpath = btn.getAttribute('data-delete-file');
        if (fpath) this.deleteFileFromProject(fpath);
      });
    });

    // Inline Set Top buttons
    container.querySelectorAll('[data-set-top]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const modName = btn.getAttribute('data-set-top');
        if (modName) this.setTopModule(modName);
      });
    });

    // Inline Re-customize IP buttons & double-click on .xci
    container.querySelectorAll('[data-customize-xci]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const xciPath = btn.getAttribute('data-customize-xci');
        if (xciPath) this._openRecustomizeIpByXciPath(xciPath);
      });
    });
    container.querySelectorAll('[data-recustomize-xci]').forEach((el) => {
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const xciPath = el.getAttribute('data-recustomize-xci');
        if (xciPath) this._openRecustomizeIpByXciPath(xciPath);
      });
    });

    // File / Instance / Module selection & open
    container.querySelectorAll('[data-open-file]').forEach((el) => {
      el.addEventListener('click', () => {
        const fpath = el.getAttribute('data-file-path') || el.getAttribute('data-open-file');
        const modName = el.getAttribute('data-select-mod');
        const instKey = el.getAttribute('data-inst-key') || null;
        const instName = el.getAttribute('data-inst-name') || '';
        const openLine = Number(el.getAttribute('data-open-line')) || null;
        const childCount = Number(el.getAttribute('data-child-count'));
        this.selectedInstanceKey = instKey;

        if (fpath) {
          this.selectedSourcePath = fpath;
          this.openFileInEditor(fpath, openLine);
          $('sources-tree')?.focus({ preventScroll: true });
        }
        if (modName) {
          const mod = this.analysis?.modules?.find((m) => m.name === modName);
          const hierMod = this._lastModuleHierarchy?.modulesByName?.get(modName);
          const targetInfo = this._getTargetPartInfo();
          const childInstances = hierMod?.instances || [];
          const resolvedChildCount = Number.isFinite(childCount) ? childCount : childInstances.length;
          const props = {};
          if (instName) props['Instance Name'] = instName;
          props['Module Type'] = modName;
          props.File = hierMod?.file || mod?.file || fpath || '—';
          if (hierMod?.line) props['Declaration Line'] = String(hierMod.line);
          props['Child Instances'] = resolvedChildCount > 0
            ? `${resolvedChildCount} (${childInstances.map((c) => `${c.instName}:${c.modType}`).join(', ')})`
            : '0 (Leaf Module)';
          if (mod?.ports?.length) {
            props.Ports = `${mod.ports.length} (${mod.ports.map((p) => `${p.name}${p.width > 1 ? `[${p.msb}:${p.lsb}]` : ''}`).join(', ')})`;
          }
          props['Target Part'] = `${targetInfo.part} (${targetInfo.shortBoard})`;

          this._showProperties({
            kind: instName ? 'instance' : 'module',
            name: instName ? `${instName} : ${modName}` : modName,
            type: modName === this.project.topModule
              ? 'Top Verilog Module'
              : (instName ? 'Verilog Module Instance' : 'Submodule'),
            properties: props,
            meta: {
              file: hierMod?.file || mod?.file || fpath || '',
              line: hierMod?.line || openLine || 1,
            },
          });
        }
      });
    });
  }

  /* --------------------------------------------------------------------------
   * Sources File Manager (Delete, Rename, Duplicate, Download, Local Import)
   * ------------------------------------------------------------------------ */
  setTopModule(modName) {
    if (!modName || !this.project) return;
    this.project.topModule = modName;
    this.selectedInstanceKey = null;
    this.collapsedInstances.clear();
    this.resetDesignRuns();
    this._refreshStaticAnalysis();
    this._renderAllProjectViews();
    this._renderBlockDesignCanvas();
    this.saveProjectToStorage();
    this.tclConsole?.print(`INFO: [Project] Set Top Synthesis Module = "${modName}".`, 'info');
  }

  setSimTop(simTopName) {
    if (!simTopName || !this.project) return;
    this.project.simTop = simTopName;
    this._renderAllProjectViews();
    this.saveProjectToStorage();
    this.tclConsole?.print(`INFO: [Project] Set Simulation Top Module = "${simTopName}".`, 'info');
  }

  async deleteFileFromProject(filePath, { skipConfirm = false } = {}) {
    if (!this.project || !filePath) return false;
    const file = this.project.files.find((f) => f.path === filePath);
    if (!file) return false;

    const isLastFile = this.project.files.length <= 1;
    const hadTopModule = Boolean(
      this.project.topModule &&
      (this.analysis?.modules || []).some((m) => m.file === filePath && m.name === this.project.topModule)
    );

    if (!skipConfirm) {
      const confirmed = await new Promise((resolve) => {
        let settled = false;
        const finish = (val) => {
          if (settled) return;
          settled = true;
          resolve(val);
        };
        this._openModal(
          'Remove Source File from Project',
          `
            <p style="margin:0 0 8px 0;">Remove <code class="mono" style="font-weight:700;">${escapeHtml(filePath)}</code> from project <strong>${escapeHtml(this.project.name)}</strong>?</p>
            ${hadTopModule ? `<p style="margin:0 0 6px 0;color:var(--viv-amber-warn);">⚠ This file contains the current Top Module (<code>${escapeHtml(this.project.topModule)}</code>). Top Module will be updated automatically to the best remaining module.</p>` : ''}
            ${isLastFile ? `<p style="margin:0;color:var(--viv-amber-warn);">⚠ This is the last file in the project. You can import or create new files at any time via <strong>Add Sources (+)</strong> or drag-and-drop.</p>` : ''}
          `,
          [
            { label: 'Cancel', onClick: () => finish(false) },
            { label: '🗑 Remove File', primary: true, onClick: () => finish(true) },
          ],
          { onClose: () => finish(false) }
        );
      });
      if (!confirmed) return false;
    }

    const deletedCat = getFileCategory(file);
    const deletedModName = extractFirstModuleName(file.content);
    const hadSimTop = deletedCat === 'sim' && Boolean(
      this.project.simTop &&
      (this.project.simTop === deletedModName || filePath.includes(this.project.simTop))
    );

    // Remove from project files and open tabs
    this.project.files = this.project.files.filter((f) => f.path !== filePath);
    this.openTabs = this.openTabs.filter((p) => p !== filePath);

    if (this.activeFilePath === filePath) {
      this.activeFilePath = this.openTabs[this.openTabs.length - 1] || this.project.files[0]?.path || null;
      if (this.activeFilePath && !this.openTabs.includes(this.activeFilePath)) {
        this.openTabs.push(this.activeFilePath);
      }
    }
    if (this.selectedSourcePath === filePath) {
      this.selectedSourcePath = this.activeFilePath;
    }

    // Re-analyze remaining Verilog design sources & auto-update topModule
    const remainingDesign = this.project.files.filter((f) => getFileCategory(f) === 'verilog');
    try {
      this.analysis = analyzeVerilogSources(remainingDesign);
    } catch {
      this.analysis = { modules: [], topModule: '', hierarchy: {} };
    }
    const topStillExists = Boolean(
      this.project.topModule &&
      (this.analysis?.modules || []).some((m) => m.name === this.project.topModule)
    );
    if (hadTopModule || !topStillExists) {
      this.project.topModule = this.analysis?.topModule || this.analysis?.modules?.[0]?.name || '';
    }

    // Auto-update simTop if deleted file was simTop
    const remainingSim = this.project.files.filter((f) => getFileCategory(f) === 'sim');
    const simTopStillExists = Boolean(
      this.project.simTop &&
      remainingSim.some((f) => extractFirstModuleName(f.content) === this.project.simTop || f.path.includes(this.project.simTop))
    );
    if (hadSimTop || !simTopStillExists) {
      const firstSim = remainingSim[0];
      this.project.simTop = firstSim
        ? (extractFirstModuleName(firstSim.content) || firstSim.path.split('/').pop().replace(/\.[^.]+$/, ''))
        : '';
    }

    this.resetDesignRuns();
    this._refreshStaticAnalysis();
    this._renderEditorTabs();
    this._renderEditorContent();
    this._renderBlockDesignCanvas();
    this.saveProjectToStorage();

    this.tclConsole?.print(
      `INFO: [Project] Removed "${filePath}" from project "${this.project.name}" (top: ${this.project.topModule || 'none'}).`,
      'info'
    );
    this._setStatusHint(`Removed "${filePath}" from project.`);
    return true;
  }

  renameFileInProject(filePath) {
    if (!this.project || !filePath) return;
    const file = this.project.files.find((f) => f.path === filePath);
    if (!file) return;

    const doRename = (close) => {
      const inputEl = $('rename-file-input');
      const errEl = $('rename-file-error');
      const nextPath = (inputEl?.value || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
      if (!nextPath) {
        if (errEl) errEl.textContent = 'File path cannot be empty.';
        return true;
      }
      if (nextPath === filePath) return false;
      if (this.project.files.some((f) => f !== file && f.path === nextPath)) {
        if (errEl) errEl.textContent = `A file named "${nextPath}" already exists in this project.`;
        return true;
      }

      file.path = nextPath;
      file.type = getFileCategory({ path: nextPath });
      file.dirty = true;
      this.openTabs = this.openTabs.map((p) => (p === filePath ? nextPath : p));
      if (this.activeFilePath === filePath) this.activeFilePath = nextPath;
      if (this.selectedSourcePath === filePath) this.selectedSourcePath = nextPath;

      this.resetDesignRuns();
      this._refreshStaticAnalysis();
      this._renderEditorTabs();
      this._renderEditorContent();
      this._renderBlockDesignCanvas();
      this.saveProjectToStorage();
      this.tclConsole?.print(`INFO: [Project] Renamed "${filePath}" -> "${nextPath}".`, 'info');
      this._setStatusHint(`Renamed "${filePath}" to "${nextPath}".`);
      if (typeof close === 'function') close();
      return false;
    };

    const modal = this._openModal(
      'Rename Source File',
      `
        <div style="display:flex;flex-direction:column;gap:8px;">
          <label for="rename-file-input">New project path (e.g. <code>src/my_mod.v</code>, <code>sim/tb_mod.v</code>, <code>constraints/basys3.xdc</code>):</label>
          <input id="rename-file-input" type="text" value="${escapeHtml(filePath)}" style="width:100%;padding:6px 8px;font-family:var(--viv-font-mono);border:1px solid var(--viv-border-strong);border-radius:2px;background:var(--viv-bg-input);" />
          <div id="rename-file-error" style="color:var(--viv-red-err);font-size:11px;min-height:14px;"></div>
        </div>
      `,
      [
        { label: 'Cancel' },
        { label: 'Rename', primary: true, onClick: (close) => doRename(close) },
      ]
    );

    const inputEl = $('rename-file-input');
    if (inputEl) {
      inputEl.focus();
      const slashIdx = filePath.lastIndexOf('/');
      const dotIdx = filePath.lastIndexOf('.');
      const selStart = slashIdx >= 0 ? slashIdx + 1 : 0;
      const selEnd = dotIdx > selStart ? dotIdx : filePath.length;
      inputEl.setSelectionRange(selStart, selEnd);
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          doRename(modal?.close);
        }
      });
    }
  }

  duplicateFileInProject(filePath) {
    if (!this.project || !filePath) return null;
    const file = this.project.files.find((f) => f.path === filePath);
    if (!file) return null;

    const slashIdx = filePath.lastIndexOf('/');
    const dir = slashIdx >= 0 ? filePath.slice(0, slashIdx + 1) : '';
    const base = slashIdx >= 0 ? filePath.slice(slashIdx + 1) : filePath;
    const dotIdx = base.lastIndexOf('.');
    const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
    const ext = dotIdx > 0 ? base.slice(dotIdx) : '';

    let candidate = `${dir}${stem}_copy${ext}`;
    let n = 2;
    while (this.project.files.some((f) => f.path === candidate)) {
      candidate = `${dir}${stem}_copy${n}${ext}`;
      n++;
    }

    const clone = {
      path: candidate,
      type: file.type || getFileCategory(file),
      content: file.content || '',
      dirty: true,
    };
    this.project.files.push(clone);
    this._refreshStaticAnalysis();
    this._renderBlockDesignCanvas();
    this.openFileInEditor(candidate);
    this.saveProjectToStorage();
    this.tclConsole?.print(`INFO: [Project] Duplicated "${filePath}" -> "${candidate}".`, 'info');
    return candidate;
  }

  downloadSingleFile(filePath) {
    if (!this.project) return;
    const file = this.project.files.find((f) => f.path === filePath) || this._getActiveFile();
    if (!file) return;
    const base = file.path.split('/').pop() || 'source.v';
    downloadTextFile(base, file.content || '');
    this.tclConsole?.print(`INFO: [Export] Downloaded "${file.path}".`, 'info');
  }

  async importLocalFiles(inputItems, { setTopIfSingle = true, defaultCategory = null } = {}) {
    if (!this.project || !inputItems) return [];
    const rawList = Array.from(inputItems);
    if (rawList.length === 0) return [];

    const importedPaths = [];
    const importedDesignFiles = [];
    const importedSimFiles = [];
    const skippedNames = [];

    for (const entry of rawList) {
      const fileObj = entry instanceof File ? entry : entry?.file;
      if (!fileObj || typeof fileObj.text !== 'function') continue;

      const rawName = String(fileObj.name || '').trim();
      if (!rawName || !IMPORTABLE_EXT_RE.test(rawName)) {
        skippedNames.push(rawName || '(unknown)');
        continue;
      }

      const explicitCat = entry instanceof File ? null : entry?.category;
      const category = explicitCat || (rawName.toLowerCase().endsWith('.xdc') ? 'xdc' : (defaultCategory || detectImportCategory(rawName)));
      const rawText = await fileObj.text();
      const content = rawText.replace(/^\uFEFF/, '');

      if (category === 'xdc') {
        this._setProjectXdcText(content);
        const xdcPath = this._getProjectXdcFile()?.path || 'constraints/basys3.xdc';
        importedPaths.push(xdcPath);
        this.tclConsole?.print(
          `INFO: [Import] Updated "${xdcPath}" from local file "${rawName}" (${formatFileSize(content.length)}).`,
          'info'
        );
      } else {
        const cleanBase = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
        const prefix = category === 'sim' ? 'sim/' : category === 'mem' ? 'mem/' : 'src/';
        const targetPath = cleanBase.includes('/') ? cleanBase : prefix + cleanBase;

        const existing = this.project.files.find((f) => f.path === targetPath);
        let fileRec;
        if (existing) {
          existing.content = content;
          existing.type = category;
          existing.dirty = true;
          fileRec = existing;
        } else {
          fileRec = { path: targetPath, type: category, content, dirty: true };
          this.project.files.push(fileRec);
        }
        importedPaths.push(targetPath);
        if (category === 'verilog') importedDesignFiles.push(fileRec);
        else if (category === 'sim') importedSimFiles.push(fileRec);

        this.tclConsole?.print(
          `INFO: [Import] ${existing ? 'Replaced' : 'Added'} "${targetPath}" (${formatFileSize(content.length)}).`,
          'info'
        );
      }
    }

    if (skippedNames.length > 0) {
      this.tclConsole?.print(
        `WARNING: [Import] Skipped unsupported file(s): ${skippedNames.join(', ')} (supported: .v, .sv, .vh, .xdc, .mem, .hex, .coe, .txt).`,
        'warning'
      );
    }

    if (importedPaths.length === 0) return [];

    // Update topModule if requested and imported Verilog defines a single/clear top module
    if (setTopIfSingle && importedDesignFiles.length > 0) {
      try {
        const impAnalysis = analyzeVerilogSources(importedDesignFiles);
        if (impAnalysis?.modules?.length === 1) {
          this.project.topModule = impAnalysis.modules[0].name;
          this.tclConsole?.print(
            `INFO: [Import] Automatically set Top Module = "${this.project.topModule}".`,
            'info'
          );
        } else if (impAnalysis?.topModule && !this.project.topModule) {
          this.project.topModule = impAnalysis.topModule;
        }
      } catch {
        /* fallback to static analysis below */
      }
    }

    // Update simTop if a testbench was imported
    if (importedSimFiles.length > 0) {
      const simMod = extractFirstModuleName(importedSimFiles[0].content);
      if (simMod) {
        this.project.simTop = simMod;
        this.tclConsole?.print(`INFO: [Import] Updated Simulation Top = "${simMod}".`, 'info');
      }
    }

    this.resetDesignRuns();
    this._refreshStaticAnalysis();
    this._renderBlockDesignCanvas();

    const firstOpen = importedDesignFiles[0]?.path || importedPaths[0];
    if (firstOpen) {
      this.openFileInEditor(firstOpen);
    }
    this.saveProjectToStorage();
    this._setStatusHint(`Imported ${importedPaths.length} file(s): ${importedPaths.map((p) => p.split('/').pop()).join(', ')}`);
    return importedPaths;
  }

  async _copyTextToClipboard(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fallback below */
    }
    try {
      const tmp = document.createElement('textarea');
      tmp.value = text;
      tmp.style.cssText = 'position:fixed;left:-9999px;top:-9999px;';
      document.body.appendChild(tmp);
      tmp.select();
      const ok = document.execCommand('copy');
      tmp.remove();
      return ok;
    } catch {
      return false;
    }
  }

  async editorAction(action) {
    if (action === 'undo') {
      this.codeEditor?.undo?.();
      return;
    }
    if (action === 'redo') {
      this.codeEditor?.redo?.();
      return;
    }
    if (action === 'find') {
      this.codeEditor?.openFind?.({ replace: false });
      return;
    }
    if (action === 'replace') {
      this.codeEditor?.openFind?.({ replace: true });
      return;
    }
    if (action === 'foldAll') {
      this.codeEditor?.foldAll?.();
      return;
    }
    if (action === 'unfoldAll') {
      this.codeEditor?.unfoldAll?.();
      return;
    }
    if (action === 'indent') {
      this.codeEditor?.indentSelection?.(false);
      return;
    }
    if (action === 'unindent') {
      this.codeEditor?.indentSelection?.(true);
      return;
    }
    if (action === 'toggleComment' && typeof this.codeEditor?.toggleComment === 'function') {
      this.codeEditor.toggleComment();
      return;
    }

    const ta = this.editorTextarea;
    if (!ta) return;
    ta.focus();

    const start = ta.selectionStart ?? 0;
    const end = ta.selectionEnd ?? start;
    const value = ta.value || '';

    if (action === 'selectAll') {
      ta.setSelectionRange(0, value.length);
      return;
    }

    if (action === 'copy') {
      const selected = start !== end ? value.slice(start, end) : (() => {
        const ls = value.lastIndexOf('\n', start - 1) + 1;
        const le = value.indexOf('\n', start);
        return value.slice(ls, le === -1 ? value.length : le);
      })();
      if (selected) {
        await this._copyTextToClipboard(selected);
        this._setStatusHint('Copied text to clipboard.');
      }
      return;
    }

    if (action === 'cut') {
      if (start === end) return;
      const selected = value.slice(start, end);
      await this._copyTextToClipboard(selected);
      ta.value = value.slice(0, start) + value.slice(end);
      ta.setSelectionRange(start, start);
      ta.dispatchEvent(new Event('input'));
      this._setStatusHint('Cut selection to clipboard.');
      return;
    }

    if (action === 'paste') {
      let clip = '';
      try {
        if (navigator.clipboard?.readText) {
          clip = await navigator.clipboard.readText();
        }
      } catch {
        this._setStatusHint('Clipboard paste blocked by browser permission — use Ctrl+V directly.');
        return;
      }
      if (typeof clip === 'string' && clip.length > 0) {
        ta.value = value.slice(0, start) + clip + value.slice(end);
        const caret = start + clip.length;
        ta.setSelectionRange(caret, caret);
        ta.dispatchEvent(new Event('input'));
      }
      return;
    }

    if (action === 'toggleComment') {
      const activeFile = this._getActiveFile();
      const isXdc = activeFile && getFileCategory(activeFile) === 'xdc';
      const prefix = isXdc ? '# ' : '// ';
      const prefixRe = isXdc ? /^(\s*)#\s?/ : /^(\s*)\/\/\s?/;

      const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      let lineEnd = value.indexOf('\n', end);
      if (lineEnd === -1) lineEnd = value.length;
      if (end > start && value[end - 1] === '\n') {
        lineEnd = end - 1;
      }

      const block = value.slice(lineStart, lineEnd);
      const lines = block.split('\n');
      const nonEmpty = lines.filter((l) => l.trim().length > 0);
      const allCommented = nonEmpty.length > 0 && nonEmpty.every((l) => prefixRe.test(l));

      const updatedLines = lines.map((line) => {
        if (line.trim().length === 0) return line;
        if (allCommented) return line.replace(prefixRe, '$1');
        return line.replace(/^(\s*)/, `$1${prefix}`);
      });

      const nextBlock = updatedLines.join('\n');
      ta.value = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
      ta.setSelectionRange(lineStart, lineStart + nextBlock.length);
      ta.dispatchEvent(new Event('input'));
    }
  }

  hwAction(action) {
    const board = this.virtualBoard;
    if (!board) return;
    switch (action) {
      case 'toggleRun':
        if (board.running) {
          board.pause();
        } else if (!this.bitstreamReady || this.pendingBitstream || !this._isVirtualBoardPoweredAndConnected()) {
          this.programDeviceFlow();
        } else {
          board.start();
        }
        break;
      case 'step1':
        board.step?.(1);
        break;
      case 'reset':
        board.reset?.();
        break;
      case 'toggleBounce':
        board.setBounceEnabled?.(!board.bounceEnabled);
        break;
      case 'toggleTurbo':
        board.setTurboMode?.(!board.turboMode);
        break;
      default:
        break;
    }
  }

  _initContextMenu() {
    this.contextMenu = new VivadoContextMenu($('vivado-app') || document.body, {
      getState: () => ({
        project: this.project,
        activeFilePath: this.activeFilePath,
        synthesisResult: this.synthesisResult,
      }),
      openFile: (filePath) => this.openFileInEditor(filePath),
      setTopModule: (modName) => this.setTopModule(modName),
      setSimTop: (simTopName) => this.setSimTop(simTopName),
      renameFile: (filePath) => this.renameFileInProject(filePath),
      duplicateFile: (filePath) => this.duplicateFileInProject(filePath),
      downloadFile: (filePath) => this.downloadSingleFile(filePath),
      deleteFile: (filePath) => this.deleteFileFromProject(filePath),
      openImportModal: (defaultCategory) => this._openAddSourceModal('import', defaultCategory || 'verilog'),
      openCreateModal: (defaultCategory) => this._openAddSourceModal('create', defaultCategory || 'verilog'),
      expandAllSources: () => {
        this.collapsedSourceGroups.clear();
        this.collapsedInstances.clear();
        this.sourcesExpanded = true;
        this._renderSourcesTree();
      },
      collapseAllSources: () => {
        ALL_SOURCE_GROUP_KEYS.forEach((k) => this.collapsedSourceGroups.add(k));
        this._allCollapsibleInstanceKeys?.forEach((k) => this.collapsedInstances.add(k));
        this.sourcesExpanded = false;
        this._renderSourcesTree();
      },
      refreshSources: () => {
        this._refreshStaticAnalysis();
        this._renderSourcesTree();
      },
      editorAction: (action) => this.editorAction(action),
      openTemplates: () => this._openTemplates(),
      runLinter: () => this.runLinterFlow(),
      runSynthesis: () => this.runSynthesisFlow({ switchToSchematic: false }),
      runSimulation: () => this.runSimulationFlow(),
      runImplementation: () => this.runImplementationFlow(),
      generateBitstream: () => this.runGenerateBitstreamFlow(),
      openSchematic: (mode) => this.openSchematicFlow(mode || 'rtl'),
      openReports: () => {
        this.activateDockPanel('dock-reports');
        if (this.synthesisResult) renderReportsPanel($('reports-mount'), this.synthesisResult);
      },
      resetRuns: () => this.resetDesignRuns(),
      copyText: (text) => this._copyTextToClipboard(text),
      clearTcl: () => {
        this.tclConsole?.clear?.();
      },
      clearLog: () => {
        this._appendCompilerLog('', true);
      },
      clearMessages: () => {
        this._setMessages([]);
      },
      hwAction: (action) => this.hwAction(action),
      autoAssignPins: () => this._executeMenuCommand('auto-assign-pins'),
      openHardwareManager: () => this.openHardwareManagerFlow(),
      openSettings: () => this._openSettingsModal(),
    });
  }

  _renderProjectSummary() {
    if (!this.project) return;
    const setText = (id, text) => {
      const el = $(id);
      if (el) el.textContent = text;
    };

    const targetInfo = this._getTargetPartInfo();
    setText('summary-project-name', this.project.name);
    setText(
      'summary-project-location',
      this.project.locationPath || `projects/${this.project.id || this.project.name}/${this.project.name}.xpr`
    );
    setText('summary-part', targetInfo.part);
    setText(
      'summary-board',
      `${targetInfo.boardName} (${targetInfo.package}, Speed ${targetInfo.speed}, ${targetInfo.clockMhz} MHz ${targetInfo.clockPin})`
    );
    setText('summary-synth-part', targetInfo.part);
    setText('summary-impl-part', targetInfo.part);
    setText('summary-top-module', this.project.topModule || '(auto)');
    const settings = getDefaultProjectSettings(this.project);
    setText('summary-target-language', settings.general.targetLanguage || 'Verilog');
    setText('summary-synth-strategy', settings.synthesis.strategy);
    setText('summary-synth-report-strategy', settings.synthesis.reportStrategy);
    setText('summary-impl-strategy', settings.implementation.strategy);
    setText('summary-impl-report-strategy', settings.implementation.reportStrategy);

    const s = this.synthesisResult;
    const u = s?.utilization || {};
    const t = s?.timing || {};
    const drcList = runVivadoDrc(this._getTopPorts(), parseXdc(this._getProjectXdcText(), this._getTopPorts()), u);
    const drcErrList = drcList.filter((d) => d.severity === 'ERROR');
    const drcErr = drcErrList.length;
    const drcHardErr = drcErrList.filter((d) => !isDeferredPinDrcMessage(d)).length;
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

    const synthDisplayMsgs = s
      ? this._deduplicateMessages(s.synthMessages || this._stageDrcMessages(s.messages || [], { deferPinDrc: true }))
      : [];
    const msgErr = synthDisplayMsgs.filter((m) => String(m.severity || '').toUpperCase() === 'ERROR').length;
    const msgWarn = synthDisplayMsgs.filter((m) => String(m.severity || '').toUpperCase() === 'WARNING').length;
    setText('summary-synth-msgs', s ? `${msgErr} errors, ${msgWarn} warnings` : 'No errors or warnings');

    const implStatusEl = $('summary-impl-status');
    if (implStatusEl) {
      if (this.bitstreamReady && this.pendingBitstream) {
        implStatusEl.innerHTML = '<span class="status-warn">▲ Bitstream Ready (Plug Micro-USB J4)</span>';
      } else if (this.bitstreamReady) {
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
      if (drcErr === 0) {
        drcStatusEl.innerHTML = '<span class="status-ok">✓ Clean (Bitgen Ready)</span>';
      } else if (!this.implComplete && drcHardErr === 0) {
        drcStatusEl.innerHTML = `<span class="status-warn">▲ ${drcErr} Pin Constraint(s) Pending (.xdc before Bitstream)</span>`;
      } else {
        drcStatusEl.innerHTML = `<span class="status-err">✖ ${drcErr} Blocking Error(s)</span>`;
      }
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

    updateBar('lut', u.lut || 0, targetInfo.maxLut);
    updateBar('ff', u.ff || 0, targetInfo.maxFf);
    updateBar('bram', u.bram || 0, targetInfo.maxBram);
    updateBar('dsp', u.dsp || 0, targetInfo.maxDsp);
    updateBar('io', u.iob || 0, targetInfo.maxIo);
  }

  _renderDesignRunsTable() {
    const tbody = $('design-runs-tbody');
    if (!tbody) return;
    const s = this.synthesisResult;
    const u = s?.utilization || {};
    const t = s?.timing || {};
    const p = s?.power || {};
    const ir = this.implResult;
    const iu = ir?.utilization || u;
    const it = ir?.timing || t;
    const ip = ir?.power || p;

    const oodSuffix = this.runOutOfDate ? ' (Out-of-date)' : '';
    const synthStatus = !s
      ? 'Not started'
      : s.ok
        ? `synth_design Complete!${oodSuffix}`
        : 'synth_design Failed';
    const synthIcon = s?.ok ? '<span class="run-check">✓</span>' : s && !s.ok ? '<span style="color:var(--viv-red-err);font-weight:700;margin-right:4px;">✖</span>' : '';

    const implStatus = this.bitstreamReady
      ? `write_bitstream Complete!${oodSuffix}`
      : this.implComplete
        ? `route_design Complete!${oodSuffix}`
        : 'Not started';
    const implIcon = this.implComplete ? '<span class="run-check">✓</span>' : '';

    const settings = getDefaultProjectSettings(this.project);
    const synthStrat = settings.synthesis.strategy;
    const implStrat = settings.implementation.strategy;

    tbody.innerHTML = `
      <tr>
        <td>▾ ${synthIcon}<strong>synth_1</strong></td>
        <td>constrs_1</td>
        <td>${escapeHtml(synthStatus)}</td>
        <td title="${escapeHtml(synthStrat)}">${escapeHtml(synthStrat)}</td>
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
        <td title="${escapeHtml(implStrat)}">${escapeHtml(implStrat)}</td>
        <td class="num">${this.implComplete ? fmtNum(it.wns, 3) : '—'}</td>
        <td class="num">${this.implComplete ? fmtNum(it.tns, 3) : '—'}</td>
        <td class="num">${this.implComplete ? fmtNum(it.whs, 3) : '—'}</td>
        <td class="num">${this.implComplete ? fmtNum(it.ths, 3) : '—'}</td>
        <td class="num">${this.implComplete ? `${fmtNum(ip.totalW, 3)} W` : '—'}</td>
        <td class="num">${this.implComplete ? (it.logicLevels ?? t.logicLevels ?? '—') : '—'}</td>
        <td class="num">${this.implComplete ? (iu.sliceLuts ?? iu.lut ?? 0) : '—'}</td>
        <td class="num">${this.implComplete ? (iu.sliceRegisters ?? iu.ff ?? 0) : '—'}</td>
        <td class="num">${this.implComplete ? (iu.bram ?? 0) : '—'}</td>
        <td class="num">${this.implComplete ? (iu.dsp ?? 0) : '—'}</td>
      </tr>
    `;
  }

  _deduplicateMessages(rawMsgs) {
    if (!Array.isArray(rawMsgs) || rawMsgs.length === 0) return [];
    const seen = new Set();
    const out = [];
    for (const m of rawMsgs) {
      if (!m || typeof m !== 'object') continue;
      const severity = String(m.severity || 'INFO').trim().toUpperCase();
      const code = String(m.code || m.id || 'Vivado').trim().toUpperCase();
      const text = String(m.message ?? m.text ?? '').replace(/\s+/g, ' ').trim();
      const file = String(m.file || '').trim().toLowerCase();
      const line = m.line !== undefined && m.line !== null && m.line !== '' ? String(m.line).trim() : '';
      const key = `${severity}|${code}|${text}|${file}|${line}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        ...m,
        severity,
        code: m.code || m.id || 'Vivado',
        message: m.message ?? m.text ?? '',
      });
    }
    return out;
  }

  _stageDrcMessages(rawMsgs, { deferPinDrc = false } = {}) {
    if (!Array.isArray(rawMsgs)) return [];
    return rawMsgs.map((m) => {
      if (!m || typeof m !== 'object') return m;
      if (deferPinDrc && isDeferredPinDrcMessage(m)) {
        const baseText = String(m.message ?? m.text ?? '').trim();
        const nextText = baseText.includes('[Deferred to Bitstream]')
          ? baseText
          : `${baseText} ${DEFERRED_DRC_NOTE}`.trim();
        return {
          ...m,
          severity: 'INFO',
          deferredDrc: true,
          message: nextText,
        };
      }
      return m;
    });
  }

  _setMessages(newMsgs) {
    this.messages = this._deduplicateMessages(Array.isArray(newMsgs) ? newMsgs : []);
    this._renderMessagesList();
    this.codeEditor?.setDiagnostics?.(this.messages, this.activeFilePath);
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

  _renderProperties(title, rows, meta = {}) {
    if (this.propertiesInspector?.showObject) {
      this.propertiesInspector.showObject(title, rows, meta);
      return;
    }
    const titleEl = $('properties-object-title');
    const body = $('properties-content');
    if (!body) return;
    if (titleEl) titleEl.textContent = title || 'Properties';
    if (!Array.isArray(rows) || rows.length === 0) {
      body.innerHTML = '<div style="padding:16px;color:var(--viv-text-muted);text-align:center;">Select an object to see properties</div>';
      return;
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

  _showProperties(obj) {
    if (!obj) {
      this._renderProperties('Properties', [], {});
      return;
    }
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
    const meta = {
      kind: obj.kind || '',
      file: obj.meta?.file || obj.file || obj.properties?.File || '',
      line: obj.meta?.line || obj.line || null,
      cellName: obj.meta?.cellName || (obj.kind === 'cell' || obj.kind === 'netlist_cell' || obj.kind === 'placed_site' ? obj.name : ''),
      canFocusSchematic: Boolean(obj.meta?.canFocusSchematic || obj.kind === 'cell' || obj.kind === 'netlist_cell' || obj.kind === 'placed_site'),
      canFocusDevice: Boolean(obj.meta?.canFocusDevice || ((obj.kind === 'cell' || obj.kind === 'netlist_cell' || obj.kind === 'placed_site') && this.implComplete)),
      ...(obj.meta || {}),
    };
    this._renderProperties(obj.name || 'Properties', rows, meta);
  }

  _renderBlockDesignCanvas() {
    if (!this.project) return;
    this.blockDesignStudio?.loadFromProject?.(this.project);
  }

  /* --------------------------------------------------------------------------
   * Core Vivado Flows (Linter, Simulation, Synthesis, Implementation, Bitstream, HW)
   * ------------------------------------------------------------------------ */
  _updateTopStatusBadge(text, state = 'neutral') {
    const el = $('top-status-badge');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('is-ok', 'is-running', 'is-err', 'is-error', 'is-warn');
    el.removeAttribute('data-state');
    if (state === 'ok') {
      el.classList.add('is-ok');
      el.setAttribute('data-state', 'ok');
    } else if (state === 'running') {
      el.classList.add('is-running');
      el.setAttribute('data-state', 'running');
    } else if (state === 'warn') {
      el.classList.add('is-warn');
      el.setAttribute('data-state', 'warn');
    } else if (state === 'err' || state === 'error') {
      el.classList.add('is-err', 'is-error');
      el.setAttribute('data-state', 'error');
    }
  }

  _setStatusHint(text, tone = 'neutral') {
    const el = $('statusbar-hint');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('is-warn', 'is-ok');
    if (tone === 'warn') el.classList.add('is-warn');
    else if (tone === 'ok') el.classList.add('is-ok');
  }

  _setContextBanner(text, subText = '') {
    const el = $('workspace-context-banner-title');
    if (!el) return;
    if (subText) {
      el.innerHTML = `${escapeHtml(text)} <span class="banner-sub">${escapeHtml(subText)}</span>`;
    } else {
      el.textContent = text;
    }
  }

  _updateContextBanner(modeOverride = null) {
    if (modeOverride) this.bannerMode = modeOverride;
    const projName = this.project?.name || 'project_1';
    const targetInfo = this._getTargetPartInfo();
    const partSub = `(${targetInfo.part})`;

    switch (this.bannerMode) {
      case 'elaborated':
        this._setContextBanner(`ELABORATED RTL DESIGN - ${projName}`, partSub);
        break;
      case 'synthesized':
        this._setContextBanner(`SYNTHESIZED DESIGN (Artix-7 XC7) - ${projName}`, partSub);
        break;
      case 'implemented':
        this._setContextBanner(`IMPLEMENTED DESIGN (${targetInfo.family}) - ${projName}`, partSub);
        break;
      case 'simulation':
        this._setContextBanner(
          `SIMULATION (Behavioral) - ${this.project?.simTop || projName}`,
          `(${projName})`
        );
        break;
      case 'io-planning':
        this._setContextBanner(`I/O PLANNING (${targetInfo.package}) - ${projName}`, partSub);
        break;
      case 'hardware':
        this._setContextBanner(
          `HARDWARE MANAGER - ${projName}`,
          `(Virtual ${targetInfo.boardName} — ${targetInfo.device})`
        );
        break;
      case 'block-design':
        this._setContextBanner(`IP INTEGRATOR - ${projName}`, partSub);
        break;
      case 'project':
      default:
        this._setContextBanner(`PROJECT MANAGER - ${projName}`, partSub);
        break;
    }
  }

  resetDesignRuns() {
    this.synthesisResult = null;
    this.implResult = null;
    this.implComplete = false;
    this.bitstreamReady = false;
    this.pendingBitstream = false;
    this.virtualBoard?.setBitfileLoaded?.(false, '');
    this.hwDebugStudio?.setSimulator?.(null);
    this._syncBreadboardSimulator(null);
    this._syncHardwareDebugState();
    this.netlistTree?.clear?.();
    this._updateTopStatusBadge('Ready', 'neutral');
    this._renderAllProjectViews();
    this.tclConsole?.print('INFO: [Runs] Reset synth_1 and impl_1 successfully.', 'info');
  }

  async runLinterFlow() {
    if (this.isBusy || !this.project) return null;
    this._syncProjectTopModules({ log: true });
    this._renderSourcesTree();
    this._renderProjectSummary();
    this.isBusy = true;
    this._updateTopStatusBadge('Running RTL Linter...', 'running');
    this._setStatusHint('Running Yosys RTL Linter on Design Sources...');
    this.tclConsole?.print(`INFO: [RTL Linter] Checking ${this.project.topModule}...`, 'info');

    try {
      const designFiles = this.project.files.filter((f) => getFileCategory(f) === 'verilog');
      const res = await runLinter(designFiles, { topModule: this.project.topModule });
      this._appendCompilerLog(res.log || '', true);
      const stagedMsgs = this._stageDrcMessages(res.messages || [], { deferPinDrc: true });
      this._setMessages(stagedMsgs);
      if (res.ok) {
        this._updateTopStatusBadge('RTL Linter Clean', 'ok');
        this.tclConsole?.print(`INFO: [RTL Linter] Passed with 0 errors (${this.messages.length} messages).`, 'info');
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

  _formatSimModeMeta(simMode = 'behavioral') {
    switch (simMode) {
      case 'post-synth-func':
        return {
          mode: 'post-synth-func',
          badge: 'Post-Synth Func',
          title: 'Post-Synthesis Functional Simulation',
          tclFlag: '-mode post-synthesis -type functional',
        };
      case 'post-impl-func':
        return {
          mode: 'post-impl-func',
          badge: 'Post-Impl Func',
          title: 'Post-Implementation Functional Simulation',
          tclFlag: '-mode post-implementation -type functional',
        };
      case 'post-impl-timing':
        return {
          mode: 'post-impl-timing',
          badge: 'Post-Impl Timing',
          title: 'Post-Implementation Timing Simulation',
          tclFlag: '-mode post-implementation -type timing',
        };
      default:
        return {
          mode: 'behavioral',
          badge: 'Behavioral',
          title: 'Behavioral Simulation',
          tclFlag: '-mode behavioral',
        };
    }
  }

  _updateSimModeBadge(simMode = this.currentSimMode) {
    const meta = this._formatSimModeMeta(simMode);
    const el = $('wf-sim-mode-badge');
    if (!el) return;
    el.textContent = meta.badge;
    el.title = `Active Vivado Simulation Mode: ${meta.title}`;
    el.className = `wf-sim-mode-badge mode-${meta.mode}`;
  }

  _updateForceSignalsBadge() {
    const badge = $('wf-xsim-force-count');
    if (!badge) return;
    const count = Array.isArray(this.simForcedSignals) ? this.simForcedSignals.length : 0;
    badge.textContent = String(count);
    badge.hidden = count === 0;
  }

  _openForceSignalModal() {
    const draftForces = (this.simForcedSignals || []).map((f) => ({ ...f }));
    const parsedWf = this.simResult?.waveform || (this.simResult?.vcdText ? parseVcd(this.simResult.vcdText) : null);
    const knownSignals = (parsedWf?.signals || []).map((s) => s.fullName || s.name).filter(Boolean);
    const datalistOpts = knownSignals.map((n) => `<option value="${escapeHtml(n)}"></option>`).join('');

    this._openModal(
      'Vivado xsim — Force Signal (add_force)',
      `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div style="font-size:11.5px;color:var(--viv-text-secondary);">
            Force a constant value or periodic clock onto a simulation signal (re-runs ${escapeHtml(this._formatSimModeMeta(this.currentSimMode).title)}).
          </div>
          <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:8px;">
            <label style="font-size:11.5px;">Signal Path:
              <input id="xsim-force-path" list="xsim-known-signals" type="text" placeholder="e.g. tb_top.rst or uut.sw" style="width:100%;margin-top:3px;padding:4px 6px;font-family:var(--viv-font-mono);" />
              <datalist id="xsim-known-signals">${datalistOpts}</datalist>
            </label>
            <label style="font-size:11.5px;">Force Type:
              <select id="xsim-force-kind" style="width:100%;margin-top:3px;padding:4px 6px;">
                <option value="constant">Force Constant</option>
                <option value="clock">Force Clock</option>
              </select>
            </label>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end;">
            <label style="font-size:11.5px;">Value (e.g. 0, 1, 8'hA5):
              <input id="xsim-force-val" type="text" value="1" style="width:100%;margin-top:3px;padding:4px 6px;font-family:var(--viv-font-mono);" />
            </label>
            <label id="xsim-force-period-wrap" style="font-size:11.5px;display:none;">Clock Period (ns):
              <input id="xsim-force-period" type="number" value="10" min="2" max="100000" step="2" style="width:100%;margin-top:3px;padding:4px 6px;font-family:var(--viv-font-mono);" />
            </label>
            <button type="button" id="btn-xsim-force-add" class="vivado-btn" style="height:27px;">+ Add Force</button>
          </div>
          <div>
            <div style="font-size:11px;font-weight:600;color:var(--viv-text-secondary);margin-bottom:4px;">Active Forced Signals</div>
            <div id="xsim-force-list" class="wf-force-list"></div>
          </div>
        </div>
      `,
      [
        {
          label: 'Clear All',
          onClick: () => {
            draftForces.length = 0;
            renderForceList();
            return true;
          },
        },
        { label: 'Cancel' },
        {
          label: 'Apply & Re-run Sim',
          primary: true,
          onClick: () => {
            this.simForcedSignals = draftForces.map((f) => ({ ...f }));
            this._updateForceSignalsBadge();
            for (const f of this.simForcedSignals) {
              const cmd = f.kind === 'clock'
                ? `add_force {${f.path}} -radix bin {0 0ns} {1 ${Math.max(1, Math.round((Number(f.periodNs) || 10) / 2))}ns} -repeat_every ${Number(f.periodNs) || 10}ns`
                : `add_force {${f.path}} -radix hex {${f.value}}`;
              this.tclConsole?.print(cmd, 'info');
            }
            const rt = Number($('wf-xsim-runtime-input')?.value);
            this.runSimulationFlow({
              simMode: this.currentSimMode,
              runTimeNs: Number.isFinite(rt) && rt > 0 ? rt : null,
              forcedSignals: this.simForcedSignals,
            });
            return false;
          },
        },
      ]
    );

    const pathInput = $('xsim-force-path');
    const kindSel = $('xsim-force-kind');
    const valInput = $('xsim-force-val');
    const periodWrap = $('xsim-force-period-wrap');
    const periodInput = $('xsim-force-period');
    const listEl = $('xsim-force-list');

    const renderForceList = () => {
      if (!listEl) return;
      if (draftForces.length === 0) {
        listEl.innerHTML = '<div style="font-size:11px;color:var(--viv-text-muted);font-style:italic;padding:4px;">No active forced signals.</div>';
        return;
      }
      listEl.innerHTML = draftForces
        .map(
          (f, i) => `
          <div class="wf-force-row">
            <span class="mono">
              <strong>${escapeHtml(f.path)}</strong>
              &nbsp;=&nbsp;${f.kind === 'clock' ? `CLOCK (${escapeHtml(f.periodNs)} ns)` : escapeHtml(f.value)}
            </span>
            <button type="button" class="mini-icon-btn" data-remove-force="${i}" title="Remove force">&times;</button>
          </div>`
        )
        .join('');
      listEl.querySelectorAll('[data-remove-force]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.getAttribute('data-remove-force'));
          if (idx >= 0 && idx < draftForces.length) {
            draftForces.splice(idx, 1);
            renderForceList();
          }
        });
      });
    };

    kindSel?.addEventListener('change', () => {
      const isClk = kindSel.value === 'clock';
      if (periodWrap) periodWrap.style.display = isClk ? 'block' : 'none';
      if (valInput && isClk) valInput.value = '0/1';
      else if (valInput && valInput.value === '0/1') valInput.value = '1';
    });

    $('btn-xsim-force-add')?.addEventListener('click', () => {
      const path = (pathInput?.value || '').trim();
      if (!path) {
        pathInput?.focus();
        return;
      }
      const kind = kindSel?.value === 'clock' ? 'clock' : 'constant';
      const value = (valInput?.value || '1').trim();
      const periodNs = Math.max(2, Number(periodInput?.value) || 10);
      const existingIdx = draftForces.findIndex((f) => f.path === path);
      const entry = { path, kind, value, periodNs };
      if (existingIdx >= 0) draftForces[existingIdx] = entry;
      else draftForces.push(entry);
      if (pathInput) pathInput.value = '';
      renderForceList();
    });

    renderForceList();
  }

  _saveWcfgFile() {
    const baseName = `${this.project?.name || 'waveform'}_${this.currentSimMode || 'behavioral'}`;
    if (typeof this.waveformViewer?.exportWcfgXml !== 'function') {
      this.tclConsole?.print('WARNING: [Waveform] .wcfg export is unavailable in this viewer build.', 'warning');
      return;
    }
    const xml = this.waveformViewer.exportWcfgXml(baseName);
    if (!xml) {
      this.tclConsole?.print('WARNING: [Waveform] No waveform configuration to save. Run a simulation first.', 'warning');
      return;
    }
    const filename = `${baseName}.wcfg`;
    downloadTextFile(filename, xml, 'application/xml;charset=utf-8');
    this.tclConsole?.print(`save_wave_config {${filename}}`, 'info');
    this._setStatusHint(`Saved Vivado waveform configuration: ${filename}`, 'ok');
  }

  async _loadWcfgFile(file) {
    if (!file) return;
    try {
      const xmlText = await file.text();
      if (typeof this.waveformViewer?.importWcfgXml !== 'function') {
        this.tclConsole?.print('WARNING: [Waveform] .wcfg import is unavailable in this viewer build.', 'warning');
        return;
      }
      const ok = this.waveformViewer.importWcfgXml(xmlText);
      if (this.waveformMode !== 'classic') {
        this.setWaveformMode('classic');
      }
      this.tclConsole?.print(`open_wave_config {${file.name}}`, 'info');
      this._setStatusHint(
        ok === false
          ? `Loaded ${file.name} with warnings — verify signal names match active simulation.`
          : `Loaded Vivado waveform configuration: ${file.name}`,
        ok === false ? 'warn' : 'ok'
      );
    } catch (err) {
      this.tclConsole?.print(`ERROR: [Waveform] Failed to load .wcfg "${file.name}": ${err?.message || err}`, 'error');
    }
  }

  async runSimulationFlow({ simMode = 'behavioral', runTimeNs = null, forcedSignals = null } = {}) {
    if (this.isBusy || !this.project) return null;
    const modeMeta = this._formatSimModeMeta(simMode);
    const activeMode = modeMeta.mode;
    this.currentSimMode = activeMode;
    if (forcedSignals !== null) {
      this.simForcedSignals = Array.isArray(forcedSignals) ? forcedSignals : [];
    }
    this._updateSimModeBadge(activeMode);
    this._updateForceSignalsBadge();

    this._syncProjectTopModules({ log: true });
    this._renderSourcesTree();

    // Generate post-synthesis / post-implementation structural netlist when requested
    let netlistVerilog = null;
    if (activeMode === 'post-synth-func') {
      if (!this.synthesisResult?.ok || this.runOutOfDate) {
        this.tclConsole?.print('INFO: [Sim] Running Synthesis before Post-Synthesis Functional Simulation...', 'info');
        const synthRes = await this.runSynthesisFlow({ switchToSchematic: false });
        if (!synthRes?.ok) return null;
      }
      const topMod = this.synthesisResult?.topModule || this.project.topModule;
      netlistVerilog = generateVerilogNetlistFromYosysJson(this.synthesisResult?.xc7Json, topMod, {
        includeTimingDelays: false,
      });
    } else if (activeMode === 'post-impl-func' || activeMode === 'post-impl-timing') {
      if (!this.implComplete || !this.implResult?.ok || this.runOutOfDate) {
        this.tclConsole?.print(`INFO: [Sim] Running Implementation before ${modeMeta.title}...`, 'info');
        const implOk = await this.runImplementationFlow({ openDeviceView: false });
        if (!implOk) return null;
      }
      const topMod = this.synthesisResult?.topModule || this.project.topModule;
      netlistVerilog = generateVerilogNetlistFromYosysJson(this.synthesisResult?.xc7Json, topMod, {
        implResult: this.implResult,
        includeTimingDelays: activeMode === 'post-impl-timing',
      });
    }

    this.isBusy = true;
    const engineSelectEl = $('sim-engine-select');
    if (engineSelectEl && engineSelectEl.value) {
      this.simEnginePref = engineSelectEl.value;
    }
    this._updateTopStatusBadge(`Running ${modeMeta.badge}...`, 'running');
    this._updateWaveformEngineBadge(`Running ${modeMeta.badge}...`, 'running');
    this._setStatusHint(`Compiling & running ${modeMeta.title}...`);
    const explicitRunNs = Number(runTimeNs) > 0 ? Math.round(Number(runTimeNs)) : null;
    this.tclConsole?.print(
      `launch_simulation -simset sim_1 ${modeMeta.tclFlag} -top ${this.project.simTop || '(auto)'} -engine ${this.simEnginePref}${explicitRunNs ? ` -runtime ${explicitRunNs}ns` : ''}`,
      'info'
    );

    try {
      const simFiles = this.project.files.filter((f) => {
        const cat = getFileCategory(f);
        return cat === 'verilog' || cat === 'sim' || cat === 'mem';
      });
      const simRuntimeNs = explicitRunNs || Number(this.project?.settings?.simulation?.runtimeNs) || 200000;
      const res = await runBehavioralSimulation({
        files: simFiles,
        simTop: this.project.simTop,
        maxTimeNs: simRuntimeNs,
        runTimeNs: explicitRunNs || undefined,
        preferBackend: this.backendInfo?.available === true,
        simEngine: this.simEnginePref,
        simMode: activeMode,
        netlistVerilog,
        forcedSignals: this.simForcedSignals,
        onProgress: (ev) => {
          const msg = typeof ev === 'string' ? ev : (ev?.message || '');
          if (!msg) return;
          const badgeMsg = typeof ev === 'object' && typeof ev?.percent === 'number'
            ? `Simulating ${ev.percent}%`
            : msg.length > 32
              ? `${msg.slice(0, 30)}…`
              : msg;
          this._updateTopStatusBadge(badgeMsg, 'running');
          this._updateWaveformEngineBadge(msg, 'running');
          this._setStatusHint(msg);
        },
      });

      this.simResult = res;
      const engineLabel = this._formatSimEngineLabel(res.engine);
      const durationMs = Math.round(Number(res.durationMs) || 0);
      const logLines = [
        `=== ${modeMeta.title} (${engineLabel}) — ${durationMs} ms ===`,
        ...(res.commandLine ? [`$ ${res.commandLine}`] : []),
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
        const sigCount = parsed?.signals?.length || 0;
        this.waveformViewer?.loadWaveform(parsed, res.vcdText || '');
        this._surferLoadedVcdRef = null;
        if (this.waveformMode === 'surfer' && res.vcdText) {
          this._loadVcdIntoSurfer(res);
        }
        this._updateSimModeBadge(activeMode);
        this._updateWaveformEngineBadge(
          `Engine: ${engineLabel} • ${durationMs} ms • ${sigCount} sigs`,
          'ok'
        );
        this.activateWorkspacePanel('panel-waveform');
        this._updateContextBanner('simulation');
        this._updateTopStatusBadge(`${modeMeta.badge} Complete`, 'ok');
        this._setStatusHint(
          `${modeMeta.title} complete (${sigCount} signals captured via ${engineLabel} in ${durationMs} ms).`,
          'ok'
        );
      } else {
        this._updateWaveformEngineBadge(`Engine: ${engineLabel} (Failed)`, 'err');
        this._updateTopStatusBadge('Simulation Failed ✖', 'err');
        this.activateDockPanel('dock-messages');
        this.tclConsole?.print(`ERROR: [Simulation] ${modeMeta.title} failed. Check Messages / Log.`, 'error');
      }
      return res;
    } catch (err) {
      this._updateWaveformEngineBadge('Engine: Simulation Error', 'err');
      this._updateTopStatusBadge('Simulation Error', 'err');
      this.tclConsole?.print(`ERROR: [Simulation] ${err?.message || err}`, 'error');
      return null;
    } finally {
      this.isBusy = false;
    }
  }

  async runSynthesisFlow({ switchToSchematic = false, schematicMode = 'xc7' } = {}) {
    if (this.isBusy || !this.project) return null;
    this._syncProjectTopModules({ log: true });
    this._renderSourcesTree();
    this._renderProjectSummary();
    this.isBusy = true;
    const synthStrat = getDefaultProjectSettings(this.project).synthesis.strategy;
    this._updateTopStatusBadge('Synthesizing (XC7)...', 'running');
    this._setStatusHint(`Running Artix-7 (xc7a35tcpg236-1) Synthesis [${synthStrat}] + Static Timing Analysis...`);
    this.tclConsole?.print(`launch_runs synth_1 -part ${BASYS3_PART.part} -top ${this.project.topModule} -strategy "${synthStrat}"`, 'info');

    try {
      const designFiles = this.project.files.filter((f) => {
        const cat = getFileCategory(f);
        return cat === 'verilog' || cat === 'mem';
      });
      const xdcText = this._getProjectXdcText();
      const res = await runFullSynthesis(designFiles, xdcText, {
        topModule: this.project.topModule,
        preferBackend: this.backendInfo?.available === true,
        settings: this.project.settings,
        onProgress: (ev) => {
          if (!ev?.message) return;
          if (ev.stage === 'fetch' && typeof ev.percent === 'number') {
            this._updateTopStatusBadge(`Loading WASM ${ev.percent}%`, 'running');
          }
          this._setStatusHint(ev.message);
        },
      });

      // res.messages already includes res.drc — do NOT double-add res.drc!
      // Downgrade DRC NSTD-1 / UCIO-1 to INFO during Synthesis to match real Vivado staging.
      const stagedSynthMsgs = this._deduplicateMessages(
        this._stageDrcMessages(res.messages || [], { deferPinDrc: true })
      );
      res.synthMessages = stagedSynthMsgs;

      this.synthesisResult = res;
      this.implResult = null;
      this.implComplete = false;
      this.bitstreamReady = false;
      this.pendingBitstream = false;
      this.runOutOfDate = false;
      this.schematicViewer?.setImplPlacements?.(null, { autoRenderIfActive: false });
      this._appendCompilerLog(res.log || '', true);

      this._setMessages(stagedSynthMsgs);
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
        this._syncNetlistTree();

        const rptMount = $('reports-mount');
        if (rptMount) renderReportsPanel(rptMount, res);

        if (switchToSchematic) {
          this.activateWorkspacePanel('panel-schematic');
          this._updateContextBanner(schematicMode === 'rtl' ? 'elaborated' : 'synthesized');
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
        this._setStatusHint(`Synthesis Complete — LUTs: ${u.lut || 0}, FFs: ${u.ff || 0}, Est. Fmax: ${fmtNum(t.fmaxMhz, 1)} MHz.`, 'ok');
        this._saveProjectRunCache();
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
    if (mode === 'impl' && !this.implComplete) {
      const ok = await this.runImplementationFlow({ openDeviceView: false });
      if (!ok) return;
    } else if (!this.synthesisResult?.ok) {
      const res = await this.runSynthesisFlow({ switchToSchematic: true, schematicMode: mode === 'impl' ? 'xc7' : mode });
      if (!res?.ok) return;
      if (mode !== 'impl') return;
    }
    this.activateWorkspacePanel('panel-schematic');
    const json = mode === 'rtl' ? this.synthesisResult.rtlJson : this.synthesisResult.xc7Json;
    await this.schematicViewer?.renderNetlist(json, {
      mode,
      topModule: this.synthesisResult.topModule || this.project.topModule,
      rtlJson: this.synthesisResult.rtlJson,
      xc7Json: this.synthesisResult.xc7Json,
      implPlacements: mode === 'impl' ? (this.implResult?.cellPlacementsByName || null) : null,
    });
    this._updateContextBanner(mode === 'impl' ? 'implemented' : mode === 'xc7' ? 'synthesized' : 'elaborated');
  }

  async runImplementationFlow({ openDeviceView = false } = {}) {
    if (!this.synthesisResult?.ok) {
      const synth = await this.runSynthesisFlow({ switchToSchematic: false });
      if (!synth?.ok) return false;
    }

    this._updateTopStatusBadge('Running Implementation...', 'running');
    this._setStatusHint('Running opt_design -> place_design -> route_design on Artix-7 xc7a35tcpg236-1...');

    const topPorts = this._getTopPorts();
    const xdcText = this._getProjectXdcText();
    const { parsed: parsedXdc, drc } = this._refreshPinPlannerAndDrc();

    // Run real deterministic Artix-7 opt_design -> place_design -> route_design
    // Matching AMD Vivado 2025.2 Desktop, unconstrained I/O ports are temporarily auto-placed with WARNING
    // and NEVER block Run Implementation (blocking DRC NSTD-1/UCIO-1 happens at Generate Bitstream).
    const vcdText = this.simResult?.vcdText || '';
    const implRes = runArtix7Implementation({
      xc7Json: this.synthesisResult.xc7Json,
      rtlJson: this.synthesisResult.rtlJson,
      topModule: this.synthesisResult.topModule || this.project.topModule,
      topPorts,
      xdcText,
      parsedXdc,
      synthesisResult: this.synthesisResult,
      settings: this.project.settings,
      vcdText,
    });

    this.implResult = implRes;
    this.implComplete = Boolean(implRes?.ok);
    this.runOutOfDate = false;
    this.schematicViewer?.setImplPlacements?.(implRes?.cellPlacementsByName || {}, { autoRenderIfActive: true });

    if (implRes?.log) {
      const implLogText = Array.isArray(implRes.log) ? implRes.log.join('\n') : String(implRes.log);
      if (implLogText.trim()) {
        this._appendCompilerLog('\n' + implLogText, false);
      }
    }

    // Stage DRC messages for Implementation: NSTD-1 / UCIO-1 are WARNINGs here (not blocking errors)
    const nonDrcSynthMsgs = (this.synthesisResult.messages || []).filter((m) => !isDrcDiagnosticMessage(m));
    const implDrcMsgs = (drc || []).map((m) => {
      const id = String(m.id || m.code || '').toUpperCase();
      if (id.includes('NSTD-1') || id.includes('UCIO-1')) {
        return {
          ...m,
          severity: 'WARNING',
          message: `[Implementation Auto-Placed] ${m.message || m.text || ''} (Will block Generate Bitstream until constrained in .xdc)`,
        };
      }
      return m;
    });
    const implWarnings = (implRes?.warnings || []).map((w) => ({
      severity: w.severity || 'WARNING',
      code: w.code || 'Place 30-494',
      text: w.message || w.text || String(w),
    }));
    this._setMessages([...nonDrcSynthMsgs, ...implWarnings, ...implDrcMsgs]);

    this.deviceViewer?.setImplementationResult?.(implRes);
    this._syncNetlistTree();
    this._updateTopStatusBadge('Implementation Complete', 'ok');
    this._renderAllProjectViews();
    const implStrat = getDefaultProjectSettings(this.project).implementation.strategy;
    const wnsDisp = Number.isFinite(implRes?.timing?.wns)
      ? `${fmtNum(implRes.timing.wns, 3)} ns`
      : 'inf';
    this._setStatusHint(
      `Implementation Complete [${implStrat}] (WNS: ${wnsDisp}, Placed: ${implRes?.placements?.length || 0} sites, Routed: ${implRes?.routes?.length || 0} nets).`,
      'ok'
    );
    this.tclConsole?.print(
      `INFO: [Impl] impl_1 Complete [${implStrat}] (opt_design -> place_design -> route_design) — ${implRes?.placements?.length || 0} placed sites, ${implRes?.routes?.length || 0} routed nets, WNS = ${wnsDisp}, Power = ${fmtNum(implRes?.power?.totalW, 3)} W.`,
      'info'
    );

    if (this.implComplete) {
      await this.runTimingSummary({
        stage: 'impl',
        saved: true,
        title: 'Timing Summary - impl_1 (saved)',
        activateDock: true,
      });
    } else {
      this._saveProjectRunCache();
    }

    if (openDeviceView) {
      this.activateWorkspacePanel('panel-device');
      this._updateContextBanner('implemented');
      requestAnimationFrame(() => this.deviceViewer?.fitView?.());
    }
    return true;
  }

  async openDesignToolFlow(stage = 'impl', sub = 'device') {
    const isImpl = stage === 'impl';
    if (isImpl) {
      if (!this.implComplete || !this.implResult) {
        const ok = await this.runImplementationFlow({ openDeviceView: false });
        if (!ok) return;
      }
    } else if (!this.synthesisResult?.ok) {
      const synth = await this.runSynthesisFlow({ switchToSchematic: false });
      if (!synth?.ok) return;
    }

    const modalRoot = $('vivado-modal-root');
    const topPorts = this._getTopPorts();
    const xdcText = this._getProjectXdcText();
    const { parsed: parsedXdc, drc } = this._refreshPinPlannerAndDrc();
    const applyNewXdc = (nextXdc) => {
      this._setProjectXdcText(nextXdc);
      this._refreshPinPlannerAndDrc();
      this.saveProjectToStorage();
      if (this.implComplete) {
        this.runImplementationFlow({ openDeviceView: false });
      }
    };

    if (sub === 'device' || (!sub && isImpl)) {
      this.activateWorkspacePanel('panel-device');
      this._updateContextBanner('implemented');
      if (this.implResult) this.deviceViewer?.setImplementationResult?.(this.implResult);
      requestAnimationFrame(() => this.deviceViewer?.fitView?.());
      return;
    }

    if (sub === 'schematic' || (!sub && !isImpl)) {
      return this.openSchematicFlow(isImpl ? 'impl' : 'xc7');
    }

    if (sub === 'io-planning') {
      this.activateWorkspacePanel('panel-io-planning');
      this._updateContextBanner(isImpl ? 'implemented' : 'synthesized');
      return;
    }

    if (sub === 'constraints-wizard') {
      if (!modalRoot) return;
      openConstraintsWizardModal(
        modalRoot,
        {
          topModule: this.project.topModule,
          topPorts,
          xdcText,
          parsedXdc,
          synthResult: this.synthesisResult,
          implResult: this.implResult,
        },
        { onApplyXdc: applyNewXdc }
      );
      return;
    }

    if (sub === 'timing-constraints') {
      if (!modalRoot) return;
      openTimingConstraintsEditorModal(
        modalRoot,
        {
          xdcText,
          topPorts,
          synthResult: this.synthesisResult,
          implResult: this.implResult,
        },
        { onApplyXdc: applyNewXdc }
      );
      return;
    }

    if (sub === 'timing') {
      await this.runTimingSummary({
        stage,
        saved: false,
        activateDock: true,
      });
      // Keep the workspace Analysis tab updated too if it is currently active
      if (this.activeWorkspacePanel === 'panel-analysis') {
        const analysisMount = $('analysis-view-mount');
        if (analysisMount) {
          renderAnalysisReportView(analysisMount, 'timing', {
            stage,
            topModule: this.synthesisResult?.topModule || this.project.topModule,
            synthResult: this.synthesisResult,
            implResult: isImpl ? this.implResult : null,
            xdcText,
            parsedXdc,
            drcList: drc,
            onShowCriticalPathInDevice: async () => {
              if (!this.implComplete) await this.runImplementationFlow({ openDeviceView: false });
              this.activateWorkspacePanel('panel-device');
              this._updateContextBanner('implemented');
              this.deviceViewer?.highlightCriticalPath?.(true);
              requestAnimationFrame(() => this.deviceViewer?.fitView?.());
            },
            onJumpToFile: (filePath, line) => {
              if (filePath) this.openFileInEditor(filePath, line || 1);
            },
            onOpenConstraintsWizard: () => this.openDesignToolFlow(stage, 'constraints-wizard'),
            onOpenTimingEditor: () => this.openDesignToolFlow(stage, 'timing-constraints'),
            onAutoAssignPins: () => {
              const assigned = autoAssignBasys3Pins(this._getTopPorts());
              const xdc = generateXdc(assigned, [{ name: 'sys_clk_pin', port: 'clk', periodNs: 10.0 }]);
              applyNewXdc(xdc);
              this.openDesignToolFlow(stage, 'drc');
            },
          });
        }
      }
      return;
    }

    if (sub === 'drc' || sub === 'methodology' || sub === 'power') {
      this._openReportInBottomDock(sub, stage, { xdcText, parsedXdc, drc, applyNewXdc });
      if (this.activeWorkspacePanel !== 'panel-analysis') {
        return;
      }
    }

    const analysisMount = $('analysis-view-mount');
    if (!analysisMount) return;
    this.activateWorkspacePanel('panel-analysis');
    this._updateContextBanner(isImpl ? 'implemented' : 'synthesized');

    if (sub === 'dataflow') {
      await renderDataflowView(analysisMount, {
        rtlJson: this.synthesisResult?.rtlJson,
        xc7Json: this.synthesisResult?.xc7Json,
        topModule: this.synthesisResult?.topModule || this.project.topModule,
        implResult: isImpl ? this.implResult : null,
        stage,
        onSelectBlock: (blk) => {
          if (!blk) return;
          this._showProperties({
            kind: 'dataflow_block',
            name: blk.label || blk.id,
            type: blk.role || 'Dataflow Block',
            properties: {
              Stage: isImpl ? 'Implemented' : 'Synthesized',
              Cells: String(blk.cellCount ?? 1),
              Ports: String(blk.portCount ?? 0),
            },
          });
        },
      });
      return;
    }

    const reportMap = {
      timing: 'timing',
      'clock-networks': 'clock-networks',
      'clock-interaction': 'clock-interaction',
      methodology: 'methodology',
      drc: 'drc',
      utilization: 'utilization',
      power: 'power',
    };
    const reportKind = reportMap[sub] || 'timing';
    renderAnalysisReportView(analysisMount, reportKind, {
      stage,
      topModule: this.synthesisResult?.topModule || this.project.topModule,
      synthResult: this.synthesisResult,
      implResult: isImpl ? this.implResult : null,
      xdcText,
      parsedXdc,
      drcList: drc,
      onShowCriticalPathInDevice: async () => {
        if (!this.implComplete) await this.runImplementationFlow({ openDeviceView: false });
        this.activateWorkspacePanel('panel-device');
        this._updateContextBanner('implemented');
        this.deviceViewer?.highlightCriticalPath?.(true);
        requestAnimationFrame(() => this.deviceViewer?.fitView?.());
      },
      onJumpToFile: (filePath, line) => {
        if (filePath) this.openFileInEditor(filePath, line || 1);
      },
      onOpenConstraintsWizard: () => this.openDesignToolFlow(stage, 'constraints-wizard'),
      onOpenTimingEditor: () => this.openDesignToolFlow(stage, 'timing-constraints'),
      onAutoAssignPins: () => {
        const assigned = autoAssignBasys3Pins(this._getTopPorts());
        const xdc = generateXdc(assigned, [{ name: 'sys_clk_pin', port: 'clk', periodNs: 10.0 }]);
        applyNewXdc(xdc);
        this.openDesignToolFlow(stage, 'drc');
      },
    });
  }

  openClosableDockTab(dockId, { activate = true } = {}) {
    const tabBtn = document.querySelector(`#bottom-dock-tabs .dock-tab[data-dock="${dockId}"]`);
    const panel = $(dockId);
    if (tabBtn) tabBtn.hidden = false;
    if (panel) panel.hidden = false;
    if (activate) {
      if (this.uiLayout?.hiddenDock) {
        this.togglePaneVisibility('dock');
      }
      this.activateDockPanel(dockId);
    }
  }

  closeClosableDockTab(dockId) {
    const tabBtn = document.querySelector(`#bottom-dock-tabs .dock-tab[data-dock="${dockId}"]`);
    const panel = $(dockId);
    if (tabBtn) {
      tabBtn.hidden = true;
      tabBtn.classList.remove('active');
      tabBtn.setAttribute('aria-selected', 'false');
    }
    if (panel) {
      panel.hidden = true;
      panel.classList.remove('active');
    }
    if (this.activeDockPanel === dockId) {
      this.activateDockPanel('dock-runs');
    }
  }

  _resetClosableDockTabs() {
    for (const id of CLOSABLE_DOCK_IDS) {
      this.closeClosableDockTab(id);
    }
  }

  _openReportInBottomDock(kind, stage, { xdcText, parsedXdc, drc, applyNewXdc } = {}) {
    const dockMap = {
      drc: { dockId: 'dock-drc', mountId: 'dock-drc-mount' },
      methodology: { dockId: 'dock-methodology', mountId: 'dock-methodology-mount' },
      power: { dockId: 'dock-power', mountId: 'dock-power-mount' },
    };
    const info = dockMap[kind];
    if (!info) return;
    const mount = $(info.mountId);
    if (!mount) return;
    const isImpl = stage === 'impl';
    const effXdcText = xdcText ?? this._getProjectXdcText();
    const drcInfo = parsedXdc && drc ? { parsed: parsedXdc, drc } : this._refreshPinPlannerAndDrc();
    const effApplyXdc = applyNewXdc || ((nextXdc) => {
      this._setProjectXdcText(nextXdc);
      this._refreshPinPlannerAndDrc();
      this.saveProjectToStorage();
      if (this.implComplete) {
        this.runImplementationFlow({ openDeviceView: false });
      }
    });

    this.openClosableDockTab(info.dockId, { activate: true });
    renderAnalysisReportView(mount, kind, {
      stage,
      topModule: this.synthesisResult?.topModule || this.project?.topModule,
      synthResult: this.synthesisResult,
      implResult: isImpl ? this.implResult : null,
      xdcText: effXdcText,
      parsedXdc: drcInfo.parsed,
      drcList: drcInfo.drc,
      onShowCriticalPathInDevice: async () => {
        if (!this.implComplete) await this.runImplementationFlow({ openDeviceView: false });
        this.activateWorkspacePanel('panel-device');
        this._updateContextBanner('implemented');
        this.deviceViewer?.highlightCriticalPath?.(true);
        requestAnimationFrame(() => this.deviceViewer?.fitView?.());
      },
      onJumpToFile: (filePath, line) => {
        if (filePath) this.openFileInEditor(filePath, line || 1);
      },
      onOpenConstraintsWizard: () => this.openDesignToolFlow(stage, 'constraints-wizard'),
      onOpenTimingEditor: () => this.openDesignToolFlow(stage, 'timing-constraints'),
      onAutoAssignPins: () => {
        const assigned = autoAssignBasys3Pins(this._getTopPorts());
        const xdc = generateXdc(assigned, [{ name: 'sys_clk_pin', port: 'clk', periodNs: 10.0 }]);
        effApplyXdc(xdc);
        this._openReportInBottomDock('drc', stage);
      },
    });
  }

  async runTimingSummary({ stage = this.implComplete ? 'impl' : 'synth', saved = false, title = null, activateDock = true } = {}) {
    if (!this.project) return null;
    if (stage === 'impl' && (!this.implComplete || !this.implResult)) {
      const ok = await this.runImplementationFlow({ openDeviceView: false });
      if (!ok) return null;
    } else if (!this.synthesisResult?.ok) {
      const synth = await this.runSynthesisFlow({ switchToSchematic: false });
      if (!synth?.ok) return null;
    }

    const xdcText = this._getProjectXdcText();
    const { parsed: parsedXdc } = this._refreshPinPlannerAndDrc();
    const topModule = this.synthesisResult?.topModule || this.project.topModule || 'top';

    const snapTitle = title || (saved
      ? `Timing Summary - ${stage === 'impl' ? 'impl_1' : 'synth_1'} (saved)`
      : `Timing Summary - timing_${this._timingSnapshotSeq++}`);

    const snapshot = {
      id: saved ? `saved_${stage}` : `timing_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: snapTitle,
      saved: Boolean(saved),
      stage,
      synthesisResult: this.synthesisResult,
      implResult: stage === 'impl' ? this.implResult : null,
      project: this.project,
      xdcText,
      topModule,
      parsedXdc,
      createdAt: new Date().toISOString(),
    };

    if (saved) {
      const existingIdx = this.timingSnapshots.findIndex((s) => s.id === snapshot.id || (s.saved && s.stage === stage));
      if (existingIdx >= 0) {
        this.timingSnapshots[existingIdx] = snapshot;
      } else {
        this.timingSnapshots.unshift(snapshot);
      }
    } else {
      this.timingSnapshots.push(snapshot);
    }

    this.activeTimingSnapshotId = snapshot.id;
    this.openClosableDockTab('dock-timing', { activate: activateDock });
    this._renderTimingDockPanel();
    this._saveProjectRunCache();
    return snapshot;
  }

  _renderTimingDockPanel() {
    const mountEl = $('dock-timing-mount');
    if (!mountEl) return;
    renderVivadoTimingDockPanel(mountEl, {
      snapshots: this.timingSnapshots,
      activeSnapshotId: this.activeTimingSnapshotId,
      onSelectSnapshot: (snapId) => {
        this.activeTimingSnapshotId = snapId;
        this._renderTimingDockPanel();
      },
      onCloseSnapshot: (snapId) => {
        this.timingSnapshots = this.timingSnapshots.filter((s) => s.id !== snapId);
        if (this.timingSnapshots.length === 0) {
          this.activeTimingSnapshotId = null;
          this.closeClosableDockTab('dock-timing');
        } else {
          if (this.activeTimingSnapshotId === snapId) {
            this.activeTimingSnapshotId = this.timingSnapshots[this.timingSnapshots.length - 1].id;
          }
          this._renderTimingDockPanel();
        }
        this._saveProjectRunCache();
      },
      onRerunTiming: () => {
        this.runTimingSummary({
          stage: this.implComplete ? 'impl' : 'synth',
          saved: false,
          activateDock: true,
        });
      },
      onHighlightPath: async (pathInfo) => {
        if (!this.implComplete) {
          const ok = await this.runImplementationFlow({ openDeviceView: false });
          if (!ok) return;
        }
        this.activateWorkspacePanel('panel-device');
        this._updateContextBanner('implemented');
        this.deviceViewer?.highlightCriticalPath?.(true, pathInfo);
        requestAnimationFrame(() => this.deviceViewer?.fitView?.());
      },
      onSaveReport: (reportText, filename) => {
        const fname = filename || `${this.project?.topModule || 'design'}_timing_summary.rpt`;
        downloadTextFile(fname, String(reportText || ''), 'text/plain;charset=utf-8');
        this._setStatusHint(`Saved timing report: ${fname}`);
      },
    });
  }

  _isVirtualBoardPoweredAndConnected() {
    if (!this.virtualBoard) return false;
    if (typeof this.virtualBoard.isPoweredAndConnected === 'function') {
      return Boolean(this.virtualBoard.isPoweredAndConnected());
    }
    return true;
  }

  _notifyConnectBasys3Board() {
    const hint = 'Bitstream ready — Plug Micro-USB cable (J4) on the Virtual Basys 3 board, then click Program Device.';
    this._updateTopStatusBadge('Plug Micro-USB (J4)', 'warn');
    this._setStatusHint(hint, 'warn');
    this.tclConsole?.print(`INFO: [Hardware] ${hint}`, 'info');
  }

  _terminateHardwareSimulator() {
    if (this.jitSim) {
      try {
        this.jitSim.pauseWorkerLoop?.();
        this.jitSim.terminate?.();
      } catch {
        /* ignore worker teardown errors */
      }
      this.jitSim = null;
    }
  }

  _createHardwareSimulator() {
    this._terminateHardwareSimulator();
    return new Basys3WorkerSimClient({ preferWorker: true });
  }

  _syncBreadboardSimulator(sim) {
    this.breadboardStudio?.attachSimulator?.(sim || null);
    if (sim) {
      if (this._activeBreadboardCycleHook) {
        sim.setPmodCycleCallback?.(this._activeBreadboardCycleHook);
      }
      this.breadboardStudio?.syncToWorker?.();
    }
  }

  _programPendingBitstreamToBoard({ fromQspi = false } = {}) {
    if (!this.virtualBoard || !this.project) return false;
    if (!this.jitSim) {
      if (!this.synthesisResult?.simJson) return false;
      const topPorts = this._getTopPorts();
      const parsedXdc = parseXdc(this._getProjectXdcText(), topPorts);
      const pinMap = {};
      for (const [portBit, cfg] of Object.entries(parsedXdc.ports || {})) {
        if (cfg.pin) pinMap[portBit] = cfg.pin;
      }
      const sim = this._createHardwareSimulator();
      sim.compile(
        this.synthesisResult.simJson,
        this.synthesisResult.topModule || this.project.topModule,
        pinMap
      );
      this.jitSim = sim;
    }
    this.virtualBoard.attachSimulator?.(this.jitSim, this.synthesisResult);
    this.hwDebugStudio?.setSimulator?.(this.jitSim);
    this._syncBreadboardSimulator(this.jitSim);
    this.breadboardStudio?.syncToWorker?.();
    this.virtualBoard.setBitfileLoaded?.(true, this.project.topModule);
    this.virtualBoard.setTurboMode?.(Boolean(this.project.recommendedTurbo));
    this.virtualBoard.start?.();
    this.pendingBitstream = false;
    this._syncHardwareDebugState();
    this._updateTopStatusBadge(fromQspi ? 'Booted from QSPI' : 'Device Programmed', 'ok');
    this._renderAllProjectViews();
    this._setStatusHint(
      fromQspi
        ? `Virtual Basys 3 auto-booted "${this.project.topModule}.bit" from QSPI Flash S25FL032P!`
        : `Virtual Basys 3 running "${this.project.topModule}.bit" — flip switches, press buttons, or observe 7-Seg / VGA / UART!`,
      'ok'
    );
    this.tclConsole?.print(
      fromQspi
        ? `INFO: [Labtools 27-3165] Auto-booted "${this.project.topModule}.bit" from QSPI Flash S25FL032P on USB J4 power-up.`
        : `INFO: [Labtools 27-3164] End of startup status: HIGH — Programmed "${this.project.topModule}.bit" onto xc7a35t_0.`,
      'info'
    );
    return true;
  }

  _loadQspiFlashMeta() {
    try {
      const raw = localStorage.getItem(QSPI_FLASH_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  _saveQspiFlashMeta(meta) {
    try {
      localStorage.setItem(QSPI_FLASH_STORAGE_KEY, JSON.stringify(meta));
    } catch {
      /* ignore quota */
    }
  }

  _clearQspiFlashMeta() {
    try {
      localStorage.removeItem(QSPI_FLASH_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }

  _syncHardwareDebugState() {
    if (this._syncingHardwareDebugState) return;
    this._syncingHardwareDebugState = true;
    try {
      const qspi = this._loadQspiFlashMeta();
      const usbConnected = this._isVirtualBoardPoweredAndConnected();
      const bitfileLoaded = Boolean(this.virtualBoard?.bitfileLoaded);
      const designName = this.project?.topModule || this.project?.name || '';
      const vivadoCliAvailable = Boolean(this.backendInfo?.engines?.vivado);

      this.virtualBoard?.setQspiState?.(Boolean(qspi), qspi?.topModule || '', { silent: true });
      this.hwDebugStudio?.setConnectionState?.({
        usbConnected,
        bitfileLoaded,
        designName,
        qspiFlashed: Boolean(qspi),
        qspiDesignName: qspi?.topModule || '',
        vivadoCliAvailable,
      });
    } finally {
      this._syncingHardwareDebugState = false;
    }
  }

  _programQspiFlash() {
    if (!this.project) return;
    const topMod = this.project.topModule || this.project.name || 'top';
    const meta = {
      projectId: this.project.id || this.project.name || 'project_1',
      topModule: topMod,
      flashedAt: new Date().toISOString(),
    };
    this._saveQspiFlashMeta(meta);
    this._syncHardwareDebugState();
    this.tclConsole?.print(
      `INFO: [Labtools 27-3164] QSPI Flash S25FL032P programmed with "${topMod}.mcs" (non-volatile auto-boot enabled).`,
      'info'
    );
    this._setStatusHint(`QSPI Flash S25FL032P programmed with "${topMod}" — will auto-boot on USB J4 reconnect.`, 'ok');
  }

  _eraseQspiFlash() {
    this._clearQspiFlashMeta();
    this._syncHardwareDebugState();
    this.tclConsole?.print(
      'INFO: [Labtools 27-3166] Erased QSPI Flash S25FL032P configuration memory.',
      'info'
    );
    this._setStatusHint('Erased QSPI Flash S25FL032P.', 'neutral');
  }

  _openIlaCaptureInWaveform(vcdText, name = 'hw_ila_1') {
    if (!vcdText) {
      this.tclConsole?.print('WARNING: [Labtools 27-3406] No ILA capture VCD data available to open.', 'warning');
      return;
    }
    const captureName = String(name || 'hw_ila_1').trim();
    const parsed = parseVcd(vcdText);
    const sigCount = parsed?.signals?.length || 0;

    this.simResult = {
      ok: true,
      engine: 'hw_ila',
      simTop: captureName,
      vcdText,
      waveform: parsed,
    };

    this.waveformViewer?.loadWaveform?.(parsed, vcdText);
    this._surferLoadedVcdRef = vcdText;
    this.surferViewer?.loadVcd?.(vcdText, {
      topScope: captureName,
      scopes: Array.isArray(parsed?.scopes) ? parsed.scopes : undefined,
      filename: `${captureName}.vcd`,
      isDark: this._isDarkTheme(),
    });

    this.activateWorkspacePanel('panel-waveform');
    this._updateContextBanner('simulation');

    const modeBadge = $('wf-sim-mode-badge');
    if (modeBadge) {
      modeBadge.textContent = 'ILA Hardware Capture';
      modeBadge.title = `Hardware ILA Capture: ${captureName}`;
      modeBadge.className = 'wf-sim-mode-badge mode-ila';
    }
    this._updateWaveformEngineBadge(`Engine: Hardware ILA • ${sigCount} probe(s)`, 'ok');
    this._setStatusHint(`Opened ILA capture "${captureName}" (${sigCount} probes) in Waveform Viewer.`, 'ok');
    this.tclConsole?.print(
      `INFO: [Labtools 27-3405] Loaded ILA capture "${captureName}" (${sigCount} signals) into Surfer & Classic Waveform Viewers.`,
      'info'
    );
  }

  async _fetchSerialBridgeStatus() {
    if (!this.backendInfo?.available) {
      const offline = { running: false, host: '127.0.0.1', tcpPort: 7777, tcpClients: 0 };
      this._serialBridgeRunning = false;
      this._serialBridgeStatus = offline;
      this.uartTerminal?.setTcpBridgeStatus?.(offline);
      return offline;
    }
    try {
      const resp = await fetch('/api/serial-bridge/status');
      if (resp.ok) {
        const data = await resp.json();
        this._serialBridgeRunning = Boolean(data.running);
        this._serialBridgeStatus = {
          running: Boolean(data.running),
          host: data.host || '127.0.0.1',
          tcpPort: Number(data.tcpPort) || 7777,
          tcpClients: Number(data.tcpClients) || 0,
        };
        this.uartTerminal?.setTcpBridgeStatus?.(this._serialBridgeStatus);
        return this._serialBridgeStatus;
      }
    } catch {
      /* ignore offline error */
    }
    return this._serialBridgeStatus;
  }

  async _toggleSerialTcpBridge(enable, port = 7777) {
    if (!this.backendInfo?.available) {
      const msg = 'TCP Serial Bridge requires the local Node hybrid server (run "npm start").';
      this._setStatusHint(msg, 'warn');
      this.tclConsole?.print(`WARNING: [Serial Bridge] ${msg}`, 'warning');
      this.uartTerminal?.setTcpBridgeStatus?.({ running: false, host: '127.0.0.1', tcpPort: Number(port) || 7777, tcpClients: 0 });
      return null;
    }

    const shouldStart = typeof enable === 'boolean' ? enable : !this._serialBridgeRunning;
    const tcpPort = Number(port) || 7777;
    try {
      const resp = await fetch(shouldStart ? '/api/serial-bridge/start' : '/api/serial-bridge/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(shouldStart ? { port: tcpPort } : {}),
      });
      const data = await resp.json();
      this._serialBridgeRunning = Boolean(data.running);
      this._serialBridgeStatus = {
        running: Boolean(data.running),
        host: data.host || '127.0.0.1',
        tcpPort: Number(data.tcpPort) || tcpPort,
        tcpClients: Number(data.tcpClients) || 0,
      };
      this.uartTerminal?.setTcpBridgeStatus?.(this._serialBridgeStatus);
      if (this._serialBridgeRunning) {
        this.tclConsole?.print(
          `INFO: [Serial Bridge] TCP UART bridge listening on ${this._serialBridgeStatus.host}:${this._serialBridgeStatus.tcpPort} (Python/pyserial socket:// ready).`,
          'info'
        );
        this._setStatusHint(`UART TCP Bridge active on ${this._serialBridgeStatus.host}:${this._serialBridgeStatus.tcpPort}.`, 'ok');
      } else {
        this.tclConsole?.print('INFO: [Serial Bridge] TCP UART bridge stopped.', 'info');
        this._setStatusHint('UART TCP Bridge stopped.');
      }
      return this._serialBridgeStatus;
    } catch (err) {
      this.tclConsole?.print(`ERROR: [Serial Bridge] ${err?.message || err}`, 'error');
      return null;
    }
  }

  _handleBoardConnectionChange(connState = {}) {
    const ready = typeof connState?.ready === 'boolean'
      ? connState.ready
      : typeof connState?.connected === 'boolean'
        ? connState.connected
        : this._isVirtualBoardPoweredAndConnected();

    if (ready) {
      const qspi = this._loadQspiFlashMeta();
      const qspiMatchesCurrent = Boolean(
        qspi &&
        this.project &&
        (qspi.projectId === this.project.id || qspi.topModule === this.project.topModule)
      );

      if (this.bitstreamReady && this.jitSim && (this.pendingBitstream || !this.virtualBoard?.bitfileLoaded)) {
        if (qspiMatchesCurrent) {
          this._programPendingBitstreamToBoard({ fromQspi: true });
          return;
        }
        this._updateTopStatusBadge('Basys 3 Ready to Program', 'ok');
        this._setStatusHint(
          `Basys 3 Connected (xc7a35t_0 detected) — Click Program Device to load "${this.project?.topModule || 'top'}.bit".`,
          'ok'
        );
        this.tclConsole?.print(
          `INFO: [Hardware] Target xc7a35t_0 connected (Micro-USB J4). Click Program Device to program "${this.project?.topModule || 'top'}.bit".`,
          'info'
        );
      } else if (qspiMatchesCurrent && !this.bitstreamReady && this.synthesisResult?.simJson && !this.isBusy) {
        try {
          const topPorts = this._getTopPorts();
          const parsedXdc = parseXdc(this._getProjectXdcText(), topPorts);
          const pinMap = {};
          for (const [portBit, cfg] of Object.entries(parsedXdc.ports || {})) {
            if (cfg.pin) pinMap[portBit] = cfg.pin;
          }
          const sim = this._createHardwareSimulator();
          sim.compile(
            this.synthesisResult.simJson,
            this.synthesisResult.topModule || this.project.topModule,
            pinMap
          );
          this.jitSim = sim;
          this.bitstreamReady = true;
          this._programPendingBitstreamToBoard({ fromQspi: true });
          return;
        } catch {
          /* fall through to standard connected message */
        }
      } else if (!this.bitstreamReady) {
        this._setStatusHint(
          qspi
            ? `Virtual Basys 3 connected (QSPI Flash holds "${qspi.topModule}") — Click Generate Bitstream or Program Device.`
            : 'Virtual Basys 3 connected (Micro-USB J4) — Click Generate Bitstream or Program Device.',
          'ok'
        );
      }
      this._syncHardwareDebugState();
      return;
    }

    // Disconnected
    if (this.virtualBoard?.running) {
      this.virtualBoard.pause?.();
    }
    if (this.bitstreamReady) {
      this.pendingBitstream = true;
      this._updateTopStatusBadge('Plug Micro-USB (J4)', 'warn');
      this._setStatusHint(
        'Bitstream ready — Plug Micro-USB cable (J4) on the Virtual Basys 3 board, then click Program Device.',
        'warn'
      );
      this._renderProjectSummary();
    }
    this._syncHardwareDebugState();
  }

  async runGenerateBitstreamFlow({ autoConnectBoard = false } = {}) {
    const implOk = await this.runImplementationFlow({ openDeviceView: false });
    if (!implOk) return false;

    // Vivado 2025.2 Desktop parity: blocking DRC NSTD-1 & UCIO-1 check runs strictly at write_bitstream!
    const { drc } = this._refreshPinPlannerAndDrc();
    const nonDrcSynthMsgs = (this.synthesisResult.messages || []).filter((m) => !isDrcDiagnosticMessage(m));
    const fullBitgenDrc = this._stageDrcMessages(drc, { deferPinDrc: false });
    const blockingErrors = fullBitgenDrc.filter((d) => d.severity === 'ERROR');
    this._setMessages([...nonDrcSynthMsgs, ...fullBitgenDrc]);

    if (blockingErrors.length > 0) {
      this._updateTopStatusBadge(`Bitgen DRC Failed (${blockingErrors.length} Errors)`, 'err');
      this.activateDockPanel('dock-messages');
      this.tclConsole?.print(
        `ERROR: [Vivado 12-1345] Error(s) found during DRC (${blockingErrors.length}). Bitgen not run.`,
        'error'
      );
      const autoFixed = await new Promise((resolve) => {
        this._openModal(
          `write_bitstream DRC Blocked (${blockingErrors.length} Unconstrained Port Errors)`,
          `<p>Top module <strong>${escapeHtml(this.project.topModule)}</strong> có <strong>${blockingErrors.length}</strong> lỗi gán chân (<code>DRC UCIO-1 / NSTD-1</code>) trong <code>basys3.xdc</code>.</p>
           <p>Bấm nút bên dưới để tự động gán chuẩn toàn bộ chân <strong>Digilent Basys 3 (xc7a35tcpg236-1)</strong> và tiếp tục tạo Bitstream ngay:</p>`,
          [
            { label: 'Để tôi tự sửa XDC', onClick: () => resolve(false) },
            {
              label: 'Auto-Assign Basys 3 Pins & Tiếp tục',
              primary: true,
              onClick: () => {
                const assigned = autoAssignBasys3Pins(this._getTopPorts());
                const xdc = generateXdc(assigned, [{ name: 'sys_clk_pin', port: 'clk', periodNs: 10.0 }]);
                this._setProjectXdcText(xdc);
                this._refreshPinPlannerAndDrc();
                this.tclConsole?.print('INFO: [DRC] Auto-assigned Basys 3 pins to basys3.xdc.', 'info');
                resolve(true);
              },
            },
          ],
          { onClose: () => resolve(false) }
        );
      });
      if (!autoFixed) return false;
      const recheck = this._refreshPinPlannerAndDrc();
      const recheckDrc = this._stageDrcMessages(recheck.drc, { deferPinDrc: false });
      this._setMessages([...nonDrcSynthMsgs, ...recheckDrc]);
      if (recheckDrc.filter((d) => d.severity === 'ERROR').length > 0) return false;
      await this.runImplementationFlow({ openDeviceView: false });
    }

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

    const sim = this._createHardwareSimulator();
    const compileResult = sim.compile(
      this.synthesisResult.simJson,
      this.synthesisResult.topModule || this.project.topModule,
      pinMap
    );
    if (compileResult && typeof compileResult.then === 'function') {
      await compileResult;
    }
    this.jitSim = sim;
    this.bitstreamReady = true;

    this.virtualBoard?.attachSimulator?.(sim, this.synthesisResult);
    this.hwDebugStudio?.setSimulator?.(sim);
    this._syncBreadboardSimulator(sim);
    this.breadboardStudio?.syncToWorker?.();
    this.virtualBoard?.setTurboMode?.(Boolean(this.project.recommendedTurbo));

    const nGates = sim.info?.numCombCells ?? sim.info?.cells ?? 0;
    const nFfs = sim.info?.numFfCells ?? sim.info?.ffs ?? 0;
    const simEngineLabel = sim.isWorkerActive ? 'Worker Multi-Core JIT' : 'JIT';
    this.tclConsole?.print(
      `INFO: [Bitgen] Virtual Bitstream "${this.project.topModule}.bit" generated & compiled to ${simEngineLabel} (${nGates} gates, ${nFfs} FFs).`,
      'info'
    );

    if (!this._isVirtualBoardPoweredAndConnected()) {
      if (autoConnectBoard) {
        if (this.virtualBoard) {
          this.virtualBoard.usbConnected = true;
          this.virtualBoard.powerOn = true;
          this.virtualBoard._syncPowerUsbUi?.();
        }
      } else {
        this.pendingBitstream = true;
        this.virtualBoard?.setBitfileLoaded?.(false, '');
        this._syncHardwareDebugState();
        this.activateWorkspacePanel('panel-hardware');
        this._updateContextBanner('hardware');
        requestAnimationFrame(() => this.virtualBoard?.fitBoardView?.());
        this._renderAllProjectViews();
        this._notifyConnectBasys3Board();
        return true;
      }
    }

    this.pendingBitstream = false;
    this.virtualBoard?.setBitfileLoaded?.(true, this.project.topModule);
    this.virtualBoard?.start?.();
    this._syncHardwareDebugState();
    this._updateTopStatusBadge('Bitstream Programmed', 'ok');
    this._renderAllProjectViews();
    this._setStatusHint(
      `Virtual Basys 3 programmed & running "${this.project.topModule}.bit" — flip switches or observe 7-Seg / VGA / UART!`,
      'ok'
    );
    return true;
  }

  async programDeviceFlow() {
    this.activateWorkspacePanel('panel-hardware');
    this._updateContextBanner('hardware');
    requestAnimationFrame(() => this.virtualBoard?.fitBoardView?.());

    if (!this.bitstreamReady || !this.jitSim) {
      const ok = await this.runGenerateBitstreamFlow();
      if (!ok) return false;
      if (this.pendingBitstream) return false;
      return true;
    }

    if (!this._isVirtualBoardPoweredAndConnected()) {
      this.pendingBitstream = true;
      this._notifyConnectBasys3Board();
      return false;
    }

    return this._programPendingBitstreamToBoard();
  }

  async openHardwareManagerFlow({ autoProgram = true } = {}) {
    this.activateWorkspacePanel('panel-hardware');
    this._updateContextBanner('hardware');
    requestAnimationFrame(() => this.virtualBoard?.fitBoardView?.());

    if (autoProgram && !this.bitstreamReady) {
      const ok = await this.runGenerateBitstreamFlow();
      if (!ok) return;
      return;
    }
    if (this.bitstreamReady && this.virtualBoard) {
      if (!this._isVirtualBoardPoweredAndConnected()) {
        this.pendingBitstream = true;
        this._notifyConnectBasys3Board();
        return;
      }
      this._programPendingBitstreamToBoard();
    }
  }

  async flashSimulationFlow() {
    if (!this.project) return false;
    // Apply project's pre-wired breadboard layout automatically if present
    if (this.project.breadboardPreset && this.breadboardStudio?.applyPreset) {
      const curWires = this.breadboardStudio.circuit?.wires?.length || 0;
      if (curWires === 0 || this._lastFlashedSimProjectId !== this.project.id) {
        this.breadboardStudio.applyPreset(this.project.breadboardPreset);
      }
    }
    const ok = await this.runGenerateBitstreamFlow({ autoConnectBoard: true });
    if (!ok) return false;
    this._lastFlashedSimProjectId = this.project.id;
    this.activateWorkspacePanel('panel-hardware');
    this._updateContextBanner('hardware');
    if (this.project.breadboardPreset && typeof this.virtualBoard?.setViewMode === 'function') {
      this.virtualBoard.setViewMode('breadboard');
    } else {
      const bbTab = document.querySelector('[data-hw-tab="breadboard"], #btn-hw-tab-breadboard');
      if (this.project.breadboardPreset && bbTab) bbTab.click();
    }
    this.breadboardStudio?.syncToWorker?.();
    requestAnimationFrame(() => this.virtualBoard?.fitBoardView?.());
    return true;
  }

  async flashRealHardwareFlow() {
    if (!this.project) return null;
    if (this.isBusy) {
      this._setStatusHint('Another toolchain flow is currently running — please wait.', 'warn');
      return null;
    }
    this._syncProjectTopModules({ log: true });

    if (!this.backendInfo?.available) {
      this._openModal(
        'Flash Code (Real Hardware)',
        `<div class="viv-hw-cli-summary">
          <p style="margin:0;">Building a real Artix-7 <code>.bit</code> file and flashing Basys 3 requires the local Node server started by <strong>1_CLICK_VIVADO_WEB.bat</strong>.</p>
          <p style="margin:0;color:var(--viv-text-secondary);">No AMD Vivado installation is needed.</p>
        </div>`,
        [{ label: 'Close', primary: true }]
      );
      return null;
    }

    // Build real .bit via Vivado-free openXC7 pipeline first
    const buildRes = await this.buildPhysicalBitstreamFlow({ showModal: false });
    if (!buildRes?.ok) return buildRes;

    // Immediately attempt JTAG SRAM flash (basys3-jtag FTDI D2XX -> openFPGALoader fallback)
    return this._executePhysicalBoardFlash();
  }

  async buildPhysicalBitstreamFlow({ showModal = true } = {}) {
    if (!this.project) return null;
    if (this.isBusy) {
      this._setStatusHint('Another toolchain flow is currently running — please wait.', 'warn');
      return null;
    }
    this._syncProjectTopModules({ log: true });

    if (!this.backendInfo?.available) {
      this._openModal(
        'Build Real Basys 3 Bitstream (.bit)',
        `<div class="viv-hw-cli-summary">
          <p style="margin:0;">Building a real Artix-7 <code>.bit</code> file requires the local Node server started by <strong>1_CLICK_VIVADO_WEB.bat</strong> (zero Vivado needed).</p>
        </div>`,
        [{ label: 'Close', primary: true }]
      );
      return null;
    }

    this.isBusy = true;
    const topMod = this.project.topModule || 'top';
    this._updateTopStatusBadge('Building Real .bit (openXC7)...', 'running');
    this._setStatusHint(`Building real Artix-7 bitstream for "${topMod}" (${BASYS3_PART.part}) with openXC7 (zero Vivado)...`);
    this.tclConsole?.print(
      `build_bitstream -engine openxc7 -part ${BASYS3_PART.part} -top ${topMod} # [No Vivado Required]`,
      'info'
    );
    this._appendCompilerLog(`=== Vivado-Free openXC7 Basys 3 Bitstream Build: ${topMod} (${BASYS3_PART.part}) ===`, true);
    this.activateDockPanel('dock-log');

    try {
      const resp = await fetch('/api/hardware/bitstream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectName: this.project.name || 'project_1',
          files: this.project.files || [],
          xdcText: this._getProjectXdcText(),
          topModule: topMod,
          settings: this.project.settings,
        }),
      });
      const data = await resp.json();

      if (data?.log) {
        const logText = Array.isArray(data.log) ? data.log.join('\n') : String(data.log);
        this._appendCompilerLog(logText, false);
      }

      if (resp.ok && data?.ok) {
        this._lastPhysicalBitJobId = data.jobId || null;
        this._lastPhysicalBitMeta = data;
        const fname = data.bitFilename || `${topMod}.bit`;
        const sizeLabel = formatFileSize(data.bitSizeBytes || 0);
        const durSec = ((Number(data.durationMs) || 0) / 1000).toFixed(2);

        this._updateTopStatusBadge('Real .bit Ready', 'ok');
        this._setStatusHint(`Real Basys 3 bitstream "${fname}" built (${sizeLabel}) in ${durSec}s with zero Vivado!`, 'ok');
        this.tclConsole?.print(
          `INFO: [openXC7] Bitstream ready — "${fname}" (${sizeLabel}, IDCODE=${data.idcode || '0x0362D093'}, ${durSec}s).`,
          'info'
        );

        if (showModal) {
          const downloadBit = () => {
            if (data.downloadUrl) {
              const a = document.createElement('a');
              a.href = data.downloadUrl;
              a.download = fname;
              document.body.appendChild(a);
              a.click();
              setTimeout(() => a.remove(), 250);
            } else if (data.bitBase64) {
              const bin = atob(data.bitBase64);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) & 0xff;
              downloadBinaryFile(fname, bytes, 'application/octet-stream');
            }
          };

          const logStr = Array.isArray(data.log) ? data.log.join('\n') : String(data.log || '');
          this._openModal(
            'Real Basys 3 Bitstream Built (Zero Vivado)',
            `<div class="viv-hw-cli-summary">
              <div class="viv-hw-cli-meta">
                <div class="viv-hw-cli-meta-item"><span class="viv-hw-cli-meta-label">Engine</span><span class="viv-hw-cli-meta-val">openXC7 (no Vivado)</span></div>
                <div class="viv-hw-cli-meta-item"><span class="viv-hw-cli-meta-label">Bitstream</span><span class="viv-hw-cli-meta-val">${escapeHtml(fname)}</span></div>
                <div class="viv-hw-cli-meta-item"><span class="viv-hw-cli-meta-label">Size</span><span class="viv-hw-cli-meta-val">${escapeHtml(sizeLabel)}</span></div>
                <div class="viv-hw-cli-meta-item"><span class="viv-hw-cli-meta-label">Duration</span><span class="viv-hw-cli-meta-val">${escapeHtml(durSec)} s</span></div>
              </div>
              ${logStr ? `<pre class="viv-hw-cli-log">${escapeHtml(logStr.slice(-5000))}</pre>` : ''}
            </div>`,
            [
              { label: 'Close' },
              { label: 'Download .bit', onClick: () => { downloadBit(); return true; } },
              {
                label: 'Flash Real Basys 3 Now',
                primary: true,
                onClick: () => { setTimeout(() => this._executePhysicalBoardFlash(), 20); },
              },
            ]
          );
        }
        return data;
      }

      const errMsg = data?.error || `HTTP ${resp.status} — openXC7 bitstream build failed.`;
      const logStr = Array.isArray(data?.log) ? data.log.join('\n') : String(data?.log || '');
      this._updateTopStatusBadge('Real .bit Failed', 'err');
      this._setStatusHint(errMsg, 'warn');
      this.tclConsole?.print(`ERROR: [openXC7] ${errMsg}`, 'error');
      const actions = data?.toolchainMissing
        ? [
            { label: 'Close' },
            {
              label: 'Install Basys 3 Toolchain Now',
              primary: true,
              onClick: () => {
                setTimeout(() => this.installBasys3ToolchainFlow({ retryBuild: true, showModal }), 20);
              },
            },
          ]
        : [{ label: 'Close', primary: true }];
      this._openModal(
        'Real Basys 3 Bitstream Build Failed',
        `<div class="viv-hw-cli-summary">
          <p style="margin:0;color:var(--viv-red-err);font-weight:600;">${escapeHtml(errMsg)}</p>
          ${logStr ? `<pre class="viv-hw-cli-log">${escapeHtml(logStr.slice(-6000))}</pre>` : ''}
        </div>`,
        actions
      );
      return data;
    } catch (err) {
      const msg = err?.message || String(err);
      this._updateTopStatusBadge('openXC7 Error', 'err');
      this._setStatusHint(`Bitstream build error: ${msg}`, 'warn');
      this.tclConsole?.print(`ERROR: [openXC7] ${msg}`, 'error');
      return null;
    } finally {
      this.isBusy = false;
    }
  }

  async installBasys3ToolchainFlow({ retryBuild = false, showModal = true } = {}) {
    if (this.isBusy) return null;
    this.isBusy = true;
    this._updateTopStatusBadge('Installing openXC7...', 'running');
    this._setStatusHint('Downloading & installing Basys 3 openXC7 toolchain (~110 MB, one-time setup)...');
    this._appendCompilerLog('=== Installing Vivado-Free Basys 3 openXC7 Toolchain ===', false);
    this.activateDockPanel('dock-log');

    try {
      const resp = await fetch('/api/hardware/install-toolchain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: false }),
      });
      const data = await resp.json();
      if (data?.log) {
        this._appendCompilerLog(Array.isArray(data.log) ? data.log.join('\n') : String(data.log), false);
      }
      if (resp.ok && data?.ok) {
        this._updateTopStatusBadge('openXC7 Ready', 'ok');
        this._setStatusHint('Basys 3 openXC7 toolchain installed successfully!', 'ok');
        this.tclConsole?.print('INFO: [openXC7] Basys 3 native toolchain installed in toolchain/basys3-win64/.', 'info');
        if (retryBuild) {
          this.isBusy = false;
          return this.buildPhysicalBitstreamFlow({ showModal });
        }
        return data;
      }
      const errMsg = data?.error || `HTTP ${resp.status} — Toolchain installation failed.`;
      this._updateTopStatusBadge('Install Failed', 'err');
      this._setStatusHint(errMsg, 'warn');
      this._openModal(
        'Basys 3 Toolchain Installation Failed',
        `<div class="viv-hw-cli-summary"><p style="margin:0;color:var(--viv-red-err);font-weight:600;">${escapeHtml(errMsg)}</p></div>`,
        [{ label: 'Close', primary: true }]
      );
      return data;
    } catch (err) {
      const msg = err?.message || String(err);
      this._updateTopStatusBadge('Install Error', 'err');
      this._setStatusHint(`Toolchain install error: ${msg}`, 'warn');
      return null;
    } finally {
      this.isBusy = false;
    }
  }

  async flashPhysicalBoardFlow() {
    return this.flashRealHardwareFlow();
  }

  async _executePhysicalBoardFlash() {
    if (this.isBusy) return null;
    this.isBusy = true;
    const bitMeta = this._lastPhysicalBitMeta || {};
    const bitFilename = bitMeta.bitFilename || `${this.project?.topModule || 'top'}.bit`;

    this._updateTopStatusBadge('Flashing Real Basys 3...', 'running');
    this._setStatusHint(`Flashing "${bitFilename}" to physical Digilent Basys 3 over USB-JTAG (no Vivado)...`);
    this.tclConsole?.print(
      `flash_basys3 -file ${bitFilename} # [basys3-jtag FTDI D2XX -> openFPGALoader fallback]`,
      'info'
    );
    this._appendCompilerLog(`=== Flashing Physical Basys 3 (Zero Vivado): ${bitFilename} ===`, false);
    this.activateDockPanel('dock-log');

    const downloadBit = () => {
      if (bitMeta.downloadUrl) {
        const a = document.createElement('a');
        a.href = bitMeta.downloadUrl;
        a.download = bitFilename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 250);
      } else if (bitMeta.bitBase64) {
        const bin = atob(bitMeta.bitBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) & 0xff;
        downloadBinaryFile(bitFilename, bytes, 'application/octet-stream');
      }
    };

    try {
      const resp = await fetch('/api/hardware/flash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: this._lastPhysicalBitJobId,
          bitBase64: bitMeta.bitBase64,
          bitFilename,
        }),
      });
      const data = await resp.json();

      if (data?.log) {
        const logText = Array.isArray(data.log) ? data.log.join('\n') : String(data.log);
        this._appendCompilerLog(logText, false);
      }

      const logStr = Array.isArray(data?.log) ? data.log.join('\n') : String(data?.log || '');
      if (resp.ok && data?.ok) {
        this._updateTopStatusBadge('Real Basys 3 Flashed!', 'ok');
        this._setStatusHint(`Programmed physical Basys 3 with "${bitFilename}" via ${data.engine} (${data.idcode || '0x0362D093'})!`, 'ok');
        this.tclConsole?.print(
          `INFO: [Basys3-JTAG] SUCCESS — "${bitFilename}" programmed (engine=${data.engine}, IDCODE=${data.idcode || 'n/a'}, DONE=${Boolean(data.done)}, ${data.durationMs || 0} ms).`,
          'info'
        );
        this._openModal(
          'Physical Basys 3 Programmed!',
          `<div class="viv-hw-cli-summary">
            <div class="viv-hw-cli-meta">
              <div class="viv-hw-cli-meta-item"><span class="viv-hw-cli-meta-label">Bitstream</span><span class="viv-hw-cli-meta-val">${escapeHtml(bitFilename)}</span></div>
              <div class="viv-hw-cli-meta-item"><span class="viv-hw-cli-meta-label">Driver</span><span class="viv-hw-cli-meta-val">${escapeHtml(data.driver || 'ftd2xx')}</span></div>
              <div class="viv-hw-cli-meta-item"><span class="viv-hw-cli-meta-label">IDCODE</span><span class="viv-hw-cli-meta-val">${escapeHtml(data.idcode || '0x0362D093')}</span></div>
              <div class="viv-hw-cli-meta-item"><span class="viv-hw-cli-meta-label">DONE</span><span class="viv-hw-cli-meta-val">${data.done ? 'HIGH (OK)' : 'LOW'}</span></div>
            </div>
            ${logStr ? `<pre class="viv-hw-cli-log">${escapeHtml(logStr.slice(-4000))}</pre>` : ''}
          </div>`,
          [
            { label: 'Download .bit', onClick: () => { downloadBit(); return true; } },
            { label: 'Done', primary: true },
          ]
        );
        return data;
      }

      const errMsg = data?.error || `HTTP ${resp.status} — JTAG flash failed.`;
      this._updateTopStatusBadge('Real .bit Ready (Plug Board)', 'warn');
      this._setStatusHint(errMsg, 'warn');
      this.tclConsole?.print(`WARNING: [Basys3-JTAG] ${errMsg}`, 'warn');
      this._openModal(
        'Real .bit Built — Physical Basys 3 Not Detected',
        `<div class="viv-hw-cli-summary">
          <p style="margin:0;color:var(--viv-amber-warn,#b45309);font-weight:600;">${escapeHtml(errMsg)}</p>
          <p style="margin:6px 0 0;color:var(--viv-text-secondary);">Bitstream <code>${escapeHtml(bitFilename)}</code> (${escapeHtml(formatFileSize(bitMeta.bitSizeBytes || 0))}) is already built without Vivado! Plug in your Basys 3 (J4 Micro-USB, Power ON, JP1=JTAG) and click <strong>Retry Flash</strong>.</p>
          ${logStr ? `<pre class="viv-hw-cli-log">${escapeHtml(logStr.slice(-4000))}</pre>` : ''}
        </div>`,
        [
          { label: 'Close' },
          { label: 'Download .bit', onClick: () => { downloadBit(); return true; } },
          { label: 'Retry Flash', primary: true, onClick: () => { setTimeout(() => this._executePhysicalBoardFlash(), 20); } },
        ]
      );
      return data;
    } catch (err) {
      const msg = err?.message || String(err);
      this._updateTopStatusBadge('JTAG Flash Error', 'err');
      this._setStatusHint(`JTAG flash error: ${msg}`, 'warn');
      this.tclConsole?.print(`ERROR: [Basys3-JTAG] ${msg}`, 'error');
      return null;
    } finally {
      this.isBusy = false;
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
  _openModal(title, bodyHtml, footerButtons = [], { onClose } = {}) {
    const root = $('vivado-modal-root');
    if (!root) return null;
    if (typeof this._activeModalCleanup === 'function') {
      this._activeModalCleanup();
    }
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
    let closed = false;
    const onEsc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    const close = () => {
      if (closed) return;
      closed = true;
      window.removeEventListener('keydown', onEsc);
      this._activeModalCleanup = null;
      root.innerHTML = '';
      if (typeof onClose === 'function') onClose();
    };
    this._activeModalCleanup = () => {
      window.removeEventListener('keydown', onEsc);
      this._activeModalCleanup = null;
    };
    window.addEventListener('keydown', onEsc);
    $('modal-close-x')?.addEventListener('click', close);
    // Do NOT auto-close modals on backdrop click/mouse-release outside dialog
    root.onclick = null;
    const footer = $('modal-footer-btns');
    for (const btnCfg of footerButtons) {
      const b = document.createElement('button');
      b.type = 'button';
      if (btnCfg.id) b.id = btnCfg.id;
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

  _openSettingsModal(initialCategory = 'general') {
    if (!this.project) return;
    if (typeof this._activeModalCleanup === 'function') {
      this._activeModalCleanup();
    }
    this.project.settings = getDefaultProjectSettings(this.project);
    openVivadoSettingsDialog({
      project: this.project,
      editorSettings: this.editorSettings,
      currentTheme: this._isDarkTheme() ? 'dark' : 'light',
      currentLayout: this.currentLayoutPreset || 'default',
      initialCategory,
      onApply: ({ projectSettings, general, editorSettings, theme, layout }) => {
        if (!this.project) return;
        this.project.settings = projectSettings;
        if (general?.projectName) this.project.name = general.projectName;
        if (general?.topModule) this.project.topModule = general.topModule;
        if (general?.simTop) this.project.simTop = general.simTop;
        if (general?.targetPart || projectSettings?.general?.targetPart) {
          this.project.part = general?.targetPart || projectSettings.general.targetPart;
        }

        this._syncSimEngineFromSettings();

        if (editorSettings) {
          this.editorSettings = {
            fontSize: Math.max(12, Math.min(18, Number(editorSettings.fontSize) || 13)),
            tabSize: Number(editorSettings.tabSize) === 4 ? 4 : 2,
            wordWrap: Boolean(editorSettings.wordWrap),
            autocompleteEnabled: Boolean(editorSettings.autocompleteEnabled),
          };
          this._saveEditorSettings();
          this.codeEditor?.setFontSize?.(this.editorSettings.fontSize);
          this.codeEditor?.setTabSize?.(this.editorSettings.tabSize);
          this.codeEditor?.setWordWrap?.(this.editorSettings.wordWrap);
          this.codeEditor?.setAutocompleteEnabled?.(this.editorSettings.autocompleteEnabled);
          const fontSel = $('editor-font-size');
          if (fontSel) fontSel.value = String(this.editorSettings.fontSize);
        }

        if (theme && (theme === 'dark') !== this._isDarkTheme()) {
          this.setTheme(theme);
        }
        if (layout && layout !== this.currentLayoutPreset) {
          this.setLayoutPreset(layout);
        }

        this._refreshStaticAnalysis();
        this._renderAllProjectViews();
        this.saveProjectToStorage();
        this.tclConsole?.print(
          `INFO: [Settings] Updated project settings — Synth: "${projectSettings.synthesis.strategy}", Impl: "${projectSettings.implementation.strategy}".`,
          'info'
        );
        this._setStatusHint(
          `Settings saved — Synth: ${projectSettings.synthesis.strategy} | Impl: ${projectSettings.implementation.strategy}`,
          'ok'
        );
      },
      onResetDemo: () => {
        localStorage.removeItem(STORAGE_KEY_PREFIX + this.project.id);
        this.loadProjectById(this.project.id, { tryLocalStorage: false });
      },
    });
  }

  _openAddSourceModal(initialTab = 'import', defaultCategory = 'verilog') {
    const startTab = initialTab === 'create' ? 'create' : 'import';
    const validCat = ['verilog', 'sim', 'xdc', 'mem'].includes(defaultCategory) ? defaultCategory : 'verilog';
    const defaultNameForCat = (cat) => (
      cat === 'xdc'
        ? 'custom.xdc'
        : cat === 'sim'
          ? 'tb_my_module.v'
          : cat === 'mem'
            ? 'rom_init.mem'
            : 'my_module.v'
    );

    let activeTab = startTab;
    const stagedFiles = [];

    const modal = this._openModal(
      'Add Sources — Import Local Files or Create New HDL / XDC / Memory Init',
      `
        <div class="vivado-modal-tabs" role="tablist">
          <button type="button" class="vivado-modal-tab${startTab === 'import' ? ' active' : ''}" data-add-tab="import" role="tab" aria-selected="${startTab === 'import' ? 'true' : 'false'}">
            📂 Import Existing Files (.v / .sv / .xdc / .mem / .coe)
          </button>
          <button type="button" class="vivado-modal-tab${startTab === 'create' ? ' active' : ''}" data-add-tab="create" role="tab" aria-selected="${startTab === 'create' ? 'true' : 'false'}">
            ➕ Create New File
          </button>
        </div>

        <div id="add-src-pane-import" style="display:${startTab === 'import' ? 'flex' : 'none'};flex-direction:column;gap:10px;">
          <input type="file" id="import-file-input" multiple accept=".v,.sv,.vh,.xdc,.mem,.hex,.coe,.txt" style="display:none;" />
          <div id="import-dropzone" class="import-dropzone" tabindex="0" role="button" aria-label="Click or drag and drop Verilog, XDC, or Memory Init files here">
            <div style="font-size:24px;line-height:1;">📂</div>
            <div style="font-weight:600;color:var(--viv-text-primary);">Click to browse computer or Drag &amp; Drop files here</div>
            <div style="font-size:11px;color:var(--viv-text-muted);">Supports multiple <code>.v</code>, <code>.sv</code>, <code>.vh</code>, <code>.xdc</code>, <code>.mem</code>, <code>.hex</code>, <code>.coe</code>, <code>.txt</code> files</div>
          </div>
          <div id="import-file-list" class="import-file-list"></div>
          <div id="import-status-msg" style="font-size:11px;color:var(--viv-text-muted);">No files selected yet.</div>
          <label style="display:flex;align-items:center;gap:7px;font-size:12px;cursor:pointer;user-select:none;">
            <input type="checkbox" id="import-set-top-chk" checked />
            <span>Set imported Verilog as Top Module if single module</span>
          </label>
        </div>

        <div id="add-src-pane-create" style="display:${startTab === 'create' ? 'flex' : 'none'};flex-direction:column;gap:10px;">
          <label>File Category:
            <select id="new-file-type" style="width:100%;padding:5px;margin-top:4px;">
              <option value="verilog"${validCat === 'verilog' ? ' selected' : ''}>Design Source (src/*.v)</option>
              <option value="sim"${validCat === 'sim' ? ' selected' : ''}>Simulation Testbench (sim/tb_*.v)</option>
              <option value="xdc"${validCat === 'xdc' ? ' selected' : ''}>Constraints File (constraints/*.xdc)</option>
              <option value="mem"${validCat === 'mem' ? ' selected' : ''}>Memory Init (.mem / .hex / .coe)</option>
            </select>
          </label>
          <label>File Name:
            <input id="new-file-name" type="text" value="${escapeHtml(defaultNameForCat(validCat))}" style="width:100%;padding:5px;margin-top:4px;font-family:var(--viv-font-mono);"/>
          </label>
        </div>
      `,
      [
        { label: 'Cancel' },
        {
          id: 'add-src-primary-btn',
          label: startTab === 'import' ? 'Import Selected Files' : 'Create File',
          primary: true,
          onClick: (close) => {
            if (activeTab === 'import') {
              if (stagedFiles.length === 0) {
                $('import-file-input')?.click();
                return true;
              }
              const setTopIfSingle = Boolean($('import-set-top-chk')?.checked);
              this.importLocalFiles(stagedFiles, { setTopIfSingle }).then(() => {
                close();
              });
              return true;
            }

            // Create New File tab
            const type = $('new-file-type')?.value || 'verilog';
            const rawName = ($('new-file-name')?.value || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
            if (!rawName) return true;
            const prefix = type === 'xdc' ? 'constraints/' : type === 'sim' ? 'sim/' : type === 'mem' ? 'mem/' : 'src/';
            const path = rawName.includes('/') ? rawName : prefix + rawName;
            if (this.project.files.some((f) => f.path === path)) {
              this.openFileInEditor(path);
              return false;
            }
            const modName = path.split('/').pop().replace(/\.(v|sv|vh|xdc|mem|hex|coe)$/i, '').replace(/[^a-zA-Z0-9_]/g, '_') || 'my_module';
            const isCoe = path.toLowerCase().endsWith('.coe');
            const template = type === 'xdc'
              ? `# Constraints for Digilent Basys 3 (xc7a35tcpg236-1)\n`
              : type === 'sim'
                ? `\`timescale 1ns / 1ps\nmodule ${modName};\n  reg clk = 0;\n  always #5 clk = ~clk;\n  initial begin\n    #200 $display("Simulation finished at %0t", $time);\n    $finish;\n  end\nendmodule\n`
                : type === 'mem'
                  ? (isCoe
                      ? `; Xilinx Block Memory Generator COE Initialization File\nmemory_initialization_radix=16;\nmemory_initialization_vector=\n00, 01, 02, 03,\n04, 05, 06, 07,\n08, 09, 0A, 0B,\n0C, 0D, 0E, 0F;\n`
                      : `// Hexadecimal Memory Initialization File ($readmemh)\n00\n01\n02\n03\n04\n05\n06\n07\n08\n09\n0A\n0B\n0C\n0D\n0E\n0F\n`)
                  : `module ${modName} (\n  input  wire clk,\n  input  wire [3:0] sw,\n  output reg  [3:0] led\n);\n  always @(posedge clk) begin\n    led <= sw;\n  end\nendmodule\n`;
            this.project.files.push({ path, type, content: template, dirty: true });
            this._refreshStaticAnalysis();
            this._renderBlockDesignCanvas();
            this.openFileInEditor(path);
            this.saveProjectToStorage();
            this.tclConsole?.print(`INFO: [Project] Created new source file "${path}".`, 'info');
            return false;
          },
        },
      ]
    );

    const primaryBtn = $('add-src-primary-btn');
    const importPane = $('add-src-pane-import');
    const createPane = $('add-src-pane-create');
    const dropzone = $('import-dropzone');
    const fileInput = $('import-file-input');
    const listEl = $('import-file-list');
    const statusEl = $('import-status-msg');
    const newTypeSel = $('new-file-type');
    const newNameInput = $('new-file-name');

    const renderStaged = () => {
      if (!listEl || !statusEl) return;
      if (stagedFiles.length === 0) {
        listEl.innerHTML = '';
        statusEl.textContent = 'No files selected yet. Click the dropzone above or drop files from your computer.';
        if (activeTab === 'import' && primaryBtn) primaryBtn.textContent = 'Browse & Import Files...';
        return;
      }
      statusEl.textContent = `${stagedFiles.length} file(s) staged for import into "${this.project?.name || 'project_1'}".`;
      if (activeTab === 'import' && primaryBtn) {
        primaryBtn.textContent = `Import Selected Files (${stagedFiles.length})`;
      }
      listEl.innerHTML = stagedFiles.map((item, idx) => `
        <div class="import-file-row" data-stage-idx="${idx}">
          <span class="mono" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(item.file.name)}">
            ${item.category === 'xdc' ? '📌' : item.category === 'sim' ? '🧪' : item.category === 'mem' ? '💾' : '📄'} ${escapeHtml(item.file.name)}
            <span style="color:var(--viv-text-muted);font-size:10.5px;">(${formatFileSize(item.file.size)})</span>
          </span>
          <select data-stage-cat="${idx}" style="height:22px;padding:0 4px;font-size:11px;border:1px solid var(--viv-border);background:var(--viv-bg-input);">
            <option value="verilog"${item.category === 'verilog' ? ' selected' : ''}>Design Source (src/)</option>
            <option value="mem"${item.category === 'mem' ? ' selected' : ''}>Memory Init (mem/)</option>
            <option value="xdc"${item.category === 'xdc' ? ' selected' : ''}>Constraints (constraints/)</option>
            <option value="sim"${item.category === 'sim' ? ' selected' : ''}>Simulation (sim/)</option>
          </select>
          <button type="button" class="mini-icon-btn" data-stage-remove="${idx}" title="Remove from import list">×</button>
        </div>
      `).join('');

      listEl.querySelectorAll('[data-stage-cat]').forEach((sel) => {
        sel.addEventListener('change', () => {
          const i = Number(sel.getAttribute('data-stage-cat'));
          if (stagedFiles[i]) {
            stagedFiles[i].category = sel.value;
            renderStaged();
          }
        });
      });
      listEl.querySelectorAll('[data-stage-remove]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-stage-remove'));
          stagedFiles.splice(i, 1);
          renderStaged();
        });
      });
    };

    const addFilesToStage = (fileList) => {
      if (!fileList) return;
      let rejected = 0;
      for (const f of Array.from(fileList)) {
        if (!IMPORTABLE_EXT_RE.test(f.name)) {
          rejected++;
          continue;
        }
        const existingIdx = stagedFiles.findIndex((s) => s.file.name === f.name);
        const cat = f.name.toLowerCase().endsWith('.xdc')
          ? 'xdc'
          : (validCat !== 'verilog' && stagedFiles.length === 0 ? validCat : detectImportCategory(f.name));
        if (existingIdx >= 0) stagedFiles[existingIdx] = { file: f, category: cat };
        else stagedFiles.push({ file: f, category: cat });
      }
      renderStaged();
      if (rejected > 0 && statusEl) {
        statusEl.textContent += ` (${rejected} unsupported file(s) ignored)`;
      }
    };

    const switchTab = (tab) => {
      activeTab = tab;
      document.querySelectorAll('.vivado-modal-tab[data-add-tab]').forEach((b) => {
        const on = b.getAttribute('data-add-tab') === tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      if (importPane) importPane.style.display = tab === 'import' ? 'flex' : 'none';
      if (createPane) createPane.style.display = tab === 'create' ? 'flex' : 'none';
      if (primaryBtn) {
        primaryBtn.textContent = tab === 'import'
          ? (stagedFiles.length > 0 ? `Import Selected Files (${stagedFiles.length})` : 'Browse & Import Files...')
          : 'Create File';
      }
      if (tab === 'create') newNameInput?.focus();
    };

    document.querySelectorAll('.vivado-modal-tab[data-add-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-add-tab')));
    });

    dropzone?.addEventListener('click', () => fileInput?.click());
    dropzone?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput?.click();
      }
    });
    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      dropzone.classList.add('is-drag-over');
    });
    dropzone?.addEventListener('dragleave', (e) => {
      if (!dropzone.contains(e.relatedTarget)) dropzone.classList.remove('is-drag-over');
    });
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-drag-over');
      if (e.dataTransfer?.files?.length) addFilesToStage(e.dataTransfer.files);
    });
    fileInput?.addEventListener('change', () => {
      if (fileInput.files?.length) addFilesToStage(fileInput.files);
      fileInput.value = '';
    });

    let nameManuallyEdited = false;
    newNameInput?.addEventListener('input', () => { nameManuallyEdited = true; });
    newTypeSel?.addEventListener('change', () => {
      if (!nameManuallyEdited && newNameInput) {
        newNameInput.value = defaultNameForCat(newTypeSel.value);
      }
    });
    newNameInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        primaryBtn?.click();
      }
    });

    renderStaged();
    return modal;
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

  _applyGeneratedIpArtifacts(artifacts) {
    if (!artifacts?.verilogContent) return;
    if (!this.project) {
      this.loadProjectById(DEFAULT_DEMO_PROJECT_ID, { tryLocalStorage: true });
    }
    const upsertFile = (filePath, type, content) => {
      if (!filePath || typeof content !== 'string') return;
      const existing = this.project.files.find((f) => f.path === filePath);
      if (existing) {
        existing.content = content;
        existing.type = type;
        existing.dirty = true;
      } else {
        this.project.files.push({ path: filePath, type, content, dirty: true });
      }
    };

    upsertFile(artifacts.verilogPath, 'verilog', artifacts.verilogContent);
    if (artifacts.veoPath && artifacts.veoContent) {
      upsertFile(artifacts.veoPath, 'ip_template', artifacts.veoContent);
    }
    if (artifacts.xciPath && artifacts.xciContent) {
      upsertFile(artifacts.xciPath, 'ip', artifacts.xciContent);
    }

    if (this.inStartPage) {
      this.hideStartPage();
    }
    this._refreshStaticAnalysis();
    this._renderAllProjectViews();
    this._renderBlockDesignCanvas();
    this.openFileInEditor(artifacts.verilogPath);
    this.saveProjectToStorage();
    this.tclConsole?.print(
      `INFO: [IP_Flow 19-1706] Generated output products for IP "${artifacts.componentName || artifacts.verilogPath}" (${artifacts.verilogPath}, ${artifacts.veoPath || ''}, ${artifacts.xciPath || ''}).`,
      'info'
    );
  }

  _deleteIpEntry(entry) {
    if (!this.project || !entry) return;
    const pathsToRemove = new Set(
      [entry.xciPath, entry.verilogPath, entry.veoPath].filter(Boolean)
    );
    this.project.files = this.project.files.filter((f) => !pathsToRemove.has(f.path));
    this.openTabs = this.openTabs.filter((p) => !pathsToRemove.has(p));
    if (pathsToRemove.has(this.activeFilePath)) {
      this.activeFilePath = this.openTabs[0] || this.project.files[0]?.path || null;
    }
    this._refreshStaticAnalysis();
    this._renderAllProjectViews();
    this._renderEditorContent();
    this.saveProjectToStorage();
    this.tclConsole?.print(`INFO: [IP_Flow] Removed IP "${entry.componentName || entry.xciPath}" from project.`, 'info');
  }

  _openRecustomizeIpByXciPath(xciPath) {
    const modalRoot = $('vivado-modal-root');
    if (!modalRoot || !this.project) return;
    const xciFile = this.project.files.find((f) => f.path === xciPath);
    if (!xciFile) return;
    try {
      const cfg = JSON.parse(xciFile.content);
      const ipId = cfg.ipId || cfg.id || 'clk_wiz';
      openCustomizeIpModal(modalRoot, ipId, cfg, {
        getProjectFiles: () => this.project?.files || [],
        onGenerateIp: (artifacts) => this._applyGeneratedIpArtifacts(artifacts),
      });
    } catch {
      this.openFileInEditor(xciPath);
    }
  }

  _openIpCatalog() {
    const modalRoot = $('vivado-modal-root');
    if (!modalRoot) return;
    openManageIpModal(modalRoot, {
      getProjectFiles: () => this.project?.files || [],
      onGenerateIp: (artifacts) => this._applyGeneratedIpArtifacts(artifacts),
      onDeleteIp: (entry) => this._deleteIpEntry(entry),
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
    if (panelId === 'panel-io-planning') {
      this._refreshPinPlannerAndDrc();
      this._updateContextBanner('io-planning');
    } else if (panelId === 'panel-block-design') {
      this._renderBlockDesignCanvas();
      this._updateContextBanner('block-design');
      requestAnimationFrame(() => this.blockDesignStudio?.resize?.());
    } else if (panelId === 'panel-hardware') {
      this._updateContextBanner('hardware');
      requestAnimationFrame(() => this.virtualBoard?.fitBoardView?.());
    } else if (panelId === 'panel-waveform') {
      this._updateContextBanner('simulation');
      requestAnimationFrame(() => {
        if (this.waveformMode === 'surfer') this.surferViewer?.resize?.();
        else this.waveformViewer?.resize?.();
      });
    } else if (panelId === 'panel-device') {
      this._updateContextBanner('implemented');
      if (this.implResult) this.deviceViewer?.setImplementationResult?.(this.implResult);
      requestAnimationFrame(() => this.deviceViewer?.fitView?.());
    } else if (panelId === 'panel-analysis') {
      this._updateContextBanner(this.implComplete ? 'implemented' : 'synthesized');
    } else if (panelId === 'panel-schematic') {
      if (this.bannerMode !== 'elaborated' && this.bannerMode !== 'synthesized' && this.bannerMode !== 'implemented') {
        this._updateContextBanner('elaborated');
      } else {
        this._updateContextBanner();
      }
    } else {
      this._updateContextBanner('project');
    }
  }

  activateDockPanel(dockId) {
    this.activeDockPanel = dockId;
    if (CLOSABLE_DOCK_IDS.includes(dockId)) {
      const tabBtn = document.querySelector(`#bottom-dock-tabs .dock-tab[data-dock="${dockId}"]`);
      const panel = $(dockId);
      if (tabBtn) tabBtn.hidden = false;
      if (panel) panel.hidden = false;
    }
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
      case 'create-project': return this.startPage?.openCreateProjectWizard();
      case 'open-project': return this.startPage?.openProjectDialog();
      case 'open-example-project': return this.startPage?.openExampleProjectDialog(DEMO_PROJECTS);
      case 'close-project': return this.closeCurrentProject();
      case 'backup-workspace': return this.backupAllProjectsToZip();
      case 'restore-workspace': return $('vivado-hidden-restore-input')?.click();
      case 'export-project-zip': {
        if (!this.project) return;
        this.saveProjectToStorage();
        const exp = this.projectStore.exportProjectZip(this.project.id);
        if (exp?.bytes) downloadBinaryFile(exp.filename, exp.bytes, 'application/zip');
        return;
      }
      case 'new-file': return this._openAddSourceModal('create');
      case 'import-files': return this._openAddSourceModal('import');
      case 'save-project': return this.saveProjectToStorage();
      case 'export-vivado': return this.exportToRealVivadoFlow();
      case 'export-xdc': return downloadTextFile('basys3.xdc', this._getProjectXdcText());
      case 'export-vcd':
        if (this.simResult?.vcdText) downloadTextFile(`${this.project.simTop || 'sim'}.vcd`, this.simResult.vcdText);
        else this.tclConsole?.print('WARNING: Run Simulation first before exporting VCD.', 'warning');
        return;
      case 'open-editor': return this.activateWorkspacePanel('panel-editor');
      case 'editor-undo':
        this.activateWorkspacePanel('panel-editor');
        return this.codeEditor?.undo?.();
      case 'editor-redo':
        this.activateWorkspacePanel('panel-editor');
        return this.codeEditor?.redo?.();
      case 'editor-find':
        this.activateWorkspacePanel('panel-editor');
        return this.codeEditor?.openFind?.({ replace: false });
      case 'editor-replace':
        this.activateWorkspacePanel('panel-editor');
        return this.codeEditor?.openFind?.({ replace: true });
      case 'editor-fold-all':
        this.activateWorkspacePanel('panel-editor');
        return this.codeEditor?.foldAll?.();
      case 'editor-unfold-all':
        this.activateWorkspacePanel('panel-editor');
        return this.codeEditor?.unfoldAll?.();
      case 'language-templates': return this._openTemplates();
      case 'auto-assign-pins': {
        const assigned = autoAssignBasys3Pins(this._getTopPorts());
        const xdc = generateXdc(assigned, [{ name: 'sys_clk_pin', port: 'clk', periodNs: 10.0 }]);
        this._setProjectXdcText(xdc);
        this._refreshPinPlannerAndDrc();
        this.activateWorkspacePanel('panel-io-planning');
        return;
      }
      case 'quick-access': return this._openQuickAccess();
      case 'run-linter': return this.runLinterFlow();
      case 'run-simulation': return this.runSimulationFlow();
      case 'run-synthesis': return this.runSynthesisFlow({ switchToSchematic: false });
      case 'run-implementation': return this.runImplementationFlow();
      case 'generate-bitstream': return this.runGenerateBitstreamFlow();
      case 'open-hw-manager': return this.openHardwareManagerFlow();
      case 'program-device': return this.programDeviceFlow();
      case 'settings': return this._openSettingsModal();
      case 'ip-catalog': return this._openIpCatalog();
      case 'open-io-planning': return this.activateWorkspacePanel('panel-io-planning');
      case 'run-tcl-script': return $('tcl-script-file-input')?.click();
      case 'focus-tcl': return this.activateDockPanel('dock-tcl');
      case 'report-utilization':
        this.activateDockPanel('dock-reports');
        if (this.synthesisResult) renderReportsPanel($('reports-mount'), this.synthesisResult);
        return;
      case 'report-timing':
        return this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'timing');
      case 'report-drc':
        return this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'drc');
      case 'report-power':
        return this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'power');
      case 'show-summary': return this.activateWorkspacePanel('panel-summary');
      case 'show-editor': return this.activateWorkspacePanel('panel-editor');
      case 'show-schematic': return this.openSchematicFlow('rtl');
      case 'show-device': return this.openDesignToolFlow('impl', 'device');
      case 'show-analysis': return this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'timing');
      case 'show-waveform': return this.activateWorkspacePanel('panel-waveform');
      case 'show-io-planning': return this.activateWorkspacePanel('panel-io-planning');
      case 'show-hardware': return this.activateWorkspacePanel('panel-hardware');
      case 'show-block-design': return this.activateWorkspacePanel('panel-block-design');
      case 'layout-default': return this.setLayoutPreset('default');
      case 'layout-io-planning': return this.setLayoutPreset('io-planning');
      case 'layout-simulation': return this.setLayoutPreset('simulation');
      case 'layout-schematic': return this.setLayoutPreset('schematic');
      case 'layout-hardware': return this.setLayoutPreset('hardware');
      case 'toggle-pane-flow': return this.togglePaneVisibility('flow');
      case 'toggle-pane-sources': return this.togglePaneVisibility('sources');
      case 'toggle-pane-properties': return this.togglePaneVisibility('properties');
      case 'toggle-pane-dock': return this.togglePaneVisibility('dock');
      case 'toggle-sources-right': return this.togglePaneVisibility('sourcesRight');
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
    // Top Menubar (#vivado-menubar) authentic desktop dropdown behavior
    const menubar = $('vivado-menubar');
    const closeAllMenus = () => {
      menubar?.querySelectorAll('.menu-root.open, .menu-root.is-open, .open, .is-open').forEach((el) => {
        el.classList.remove('open', 'is-open');
        el.querySelector(':scope > .menu-trigger')?.setAttribute('aria-expanded', 'false');
      });
    };

    const menuRoots = menubar ? Array.from(menubar.querySelectorAll('.menu-root')) : [];
    menuRoots.forEach((root) => {
      const trigger = root.querySelector(':scope > .menu-trigger');
      if (!trigger) return;
      trigger.setAttribute('aria-expanded', 'false');

      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = root.classList.contains('is-open') || root.classList.contains('open');
        closeAllMenus();
        if (!wasOpen) {
          root.classList.add('is-open', 'open');
          trigger.setAttribute('aria-expanded', 'true');
        }
      });

      // Desktop menubar hover-switch when any menu is already open
      root.addEventListener('mouseenter', () => {
        const anyOpen = menuRoots.some((r) => r.classList.contains('is-open') || r.classList.contains('open'));
        if (!anyOpen || root.classList.contains('is-open')) return;
        closeAllMenus();
        root.classList.add('is-open', 'open');
        trigger.setAttribute('aria-expanded', 'true');
      });
    });

    document.addEventListener('click', (e) => {
      if (menubar && e.target instanceof Node && menubar.contains(e.target)) return;
      closeAllMenus();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllMenus();
    });

    document.querySelectorAll('[data-menu-cmd]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        closeAllMenus();
        this._executeMenuCommand(el.getAttribute('data-menu-cmd'));
      });
    });

    // Toolbar buttons
    $('btn-start-page')?.addEventListener('click', () => this.closeCurrentProject());
    $('btn-new-file')?.addEventListener('click', () => this._openAddSourceModal('create'));
    $('vivado-hidden-restore-input')?.addEventListener('change', (e) => {
      const files = e.target?.files;
      if (files && files.length > 0) {
        this.restoreWorkspaceFromFileList(files);
      }
      if (e.target) e.target.value = '';
    });
    $('tcl-script-file-input')?.addEventListener('change', async (e) => {
      const file = e.target?.files?.[0];
      if (file) {
        try {
          const text = (await file.text()).replace(/^\uFEFF/, '');
          this.activateDockPanel('dock-tcl');
          if (typeof this.tclConsole?.runScript === 'function') {
            await this.tclConsole.runScript(text, file.name);
          } else if (this.tclConsole?.execute) {
            this.tclConsole.print(`# Sourcing ${file.name}...`, 'info');
            for (const line of text.split(/\r?\n/)) {
              const trimmed = line.trim();
              if (trimmed && !trimmed.startsWith('#')) {
                await this.tclConsole.execute(trimmed);
              }
            }
          }
          this._setStatusHint(`Executed Tcl script "${file.name}".`, 'ok');
        } catch (err) {
          this.tclConsole?.print(`ERROR: [Tcl] Failed to run "${file.name}": ${err?.message || err}`, 'error');
        }
      }
      if (e.target) e.target.value = '';
    });
    $('btn-save-project')?.addEventListener('click', () => this.saveProjectToStorage());
    $('btn-run-linter')?.addEventListener('click', () => this.runLinterFlow());
    $('btn-run-sim')?.addEventListener('click', () => this.runSimulationFlow());
    $('btn-run-synth')?.addEventListener('click', () => this.runSynthesisFlow({ switchToSchematic: false }));
    $('btn-run-impl')?.addEventListener('click', () => this.runImplementationFlow());
    $('btn-gen-bitstream')?.addEventListener('click', () => this.runGenerateBitstreamFlow());
    $('btn-open-hw')?.addEventListener('click', () => this.openHardwareManagerFlow());
    $('btn-flash-sim')?.addEventListener('click', () => this.flashSimulationFlow());
    $('btn-flash-hw')?.addEventListener('click', () => this.flashRealHardwareFlow());
    $('btn-project-summary')?.addEventListener('click', () => this.activateWorkspacePanel('panel-summary'));
    $('btn-export-vivado')?.addEventListener('click', () => this.exportToRealVivadoFlow());

    $('layout-preset-select')?.addEventListener('change', (e) => this.setLayoutPreset(e.target.value));
    $('theme-toggle-btn')?.addEventListener('click', () => this._executeMenuCommand('toggle-theme'));

    // Dual Waveform Viewer & Simulator Toolbar (#waveform-mode-bar)
    $('btn-wf-mode-surfer')?.addEventListener('click', () => this.setWaveformMode('surfer'));
    $('btn-wf-mode-classic')?.addEventListener('click', () => this.setWaveformMode('classic'));
    $('sim-engine-select')?.addEventListener('change', (e) => {
      this.simEnginePref = e.target?.value || 'auto';
      if (!this.simResult) {
        const previewLabel = this.simEnginePref === 'auto'
          ? 'Icarus Verilog'
          : this._formatSimEngineLabel(this.simEnginePref);
        this._updateWaveformEngineBadge(`Engine: ${previewLabel}`, 'neutral');
      }
      this._setStatusHint(`Simulation engine set to: ${e.target?.selectedOptions?.[0]?.textContent || this.simEnginePref}`);
    });
    $('btn-wf-surfer-fit')?.addEventListener('click', () => {
      if (this.waveformMode === 'surfer') {
        this.surferViewer?.zoomToFit?.();
      } else {
        this.waveformViewer?.zoomFit?.();
      }
    });
    $('btn-wf-download-vcd')?.addEventListener('click', () => this._downloadCurrentVcd());
    $('btn-wf-rerun-sim')?.addEventListener('click', () => this.runSimulationFlow({ simMode: this.currentSimMode }));

    // Interactive xsim Control Strip & .wcfg Save/Load (#waveform-xsim-bar)
    $('btn-wf-xsim-restart')?.addEventListener('click', () => {
      this.simForcedSignals = [];
      this._updateForceSignalsBadge();
      this.tclConsole?.print('restart', 'info');
      this.runSimulationFlow({ simMode: this.currentSimMode, forcedSignals: [] });
    });
    $('btn-wf-xsim-runfor')?.addEventListener('click', () => {
      const raw = Number($('wf-xsim-runtime-input')?.value);
      const runTimeNs = Number.isFinite(raw) && raw >= 10 ? Math.round(raw) : 1000;
      if ($('wf-xsim-runtime-input')) $('wf-xsim-runtime-input').value = String(runTimeNs);
      this.tclConsole?.print(`run ${runTimeNs}ns`, 'info');
      this.runSimulationFlow({ simMode: this.currentSimMode, runTimeNs });
    });
    $('btn-wf-xsim-force')?.addEventListener('click', () => this._openForceSignalModal());
    $('btn-wf-save-wcfg')?.addEventListener('click', () => this._saveWcfgFile());
    $('btn-wf-load-wcfg')?.addEventListener('click', () => $('wf-wcfg-file-input')?.click());
    $('wf-wcfg-file-input')?.addEventListener('change', (e) => {
      const file = e.target?.files?.[0];
      if (file) this._loadWcfgFile(file);
      if (e.target) e.target.value = '';
    });

    // Quick Access Fuzzy Search Dropdown
    this._bindQuickAccess();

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

  _fuzzyScore(query, target) {
    const q = String(query || '').trim().toLowerCase();
    const t = String(target || '').toLowerCase();
    if (!q) return 1;
    if (!t) return -1;
    if (t === q) return 1000;
    if (t.startsWith(q)) return 800 - t.length * 0.1;
    const subIdx = t.indexOf(q);
    if (subIdx >= 0) return 600 - subIdx * 2 - t.length * 0.05;
    // Fuzzy subsequence matching
    let qi = 0;
    let score = 0;
    let streak = 0;
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
      if (t[ti] === q[qi]) {
        qi++;
        streak++;
        const isBoundary = ti === 0 || /[\s\-_/.:()]/.test(t[ti - 1]);
        score += 10 + streak * 4 + (isBoundary ? 12 : 0);
      } else {
        streak = 0;
      }
    }
    return qi === q.length ? score : -1;
  }

  _getQuickAccessCatalog() {
    const items = [
      // Flow Navigator actions
      { label: 'Run Synthesis (Artix-7 XC7)', sub: 'Launch synth_1 synthesis & STA', cat: 'Flow', shortcut: 'F7', run: () => this.runSynthesisFlow({ switchToSchematic: false }) },
      { label: 'Run Implementation (Place & Route)', sub: 'opt_design -> place_design -> route_design + Device view', cat: 'Flow', shortcut: 'F9', run: () => this.runImplementationFlow({ openDeviceView: true }) },
      { label: 'Run Behavioral Simulation', sub: 'Compile & launch IEEE-1364 simulation + Waveform', cat: 'Flow', shortcut: 'F11', run: () => this.runSimulationFlow({ simMode: 'behavioral' }) },
      { label: 'Run Post-Synthesis Functional Simulation', sub: 'Simulate synthesized Artix-7 structural netlist', cat: 'Flow', run: () => this.runSimulationFlow({ simMode: 'post-synth-func' }) },
      { label: 'Run Post-Implementation Functional Simulation', sub: 'Simulate implemented Artix-7 netlist (zero delay)', cat: 'Flow', run: () => this.runSimulationFlow({ simMode: 'post-impl-func' }) },
      { label: 'Run Post-Implementation Timing Simulation', sub: 'Simulate placed & routed netlist with #delay annotation', cat: 'Flow', run: () => this.runSimulationFlow({ simMode: 'post-impl-timing' }) },
      { label: 'Run RTL Linter', sub: 'Elaboration & RTL rule checks', cat: 'Flow', run: () => this.runLinterFlow() },
      { label: 'Open Elaborated Design (RTL Schematic)', sub: 'View interactive RTL schematic', cat: 'Flow', shortcut: 'Ctrl+E', run: () => this.openSchematicFlow('rtl') },
      { label: 'Open Synthesized Design (XC7 Schematic)', sub: 'View Artix-7 LUT6 / FDRE primitive netlist', cat: 'Flow', run: () => this.openSchematicFlow('xc7') },
      { label: 'Open Implemented Design (Device Floorplan)', sub: 'View Artix-7 xc7a35tcpg236-1 die placement & routing', cat: 'Flow', run: () => this.openDesignToolFlow('impl', 'device') },
      { label: 'Generate Bitstream', sub: 'Run DRC & compile Virtual Basys 3 bitstream', cat: 'Flow', run: () => this.runGenerateBitstreamFlow() },
      { label: 'Open Hardware Manager (Virtual Basys 3)', sub: 'Interact with switches, LEDs, 7-Seg, VGA, UART', cat: 'Flow', shortcut: 'F12', run: () => this.openHardwareManagerFlow() },
      { label: 'Program Device (xc7a35t_0)', sub: 'Load .bit onto Virtual Basys 3 board', cat: 'Flow', run: () => this.programDeviceFlow() },
      { label: 'Build Physical .bit (Vivado CLI)', sub: 'Run local AMD Vivado CLI batch build for Basys 3', cat: 'Flow', run: () => this.buildPhysicalBitstreamFlow() },
      { label: 'Flash Physical Basys 3 (JTAG)', sub: 'Program real xc7a35t_0 board via Vivado hw_server', cat: 'Flow', run: () => this.flashPhysicalBoardFlow() },
      { label: 'Open Block Design (IP Integrator)', sub: 'Interactive Block Design Studio & HDL Wrapper', cat: 'Flow', run: () => this.activateWorkspacePanel('panel-block-design') },
      { label: 'IP Catalog / Manage IP', sub: 'Customize Artix-7 Clocking, BRAM, FIFO, UART IPs', cat: 'Flow', run: () => this._openIpCatalog() },
      { label: 'Language Templates', sub: 'Insert Verilog / SystemVerilog / XDC templates', cat: 'Flow', run: () => this._openTemplates() },
      { label: 'I/O Pin Planner (cpg236 BGA)', sub: 'Edit Basys 3 package pin assignments', cat: 'Flow', run: () => this.activateWorkspacePanel('panel-io-planning') },
      { label: 'Auto-Assign Basys 3 Package Pins', sub: 'Generate constraints/basys3.xdc automatically', cat: 'Flow', run: () => this._executeMenuCommand('auto-assign-pins') },
      { label: 'Report Timing Summary (STA)', sub: 'Open Vivado Timing Summary dock', cat: 'Reports', run: () => this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'timing') },
      { label: 'Report Utilization (LUT/FF/BRAM/DSP)', sub: 'Inspect post-synthesis resource usage', cat: 'Reports', run: () => this._executeMenuCommand('report-utilization') },
      { label: 'Report DRC (NSTD-1 / UCIO-1 / B3IO-1)', sub: 'Inspect design rule checks', cat: 'Reports', run: () => this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'drc') },
      { label: 'Report Power Estimate', sub: 'Dynamic & static Artix-7 power breakdown', cat: 'Reports', run: () => this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'power') },
      { label: 'Report Methodology', sub: 'UltraFast methodology checks', cat: 'Reports', run: () => this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'methodology') },
      { label: 'Report Clock Networks', sub: 'Inspect clock domains & trees', cat: 'Reports', run: () => this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'clock-networks') },
      { label: 'Constraints Wizard', sub: 'Interactive clock & I/O constraints wizard', cat: 'Tools', run: () => this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'constraints-wizard') },
      { label: 'Edit Timing Constraints', sub: 'Edit create_clock & delay constraints', cat: 'Tools', run: () => this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'timing-constraints') },
      { label: 'Open Dataflow Design', sub: 'Inspect module dataflow graph', cat: 'Tools', run: () => this.openDesignToolFlow(this.implComplete ? 'impl' : 'synth', 'dataflow') },
      { label: 'Run Tcl Script...', sub: 'Load & execute a .tcl or .xdc script in Vivado Tcl Console', cat: 'Tools', run: () => this._executeMenuCommand('run-tcl-script') },
      { label: 'Add / New Source File', sub: 'Create Verilog, Testbench, or XDC file', cat: 'Project', shortcut: 'Ctrl+N', run: () => this._openAddSourceModal('create') },
      { label: 'Import Existing Local Files', sub: 'Import .v / .sv / .xdc from computer', cat: 'Project', shortcut: 'Ctrl+I', run: () => this._openAddSourceModal('import') },
      { label: 'Save Project State', sub: 'Persist project to workspace storage', cat: 'Project', shortcut: 'Ctrl+S', run: () => this.saveProjectToStorage() },
      { label: 'Export Vivado 2025.2 Tcl Bundle', sub: 'Download real Vivado build script', cat: 'Project', run: () => this.exportToRealVivadoFlow() },
      { label: 'Close Project (Return to Start Page)', sub: 'Switch or create projects', cat: 'Project', run: () => this.closeCurrentProject() },

      // Editor & Workbench
      { label: 'Find in Source Editor', sub: 'Search inside active Verilog / XDC file', cat: 'Editor', shortcut: 'Ctrl+F', run: () => this._executeMenuCommand('editor-find') },
      { label: 'Find & Replace in Source Editor', sub: 'Replace text in active source file', cat: 'Editor', shortcut: 'Ctrl+H', run: () => this._executeMenuCommand('editor-replace') },
      { label: 'Fold All Code Blocks', sub: 'Collapse Verilog modules & begin/end blocks', cat: 'Editor', run: () => this._executeMenuCommand('editor-fold-all') },
      { label: 'Unfold All Code Blocks', sub: 'Expand all folded code regions', cat: 'Editor', run: () => this._executeMenuCommand('editor-unfold-all') },
      { label: 'Switch Sidebar to Netlist Tree', sub: 'Browse synthesized cells, nets & ports', cat: 'View', run: () => this.setLeftSidebarTab('netlist') },
      { label: 'Switch Sidebar to Sources Tree', sub: 'Browse Design, Constraints & Simulation sources', cat: 'View', run: () => this.setLeftSidebarTab('sources') },
      { label: 'Focus Tcl Console', sub: 'Open bottom Tcl Console dock', cat: 'View', shortcut: 'Ctrl+Shift+T', run: () => this.activateDockPanel('dock-tcl') },
      { label: 'Toggle Light / Dark Theme', sub: 'Switch Vivado 2025.2 theme', cat: 'View', run: () => this._executeMenuCommand('toggle-theme') },
      { label: 'Layout: Default Layout', sub: 'Reset workbench splitters & panes', cat: 'View', run: () => this.setLayoutPreset('default') },

      // Settings Categories
      { label: 'Settings: General', sub: 'Project name, target part, top modules, language', cat: 'Settings', run: () => this._openSettingsModal('general') },
      { label: 'Settings: Simulation', sub: 'Simulator engine, runtime (ns), Auto-VCD', cat: 'Settings', run: () => this._openSettingsModal('simulation') },
      { label: 'Settings: Elaboration', sub: '-flatten_hierarchy option', cat: 'Settings', run: () => this._openSettingsModal('elaboration') },
      { label: 'Settings: Synthesis (8 VDS2025 Strategies & Generics)', sub: 'Synthesis strategy, FSM, retiming, top generics', cat: 'Settings', run: () => this._openSettingsModal('synthesis') },
      { label: 'Settings: Implementation (33 VDI2025 Strategies)', sub: 'Performance, Congestion, Area, Power, Flow strategies', cat: 'Settings', run: () => this._openSettingsModal('implementation') },
      { label: 'Settings: Bitstream', sub: 'Compression, .bin file, CONFIG_VOLTAGE, CFGBVS, SPI', cat: 'Settings', run: () => this._openSettingsModal('bitstream') },
      { label: 'Settings: Text Editor', sub: 'Font size, tab width, word wrap, autocomplete', cat: 'Settings', run: () => this._openSettingsModal('text-editor') },
      { label: 'Settings: Display & Theme', sub: 'Light / Dark theme and layout presets', cat: 'Settings', run: () => this._openSettingsModal('display') },
    ];

    // Open & Project files
    if (this.project?.files) {
      for (const f of this.project.files) {
        const isOpen = this.openTabs.includes(f.path);
        items.push({
          label: f.path,
          sub: isOpen ? 'Open file in editor' : `Project file (${getFileCategory(f).toUpperCase()})`,
          cat: 'File',
          run: () => this.openFileInEditor(f.path),
        });
      }
    }

    // Basys 3 Demo switchers
    for (const demo of DEMO_PROJECTS) {
      items.push({
        label: `Demo: ${demo.title || demo.name}`,
        sub: demo.description || demo.id,
        cat: 'Demo',
        run: () => {
          this.loadProjectById(demo.id, { tryLocalStorage: true });
          this.hideStartPage();
        },
      });
    }

    return items;
  }

  _openQuickAccess() {
    const qa = $('quick-access-input');
    if (!qa) return;
    qa.focus();
    qa.select();
    this._renderQuickAccessDropdown(qa.value || '');
  }

  _closeQuickAccessDropdown() {
    const dd = $('quick-access-dropdown');
    const qa = $('quick-access-input');
    if (dd) dd.hidden = true;
    if (qa) qa.setAttribute('aria-expanded', 'false');
    this._quickAccessItems = [];
    this._quickAccessActiveIdx = 0;
  }

  _renderQuickAccessDropdown(rawQuery = '') {
    const dd = $('quick-access-dropdown');
    const qa = $('quick-access-input');
    if (!dd) return;
    const q = String(rawQuery || '').trim();
    const catalog = this._getQuickAccessCatalog();

    const scored = [];
    for (const item of catalog) {
      const s1 = this._fuzzyScore(q, item.label);
      const s2 = this._fuzzyScore(q, `${item.cat} ${item.sub || ''}`) * 0.7;
      const best = Math.max(s1, s2);
      if (best > 0) scored.push({ item, score: best });
    }
    scored.sort((a, b) => b.score - a.score);
    const matches = scored.slice(0, 14).map((x) => x.item);

    this._quickAccessItems = matches;
    this._quickAccessActiveIdx = 0;

    dd.hidden = false;
    qa?.setAttribute('aria-expanded', 'true');

    if (matches.length === 0) {
      dd.innerHTML = `<div class="qa-empty">No matching command — press Enter to run <code>${escapeHtml(q)}</code> in Tcl Console.</div>`;
      return;
    }

    dd.innerHTML = matches.map((item, idx) => `
      <button type="button" class="qa-item${idx === 0 ? ' active' : ''}" role="option" aria-selected="${idx === 0 ? 'true' : 'false'}" data-qa-idx="${idx}">
        <span class="qa-item-main">
          <span class="qa-item-label">${escapeHtml(item.label)}</span>
          ${item.sub ? `<span class="qa-item-sub">${escapeHtml(item.sub)}</span>` : ''}
        </span>
        <span class="qa-item-meta">
          <span class="qa-item-cat">${escapeHtml(item.cat)}</span>
          ${item.shortcut ? `<span class="qa-item-shortcut">${escapeHtml(item.shortcut)}</span>` : ''}
        </span>
      </button>
    `).join('');

    dd.querySelectorAll('.qa-item').forEach((btn) => {
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const idx = Number(btn.getAttribute('data-qa-idx'));
        this._runQuickAccessItem(idx);
      });
    });
  }

  _highlightQuickAccessIndex(nextIdx) {
    const dd = $('quick-access-dropdown');
    if (!dd || !this._quickAccessItems.length) return;
    const len = this._quickAccessItems.length;
    this._quickAccessActiveIdx = ((nextIdx % len) + len) % len;
    const rows = dd.querySelectorAll('.qa-item');
    rows.forEach((row, i) => {
      const on = i === this._quickAccessActiveIdx;
      row.classList.toggle('active', on);
      row.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) row.scrollIntoView({ block: 'nearest' });
    });
  }

  _runQuickAccessItem(idx) {
    const item = this._quickAccessItems[idx];
    const qa = $('quick-access-input');
    this._closeQuickAccessDropdown();
    if (qa) {
      qa.value = '';
      qa.blur();
    }
    if (item && typeof item.run === 'function') {
      item.run();
    }
  }

  _bindQuickAccess() {
    const qa = $('quick-access-input');
    const dd = $('quick-access-dropdown');
    if (!qa) return;

    qa.addEventListener('focus', () => {
      this._renderQuickAccessDropdown(qa.value || '');
    });
    qa.addEventListener('input', () => {
      this._renderQuickAccessDropdown(qa.value || '');
    });
    qa.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (dd?.hidden) this._renderQuickAccessDropdown(qa.value || '');
        else this._highlightQuickAccessIndex(this._quickAccessActiveIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (dd?.hidden) this._renderQuickAccessDropdown(qa.value || '');
        else this._highlightQuickAccessIndex(this._quickAccessActiveIdx - 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this._closeQuickAccessDropdown();
        qa.blur();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (this._quickAccessItems.length > 0) {
          this._runQuickAccessItem(this._quickAccessActiveIdx);
          return;
        }
        const raw = qa.value.trim();
        this._closeQuickAccessDropdown();
        qa.value = '';
        qa.blur();
        if (raw) {
          this.activateDockPanel('dock-tcl');
          this.tclConsole?.execute(raw);
        }
      }
    });

    document.addEventListener('mousedown', (e) => {
      const wrap = qa.closest('.quick-access-wrap');
      if (wrap && e.target instanceof Node && wrap.contains(e.target)) return;
      if (dd && !dd.hidden) this._closeQuickAccessDropdown();
    });
  }

  _bindFlowNavigator() {
    const nav = $('flow-navigator');
    if (!nav) return;

    const setGroupCollapsed = (group, collapsed) => {
      if (!group) return;
      group.classList.toggle('is-collapsed', collapsed);
      group.setAttribute('data-collapsed', collapsed ? 'true' : 'false');
      const hdr = group.querySelector(':scope > .flow-group-header');
      hdr?.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    };

    // Collapsible Flow Navigator group headers
    nav.querySelectorAll('.flow-group-header').forEach((hdr) => {
      hdr.addEventListener('click', () => {
        const group = hdr.closest('[data-flow-group]');
        if (!group) return;
        const willCollapse = !group.classList.contains('is-collapsed') && group.getAttribute('data-collapsed') !== 'true';
        setGroupCollapsed(group, willCollapse);
      });
    });

    // Flow Navigator titlebar ⇕ button: Expand All / Collapse All groups
    const toggleAllBtn = nav.querySelector('[data-flow-toggle-all="true"]') || nav.querySelector('.flow-nav-controls button:first-child');
    toggleAllBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const groups = Array.from(nav.querySelectorAll('[data-flow-group]'));
      const anyExpanded = groups.some((g) => !g.classList.contains('is-collapsed') && g.getAttribute('data-collapsed') !== 'true');
      groups.forEach((g) => setGroupCollapsed(g, anyExpanded));
    });

    // Collapsible Flow Navigator sub-item chevrons (.flow-sub-chevron[data-toggle-subitems])
    nav.querySelectorAll('.flow-sub-chevron[data-toggle-subitems]').forEach((chev) => {
      chev.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const parentItem = chev.closest('.flow-item');
        const siblingSubitems = parentItem?.nextElementSibling?.classList?.contains('flow-subitems')
          ? parentItem.nextElementSibling
          : null;
        if (!siblingSubitems) return;
        const willCollapse = !siblingSubitems.classList.contains('is-collapsed');
        chev.classList.toggle('is-collapsed', willCollapse);
        siblingSubitems.classList.toggle('is-collapsed', willCollapse);
        chev.setAttribute('aria-expanded', willCollapse ? 'false' : 'true');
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
          case 'settings': return this._openSettingsModal(el.getAttribute('data-settings-cat') || 'general');
          case 'add-sources': return this._openAddSourceModal();
          case 'language-templates': return this._openTemplates();
          case 'ip-catalog': return this._openIpCatalog();
          case 'open-block-design':
            this.activateWorkspacePanel('panel-block-design');
            if (sub === 'create') {
              this.blockDesignStudio?.loadFromProject?.(this.project);
            }
            return;
          case 'run-simulation':
          case 'sim-behavioral':
            return this.runSimulationFlow({ simMode: 'behavioral' });
          case 'sim-post-synth-func':
            return this.runSimulationFlow({ simMode: 'post-synth-func' });
          case 'sim-post-impl-func':
            return this.runSimulationFlow({ simMode: 'post-impl-func' });
          case 'sim-post-impl-timing':
            return this.runSimulationFlow({ simMode: 'post-impl-timing' });
          case 'run-linter': return this.runLinterFlow();
          case 'open-elaborated':
            if (sub === 'methodology') {
              this.activateDockPanel('dock-messages');
              return this.runLinterFlow();
            }
            return this.openSchematicFlow('rtl');
          case 'run-synthesis': return this.runSynthesisFlow({ switchToSchematic: false });
          case 'open-synthesized':
            return this.openDesignToolFlow('synth', sub || 'schematic');
          case 'run-implementation': return this.runImplementationFlow({ openDeviceView: false });
          case 'open-implemented':
            return this.openDesignToolFlow('impl', sub || 'device');
          case 'generate-bitstream': return this.runGenerateBitstreamFlow();
          case 'open-hw-manager': return this.openHardwareManagerFlow();
          case 'program-device': return this.programDeviceFlow();
          case 'build-physical-bit': return this.buildPhysicalBitstreamFlow();
          case 'flash-physical-board': return this.flashPhysicalBoardFlow();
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
      btn.addEventListener('click', (e) => {
        const closeEl = e.target?.closest?.('.dock-tab-close');
        if (closeEl) {
          e.stopPropagation();
          const closeId = closeEl.getAttribute('data-close-dock') || btn.getAttribute('data-dock');
          if (closeId) this.closeClosableDockTab(closeId);
          return;
        }
        const target = btn.getAttribute('data-dock') || btn.getAttribute('data-panel') || btn.getAttribute('data-tab');
        if (target) this.activateDockPanel(target);
      });
    });
  }

  _bindSourcesPane() {
    document.querySelectorAll('#sources-pane [data-sidebar-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setLeftSidebarTab(btn.getAttribute('data-sidebar-tab') || 'sources');
      });
    });

    $('btn-add-source')?.addEventListener('click', () => this._openAddSourceModal('import'));
    $('btn-import-source')?.addEventListener('click', () => this._openAddSourceModal('import'));
    $('sources-search-input')?.addEventListener('input', () => this._renderSourcesTree());
    $('btn-sources-expand')?.addEventListener('click', () => {
      this.collapsedSourceGroups.clear();
      this.collapsedInstances.clear();
      this.sourcesExpanded = true;
      this._renderSourcesTree();
    });
    $('btn-sources-collapse')?.addEventListener('click', () => {
      ALL_SOURCE_GROUP_KEYS.forEach((k) => this.collapsedSourceGroups.add(k));
      this._allCollapsibleInstanceKeys?.forEach((k) => this.collapsedInstances.add(k));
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

    // Keyboard Delete / F2 inside Sources pane
    const sourcesTree = $('sources-tree');
    if (sourcesTree) {
      sourcesTree.tabIndex = 0;
    }
    const sourcesPane = $('sources-pane');
    sourcesPane?.addEventListener('keydown', (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!this.selectedSourcePath) return;
      if (e.key === 'Delete') {
        e.preventDefault();
        this.deleteFileFromProject(this.selectedSourcePath);
      } else if (e.key === 'F2') {
        e.preventDefault();
        this.renameFileInProject(this.selectedSourcePath);
      }
    });
  }

  _bindDragAndDropImport() {
    const targets = [$('sources-pane'), $('panel-editor')].filter(Boolean);
    for (const el of targets) {
      el.addEventListener('dragover', (e) => {
        if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        el.classList.add('is-drag-over');
      });
      el.addEventListener('dragleave', (e) => {
        if (!el.contains(e.relatedTarget)) {
          el.classList.remove('is-drag-over');
        }
      });
      el.addEventListener('drop', (e) => {
        el.classList.remove('is-drag-over');
        const files = e.dataTransfer?.files;
        if (!files || files.length === 0) return;
        e.preventDefault();
        this.importLocalFiles(files, { setTopIfSingle: true });
      });
    }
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
    const appEl = $('vivado-app');
    const appStyle = appEl?.style;
    const setVar = (name, value) => {
      rootStyle.setProperty(name, value);
      appStyle?.setProperty(name, value);
    };

    document.querySelectorAll('[data-resizer]').forEach((handle) => {
      handle.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const kind = handle.getAttribute('data-resizer');
        const startX = e.clientX;
        const startY = e.clientY;
        const computed = getComputedStyle(appEl || document.documentElement);
        const startFlowW = parseFloat(computed.getPropertyValue('--flow-nav-width')) || this.uiLayout.flowNavWidth || 228;
        const startLeftW = parseFloat(computed.getPropertyValue('--left-col-width')) || this.uiLayout.leftColWidth || 300;
        const startDockH = parseFloat(computed.getPropertyValue('--bottom-dock-height')) || this.uiLayout.bottomDockHeight || 235;
        const leftColEl = $('sources-pane')?.parentElement;
        const startRatio = parseFloat(computed.getPropertyValue('--sources-pane-ratio')) || this.uiLayout.sourcesPaneRatio || 56;

        handle.classList.add('is-dragging');
        const onMove = (ev) => {
          if (kind === 'flow-navigator') {
            const w = Math.max(170, Math.min(360, startFlowW + (ev.clientX - startX)));
            this.uiLayout.flowNavWidth = w;
            setVar('--flow-nav-width', `${Math.round(w)}px`);
          } else if (kind === 'left-column') {
            const dx = this.uiLayout.sourcesRight ? (startX - ev.clientX) : (ev.clientX - startX);
            const w = Math.max(200, Math.min(520, startLeftW + dx));
            this.uiLayout.leftColWidth = w;
            setVar('--left-col-width', `${Math.round(w)}px`);
          } else if (kind === 'bottom-dock') {
            const h = Math.max(115, Math.min(window.innerHeight * 0.65, startDockH - (ev.clientY - startY)));
            this.uiLayout.bottomDockHeight = h;
            setVar('--bottom-dock-height', `${Math.round(h)}px`);
          } else if (kind === 'sources-properties' && leftColEl) {
            const colH = leftColEl.getBoundingClientRect().height || 500;
            const deltaPct = ((ev.clientY - startY) / colH) * 100;
            const pct = Math.max(25, Math.min(78, startRatio + deltaPct));
            this.uiLayout.sourcesPaneRatio = Number(pct.toFixed(1));
            setVar('--sources-pane-ratio', `${pct.toFixed(1)}%`);
          }
        };
        const onUp = () => {
          handle.classList.remove('is-dragging');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          this._saveUiLayoutState();
          if (this._isUiLayoutCustomized()) {
            const sel = $('layout-preset-select');
            if (sel && sel.value === 'default') sel.value = 'custom';
          }
          if (this.activeWorkspacePanel === 'panel-hardware') {
            requestAnimationFrame(() => this.virtualBoard?.fitBoardView?.());
          } else if (this.activeWorkspacePanel === 'panel-waveform') {
            requestAnimationFrame(() => {
              if (this.waveformMode === 'surfer') this.surferViewer?.resize?.();
              else this.waveformViewer?.resize?.();
            });
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    });
  }

  _bindKeyboardShortcuts() {
    // Track last clicked/focused pane for pane-scoped Ctrl+A selection
    const selectablePaneSelector = [
      '#panel-editor',
      '#compiler-log-output',
      '#dock-tcl',
      '#messages-list',
      '#reports-mount',
      '#analysis-view-mount',
      '#properties-content',
      '#sources-pane',
      '.vivado-modal-body',
      '.vmod-body',
      '.vip-dialog',
      '.vsp-modal',
      '.vcw-dialog',
      '#panel-schematic',
      '#panel-device',
      '#panel-waveform',
      '#panel-hardware',
    ].join(', ');

    const trackFocusedPane = (ev) => {
      const target = ev.target instanceof Element ? ev.target : null;
      if (!target) return;
      const matched = target.closest(selectablePaneSelector);
      if (matched) this.lastFocusedPaneEl = matched;
    };
    document.addEventListener('pointerdown', trackFocusedPane, true);
    document.addEventListener('focusin', trackFocusedPane, true);

    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'a') {
        const active = document.activeElement;
        const tag = active?.tagName?.toUpperCase();
        // Native Ctrl+A inside an active input/textarea stays strictly scoped to that field
        if (tag === 'INPUT' || tag === 'TEXTAREA' || active?.isContentEditable) {
          return;
        }
        // Otherwise NEVER leak selection across the whole browser shell!
        e.preventDefault();
        const activeModalBody = document.querySelector(
          '#vivado-modal-root .vivado-modal-body, #vivado-modal-root .vmod-body, #vivado-modal-root .vcw-body, #vivado-modal-root .vip-body'
        );
        let scopeEl = null;
        if (activeModalBody) {
          scopeEl = activeModalBody;
        } else if (
          this.lastFocusedPaneEl &&
          document.body.contains(this.lastFocusedPaneEl) &&
          this.lastFocusedPaneEl.offsetParent !== null
        ) {
          if (this.lastFocusedPaneEl.id === 'panel-editor' && this.editorTextarea) {
            this.editorTextarea.focus();
            this.editorTextarea.select();
            return;
          }
          if (
            this.lastFocusedPaneEl.id === 'panel-schematic' ||
            this.lastFocusedPaneEl.id === 'panel-device' ||
            this.lastFocusedPaneEl.id === 'panel-waveform' ||
            this.lastFocusedPaneEl.id === 'panel-hardware' ||
            this.lastFocusedPaneEl.id === 'sources-pane'
          ) {
            return;
          }
          scopeEl = this.lastFocusedPaneEl;
        } else if (this.activeWorkspacePanel === 'panel-editor' && this.editorTextarea && !this.inStartPage) {
          this.editorTextarea.focus();
          this.editorTextarea.select();
          return;
        } else if (this.activeDockPanel === 'dock-log') {
          scopeEl = $('compiler-log-output');
        } else if (this.activeDockPanel === 'dock-messages') {
          scopeEl = $('messages-list');
        } else if (this.activeDockPanel === 'dock-reports') {
          scopeEl = $('reports-mount');
        } else if (this.activeWorkspacePanel === 'panel-analysis') {
          scopeEl = $('analysis-view-mount');
        }

        if (scopeEl && typeof window.getSelection === 'function') {
          const sel = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(scopeEl);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        return;
      }

      if (e.key === 'Escape') {
        const qaDd = $('quick-access-dropdown');
        if (qaDd && !qaDd.hidden) {
          e.preventDefault();
          this._closeQuickAccessDropdown();
          return;
        }
        const hasModal = Boolean($('vivado-modal-root')?.children?.length);
        if (!hasModal && this.uiLayout.maximizedPane) {
          e.preventDefault();
          this.uiLayout.maximizedPane = null;
          this._applyUiLayoutState({ persist: false, markCustom: false });
          this._setStatusHint('Restored pane layout.');
        }
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && key === 's') {
        e.preventDefault();
        this.saveProjectToStorage();
      } else if (mod && !e.shiftKey && key === 'k') {
        e.preventDefault();
        this._openQuickAccess();
      } else if (mod && !e.shiftKey && key === 'i') {
        e.preventDefault();
        this._openAddSourceModal('import');
      } else if (mod && !e.shiftKey && key === 'f') {
        e.preventDefault();
        this.activateWorkspacePanel('panel-editor');
        this.codeEditor?.openFind?.({ replace: false });
      } else if (mod && !e.shiftKey && key === 'h') {
        e.preventDefault();
        this.activateWorkspacePanel('panel-editor');
        this.codeEditor?.openFind?.({ replace: true });
      } else if (mod && !e.shiftKey && key === 'n') {
        e.preventDefault();
        this._openAddSourceModal('create');
      } else if (mod && !e.shiftKey && key === 'e') {
        e.preventDefault();
        this.openSchematicFlow('rtl');
      } else if (mod && e.shiftKey && key === 't') {
        e.preventDefault();
        if (this.uiLayout?.hiddenDock) this.togglePaneVisibility('dock');
        this.activateDockPanel('dock-tcl');
        $('tcl-console-mount')?.querySelector('input, textarea')?.focus();
      } else if (e.key === 'F7') {
        e.preventDefault();
        this.runSynthesisFlow({ switchToSchematic: false });
      } else if (e.key === 'F9') {
        e.preventDefault();
        this.runImplementationFlow({ openDeviceView: true });
      } else if (e.key === 'F11') {
        e.preventDefault();
        this.runSimulationFlow();
      } else if (e.key === 'F12') {
        e.preventDefault();
        const active = document.activeElement;
        const inEditor = Boolean(
          active && (active === this.editorTextarea || active.closest?.('#code-editor-mount'))
        );
        if (inEditor) {
          const sym = this._getWordAtEditorCursor();
          if (sym) this._goToSymbolDefinition(sym);
        } else {
          this.openHardwareManagerFlow();
        }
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
